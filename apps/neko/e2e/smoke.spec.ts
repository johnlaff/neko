import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { API, banked, ceiling, changed, cycle, open, projection } from "./fixtures.ts";
import { MIA_API } from "./mia.ts";

/** Items the queue only has at times (e2e/make-projection.ts): a question, and one from Mia. */
const queueStates = readFileSync(join(import.meta.dirname, "queue-states.json"), "utf8");

/** Ignorar, behind the item's "···". */
const ignore = async (page: Page) => {
  const queue = page.getByRole("region", { name: "Para lançar" });
  await queue.getByRole("button", { name: "Mais opções" }).click();
  await queue.getByRole("button", { name: "Ignorar" }).click();
};

for (const [path, heading] of [
  ["/", "Hoje"],
  ["/faturas", "Faturas"],
  ["/mes", "Mês"],
  ["/ajustes", "Ajustes"],
] as const) {
  test(`${path} renders from the projection without errors`, async ({ page }) => {
    const errors = await open(page, path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeAttached();
    await expect(page.locator("main")).not.toContainText("Esta tela travou");
    expect(errors).toEqual([]);
  });
}

/** Para lançar on the item with this name, through the list behind "1 de 6". */
const toItem = async (page: Page, name: string) => {
  await page.getByRole("button", { name: /^Escolher item/ }).click();
  await page.getByRole("dialog").getByRole("button", { name }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
};

test("Para lançar shows one item at a time, with what Lançar writes", async ({ page }) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  // What it is, how much, and the day's total in the sheet, before and after.
  await expect(queue.getByRole("button", { name: /^Lançar R\$/ })).toHaveCount(1);
  await expect(queue).toContainText("1 de 6");
  await expect(queue).toContainText("Feira do BairroPix · 3 outR$ 42,50");
  await expect(queue).toContainText("Diário de 3 outR$ 56,38vai paraR$ 98,88");
  await expect(queue.getByRole("button", { name: "Lançar R$ 42,50" })).toBeVisible();
  // A finger swipes the deck sideways, as on Android; a mouse drag or a short move does nothing.
  const swipe = async (from: number, to: number, pointerType = "touch") => {
    await queue.dispatchEvent("pointerdown", { pointerType, clientX: from, clientY: 300 });
    await queue.dispatchEvent("pointerup", { pointerType, clientX: to, clientY: 310 });
  };
  await swipe(300, 200);
  await expect(queue).toContainText("2 de 6");
  await swipe(200, 300, "mouse");
  await swipe(200, 240);
  await expect(queue).toContainText("2 de 6");
  await swipe(200, 300);
  await expect(queue).toContainText("1 de 6");
  // From a button inside the item, → pages and the focus lands on the deck's title.
  await queue.getByRole("button", { name: "Ajustar" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(queue).toContainText("2 de 6");
  await expect(queue.getByRole("heading", { name: "Para lançar" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(queue).toContainText("1 de 6");
  expect(errors).toEqual([]);
});

test("a bill that went up shows its purchases, every row in sight adding up", async ({ page }) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await toItem(page, "Fatura do Cartão Azul");
  await expect(queue).toContainText("Vence 12 nov");
  await expect(queue).toContainText("6 compras novas na fatura");
  await expect(queue).toContainText("Saída de 12 novR$ 2.838,07vai paraR$ 3.259,11");
  await expect(queue.getByRole("button", { name: "Lançar R$ 421,04" })).toBeVisible();
  // The three biggest, then one row worth all the rest: other purchases and the bank's 4 cents.
  await expect(queue).toContainText("Posto da Avenida3 outR$ 210,00");
  const rest = queue.getByText("Mais 3 compras e um ajuste");
  await expect(queue.locator(".q-rest > summary")).toContainText("R$ 31,69");
  await expect(queue.getByText("Uber *trip")).toBeHidden();
  await rest.click();
  await expect(queue).toContainText("Uber *trip3 outR$ 4,00");
  await expect(queue).toContainText("Arredondamento do banco−R$ 0,04");
  // Open, the row leaves its sum to the purchases under it, so what shows still adds up.
  await expect(queue.locator(".q-rest > summary > .q-value")).toBeHidden();
  expect(errors).toEqual([]);
});

test("a bill its purchases do not explain is a question, and the pick holds after a peek", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await toItem(page, "Fatura do Cartão Verde");
  await expect(queue).toContainText("De outra pessoa · vence 12 nov");
  await expect(queue).toContainText("R$ 1.637,81 acima do valor da planilha");
  await expect(queue).toContainText("No app do Cartão Verde, a fatura é R$ 2.000,00?");
  await expect(queue.getByRole("button", { name: "Sim, lançar" })).toBeVisible();
  await expect(queue.getByRole("button", { name: "Não, outro valor" })).toBeVisible();
  // Someone else's card: the bill and the payback go together unless only the bill is picked.
  const choice = queue.getByRole("group", { name: "O que lançar" });
  await expect(choice.getByRole("radio", { name: "Fatura e reembolso" })).toBeChecked();
  await expect(queue).toContainText("Na planilha, em 12 nov");
  await expect(queue).toContainText("ReembolsoR$ 537,26vai paraR$ 2.000,00");
  // ← and → move the pick inside the choice, not the deck.
  await choice.getByRole("radio", { name: "Fatura e reembolso" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(choice.getByRole("radio", { name: "Só a fatura" })).toBeChecked();
  await expect(choice.getByRole("radio", { name: "Só a fatura" })).toBeFocused();
  await expect(queue).toContainText("5 de 6");
  await expect(queue).toContainText("Saída de 12 nov");
  await expect(queue).not.toContainText("ReembolsoR$");
  await toItem(page, "Saldo do Nubank");
  await expect(queue).toContainText("6 de 6");
  await toItem(page, "Fatura do Cartão Verde");
  await expect(choice.getByRole("radio", { name: "Só a fatura" })).toBeChecked();
  // "···" opens under the head: the day in the sheet, and Ignorar.
  await queue.getByRole("button", { name: "Mais opções" }).click();
  await expect(queue.getByRole("link", { name: "Ver o dia na planilha" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(queue.getByRole("button", { name: "Ignorar" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(queue.getByRole("button", { name: "Ignorar" })).toHaveCount(0);
  await expect(queue.getByRole("button", { name: "Mais opções" })).toBeFocused();
  expect(errors).toEqual([]);
});

test("an answered item leaves with Desfazer, the next takes the focus and keeps its number", async ({
  page,
}) => {
  const data = JSON.parse(projection);
  const states = JSON.parse(queueStates);
  data.bank.queue.push(states.question);
  const errors = await open(page, "/", JSON.stringify(data));
  const queue = page.getByRole("region", { name: "Para lançar" });
  await toItem(page, "Fatura do Cartão Verde");
  // Hoje is read again after the launch, now without the launched item.
  const after = JSON.parse(JSON.stringify(data));
  after.bank.queue = after.bank.queue.filter(
    (i: { title: string }) => i.title !== "Fatura do Cartão Verde",
  );
  await page.route("**/api/projection", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(after) }),
  );
  const read = page.waitForResponse("**/api/projection");
  await queue.getByRole("button", { name: "Sim, lançar" }).click();
  await read;
  // The toast says what Desfazer would undo.
  await expect(
    page.getByRole("status").filter({ hasText: "Lançado: Fatura do Cartão Verde, R$ 2.000,00" }),
  ).toBeVisible();
  // The next one takes its place and its first answer the focus, and the count keeps its place
  // in the whole queue: a question about an account, naming it, with two even answers.
  await expect(queue).toContainText("Conta Banco Verde");
  await expect(queue).toContainText("6 de 7");
  await expect(queue.getByRole("button", { name: "Guarda", exact: true })).toBeFocused();
  await expect(queue.getByRole("button", { name: "Dia a dia", exact: true })).toBeVisible();
  // Ignorar takes an item away with Desfazer, like a launch.
  await ignore(page);
  await expect(
    page.getByRole("status").filter({ hasText: "Ignorado: Conta Banco Verde" }),
  ).toBeVisible();
  await expect(queue).toContainText("Saldo do Nubank");
  await expect(queue).toContainText("7 de 7");
  // The bill before keeps its number: answering the ones after it never renumbers it.
  await toItem(page, "Fatura do Cartão Azul");
  await expect(queue).toContainText("4 de 7");
  // Desfazer brings it back, even when the next read is the very one it was ignored on, and in
  // front. Z presses it from wherever the keyboard is, so it is never out of reach in its few
  // seconds.
  await expect(page.getByRole("button", { name: "Desfazer" })).toHaveAttribute(
    "aria-keyshortcuts",
    "Z",
  );
  await page.keyboard.press("z");
  await expect(queue.getByRole("button", { name: "Guarda", exact: true })).toBeVisible();
  await expect(queue).toContainText("6 de 7");
  expect(errors).toEqual([]);
});

test("a card's own chart opens its months, and Ajustes knows the banks", async ({ page }) => {
  const errors = await open(page, "/");
  await page.getByRole("link", { name: "Faturas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Por mês" })).toBeVisible();
  // A bar picks its month: the total and the cards are that month's.
  await page.getByRole("button", { name: /^Dezembro:.*já na planilha$/ }).click();
  await expect(page.getByRole("heading", { name: "Saem da conta em dezembro" })).toBeVisible();
  await page.getByRole("link", { name: /^Cartão Azul, .*: abrir a fatura$/ }).click();
  await expect(page.getByRole("heading", { name: "Cartão Azul", exact: true })).toBeFocused();
  await expect(page.getByText("Fatura de dezembro · vence 12 dez")).toBeVisible();
  // Ajustes is reached from Hoje's top, not from the tabs.
  await page.getByRole("link", { name: "Hoje", exact: true }).click();
  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
  await page.getByRole("link", { name: /^Bancos e contas/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bancos e contas" })).toBeFocused();
  await expect(page.getByRole("combobox", { name: /Azul Platinum/ })).toHaveValue("Cartão Azul");
  await expect(page.getByRole("combobox", { name: /Conta corrente/ })).toHaveValue("corrente");
  expect(errors).toEqual([]);
});

test("the Diário previsto paces the month, closes the day and asks for its review", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const top = page.locator(".state-top");
  await expect(page.getByRole("heading", { name: "Ainda cabem no Diário" })).toBeVisible();
  await expect(top).toHaveAttribute("data-tone", "attention");
  await expect(top.locator(".bar-ends")).toHaveText("Gasto R$ 732,20Mês R$ 2.945,00");
  // Ahead of it, and only then: what is left by the days left, with the why under it.
  await expect(top.locator(".top-box")).toHaveText(
    "R$ 81,95 por dia até o fim do mêsEram R$ 95,00. Até ontem, saíram R$ 352,20 a mais.",
  );
  // How it is counted is one tap away, with the pace in words, and gives the keyboard back.
  const how = top.getByRole("button", { name: "24% usado, como é calculado" });
  await how.click();
  const sheet = page.getByRole("dialog", { name: "Como é calculado" });
  await expect(sheet).toContainText("O previsto até ontem era R$ 380,00");
  await expect(sheet).toContainText("Planilha lida");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(how).toBeFocused();
  const queue = page.getByRole("region", { name: "Para lançar" });
  await toItem(page, "Diário de 4 out");
  await expect(queue).toContainText("Diário de 4 outR$ 95,00vai paraR$ 0,00");
  const review = page.getByRole("region", { name: "Seu dia tem custado R$ 100,00" });
  await expect(review).toContainText("Diário previsto · a cada 3 meses");
  await expect(review).toContainText(
    "Desde 7 jul. O previsto é R$ 95,00. Usar grava o novo valor nos dias que vêm, até dezembro de 2026.",
  );
  await expect(review.getByRole("button", { name: "Usar R$ 100,00" })).toBeVisible();
  // Keeping writes nothing, and says why the panel goes.
  await review.getByRole("button", { name: /^Manter/ }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Mantido. O Neko pergunta de novo em 3 meses" }),
  ).toBeVisible();
  // The keyboard goes on to the next days, not back to the top of the page.
  await expect(page.getByRole("heading", { name: "Próximos 7 dias" })).toBeFocused();
  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
  await page.getByRole("link", { name: /^Planilha e lançamentos/ }).click();
  await expect(page.getByRole("switch", { name: /Diário previsto/ })).toBeChecked();
  await page.getByRole("button", { name: "Trocar o valor por dia" }).click();
  await expect(page.getByRole("dialog", { name: "Diário previsto" })).toContainText(
    "você gastou em média R$ 100,00 por dia",
  );
  expect(errors).toEqual([]);
});

test("Parar on Mia 2 keeps a question typed during her answer, unsent", async ({ page }) => {
  const errors = await open(page, "/mia", projection, MIA_API);
  const asked: string[] = [];
  // She takes her time: the answer is still on its way when Parar is tapped.
  await page.route("**/api/mia2", async (route) => {
    asked.push(route.request().postDataJSON().pergunta);
    await new Promise((r) => setTimeout(r, 5_000));
    await route.fulfill({ status: 200, body: "" }).catch(() => undefined);
  });
  await page.getByRole("button", { name: "Quanto ainda cabe este mês?" }).click();
  const field = page.getByRole("textbox", { name: "Pergunta para a Mia" });
  await field.fill("E a fatura de dezembro?");
  await field.press("Enter");
  await expect(page.locator("p.mia-held")).toHaveText("Sua pergunta vai quando ela terminar.");
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByText("Você parou esta resposta")).toBeVisible();
  await expect(field).toHaveValue("E a fatura de dezembro?");
  await expect(page.getByRole("button", { name: "Enviar", exact: true })).toBeEnabled();
  expect(asked).toEqual(["Quanto ainda cabe este mês?"]);
  expect(errors).toEqual([]);
});

test("Posso comprar on Mia 2 starts the question in the field and sends nothing", async ({
  page,
}) => {
  const errors = await open(page, "/mia", projection, MIA_API);
  await expect(page.getByText("Lê tudo no Neko")).toBeVisible();
  const asked: string[] = [];
  const lines = [
    { t: "sessao", id: "sesn_teste" },
    {
      t: "veredito",
      id: "v1",
      veredito: "aperta",
      valor: 400,
      parcelas: 2,
      meio: "cartao",
      dura: 96,
    },
    {
      t: "mensagem",
      id: "m1",
      texto: "Em dezembro, as faturas com a parcela passam do teto.",
      valores: {},
    },
    { t: "fim" },
  ];
  await page.route("**/api/mia2", async (route) => {
    asked.push(route.request().postDataJSON().pergunta);
    await route.fulfill({
      status: 200,
      headers: { "content-type": "application/x-ndjson" },
      body: lines.map((l) => `${JSON.stringify(l)}\n`).join(""),
    });
  });
  await page.getByRole("button", { name: "Posso comprar…?" }).click();
  const field = page.getByRole("textbox", { name: "Pergunta para a Mia" });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Posso comprar ");
  // Only the start: nothing to send yet, and the line under it says what she needs.
  await expect(page.getByRole("button", { name: "Enviar", exact: true })).toBeDisabled();
  await expect(field).toHaveAccessibleDescription(/O quê, quanto e como paga/);
  await expect(page.getByRole("button", { name: "Quanto ainda cabe este mês?" })).toHaveCount(0);
  // The cursor waits after the words: what is typed next finishes the question.
  await page.keyboard.type("um tênis de R$ 400 em 2x?");
  await expect(field).toHaveValue("Posso comprar um tênis de R$ 400 em 2x?");
  expect(asked).toEqual([]);
  await field.press("Enter");
  await expect.poll(() => asked).toEqual(["Posso comprar um tênis de R$ 400 em 2x?"]);
  // The verdict is the Neko's, over her reason, with the purchase as it was checked.
  const answer = page.getByRole("list", { name: "Conversa com a Mia" });
  await expect(answer.getByText("Veredito do Neko: Aperta")).toBeVisible();
  await expect(answer.getByText("R$ 400,00 em 2x no cartão, dura uns 8 anos")).toBeVisible();
  // Next, the same purchase another way.
  await expect(page.getByRole("button", { name: "E em 1x no cartão?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "E no Pix?" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Mia answers on her own screen with the engine's values, each one a link", async ({
  page,
}) => {
  const errors = await open(page, "/");
  await page.getByRole("link", { name: /^Perguntar à Mia/ }).click();
  await expect(page).toHaveURL(/\/mia$/);
  // Her screen is the whole page: no tabs, a way back.
  await expect(page.getByRole("navigation", { name: "Telas" })).toHaveCount(0);
  // This is the first Mia, with fewer tools: she does not say she reads everything.
  await expect(page.getByText("Lê tudo no Neko")).toHaveCount(0);
  await page.getByRole("button", { name: "Quanto saiu no mês passado?" }).click();
  const answer = page.getByRole("list", { name: "Conversa com a Mia" });
  await expect(answer.getByRole("link", { name: /5\.123,40/ })).toHaveAttribute(
    "href",
    "/mes?m=2026-09",
  );
  // A difference shows its size; "caíram" already says which way.
  await expect(answer.getByRole("link", { name: /200,00/ })).not.toContainText("−");
  // The month the numbers came from is a way out, and the next questions are a tap away.
  await expect(answer.getByRole("link", { name: "Ver setembro" })).toHaveAttribute(
    "href",
    "/mes?m=2026-09",
  );
  await expect(page.getByRole("button", { name: "Quanto ainda cabe?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Quanto saiu no mês passado?" })).toHaveCount(0);
  await page.screenshot({ path: "test-results/mia.png" });
  // Leaving and coming back finds the conversation where it was.
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page).toHaveURL(/\/$/);
  // Back on Hoje, the keyboard carries on from her mark in the head, now saying she remembers.
  const resume = page.getByRole("link", { name: "Continuar a conversa com a Mia" });
  await expect(resume).toBeFocused();
  await resume.click();
  await expect(answer.getByRole("link", { name: "Ver setembro" })).toBeVisible();
  await page.getByRole("button", { name: "Nova conversa" }).click();
  await expect(page.getByRole("button", { name: "Como está minha reserva?" })).toBeVisible();
  // From another tab, Mia's mark in the head opens her with questions about that screen.
  await page.getByRole("button", { name: "Voltar" }).click();
  await page.getByRole("link", { name: "Faturas", exact: true }).click();
  await expect(page).toHaveURL(/\/faturas$/);
  await page.getByRole("link", { name: "Perguntar à Mia sobre as faturas" }).click();
  await expect(page).toHaveURL(/\/mia\?de=faturas$/);
  await expect(page.getByRole("heading", { name: "Pergunte sobre as faturas" })).toBeVisible();
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page).toHaveURL(/\/faturas$/);
  await expect(page.getByRole("link", { name: "Perguntar à Mia sobre as faturas" })).toBeFocused();
  await page.getByRole("link", { name: "Perguntar à Mia sobre as faturas" }).click();

  await page.getByRole("textbox", { name: "Pergunta para a Mia" }).press("Escape");
  await expect(page).toHaveURL(/\/faturas$/);
  expect(errors).toEqual([]);
});

const sentTo = (page: Page, path: string) =>
  page.waitForRequest((r) => r.url().endsWith(path) && r.method() === "PUT");

test("Assinaturas has a page of its own, and one is decided in its sheet", async ({ page }) => {
  const errors = await open(page, "/faturas");
  await page.getByRole("link", { name: /^Assinaturas Streaming de Filmes cobrou de novo/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Assinaturas" })).toBeFocused();
  await expect(page.locator(".page-figure").getByText("R$ 550,50")).toBeAttached();
  // A charge after the mark is said right under the figure.
  await expect(
    page.getByText("Em 3 out. Você tinha marcado para cancelar.", { exact: true }),
  ).toBeVisible();
  // What asks for a look comes first: went up, new, charged after the mark; then the biggest.
  const list = page.getByRole("list", { name: "Assinaturas" });
  await expect(list.getByRole("listitem")).toHaveCount(7);
  await expect(list.getByRole("listitem").first()).toContainText("Assistente Virtual");
  await expect(list.getByRole("listitem").first()).toContainText("Subiu R$ 10,00");
  await expect(list.getByRole("listitem").nth(3)).toContainText("Curso de Idiomas");
  await expect(page.getByText("A marcada para cancelar: R$ 39,90 a menos por mês.")).toBeVisible();
  await expect(
    page.getByText("Cancelada em julho: App de Treino, R$ 19,90 por mês."),
  ).toBeVisible();
  await list.getByRole("button", { name: /^Assistente Virtual/ }).click();
  const sheet = page.getByRole("dialog", { name: "Assistente Virtual" });
  await expect(
    sheet.getByText("R$ 1.320,00 em um ano. Antes custava R$ 100,00 por mês."),
  ).toBeVisible();
  const sent = sentTo(page, "/api/banks/subscription");
  // The choice follows what the server holds, so the click is checked through the request.
  await sheet.getByRole("radio", { name: "Vou cancelar" }).click();
  expect((await sent).postDataJSON()).toEqual({ key: "assistentevirtual|10000", mark: "cancel" });
  // Splitting it every month is the same "De quem é?", on the monthly mark, half to start with.
  await sheet.getByRole("button", { name: /^Dividir com alguém/ }).click();
  await expect(sheet.getByRole("radio", { name: "Dividida" })).toBeChecked();
  await expect(sheet.getByText("R$ 55,00 no seu teto, todo mês.")).toBeVisible();
  const split = sentTo(page, "/api/banks/owner");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  expect((await split).postDataJSON()).toEqual({
    key: "cartao azul|assistentevirtual|11000|mensal",
    person: "Bia",
    share: 5500,
  });
  // The way back leads to Faturas, the keys on the row that opened the page.
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByRole("link", { name: /^Assinaturas/ })).toBeFocused();
  expect(errors).toEqual([]);
});

test("Revisar uma a uma goes through the undecided ones, by button or arrow key", async ({
  page,
}) => {
  const errors = await open(page, "/faturas?revisar=true");
  await expect(page.getByRole("heading", { level: 1, name: "Revisar" })).toBeVisible();
  await expect(page.getByText("1 de 5", { exact: true })).toBeVisible();
  await expect(page.getByText("por mês, R$ 2.628,00 em um ano")).toBeVisible();
  await expect(page.getByText("Cartão Azul · todo dia 5 · 4 cobranças até agora")).toBeVisible();
  const first = sentTo(page, "/api/banks/subscription");
  await page.getByRole("button", { name: "Vou cancelar" }).click();
  expect((await first).postDataJSON()).toEqual({ key: "cursodeidiomas|21900", mark: "cancel" });
  await expect(page.getByText("2 de 5", { exact: true })).toBeVisible();
  const second = sentTo(page, "/api/banks/subscription");
  await page.keyboard.press("ArrowRight");
  expect((await second).postDataJSON()).toEqual({ key: "assistentevirtual|10000", mark: "keep" });
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Manter" }).click();
  await expect(page.getByRole("heading", { name: "Pronto" })).toBeFocused();
  await expect(
    page.getByText("1 assinatura marcada para cancelar.", { exact: false }),
  ).toBeVisible();
  // Opened from an address, the way back still leads to Assinaturas.
  await page.getByRole("button", { name: "Voltar para Assinaturas" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Assinaturas" })).toBeFocused();
  expect(errors).toEqual([]);
});

test("the review reads the numbers again once, only after its decisions arrived", async ({
  page,
}) => {
  const errors = await open(page, "/faturas?revisar=true");
  await expect(page.getByText("1 de 5", { exact: true })).toBeVisible();
  const order: string[] = [];
  let arrive = () => {};
  const last = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route("**/api/projection", (route) => {
    order.push("read");
    return route.fallback();
  });
  await page.route("**/api/banks/subscription", async (route) => {
    if (order.length === 4) await last;
    order.push("saved");
    return route.fulfill({ json: { ok: true } });
  });
  await page.getByRole("button", { name: "Vou cancelar" }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Manter" }).click();
  await expect.poll(() => order.length).toBe(4);
  await page.getByRole("button", { name: "Manter" }).click();
  await expect(page.getByRole("heading", { name: "Pronto" })).toBeVisible();
  // The last decision is still on its way: a total now would leave it out.
  await expect(page.getByText("Com todas as marcadas", { exact: false })).toHaveCount(0);
  expect(order).toEqual(["saved", "saved", "saved", "saved"]);
  arrive();
  await expect.poll(() => order).toEqual(["saved", "saved", "saved", "saved", "saved", "read"]);
  expect(errors).toEqual([]);
});

test("the review sends one decision at a time and never says all were kept when none was", async ({
  page,
}) => {
  const errors = await open(page, "/faturas?revisar=true");
  await expect(page.getByText("1 de 5", { exact: true })).toBeVisible();
  let now = 0;
  let most = 0;
  let saved = 0;
  await page.route("**/api/banks/subscription", async (route) => {
    now++;
    most = Math.max(most, now);
    await new Promise((done) => setTimeout(done, 60));
    now--;
    saved++;
    return route.fulfill({ json: { ok: true } });
  });
  // The Worker saves the marks all together: two at once, and one could undo the other.
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Manter" }).click();
  await expect.poll(() => saved).toBe(3);
  expect(most).toBe(1);
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Pular esta" }).click();
  await expect(page.getByRole("heading", { name: "Pronto" })).toBeVisible();
  await expect(page.getByText("Nenhuma marcada para cancelar.")).toBeVisible();
  await expect(page.getByText("Você manteve todas.")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the last subscription taken out can still be put back", async ({ page }) => {
  const d = JSON.parse(projection);
  const subs = d.bank.subscriptions;
  Object.assign(subs, {
    items: [],
    hidden: subs.items.slice(0, 1),
    total: 0,
    toCancel: 0,
    undecided: 0,
  });
  const errors = await open(page, "/faturas", JSON.stringify(d));
  await page.getByRole("link", { name: /^Assinaturas Nenhuma na lista/ }).click();
  await expect(page.getByText("Nenhuma assinatura na lista.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Revisar/ })).toHaveCount(0);
  await page.getByText("Não são assinaturas (1)").click();
  const back = sentTo(page, "/api/banks/subscription");
  await page.getByRole("button", { name: "Voltar para a lista" }).click();
  expect((await back).postDataJSON()).toEqual({ key: "cursodeidiomas|21900", hidden: false });
  await page.goto("/faturas?revisar=true");
  await expect(page.getByText("Nenhuma assinatura para revisar.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a card's page goes back to every purchase when the person picked has none left", async ({
  page,
}) => {
  const d = JSON.parse(projection);
  const errors = await open(page, "/faturas?m=2026-11&cartao=Cartão Azul");
  await page.getByRole("radio", { name: "Bia" }).check();
  await expect(page.getByText("Compras do ciclo")).toHaveCount(0);
  await page.route("**/api/projection", (route) =>
    route.fulfill({ json: { ...d, bank: { ...d.bank, owners: [] } } }),
  );
  await page.getByRole("button", { name: /^Loja de Móveis/ }).click();
  const sheet = page.getByRole("dialog", { name: "De quem é?" });
  await sheet.getByRole("radio", { name: "Minha" }).check();
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("radio", { name: "Bia" })).toHaveCount(0);
  await expect(page.getByText("Compras do ciclo")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Tudo" })).toBeChecked();
  expect(errors).toEqual([]);
});

test("in a purchase's sheet the keyboard is never under the head, and Fechar stays", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 360 });
  const errors = await open(page, "/faturas?m=2026-11&cartao=Cartão Azul");
  await page.getByRole("button", { name: /^Loja de Móveis/ }).click();
  const sheet = page.getByRole("dialog", { name: "De quem é?" });
  const close = sheet.getByRole("button", { name: "Fechar" });
  // Still sliding in, its parts are measured where they pass, below the screen.
  await sheet.evaluate((d) => Promise.all(d.getAnimations().map((a) => a.finished)));
  await sheet.getByRole("button", { name: "Salvar" }).focus();
  await expect(close).toBeInViewport({ ratio: 1 });
  // Up again, control by control: each one seen, none behind what stays on top.
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Shift+Tab");
    const covered = await page.evaluate(() => {
      const at = document.activeElement as HTMLElement;
      if (!at.closest("dialog")) return "the focus left the sheet";
      const el = at.closest("label") ?? at;
      const box = el.getBoundingClientRect();
      const seen = document.elementFromPoint(box.left + box.width / 2, box.top + 4);
      return el.contains(seen) || seen?.contains(el) ? "" : (el.textContent ?? "?");
    });
    expect(covered).toBe("");
  }
  await close.click();
  await expect(sheet).toBeHidden();
  expect(errors).toEqual([]);
});

test("a card's page shows whose each purchase is, and splits one with another value", async ({
  page,
}) => {
  const errors = await open(page, "/faturas?m=2026-11");
  await page.getByRole("link", { name: /^Cartão Azul, .*R\$ 2\.838,07, final 4321/ }).click();
  await expect(page.getByRole("heading", { name: "Cartão Azul", exact: true })).toBeFocused();
  await expect(page.getByText("Fatura de novembro · vence 12 nov")).toBeVisible();
  await expect(page.getByText("Sua: R$ 525,00")).toBeVisible();
  await expect(page.getByText("Bia: R$ 354,90")).toBeVisible();
  await page.getByRole("radio", { name: "Bia" }).check();
  await expect(page.getByText("3 de 6 · dividida com Bia")).toBeVisible();
  await expect(page.getByText("Sua parte R$ 225,00")).toBeVisible();
  await expect(page.getByText("Compras do ciclo")).toHaveCount(0);
  await page.getByRole("button", { name: /^Loja de Móveis/ }).click();
  const sheet = page.getByRole("dialog", { name: "De quem é?" });
  await expect(sheet.getByRole("radio", { name: "Dividida" })).toBeChecked();
  await expect(sheet.getByRole("radio", { name: "Metade" })).toBeChecked();
  await expect(
    sheet.getByText("R$ 225,00 no seu teto, nesta e nas próximas 3 parcelas."),
  ).toBeVisible();
  await sheet.getByRole("radio", { name: "Outro valor" }).check();
  await sheet.getByRole("textbox", { name: /Bia paga/ }).fill("150");
  await expect(sheet.getByText("Você: R$ 300,00")).toBeVisible();
  await expect(
    sheet.getByText("R$ 300,00 no seu teto, nesta e nas próximas 3 parcelas."),
  ).toBeVisible();
  const sent = sentTo(page, "/api/banks/owner");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  expect((await sent).postDataJSON()).toEqual({
    key: "cartao azul|lojademoveisparc|45000|6x",
    person: "Bia",
    share: 15000,
  });
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByRole("heading", { name: "Saem da conta em novembro" })).toBeVisible();
  // The keys come back to the card that opened the page.
  await expect(page.getByRole("link", { name: /^Cartão Azul/ })).toBeFocused();
  expect(errors).toEqual([]);
});

test("De quem é? goes back to Minha, names someone new and never takes a part as big as the whole", async ({
  page,
}) => {
  const errors = await open(page, "/faturas?m=2026-11&cartao=Cartão Azul");
  await page.getByRole("button", { name: /^Loja de Móveis/ }).click();
  const sheet = page.getByRole("dialog", { name: "De quem é?" });
  await sheet.getByRole("radio", { name: "Outro valor" }).check();
  await sheet.getByRole("textbox", { name: /Bia paga/ }).fill("450");
  // Said as it happens: the button only goes quiet.
  await expect(sheet.getByRole("alert")).toHaveText("A parte precisa ser menor que R$ 450,00.");
  await expect(sheet.getByRole("button", { name: "Salvar" })).toBeDisabled();
  await sheet.getByRole("radio", { name: "Outra pessoa" }).check();
  await expect(
    sheet.getByText("Fica fora do seu teto, nesta e nas próximas 3 parcelas."),
  ).toBeVisible();
  await sheet.getByRole("button", { name: "Trocar" }).click();
  await sheet.getByRole("button", { name: "Novo nome" }).click();
  await expect(sheet.getByRole("textbox", { name: "Nome da pessoa" })).toBeFocused();
  await expect(sheet.getByRole("button", { name: "Salvar" })).toBeDisabled();
  await sheet.getByRole("textbox", { name: "Nome da pessoa" }).fill("Rui");
  const named = sentTo(page, "/api/banks/owner");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  expect((await named).postDataJSON()).toEqual({
    key: "cartao azul|lojademoveisparc|45000|6x",
    person: "Rui",
    share: null,
  });
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: /^Loja de Móveis/ }).click();
  await sheet.getByRole("radio", { name: "Minha" }).check();
  const mine = sentTo(page, "/api/banks/owner");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  expect((await mine).postDataJSON()).toEqual({
    key: "cartao azul|lojademoveisparc|45000|6x",
    person: null,
    share: null,
  });
  expect(errors).toEqual([]);
});

test("a bill the bank disagrees with points to Para lançar, where the change is", async ({
  page,
}) => {
  const d = JSON.parse(projection);
  for (const c of d.bank.checks)
    if (c.due.startsWith("2026-11")) Object.assign(c, { disagrees: true, gap: 4500 });
  const errors = await open(page, "/faturas?m=2026-11", JSON.stringify(d));
  await page.getByRole("link", { name: /^Cartão Azul: o banco tem R\$ 45,00 a mais/ }).click();
  await expect(page).toHaveURL(/\/#h-queue$/);
  await expect(page.getByRole("heading", { name: "Para lançar" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Parcelas sums the owner's parcels apart from Bia's and opens a plan's whole timeline", async ({
  page,
}) => {
  const errors = await open(page, "/faturas");
  await page.getByRole("link", { name: /^Parcelas 1 compra · R\$ 225,00 em outubro/ }).click();
  await expect(page).toHaveURL(/parcelas=true/);
  await expect(page.getByRole("heading", { name: "Parcelas", exact: true })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Nas faturas de outubro" })).toBeVisible();
  await expect(page.locator(".facts")).toContainText("Depois de outubroR$ 900,00");
  await expect(page.locator(".facts")).toContainText("Última parcelafev/27");
  const ends = page.locator("section", {
    has: page.getByRole("heading", { name: "Quando acabam" }),
  });
  await expect(ends).toContainText("fev/27Última parcela de Loja de MóveisR$ 225,00");
  await expect(ends).toContainText("mar/27Suas faturas ficam sem parcelas");
  // Half of the furniture is Bia's: the owner sees their half, and the mark holds the whole plan.
  await page.getByRole("button", { name: /^Loja de Móveis, R\$ 225,00 por mês/ }).click();
  const sheet = page.getByRole("dialog", { name: "Loja de Móveis" });
  await expect(
    sheet.getByRole("img", { name: /^Parcela 2 de 6, de set\/26 a fev\/27/ }),
  ).toBeVisible();
  await expect(sheet.getByRole("radio", { name: "Dividida" })).toBeChecked();
  await expect(
    sheet.getByText("R$ 225,00 no seu teto, nesta e nas próximas 4 parcelas."),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  // It slides out (200 ms); leaving, it is hidden from the page's roles.
  await expect(sheet).toBeHidden();
  await page.getByRole("radio", { name: /^De Bia/ }).check();
  await expect(
    page.getByRole("heading", { name: "Parte de Bia nas faturas de outubro" }),
  ).toBeVisible();
  await expect(page.getByText("Primeira em nov/26")).toBeVisible();
  await expect(ends).toContainText("mar/27Bia fica sem parcelas");
  expect(errors).toEqual([]);
});

test("Pontos Livelo says the balance and opens each ride of a month; the eye hides points too", async ({
  page,
}) => {
  const errors = await open(page, "/faturas");
  await page.getByRole("link", { name: "Pontos Livelo 48.250 pontos" }).click();
  await expect(page).toHaveURL(/pontos=true/);
  await expect(page.getByRole("heading", { name: "Pontos Livelo", exact: true })).toBeFocused();
  await expect(page.locator(".points-card")).toContainText("48.250 pontos");
  await expect(page.getByText("Entraram 1.711 · saíram 2.000")).toBeVisible();
  // One credit is only a line; a partner's month opens each of them.
  await expect(page.getByRole("button", { name: /^Troca no PagStix/ })).toHaveCount(0);
  const rides = page.getByRole("button", { name: "Uber +17 3 viagens, até 5 out" });
  await rides.click();
  const sheet = page.getByRole("dialog", { name: "Uber" });
  await expect(sheet).toContainText("3 viagens em outubro");
  await expect(sheet.getByRole("definition")).toHaveText(["+6", "+7", "+4"]);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(rides).toBeFocused();
  await page.getByRole("button", { name: "Esconder valores" }).first().click();
  await expect(page.locator(".points-card")).toContainText("valor escondido");
  await expect(page.locator("main")).not.toContainText(/48\.250|1\.200|1\.711|\+17/);
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByRole("link", { name: "Pontos Livelo •••• pontos" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Alelo says what VR and VA have, and shows the statement of each; the eye hides them", async ({
  page,
}) => {
  const errors = await open(page, "/faturas");
  await page.getByRole("link", { name: "Alelo VR R$ 802,00 · VA R$ 470,55" }).click();
  await expect(page).toHaveURL(/alelo=true/);
  await expect(page.getByRole("heading", { name: "Alelo", exact: true })).toBeFocused();
  await expect(page.locator(".voucher-card")).toHaveText([/^Refeição.*802,00/, /^Alimentação/]);
  const main = page.locator("main");
  await expect(main).toContainText(
    "Lido na Alelo hoje, 08:20. Para ler de novo, use o app do Neko.",
  );
  await expect(main).toContainText("Próximo benefício em 30 out");
  await expect(main).toContainText("R$ 32,08 por dia na Refeição");
  await expect(main).toContainText("Saíram R$ 363,60");
  await page.getByRole("radio", { name: "Refeição" }).check();
  await expect(main).toContainText("Saíram R$ 101,40");
  await expect(main).toContainText("Padaria Aurora");
  await expect(main).not.toContainText("Mercado Bela Vista");
  await page.getByRole("button", { name: "Esconder valores" }).first().click();
  await expect(main).not.toContainText(/802|470,55|32,08|101,40|18,50/);
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByRole("link", { name: "Alelo VR R$ •••• · VA R$ ••••" })).toBeFocused();
  expect(errors).toEqual([]);
});

test("Alelo folds the older months, and a reading with one card leaves nothing filtered", async ({
  page,
}) => {
  const errors = await open(page, "/faturas?alelo=true");
  const august = page.locator("summary", { hasText: "Agosto" });
  await expect(august).toHaveText("AgostoEntraram R$ 1.500,00 · saíram R$ 118,00");
  await expect(page.getByText("Hortifruti Central")).toHaveCount(2);
  await expect(page.getByText("Hortifruti Central").nth(1)).toBeHidden();
  await august.click();
  await expect(page.getByText("Hortifruti Central").nth(1)).toBeVisible();
  await page.getByRole("radio", { name: "Alimentação" }).check();
  await expect(page.locator("main")).not.toContainText("Padaria Aurora");
  // The next reading has only the other card.
  const d = JSON.parse(projection);
  d.vouchers.cards.pop();
  d.vouchers.late = "lido em 28 set";
  await page.route("**/api/projection", (route) => route.fulfill({ json: d }));
  await page.clock.setFixedTime(new Date(Date.now() + 120_000));
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("radio", { name: "Alimentação" })).toHaveCount(0);
  await expect(page.locator("main")).toContainText("Padaria Aurora");
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByRole("link", { name: /^Alelo VR.* · lido em 28 set$/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Alelo before the first reading says the app reads it, and an older copy has no line", async ({
  page,
}) => {
  const d = JSON.parse(projection);
  Object.assign(d.vouchers, { source: "", cards: [], benefits: [], daily: [], months: [] });
  const errors = await open(page, "/faturas", JSON.stringify(d));
  await page.getByRole("link", { name: "Alelo Saldo do seu VR e do seu VA" }).click();
  await expect(page.getByText("use Ver na Alelo no app do Neko")).toBeVisible();
  delete d.vouchers;
  await page.route("**/api/projection", (route) => route.fulfill({ json: d }));
  await page.reload();
  await expect(
    page.getByText("Sem VR e VA para mostrar agora. A última leitura continua guardada."),
  ).toBeVisible();
  await page.goto("/faturas");
  await expect(page.getByRole("link", { name: /^Parcelas/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Alelo/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("what expires opens month by month, and a month of several days opens them in place", async ({
  page,
}) => {
  const errors = await open(page, "/faturas?pontos=true");
  const next = page.getByRole("button", { name: "Vencem em janeiro 1.200 Dia 31 · lido em 2 out" });
  await next.click();
  const sheet = page.getByRole("dialog", { name: "Pontos a vencer" });
  await expect(sheet).toContainText("14.799Próximos 12 meses · lido na Livelo em 2 out");
  await expect(sheet.getByRole("listitem")).toHaveCount(9);
  // A single day has nothing more to open.
  await expect(sheet.locator("summary", { hasText: "Janeiro" })).toHaveCount(0);
  const day = sheet.getByRole("term").filter({ hasText: "14 fev" });
  await expect(day).toBeHidden();
  await sheet.locator("summary", { hasText: "Fevereiro" }).press("Enter");
  await expect(day).toBeVisible();
  await expect(sheet.locator("details[open] dd")).toHaveText(["7", "8", "1.640"]);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(next).toBeFocused();
  expect(errors).toEqual([]);
});

test("the months before the last two take a line each, and open what they had", async ({
  page,
}) => {
  const errors = await open(page, "/faturas?pontos=true");
  await expect(page.getByRole("heading", { name: "Agosto" })).toHaveCount(0);
  const june = page.locator("summary", { hasText: "Junho" });
  await expect(june).toHaveText("Junho−1.351Saíram 3.000");
  await expect(page.getByText("Troca na Amazon")).toBeHidden();
  await june.click();
  await expect(page.getByText("Troca na Amazon")).toBeVisible();
  await page.getByRole("button", { name: "Uber +36 6 viagens" }).click();
  await expect(page.getByRole("dialog", { name: "Uber" })).toContainText("6 viagens em junho");
  await page.keyboard.press("Escape");
  await expect(page.getByText("Um ano de histórico, desde novembro de 2025.")).toBeVisible();
  await page.getByRole("button", { name: "Esconder valores" }).first().click();
  await expect(june).toHaveText("Junho−••••Saíram ••••");
  expect(errors).toEqual([]);
});

test("a ride that arrives while Uber's month is open enters the row and the sheet", async ({
  page,
}) => {
  const errors = await open(page, "/faturas?pontos=true");
  await page.getByRole("button", { name: "Uber +17 3 viagens, até 5 out" }).click();
  const sheet = page.getByRole("dialog", { name: "Uber" });
  await expect(sheet).toContainText("3 viagens em outubro");
  const d = JSON.parse(projection);
  const [october] = d.points.months;
  Object.assign(october.rows[0], { note: "4 viagens, até 5 out", points: 25 });
  october.rows[0].detail.note = "4 viagens em outubro";
  october.rows[0].detail.each.unshift({ date: "2026-10-05", points: 8 });
  await page.route("**/api/projection", (route) => route.fulfill({ json: d }));
  // Coming back to the page after a minute reads it again.
  await page.clock.setFixedTime(new Date(Date.now() + 120_000));
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(sheet).toContainText("4 viagens em outubro");
  await expect(sheet.getByRole("definition")).toHaveText(["+8", "+6", "+7", "+4"]);
  expect(errors).toEqual([]);
});

test("a copy kept from before the points has no line for them, and their address says why", async ({
  page,
}) => {
  const d = JSON.parse(projection);
  delete d.points;
  const errors = await open(page, "/faturas", JSON.stringify(d));
  await expect(page.getByRole("link", { name: /^Parcelas/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Pontos Livelo/ })).toHaveCount(0);
  await page.goto("/faturas?pontos=true");
  await expect(
    page.getByText("Sem pontos para mostrar agora. Eles vêm dos e-mails da Livelo."),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("points about to expire take the balance's place in Faturas, and hide like it", async ({
  page,
}) => {
  const d = JSON.parse(projection);
  Object.assign(d.points.expiry, {
    title: "Vencem em 31 out",
    note: "Faltam 26 dias · lido em 2 out",
    when: "em 31 out",
    soon: true,
  });
  const errors = await open(page, "/faturas", JSON.stringify(d));
  const row = page.getByRole("link", { name: /^Pontos Livelo/ });
  await expect(row).toHaveAccessibleName("Pontos Livelo 1.200 pontos vencem em 31 out");
  await page.getByRole("button", { name: "Esconder valores" }).first().click();
  await expect(row).toHaveAccessibleName("Pontos Livelo •••• pontos vencem em 31 out");
  expect(errors).toEqual([]);
});

test("before any reading on Livelo, and in a copy kept from before it, the page says where to see it", async ({
  page,
}) => {
  const d = JSON.parse(projection);
  delete d.points.expiry;
  const errors = await open(page, "/faturas?pontos=true", JSON.stringify(d));
  await expect(page.getByText("Quando os pontos vencem")).toBeVisible();
  await expect(page.getByText("Para ver aqui, use Ver na Livelo no app do Neko.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a copy kept from before the list of days still says the sum, with nothing to open", async ({
  page,
}) => {
  const d = JSON.parse(projection);
  delete d.points.footnote;
  d.points.expiry = {
    points: 14_799,
    title: "Vencem a partir de 31 jan",
    note: "Soma de 12 meses · lido na Livelo em 2 out",
    soon: false,
    when: "a partir de 31 jan",
  };
  const errors = await open(page, "/faturas?pontos=true", JSON.stringify(d));
  await expect(page.getByText("Vencem a partir de 31 jan14.799Soma de 12 meses")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Vencem/ })).toHaveCount(0);
  await expect(page.locator(".points-months > .footnote")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a card's Parcelas filter adds them up and opens every parcel", async ({ page }) => {
  const errors = await open(page, "/faturas?m=2026-11&cartao=Cartão Azul");
  await page.getByRole("radio", { name: "Parcelas" }).check();
  await page
    .getByRole("link", {
      name: /^R\$ 579,90 em parcelas A última em fev\/27\. Ver todas as parcelas/,
    })
    .click();
  await expect(page.getByRole("heading", { name: "Parcelas", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByRole("heading", { name: "Cartão Azul", exact: true })).toBeVisible();
  // The filter is still the one picked, as on the way back to any list.
  await expect(page.getByRole("radio", { name: "Parcelas" })).toBeChecked();
  // Escape is the way back too.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Saem da conta em novembro" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a page inside Faturas hides the values too, on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "/faturas?m=2026-11&cartao=Cartão Azul");
  const head = page.locator(".masthead.of-page");
  await head.getByRole("button", { name: "Esconder valores" }).click();
  await expect(head.getByRole("button", { name: "Mostrar valores" })).toBeVisible();
  await expect(page.locator(".bank-card b")).toHaveText("R$ ••••");
  // Reading the sheet again stays on the screens: a page's head has the room of its own name.
  await expect(head.getByRole("button", { name: "Ler a planilha de novo" })).toBeHidden();
  expect(errors).toEqual([]);
});

test("a person's page sums their month and hands the message to the phone", async ({ page }) => {
  const errors = await open(page, "/faturas?m=2026-11");
  await page.getByRole("link", { name: /Bia R\$ 354,90 nas faturas de novembro/ }).click();
  await expect(page.getByRole("heading", { name: "Bia", exact: true })).toBeFocused();
  await expect(
    page.getByText("Depois de novembro ainda vêm R$ 934,80 em parcelas, até fev/27."),
  ).toBeVisible();
  await expect(page.getByText("Parcela 3 de 6 · metade")).toBeVisible();
  await expect(page.getByText("Parcela 1 de 3 · inteira")).toBeVisible();
  // Neko sends nothing: the phone's share sheet gets the text.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      value: async (d: { text: string }) => {
        (window as unknown as { shared: string }).shared = d.text;
      },
    });
  });
  await page.getByRole("button", { name: "Mandar a conta para Bia" }).click();
  const text = (
    await page.evaluate(() => (window as unknown as { shared: string }).shared)
  ).replaceAll("\u00a0", " ");
  expect(text).toContain("Oi, Bia! Sua parte nas faturas de novembro:");
  expect(text).toContain("• Loja de Móveis (parcela 3 de 6): R$ 225,00");
  expect(text).toContain("Total: R$ 354,90");
  const sent = sentTo(page, "/api/banks/person");
  await page.getByRole("radio", { name: "Quando o Pix cair" }).click();
  expect((await sent).postDataJSON()).toEqual({ person: "Bia", onArrival: true });
  expect(errors).toEqual([]);
});

test("a message that could not be shared keeps hidden values hidden until asked for", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("neko.hideValues", "1"));
  const errors = await open(page, "/faturas?m=2026-11&pessoa=Bia");
  await page.evaluate(() => {
    const fail = async () => {
      throw new Error("no");
    };
    Object.defineProperty(navigator, "share", { value: fail });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: fail } });
  });
  await page.getByRole("button", { name: "Mandar a conta para Bia" }).click();
  await expect(
    page.getByText("Não deu para abrir o compartilhar.", { exact: false }),
  ).toBeVisible();
  await expect(page.locator("main")).not.toContainText("354,90");
  await page.getByRole("button", { name: "Mostrar a mensagem, com os valores" }).click();
  await expect(page.locator(".message")).toContainText("Total: R$ 354,90");
  expect(errors).toEqual([]);
});

test("Hoje lists the first two warnings, a tip for the payday and the run in one line", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const alerts = page.getByRole("region", { name: "Avisos" });
  await expect(alerts.getByRole("link")).toHaveText([
    "Novembro gasta mais do que entraSaem R$ 580,28 a mais",
    "Fatura do Cartão Azul acima da médiaR$ 548,01 a mais",
  ]);
  // The others wait behind a quiet line.
  await expect(alerts.getByText("Qual dia fecha o Cartão Azul?")).toBeHidden();
  await alerts.getByText("Mais 1 aviso").click();
  await expect(alerts.getByText("Qual dia fecha o Cartão Azul?")).toBeVisible();
  // The run: the seven days and the rule open in a sheet.
  const run = page.getByRole("button", { name: "Planilha em dia há 12 dias" });
  await expect(run).toContainText("É o seu recorde");
  await run.click();
  const sheet = page.getByRole("dialog", { name: "Planilha em dia há 12 dias" });
  await expect(sheet.getByRole("listitem").filter({ hasText: /quarta: / })).toHaveText(
    "Qquarta: acertado no dia seguinte",
  );
  await expect(sheet).toContainText("Conta quando a planilha muda");
  await page.keyboard.press("Escape");
  await expect(run).toBeFocused();
  // Mês warns of the month ahead on today's month, and the warning opens the month it is about.
  await page.getByRole("link", { name: "Mês" }).first().click();
  // The reserve climbs goal by goal: the next one and what it still needs.
  const reserve = page.getByRole("region", { name: "Reserva de emergência" });
  await expect(reserve).toContainText("Próxima meta: 3 meses");
  await expect(reserve).toContainText("Faltam R$ 1.745,76 para 3 meses de custo de vida.");
  // Novembro's news takes to novembro, whose own totals already say it.
  const warnings = page.getByRole("region", { name: "Avisos" });
  await expect(warnings.getByRole("heading", { name: "O saldo cai R$ 1.380,28" })).toBeVisible();
  await warnings.getByRole("link", { name: "Ver novembro" }).click();
  await expect(page.getByRole("heading", { name: "Novembro 2026" })).toBeVisible();
  await expect(page.getByText("Saldo caiR$ 1.380,28")).toBeVisible();
  await expect(warnings).toHaveCount(0);
  // The link went with its warning: the keys wait on the screen's name.
  await expect(page.getByRole("heading", { name: "Mês", exact: true })).toBeFocused();
  expect(errors).toEqual([]);
});

test("the payday's tip opens the launch already filled, and its cross puts it away until the next", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const tip = page.getByRole("region", { name: "Dá pra guardar R$ 11.200,00 hoje" });
  await expect(tip).toContainText("ficam pelo menos R$ 510,48 na conta até 31 dez.");
  await tip.getByRole("button", { name: "Lançar na Economia" }).click();
  // What it does to the reserve: R$ 16.800 kept plus R$ 11.200 passes 3 months of cost.
  await expect(tip).toContainText("Com isso, a reserva cobre 3 meses de custo de vida");
  const form = tip.getByRole("form");
  const amount = form.getByRole("textbox", { name: "Valor" });
  await expect(amount).toHaveValue("11200,00");
  // Another amount: what the tip said of its own no longer holds, so it goes.
  await amount.fill("12000");
  await expect(tip).toContainText("Passa do que dá pra guardar hoje: R$ 11.200,00.");
  await expect(tip).not.toContainText("ficam pelo menos");
  await expect(tip).not.toContainText("Com isso, a reserva cobre");
  await amount.fill("500");
  await expect(tip).toContainText("ficam pelo menos R$ 510,48 na conta até 31 dez.");
  await expect(tip).not.toContainText("Com isso, a reserva cobre");
  await amount.fill("11200");
  await expect(tip).toContainText("Com isso, a reserva cobre 3 meses de custo de vida");
  // Nothing is written until Lançar.
  await amount.fill("12000");
  await form.getByRole("button", { name: "Cancelar" }).click();
  await expect(tip.getByRole("button", { name: "Lançar na Economia" })).toBeVisible();
  await expect(tip).toContainText("ficam pelo menos R$ 510,48 na conta até 31 dez.");
  await tip.getByRole("button", { name: "Dispensar até o próximo salário" }).click();
  await expect(tip).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Próximos 7 dias" })).toBeVisible();
  await expect(tip).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the tip's form keeps a hidden amount hidden, writes nothing by itself and gives the keys back", async ({
  page,
}) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" && r.url().endsWith("/api/entries")) writes.push(r.url());
  });
  await page.addInitScript(() => localStorage.setItem("neko.hideValues", "1"));
  const errors = await open(page, "/");
  const opener = page.getByRole("button", { name: "Lançar na Economia" });
  await opener.focus();
  // An Enter held a moment too long opens the form, and only that.
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  const form = page.getByRole("form", { name: "Ajustar antes de lançar" });
  await expect(form).toBeFocused();
  const amount = form.getByRole("textbox", { name: "Valor" });
  await expect(amount).toHaveValue("••••");
  // Going into the field is what shows it.
  await amount.focus();
  await expect(amount).toHaveValue("11200,00");
  await form.getByRole("button", { name: "Cancelar" }).press("Enter");
  await expect(opener).toBeFocused();
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test("the tip's words follow the offer when a new reading changes it", async ({ page }) => {
  const errors = await open(page, "/");
  const opener = page.getByRole("button", { name: "Lançar na Economia" });
  await expect(opener).toBeVisible();
  await page.route("**/api/projection*", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: changed((d) => {
        d.projection.saving.amount = 900_000;
      }),
    }),
  );
  await page.keyboard.press("r");
  const tip = page.getByRole("region", { name: "Dá pra guardar R$ 9.000,00 hoje" });
  await opener.click();
  await expect(tip.getByRole("textbox", { name: "Valor" })).toHaveValue("9000,00");
  await expect(tip).toContainText("ficam pelo menos");
  await expect(tip).not.toContainText("Passa do que");
  expect(errors).toEqual([]);
});

test("past the ceiling, the way to the bills hands the keyboard to Faturas", async ({ page }) => {
  const errors = await open(page, "/", changed(ceiling(290_000)));
  await page.getByRole("button", { name: "116% usado, como é calculado" }).click();
  await page.getByRole("link", { name: "Ver as faturas" }).press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Faturas" })).toBeFocused();
  expect(errors).toEqual([]);
});

test("once the top scrolls away, a strip keeps its words in sight and out of the keyboard's way", async ({
  page,
}) => {
  const errors = await open(page, "/", changed(ceiling(60_000)));
  const strip = page.locator(".top-strip");
  await expect(page.getByRole("heading", { name: "Ainda cabem no teto" })).toBeVisible();
  await expect(strip).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 640));
  await expect(strip).toBeVisible();
  await expect(strip).toHaveText("Ainda cabem no tetoR$ 1.900,0024% usado");
  // Seen, never read twice: the top above has it all.
  await expect(strip).toHaveAttribute("aria-hidden", "true");
  await expect(strip.locator("a, button")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(strip).toBeHidden();
  expect(errors).toEqual([]);
});

test("a tap on the strip goes back to the top, never through to the Lançar under it", async ({
  page,
}) => {
  const errors = await open(page, "/", changed(ceiling(60_000)));
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/entries") sent.push(r.url());
  });
  const strip = page.locator(".top-strip");
  const launch = page
    .getByRole("region", { name: "Para lançar" })
    .getByRole("button", { name: /^Lançar/ })
    .first();
  // The page scrolled so the button stands behind the strip, in the middle of its height.
  await launch.evaluate((el) => {
    const r = el.getBoundingClientRect();
    window.scrollTo(0, window.scrollY + r.top + r.height / 2 - 40);
  });
  await expect(strip).toBeVisible();
  const at = await launch.boundingBox();
  if (!at) throw new Error("Lançar has no box");
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(strip).toBeHidden();
  expect(sent).toEqual([]);
  expect(errors).toEqual([]);
});

test("what the keyboard reaches going back up stops under the strip, however tall its text", async ({
  page,
}) => {
  const errors = await open(page, "/", changed(ceiling(60_000)));
  await expect(page.getByRole("heading", { name: "Próximos 7 dias" })).toBeVisible();
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const strip = page.locator(".top-strip");
  await expect(strip).toBeVisible();
  // Up through everything that takes the keyboard, while the strip is on screen.
  await page.locator(".dock-tabs a").first().focus();
  for (let i = 0; i < 40 && (await strip.isVisible()); i++) {
    await page.keyboard.press("Shift+Tab");
    // Reaching the top itself scrolls up to it, and the strip leaves a frame later.
    const hidden = () =>
      page.evaluate(() => {
        const strip = document.querySelector(".top-strip");
        const el = document.activeElement;
        if (!strip?.hasAttribute("data-on") || !el || el === document.body) return null;
        // The dock, and the skip link, which stands over the strip.
        if (el.closest(".dock, .skip")) return null;
        const top = el.getBoundingClientRect().top;
        return top < strip.getBoundingClientRect().bottom ? `${el.textContent} ${top}` : null;
      });
    await expect.poll(hidden).toBeNull();
  }
  expect(errors).toEqual([]);
});

test("with the browser's text at 150%, Hoje keeps every name and amount whole", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 844 });
  // The browser's own text size, which the rem breakpoints follow (a font-size on <html> does not).
  const browser = await page.context().newCDPSession(page);
  await browser.send("Page.setFontSizes", { fontSizes: { standard: 24, fixed: 20 } });
  const errors = await open(page, "/", changed(ceiling(60_000)));
  await expect(page.getByRole("heading", { name: "Próximos 7 dias" })).toBeVisible();
  // The amount goes under the name, which keeps the line; the tip's title fits its card.
  const names = await page
    .locator(".day .name")
    .evaluateAll((all) => all.map((e) => e.getBoundingClientRect().width));
  expect(Math.min(...names)).toBeGreaterThan(200);
  // All of Mia's line, as on Android with large text.
  expect(
    await page.locator(".mia-line-says").evaluate((e) => e.scrollHeight - e.clientHeight),
  ).toBeLessThanOrEqual(1);
  // The strip's amount has the line to itself.
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect(page.locator(".top-strip strong")).toBeVisible();
  await expect(page.locator(".top-strip .chip")).toBeHidden();
  expect(errors).toEqual([]);
});

test("in Windows high contrast the strip has a ground and an edge of its own", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  const errors = await open(page, "/", changed(ceiling(60_000)));
  await expect(page.getByRole("heading", { name: "Próximos 7 dias" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 640));
  const strip = page.locator(".top-strip");
  await expect(strip).toBeVisible();
  await expect(strip).toHaveCSS("background-color", "rgb(0, 0, 0)");
  await expect(strip).toHaveCSS("border-bottom-width", "1px");
  // A quiet button keeps an edge, since its fill goes, and never takes the main one's fill.
  const quiet = page.getByRole("button", { name: "Lançar na Economia" });
  await expect(quiet).toHaveCSS("outline-style", "solid");
  await expect(quiet).toHaveCSS("background-color", "rgb(0, 0, 0)");
  expect(errors).toEqual([]);
});

test("Hoje keeps to its fixed panels on a day with nothing special", async ({ page }) => {
  const quiet = changed((d) => {
    d.projection.insights = [];
    d.projection.saving = null;
    d.habit = { ...d.habit, streak: 0 };
    d.nota = null;
    d.previsto.review = null;
  });
  const errors = await open(page, "/", quiet);
  await expect(page.getByRole("heading", { name: "Próximos 7 dias" })).toBeVisible();
  await expect(page.getByText(/Planilha em dia/)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Avisos" })).toHaveCount(0);
  await expect(page.getByText(/guardar/)).toHaveCount(0);
  // The closed month lives in Mês.
  await expect(page.getByText("Setembro fechou")).toHaveCount(0);
  // On a wide window the empty middle column drops out: no hole between the two left.
  await page.setViewportSize({ width: 1600, height: 900 });
  await expect(page.locator(".board")).toHaveCSS("--three", "2");
  expect(errors).toEqual([]);
});

test("a card named after a known bank shows the bank's mark", async ({ page }) => {
  const errors = await open(page, "/faturas", banked);
  // The mark alone says the bank: the name is only for screen readers, on the card's link.
  const nubank = page.getByRole("link", { name: /^Nubank, .*, final 4321/ });
  await expect(nubank.locator(".bank-mark")).toBeVisible();
  await expect(nubank.getByText("Nubank", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /^Novembro:/ }).click();
  await page.getByRole("link", { name: /^Bia R\$ 354,90/ }).click();
  await expect(page.locator(".avatar.brand").first()).toBeVisible();
  await expect(page.locator(".avatar.mono")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the dock moves between the four tabs", async ({ page }) => {
  await open(page, "/");
  await page.getByRole("link", { name: "Faturas", exact: true }).click();
  await expect(page).toHaveURL(/\/faturas$/);
  await page.getByRole("link", { name: "Mês", exact: true }).click();
  await expect(page).toHaveURL(/\/mes$/);
});

test("a tip shows one at a time and stays gone once dismissed", async ({ page }) => {
  await open(page, "/mes");
  const tip = page.getByRole("complementary", { name: "Dica" });
  await expect(tip).toHaveCount(1);
  await tip.getByRole("button", { name: "Entendi" }).click();
  await expect(tip).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Mês" })).toBeAttached();
  await expect(tip).toHaveCount(0);
});

for (const [width, height] of [
  [390, 664],
  [360, 740],
] as const) {
  test(`with items to launch, Lançar is on the first screen of a ${width}×${height} phone`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page, "/");
    const go = page.getByRole("region", { name: "Para lançar" }).locator("button.q-go");
    const dock = await page.locator(".dock").boundingBox();
    const box = await go.boundingBox();
    // Above the dock's fade, whole.
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThan((dock?.y ?? 0) - 8);
    // Mia's line waits under the queue, and no tip comes before it.
    await expect(page.locator(".state-top .mia-line")).toHaveCount(0);
    await expect(page.getByRole("complementary", { name: "Dica" })).toHaveCount(0);
  });
}

test("the month's story opens from its closed month and becomes a picture to share", async ({
  page,
}) => {
  const errors = await open(page, "/mes?m=2026-09");
  const way = page.getByRole("button", { name: "Ver o resumo de setembro" });
  await way.click();
  const box = page.getByRole("dialog", { name: "Resumo de setembro" });
  await box.getByRole("button", { name: "Compartilhar" }).click();
  const sheet = page.getByRole("dialog", { name: "Compartilhar" });
  const download = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Compartilhar" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("neko-conquista.png");
  if (process.env.WIN_CARD_OUT) await file.saveAs(process.env.WIN_CARD_OUT);
  expect(errors).toEqual([]);
});

test("keys switch screens and months, but on the balance's line the arrows read its days", async ({
  page,
}) => {
  await open(page, "/");
  await expect(page.getByRole("heading", { level: 1, name: "Hoje" })).toBeVisible();
  await page.keyboard.press("3");
  await expect(page).toHaveURL(/\/mes$/);
  const month = page.locator(".month-pill h2");
  await expect(month).toHaveText("Outubro 2026");
  const line = page.getByRole("slider", { name: "Saldo de cada dia de outubro" });
  await expect(line).toHaveAttribute("aria-valuetext", /^Hoje: R\$\s23\.347,47$/);
  await line.focus();
  await page.keyboard.press("ArrowRight");
  await expect(line).toHaveAttribute("aria-valuetext", /^6 out, pela planilha: R\$/);
  await expect(month).toHaveText("Outubro 2026");
  // The day read shows what moved it, until Fechar gives the line back to today.
  const days = page.getByRole("region", { name: "Saldo dia a dia" });
  await expect(days.getByRole("heading", { name: "6 out, pela planilha" })).toBeVisible();
  await days.getByRole("button", { name: "Fechar o dia" }).click();
  await expect(line).toBeFocused();
  await expect(line).toHaveAttribute("aria-valuetext", /^Hoje/);
  await month.click();
  await page.keyboard.press("ArrowLeft");
  await expect(month).toHaveText("Setembro 2026");
  await expect(page.locator(".month-top")).toContainText("Setembro terminou com");
  await page.keyboard.press("1");
  await expect(page).toHaveURL(/\/$/);
  // 4 is the gear in Hoje's top, the one place that opens Ajustes.
  await page.keyboard.press("1");
  await expect(page).toHaveURL(/\/$/);
  // Once Hoje's top is drawn (the screen slides in after the address changes).
  await expect(
    page.locator(".state-top").getByRole("link", { name: "Ajustes", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("4");
  await expect(page).toHaveURL(/\/ajustes$/);
});

test("with the month's ceiling, Hoje shows what still fits for cards and Pix", async ({ page }) => {
  // Next month's bills and this month's Pix already hold R$ 600 of a R$ 2.500 ceiling.
  const errors = await open(page, "/", changed(ceiling(60_000)));
  const top = page.locator(".state-top");
  await expect(page.getByRole("heading", { name: "Ainda cabem no teto" })).toBeVisible();
  await expect(top).toHaveAttribute("data-tone", "good");
  await expect(top.locator(".bar-ends")).toHaveText("Usado R$ 600,00Teto R$ 2.500,00");
  await expect(top.locator(".top-stats")).toHaveText(
    "Faturas de novembroR$ 450,00Pix e débito de outubroR$ 150,00",
  );
  // No even pace with the month's ceiling, and no amount per day: parcels sit on the bill from
  // day one. The bar's two parts are the bills and the Pix.
  await expect(top).not.toContainText("por dia");
  await expect(top.locator(".bar-line .past")).toHaveCount(0);
  await top.getByRole("button", { name: "24% usado, como é calculado" }).click();
  await expect(page.getByText(/2\.500,00 de teto no mês menos R\$\s450,00/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("past the month's ceiling, Hoje shows the excess and the way to the purchases", async ({
  page,
}) => {
  const errors = await open(page, "/", changed(ceiling(290_000)));
  const top = page.locator(".state-top");
  await expect(page.getByRole("heading", { name: "Passou do teto" })).toBeVisible();
  await expect(top).toHaveAttribute("data-tone", "negative");
  await expect(top.locator(".big-money")).toContainText("R$ 400,00");
  await expect(top.locator(".bar-ends")).toHaveText("Usado R$ 2.900,00Teto R$ 2.500,00");
  // Over, only the part past the ceiling is coloured, and the bill's own warning is not repeated.
  await expect(top.locator(".bar-line .past")).toHaveCount(1);
  await expect(page.getByText(/acima da média/)).toHaveCount(0);
  // One next step, no daily goal: the bills, where the purchases that took it past are.
  await top.getByRole("button", { name: "116% usado, como é calculado" }).click();
  await page.getByRole("link", { name: "Ver as faturas" }).click();
  await expect(page).toHaveURL(/\/faturas$/);
  await expect(page.getByRole("heading", { level: 1, name: "Faturas" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("with a card's plan, the top says when its cycle closes and opens the bills", async ({
  page,
}) => {
  const errors = await open(page, "/", changed(cycle(290_000)));
  await expect(page.getByRole("heading", { name: "Cartão Azul passou do plano" })).toBeVisible();
  const box = page.locator(".state-top .top-box");
  await expect(box).toHaveText(
    /^O ciclo .*31 outFaltam 26 dias\. O que passar entra na fatura de novembro\.$/,
  );
  await box.click();
  await expect(page).toHaveURL(/\/faturas$/);
  expect(errors).toEqual([]);
});

test("taking out another change in the what-if sheet keeps the keys inside it", async ({
  page,
}) => {
  const errors = await open(page, "/simular");
  await expect(page.getByRole("heading", { name: "Menor saldo até 31 dez" })).toBeVisible();
  await page.keyboard.press("c");
  await page.keyboard.type("600");
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Saída", exact: true }).click();
  await page.keyboard.type("80");
  // The sheet is open on the saída; the purchase under it goes, and the saída gets the keys.
  await sheet.getByRole("button", { name: "Tirar compra" }).click();
  await expect(sheet.getByRole("button", { name: "Tirar compra" })).toHaveCount(0);
  await expect(sheet.locator(":focus")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("Simular opens apart from Hoje, moves only copies of the balances and forgets them", async ({
  page,
}) => {
  // Simular lives on Mês, beside the balance it plays with.
  const errors = await open(page, "/mes");
  await page.getByRole("link", { name: "Simular uma compra" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Simular" })).toBeFocused();
  await expect(page.getByText("Nada é salvo")).toBeVisible();
  // No ceiling in Ajustes: the sheet as it is, or the last months' average.
  await expect(page.getByRole("radio", { name: "Só a planilha" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "O teto" })).toHaveCount(0);
  // The Diário previsto is on, so Ajustes has no ceiling to set: no pointer to a hidden field.
  await expect(page.getByText(/Defina um teto/)).toHaveCount(0);
  const answer = page.getByRole("region", { name: "Menor saldo até 31 dez" });
  await expect(answer).toContainText("R$ 11.710,48");
  await expect(answer).toContainText("Só com o que já está na planilha.");
  // C asks the purchase in its sheet, the keys on its value.
  await page.keyboard.press("c");
  const one = page.getByRole("dialog", { name: "E se eu comprar…" });
  await expect(one.getByRole("textbox", { name: "Valor da compra" })).toBeFocused();
  await page.keyboard.type("600");
  // The parcels are one radio group: the arrows move the choice inside it.
  await one.getByRole("radio", { name: "2x", exact: true }).click();
  await page.keyboard.press("ArrowRight");
  await expect(one.getByRole("radio", { name: "3x" })).toBeChecked();
  await expect(one.getByText("1ª parcela em 12 out.")).toBeVisible();
  await expect(one.getByRole("listitem")).toHaveText([
    "Ainda cabem R$ 2.012,80no Diário de outubro, com a 1ª parcela",
    "Menor saldo cai R$ 600,00se for só essa compra",
  ]);
  // On Pix it leaves today, whole: no parcels to pick.
  await one.getByRole("radio", { name: "Pix" }).click();
  await expect(one.getByRole("radio", { name: "3x" })).toHaveCount(0);
  await expect(one.getByText("Sai da conta hoje.")).toBeVisible();
  await expect(one.getByRole("listitem").first()).toContainText("com a compra");
  await one.getByRole("radio", { name: "Cartão Azul" }).click();
  await expect(one.getByRole("radio", { name: "3x" })).toBeChecked();
  // One more, over the purchase: the newest first.
  await one.getByRole("button", { name: "Saída", exact: true }).click();
  const both = page.getByRole("dialog", { name: "E se…" });
  await expect(both.getByRole("textbox", { name: "Valor da saída" })).toBeFocused();
  await page.keyboard.type("50000");
  // Past what there is, it says where the balance lands instead of how far it falls.
  await expect(both.getByRole("listitem").first()).toHaveText(
    /^Menor saldo vai a −R\$\s[\d.,]+Abaixo de zero, se for só essa saída$/,
  );
  // A typo says so at once.
  await both.getByRole("button", { name: "Entrada", exact: true }).click();
  await expect(both.getByRole("textbox", { name: "Valor da entrada" })).toBeFocused();
  await page.keyboard.type("1,500.50");
  await expect(both.getByText("Use um valor como 1.500,00.")).toBeVisible();
  // The sheet closes on Esc and keeps what was asked, in the page's list.
  await page.keyboard.press("Escape");
  await expect(both).toBeHidden();
  const list = page.locator(".sim-rows");
  await expect(list.getByRole("listitem")).toHaveText([
    "EntradaFora da conta: confira o valor e o dia",
    "Saída de R$ 50.000,00Hoje",
    "Compra de R$ 600,003x no Cartão Azul",
  ]);
  // In the red, the answer says since when, and what the changes did, in reais.
  await expect(answer).toContainText("Fica negativo em 5 out.");
  await expect(answer).toContainText(/As mudanças tiram R\$\s[\d.,]+ do menor saldo/);
  await list.getByRole("button", { name: "Tirar entrada" }).click();
  await expect(page.getByText("Entrada removida.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "E se…" })).toBeFocused();
  // Taken out by mistake, it comes back as it was, until the next change.
  await page.getByRole("button", { name: "Desfazer" }).click();
  const back = list.getByRole("button", { name: /^Entrada/ });
  await expect(back).toBeFocused();
  await back.click();
  await expect(both.getByRole("textbox", { name: "Valor da entrada" })).toHaveValue("1,500.50");
  await both.getByRole("button", { name: "Tirar entrada" }).click();
  // Its neighbour already has a value: the keys go to it, not into the amount.
  await expect(page.getByRole("dialog").getByRole("region", { name: "E se sair…" })).toBeFocused();
  await both.getByRole("button", { name: "Ver a simulação" }).click();
  await expect(both).toBeHidden();
  await expect(page.getByRole("figure").getByText("Simulação")).toBeVisible();
  await page.getByText("Mês a mês").click();
  await expect(page.getByRole("columnheader", { name: "Só a planilha" })).toBeVisible();
  await page.screenshot({ path: "test-results/simular.png", fullPage: true });
  // Voltar with what-ifs typed asks first: staying keeps them, Sair forgets them.
  await page.getByRole("button", { name: "Voltar" }).click();
  const leave = page.getByRole("alertdialog", { name: "Sair e apagar as mudanças?" });
  await expect(leave).toContainText("Ao sair, as 2 mudanças somem.");
  await leave.getByRole("button", { name: "Continuar aqui" }).click();
  await expect(leave).toBeHidden();
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(leave.getByRole("button", { name: "Continuar aqui" })).toBeFocused();
  await leave.getByRole("button", { name: "Sair e apagar" }).click();
  // Leaving forgets it: back on Mês, where it was opened, and a new visit starts clean.
  await expect(page.getByRole("heading", { level: 1, name: "Mês" })).toBeVisible();
  const opener = page.getByRole("link", { name: "Simular uma compra" });
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(answer).toContainText("R$ 11.710,48");
  await expect(list).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Simular drops a change left without a value, and one with it opens again as it was", async ({
  page,
}) => {
  const errors = await open(page, "/simular");
  const tile = page.getByRole("button", { name: /^Compra/ }).first();
  await tile.click();
  const sheet = page.getByRole("dialog", { name: "E se eu comprar…" });
  await sheet.getByRole("button", { name: "Fechar" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator(".sim-rows")).toHaveCount(0);
  await expect(tile).toBeFocused();
  await tile.click();
  await page.keyboard.type("80");
  await sheet.getByRole("radio", { name: "Pix" }).click();
  await sheet.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("button", { name: /^Compra de R\$\s80,00/ }).click();
  await expect(sheet.getByRole("textbox")).toHaveValue("80");
  // Opened to be read: the amount, maybe hidden, waits for a tap.
  await expect(sheet.getByRole("textbox")).not.toBeFocused();
  await expect(sheet.getByRole("radio", { name: "Pix" })).toBeChecked();
  // The only one, taken out inside the sheet: the sheet goes, the way back stays.
  await sheet.getByRole("button", { name: "Tirar compra" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Desfazer" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Lançar à mão asks the value, how it was paid and the name, then offers Desfazer", async ({
  page,
}) => {
  // A card takes purchases once its closing day is set in Ajustes.
  const data = JSON.parse(projection);
  data.cardsKnown[0].closingEstimated = false;
  const errors = await open(page, "/", JSON.stringify(data));
  await page.getByRole("button", { name: "Lançar à mão" }).click();
  const form = page.getByRole("form", { name: "Lançar à mão" });
  await expect(form.getByRole("button", { name: "Lançar" })).toBeDisabled();
  await form.getByLabel("Valor").fill("18,90");
  // The box follows what is typed: today's Diário, then the bill of the card once it is one.
  await expect(form).toContainText("Diário de 5 out");
  await form.getByRole("radio", { name: "Cartão", exact: true }).check();
  await expect(form.getByRole("radio", { name: "Cartão Azul" })).toBeChecked();
  await form.getByRole("radio", { name: "3×" }).check();
  await expect(form).toContainText("Na planilha");
  await form.getByLabel("Nome").fill("Padaria");
  // A day the sheet does not have has no cell to write on: said, and Lançar waits.
  await form.getByRole("radio", { name: "Outro dia" }).check();
  await form.getByLabel("Dia", { exact: true }).fill("2031-01-05");
  await expect(form).toContainText("A planilha ainda não tem esse dia");
  await expect(form.getByRole("button", { name: "Lançar R$ 18,90" })).toBeDisabled();
  await form.getByRole("radio", { name: "Hoje" }).check();
  await form.getByRole("button", { name: "Lançar R$ 18,90" }).click();
  await expect(page.locator(".toast")).toContainText("Lançado: Padaria, R$ 18,90");
  await expect(page.getByRole("button", { name: "Desfazer" })).toBeVisible();
  await expect(form).toBeHidden();
  expect(errors).toEqual([]);
});

test("Simular leaves on a second Esc without asking again, since the bar already warned", async ({
  page,
}) => {
  const errors = await open(page, "/simular");
  await expect(page.getByRole("heading", { name: "Menor saldo até 31 dez" })).toBeVisible();
  await page.getByRole("button", { name: /^Saída/ }).click();
  await expect(page.getByRole("textbox", { name: "Valor da saída" })).toBeFocused();
  await page.keyboard.type("100");
  // The first Esc is the sheet's.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(
    page.getByText("Esc de novo sai e apaga as mudanças.", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { level: 1, name: "Hoje" })).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Simular keeps the what-ifs while Ajustes is read again, and lands on the new answer", async ({
  page,
}) => {
  await open(page, "about:blank");
  let fail = true;
  await page.route("**/api/settings", async (route) => {
    if (!fail)
      return route.fulfill({ json: { ...(API["/api/settings"] as object), cycleBudget: 300_000 } });
    // Slow enough to see "Tentando…" before it fails again, on a busy machine too.
    await new Promise((done) => setTimeout(done, 500));
    return route.fulfill({ status: 500, json: { error: "indisponível" } });
  });
  await page.goto("/simular");
  await expect(page.getByText("O teto de Ajustes não foi lido.")).toBeVisible();
  await page.keyboard.press("c");
  await page.keyboard.type("600");
  await page.getByRole("button", { name: "Ver a simulação" }).click();
  const row = page.getByRole("button", { name: /^Compra de R\$\s600,00/ });
  // Failing again keeps the row, and the keys stay on the button.
  const retry = page.getByRole("button", { name: /^(Tentar de novo|Tentando…)$/ });
  await retry.click();
  await expect(retry).toHaveText("Tentando…");
  await expect(retry).toHaveText("Tentar de novo");
  await expect(retry).toBeFocused();
  await expect(row).toBeVisible();
  // Read at last: the ceiling joins the paces, the row is still there, the keys on the answer.
  fail = false;
  await retry.click();
  await expect(page.locator("#sim-verdict")).toBeFocused();
  await expect(page.getByRole("radio", { name: "O teto" })).toBeVisible();
  await expect(row).toBeVisible();
});

test("Lançar com a Mia fills the form from one sentence, and only Lançar writes", async ({
  page,
}) => {
  const data = JSON.parse(projection);
  data.cardsKnown[0].closingEstimated = false;
  // The four parcels end in the next year's tab.
  const { months } = data.projection;
  months.push(
    ...months
      .filter((m: { year: number; month: number }) => m.year === 2026 && m.month <= 2)
      .map((m: object) => ({ ...m, year: 2027 })),
  );
  const errors = await open(page, "/", JSON.stringify(data));
  await page.getByRole("button", { name: "Lançar à mão" }).click();
  const form = page.getByRole("form", { name: "Lançar à mão" });
  const sentence = form.getByLabel("Escreva numa frase ou preencha embaixo");
  await expect(sentence).toBeFocused();
  await sentence.fill("farmácia 120 no azul em 4x ontem");
  // Enter fills; it does not launch.
  await sentence.press("Enter");
  await expect(form.getByText("Preenchido", { exact: true })).toBeVisible();
  await expect(form.getByLabel("Valor")).toHaveValue("120,00");
  await expect(form.getByRole("radio", { name: "Cartão Azul" })).toBeChecked();
  await expect(form.getByRole("radio", { name: "4×" })).toBeChecked();
  await expect(form.getByLabel("Nome")).toHaveValue("Farmácia");
  await expect(form.getByRole("radio", { name: "Ontem" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Desfazer" })).toHaveCount(0);
  await form.getByRole("button", { name: "Lançar R$ 120,00" }).click();
  await expect(page.getByRole("button", { name: "Desfazer" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("with no answer to take next, the focus waits on the deck's title", async ({ page }) => {
  const data = JSON.parse(projection);
  data.bank.queue = data.bank.queue.slice(0, 1);
  data.writing = false;
  const errors = await open(page, "/", JSON.stringify(data));
  const queue = page.getByRole("region", { name: "Para lançar" });
  // Writing off: the next item's Lançar can't take the focus.
  await expect(queue.getByRole("button", { name: "Lançar R$ 42,50" })).toBeDisabled();
  await ignore(page);
  await expect(queue).toContainText("2 de 2");
  await expect(queue).toContainText("Saldo do Nubank");
  await expect(queue.getByRole("heading", { name: "Para lançar" })).toBeFocused();
  // The last one gone: the title of what takes the deck's place has the focus.
  await ignore(page);
  const last = page.locator("#h-queue");
  await expect(last).toHaveText("Nada para lançar");
  await expect(last).toBeFocused();
  expect(errors).toEqual([]);
});

test("a bank total to check never takes the focus by itself", async ({ page }) => {
  const data = JSON.parse(projection);
  // Cartão Azul adds up; Cartão Verde's purchases don't, so its total waits for a look first.
  data.bank.queue = data.bank.queue.slice(3, 5);
  const errors = await open(page, "/", JSON.stringify(data));
  const queue = page.getByRole("region", { name: "Para lançar" });
  await ignore(page);
  await expect(queue).toContainText("2 de 3");
  await expect(queue.getByRole("button", { name: "Sim, lançar" })).toBeEnabled();
  await expect(queue.getByRole("heading", { name: "Para lançar" })).toBeFocused();
  expect(errors).toEqual([]);
});

test("a bank total to check is never launched blind: with values hidden it asks to show them", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await page.locator(".state-top").getByRole("button", { name: "Esconder valores" }).click();
  await toItem(page, "Fatura do Cartão Verde");
  await expect(queue).toContainText("No app do Cartão Verde, a fatura é R$ ••••?");
  await expect(queue.getByRole("button", { name: "Sim, lançar" })).toHaveCount(0);
  await queue.getByRole("button", { name: "Mostrar valores para conferir" }).click();
  await expect(queue).toContainText("a fatura é R$ 2.000,00?");
  await expect(queue.getByRole("button", { name: "Sim, lançar" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Outro valor launches the bill as the bank's app shows it, and the payback follows", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  const sent: unknown[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/entries") sent.push(r.postDataJSON());
  });
  await toItem(page, "Fatura do Cartão Verde");
  const other = queue.getByRole("button", { name: "Não, outro valor" });
  await other.click();
  const field = queue.getByRole("textbox", { name: "Quanto está no app do Cartão Verde?" });
  await expect(field).toBeFocused();
  await expect(queue).toContainText(
    "Como o cartão é de outra pessoa, o reembolso vai para o mesmo valor.",
  );
  // While typing, nothing else on the card argues with the value: no total, no question, no menu.
  await expect(queue).not.toContainText("R$ 2.000,00");
  await expect(queue.getByRole("button", { name: "Mais opções" })).toHaveCount(0);
  // The deck holds still while it is open, so nothing typed is lost.
  await expect(queue.getByRole("button", { name: /^Escolher item/ })).toBeDisabled();
  // Cancelar gives the focus back to the button that opened it.
  await queue.getByRole("button", { name: "Cancelar" }).click();
  await expect(other).toBeFocused();
  // Esc is Cancelar too.
  await other.click();
  await expect(field).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(other).toBeFocused();
  await other.click();
  await field.fill("42.50.");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(queue).toContainText("Escreva o valor como 42,50");
  await field.fill("1.874,30");
  // What goes to the sheet follows what is typed, the payback included.
  await expect(queue).toContainText("SaídaR$ 362,19vai paraR$ 1.874,30");
  await expect(queue).toContainText("ReembolsoR$ 537,26vai paraR$ 1.874,30");
  // The button says the figure it read, so a typo shows before it goes in.
  await queue.getByRole("button", { name: "Lançar R$ 1.874,30", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Lançado: Fatura do Cartão Verde, R$ 1.874,30" }),
  ).toBeVisible();
  // The app sends the option it showed and the value typed; the Worker builds the rest.
  expect(sent).toMatchObject([
    {
      key: expect.stringMatching(/^card:cartao verde:/),
      draft: { type: "card", card: "Cartão Verde" },
      adjust: { due: "2026-11-12", amount: 187_430 },
    },
  ]);
  expect(errors).toEqual([]);
});

test("5 de 6 opens the list of items, to go straight to one", async ({ page }) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  const count = queue.getByRole("button", { name: "Escolher item, 1 de 6" });
  await count.click();
  const list = page.getByRole("dialog", { name: "Para lançar" });
  await expect(list).toContainText("6 itens");
  await expect(list.getByRole("listitem")).toHaveCount(6);
  // Each row says what it is and its value; the closing of the day and the Saldo, in words.
  await expect(list).toContainText("Fatura do Cartão Azul6 compras novas · vence 12 novR$ 421,04");
  await expect(list).toContainText("Ana");
  await expect(list).toContainText("+R$ 150,00");
  await expect(list).toContainText("Previsto R$ 95,00 → R$ 0,00");
  await expect(list).toContainText("R$ 5.492,50 a mais no banco");
  // The item in front has the focus; Esc closes the list back on the count.
  await expect(list.locator("[aria-current='true']")).toBeFocused();
  // ← and → page the deck, not the list over it.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await expect(count).toBeFocused();
  await toItem(page, "Fatura do Cartão Verde");
  await expect(queue.getByRole("button", { name: "Escolher item, 5 de 6" })).toBeFocused();
  await expect(queue).toContainText("Fatura do Cartão Verde");
  expect(errors).toEqual([]);
});

test("Lançados hoje undoes a launch after its toast is gone, and brings back an ignored item", async ({
  page,
}) => {
  const later = "11111111-2222-4333-8444-555555555555";
  const data = changed((d) => {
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
  });
  const errors = await open(page, "/", data);
  const queue = page.getByRole("region", { name: "Para lançar" });
  await queue.getByRole("button", { name: "3 lançados hoje · 1 ignorado" }).click();
  const list = page.getByRole("dialog", { name: "Lançados e ignorados" });
  await expect(list).toContainText("Sorveteria · R$ 23,50");
  await expect(list).toContainText("4 out · Diário");
  // Another launch came after it in the same day: that one goes first.
  const before = list.getByRole("listitem").filter({ hasText: "Padaria · R$ 12,80" });
  await expect(before).toContainText("Desfaça antes: Sorveteria, R$ 23,50");
  await expect(before.getByRole("button")).toHaveCount(0);
  await expect(before.getByRole("link")).toHaveCount(0);
  // Changed in the sheet since: undo it there, not here.
  await expect(list).toContainText("Salário · R$ 5.000,00");
  await expect(list).toContainText(
    "Mudou na planilha depois. Desfazer daqui apagaria a sua mudança.",
  );
  await expect(list.getByRole("button", { name: "Desfazer Salário" })).toHaveCount(0);
  await expect(list.getByRole("link", { name: "Abrir na planilha: Salário" })).toBeVisible();
  const undo = page.waitForRequest((r) => r.url().endsWith("/undo"));
  await list.getByRole("button", { name: "Desfazer Sorveteria" }).click();
  expect((await undo).url()).toContain(`/api/entries/${later}/undo`);
  // The sheet goes, so what came of it is in sight.
  await expect(page.getByRole("status").filter({ hasText: "Desfeito: Sorveteria" })).toBeVisible();
  await expect(list).toHaveCount(0);
  await queue.getByRole("button", { name: "3 lançados hoje · 1 ignorado" }).click();
  const back = page.waitForRequest((r) => r.url().endsWith("/api/queue/unignore"));
  await list.getByRole("button", { name: "Trazer de volta Lanchonete da Esquina" }).click();
  expect((await back).postDataJSON()).toEqual({ key: "mov:m6" });
  await expect(list).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("undone from the keyboard, the notice says so and goes away by itself", async ({ page }) => {
  await page.clock.install();
  await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await queue.getByRole("button", { name: "Lançar R$ 42,50" }).click();
  const undo = page.getByRole("button", { name: "Desfazer" });
  await undo.focus();
  // Held while the keyboard is on Desfazer.
  await page.clock.runFor(30_000);
  await undo.press("Enter");
  const said = page.getByText("Desfeito: Feira do Bairro, R$ 42,50");
  await expect(said).toBeVisible();
  // Desfazer left with the focus on it: nothing holds the notice any more.
  await page.clock.runFor(11_000);
  await expect(said).toHaveCount(0);
});

test("two equal Pix are two writes, even when the answer to the first is lost", async ({
  page,
}) => {
  const data = JSON.parse(projection);
  const [pix] = data.bank.queue;
  data.bank.queue = [pix, { ...pix, key: "mov:igual" }];
  await open(page, "/", JSON.stringify(data));
  const sent: { id: string; key: string }[] = [];
  await page.route("**/api/entries", (route) => {
    sent.push(route.request().postDataJSON());
    return route.abort("connectionreset");
  });
  const queue = page.getByRole("region", { name: "Para lançar" });
  const go = queue.getByRole("button", { name: "Lançar R$ 42,50" });
  const launch = async (n: number) => {
    await go.click();
    await expect.poll(() => sent.length).toBe(n);
    await expect(queue.getByRole("alert")).toBeVisible();
  };
  await launch(1);
  await go.press("ArrowRight");
  await expect(queue).toContainText("2 de 3");
  await launch(2);
  await queue.getByRole("heading", { name: "Para lançar" }).press("ArrowLeft");
  await expect(queue).toContainText("1 de 3");
  await launch(3);
  expect(sent.map((s) => s.key)).toEqual([pix.key, "mov:igual", pix.key]);
  // The same item again keeps its id, so it writes once; the other one has its own.
  expect(sent[1]?.id).not.toBe(sent[0]?.id);
  expect(sent[2]?.id).toBe(sent[0]?.id);
});

test("a Saldo that is not the bank's is the last card, and its entry comes filled in", async ({
  page,
}) => {
  const data = JSON.parse(projection);
  data.bank.queue = [];
  const errors = await open(page, "/", JSON.stringify(data));
  const queue = page.getByRole("region", { name: "Para lançar" });
  await expect(queue).toContainText("1 de 1");
  await expect(queue).toContainText("Saldo do Nubank");
  await expect(queue).toContainText("O banco tem a mais");
  await expect(queue).toContainText("Entrou algo que não está na planilha?");
  const sent: unknown[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/entries") sent.push(r.postDataJSON());
  });
  await queue.getByRole("button", { name: "Conferir e lançar" }).click();
  const form = page.getByRole("form", { name: "Lançar à mão" });
  await expect(form.getByLabel("Valor")).toHaveValue("5492,50");
  await expect(form.getByRole("radio", { name: "Entrada" })).toBeChecked();
  await expect(form.getByRole("radio", { name: "Ontem" })).toBeChecked();
  await form.getByLabel("Nome").fill("Rendimento");
  await form.getByRole("button", { name: "Lançar R$ 5.492,50" }).click();
  await expect(page.getByRole("button", { name: "Desfazer" })).toBeVisible();
  // The difference goes along, so the Worker refuses it once the Saldo moved (launched elsewhere).
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    key: "saldo:549250",
    draft: { kind: "entrada", amount: 549_250 },
  });
  expect(errors).toEqual([]);
});

test("a closed day whose Saldo is not even says why, never that it bate", async ({ page }) => {
  const data = JSON.parse(projection);
  const { saldo } = data.bank;
  data.bank.queue = [];
  Object.assign(saldo, { diff: 199_00, launching: 0, bank: saldo.sheet + 199_00 });
  saldo.waiting = [
    { date: "2026-10-04", column: "saida", description: "Aulas de inglês", amount: 199_00 },
  ];
  await open(page, "/", JSON.stringify(data));
  const day = page.getByRole("region", { name: "Dia fechado" });
  await expect(day).toContainText("Aulas de inglês (R$ 199,00, 4 out) ainda não aparece no banco.");
  await expect(day).not.toContainText("bate");
  // A difference the owner set aside closes the day too.
  Object.assign(saldo, { waiting: [], ignored: true });
  await open(page, "/", JSON.stringify(data));
  await expect(day).toContainText("A diferença do saldo foi ignorada");
  await expect(day).not.toContainText("bate");
});

test("nothing waiting and the Saldo even: the day is closed, with its launches open", async ({
  page,
}) => {
  const data = JSON.parse(projection);
  data.bank.queue = [];
  Object.assign(data.bank.saldo, { diff: 0, launching: 0, bank: data.bank.saldo.sheet });
  const checked = page.waitForRequest((r) => r.url().endsWith("/api/habit/check"));
  const errors = await open(page, "/", JSON.stringify(data));
  const day = page.getByRole("region", { name: "Dia fechado" });
  await expect(day).toContainText("O saldo da planilha bate com o do banco");
  // The run has a line of its own in Hoje: said once.
  await expect(page.getByText("Planilha em dia há 12 dias")).toHaveCount(1);
  // Seen closed, the day counts in the streak.
  await checked;
  await expect(day).toContainText("Sorveteria · R$ 23,50");
  await expect(
    day.getByRole("button", { name: "Trazer de volta Lanchonete da Esquina" }),
  ).toBeVisible();
  // How fresh the banks are, and a tap reads them again; a bank that does not answer is said.
  await page.route("**/api/banks/refresh", (route) =>
    route.fulfill({ json: { ok: false, signIn: false } }),
  );
  await day.getByRole("button", { name: /^Bancos lidos/ }).click();
  await expect(day.getByRole("status")).toContainText("Algum banco não respondeu ao Meu Pluggy.");
  // Neko itself failing is not a bank's doing.
  await page.unroute("**/api/banks/refresh");
  await page.route("**/api/banks/refresh", (route) => route.fulfill({ status: 500, json: {} }));
  await day.getByRole("button", { name: /^Bancos lidos/ }).click();
  await expect(day.getByRole("status")).toContainText("O Neko não conseguiu atualizar os bancos.");
  expect(errors.filter((e) => !e.includes("500"))).toEqual([]);
  // With no internet it says so at once, instead of waiting for the connection to come back.
  await page.unroute("**/api/banks/refresh");
  await page.route("**/api/banks/refresh", (route) => route.abort("internetdisconnected"));
  await page.context().setOffline(true);
  await day.getByRole("button", { name: /^Bancos lidos/ }).click();
  await expect(day.getByRole("status")).toContainText("O Neko não conseguiu atualizar os bancos.");
});

test("a bank not read for days has its own card, with the two ways out", async ({ page }) => {
  const data = JSON.parse(projection);
  data.bank.stalled = [{ label: "Nubank", since: "2026-10-02" }];
  const errors = await open(page, "/", JSON.stringify(data));
  const card = page.getByRole("region", { name: "O Nubank não atualiza desde 2 out" });
  await expect(card).toContainText(
    "O que você gastou depois disso ainda não aparece em Para lançar.",
  );
  await expect(card.getByRole("link", { name: "Ver no Meu Pluggy" })).toHaveAttribute(
    "href",
    "https://passport.pluggy.ai",
  );
  const asked = page.waitForRequest((r) => r.url().endsWith("/api/banks/refresh"));
  await card.getByRole("button", { name: "Tentar agora" }).click();
  await asked;
  // Said once: not in the month's figure, nor under the deck.
  await expect(page.locator(".state-top")).not.toContainText("Nubank não atualiza");
  await expect(page.getByRole("button", { name: /^Bancos lidos/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Mia's line on Hoje goes with its cross, the next panel takes the focus and the Worker is told", async ({
  page,
}) => {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/mia/nota")) seen.push(r.postData() ?? "");
  });
  const errors = await open(page, "/");
  const line = page.getByRole("complementary", { name: "Mia" });
  await expect(line).toContainText("Cobrança repetida");
  await expect(line).toContainText("Cinema Estrela cobrou R$ 64,00 duas vezes no Cartão Azul");
  // The cross stands on its own: a tap on her words opens them, never puts them away.
  const words = await line.locator(".mia-line-text").evaluate((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return Math.max(...[...r.getClientRects()].map((c) => c.right));
  });
  const cross = await line.getByRole("button", { name: "Dispensar" }).boundingBox();
  expect(words).toBeLessThanOrEqual(cross?.x ?? 0);
  await line.getByRole("button", { name: "Dispensar" }).click();
  await expect(line).toHaveCount(0);
  // The keyboard lands on the panel that takes the line's place, in view.
  const focused = page.locator(":focus");
  await expect(focused).toHaveJSProperty("tagName", "H2");
  await expect(focused).toBeInViewport();
  await expect.poll(() => seen.length).toBe(1);
  expect(JSON.parse(seen[0] ?? "{}").id).toMatch(/^vigia:repetida\|/);
  expect(errors).toEqual([]);
});

test("the evening notification opens Hoje at Para lançar, its title in focus", async ({ page }) => {
  const errors = await open(page, "/#para-lancar");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await expect(queue.getByRole("heading", { name: "Para lançar" })).toBeFocused();
  // Its card stands 24 under the strip that takes the top's place: its margin and the ring's room.
  await expect
    .poll(() =>
      queue.evaluate((el) => {
        const strip = document.querySelector<HTMLElement>(".top-strip");
        return Math.round(el.getBoundingClientRect().top - (strip?.offsetHeight ?? 0));
      }),
    )
    .toBe(24);
  expect(errors).toEqual([]);
});

test("on a desktop the tabs stand on the left and the panels in three columns", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const errors = await open(page, "/");
  const tabs = await page.getByRole("navigation", { name: "Telas" }).boundingBox();
  const top = await page.locator(".state-top").boundingBox();
  const queue = await page.getByRole("region", { name: "Para lançar" }).boundingBox();
  const next = await page.getByRole("heading", { name: "Próximos 7 dias" }).boundingBox();
  expect(tabs && top && tabs.x + tabs.width < top.x).toBe(true);
  // The top in the month's colour goes across; Para lançar starts the first column under it, what
  // to know goes to the third.
  expect(top && queue && queue.y >= top.y + top.height && Math.abs(queue.x - top.x) < 2).toBe(true);
  expect(top && next && next.x + 600 > top.x + top.width - 2 && next.y > top.y + top.height).toBe(
    true,
  );
  expect(queue && next && next.x > queue.x + 600).toBe(true);
  expect(errors).toEqual([]);
});

test("the keyboard keeps its place: hiding values, opening Ajustes from the gear and coming back", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const top = page.locator(".state-top");
  await top.getByRole("button", { name: "Esconder valores" }).focus();
  await page.keyboard.press("Enter");
  // The values hide in place: the eye keeps the focus, with its new word.
  await expect(top.getByRole("button", { name: "Mostrar valores" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(top.getByRole("button", { name: "Esconder valores" })).toBeFocused();
  await top.getByRole("link", { name: "Ajustes", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Ajustes", level: 1 })).toBeFocused();
  await page.getByRole("link", { name: "Voltar" }).click();
  await expect(
    page.locator(".state-top").getByRole("link", { name: "Ajustes", exact: true }),
  ).toBeFocused();
  expect(errors).toEqual([]);
});

test("the first reading lands under the keyboard, and a read again that fails keeps the numbers", async ({
  page,
}) => {
  const errors = await open(page, "/");
  // The reading held back: the top is already there, neutral, with the day in its head and a line
  // under the bar saying what it waits for.
  let answer: () => void = () => undefined;
  const held = new Promise<void>((done) => {
    answer = done;
  });
  await page.route("**/api/projection", async (route) => {
    await held;
    await route.fulfill({ contentType: "application/json", body: projection });
  });
  await page.reload();
  const top = page.locator(".state-top");
  await expect(top).toHaveAttribute("data-tone", "neutral");
  await expect(top.locator(".masthead .read")).toHaveText(/^\S+, \d+º? de \S+$/);
  await expect(top.locator(".today").getByText("Lendo a planilha…")).toBeVisible();
  await top.getByRole("button", { name: "Esconder valores" }).focus();
  answer();
  await expect(page.locator("#h-dial")).toBeVisible();
  // The same head: the keyboard is still on the eye.
  await expect(top.getByRole("button", { name: "Esconder valores" })).toBeFocused();
  // V hides the values from anywhere, and the eye keeps the keyboard with its new word.
  await page.keyboard.press("v");
  await expect(top.getByRole("button", { name: "Mostrar valores" })).toBeFocused();
  await page.keyboard.press("v");
  // A read again that fails: the last reading stays, the head says it failed, the focus stays.
  await page.unroute("**/api/projection");
  await page.route("**/api/projection", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: "{}" }),
  );
  const read = top.getByRole("button", { name: "Ler a planilha de novo" });
  await read.focus();
  await page.keyboard.press("Enter");
  await expect(top.getByText(/^Falha ao ler · Lida 5\u00a0out, 08:00$/)).toBeVisible();
  await expect(page.locator("#h-dial")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(read).toBeFocused();
  expect(errors.filter((e) => !e.includes("503"))).toEqual([]);
});

test("a first reading that fails says so in Hoje's top, asking the sheet no more than its one retry", async ({
  page,
}) => {
  const errors = await open(page, "/");
  for (const [status, body, title, most] of [
    [503, "{}", "A planilha não foi lida", 2],
    [
      422,
      JSON.stringify({ error: "sheet-structure", message: "Falta a coluna Saldo." }),
      "A planilha mudou de formato",
      1,
    ],
  ] as const) {
    let asked = 0;
    await page.unroute("**/api/projection");
    await page.route("**/api/projection", (route) => {
      asked += 1;
      return route.fulfill({ status, contentType: "application/json", body });
    });
    await page.reload();
    const failed = page.getByRole("alert").filter({ hasText: title });
    await expect(failed).toBeVisible();
    // One head, in the neutral top, over the error: no second head reading again behind it.
    await expect(page.locator(".state-top")).toHaveAttribute("data-tone", "neutral");
    await expect(page.locator(".masthead")).toHaveCount(1);
    await expect(page.locator(".masthead .read")).toHaveText("Falha ao ler");
    await page.waitForTimeout(1500);
    await expect(failed).toBeVisible();
    expect(asked).toBeLessThanOrEqual(most);
    // Trying again from the keyboard keeps the error, busy, and the keys on its button.
    await page.unroute("**/api/projection");
    await page.route("**/api/projection", async (route) => {
      await new Promise((done) => setTimeout(done, 400));
      return route.fulfill({ status, contentType: "application/json", body });
    });
    const retry = failed.getByRole("button", { name: /^(Tentar de novo|Tentando…)$/ });
    await retry.focus();
    await page.keyboard.press("Enter");
    await expect(retry).toHaveText("Tentando…");
    await expect(retry).toBeFocused();
    await expect(retry).toHaveText("Tentar de novo", { timeout: 10_000 });
    await expect(retry).toBeFocused();
  }
  expect(errors.filter((e) => !/\b(503|422)\b/.test(e))).toEqual([]);
});

test("V hides the values in place: the item, its button and what is open stay under the keyboard", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const how = page.locator(".state-top").getByRole("button", { name: /como é calculado$/ });
  await how.focus();
  await page.keyboard.press("v");
  await expect(
    page.locator(".state-top").getByRole("button", { name: "Mostrar valores" }),
  ).toBeVisible();
  await expect(how).toBeFocused();
  await page.keyboard.press("v");
  // On the third item of the queue: the same item, the same button, nothing sent.
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/entries") sent.push(r.url());
  });
  const queue = page.getByRole("region", { name: "Para lançar" });
  // What is open stays open.
  await toItem(page, "Fatura do Cartão Azul");
  await queue.getByText("Mais 3 compras e um ajuste").click();
  await page.keyboard.press("v");
  await expect(queue.getByText("Uber *trip")).toBeVisible();
  await page.keyboard.press("v");
  await toItem(page, "Diário de 4 out");
  const name = await queue.locator(".q-head strong").textContent();
  const go = queue.locator("button.q-go");
  await go.focus();
  await page.keyboard.press("v");
  await expect(queue.locator(".q-head strong")).toHaveText(name ?? "");
  await expect(queue).toContainText("3 de 6");
  await expect(go).toBeFocused();
  expect(sent).toEqual([]);
  expect(errors).toEqual([]);
});

test("V during a read keeps the read going, and its button", async ({ page }) => {
  const errors = await open(page, "/");
  await expect(page.locator("#h-dial")).toBeVisible();
  let asked = 0;
  let answer: () => void = () => undefined;
  const held = new Promise<void>((done) => {
    answer = done;
  });
  await page.route("**/api/projection", async (route) => {
    asked += 1;
    await held;
    await route.fulfill({ contentType: "application/json", body: projection });
  });
  const top = page.locator(".state-top");
  await top.getByRole("button", { name: "Ler a planilha de novo" }).focus();
  await page.keyboard.press("Enter");
  await expect(top.getByText("Lendo a planilha…")).toBeVisible();
  await page.keyboard.press("v");
  await expect(top.getByText("Lendo a planilha…")).toBeVisible();
  const read = top.getByRole("button", { name: "Lendo a planilha" });
  await expect(read).toBeFocused();
  await page.keyboard.press("Enter");
  answer();
  await expect(top.getByText(/^Planilha lida/)).toBeVisible();
  expect(asked).toBe(1);
  expect(errors).toEqual([]);
});

test("a launch whose refresh fails is never offered again, on any tab", async ({ page }) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await expect(queue).toContainText("Feira do Bairro");
  await page.route("**/api/projection", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: "{}" }),
  );
  await queue.getByRole("button", { name: "Lançar R$ 42,50" }).click();
  await expect(queue).not.toContainText("Feira do Bairro");
  await expect(page.locator(".state-top").getByText(/^Falha ao ler · Lida/)).toBeVisible();
  await page.getByRole("link", { name: "Mês", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mês" })).toBeVisible();
  await page.getByRole("link", { name: "Hoje", exact: true }).click();
  await expect(queue).toBeVisible();
  await expect(queue).not.toContainText("Feira do Bairro");
  // A reading made after the answer decides by itself: here the item is back (undone elsewhere).
  const later = JSON.parse(projection);
  later.sheet.readAt = "2026-10-05T11:30:00.000Z";
  await page.unroute("**/api/projection");
  await page.route("**/api/projection", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(later) }),
  );
  await page.keyboard.press("r");
  await expect(queue).toContainText("Feira do Bairro");
  expect(errors.filter((e) => !e.includes("503"))).toEqual([]);
});

test("a sheet out of its format stays so until it is read: a later failure brings no old number back", async ({
  page,
}) => {
  const errors = await open(page, "/");
  await expect(page.locator("#h-dial")).toBeVisible();
  const answer = (status: number, body: string) =>
    page.route("**/api/projection", (route) =>
      route.fulfill({ status, contentType: "application/json", body }),
    );
  const message = "Falta a coluna Saldo.";
  const url = "https://docs.google.com/spreadsheets/d/planilha-de-teste/edit";
  await answer(422, JSON.stringify({ error: "sheet-structure", message, url }));
  await page.keyboard.press("r");
  const failed = page.getByRole("alert").filter({ hasText: "A planilha mudou de formato" });
  await expect(failed).toContainText(message);
  // Fixed in the sheet, one tap away.
  await expect(failed.getByRole("link", { name: "Abrir a planilha" })).toHaveAttribute("href", url);
  await page.unroute("**/api/projection");
  await answer(503, "{}");
  await failed.getByRole("button", { name: "Tentar de novo" }).focus();
  // A key pressed before the answer lands is ignored: the next one waits for it.
  const again = page.waitForResponse("**/api/projection");
  await page.keyboard.press("Enter");
  await again;
  await expect(failed.getByRole("button", { name: "Tentar de novo" })).toBeFocused();
  await expect(failed).toBeVisible();
  await expect(page.locator("#h-dial")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Para lançar" })).toHaveCount(0);
  // Read at last: the numbers are back and the keys go to them.
  await page.unroute("**/api/projection");
  await answer(200, projection);
  await page.keyboard.press("Enter");
  await expect(page.locator("#h-dial")).toBeFocused();
  expect(errors.filter((e) => !/\b(503|422)\b/.test(e))).toEqual([]);
});

test("an older read that lands late does not end the sheet out of its format", async ({ page }) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await expect(queue).toContainText("Feira do Bairro");
  let late: () => void = () => undefined;
  const held = new Promise<void>((done) => {
    late = done;
  });
  let asked = 0;
  await page.route("**/api/projection", async (route) => {
    asked += 1;
    if (asked === 1) {
      await held;
      return route.fulfill({ contentType: "application/json", body: projection }).catch(() => {});
    }
    if (asked === 2)
      return route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({ error: "sheet-structure", message: "Falta a coluna Saldo." }),
      });
    return route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
  });
  // One read on its way, and the answer to an item asks for another.
  await page.keyboard.press("r");
  await expect.poll(() => asked).toBe(1);
  await ignore(page);
  const failed = page.getByRole("alert").filter({ hasText: "A planilha mudou de formato" });
  await expect(failed).toBeVisible();
  const landed = page.waitForResponse((r) => r.url().endsWith("/api/projection") && r.ok());
  late();
  await landed;
  await failed.getByRole("button", { name: "Tentar de novo" }).click();
  await expect.poll(() => asked).toBeGreaterThan(2);
  await expect(failed.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
  await expect(page.locator("#h-dial")).toHaveCount(0);
  await expect(queue).toHaveCount(0);
  expect(errors.filter((e) => !/\b(503|422)\b/.test(e))).toEqual([]);
});

test("hiding the values covers the amounts in a form too, until the owner goes into it", async ({
  page,
}) => {
  const data = JSON.parse(projection);
  data.bank.queue.unshift(JSON.parse(queueStates).mia);
  const errors = await open(page, "/", JSON.stringify(data));
  const queue = page.getByRole("region", { name: "Para lançar" });
  await expect(queue).toContainText("“Gastei 18 na padaria ontem”");
  await page.locator(".state-top").getByRole("button", { name: "Esconder valores" }).click();
  // What was said to Mia has the value in it, maybe in words: it leaves with the values.
  await expect(queue).toContainText("Da sua conversa com a Mia");
  await expect(queue).not.toContainText("Gastei");
  await queue.getByRole("button", { name: "Ajustar" }).click();
  const form = page.getByRole("form", { name: "Ajustar antes de lançar" });
  // Opening the sheet does not go into the field for the owner.
  const value = form.getByLabel("Valor");
  await expect(value).toHaveValue("••••");
  await value.click();
  await expect(value).toHaveValue("18,00");
  await value.fill("19,10");
  await form.getByLabel("Nome").click();
  await expect(value).toHaveValue("••••");
  await expect(form).not.toContainText("19,10");
  await page.keyboard.press("Escape");
  // Outro valor, being typed, goes under the dots as soon as the eye is tapped.
  await page.locator(".state-top").getByRole("button", { name: "Mostrar valores" }).click();
  await toItem(page, "Fatura do Cartão Verde");
  await queue.getByRole("button", { name: "Não, outro valor" }).click();
  const other = queue.getByRole("textbox");
  await other.fill("1.874,30");
  await page.locator(".state-top").getByRole("button", { name: "Esconder valores" }).click();
  await expect(other).toHaveValue("••••");
  await expect(queue).not.toContainText("1.874,30");
  await page.locator(".state-top").getByRole("button", { name: "Mostrar valores" }).click();
  await expect(other).toHaveValue("1.874,30");
  expect(errors).toEqual([]);
});

/** Launches the items before the first bill, one Enter each. */
const runToBill = async (page: Page) => {
  const queue = page.getByRole("region", { name: "Para lançar" });
  await queue.getByRole("button", { name: /^Lançar R\$/ }).focus();
  for (const next of ["Ana", "Diário de 4 out", "Fatura do Cartão Azul"]) {
    await page.keyboard.press("Enter");
    await expect(queue.getByRole("article", { name: next })).toBeVisible();
  }
  return queue;
};

test("a run of launches lands on a bill with its name in sight, clear of Desfazer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 839 });
  const errors = await open(page, "/");
  const queue = await runToBill(page);
  const go = queue.getByRole("button", { name: "Lançar R$ 421,04" });
  await expect(go).toBeFocused();
  await expect(queue.getByText("Fatura do Cartão Azul", { exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const toast = document.querySelector(".toast")?.getBoundingClientRect().top ?? 0;
        return toast - (document.activeElement?.getBoundingClientRect().bottom ?? 0);
      }),
    )
    .toBeGreaterThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("a bill taller than the screen gives the focus to the title, not to Lançar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const errors = await open(page, "/");
  const queue = await runToBill(page);
  await expect(queue.getByRole("heading", { name: "Para lançar" })).toBeFocused();
  await expect(queue.getByText("Fatura do Cartão Azul", { exact: true })).toBeInViewport({
    ratio: 1,
  });
  expect(errors).toEqual([]);
});

test("Enter held down launches one item, not the run of them", async ({ page }) => {
  const errors = await open(page, "/");
  let writes = 0;
  await page.route("**/api/entries", (route) => {
    writes++;
    return route.fulfill({ json: { entryId: `e${writes}`, state: "done" } });
  });
  const queue = page.getByRole("region", { name: "Para lançar" });
  await queue.getByRole("button", { name: "Lançar R$ 42,50" }).focus();
  await page.keyboard.down("Enter");
  const next = queue.getByRole("article", { name: "Ana" });
  await expect(next.getByRole("button", { name: /^Lançar/ })).toBeFocused();
  // Still down: the key repeats on the next item's button.
  for (let i = 0; i < 3; i++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(next.getByRole("button", { name: /^Lançar/ })).toBeEnabled();
  expect(writes).toBe(1);
  expect(errors).toEqual([]);
});

test("Desfazer that fails stays to be tried again, and then the focus is on the deck", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await queue.getByRole("button", { name: "Lançar R$ 42,50" }).click();
  const undo = page.getByRole("button", { name: "Desfazer" });
  await expect(undo).toBeVisible();
  let down = true;
  await page.route("**/api/entries/*/undo", (route) =>
    down
      ? route.abort("internetdisconnected")
      : route.fulfill({ json: { entryId: "e1", state: "undone" } }),
  );
  await undo.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".toast")).toContainText("A conexão caiu");
  await expect(undo).toBeEnabled();
  down = false;
  await page.keyboard.press("Enter");
  await expect(page.locator(".toast")).toContainText("Desfeito: Feira do Bairro, R$ 42,50");
  await expect(queue.getByRole("article", { name: "Feira do Bairro" })).toBeVisible();
  await expect(queue.getByRole("heading", { name: "Para lançar" })).toBeFocused();
  expect(errors.filter((e) => !e.includes("ERR_INTERNET_DISCONNECTED"))).toEqual([]);
});

test("Desfazer pressed while its item leaves keeps the keyboard, so Enter tries it again", async ({
  page,
}) => {
  const noon = new Date("2026-10-05T12:00:00-03:00").getTime();
  await page.clock.install({ time: noon });
  await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  const go = queue.getByRole("button", { name: "Lançar R$ 42,50" });
  await expect(go).toBeVisible();
  await page.clock.pauseAt(noon + 60_000);
  let write = () => {};
  const written = new Promise<void>((done) => {
    write = done;
  });
  let launches = 0;
  await page.route("**/api/entries", async (route) => {
    launches++;
    await written;
    await route.fulfill({ json: { entryId: "e1", state: "done" } });
  });
  let undone = 0;
  await page.route("**/api/entries/*/undo", (route) => {
    undone++;
    return route.abort();
  });
  await go.click();
  await page.clock.runFor(10);
  write();
  const undo = page.locator(".toast").getByRole("button", { name: "Desfazer" });
  await expect(undo).toBeVisible();
  // The clock stands still, so the item is still on its way out when Desfazer fails.
  await expect(queue.locator(".q-card.leaving")).toHaveCount(1);
  await undo.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => undone).toBe(1);
  await page.clock.runFor(1000);
  await expect(page.locator(".toast")).toContainText("A conexão caiu");
  await expect(queue.getByRole("article", { name: "Ana" })).toBeVisible();
  await expect(undo).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => undone).toBe(2);
  expect(launches).toBe(1);
});

test("an undo that ends after the next launch leaves that launch its Desfazer", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  let answer = () => {};
  const slow = new Promise<void>((done) => {
    answer = done;
  });
  await page.route("**/api/entries/*/undo", async (route) => {
    await slow;
    await route.fulfill({ json: { entryId: "e1", state: "undone" } });
  });
  await queue.getByRole("button", { name: "Lançar R$ 42,50" }).click();
  const toast = page.locator(".toast");
  await toast.getByRole("button", { name: "Desfazer" }).click();
  await expect(toast.getByRole("button", { name: "Desfazendo…" })).toBeDisabled();
  await expect(queue.getByRole("article", { name: "Ana" })).toBeVisible();
  await queue.getByRole("button", { name: "Lançar R$ 150,00" }).click();
  await expect(toast).toContainText("Lançado: Ana");
  await expect(toast.getByRole("button", { name: "Desfazer" })).toBeEnabled();
  // Answered, the sheet is read again: the first one is back in Para lançar.
  const read = page.waitForResponse("**/api/projection");
  answer();
  await read;
  await expect(toast).toContainText("Lançado: Ana");
  await expect(toast.getByRole("button", { name: "Desfazer" })).toBeEnabled();
  expect(errors).toEqual([]);
});

test("an undo that fails after the next launch waits for its turn and says which one it was", async ({
  page,
}) => {
  await page.clock.install();
  await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  let answer = () => {};
  const slow = new Promise<void>((done) => {
    answer = done;
  });
  await page.route("**/api/entries/*/undo", async (route) => {
    await slow;
    await route.abort();
  });
  await queue.getByRole("button", { name: "Lançar R$ 42,50" }).click();
  const toast = page.locator(".toast");
  await toast.getByRole("button", { name: "Desfazer" }).click();
  await page.clock.runFor(1000);
  await queue.getByRole("button", { name: "Lançar R$ 150,00" }).click();
  await expect(toast).toContainText("Lançado: Ana");
  // Pressed now, Desfazer has to mean Ana.
  const failed = page.waitForEvent("requestfailed", (r) => r.url().endsWith("/undo"));
  answer();
  await failed;
  await page.clock.runFor(1000);
  await expect(toast).toContainText("Lançado: Ana");
  await page.mouse.move(0, 0);
  await page.clock.runFor(10_000);
  await expect(toast).toContainText("Não desfez: Feira do Bairro, R$ 42,50");
  await expect(toast.getByRole("button", { name: "Desfazer" })).toBeEnabled();
});

test("with text at 200% on a small phone, nothing of Para lançar leaves the screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const errors = await open(page, "/");
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  const queue = page.getByRole("region", { name: "Para lançar" });
  // How far anything of the card goes past its sides.
  const past = () =>
    queue.locator(".q-card").evaluate((card) => {
      const box = card.getBoundingClientRect();
      return Math.max(
        ...[...card.querySelectorAll<HTMLElement>("*:not(.wheel, .wheel *, dialog, dialog *)")]
          .filter((e) => e.checkVisibility() && !e.closest(".sr-only, dialog"))
          .map((e) => e.getBoundingClientRect())
          .map((r) => Math.max(box.left - r.left, r.right - box.right)),
      );
    });
  await queue.getByRole("button", { name: "Mais opções" }).click();
  await expect(queue.getByRole("button", { name: "Ignorar" })).toBeInViewport({ ratio: 1 });
  expect(await past()).toBeLessThanOrEqual(0);
  await page.keyboard.press("Escape");
  for (const bill of ["Fatura do Cartão Azul", "Fatura do Cartão Verde"]) {
    await toItem(page, bill);
    expect(await past(), bill).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});

test("an answer undone before its item is off the deck leaves the item there, ready", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await expect(queue).toContainText("Feira do Bairro");
  // Desfazer pressed as soon as it shows, while the item still slides away.
  await queue.getByRole("button", { name: "Mais opções" }).click();
  await page.evaluate(() => {
    const undo = () => {
      const b = document.querySelector<HTMLElement>(".toast button");
      if (b) b.click();
      else requestAnimationFrame(undo);
    };
    [...document.querySelectorAll<HTMLElement>("#para-lancar button")]
      .find((b) => b.textContent?.trim() === "Ignorar")
      ?.click();
    undo();
  });
  await expect(page.locator(".toast")).toContainText("Desfeito: ");
  await expect(queue).toContainText("Feira do Bairro");
  await expect(queue.locator(".q-card")).not.toHaveClass(/leaving/);
  await expect(queue.getByRole("button", { name: "Lançar R$ 42,50" })).toBeEnabled();
  expect(errors).toEqual([]);
});

test("Mia says why she did not open, with the way back, on a phone too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "/");
  await page.unroute("**/api/mia").catch(() => {});
  await page.route("**/api/mia", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: "{}" }),
  );
  await page.goto("/mia");
  const failed = page.getByRole("alert").filter({ hasText: "A Mia não abriu" });
  await expect(failed).toBeVisible();
  await expect(failed.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("#h-dial")).toBeVisible();
  expect(errors.filter((e) => !e.includes("503"))).toEqual([]);
});

test("a move away from Ajustes by the rail leaves the keys on the rail, with nothing waiting to take them", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const errors = await open(page, "/ajustes");
  const rail = page.getByRole("navigation", { name: "Telas" });
  await rail.getByRole("link", { name: "Faturas", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Faturas" })).toBeVisible();
  await expect(rail.getByRole("link", { name: "Faturas", exact: true })).toBeFocused();
  await rail.getByRole("link", { name: "Hoje", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#h-dial")).toBeVisible();
  await expect(rail.getByRole("link", { name: "Hoje", exact: true })).toBeFocused();
  expect(errors).toEqual([]);
});

test("a tab's key pressed from a control of the screen lands the keys on the next screen's name", async ({
  page,
}) => {
  const errors = await open(page, "/");
  await page.locator(".state-top").getByRole("link", { name: "Ajustes" }).focus();
  await page.keyboard.press("2");
  await expect(page.getByRole("heading", { level: 1, name: "Faturas" })).toBeFocused();
  await page.keyboard.press("1");
  await expect(page.getByRole("heading", { level: 1, name: "Hoje" })).toBeFocused();
  expect(errors).toEqual([]);
});

test("in a window at 200% zoom the bar steps down while the page scrolls down, and back up", async ({
  page,
}) => {
  await page.setViewportSize({ width: 195, height: 422 });
  const errors = await open(page, "/");
  const dock = page.locator("nav.dock").first();
  await expect(page.locator("#h-dial")).toBeVisible();
  await page.evaluate(() => window.scrollBy(0, 400));
  await expect(dock).toHaveAttribute("data-tucked");
  await page.evaluate(() => window.scrollBy(0, -120));
  await expect(dock).not.toHaveAttribute("data-tucked");
  // The keyboard on it brings it back too.
  await page.evaluate(() => window.scrollBy(0, 400));
  await expect(dock).toHaveAttribute("data-tucked");
  await dock.getByRole("link", { name: "Faturas" }).focus();
  await expect(dock).not.toHaveAttribute("data-tucked");
  expect(errors).toEqual([]);
});

test("with large text on a small phone every destination keeps its name whole, and Mês its width", async ({
  page,
}) => {
  // 320 wide with the browser's text at 200%: the amount goes under the name.
  await page.setViewportSize({ width: 320, height: 640 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.enable");
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
  const errors = await open(page, "/mes");
  const names = page.locator(".outflows > li > .name");
  await expect(names.first()).toBeVisible();
  const cut = await names.evaluateAll((all) =>
    all.flatMap((el) => {
      const words = document.createRange();
      const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
      if (!text) return ["no name"];
      words.selectNodeContents(text);
      const lines = words.getClientRects().length;
      const count = (text.textContent ?? "").trim().split(/\s+/).length;
      return lines > count ? [`${text.textContent}: ${lines} lines`] : [];
    }),
  );
  expect(cut).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(errors).toEqual([]);
});

test("the fade and the band under the tabs take a tap, so nothing half hidden there can be pressed", async ({
  page,
}) => {
  // Short, so Para lançar's first Lançar can be scrolled down to the bar.
  await page.setViewportSize({ width: 360, height: 580 });
  const errors = await open(page, "/");
  const sent: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/entries")) sent.push(r.url());
  });
  const dock = await page.locator(".dock").boundingBox();
  expect(dock).not.toBeNull();
  const top = dock?.y ?? 0;
  // A Lançar of Para lançar scrolled until only its top 4px stand above the bar, in the fade: its
  // words are gone and the press must not write.
  const lancar = page
    .getByRole("region", { name: "Para lançar" })
    .getByRole("button", { name: /^Lançar/ })
    .first();
  const box = await lancar.boundingBox();
  expect(box).not.toBeNull();
  await page.evaluate((y) => window.scrollTo(0, y), (box?.y ?? 0) - (top - 4));
  const at = await lancar.boundingBox();
  expect(Math.round(at?.y ?? 0)).toBe(Math.round(top - 4));
  const hits = await page.evaluate((top) => {
    const out: boolean[] = [];
    for (const x of [2, innerWidth / 2, innerWidth - 2]) {
      for (let y = Math.ceil(top) - 31; y < innerHeight; y += 6) {
        out.push(Boolean(document.elementFromPoint(x, y)?.closest(".dock")));
      }
    }
    return out;
  }, top);
  expect(hits.every(Boolean)).toBe(true);
  const url = page.url();
  await page.touchscreen.tap((at?.x ?? 0) + 20, (at?.y ?? 0) + 1);
  await page.touchscreen.tap((at?.x ?? 0) + 20, top + 10);
  await page.touchscreen.tap(180, 574);
  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
  expect(page.url()).toBe(url);
  // A drag that starts on the band still scrolls the page.
  const before = await page.evaluate(() => scrollY);
  await page.mouse.move(180, top + 20);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

test.describe("at a desk", () => {
  // A mouse, no on-screen keyboard: the pointer is fine, as on a laptop.
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test("Mia is a chat in the middle, beside the rail, the field under her intro and in focus", async ({
    page,
  }) => {
    const errors = await open(page, "/mia", projection, MIA_API);
    await page.route("**/api/mia2", (route) =>
      route.fulfill({
        status: 200,
        headers: { "content-type": "application/x-ndjson" },
        body: [
          { t: "sessao", id: "sesn_teste" },
          { t: "mensagem", id: "m1", texto: "Cabem R$ 300,00 até o fim do mês.", valores: {} },
          { t: "fim" },
        ]
          .map((l) => `${JSON.stringify(l)}\n`)
          .join(""),
      }),
    );
    const field = page.getByRole("textbox", { name: "Pergunta para a Mia" });
    // The field is ready for the first words, as in every desktop chat, the keys named under it.
    await expect(field).toBeFocused();
    await expect(page.getByText("volta ao campo")).toBeVisible();
    // The tabs stay at hand as the rail, none of them current, and her own button under them is.
    const rail = page.getByRole("navigation", { name: "Telas" });
    await expect(rail.getByRole("link")).toHaveCount(4);
    await expect(rail.locator("[aria-current]")).toHaveCount(1);
    await expect(rail.locator("a.mia-tab")).toHaveAttribute("aria-current", "page");
    const side = await rail.boundingBox();
    const bar = await page.locator(".mia-bar").boundingBox();
    const form = await page.locator("form.mia-form").boundingBox();
    const title = await page.getByRole("heading", { name: "Oi, eu sou a Mia." }).boundingBox();
    // Her bar runs from the rail to the window's edge; one column of 48rem in the room left.
    expect(side && bar && bar.x >= side.x + side.width && bar.x + bar.width === 1440).toBe(true);
    expect(form && Math.round(form.width)).toBe(768);
    expect(form && bar && Math.abs(form.x + form.width / 2 - (bar.x + bar.width / 2))).toBeLessThan(
      2,
    );
    expect(form && title && form.y > title.y && form.y < 900 * 0.7).toBe(true);
    // Starting a question keeps the field where it was.
    await page.getByRole("button", { name: "Posso comprar…?" }).click();
    expect((await page.locator("form.mia-form").boundingBox())?.y).toBe(form?.y);
    // After her answer the field keeps the focus: the next question is typed right away.
    await field.fill("Quanto ainda cabe?");
    await field.press("Enter");
    await expect(page.getByText("Cabem R$ 300,00 até o fim do mês.")).toBeVisible();
    await expect(field).toBeFocused();
    await page.keyboard.type("E dezembro?");
    await expect(field).toHaveValue("E dezembro?");
    // Back from a tab of the rail, the field has the focus again, under the same conversation.
    await rail.getByRole("link", { name: "Faturas", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Faturas" })).toBeVisible();
    await page.goBack();
    await expect(page.getByText("Cabem R$ 300,00 até o fim do mês.")).toBeVisible();
    await expect(field).toBeFocused();
    // From anywhere on the page, "/" goes back to the field, and types nothing.
    await page.getByRole("button", { name: "Nova conversa" }).focus();
    await page.keyboard.press("/");
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("");
    // In the conversation the keys give their room to her answers.
    await expect(page.getByText("volta ao campo")).toBeHidden();
    expect(errors).toEqual([]);
  });
});

test("Neko counts the screens it shows, and Ajustes tells what was used", async ({ page }) => {
  const counted: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/usage") && r.method() === "POST")
      counted.push(JSON.parse(r.postData() ?? "{}").event);
  });
  const errors = await open(page, "/");
  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
  await expect.poll(() => counted).toEqual(["hoje", "ajustes"]);
  await page.getByRole("link", { name: /^Segurança e acesso/ }).click();
  await page.getByRole("link", { name: /^Aberto em 12 dos últimos 30 dias/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Uso do Neko" })).toBeFocused();
  const usage = page.locator("main");
  await expect(usage).toContainText("Aberto em 12 dos últimos 30 diasNo app Android10 dias");
  await expect(usage).toContainText("TelasHoje31 vezes");
  await expect(usage).toContainText("BotõesSimularNunca");
  await expect(usage).toContainText(
    "Notificações abertasContas e teto3 vezesLançar o dia8 vezesAvisosNunca",
  );
  await expect(usage).toContainText("Nenhum valor da planilha");
  expect(errors).toEqual([]);
});
