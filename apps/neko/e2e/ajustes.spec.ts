import { expect, type Page, test } from "@playwright/test";
import { API, open, projection } from "./fixtures.ts";

// Ajustes: the list with how each part stands, and a page for each (specs/010-ajustes).

const settings = API["/api/settings"] as Record<string, unknown>;
const withSettings = (more: Record<string, unknown>) => ({
  ...API,
  "/api/settings": { ...settings, ...more },
});
/** The Diário previsto off, so the ceiling is what Hoje follows. */
const noPrevisto = () => {
  const d = JSON.parse(projection);
  d.previsto.on = false;
  return JSON.stringify(d);
};
const change = (page: Page, path = "/api/settings") =>
  page.waitForRequest((r) => new URL(r.url()).pathname === path && r.method() !== "GET");
/** A change to the settings waits for `answer`, as on a slow network. */
const slow = async (page: Page) => {
  let answer = () => {};
  const held = new Promise<void>((done) => {
    answer = done;
  });
  await page.route("**/api/settings", async (route) => {
    if (route.request().method() === "PATCH") await held;
    await route.fallback();
  });
  return () => answer();
};
const title = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

test("each part tells how it stands, opens its page and gives the keys back", async ({ page }) => {
  const errors = await open(page, "/ajustes");
  const row = (name: RegExp) => page.locator("main").getByRole("link", { name });
  await expect(row(/^Cálculo de Hoje/)).toContainText("Diário previsto de R$ 95,00 por dia");
  await expect(row(/^Cartões/)).toContainText("fechamento estimado");
  await expect(row(/^Cartões/)).toContainText("Confirmar");
  await expect(row(/^Bancos e contas/)).toContainText("Banco Azul");
  await expect(row(/^Bia/)).toContainText("Cartão Verde · 2 compras divididas");
  for (const name of [
    "Cálculo de Hoje",
    "Planilha e lançamentos",
    "Cartões",
    "Bancos e contas",
    "Notificações e atalhos",
    "Segurança e acesso",
    "Ajuda",
    "Bia",
    "Adicionar pessoa",
  ]) {
    await row(new RegExp(`^${name}`)).click();
    await expect(title(page, name)).toBeFocused();
    await page.getByRole("button", { name: "Voltar" }).click();
    await expect(row(new RegExp(`^${name}`))).toBeFocused();
  }
  expect(errors).toEqual([]);
});

test("a page opened from its address goes back to the list, not out of Ajustes", async ({
  page,
}) => {
  const errors = await open(page, "/ajustes?p=uso");
  await expect(title(page, "Uso do Neko")).toBeVisible();
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(title(page, "Segurança e acesso")).toBeVisible();
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(title(page, "Ajustes")).toBeVisible();
  expect(errors).toEqual([]);
});

test("values hidden stay hidden in the list and in the pages", async ({ page }) => {
  const errors = await open(page, "/ajustes", noPrevisto(), withSettings({ cycleBudget: 250_000 }));
  const row = page.getByRole("link", { name: /^Cálculo de Hoje/ });
  await expect(row).toContainText("Teto de R$ 2.500,00 · cartões e Pix");
  await page.getByRole("button", { name: "Esconder valores" }).first().click();
  await expect(row).toContainText("Teto de R$ ••••");
  await row.click();
  await expect(title(page, "Cálculo de Hoje")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/\d,\d\d/);
  expect(errors).toEqual([]);
});

test("the ceiling is set in its sheet, and choosing the card's bill takes it off", async ({
  page,
}) => {
  const errors = await open(page, "/ajustes?p=hoje", noPrevisto());
  const bill = page.getByRole("radio", { name: "A fatura do cartão principal" });
  await expect(bill).toBeChecked();
  await page.getByRole("radio", { name: "Quanto ainda cabe no teto" }).click();
  const sheet = page.getByRole("dialog", { name: "Teto do mês" });
  // Nothing is chosen before there is an amount.
  await expect(sheet.getByRole("button", { name: "Salvar" })).toBeDisabled();
  await sheet.getByRole("textbox").fill("2.500,00");
  let sent = change(page);
  await sheet.getByRole("button", { name: "Salvar" }).click();
  expect((await sent).postDataJSON()).toEqual({ cycleBudget: 250_000 });
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("radio", { name: "Quanto ainda cabe no teto" })).toBeChecked();
  await expect(page.getByText("Teto de R$ 2.500,00")).toBeVisible();
  sent = change(page);
  await bill.click();
  expect((await sent).postDataJSON()).toEqual({ cycleBudget: null });
  await expect(bill).toBeChecked();
  expect(errors).toEqual([]);
});

test("a change that did not reach the Worker says so and goes back", async ({ page }) => {
  const errors = await open(page, "/ajustes?p=planilha");
  const writing = page.getByRole("switch", { name: /Lançar pelo Neko/ });
  await expect(writing).toBeChecked();
  await page.route("**/api/settings", (route) => route.fulfill({ status: 503, json: {} }));
  await writing.click();
  await expect(page.getByRole("alert")).toHaveText("Não salvou. Tente de novo");
  await expect(writing).toBeChecked();
  expect(errors.filter((e) => !e.includes("503"))).toEqual([]);
});

test("a card's closing day is confirmed on its own card", async ({ page }) => {
  const errors = await open(page, "/ajustes?p=cartoes");
  const card = page.getByRole("article", { name: "Cartão Azul" });
  await expect(card).toContainText("A confirmar");
  await card.getByRole("textbox", { name: "Dia" }).fill("45");
  await card.getByRole("button", { name: "Confirmar" }).click();
  await expect(card.getByRole("alert")).toHaveText("Use um dia de 1 a 31");
  await card.getByRole("textbox", { name: "Dia" }).fill("4");
  const sent = change(page);
  await card.getByRole("button", { name: "Confirmar" }).click();
  expect((await sent).postDataJSON()).toEqual({
    card: { name: "Cartão Azul", dueDay: 12, closingDay: 4 },
  });
  await expect(card).toContainText("Vence dia 12 · fecha dia 4");
  expect(errors).toEqual([]);
});

test("one card of the bank is tied at a time, since each tie sends the whole list", async ({
  page,
}) => {
  const errors = await open(page, "/ajustes?p=bancos");
  let answer = () => {};
  const held = new Promise<void>((done) => {
    answer = done;
  });
  await page.route("**/api/banks/cards", async (route) => {
    await held;
    await route.fulfill({ json: { ok: true } });
  });
  const first = page.getByRole("combobox", { name: /^Final 4321/ });
  const second = page.getByRole("combobox", { name: /^Final 8765/ });
  await expect(second).toBeEnabled();
  await first.selectOption({ index: 2 });
  await expect(second).toBeDisabled();
  answer();
  await expect(second).toBeEnabled();
  expect(errors).toEqual([]);
});

test("someone new is added with a colour, a card and a phone", async ({ page }) => {
  const errors = await open(page, "/ajustes");
  await page.getByRole("link", { name: /^Adicionar pessoa/ }).click();
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Falta o nome")).toBeVisible();
  await page.getByRole("textbox", { name: "Nome" }).fill("Caio");
  await page.getByRole("radio", { name: "Rosa" }).check({ force: true });
  await page.getByRole("switch", { name: /^Cartão Azul é de Caio/ }).click();
  const phone = page.getByRole("textbox", { name: "Celular, para mandar a conta" });
  await phone.fill("123");
  await phone.blur();
  await expect(page.getByText("Use o DDD e o número, como (11) 98765-4321")).toBeVisible();
  await phone.fill("(11) 98765-4321");
  const sent = change(page, "/api/settings/person");
  await page.getByRole("button", { name: "Salvar" }).click();
  expect((await sent).postDataJSON()).toEqual({
    was: null,
    person: { name: "Caio", color: "rose", phone: "5511987654321", cards: ["Cartão Azul"] },
  });
  await expect(page.getByRole("link", { name: /^Caio/ })).toContainText("Cartão Azul");
  expect(errors).toEqual([]);
});

test("a name already on the sheet's lines cannot change, and a refusal says why", async ({
  page,
}) => {
  const errors = await open(page, "/ajustes?p=pessoa&nome=Bia");
  await expect(page.getByRole("textbox", { name: "Nome" })).not.toBeEditable();
  await expect(page.getByText("O nome já está em linhas da planilha")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remover Bia" })).toHaveCount(0);
  await page.goto("/ajustes?p=pessoa");
  await page.route("**/api/settings/person", (route) =>
    route.fulfill({ status: 409, json: { error: "person-exists" } }),
  );
  await page.getByRole("textbox", { name: "Nome" }).fill("bia");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("alert")).toHaveText("Já existe bia em Pessoas. Use outro nome.");
  expect(errors.filter((e) => !e.includes("409"))).toEqual([]);
});

test("someone renamed on another device meanwhile is not brought back", async ({ page }) => {
  const errors = await open(page, "/ajustes?p=pessoa&nome=Bia");
  await page.route("**/api/settings/person", (route) =>
    route.fulfill({ status: 409, json: { error: "person-gone" } }),
  );
  const sent = change(page, "/api/settings/person");
  await page.getByRole("button", { name: "Salvar" }).click();
  // With the cards the page opened with, so only what it switched changes hands.
  expect((await sent).postDataJSON().was).toEqual({ name: "Bia", cards: ["Cartão Verde"] });
  await expect(page.getByText("Bia não está mais em Pessoas.")).toBeFocused();
  expect(errors.filter((e) => !e.includes("409"))).toEqual([]);
});

for (const where of ["this tab", "another tab"])
  test(`a save answered after the sign-out in ${where} keeps no photo`, async ({ page }) => {
    await open(page, "/ajustes?p=pessoa&nome=Bia");
    let answer = () => {};
    const held = new Promise<void>((done) => {
      answer = done;
    });
    await page.route("**/api/settings/person", async (route) => {
      await held;
      await route.fallback();
    });
    await page.locator("input[type=file]").setInputFiles({
      name: "foto.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        "base64",
      ),
    });
    await expect(page.getByRole("button", { name: "Trocar foto" })).toBeVisible();
    await page.getByRole("button", { name: "Salvar" }).click();
    if (where === "this tab") {
      await page.getByRole("button", { name: "Voltar" }).click();
      await page.getByRole("button", { name: "Sair deste aparelho" }).click();
      await page.getByRole("button", { name: "Sair", exact: true }).click();
      await expect(page.getByRole("button", { name: "Sair deste aparelho" })).toHaveCount(0);
    } else {
      // What a sign-out there leaves on the device.
      await page.evaluate(() => {
        localStorage.removeItem("neko.in");
        localStorage.removeItem("neko.photos");
      });
    }
    const late = page.waitForResponse("**/api/settings/person");
    answer();
    await (await late).finished();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => localStorage.getItem("neko.photos"))).toBeNull();
  });

test("a photo stays on this device, shows in Faturas and leaves with the session", async ({
  page,
}) => {
  const errors = await open(page, "/ajustes?p=pessoa&nome=Bia");
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.postData() ?? ""));
  const png = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 40;
    c.height = 20;
    c.getContext("2d")?.fillRect(0, 0, 40, 20);
    return c.toDataURL("image/png").split(",")[1] ?? "";
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "foto.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await expect(page.getByRole("button", { name: "Trocar foto" })).toBeVisible();
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.locator("#a-p-Bia .avatar img")).toBeVisible();
  expect(requests.some((b) => b.includes("base64"))).toBe(false);
  await page.goto("/faturas?m=2026-11&pessoa=Bia");
  await expect(page.locator(".avatar.person img").first()).toBeVisible();
  // A file that is not a picture says so and keeps the one there was.
  await page.goto("/ajustes?p=pessoa&nome=Bia");
  await page.locator("input[type=file]").setInputFiles({
    name: "nota.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("texto"),
  });
  await expect(page.getByRole("alert")).toContainText("Não deu para abrir essa imagem");
  await page.goto("/ajustes");
  await page.getByRole("button", { name: "Sair deste aparelho" }).click();
  // The safe answer has the keys.
  await expect(page.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("neko.photos"))).toBeNull();
  expect(errors).toEqual([]);
});

test("Mandar a conta opens the person's WhatsApp when their phone is known", async ({ page }) => {
  const d = JSON.parse(projection);
  d.people = [{ name: "Bia", color: "teal", phone: "5511987654321", cards: ["Cartão Verde"] }];
  const errors = await open(page, "/faturas?m=2026-11&pessoa=Bia", JSON.stringify(d));
  const send = page.getByRole("link", { name: "Mandar a conta para Bia" });
  const to = new URL((await send.getAttribute("href")) ?? "");
  expect(`${to.origin}${to.pathname}`).toBe("https://wa.me/5511987654321");
  expect(to.searchParams.get("text")).toContain("Oi, Bia! Sua parte nas faturas de");
  expect(errors).toEqual([]);
});

test("one-key shortcuts can be turned off on this device, a touch screen too", async ({ page }) => {
  const errors = await open(page, "/ajustes?p=avisos");
  const keys = page.getByRole("switch", { name: /Atalhos de uma tecla/ });
  await keys.click();
  await expect(keys).not.toBeChecked();
  await title(page, "Notificações e atalhos").click();
  const eye = page.getByRole("button", { name: /^(Esconder|Mostrar) valores$/ });
  await page.keyboard.press("v");
  await expect(eye).toHaveAccessibleName("Esconder valores");
  await keys.click();
  await title(page, "Notificações e atalhos").click();
  await page.keyboard.press("v");
  await expect(eye).toHaveAccessibleName("Mostrar valores");
  expect(errors).toEqual([]);
});

for (const [name, width, zoom] of [
  ["a small phone", 320, 1],
  ["the text at 200%", 390, 2],
] as const)
  test(`nothing runs off the side on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Page.enable");
    await cdp.send("Page.setFontSizes", {
      fontSizes: { standard: 16 * zoom, fixed: 13 * zoom },
    });
    const errors = await open(page, "/ajustes");
    for (const p of [
      "",
      "?p=voce",
      "?p=pessoa&nome=Bia",
      "?p=hoje",
      "?p=planilha",
      "?p=cartoes",
      "?p=bancos",
      "?p=avisos",
      "?p=seguranca",
      "?p=uso",
      "?p=ajuda",
    ]) {
      await page.goto(`/ajustes${p}`);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator("main .skeleton")).toHaveCount(0);
      const over = await page.evaluate(() =>
        [...document.querySelectorAll("main *")]
          .filter((e) => !e.closest(".sr-only") && e.getBoundingClientRect().right > innerWidth + 1)
          .map((e) => `${e.tagName}.${e.className}`),
      );
      expect(over, p).toEqual([]);
    }
    expect(errors).toEqual([]);
  });

test("the keyboard stays on a control while its change is saved, and a second press waits", async ({
  page,
}) => {
  const errors = await open(page, "/ajustes?p=planilha");
  let answer = await slow(page);
  let changes = 0;
  page.on("request", (r) => {
    if (r.method() === "PATCH") changes++;
  });
  const writing = page.getByRole("switch", { name: /^Lançar pelo Neko/ });
  await writing.focus();
  await page.keyboard.press("Space");
  await expect(writing).toHaveAttribute("aria-disabled", "true");
  await expect(writing).toBeFocused();
  await page.keyboard.press("Space");
  answer();
  await expect(writing).not.toHaveAttribute("aria-disabled");
  await expect(writing).not.toBeChecked();
  await expect(writing).toBeFocused();
  expect(changes).toBe(1);

  await page.goto("/ajustes?p=hoje");
  answer = await slow(page);
  const usual = page.getByRole("combobox", { name: "Cartão principal" });
  await usual.focus();
  await usual.selectOption("Cartão Verde");
  await expect(usual).toHaveAttribute("aria-disabled", "true");
  await expect(usual).toBeFocused();
  answer();
  await expect(usual).not.toHaveAttribute("aria-disabled");
  await expect(usual).toBeFocused();
  expect(errors).toEqual([]);
});

test("Automático says which card it is, on the list and on the page", async ({ page }) => {
  const errors = await open(page, "/ajustes", noPrevisto(), withSettings({ cycleBudget: null }));
  const row = page.getByRole("link", { name: /^Cálculo de Hoje/ });
  await expect(row).toContainText("Fatura do cartão principal · Cartão Azul");
  await row.click();
  await expect(page.getByRole("option", { name: "Automático (Cartão Azul)" })).toBeAttached();
  expect(errors).toEqual([]);
});

test("the question before leaving can be left with Esc, and a failed sign-out says so", async ({
  page,
}) => {
  const errors = await open(page, "/ajustes");
  const leave = page.getByRole("button", { name: "Sair deste aparelho" });
  const question = page.getByRole("group", { name: "Sair deste aparelho?" });
  await leave.click();
  await expect(question).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await expect(leave).toBeFocused();
  await expect(page).toHaveURL(/\/ajustes$/);
  await leave.click();
  await question.getByRole("button", { name: "Cancelar" }).click();
  await expect(leave).toBeFocused();
  await page.route("**/api/auth/logout", (route) => route.abort());
  await leave.click();
  await question.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Não saiu. Confira a conexão e tente de novo");
  await expect(title(page, "Ajustes")).toBeVisible();
  expect(errors.filter((e) => !e.includes("ERR_FAILED"))).toEqual([]);
});

test("the keyboard stays near what was answered when its control goes away", async ({ page }) => {
  const errors = await open(page, "/ajustes?p=cartoes");
  const card = page.getByRole("article", { name: "Cartão Azul" });
  await card.getByRole("textbox", { name: "Dia" }).fill("4");
  await page.keyboard.press("Enter");
  const change = card.getByRole("button", { name: "Trocar o dia em que o Cartão Azul fecha" });
  await expect(change).toBeFocused();
  await page.keyboard.press("Enter");
  // The word on the button is in its name, for who asks for it by voice.
  await expect(card.getByRole("button", { name: /^Fechar/ })).toHaveText("Fechar");

  const add = page.getByRole("link", { name: /^Adicionar pessoa/ });
  await page.goto("/ajustes");
  await add.click();
  await page.getByRole("textbox", { name: "Nome" }).fill("Caio");
  await page.getByRole("button", { name: "Salvar" }).click();
  await page.getByRole("link", { name: /^Caio/ }).click();
  await page.getByRole("textbox", { name: "Nome" }).fill("Caetano");
  await page.getByRole("button", { name: "Salvar" }).click();
  const renamed = page.getByRole("link", { name: /^Caetano/ });
  await expect(renamed).toBeFocused();
  await renamed.click();
  await page.getByRole("button", { name: "Remover Caetano" }).click();
  await page.getByRole("button", { name: "Remover", exact: true }).click();
  await expect(add).toBeFocused();
  expect(errors).toEqual([]);
});

test("Salvar takes the keyboard to the first field to fix", async ({ page }) => {
  const errors = await open(page, "/ajustes?p=pessoa");
  const name = page.getByRole("textbox", { name: "Nome" });
  const phone = page.getByRole("textbox", { name: "Celular, para mandar a conta" });
  await phone.fill("123");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(name).toBeFocused();
  await name.fill("Caio");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(phone).toBeFocused();
  expect(errors).toEqual([]);
});

test("an amount is read whole with the text at 200%", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.enable");
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
  const errors = await open(page, "/ajustes?p=hoje", noPrevisto());
  await page.getByRole("button", { name: "Trocar o gasto por dia" }).click();
  const amount = page.getByRole("dialog").getByRole("textbox");
  await amount.fill("1.250,00");
  expect(await amount.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("the Diário previsto that did not reach the sheet is said after its sheet was closed", async ({
  page,
}) => {
  const errors = await open(page, "/ajustes?p=planilha");
  let answer = () => {};
  const held = new Promise<void>((done) => {
    answer = done;
  });
  await page.route("**/api/entries/previsto", async (route) => {
    await held;
    await route.fulfill({
      status: 503,
      json: { error: "busy", message: "A planilha está ocupada" },
    });
  });
  await page.getByRole("switch", { name: /^Diário previsto/ }).click();
  const ask = page.getByRole("alertdialog", { name: "Desligar o Diário previsto?" });
  await ask.getByRole("button", { name: "Apagar o previsto" }).click();
  await ask.getByRole("button", { name: "Cancelar" }).click();
  await expect(ask).toBeHidden();
  answer();
  await expect(page.locator(".toast")).toContainText(/planilha|Tente/);
  await expect(page.getByRole("switch", { name: /^Diário previsto/ })).toBeChecked();
  expect(errors.filter((e) => !e.includes("503"))).toEqual([]);
});
