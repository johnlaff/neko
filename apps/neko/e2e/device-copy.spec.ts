import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { API, projection } from "./fixtures.ts";

// The copy of the last answers the real service worker keeps on this device (public/sw.js), and
// the start that draws from it before the network answers (web/warm.ts).
test.use({ serviceWorkers: "allow" });

/** Answers the API for the page and its service worker; `hold` keeps every answer waiting. */
const serve = async (context: BrowserContext) => {
  const net = { hold: false };
  await context.route("**/api/**", async (route) => {
    if (net.hold) return;
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/projection")
      return route.fulfill({ contentType: "application/json", body: projection });
    if (pathname in API) return route.fulfill({ json: API[pathname] });
    return route.fulfill({ status: 204 });
  });
  return net;
};

/** A first visit, then one the service worker answers, so its copies are on the device. */
const visitTwice = async (page: Page) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.reload();
  await expect(page.locator("#h-dial")).toBeVisible();
  await page.waitForFunction(async () => (await caches.match("/api/projection")) !== undefined);
};

test("opens on this device's last copy, before the network answers", async ({ page, context }) => {
  const net = await serve(context);
  await visitTwice(page);
  net.hold = true;
  await page.reload();
  await expect(page.locator("#h-dial")).toBeVisible();
  await expect(page.locator(".masthead .read")).toContainText("Planilha lida");
});

test("a copy an older build asked for is left alone", async ({ page, context }) => {
  await serve(context);
  await visitTwice(page);
  // What an older build kept, with fields this one no longer finds.
  await page.evaluate(async () => {
    const name = (await caches.keys()).find((k) => k.startsWith("neko-data-")) ?? "";
    const old = new Request("/api/projection", { headers: { "x-neko-build": "older" } });
    await (await caches.open(name)).put(old, Response.json({ today: "2026-10-04" }));
  });
  await page.reload();
  await expect(page.locator("#h-dial")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Esta tela travou");
});
