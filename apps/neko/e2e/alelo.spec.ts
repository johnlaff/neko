import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";

/**
 * What the Android app runs on Alelo's site (res/raw/alelo.js), in a real browser, on an invented
 * copy of the site: the same words in the same order, five movements until the period is changed and
 * ten at a time after it. No request leaves the test.
 */
const visit = readFileSync(
  join(import.meta.dirname, "../../android/app/src/main/res/raw/alelo.js"),
  "utf8",
);

interface Neko {
  readonly cards: readonly string[];
  readonly done: boolean;
  readonly failed?: string;
}

/** The invented site; `dead` is a "Ver mais" that brings nothing. */
const site = (dead: boolean) => {
  const page = () => {
    const cards = [
      { id: "a1", name: "Alimentação", last4: "1111", balance: "R$ 470,55", moves: 3 },
      { id: "b2", name: "Refeição", last4: "2222", balance: "R$ 802,00", moves: 23 },
    ];
    const root = document.body;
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
        b.onclick = () => {
          history.pushState({}, "", `/extrato/${b.dataset.id}`);
          statement();
        };
    };
    const statement = (long = false, pages = 1) => {
      const c = cards.find((x) => location.pathname.endsWith(x.id));
      if (!c) return;
      const n = Math.min(c.moves, long ? pages * 10 : 5);
      root.innerHTML = `<p>Olá, Fulana</p>${card(c)}<p>SALDO DISPONÍVEL</p><p>${c.balance}</p>
        <p>Alelo ${c.name}</p><p>Saldo disponível</p><p>${c.balance}</p>
        ${c.name === "Refeição" ? "<p>Gasto diário sugerido</p><p>R$ 32,08</p>" : ""}
        <p>Último benefício</p><p>30/09/2026 - R$ 880,00</p><p>Próximo benefício</p><p>A confirmar</p>
        <p>Exibindo:</p><select><option value="5">Últimas 5 transações</option><option value="15">Últimos 15 dias</option><option value="1">Último mês</option><option value="4">Últimos 4 meses</option></select>
        ${list(n)}${long && n < c.moves ? "<button>VER MAIS</button>" : ""}
        <p>Central de Atendimento</p><p>4000 0000</p>`;
      const select = root.querySelector("select");
      if (select) {
        select.value = long ? "4" : "5";
        select.onchange = () => setTimeout(() => statement(select.value === "4"), 200);
      }
      const more = [...root.querySelectorAll("button")].at(-1);
      if (more && !DEAD) more.onclick = () => setTimeout(() => statement(true, pages + 1), 100);
    };
    addEventListener("popstate", home);
    home();
  };
  return `<!doctype html><meta charset="utf-8"><body></body><script>(${page.toString().replace("DEAD", String(dead))})()</script>`;
};
declare const DEAD: boolean;

const run = async (page: Page, dead = false) => {
  await page.route("**/*", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: site(dead) }),
  );
  await page.goto("https://www.meualelo.com.br/home");
  await page.evaluate(visit);
  await page.waitForFunction(() => (window as unknown as { neko: Neko }).neko.done, null, {
    timeout: 60_000,
  });
  return page.evaluate(() => (window as unknown as { neko: Neko }).neko);
};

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

test("Ver na Alelo says it failed when the site keeps movements back", async ({ page }) => {
  test.setTimeout(90_000);
  expect((await run(page, true)).failed).toBe("no more");
});
