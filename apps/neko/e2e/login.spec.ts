import { expect, type Page, test } from "@playwright/test";
import { API, projection } from "./fixtures.ts";

// Signing in with an access key, on the browser's own WebAuthn with a virtual authenticator; the
// Worker's half (the challenge, the check) is answered here and tested in test/passkey.test.ts.

/** Answers the API; `email` is who the session belongs to, null when nobody is signed in. */
const serve = async (page: Page, email: string | null) => {
  const net = {
    email,
    holdMe: false,
    failMe: false,
    /** Ends the first reading asked while it is set, answered as the session was when it was asked. */
    late: null as Promise<void> | null,
    sent: [] as { path: string; body: unknown }[],
  };
  const challenge = "ZGVzYWZpby1pbnZlbnRhZG8";
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() === "POST" && pathname.startsWith("/api/passkey"))
      net.sent.push({ path: pathname, body: request.postDataJSON() });
    if (pathname === "/api/me") {
      if (net.holdMe) return;
      if (net.failMe) return route.fulfill({ status: 500, json: { error: "unknown" } });
      return route.fulfill({ json: { email: net.email } });
    }
    if (pathname === "/api/passkey/register/options")
      return route.fulfill({
        json: {
          challenge,
          rp: { id: "localhost", name: "Neko" },
          user: { id: "ZG9ubw", name: "dono@example.com", displayName: "Neko" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }],
          authenticatorSelection: { residentKey: "required", userVerification: "required" },
        },
      });
    if (pathname === "/api/passkey/login/options")
      return route.fulfill({
        json: { challenge, rpId: "localhost", userVerification: "required", allowCredentials: [] },
      });
    if (pathname.endsWith("/verify")) {
      net.email = "dono@example.com";
      return route.fulfill({ json: { email: net.email } });
    }
    if (pathname === "/api/projection") {
      const { email: who, late } = net;
      net.late = null;
      await late;
      return who === null
        ? route.fulfill({ status: 401, json: { error: "unauthorized" } })
        : route.fulfill({ contentType: "application/json", body: projection });
    }
    if (pathname in API) return route.fulfill({ json: API[pathname] });
    return route.fulfill({ status: 204 });
  });
  return net;
};

/** The device's own unlock: `verified` false is a finger the sensor does not know. */
const authenticator = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return (verified: boolean) =>
    cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: verified });
};

const enter = (page: Page) => page.getByRole("button", { name: "Entrar com digital ou rosto" });

test("an invite makes the access key, and the key opens Neko on the next visit", async ({
  page,
}) => {
  await authenticator(page);
  const net = await serve(page, null);
  await page.goto("/?convite=convite-de-teste");
  await page.getByRole("button", { name: "Criar chave de acesso" }).click();
  await expect(page.locator("#h-dial")).toBeVisible();
  // The button left with the login: the keys are on the screen's name.
  await expect(page.locator("main h1")).toBeFocused();
  // The invite leaves the address with the login, so a reload never tries it again.
  expect(new URL(page.url()).search).toBe("");
  expect(net.sent[0]).toEqual({
    path: "/api/passkey/register/options",
    body: { invite: "convite-de-teste" },
  });
  expect(net.sent[1]?.body).toMatchObject({ invite: "convite-de-teste" });
  // The session ends on the server: the next opening falls to the login, and the key opens it.
  net.email = null;
  await page.reload();
  await enter(page).click();
  await expect(page.locator("#h-dial")).toBeVisible();
  expect(net.sent.map((s) => s.path)).toEqual([
    "/api/passkey/register/options",
    "/api/passkey/register/verify",
    "/api/passkey/login/options",
    "/api/passkey/login/verify",
  ]);
});

test("a refusal says so over the button, which keeps the keyboard", async ({ page }) => {
  await authenticator(page);
  await serve(page, null);
  await page.goto("/");
  await enter(page).focus();
  // No key on this device: the browser refuses, as when the unlock is cancelled.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toHaveText(
    "Não entrou. Tente de novo ou, se este aparelho ainda não tem a chave de acesso, abra o link do convite.",
  );
  await expect(enter(page)).toBeFocused();
});

test("a device that was signed in opens on its tabs, before the session answers", async ({
  page,
}) => {
  const net = await serve(page, "dono@example.com");
  await page.goto("/");
  await expect(page.locator("#h-dial")).toBeVisible();
  net.holdMe = true;
  await page.reload();
  await expect(page.locator("#h-dial")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Telas" })).toBeVisible();
  // A session that ended is found by the first call that needs it: the login, and no numbers.
  net.email = null;
  await page.reload();
  await expect(enter(page)).toBeVisible();
  await expect(page.locator("#h-dial")).toHaveCount(0);
});

test("a device nobody signed in on shows the mark until the session answers", async ({ page }) => {
  const net = await serve(page, null);
  net.holdMe = true;
  await page.clock.install();
  await page.goto("/");
  await expect(page.getByRole("main", { name: "Abrindo o Neko" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Telas" })).toHaveCount(0);
  // An answer that does not come says so, with a way out.
  await page.clock.runFor(8_500);
  await expect(page.getByRole("status")).toHaveText("Está demorando. Recarregar");
  net.holdMe = false;
  await page.getByRole("button", { name: "Recarregar" }).click();
  await expect(enter(page)).toBeVisible();
});

test("a spent invite gives way to the login, for who already has the key", async ({ page }) => {
  const net = await serve(page, null);
  await page.route("**/api/passkey/register/options", (route) =>
    route.fulfill({ status: 403, json: { error: "invite-invalid" } }),
  );
  await authenticator(page);
  await page.goto("/?convite=convite-de-teste");
  await page.getByRole("button", { name: "Criar chave de acesso" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Este convite expirou ou já foi usado. Se este aparelho já tem a chave de acesso, é só entrar.",
  );
  await expect(enter(page)).toBeFocused();
  expect(new URL(page.url()).search).toBe("");
  await page.reload();
  await expect(enter(page)).toBeVisible();
  expect(net.sent).toEqual([]);
});

test("the login reads whole at 200% text on a small phone", async ({ page }) => {
  await serve(page, null);
  await page.setViewportSize({ width: 320, height: 568 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32 } });
  await page.goto("/");
  await enter(page).scrollIntoViewIfNeeded();
  await expect(enter(page)).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("a session check that failed does not keep the key from opening Neko", async ({ page }) => {
  await authenticator(page);
  const net = await serve(page, null);
  await page.goto("/?convite=convite-de-teste");
  await page.getByRole("button", { name: "Criar chave de acesso" }).click();
  await expect(page.locator("#h-dial")).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  net.email = null;
  net.failMe = true;
  await page.reload();
  await expect(enter(page)).toBeVisible();
  net.failMe = false;
  await enter(page).click();
  await expect(page.locator("#h-dial")).toBeVisible();
});

test("what the ended session refuses late does not undo a new sign-in", async ({ page }) => {
  await authenticator(page);
  const net = await serve(page, null);
  await page.goto("/?convite=convite-de-teste");
  await page.getByRole("button", { name: "Criar chave de acesso" }).click();
  await expect(page.locator("#h-dial")).toBeVisible();
  net.email = null;
  let answer = () => {};
  net.late = new Promise((resolve) => {
    answer = resolve;
  });
  // The session answers once the reading is on its way: on a fast answer it would never be asked.
  const asked = page.waitForRequest("**/api/projection");
  await page.route("**/api/me", async (route) => {
    await asked;
    await route.fallback();
  });
  await page.reload();
  await enter(page).click();
  await expect(page.locator("#h-dial")).toBeVisible();
  const refused = page.waitForResponse((r) => r.status() === 401);
  answer();
  await refused;
  await page.waitForTimeout(300);
  await expect(page.locator("#h-dial")).toBeVisible();
  await expect(enter(page)).toHaveCount(0);
});

test("signing out before the session answers ends in the login, for good", async ({ page }) => {
  const net = await serve(page, "dono@example.com");
  await page.goto("/");
  await expect(page.locator("#h-dial")).toBeVisible();
  // The first question about the session answers only after the sign-out, as it stood before it.
  let answer = () => {};
  const late = new Promise<void>((resolve) => {
    answer = resolve;
  });
  let asked = 0;
  await page.route("**/api/me", async (route) => {
    asked += 1;
    if (asked > 1) return route.fulfill({ json: { email: net.email } });
    await late;
    await route.fulfill({ json: { email: "dono@example.com" } }).catch(() => {});
  });
  await page.route("**/api/auth/logout", (route) => {
    net.email = null;
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/ajustes");
  await page.getByRole("button", { name: "Sair deste aparelho" }).click();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(enter(page)).toBeVisible();
  answer();
  await page.waitForTimeout(300);
  await expect(enter(page)).toBeVisible();
  await page.reload();
  await expect(enter(page)).toBeVisible();
});
