import { expect, type Page, test } from "@playwright/test";
import type { Story } from "../src/shared/types.ts";
import { API, changed, open, projection } from "./fixtures.ts";
import { everyStory } from "./moments.ts";

// "Virar o mês" and the moments (specs/009-momentos): when they open, how they turn and go.

const stories = everyStory(JSON.parse(projection));
const story = (name: string): Story => {
  const s = stories[name];
  if (!s) throw new Error(`no story called ${name}`);
  return s;
};
const withMoment = (name: string) =>
  changed((d) => {
    d.moments = { now: story(name), recent: [] };
  });
/** The ids the site says were told. */
const told = (page: Page) => {
  const ids: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/moments/seen") ids.push(r.postDataJSON().id);
  });
  return ids;
};
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });

test("the first opening of the day tells the moment, once", async ({ page }) => {
  const ids = told(page);
  const errors = await open(page, "/", withMoment("ano"));
  const d = dialog(page, "Seu 2026");
  await expect(d).toBeVisible();
  // The page's title takes the focus, so it is read and the keyboard starts there.
  await expect(d.getByRole("heading", { level: 2 })).toBeFocused();
  expect(ids).toEqual(["ano:2026"]);
  await d.getByRole("button", { name: "Fechar" }).click();
  await expect(d).toBeHidden();
  // Told, it is gone from Hoje: neither open nor waiting.
  await expect(page.getByRole("complementary", { name: "Momento" })).toHaveCount(0);
  await expect(page.locator("#h-dial")).toBeFocused();
  // A reading that still brings it (the Worker did not hear of it): it does not come back here,
  // and is said again, or the next one would never come.
  await page.reload();
  await expect.poll(() => ids).toEqual(["ano:2026", "ano:2026"]);
  await expect(page.getByRole("complementary", { name: "Momento" })).toHaveCount(0);
  await expect(d).toHaveCount(0);
  // Another opening the same day, with another one: it waits in a line, it does not take the screen.
  await page.route("**/api/projection", (route) =>
    route.fulfill({ contentType: "application/json", body: withMoment("reserva") }),
  );
  await page.reload();
  await expect(page.getByRole("complementary", { name: "Momento" })).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a notification, a tap before the reading and another screen keep it in a line", async ({
  page,
}) => {
  const line = page.getByRole("complementary", { name: "Momento" });
  await open(page, "/#aviso", withMoment("mes"));
  await expect(line).toContainText("Resumo de setembro");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  // The mark is only for this opening: the address goes back to Hoje's.
  expect(new URL(page.url()).hash).toBe("");
  // Already in use when the sheet comes.
  let answer = () => {};
  const held = new Promise<void>((done) => {
    answer = done;
  });
  await page.route("**/api/projection", async (route) => {
    await held;
    await route.fulfill({ contentType: "application/json", body: withMoment("mes") });
  });
  await page.reload();
  await page.mouse.click(200, 500);
  answer();
  await expect(line).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("the line opens the story or sets it aside for good", async ({ page }) => {
  const ids = told(page);
  await open(page, "/#aviso", withMoment("reserva"));
  const line = page.getByRole("complementary", { name: "Momento" });
  await line.getByRole("button", { name: "A reserva chegou a 3 meses de custo de vida" }).click();
  const d = dialog(page, "Reserva");
  await expect(d).toBeVisible();
  // One page: no progress, no hint, and the button ends it.
  await expect(d.locator(".story-progress")).toHaveCount(0);
  await d.getByRole("button", { name: "Continuar" }).click();
  await expect(d).toBeHidden();
  await expect(line).toHaveCount(0);
  expect(ids).toEqual(["reserva:2026:3"]);
  await page.goto("about:blank");
  await page.route("**/api/projection", (route) =>
    route.fulfill({ contentType: "application/json", body: withMoment("dias") }),
  );
  await page.goto("/#aviso");
  await line.getByRole("button", { name: "Dispensar" }).click();
  await expect(line).toHaveCount(0);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect.poll(() => ids).toEqual(["reserva:2026:3", "dias:30"]);
});

test("the button, the sides and the arrow keys turn the pages; Esc leaves", async ({ page }) => {
  await open(page, "/", withMoment("ano"));
  const d = dialog(page, "Seu 2026");
  const at = (n: number) => expect(d.locator(".story-head")).toContainText(`página ${n} de 6`);
  await at(1);
  await d.getByRole("button", { name: "Seguir" }).click();
  await at(2);
  const box = await d.boundingBox();
  if (!box) throw new Error("no box");
  const tap = (x: number) => page.mouse.click(box.x + box.width * x, box.y + box.height * 0.72);
  await tap(0.9);
  await at(3);
  await tap(0.1);
  await at(2);
  // The middle is for reading.
  await tap(0.5);
  await at(2);
  await page.keyboard.press("ArrowLeft");
  await at(1);
  await page.keyboard.press("ArrowLeft");
  await at(1);
  for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowRight");
  // The last page stays: only the button or the cross ends the story.
  await at(6);
  await expect(d.getByRole("heading", { level: 2 })).toBeFocused();
  await tap(0.9);
  await at(6);
  await expect(d.getByRole("button", { name: "Continuar" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(d).toHaveCount(0);
});

test("hidden values stay hidden in every page, and in what a screen reader hears", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("neko.hideValues", "1"));
  for (const name of ["mes", "economia", "ano", "reserva", "parcela"]) {
    await page.addInitScript(() => {
      localStorage.removeItem("neko.momentDay");
      localStorage.removeItem("neko.momentsTold");
    });
    await open(page, "/", withMoment(name));
    await page.reload();
    const d = dialog(page, story(name).label);
    for (const p of story(name).pages) {
      await expect(d.getByRole("heading", { level: 2 })).toBeVisible();
      expect(await d.textContent()).not.toMatch(/R\$\s?\d/);
      if (p !== story(name).pages.at(-1)) await d.getByRole("button", { name: "Seguir" }).click();
    }
  }
});

test("a store with an amount in its name is hidden where it is only heard too", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("neko.hideValues", "1"));
  const store = JSON.parse(
    JSON.stringify(story("parcela")).replaceAll("Celular da Vila", "Recarga R$ 57,00"),
  );
  await open(
    page,
    "/",
    changed((d) => {
      d.moments = { now: store, recent: [] };
    }),
  );
  const d = dialog(page, story("parcela").label);
  await expect(d).toBeVisible();
  expect(await d.innerHTML()).toContain("Recarga R$");
  expect(await d.innerHTML()).not.toContain("57,00");
});

test("the line in Hoje hides the amount in its name", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("neko.hideValues", "1"));
  const first = changed((d) => {
    d.moments = {
      now: { ...story("reserva"), name: "A reserva chegou a R$\u00a03.000,00" },
      recent: [],
    };
  });
  await open(page, "/#aviso", first);
  const line = page.getByRole("complementary", { name: "Momento" });
  await expect(line).toContainText("A reserva chegou a R$\u00a0••••");
});

test("a notice that opens Hoje at one of its parts keeps the moment in its line", async ({
  page,
}) => {
  await open(page, "/ajustes", withMoment("mes"));
  // The window comes to the front on Hoje, and only then goes to the notice's part.
  let answer = () => {};
  const held = new Promise<void>((done) => {
    answer = done;
  });
  await page.route("**/api/projection", async (route) => {
    await held;
    await route.fulfill({ contentType: "application/json", body: withMoment("mes") });
  });
  await page.goto("/");
  await page.evaluate(() => {
    window.location.hash = "#para-lancar";
  });
  answer();
  await expect(page.getByRole("complementary", { name: "Momento" })).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("the picture is seen before it goes, with no amount unless asked", async ({ page }) => {
  const errors = await open(page, "/", withMoment("ano"));
  const d = dialog(page, "Seu 2026");
  await d.getByRole("button", { name: "Seguir" }).click();
  await d.getByRole("button", { name: "Compartilhar" }).click();
  const sheet = dialog(page, "Compartilhar");
  const image = sheet.getByRole("img");
  await expect(image).toHaveAttribute("aria-label", /mês que mais sobrou/);
  await expect(image).not.toHaveAttribute("aria-label", /R\$/);
  const amounts = sheet.getByRole("switch", { name: /Mostrar valores/ });
  await expect(amounts).not.toBeChecked();
  await amounts.click();
  await expect(image).toHaveAttribute("aria-label", /Sobraram R\$/);
  const download = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Compartilhar" }).click();
  expect((await download).suggestedFilename()).toBe("neko-conquista.png");
  // Closing it goes back to the story, on the button that opened it.
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(d.getByRole("button", { name: "Compartilhar" })).toBeFocused();
  expect(errors).toEqual([]);
});

test("one switch in Ajustes turns them all off", async ({ page }) => {
  // Settings kept from before the switch existed do not have it: on is where it starts.
  expect(API["/api/settings"]).not.toHaveProperty("moments");
  const errors = await open(page, "/ajustes?p=avisos");
  const toggle = page.getByRole("switch", { name: /Virada do mês e conquistas/ });
  await expect(toggle).toBeChecked();
  const saved = page.waitForRequest(
    (r) => new URL(r.url()).pathname === "/api/settings" && r.method() !== "GET",
  );
  await toggle.click();
  expect((await saved).postDataJSON().moments).toBe(false);
  expect(errors).toEqual([]);
});

test("the way on keeps its word in forced colours", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  await open(page, "/", withMoment("mes"));
  const [ink, ground] = await page
    .getByRole("button", { name: "Seguir" })
    .evaluate((b) => [getComputedStyle(b).color, getComputedStyle(b).backgroundColor]);
  expect(ink).not.toBe(ground);
});

test("in a short window each page opens at its title, with the × in sight", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page, "/", withMoment("mes"));
  const d = dialog(page, "Virar o mês");
  for (const _ of [1, 2]) {
    await d.getByRole("button", { name: "Seguir" }).click();
    await expect(d.getByRole("heading", { level: 2 })).toBeInViewport({ ratio: 1 });
    await expect(d.getByRole("button", { name: "Fechar" })).toBeInViewport({ ratio: 1 });
  }
});

test("beside the card the sides turn the pages too; nothing there closes it", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, "/", withMoment("mes"));
  const d = dialog(page, "Virar o mês");
  const title = d.getByRole("heading", { level: 2 });
  const first = await title.textContent();
  // The title is there a frame before the ground beside the card: a click in between hits the page.
  await expect
    .poll(() => page.evaluate(() => document.elementFromPoint(1000, 400)?.className))
    .toBe("story");
  await page.mouse.click(1000, 400);
  await expect(title).not.toHaveText(first ?? "");
  await page.mouse.click(20, 400);
  await expect(title).toHaveText(first ?? "");
  await page.mouse.click(20, 400);
  await expect(d).toBeVisible();
});

test("a finger sideways turns the page; up and down it only scrolls", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await open(page, "/", withMoment("mes"));
  const title = dialog(page, "Virar o mês").getByRole("heading", { level: 2 });
  const first = await title.textContent();
  const cdp = await context.newCDPSession(page);
  const drag = async (dx: number, dy: number) => {
    const at = (k: number) => [{ x: 195 + dx * k, y: 500 + dy * k }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
    for (const k of [0.25, 0.5, 0.75, 1])
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(k) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await drag(20, -150);
  await expect(title).toHaveText(first ?? "");
  await drag(-120, 10);
  await expect(title).toHaveText(/Sobraram/);
  await drag(120, 10);
  await expect(title).toHaveText(first ?? "");
  await context.close();
});

test("a moment already told stays a week in the current month, with its amounts hidden", async ({
  page,
}) => {
  const ids = told(page);
  await page.addInitScript(() => localStorage.setItem("neko.hideValues", "1"));
  const again = { ...story("reserva"), name: "A reserva chegou a R$\u00a03.000,00" };
  const data = changed((d) => {
    d.moments = { now: null, recent: [again] };
  });
  const errors = await open(page, "/mes", data);
  const way = page.getByRole("button", { name: "A reserva chegou a R$\u00a0••••" });
  await way.click();
  const d = dialog(page, "Reserva");
  await d.getByRole("button", { name: "Continuar" }).click();
  await expect(d).toHaveCount(0);
  // The keyboard is back where it was, and nothing is told twice.
  await expect(way).toBeFocused();
  expect(ids).toEqual([]);
  // Only on today's month: a closed one has its own story.
  await page.goto("/mes?m=2026-09");
  await expect(page.getByRole("button", { name: "Ver o resumo de setembro" })).toBeVisible();
  await expect(way).toHaveCount(0);
  expect(errors).toEqual([]);
});
