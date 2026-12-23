import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";

/**
 * What the Android app runs on Livelo's statement (res/raw/livelo.js), in a real browser, on an
 * invented copy of the part it uses: the card of the points to expire, and the list it opens, ten days
 * at a time, whose "next" goes from the second page back to the first, as Livelo's does.
 */
const list = readFileSync(
  join(import.meta.dirname, "../../android/app/src/main/res/raw/livelo.js"),
  "utf8",
);

const statement = (days: number) => {
  const page = () => {
    const all = Array.from({ length: DAYS }, (_, i) => ({
      expirationDate: `${String((i % 28) + 1).padStart(2, "0")}/${String(Math.floor(i / 28) + 1).padStart(2, "0")}/2027`,
      amount: i ? "15" : "1.200",
    }));
    const card = document.querySelector("#pointsDetailsTitletrue")?.closest("section");
    const details = card?.querySelector("button");
    if (details)
      details.onclick = () => {
        details.remove();
        document.dispatchEvent(new CustomEvent("TO_EXPIRE", { detail: all }));
      };
    document.addEventListener("TO_EXPIRE", (e) => {
      const show = (at: number) => {
        const rows = (e as CustomEvent<typeof all>).detail.slice(at * 10 - 10, at * 10);
        const main = document.querySelector("main");
        if (!main) return;
        main.innerHTML = `${rows.map((d) => `<p>Expira em ${d.expirationDate} - ${d.amount} pontos</p>`).join("")}<button>Próximo</button>`;
        const next = main.querySelector("button");
        if (next) next.onclick = () => show(at === 1 ? 2 : 1);
      };
      show(1);
    });
  };
  return `<!doctype html><meta charset="utf-8">
    <section><div><h3 id="pointsDetailsTitlefalse">Pontos a receber</h3></div><div><button>Ver detalhes</button></div></section>
    <section><div><h3 id="pointsDetailsTitletrue">Pontos a expirar</h3></div><div>${days ? "<button>Ver detalhes</button>" : ""}</div></section>
    <main></main><script>(${page.toString().replace("DAYS", String(days))})()</script>`;
};
declare const DAYS: number;

const read = async (page: Page, days: number) => {
  await page.route("**/*", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: statement(days) }),
  );
  await page.goto("https://www.livelo.com.br/extrato");
  return page.evaluate<string>(list);
};

test("Ver na Livelo reads every day of the list, past the page it shows", async ({ page }) => {
  const days = (await read(page, 45)).split("\n");
  expect(days).toHaveLength(45);
  expect(new Set(days).size).toBe(45);
  expect([days[0], days[44]]).toEqual(["01/01/2027 - 1.200", "17/02/2027 - 15"]);
  await expect(page.locator("main p")).toHaveCount(10);
});

test("Ver na Livelo reads no day of a statement without the list", async ({ page }) => {
  expect(await read(page, 0)).toBe("");
});
