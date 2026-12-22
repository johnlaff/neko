import { expect, test } from "@playwright/test";
import { API, banked, ceiling, changed, cycle, open, projection } from "./fixtures.ts";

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

test("the bank shows only where it and the sheet differ", async ({ page }) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  // One item at a time, with the count and a way to the next one.
  await expect(queue.getByRole("button", { name: "Lançar" })).toHaveCount(1);
  await expect(queue).toContainText("1 de 6");
  // Each item says why it is there and what Lançar writes, line by line, with the day's total.
  await expect(queue).toContainText("Linha nova na planilha3 out · DiárioR$ 42,50");
  await queue.getByRole("button", { name: "Detalhes" }).click();
  await expect(queue).toContainText("Total do Diário em 3 outR$ 56,38 → R$ 98,88");
  await expect(queue.getByText("1 ignorado")).toBeVisible();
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
  const next = queue.getByRole("button", { name: "Próximo" });
  for (let i = 0; i < 3; i++) await next.click();
  // How much the bill goes up on top, then what Lançar writes, as in every item.
  await expect(queue).toContainText("Vence 12 nov");
  await expect(queue).toContainText("Subiu R$ 421,04");
  await expect(queue).toContainText(
    "12 nov · Saída · Cartão AzulR$ 3.259,11Era R$ 2.838,07+R$ 421,04",
  );
  // Why: the purchases the sheet lacks, the biggest first, every row in sight adding up to the
  // rise, the rest folded into one row and the bank's 4 cents of rounding in one of its own.
  await expect(queue).toContainText("6 compras de 2 a 4 out");
  await expect(queue).toContainText("Posto da Avenida 3 outR$ 210,00");
  await expect(queue).toContainText("Mais 3 comprasR$ 31,73");
  await expect(queue).toContainText("Arredondamento do banco−R$ 0,04");
  await expect(queue.getByText("Uber *trip")).toBeHidden();
  await queue.getByText("Mais 3 compras").click();
  await expect(queue).toContainText("Uber *trip 3 outR$ 4,00");
  // Open, the row leaves its sum to the purchases under it, so what shows still adds up.
  await expect(queue.locator(".q-more > summary > .amount").first()).toBeHidden();
  await expect(queue).not.toContainText("O banco já tem compras");
  await queue.screenshot({ path: "test-results/fatura-subiu.png", animations: "disabled" });
  // Someone else's card: the bill and her payback go together unless only the bill is picked.
  // Nothing on it adds up to the rise: its newest purchases wait behind a tap.
  await next.click();
  await expect(queue).toContainText(
    "As compras do banco não somam essa diferença. Confira no app do banco se a fatura de 12 nov é R$ 2.000,00. Se não for, use Outro valor.",
  );
  await expect(queue.getByRole("button", { name: "Lançar R$ 2.000,00" })).toBeVisible();
  await expect(queue.getByRole("button", { name: "Outro valor" })).toBeVisible();
  await expect(queue.getByText("Livraria")).toBeHidden();
  await queue.screenshot({ path: "test-results/fatura-sem-compras.png", animations: "disabled" });
  const choice = queue.getByRole("group", { name: "O que lançar" });
  await expect(choice.getByRole("radio", { name: "Fatura e reembolso" })).toBeChecked();
  // Her payback follows the whole bill, and says so.
  await expect(queue).toContainText("12 nov · Entrada · Cartão Verde");
  await expect(queue).toContainText("Era R$ 537,26+R$ 1.462,74Reembolso igual ao total da fatura");
  // What each pick writes, one tap away.
  await queue.getByText("Como é calculado").click();
  await expect(queue).toContainText("O reembolso fica em Para lançar, para quando você decidir.");
  await queue.getByText("Como é calculado").click();
  // ← and → move the pick inside the choice, not the deck.
  await choice.getByRole("radio", { name: "Fatura e reembolso" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(choice.getByRole("radio", { name: "Só a fatura" })).toBeChecked();
  await expect(choice.getByRole("radio", { name: "Só a fatura" })).toBeFocused();
  await expect(queue).toContainText("5 de 6");
  await expect(queue).not.toContainText("12 nov · Entrada · Cartão Verde");
  // From a button inside the item, → pages and the focus lands on the deck's title.
  await queue.getByRole("button", { name: "Ignorar" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(queue).toContainText("6 de 6");
  await expect(queue.getByRole("heading", { name: "Para lançar" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(queue).toContainText("5 de 6");
  // A question about an account comes last, naming the account.
  await next.click();
  await expect(queue).toContainText("6 de 6");
  // At the end the arrow keeps the focus, only faded, so ← still pages from it.
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute("aria-disabled", "true");
  // The choice holds after a peek at the next item.
  await queue.getByRole("button", { name: "Anterior" }).click();
  await expect(choice.getByRole("radio", { name: "Só a fatura" })).toBeChecked();
  await expect(queue).not.toContainText("12 nov · Entrada · Cartão Verde");
  await next.click();
  await expect(queue).toContainText("6 de 6");
  await expect(queue.getByRole("listitem").last()).toContainText("Conta Banco Verde");
  await expect(queue.getByRole("button", { name: "Guarda", exact: true })).toBeVisible();
  await queue.screenshot({ path: "test-results/para-lancar.png" });
  await queue.getByRole("button", { name: "Anterior" }).click();
  // Hoje is read again after the launch, now without the launched item.
  const after = JSON.parse(projection);
  after.bank.queue = after.bank.queue.filter(
    (i: { title: string }) => i.title !== "Fatura Cartão Verde",
  );
  await page.route("**/api/projection", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(after) }),
  );
  const read = page.waitForResponse("**/api/projection");
  await queue.getByRole("button", { name: "Lançar" }).click();
  await read;
  // The toast says what Desfazer would undo.
  await expect(
    page.getByRole("status").filter({ hasText: "Lançado: Fatura Cartão Verde, R$ 2.000,00" }),
  ).toBeVisible();
  // The next one takes its place and its first answer the focus, and the count keeps its place
  // in the whole queue.
  await expect(queue.getByRole("button", { name: "Guarda", exact: true })).toBeFocused();
  await expect(queue).toContainText("6 de 6");
  // Ignorar takes an item away with Desfazer, like a launch.
  await queue.getByRole("button", { name: "Ignorar" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Ignorado: Conta Banco Verde" }),
  ).toBeVisible();
  // The bill before keeps its number: answering the ones after it never renumbers it.
  await expect(queue).toContainText("Fatura Cartão Azul");
  await expect(queue).toContainText("4 de 6");
  // Desfazer brings it back, even when the next read is the very one it was ignored on. Z presses
  // it from wherever the keyboard is, so it is never out of reach in its few seconds.
  await expect(page.getByRole("button", { name: "Desfazer" })).toHaveAttribute(
    "aria-keyshortcuts",
    "Z",
  );
  await page.keyboard.press("z");
  await expect(queue.getByRole("button", { name: "Guarda", exact: true })).toBeVisible();
  await expect(queue).toContainText("6 de 6");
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
  await expect(page.getByRole("heading", { name: "Bancos" })).toBeVisible();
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
  await queue.getByRole("button", { name: "Próximo" }).click();
  await queue.getByRole("button", { name: "Próximo" }).click();
  await expect(queue).toContainText("Fechar o dia");
  await expect(queue).toContainText("4 out · DiárioR$ 0,00Era R$ 95,00−R$ 95,00");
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
  await expect(page.getByRole("switch", { name: /Diário previsto/ })).toBeChecked();
  await page.getByRole("button", { name: "Trocar o valor" }).click();
  await expect(page.getByRole("form", { name: "Diário previsto" })).toContainText(
    "um dia seu custa R$ 100,00",
  );
  expect(errors).toEqual([]);
});

test("Parar on Mia 2 keeps a question typed during her answer, unsent", async ({ page }) => {
  const errors = await open(page, "/mia", projection, {
    ...API,
    "/api/mia": { ligada: true, usadoPct: 3, pausadaAte: null, versao: 2 },
  });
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
  await expect(page.getByText("Você parou esta resposta.")).toBeVisible();
  await expect(field).toHaveValue("E a fatura de dezembro?");
  await expect(page.getByRole("button", { name: "Enviar" })).toBeEnabled();
  expect(asked).toEqual(["Quanto ainda cabe este mês?"]);
  expect(errors).toEqual([]);
});

test("Posso comprar on Mia 2 starts the question in the field and sends nothing", async ({
  page,
}) => {
  const errors = await open(page, "/mia", projection, {
    ...API,
    "/api/mia": { ligada: true, usadoPct: 3, pausadaAte: null, versao: 2 },
  });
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
  await expect(page.getByRole("button", { name: "Enviar" })).toBeDisabled();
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
  await expect(answer.getByText("Aperta", { exact: true })).toBeVisible();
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
  await page.getByRole("link", { name: /^Cartão Azul, final 4321, .*R\$ 2\.838,07/ }).click();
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
  // Escape is the way back too.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Saem da conta em novembro" })).toBeVisible();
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
    const hidden = await page.evaluate(() => {
      const strip = document.querySelector(".top-strip");
      const el = document.activeElement;
      if (!strip?.hasAttribute("data-on") || !el || el === document.body) return null;
      // The dock, and the skip link, which stands over the strip.
      if (el.closest(".dock, .skip")) return null;
      const top = el.getBoundingClientRect().top;
      return top < strip.getBoundingClientRect().bottom ? `${el.textContent} ${top}` : null;
    });
    expect(hidden).toBeNull();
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
  const nubank = page.getByRole("link", { name: /^Nubank, final 4321/ });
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

test("the month's wins become a picture to share, with no amounts", async ({ page }) => {
  const errors = await open(page, "/mes?m=2026-09");
  // The month's recap opens over it, from the closed month's own button.
  await page.getByRole("button", { name: "Ver o resumo de setembro" }).click();
  const box = page.getByRole("dialog", { name: "Resumo de setembro" });
  const download = page.waitForEvent("download");
  await box.getByRole("button", { name: "Compartilhar" }).click();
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
  await form.getByLabel("Valor").fill("18,90");
  await form.getByRole("button", { name: "Cartão Azul" }).click();
  await form.getByRole("button", { name: "3×" }).click();
  await form.getByLabel("Nome").fill("Padaria");
  await form.screenshot({ path: "test-results/lancar-a-mao.png" });
  await form.getByRole("button", { name: "Lançar" }).click();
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
  const errors = await open(page, "/", JSON.stringify(data));
  await page.getByRole("button", { name: "Lançar à mão" }).click();
  const form = page.getByRole("form", { name: "Lançar à mão" });
  await form.getByLabel("Numa frase").fill("farmácia 120 no azul em 4x ontem");
  // Enter fills; it does not launch.
  await form.getByLabel("Numa frase").press("Enter");
  await expect(form.getByText("A Mia preencheu. Confira e lance.")).toBeVisible();
  await expect(form.getByLabel("Valor")).toHaveValue("120,00");
  await expect(form.getByRole("button", { name: "Cartão Azul" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(form.getByRole("button", { name: "4×" })).toHaveAttribute("aria-pressed", "true");
  await expect(form.getByLabel("Nome")).toHaveValue("Farmácia");
  await expect(form.getByLabel("Dia")).toHaveValue("2026-10-04");
  await expect(page.getByRole("button", { name: "Desfazer" })).toHaveCount(0);
  await form.screenshot({ path: "test-results/lancar-com-a-mia.png" });
  await form.getByRole("button", { name: "Lançar" }).click();
  await expect(page.getByRole("button", { name: "Desfazer" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("with no answer to take next, the focus waits on the deck's title", async ({ page }) => {
  const data = JSON.parse(projection);
  data.bank.queue = data.bank.queue.slice(0, 2);
  data.writing = false;
  const errors = await open(page, "/", JSON.stringify(data));
  const queue = page.getByRole("region", { name: "Para lançar" });
  const title = queue.getByRole("heading", { name: "Para lançar" });
  // Writing off: the next item's Lançar can't take the focus.
  await expect(queue.getByRole("button", { name: "Lançar" })).toBeDisabled();
  await queue.getByRole("button", { name: "Ignorar" }).click();
  await expect(queue).toContainText("2 de 2");
  await expect(title).toBeFocused();
  // The last item gone: the Saldo takes its place, the focus stays on the title.
  await queue.getByRole("button", { name: "Ignorar" }).click();
  await expect(queue).toContainText("Faltam");
  await expect(title).toBeFocused();
  expect(errors).toEqual([]);
});

test("a bank total to check never takes the focus by itself", async ({ page }) => {
  const data = JSON.parse(projection);
  // Cartão Azul adds up; Cartão Verde's purchases don't, so its total waits for a look first.
  data.bank.queue = data.bank.queue.slice(3, 5);
  const errors = await open(page, "/", JSON.stringify(data));
  const queue = page.getByRole("region", { name: "Para lançar" });
  await queue.getByRole("button", { name: "Ignorar" }).click();
  await expect(queue).toContainText("2 de 2");
  await expect(queue.getByRole("button", { name: "Lançar R$ 2.000,00" })).toBeEnabled();
  await expect(queue.getByRole("heading", { name: "Para lançar" })).toBeFocused();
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
  for (let i = 0; i < 4; i++) await queue.getByRole("button", { name: "Próximo" }).click();
  await expect(queue).toContainText("Fatura Cartão Verde");
  await queue.getByRole("button", { name: "Outro valor" }).click();
  const field = queue.getByRole("textbox", { name: "Valor da fatura no app do banco" });
  await expect(field).toBeFocused();
  await expect(queue).toContainText(
    "O banco informou R$ 2.000,00. O reembolso segue o valor que você escrever.",
  );
  // While typing, nothing else on the card argues with the value: no receipt, no Ignorar.
  await expect(queue.getByRole("button", { name: "Ignorar" })).toHaveCount(0);
  await expect(queue).not.toContainText("toque em Outro valor");
  // The deck holds still while it is open: no arrows, no count, so nothing typed is lost.
  await expect(queue.getByRole("button", { name: "Próximo" })).toHaveCount(0);
  await queue.screenshot({ path: "test-results/outro-valor.png", animations: "disabled" });
  // Cancelar gives the focus back to the button that opened it.
  await queue.getByRole("button", { name: "Cancelar" }).click();
  await expect(queue.getByRole("button", { name: "Outro valor" })).toBeFocused();
  // Esc is Cancelar too.
  await queue.getByRole("button", { name: "Outro valor" }).click();
  await expect(field).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(queue.getByRole("button", { name: "Outro valor" })).toBeFocused();
  await queue.getByRole("button", { name: "Outro valor" }).click();
  await field.fill("42.50.");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(queue).toContainText("Escreva o valor como 42,50");
  await field.fill("1.950,00");
  // The button says the figure it read, so a typo shows before it goes in.
  await queue.getByRole("button", { name: "Lançar R$ 1.950,00", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Lançado: Fatura Cartão Verde, R$ 1.950,00" }),
  ).toBeVisible();
  // The app sends the option it showed and the value typed; the Worker builds the rest.
  expect(sent).toMatchObject([
    {
      key: expect.stringMatching(/^card:cartao verde:/),
      draft: { type: "card", card: "Cartão Verde" },
      adjust: { due: "2026-11-12", amount: 195_000 },
    },
  ]);
  expect(errors).toEqual([]);
});

test("5 de 6 opens the list of items, to go straight to one", async ({ page }) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  const count = queue.getByRole("button", { name: "Escolher item, 1 de 6" });
  await count.click();
  await expect(count).toHaveAttribute("aria-expanded", "true");
  const list = queue.locator("#q-jump-list");
  await expect(list.getByRole("button")).toHaveCount(6);
  // Each row with the number "5 de 6" gives it, its name and amount.
  await expect(list).toContainText("4Fatura Cartão AzulR$ 3.259,11");
  // The item in front has the focus; ↓ walks the list, Esc closes it back on the count.
  await expect(list.getByRole("button").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(list.getByRole("button").nth(1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(list.getByRole("button").last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(list.getByRole("button").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await queue.screenshot({ path: "test-results/ir-direto.png", animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(count).toBeFocused();
  // Tab out of the list closes it too.
  await count.click();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(list).toBeHidden();
  await count.click();
  await list.getByRole("button", { name: /Fatura Cartão Verde/ }).click();
  await expect(queue).toContainText("5 de 6");
  await expect(queue.getByRole("button", { name: "Escolher item, 5 de 6" })).toBeFocused();
  await expect(queue).toContainText("Fatura Cartão Verde");
  expect(errors).toEqual([]);
});

test("Lançados hoje undoes a launch after its toast is gone", async ({ page }) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await queue.getByText("2 lançados hoje").click();
  await expect(queue).toContainText("Sorveteria · R$ 23,50");
  await expect(queue).toContainText("4 out · Diário");
  // Changed in the sheet since: undo it there, not here.
  await expect(queue).toContainText("Salário · R$ 5.000,00");
  await expect(queue).toContainText("Mudou na planilha");
  await expect(queue.getByRole("button", { name: "Desfazer Salário" })).toHaveCount(0);
  await queue.screenshot({ path: "test-results/lancados-hoje.png", animations: "disabled" });
  const undo = page.waitForRequest((r) => r.url().endsWith("/undo"));
  await queue.getByRole("button", { name: "Desfazer Sorveteria" }).click();
  expect((await undo).url()).toContain("/api/entries/11111111-2222-4333-8444-555555555555/undo");
  await expect(page.getByRole("status").filter({ hasText: "Desfeito: Sorveteria" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("with nothing left to launch, Para lançar compares the Saldo with the bank", async ({
  page,
}) => {
  const data = JSON.parse(projection);
  data.bank.queue = [];
  const errors = await open(page, "/", JSON.stringify(data));
  const queue = page.getByRole("region", { name: "Para lançar" });
  await expect(queue).toContainText("Faltam");
  await queue.getByRole("button", { name: "Lançar a diferença" }).click();
  await queue.screenshot({ path: "test-results/saldo.png" });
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

test("Atualizar blames a bank only when Neko answered and a bank did not", async ({ page }) => {
  let answer: "down" | "bank" | "offline" = "down";
  const errors = await open(page, "/");
  await page.route("**/api/banks/refresh", (route) => {
    if (answer === "offline") return route.abort("internetdisconnected");
    return answer === "down"
      ? route.fulfill({ status: 500 })
      : route.fulfill({ json: { ok: false, signIn: false } });
  });
  const queue = page.getByRole("region", { name: "Para lançar" });
  const update = queue.getByRole("button", { name: "Atualizar" });
  await update.click();
  await expect(queue.getByText(/^O Neko não conseguiu atualizar os bancos\./)).toBeVisible();
  await expect(queue.getByText(/Algum banco não respondeu/)).toHaveCount(0);
  answer = "bank";
  await update.click();
  await expect(queue.getByText(/^Algum banco não respondeu ao Meu Pluggy\./)).toBeVisible();
  // The browser logs the 500 itself.
  expect(errors.filter((e) => !e.includes("500"))).toEqual([]);
  // With no internet it says so at once, instead of waiting for the connection to come back.
  answer = "offline";
  await page.context().setOffline(true);
  await update.click();
  await expect(queue.getByText(/^O Neko não conseguiu atualizar os bancos\./)).toBeVisible();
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
  // The reading held back: the top is already there, neutral, its head saying so.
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
  await expect(top.getByText("Lendo a planilha…")).toBeVisible();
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
  const next = queue.getByRole("button", { name: "Próximo" });
  // What is open stays open.
  await queue.getByRole("button", { name: "Detalhes" }).click();
  await page.keyboard.press("v");
  await expect(queue).toContainText("Total do Diário");
  await page.keyboard.press("v");
  await next.click();
  await next.click();
  const name = await queue.locator(".q-head .name").textContent();
  const go = queue.locator("button.q-go");
  await go.focus();
  await page.keyboard.press("v");
  await expect(queue.locator(".q-head .name")).toHaveText(name ?? "");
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
  await queue.getByRole("button", { name: "Lançar" }).click();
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
  await answer(422, JSON.stringify({ error: "sheet-structure", message }));
  await page.keyboard.press("r");
  const failed = page.getByRole("alert").filter({ hasText: "A planilha mudou de formato" });
  await expect(failed).toContainText(message);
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
  await queue.getByRole("button", { name: "Ignorar" }).click();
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

test("hiding the values covers the amount in an open form too, until the owner goes into it", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await queue.getByRole("button", { name: "Ajustar" }).click();
  const value = queue.getByLabel("Valor");
  await expect(value).toBeFocused();
  await expect(value).toHaveValue("42,50");
  await page.locator(".state-top").getByRole("button", { name: "Esconder valores" }).click();
  // The form stays, with what was typed under the dots.
  await expect(value).toHaveValue("••••");
  await expect(queue).not.toContainText("42,50");
  await value.click();
  await expect(value).toHaveValue("42,50");
  await value.fill("43,10");
  await queue.getByLabel("Nome").click();
  await expect(value).toHaveValue("••••");
  await page.locator(".state-top").getByRole("button", { name: "Mostrar valores" }).click();
  await expect(value).toHaveValue("43,10");
  expect(errors).toEqual([]);
});

test("an answer undone before its item is off the deck leaves the item there, ready", async ({
  page,
}) => {
  const errors = await open(page, "/");
  const queue = page.getByRole("region", { name: "Para lançar" });
  await expect(queue).toContainText("Feira do Bairro");
  // Desfazer pressed as soon as it shows, while the item still slides away.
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
  await expect(queue.locator(".q-item")).not.toHaveClass(/leaving/);
  await expect(queue.getByRole("button", { name: "Lançar" })).toBeEnabled();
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
    const errors = await open(page, "/mia", projection, {
      ...API,
      "/api/mia": { ligada: true, usadoPct: 3, pausadaAte: null, versao: 2 },
    });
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
    const title = await page.getByRole("heading", { name: /Pergunte/ }).boundingBox();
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
  const usage = page.getByRole("region", { name: "Uso do Neko" });
  await usage.getByText("Aberto em 12 dos últimos 30 dias").click();
  await expect(usage).toContainText("OndeNo app Android10 dias");
  await expect(usage).toContainText("TelasHoje31 vezes");
  await expect(usage).toContainText("BotõesSimularNunca");
  await expect(usage).toContainText(
    "Notificações tocadasContas e teto3 vezesLançar o dia8 vezesAvisosNunca",
  );
  await expect(usage).toContainText("Nenhum valor da planilha");
  expect(errors).toEqual([]);
});
