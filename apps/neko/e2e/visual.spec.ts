import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { INSTITUTIONS } from "../src/shared/institutions.ts";
import type { Mia2Line } from "../src/shared/types.ts";
import { API, banked, ceiling, cycle, open, projection } from "./fixtures.ts";
import { ANSWERS, answerWith, askMia, MIA_API, MIA_ON, neverEnds, ROUTINE } from "./mia.ts";
import { everyStory } from "./moments.ts";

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
  /** The API's other answers, when they are not the usual ones. */
  answers?: Record<string, unknown>;
  /** The invented cards under the names of banks the app knows, in their colours. */
  banks?: true;
  /** Taps from the opened path to the state to draw. */
  reach?: (page: Page) => Promise<unknown>;
  /** The sheet's reading never answers: the screen as it waits for the first one. */
  waiting?: true;
  /** Nobody signed in: the login. */
  out?: true;
  /** A window of its own size (a tablet, a short phone), drawn on the phone's projects only. */
  viewport?: { width: number; height: number };
  /** Only what the window shows: a sheet, or a page scrolled down. */
  window?: true;
  /** A state only a phone has. */
  phone?: true;
}

/** The API as a browser nobody is signed in on sees it. */
const signedOut = { ...API, "/api/me": { email: null } };

const stories = everyStory(JSON.parse(projection));

/**
 * A moment on the page it opens at the day's first opening, turned `page` times; the base of the PR
 * that brings moments has none, so there the click fails and the picture only shows up as new.
 */
const moment = (name: string, story: string, pages = 0, more: Partial<Screen> = {}): Screen => ({
  name,
  path: "/",
  window: true,
  data: (d) => {
    d.moments = { now: stories[story], recent: [] };
  },
  ...more,
  reach: async (page) => {
    // Idle, the reading is in: a short wait is enough, and the side without moments is soon done.
    await page.waitForLoadState("networkidle");
    await page.locator("dialog.story").waitFor({ timeout: 3_000 });
    for (let i = 0; i < pages; i++) await page.getByRole("button", { name: "Seguir" }).click();
    await more.reach?.(page);
  },
});

/** One page of Ajustes, which the base of the PR that brings the pages does not have. */
const ajustes = (p: string, title: string, more: Partial<Screen> = {}): Screen => ({
  name: `ajustes-${p}`,
  path: `/ajustes?p=${p}`,
  ...more,
  reach: async (page) => {
    await page.getByRole("heading", { level: 1, name: title }).waitFor({ timeout: 5_000 });
    await more.reach?.(page);
  },
});

/** The balances from this month on lower by the same amount, as if it had never come in. */
const belowFrom = (d: ReturnType<typeof JSON.parse>, by: number) => {
  for (const m of d.projection.months) {
    if (`${m.year}-${String(m.month).padStart(2, "0")}` < d.projection.today.slice(0, 7)) continue;
    m.startBalance -= by;
    m.endSheet -= by;
    for (const day of m.days ?? []) day.balance -= by;
  }
};

/** Para lançar on this item, from the list behind "1 de 6"; before the list, one page at a time. */
const toItem = async (page: Page, name: string) => {
  const queue = page.getByRole("region", { name: "Para lançar" });
  const next = queue.getByRole("button", { name: "Próximo" });
  for (let i = 0; (await next.count()) > 0 && i < 5; i++) {
    if ((await queue.getByText(name, { exact: true }).count()) > 0) return;
    await next.click();
  }
  await queue.getByRole("button", { name: /^Escolher item/ }).click();
  await page.getByRole("dialog").getByRole("button", { name }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
};

/** Livelo's points about to expire: what Faturas and their page say about it. */
const SOON = {
  points: 1_200,
  title: "Vencem em 31 out",
  note: "Faltam 26 dias · lido em 2 out",
  soon: true,
  when: "em 31 out",
};

/** VR and VA read before the benefit was due, each card with its own day. */
const LATE = {
  source: "Lido na Alelo em 28 set, 19:05",
  late: "lido em 28 set",
  benefits: [
    {
      title: "Refeição: era previsto para 30 set",
      note: "Leia de novo para ver se já caiu",
      late: true,
    },
    {
      title: "Alimentação: próximo ainda sem data",
      note: "Esperando a Alelo informar · último em 30 ago",
      late: false,
    },
  ],
  daily: [],
};

const states: Record<"question" | "mia", unknown> = JSON.parse(
  readFileSync(join(import.meta.dirname, "queue-states.json"), "utf8"),
);

/** A question to Mia and her answer, and what is opened in it after. */
const mia = (
  name: string,
  pergunta: string,
  lines: readonly Mia2Line[],
  then?: (page: Page) => Promise<unknown>,
): Screen => ({
  name,
  path: "/mia",
  answers: MIA_API,
  reach: async (page) => {
    await answerWith(page, lines);
    await askMia(page, pergunta);
    await then?.(page);
  },
});

const SCREENS: Screen[] = [
  { name: "hoje", path: "/" },
  {
    // Before the first reading: the top already in place, neutral, with the answer's rows.
    name: "hoje-carregando",
    path: "/",
    waiting: true,
  },
  // The login, and its two other faces: the invite that makes the access key, and a refusal.
  { name: "entrar", path: "/", out: true },
  { name: "entrar-convite", path: "/?convite=convite-de-teste", out: true },
  {
    name: "entrar-erro",
    path: "/",
    out: true,
    reach: async (page) => {
      await page.route("**/api/passkey/**", (route) =>
        route.fulfill({ status: 503, contentType: "application/json", body: "{}" }),
      );
      await page.getByRole("button", { name: "Entrar com digital ou rosto" }).click();
      await page.getByRole("alert").waitFor({ timeout: 10_000 });
    },
  },
  { name: "entrar-tablet", path: "/", out: true, viewport: { width: 820, height: 1180 } },
  { name: "entrar-celular-baixo", path: "/", out: true, viewport: { width: 360, height: 560 } },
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
    // A bank not read for days: its own card over Para lançar, with the two ways out.
    name: "hoje-banco-parado",
    path: "/",
    data: (d) => {
      d.bank.stalled = [{ label: "Nubank", since: "2026-10-02" }];
    },
  },
  {
    // Every item waiting, in a sheet, with the one in front marked.
    name: "hoje-lista-de-itens",
    path: "/",
    reach: (page) => page.getByRole("button", { name: "Escolher item, 1 de 6" }).click(),
  },
  {
    // "···": the day in the sheet, and Ignorar.
    name: "hoje-mais-opcoes",
    path: "/",
    reach: (page) =>
      page
        .getByRole("region", { name: "Para lançar" })
        .getByRole("button", { name: "Mais opções" })
        .click(),
  },
  {
    // What came from Mia, with the sentence said to her.
    name: "hoje-veio-da-mia",
    path: "/",
    data: (d) => {
      d.bank.queue.unshift(states.mia);
    },
  },
  {
    // An account Neko does not know yet: two even answers.
    name: "hoje-pergunta-da-conta",
    path: "/",
    data: (d) => {
      d.bank.queue.unshift(states.question);
    },
  },
  {
    // Someone else's card with bills in the sheet and no payback for them: several in one tap.
    name: "hoje-reembolsos-que-faltam",
    path: "/",
    data: (d) => {
      d.bank.queue.unshift(states.payback);
    },
  },
  {
    // What was launched and ignored today, while other items wait.
    name: "hoje-lancados-hoje",
    path: "/",
    reach: (page) =>
      page
        .getByRole("region", { name: "Para lançar" })
        .getByText(/^2 lançados hoje/)
        .click(),
  },
  {
    // Nothing waits and the Saldo is the bank's: the day is closed, its launches open, one of them
    // behind a later one of the same day.
    name: "hoje-dia-fechado",
    path: "/",
    data: (d) => {
      d.bank.queue = [];
      const [sorvete] = d.bank.launched;
      const undoFirst = { title: sorvete.title, amount: sorvete.amount };
      d.bank.launched.splice(1, 0, {
        ...sorvete,
        entryId: "22222222-2222-4333-8444-555555555555",
        title: "Padaria",
        amount: 1280,
        changed: true,
        undoFirst,
      });
      d.bank.saldo.diff = 0;
      d.bank.saldo.launching = 0;
      d.bank.saldo.bank = d.bank.saldo.sheet;
    },
  },
  {
    // The banks asked again while Neko itself is down: the longest notice, clear of what is around it.
    name: "hoje-bancos-sem-resposta",
    path: "/",
    data: (d) => {
      d.bank.queue = [];
      d.bank.saldo.diff = 0;
      d.bank.saldo.launching = 0;
      d.bank.saldo.bank = d.bank.saldo.sheet;
    },
    reach: async (page) => {
      await page.route("**/api/banks/refresh", (route) => route.fulfill({ status: 500 }));
      const queue = page.getByRole("region", { name: "Para lançar" });
      const closed = page.getByRole("region", { name: "Dia fechado" });
      await queue
        .or(closed)
        .getByRole("button", { name: /^(Atualizar|Bancos lidos)/ })
        .click();
      await page.getByText("O que foi lido antes continua aqui").waitFor();
    },
  },
  {
    // Yesterday's Saldo is not the bank's: by how much, both balances, and the entry that closes it.
    name: "hoje-saldo-nao-bate",
    path: "/",
    data: (d) => {
      d.bank.queue = [];
      d.bank.saldo.launching = 0;
      d.bank.saldo.bank = d.bank.saldo.sheet + d.bank.saldo.diff;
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
    // By hand from a sentence: Mia fills the fields, the box says what goes to the sheet.
    name: "hoje-lancar-a-mao-preenchido",
    path: "/",
    data: (d) => {
      d.cardsKnown[0].closingEstimated = false;
    },
    reach: async (page) => {
      await page.route("**/api/mia/lancamento", (route) =>
        route.fulfill({
          json: {
            lancamento: {
              amount: 1250,
              kind: "diario",
              date: "2026-10-05",
              description: "Padaria",
            },
          },
        }),
      );
      await page.getByRole("button", { name: "Lançar à mão", exact: true }).click();
      await page.getByPlaceholder("Padaria 12,50 no Pix").fill("Padaria 12,50 no Pix");
      await page.getByRole("button", { name: "Preencher" }).click();
      await page.getByText("Preenchido", { exact: true }).waitFor();
    },
  },
  {
    name: "hoje-ajustar",
    path: "/",
    reach: (page) => page.getByRole("button", { name: "Ajustar" }).click(),
  },
  {
    // A bill its new purchases explain: how much, the biggest ones, and the rest in one row.
    name: "hoje-fatura-que-subiu",
    path: "/",
    reach: (page) => toItem(page, "Fatura do Cartão Azul"),
  },
  {
    // Someone else's card, with a total no purchase explains: the pick, then a yes or no.
    name: "hoje-escolha-da-fatura",
    path: "/",
    reach: (page) => toItem(page, "Fatura do Cartão Verde"),
  },
  {
    // The same pick in Windows high contrast: the chosen segment in the selection colour.
    name: "hoje-escolha-da-fatura-cores-forcadas",
    path: "/",
    reach: async (page) => {
      await page.emulateMedia({ forcedColors: "active" });
      await toItem(page, "Fatura do Cartão Verde");
    },
  },
  {
    // The value on the bank's app, typed in place of the bank's own total.
    name: "hoje-outro-valor",
    path: "/",
    reach: async (page) => {
      await toItem(page, "Fatura do Cartão Verde");
      await page.getByRole("button", { name: "Não, outro valor" }).click();
      await page.getByRole("textbox").fill("1.874,30");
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
  { name: "faturas-pontos", path: "/faturas?pontos=true" },
  {
    // What expires, before it was ever read on Livelo's page.
    name: "faturas-pontos-sem-leitura",
    path: "/faturas?pontos=true",
    data: (d) => {
      if (d.points) d.points.expiry = null;
    },
  },
  {
    // Only the sum of the year, as an app from before the list of days read it.
    name: "faturas-pontos-soma",
    path: "/faturas?pontos=true",
    data: (d) => {
      if (d.points)
        d.points.expiry = {
          points: 14_799,
          title: "Vencem a partir de 31 jan",
          note: "Soma de 12 meses · lido na Livelo em 2 out",
          soon: false,
          when: "a partir de 31 jan",
          detail: null,
        };
    },
  },
  {
    // Points about to expire: the amber clock, and the days left.
    name: "faturas-pontos-vencendo",
    path: "/faturas?pontos=true",
    data: (d) => {
      if (d.points) Object.assign(d.points.expiry, SOON);
    },
  },
  {
    // What expires in the year, a month a line, and the days of one of them.
    name: "faturas-pontos-a-vencer",
    path: "/faturas?pontos=true",
    reach: async (page) => {
      await page.getByRole("button", { name: /^Vencem em janeiro/ }).click();
      const sheet = page.getByRole("dialog", { name: "Pontos a vencer" });
      await sheet.locator("summary", { hasText: "Fevereiro" }).click();
      await sheet.getByText("14 fev").waitFor();
    },
  },
  {
    // An older month, opened in place.
    name: "faturas-pontos-mes-aberto",
    path: "/faturas?pontos=true",
    reach: async (page) => {
      await page.locator("summary", { hasText: "Junho" }).click();
      await page.getByText("Troca na Amazon").waitFor();
    },
  },
  {
    // The same in Faturas, in the balance's place.
    name: "faturas-vencendo",
    path: "/faturas",
    data: (d) => {
      if (d.points) Object.assign(d.points.expiry, SOON);
    },
  },
  {
    // The points hide with the amounts, on the card and in each row.
    name: "faturas-pontos-escondidos",
    path: "/faturas?pontos=true",
    reach: (page) => page.getByRole("button", { name: "Esconder valores" }).first().click(),
  },
  {
    // One partner's month: each credit it gave.
    name: "faturas-pontos-corridas",
    path: "/faturas?pontos=true",
    reach: async (page) => {
      await page.getByRole("button", { name: /^Uber/ }).first().click();
      await page.getByRole("dialog", { name: "Uber" }).waitFor();
    },
  },
  {
    // What Livelo changed with no e-mail about it, and points that came back from an exchange.
    name: "faturas-pontos-ajuste",
    path: "/faturas?pontos=true",
    data: (d) => {
      const points = d.points;
      if (!points) return;
      points.source = "Conferido na Livelo hoje, 08:20";
      points.expiry = {
        points: 0,
        title: "Nenhum ponto a vencer",
        note: "Em 12 meses · lido na Livelo hoje",
        soon: false,
        when: "",
        detail: null,
      };
      const row = { icon: "ajuste", detail: null };
      points.months[0].rows.unshift(
        { ...row, title: "Ajuste da Livelo", note: "5 out · saiu sem e-mail", points: -10 },
        {
          ...row,
          icon: "troca",
          title: "Pontos devolvidos",
          note: "2 out · PagStix",
          points: 2_000,
        },
      );
      points.months[0].in += 2_000;
      points.months[0].out = 10;
      points.balance += 1_990;
    },
  },
  { name: "faturas-alelo", path: "/faturas?alelo=true" },
  {
    // One of the cards: its movements, and the sums of only them.
    name: "faturas-alelo-refeicao",
    path: "/faturas?alelo=true",
    reach: (page) => page.getByText("Refeição", { exact: true }).nth(1).click(),
  },
  {
    // Before the phone first read Alelo's site.
    name: "faturas-alelo-sem-leitura",
    path: "/faturas?alelo=true",
    data: (d) => {
      if (d.vouchers)
        d.vouchers = {
          source: "",
          late: "",
          cards: [],
          benefits: [],
          daily: [],
          months: [],
          footnote: "",
        };
    },
  },
  {
    // The day Alelo expected went by: it asks for a new reading.
    name: "faturas-alelo-vencida",
    path: "/faturas?alelo=true",
    data: (d) => {
      if (!d.vouchers) return;
      Object.assign(d.vouchers, LATE);
      // Nothing after the day it was read.
      const [, september, ...older] = d.vouchers.months;
      september.rows = september.rows.filter((r: { day: string }) => !/^(29|30) /.test(r.day));
      september.sums.tudo = { in: 0, out: 178_95 };
      d.vouchers.months = [september, ...older];
    },
  },
  {
    // A month of the older ones, opened under its line.
    name: "faturas-alelo-meses",
    path: "/faturas?alelo=true",
    reach: (page) => page.locator("summary", { hasText: "Agosto" }).click(),
  },
  {
    name: "faturas-alelo-escondidos",
    path: "/faturas?alelo=true",
    reach: (page) => page.getByRole("button", { name: "Esconder valores" }).first().click(),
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
  // The moments told in the last week, to see again.
  {
    name: "mes-rever",
    path: "/mes",
    data: (d) => {
      d.moments = { now: null, recent: [stories.reserva, stories.parcelas] };
    },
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
    name: "faturas-pontos-cores-forcadas",
    path: "/faturas?pontos=true",
    reach: (page) => page.emulateMedia({ forcedColors: "active" }),
  },
  {
    name: "faturas-alelo-cores-forcadas",
    path: "/faturas?alelo=true",
    reach: (page) => page.emulateMedia({ forcedColors: "active" }),
  },
  {
    name: "faturas-parcelas-cores-forcadas",
    path: "/faturas?parcelas=true",
    reach: (page) => page.emulateMedia({ forcedColors: "active" }),
  },
  {
    // The moment after the day's first opening, or by a notification: one line in the top.
    name: "hoje-momento",
    path: "/#aviso",
    data: (d) => {
      d.moments = { now: stories.mes, recent: [] };
    },
    reach: async (page) => {
      await page.waitForLoadState("networkidle");
      await page.getByRole("complementary", { name: "Momento" }).waitFor({ timeout: 3_000 });
    },
  },
  moment("historia-mes-1", "mes"),
  moment("historia-mes-2", "mes", 1),
  moment("historia-mes-3", "mes", 2),
  moment("historia-economia-1", "economia"),
  moment("historia-economia-3", "economia", 2),
  moment("historia-ano-1", "ano"),
  moment("historia-ano-2", "ano", 1),
  moment("historia-ano-3", "ano", 2),
  moment("historia-ano-4", "ano", 3),
  moment("historia-ano-5", "ano", 4),
  moment("historia-ano-6", "ano", 5),
  moment("historia-reserva", "reserva"),
  moment("historia-parcela", "parcela"),
  moment("historia-parcelas", "parcelas"),
  moment("historia-dias", "dias"),
  // A small phone: the page scrolls, the way on stays in reach.
  moment("historia-celular-pequeno", "mes", 0, { viewport: { width: 320, height: 568 } }),
  moment("historia-cores-forcadas", "economia", 2, {
    reach: (page) => page.emulateMedia({ forcedColors: "active" }),
  }),
  moment("historia-compartilhar", "ano", 0, {
    reach: async (page) => {
      await page.getByRole("button", { name: "Compartilhar" }).click();
      await page.getByText("Mostrar valores").waitFor();
    },
  }),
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
  { name: "ajustes", path: "/ajustes", answers: MIA_API },
  ajustes("voce", "Você"),
  ajustes("pessoa&nome=Bia", "Bia", { name: "ajustes-pessoa" }),
  ajustes("pessoa", "Adicionar pessoa", { name: "ajustes-pessoa-nova" }),
  ajustes("hoje", "Cálculo de Hoje"),
  // With a ceiling: the top follows it, and choosing shows what is chosen.
  ajustes("hoje", "Cálculo de Hoje", { name: "ajustes-hoje-teto", data: ceiling(60_000) }),
  ajustes("hoje", "Cálculo de Hoje", {
    name: "ajustes-hoje-trocar-teto",
    data: ceiling(60_000),
    window: true,
    reach: async (page) => {
      await page.getByRole("radio", { name: "Quanto ainda cabe no teto" }).click();
      await page.getByRole("dialog", { name: "Teto do mês" }).waitFor();
    },
  }),
  ajustes("planilha", "Planilha e lançamentos"),
  ajustes("planilha", "Planilha e lançamentos", {
    name: "ajustes-previsto-desligar",
    window: true,
    reach: async (page) => {
      await page.getByRole("switch", { name: /Diário previsto/ }).click();
      await page.getByRole("alertdialog").waitFor();
    },
  }),
  ajustes("cartoes", "Cartões"),
  ajustes("bancos", "Bancos e contas"),
  ajustes("avisos", "Notificações e atalhos"),
  ajustes("seguranca", "Segurança e acesso"),
  ajustes("uso", "Uso do Neko"),
  ajustes("ajuda", "Ajuda"),
  // Mia, on her agent (specs/004-mia).
  { name: "mia", path: "/mia", answers: MIA_API },
  {
    name: "mia-antes",
    path: "/mia",
    answers: { ...MIA_API, "/api/mia": { ...MIA_ON, sobre: false } },
  },
  mia("mia-aperta", "Posso comprar uma cadeira de R$ 600 em 3x?", ANSWERS.aperta),
  mia("mia-grafico", "Como foram meus últimos 6 meses?", ANSWERS.grafico),
  mia("mia-tabela", "Como foram meus últimos 6 meses?", ANSWERS.grafico, async (page) => {
    await page.getByRole("button", { name: "Ver em tabela" }).click();
  }),
  mia("mia-leu", "Quanto vem nas faturas de dezembro?", ANSWERS.leu, async (page) => {
    await page.getByRole("button", { name: /^Leu Faturas/ }).click();
    await page.getByRole("button", { name: "Não gostei" }).click();
  }),
  mia("mia-vales", "Quanto tenho nos vales e na Livelo?", ANSWERS.vales, async (page) => {
    await page.getByRole("button", { name: /^Leu Alelo/ }).click();
  }),
  mia("mia-escolha", "Posso comprar um celular de R$ 1.800?", ANSWERS.escolha, async (page) => {
    await page.getByRole("radio", { name: "6x" }).click({ force: true });
  }),
  {
    ...mia("mia-lancar", "Paguei R$ 18 na padaria no Pix, lança aí", ANSWERS.lancar),
    data: (d) => {
      d.bank.queue.unshift(states.mia);
    },
  },
  mia("mia-falhou", "Quanto vem nas faturas de dezembro?", ANSWERS.falhou),
  {
    // Her answer does not come: what she read so far, and what she is reading.
    name: "mia-pensando",
    path: "/mia",
    answers: MIA_API,
    reach: async (page) => {
      await neverEnds(page, ANSWERS.pensando);
      await page.getByRole("textbox", { name: "Pergunta para a Mia" }).fill("E dezembro?");
      await page.getByRole("button", { name: "Enviar", exact: true }).click();
      await page.getByText("Lendo as faturas", { exact: true }).waitFor();
    },
  },
  {
    name: "mia-fechamento",
    path: "/mia",
    answers: { ...MIA_API, "/api/mia2/rotina": { rotina: ROUTINE } },
    reach: (page) => page.getByText("Fechamento de setembro").waitFor(),
  },
  {
    name: "mia-valores-escondidos",
    path: "/mia",
    answers: { ...MIA_API, "/api/mia2/rotina": { rotina: ROUTINE } },
    reach: async (page) => {
      // Shown once: read before it is forgotten, so the first page cannot mark it again.
      await page.getByText("Fechamento de setembro").waitFor();
      await page.evaluate(() => localStorage.setItem("neko.hideValues", "1"));
      await page.evaluate(() => localStorage.removeItem("neko.mia2.rotina"));
      await page.reload();
      await page.getByText("Fechamento de setembro").waitFor();
    },
  },
  {
    // A picture chosen, waiting for the question that goes with it.
    name: "mia-foto",
    path: "/mia",
    answers: MIA_API,
    reach: async (page) => {
      await page
        .locator('form.mia-form input[accept="image/*"]')
        .first()
        .setInputFiles(join(import.meta.dirname, "../public/icon-512.png"));
      await page.getByAltText("Foto para enviar").waitFor();
    },
  },
  {
    // A long question, whole in the field before it goes.
    name: "mia-pergunta-longa",
    path: "/mia",
    answers: MIA_API,
    reach: (page) =>
      page
        .getByRole("textbox", { name: "Pergunta para a Mia" })
        .fill(
          "Posso comprar uma geladeira de R$ 3.000 no Pix ou em 5x no cartão, sem passar do teto?",
        ),
  },
  {
    // Large text on a small phone: the longest answer, the card with the most choices.
    ...mia("mia-pequeno", "Posso comprar um celular de R$ 1.800?", ANSWERS.escolha),
    viewport: { width: 320, height: 640 },
  },
  { name: "mia-conversas", path: "/mia/conversas", answers: MIA_API },
  {
    name: "mia-conversas-apagar",
    path: "/mia/conversas",
    answers: MIA_API,
    reach: async (page) => {
      await page.getByRole("button", { name: "Apagar todas as conversas" }).click();
      await page.getByText("Apagar todas as conversas?").waitFor();
    },
  },
  { name: "mia-lembrancas", path: "/mia/lembrancas", answers: MIA_API },
  { name: "mia-dados", path: "/mia/sobre", answers: MIA_API },
  {
    // The first Mia, the way back when her agent is off.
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
    await open(page, screen.path, body, screen.out ? signedOut : (screen.answers ?? API));
    await expect(page.locator("h1").first()).toBeAttached();
    if (screen.waiting) {
      // Registered last, it answers before open()'s: the reading never comes back.
      await page.route("**/api/projection", () => undefined);
      await page.reload();
      await expect(page.locator("h1").first()).toBeAttached();
    }
    if (screen.reach) {
      // A state added by the PR may not exist before it: then it only shows up as new. The wait is
      // short there, so a missing button ends the state and not the test's own 30 s.
      if (side === "antes") page.setDefaultTimeout(5_000);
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
