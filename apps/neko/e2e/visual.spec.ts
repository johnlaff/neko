import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { INSTITUTIONS } from "../src/shared/institutions.ts";
import { API, banked, ceiling, cycle, open, projection } from "./fixtures.ts";

/**
 * The screens the PR's visual diff draws (playwright.visual.config.ts), each on phone and desktop,
 * light and dark, before and after the PR. A screen or state the PR adds goes here in the same PR,
 * so its picture shows up as new. Same invented data and the same day on both sides.
 */
interface Screen {
  name: string;
  path: string;
  /** Changes to the invented projection this screen needs. */
  data?: (d: ReturnType<typeof JSON.parse>) => void;
  /** The invented cards under the names of banks the app knows, in their colours. */
  banks?: true;
  /** Taps from the opened path to the state to draw. */
  reach?: (page: Page) => Promise<unknown>;
  /** The sheet's reading never answers: the screen as it waits for the first one. */
  waiting?: true;
  /** A window of its own size (a tablet, a short phone), drawn on the phone's projects only. */
  viewport?: { width: number; height: number };
  /** Only what the window shows: a sheet, or a page scrolled down. */
  window?: true;
  /** A state only a phone has. */
  phone?: true;
}

/** The balances from this month on lower by the same amount, as if it had never come in. */
const belowFrom = (d: ReturnType<typeof JSON.parse>, by: number) => {
  for (const m of d.projection.months) {
    if (`${m.year}-${String(m.month).padStart(2, "0")}` < d.projection.today.slice(0, 7)) continue;
    m.startBalance -= by;
    m.endSheet -= by;
    for (const day of m.days ?? []) day.balance -= by;
  }
};

const SCREENS: Screen[] = [
  { name: "hoje", path: "/" },
  {
    // Before the first reading: the top already in place, neutral, with the answer's rows.
    name: "hoje-carregando",
    path: "/",
    waiting: true,
  },
  {
    // The Diário on pace: the top jade, the chip "No ritmo".
    name: "hoje-no-ritmo",
    path: "/",
    data: (d) => {
      const cs = d.projection.canSpend;
      cs.accumulated = cs.paceExpected - 8_000;
      cs.left = cs.budget - cs.accumulated;
      cs.paceGap = 8_000;
      cs.daysBehind = 0;
      cs.usedPercent = Math.floor((cs.accumulated * 100) / cs.budget);
    },
  },
  // From 75% of the month's ceiling the top turns amber.
  { name: "hoje-teto-75", path: "/", data: ceiling(200_000) },
  {
    // The last reading kept when the connection is gone: said in the head, with its dot.
    name: "hoje-sem-conexao",
    path: "/",
    data: (d) => {
      d.offline = true;
    },
  },
  {
    // A read again that fails keeps the last reading, and the head says so.
    name: "hoje-leitura-falhou",
    path: "/",
    reach: async (page) => {
      await page.route("**/api/projection", (route) =>
        route.fulfill({ status: 503, contentType: "application/json", body: "{}" }),
      );
      await page.getByRole("button", { name: "Ler a planilha de novo" }).click();
      await page.getByText(/^Falha ao ler/).waitFor({ timeout: 10_000 });
    },
  },
  {
    // A first reading that fails: the error under the head, in the neutral top.
    name: "hoje-erro",
    path: "/",
    reach: async (page) => {
      await page.route("**/api/projection", (route) =>
        route.fulfill({
          status: 422,
          contentType: "application/json",
          body: JSON.stringify({ error: "sheet-structure", message: "Falta a coluna Saldo." }),
        }),
      );
      await page.reload();
      await page.getByRole("alert").waitFor({ timeout: 10_000 });
    },
  },
  {
    // A tablet: the top is a round card of its own over two columns.
    name: "hoje-tablet",
    path: "/",
    viewport: { width: 820, height: 1180 },
  },
  { name: "hoje-teto", path: "/", data: ceiling(60_000) },
  { name: "hoje-passou-do-teto", path: "/", data: ceiling(290_000) },
  // The usual card's cycle: its box says when it closes and which bill it goes to.
  { name: "hoje-ciclo", path: "/", data: cycle(60_000) },
  { name: "hoje-ciclo-passou", path: "/", data: cycle(290_000) },
  {
    // The top scrolled away: one line with the same words, figure and colour (phones only).
    name: "hoje-faixa",
    path: "/",
    window: true,
    phone: true,
    data: ceiling(60_000),
    reach: async (page) => {
      // Once the answer is there: before it the page is too short to scroll this far.
      await page.getByRole("heading", { name: "Próximos 7 dias" }).waitFor();
      await page.evaluate(() => window.scrollTo(0, 640));
      await page.locator(".top-strip").waitFor({ timeout: 5_000 });
    },
  },
  {
    // A short phone: the top gives way, so Lançar stays above the dock.
    name: "hoje-celular-baixo",
    path: "/",
    viewport: { width: 390, height: 664 },
    window: true,
  },
  {
    name: "hoje-como-e-calculado",
    path: "/",
    window: true,
    data: ceiling(60_000),
    reach: (page) => page.getByRole("button", { name: /como é calculado$/ }).click(),
  },
  {
    name: "hoje-sequencia",
    path: "/",
    window: true,
    reach: (page) => page.getByRole("button", { name: /^Planilha em dia há/ }).click(),
  },
  {
    name: "hoje-guardar-lancar",
    path: "/",
    reach: (page) => page.getByRole("button", { name: "Lançar na Economia" }).click(),
  },
  {
    // No figure for the month yet (no ceiling or plan): the top in the neutral colour.
    name: "hoje-sem-teto",
    path: "/",
    data: (d) => {
      d.projection.canSpend = null;
    },
  },
  {
    // Values hidden: dots in the figure's place, the top keeps its colour.
    name: "hoje-valores-escondidos",
    path: "/",
    reach: (page) => page.getByRole("button", { name: "Esconder valores" }).first().click(),
  },
  {
    // A bank not read for days: said once, next to the figure it leaves behind.
    name: "hoje-banco-parado",
    path: "/",
    data: (d) => {
      d.bank.stalled = [{ label: "Banco Azul", since: "2026-09-28" }];
    },
  },
  {
    // What was launched and ignored today, opened from the foot of Para lançar.
    name: "hoje-lancados-hoje",
    path: "/",
    reach: (page) =>
      page
        .getByRole("region", { name: "Para lançar" })
        .getByText(/^2 lançados hoje/)
        .click(),
  },
  {
    // Atualizar while Neko itself is down: the longest notice of the foot, off the line above it.
    name: "hoje-bancos-sem-resposta",
    path: "/",
    reach: async (page) => {
      await page.route("**/api/banks/refresh", (route) => route.fulfill({ status: 500 }));
      const queue = page.getByRole("region", { name: "Para lançar" });
      await queue.getByRole("button", { name: "Atualizar" }).click();
      // The base drawn before this PR blames a bank: draw it as it was.
      await queue.getByText("O que foi lido antes continua aqui").waitFor();
    },
  },
  {
    name: "hoje-lancar-a-mao",
    path: "/",
    // A card takes purchases once its closing day is set in Ajustes.
    data: (d) => {
      d.cardsKnown[0].closingEstimated = false;
    },
    reach: (page) => page.getByRole("button", { name: "Lançar à mão", exact: true }).click(),
  },
  {
    // Someone else's card: the bill and her payback, or only the bill, and what each writes.
    name: "hoje-escolha-da-fatura",
    path: "/",
    reach: async (page) => {
      const queue = page.getByRole("region", { name: "Para lançar" });
      for (let i = 0; i < 4; i++) await queue.getByRole("button", { name: "Próximo" }).click();
      // The base drawn before this PR has no help under the choice: draw it as it was.
      const how = queue.getByText("Como é calculado");
      if ((await how.count()) > 0) await how.click();
    },
  },
  {
    // The same pick in Windows high contrast: the chosen segment in the selection colour.
    name: "hoje-escolha-da-fatura-cores-forcadas",
    path: "/",
    reach: async (page) => {
      await page.emulateMedia({ forcedColors: "active" });
      const queue = page.getByRole("region", { name: "Para lançar" });
      for (let i = 0; i < 4; i++) await queue.getByRole("button", { name: "Próximo" }).click();
    },
  },
  { name: "faturas", path: "/faturas" },
  // The same cards under the names of banks the app knows: each bill in its bank's colours.
  { name: "faturas-bancos", path: "/faturas", banks: true },
  {
    // One bill for every bank the app knows, Nubank's coming back later in the month: the logo and
    // the words white on all of them.
    name: "faturas-todos-os-bancos",
    path: "/faturas",
    viewport: { width: 1280, height: 900 },
    data: (d) => {
      const month = d.projection.invoices.find(
        (m: { month: string }) => m.month === d.projection.invoiceMonth,
      );
      const { due } = month.cards[0].cycle;
      month.cards = INSTITUTIONS.map((i) => ({
        ...month.cards[0],
        card: i.name,
        ...(i.slug === "nubank" && { reimbursed: true, payback: `${due.slice(0, 8)}28` }),
      }));
    },
  },
  { name: "faturas-cartao", path: "/faturas?m=2026-11&cartao=Cartão Azul" },
  { name: "faturas-cartao-banco", path: "/faturas?m=2026-11&cartao=Nubank", banks: true },
  {
    // A purchase picked on the bill: whose it is, split in half.
    name: "faturas-de-quem",
    path: "/faturas?m=2026-11&cartao=Nubank",
    banks: true,
    reach: async (page) => {
      await page.getByRole("button", { name: /^Loja de Móveis/ }).click();
      await page.getByRole("dialog", { name: "De quem é?" }).waitFor();
    },
  },
  {
    // A bill the bank disagrees with: said once, with the way to the change.
    name: "faturas-banco-difere",
    path: "/faturas?m=2026-11",
    data: (d) => {
      for (const c of d.bank.checks)
        if (c.due.startsWith("2026-11")) Object.assign(c, { disagrees: true, gap: 4500 });
    },
  },
  {
    name: "faturas-valores-escondidos",
    path: "/faturas",
    banks: true,
    reach: (page) => page.getByRole("button", { name: "Esconder valores" }).first().click(),
  },
  { name: "faturas-pessoa", path: "/faturas?m=2026-11&pessoa=Bia", banks: true },
  { name: "faturas-parcelas", path: "/faturas?parcelas=true" },
  {
    // One purchase in parcels: its months one by one, what is paid and what is left.
    name: "faturas-parcela",
    path: "/faturas?parcelas=true",
    reach: async (page) => {
      await page.getByRole("button", { name: /^Loja de Móveis/ }).click();
      await page.getByRole("dialog", { name: "Loja de Móveis" }).waitFor();
    },
  },
  {
    // A plan of 18 parcels: too many for a dot each, so one track with its two ends named.
    name: "faturas-parcela-longa",
    path: "/faturas?parcelas=true",
    data: (d) => {
      d.bank = JSON.parse(
        JSON.stringify(d.bank)
          .replaceAll('"installments":6', '"installments":18')
          .replaceAll("|6x", "|18x"),
      );
    },
    reach: async (page) => {
      await page.getByRole("button", { name: /^Loja de Móveis/ }).click();
      await page.getByRole("dialog", { name: "Loja de Móveis" }).waitFor();
    },
  },
  { name: "faturas-assinaturas", path: "/faturas?assinaturas=true" },
  {
    // The last one taken out of the list: still there to put back, and nothing to review.
    name: "faturas-assinaturas-vazia",
    path: "/faturas?assinaturas=true",
    data: (d) => {
      const s = d.bank.subscriptions;
      Object.assign(s, { items: [], hidden: s.items.slice(0, 1), total: 0, toCancel: 0 });
      s.undecided = 0;
    },
  },
  {
    // One subscription: its last charges and what to do about it.
    name: "faturas-assinatura",
    path: "/faturas?assinaturas=true",
    reach: async (page) => {
      await page.getByRole("button", { name: /^Assistente Virtual/ }).click();
      await page.getByRole("dialog", { name: "Assistente Virtual" }).waitFor();
    },
  },
  { name: "faturas-revisar", path: "/faturas?revisar=true" },
  {
    // The end of a review: what was marked to cancel.
    name: "faturas-revisado",
    path: "/faturas?revisar=true",
    reach: async (page) => {
      await page.getByRole("button", { name: "Vou cancelar" }).click();
      for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Manter" }).click();
      await page.getByRole("heading", { name: "Pronto" }).waitFor();
    },
  },
  { name: "mes", path: "/mes" },
  // The same month with the banks' own colours in Para onde foi.
  { name: "mes-bancos", path: "/mes", banks: true },
  {
    // Before the first reading: the top in place, neutral, with the panels' shapes.
    name: "mes-carregando",
    path: "/mes",
    waiting: true,
  },
  // A month that ended: how it ended, its year inside the top, and its recap.
  { name: "mes-fechado", path: "/mes?m=2026-09" },
  {
    name: "mes-resumo",
    path: "/mes?m=2026-09",
    window: true,
    reach: (page) => page.getByRole("button", { name: "Ver o resumo de setembro" }).click(),
  },
  // A month ahead: only what the sheet has, said as such.
  { name: "mes-a-frente", path: "/mes?m=2026-11" },
  {
    // The balance ends below zero, and nothing is kept yet: the red top, the reserve's way in.
    name: "mes-negativo",
    path: "/mes?m=2026-11",
    data: (d) => {
      belowFrom(d, 1_600_000);
      d.projection.reserve.kept = 0;
      d.projection.reserve.coveredTenths = 0;
    },
  },
  {
    // A day ahead read on the line: its balance over it and what moves it under it.
    name: "mes-dia-a-frente",
    path: "/mes",
    reach: async (page) => {
      const line = page.getByRole("slider", { name: /^Saldo de cada dia/ });
      await line.focus();
      for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowRight");
      await page.getByRole("heading", { name: "12 out, pela planilha" }).waitFor();
    },
  },
  {
    name: "mes-extrato",
    path: "/mes",
    reach: (page) => page.getByText("Ver extrato").click(),
  },
  {
    name: "mes-valores-escondidos",
    path: "/mes",
    reach: (page) => page.getByRole("button", { name: "Esconder valores" }).first().click(),
  },
  {
    // The top scrolled away: one line with the balance and the month (phones only).
    name: "mes-faixa",
    path: "/mes",
    window: true,
    phone: true,
    reach: async (page) => {
      await page.getByRole("heading", { name: "Para onde foi" }).waitFor();
      await page.evaluate(() => window.scrollTo(0, 700));
      await page.locator(".top-strip").waitFor({ timeout: 5_000 });
    },
  },
  {
    // Windows high contrast: the marks in the system's colours.
    name: "mes-cores-forcadas",
    path: "/mes",
    reach: (page) => page.emulateMedia({ forcedColors: "active" }),
  },
  {
    name: "hoje-cores-forcadas",
    path: "/",
    reach: (page) => page.emulateMedia({ forcedColors: "active" }),
  },
  {
    name: "hoje-passou-do-teto-cores-forcadas",
    path: "/",
    data: ceiling(290_000),
    reach: (page) => page.emulateMedia({ forcedColors: "active" }),
  },
  {
    name: "faturas-cores-forcadas",
    path: "/faturas",
    reach: (page) => page.emulateMedia({ forcedColors: "active" }),
  },
  {
    name: "faturas-parcelas-cores-forcadas",
    path: "/faturas?parcelas=true",
    reach: (page) => page.emulateMedia({ forcedColors: "active" }),
  },
  { name: "simular", path: "/simular" },
  {
    // The month's ceiling as the pace, and a purchase asked: what it changes, dashed against solid.
    name: "simular-com-teto",
    path: "/simular",
    data: ceiling(60_000),
    reach: async (page) => {
      await page.route("**/api/settings", (route) =>
        route.fulfill({ json: { ...(API["/api/settings"] as object), cycleBudget: 250_000 } }),
      );
      await page.reload();
      await page.getByRole("button", { name: /^Compra/ }).click({ timeout: 5_000 });
      await page.keyboard.type("600");
      await page.getByRole("button", { name: "Ver a simulação" }).click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
    },
  },
  {
    // The purchase in its sheet: how it is paid, and what it does right under.
    name: "simular-compra",
    path: "/simular",
    banks: true,
    window: true,
    reach: async (page) => {
      await page.getByRole("button", { name: /^Compra/ }).click();
      await page.keyboard.type("600");
      await page.getByRole("radio", { name: "3x" }).click();
    },
  },
  {
    // Three what-ifs at once, one mistyped, stacked in the same sheet.
    name: "simular-varias",
    path: "/simular",
    window: true,
    reach: async (page) => {
      await page.getByRole("button", { name: /^Saída/ }).click();
      await page.keyboard.type("300");
      const sheet = page.getByRole("dialog");
      await sheet.getByRole("button", { name: "Entrada", exact: true }).click();
      await page.keyboard.type("1,500.50");
    },
  },
  {
    // A change that takes the balance below zero: when, how deep, and the way to undo it.
    name: "simular-negativo",
    path: "/simular",
    reach: async (page) => {
      await page.getByRole("button", { name: /^Saída/ }).click();
      await page.keyboard.type("50000");
      await page.getByRole("button", { name: "Ver a simulação" }).click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
    },
  },
  { name: "ajustes", path: "/ajustes" },
  { name: "mia", path: "/mia" },
  {
    name: "mia-resposta",
    path: "/mia",
    reach: async (page) => {
      await page.getByRole("button", { name: "Quanto saiu no mês passado?" }).click();
      await page.getByRole("link", { name: "Ver setembro" }).waitFor();
    },
  },
];

const OUT = process.env.VISUAL_OUT ?? "test-results/visual";
// The fixture's day, at noon in São Paulo, so "há 2 dias" and the like read the same each run.
const NOW = new Date("2026-10-05T12:00:00-03:00");

for (const screen of SCREENS) {
  test(screen.name, async ({ page }, info) => {
    const { side, variant } = info.project.metadata as { side: string; variant: string };
    await page.clock.setFixedTime(NOW);
    let body = screen.banks ? banked : projection;
    if (screen.data) {
      const d = JSON.parse(body);
      screen.data(d);
      body = JSON.stringify(d);
    }
    if (screen.viewport || screen.phone)
      test.skip(!variant.startsWith("celular"), "Desenhada só nos projetos do celular.");
    if (screen.viewport) await page.setViewportSize(screen.viewport);
    await open(page, screen.path, body);
    await expect(page.locator("h1").first()).toBeAttached();
    if (screen.waiting) {
      // Registered last, it answers before open()'s: the reading never comes back.
      await page.route("**/api/projection", () => undefined);
      await page.reload();
      await expect(page.locator("h1").first()).toBeAttached();
    }
    if (screen.reach) {
      // A state added by the PR may not exist before it: then it only shows up as new.
      const reached = await screen.reach(page).then(
        () => true,
        (e: unknown) => {
          if (side === "depois") throw e;
          return false;
        },
      );
      test.skip(!reached, "Este estado ainda não existe antes da PR.");
    }
    // A reading held back keeps the network busy: wait for the page's own fonts instead.
    if (!screen.waiting) await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    // A full-page picture draws the fixed dock over the middle of a long page; a viewport as tall
    // as the page draws it as a very tall phone would, the dock at the bottom.
    const size = page.viewportSize();
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    if (size && height > size.height && !screen.window)
      await page.setViewportSize({ width: size.width, height });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
    await page.screenshot({
      path: join(OUT, side, "web", `${screen.name}-${variant}.png`),
      animations: "disabled",
      caret: "hide",
    });
  });
}

// The opening while the code is still on its way: the page's own mark, at 1 s (drawn, before the
// 8 s "Recarregar"). Only what index.html draws, so every script is held back.
test("abertura", async ({ page }, info) => {
  const { side, variant } = info.project.metadata as { side: string; variant: string };
  await page.route("**/*.{js,tsx,ts}", (route) => route.abort());
  await page.goto("/");
  const drawn = (await page.locator(".boot svg").count()) > 0;
  if (!drawn && side === "depois") throw new Error("A abertura não desenhou a marca.");
  test.skip(!drawn, "Esta tela ainda não existe antes da PR.");
  await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = 1000;
    }
  });
  await page.screenshot({
    path: join(OUT, side, "web", `abertura-${variant}.png`),
    animations: "allow",
    caret: "hide",
  });
});
