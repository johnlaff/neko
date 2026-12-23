import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";

/**
 * What the Android app runs on Alelo's site (res/raw/alelo.js), in a real browser, on an invented
 * copy of the site: the same words in the same order, five movements until the period is changed and
 * ten at a time after it, each list asked of the site first. No request leaves the test.
 */
const raw = (name: string) =>
  readFileSync(join(import.meta.dirname, "../../android/app/src/main/res/raw", name), "utf8");
const visit = raw("alelo.js");

interface Neko {
  readonly cards: readonly string[];
  readonly done: boolean;
  readonly failed?: string;
  readonly where: string;
  readonly served?: boolean;
}

/**
 * How the invented site misbehaves: "Ver mais" brings nothing, or goes for a moment while it brings
 * more; a new period is not taken, or its answer takes a while, or is an error, or never comes, or is
 * cut half way, and the short list stays; the longer one takes a while to draw, or is not longer, as
 * the last five movements go further back than it does; the short list shows before its answer, which comes after the new period is
 * asked for; the cards change places; the sign-in is no good, and the statement is empty. Or how it is
 * another site: every statement at the same address.
 */
type Fault =
  | ""
  | "dead"
  | "flicker"
  | "deaf"
  | "broken"
  | "cut"
  | "torn"
  | "late"
  | "sparse"
  | "slow"
  | "early"
  | "swapped"
  | "plain"
  | "expired";

const site = (fault: Fault) => {
  const page = () => {
    const cards = [
      { id: "a1", name: "Alimentação", last4: "1111", balance: "R$ 470,55", moves: 3 },
      { id: "b2", name: "Refeição", last4: "2222", balance: "R$ 802,00", moves: 23 },
    ];
    const root = document.body;
    let open: string | undefined;
    const card = (c: (typeof cards)[number]) =>
      `<p>ALELO ${c.name.toUpperCase()}</p><p>•••• •••• •••• ${c.last4}</p>`;
    const list = (n: number) =>
      Array.from({ length: n }, (_, i) => {
        const day = `${String(28 - i).padStart(2, "0")}/09/2026`;
        return `<div><p>LOJA ${i + 1}</p><p>${day}</p><p>- R$ ${i + 1},90</p></div>`;
      }).join("");
    const home = () => {
      root.innerHTML = `<p>Olá, Fulana</p>${cards.map((c) => `${card(c)}<button>SALDO</button><button data-id="${c.id}"><span>EXTRATO</span></button>`).join("")}`;
      for (const b of root.querySelectorAll<HTMLElement>("[data-id]"))
        b.onclick = async () => {
          open = b.dataset.id;
          history.pushState({}, "", FAULT === "plain" ? "/extrato" : `/extrato/${open}`);
          if (FAULT === "early") statement();
          await ask("SHORT");
          if (FAULT !== "early") statement();
        };
    };
    const ask = (period: string, id = open) =>
      fetch(`/api/cards/${id}/transactions?period=${period}`).then(
        (r) => r.ok,
        () => false,
      );
    const statement = (long = false, pages = 1, ready = true) => {
      const c = cards.find((x) => x.id === open);
      if (!c) return;
      const all = FAULT === "sparse" && long ? 1 : c.moves;
      const n = FAULT === "expired" ? 0 : Math.min(all, long ? pages * 10 : 5);
      root.innerHTML = `<p>Olá, Fulana</p>${card(c)}<p>SALDO DISPONÍVEL</p><p>${c.balance}</p>
        <p>Alelo ${c.name}</p><p>Saldo disponível</p><p>${c.balance}</p>
        ${c.name === "Refeição" ? "<p>Gasto diário sugerido</p><p>R$ 32,08</p>" : ""}
        <p>Último benefício</p><p>30/09/2026 - R$ 880,00</p><p>Próximo benefício</p><p>${c.name === "Refeição" ? "30/10/2026" : "A confirmar"}</p>
        <p>Exibindo:</p><select><option value="5">Últimas 5 transações</option><option value="15">Últimos 15 dias</option><option value="1">Último mês</option><option value="4">Últimos 4 meses</option></select>
        ${list(n)}${ready && long && n < all ? "<button>VER MAIS</button>" : ""}
        <p>Central de Atendimento</p><p>4000 0000</p>`;
      const select = root.querySelector("select");
      if (select) {
        select.value = long ? "4" : "5";
        select.onchange = async () => {
          if (FAULT === "deaf") return;
          if (!(await ask("LONG"))) {
            // Neither is the answer that did not come: a tracker that names it, a short list again.
            await fetch("/metrics?url=/api/cards/x/transactions");
            await ask("SHORT", "c3");
            return;
          }
          if (FAULT === "torn") return;
          if (FAULT === "late") await new Promise((done) => setTimeout(done, 4_000));
          if (location.pathname !== "/home") statement(select.value === "4");
        };
      }
      const more = [...root.querySelectorAll("button")].at(-1);
      if (more && FAULT !== "dead")
        more.onclick = () => {
          setTimeout(() => statement(true, pages + 1, FAULT !== "flicker"), 100);
          if (FAULT === "flicker") setTimeout(() => statement(true, pages + 1), 2_500);
        };
    };
    addEventListener("popstate", () => {
      if (FAULT === "swapped") cards.reverse();
      home();
    });
    home();
  };
  return `<!doctype html><meta charset="utf-8"><body></body><script>(${page.toString().replaceAll("FAULT", JSON.stringify(fault))})()</script>`;
};
declare const FAULT: Fault;

const run = async (page: Page, fault: Fault = "") => {
  await page.route("**/*", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: site(fault) }),
  );
  await page.route("**/transactions?*", async (route) => {
    const url = route.request().url();
    const long = url.endsWith("LONG");
    if (long && fault === "cut") return route.abort();
    if (fault === "early" || (long && fault === "slow"))
      await new Promise((done) => setTimeout(done, 5_000));
    const refused = fault === "broken" ? 500 : fault === "expired" ? 401 : 200;
    const count = long && fault === "sparse" ? 1 : url.includes("a1") ? 3 : long ? 23 : 5;
    const moves = Array(count).fill({ store: "LOJA", amount: 1.9 });
    await route.fulfill({ status: long ? refused : 200, json: { moves } });
  });
  await page.goto("https://www.meualelo.com.br/home");
  // As many requests as the browser keeps by itself, as a site full of trackers makes.
  await page.evaluate(() => performance.setResourceTimingBufferSize(0));
  await page.evaluate(visit);
  await page.waitForFunction(() => (window as unknown as { neko: Neko }).neko.done, null, {
    timeout: 60_000,
  });
  return page.evaluate(() => (window as unknown as { neko: Neko }).neko);
};

test("a card whose last movements are older than the longest period has only those of the period", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { cards, failed } = await run(page, "sparse");
  expect(failed).toBeUndefined();
  expect(cards.map((c) => c.match(/^LOJA/gm)?.length)).toEqual([1, 1]);
});

test("Ver na Alelo reads every card's statement, whole, and nothing of the page around it", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { cards, failed } = await run(page);
  expect(failed).toBeUndefined();
  expect(cards).toHaveLength(2);
  const [food = "", meal = ""] = cards;
  expect(food.match(/^LOJA/gm)).toHaveLength(3);
  expect(meal.match(/^LOJA/gm)).toHaveLength(23);
  expect(meal.split("\n").slice(0, 11)).toEqual([
    "•••• •••• •••• 2222",
    "SALDO DISPONÍVEL",
    "R$ 802,00",
    "Alelo Refeição",
    "Saldo disponível",
    "R$ 802,00",
    "Gasto diário sugerido",
    "R$ 32,08",
    "Último benefício",
    "30/09/2026 - R$ 880,00",
    "Próximo benefício",
  ]);
  expect(cards.join("\n")).not.toMatch(/Fulana|Central|4000/);
});

for (const fault of ["slow", "early", "late", "flicker", "plain"] as const)
  test(`Ver na Alelo reads all the movements of a site that is ${fault}`, async ({ page }) => {
    test.setTimeout(90_000);
    const { cards, failed } = await run(page, fault);
    expect(failed).toBeUndefined();
    expect(cards.map((c) => c.match(/^LOJA/gm)?.length)).toEqual([3, 23]);
  });

for (const [fault, said, where] of [
  ["dead", "no more", "card 2 of 2, movements 10, answers 200 200 200 200"],
  ["deaf", "no answer", "card 1 of 2, movements 3, answers 200"],
  ["broken", "no answer", "card 1 of 2, movements 3, answers 200 500 200"],
  ["cut", "no answer", "card 1 of 2, movements 3, answers 200 0 200"],
  ["torn", "same list", "card 2 of 2, movements 5, answers 200 200 200 200"],
  ["expired", "no answer", "card 1 of 2, movements 0, answers 200 401 200"],
  ["swapped", "same card", "card 2 of 2, movements 3, answers 200 200 200"],
] as const)
  test(`Ver na Alelo says it failed when the site is ${fault}`, async ({ page }) => {
    test.setTimeout(90_000);
    const neko = await run(page, fault);
    // The app keeps a sign-in that brought movements, and starts the next visit from none otherwise.
    expect(neko.served ?? false).toBe(fault !== "expired");
    // What the owner copies says where it stopped, and nothing of the cards.
    expect(neko).toMatchObject({
      failed: said,
      where: `${where}, buttons 0, page /extrato`,
    });
  });

test("the welcome that Alelo opens on is tapped, though its button takes a while to work", async ({
  page,
}) => {
  const welcome = () => {
    setTimeout(() => {
      document.body.innerHTML =
        "<h1>Seja bem-vindo(a) ao Meu Alelo</h1><button><span>Entrar</span></button><button>Quero me cadastrar</button>";
      setTimeout(() => {
        const [enter, join] = document.querySelectorAll("button");
        if (enter) enter.onclick = () => location.assign("https://login.alelo.com.br/login.do");
        if (join) join.onclick = () => location.assign("https://login.alelo.com.br/cadastro");
      }, 700);
    }, 700);
  };
  await page.route("**/*", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: route.request().url().includes("login.")
        ? "<p>CPF</p>"
        : `<!doctype html><body><style>button{text-transform:uppercase}</style></body><script>(${welcome})()</script>`,
    }),
  );
  await page.goto("https://www.meualelo.com.br/");
  await page.evaluate(raw("alelo_entrar.js"));
  await page.waitForURL("https://login.alelo.com.br/login.do", { timeout: 10_000 });
});

test("a site that stays on its welcome after the sign-in is entered once more", async ({
  page,
}) => {
  await page.clock.install();
  await page.route("**/*", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><button onclick='window.taps = (window.taps ?? 0) + 1'>ENTRAR</button>",
    }),
  );
  const taps = () => page.evaluate(() => (window as unknown as { taps?: number }).taps);
  await page.goto("https://www.meualelo.com.br/?code=x");
  await page.evaluate(visit);
  await page.clock.runFor(9_000);
  expect(await taps()).toBeUndefined();
  await page.clock.runFor(30_000);
  expect(await taps()).toBe(1);
  expect(await page.evaluate(() => (window as unknown as { neko: Neko }).neko)).toMatchObject({
    failed: "no cards",
    where: "cards, movements 0, answers none, buttons 0, page /",
  });
});

for (const [why, stop] of [
  ["the owner taps by hand", (page: Page) => page.mouse.click(5, 5)],
  [
    "the site is at the cards",
    (page: Page) => page.evaluate(() => history.pushState({}, "", "/home")),
  ],
] as const)
  test(`the welcome is not tapped again once ${why}`, async ({ page }) => {
    await page.clock.install();
    await page.route("**/*", (route) =>
      route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: "<!doctype html><button onclick='window.taps = (window.taps ?? 0) + 1'>ENTRAR</button>",
      }),
    );
    const taps = () => page.evaluate(() => (window as unknown as { taps: number }).taps);
    await page.goto("https://www.meualelo.com.br/");
    await page.evaluate(raw("alelo_entrar.js"));
    await page.clock.runFor(2_100);
    expect(await taps()).toBe(2);
    await stop(page);
    await page.clock.runFor(10_000);
    expect(await taps()).toBe(2);
  });
