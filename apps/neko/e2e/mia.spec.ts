import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { changed, open, projection } from "./fixtures.ts";
import {
  ANSWERS,
  answerWith,
  askMia,
  MEMORIES,
  MIA_API,
  MIA_ON,
  neverEnds,
  ROUTINE,
  TALKS,
} from "./mia.ts";

// Mia's screens (specs/004-mia): what she keeps, what she asks and what only a tap does.

const states = JSON.parse(readFileSync(join(import.meta.dirname, "queue-states.json"), "utf8"));
const waiting = changed((d) => d.bank.queue.unshift(states.mia));

/** Every request of this kind, with its body. */
const sent = (page: Page, method: string, path: RegExp) => {
  const all: { path: string; body: unknown }[] = [];
  page.on("request", (r) => {
    const { pathname } = new URL(r.url());
    if (r.method() === method && path.test(pathname))
      all.push({ path: pathname, body: r.postData() ? r.postDataJSON() : null });
  });
  return all;
};

test("before the first conversation Mia says what she reads, and Começar opens her", async ({
  page,
}) => {
  const prefs = sent(page, "PUT", /mia2\/preferencias/);
  const errors = await open(page, "/mia", projection, {
    ...MIA_API,
    "/api/mia": { ...MIA_ON, sobre: false },
    "/api/mia2/preferencias": { sobre: true, memoria: true },
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Antes de conversar com a Mia");
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ler a política de privacidade" })).toHaveAttribute(
    "href",
    "/privacidade",
  );
  await page.getByRole("button", { name: "Começar" }).click();
  await expect(page.getByRole("heading", { name: "Oi, eu sou a Mia." })).toBeVisible();
  expect(prefs.map((p) => p.body)).toEqual([{ sobre: true }]);
  expect(errors).toEqual([]);
});

test("how to pay is picked on her card and goes as the next question", async ({ page }) => {
  const errors = await open(page, "/mia", projection, MIA_API);
  const asked = await answerWith(page, ANSWERS.escolha);
  await askMia(page, "Posso comprar um celular de R$ 1.800?");
  const go = page.getByRole("button", { name: "Ver se cabe" });
  // The card is picked, the number of parcels is not: nothing to send yet.
  await expect(go).toBeDisabled();
  await page.getByText("Outro", { exact: true }).click();
  await page.getByRole("textbox", { name: "Quantas vezes" }).fill("8");
  await go.click();
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1]).toMatchObject({
    pergunta: "No crédito Cartão Azul, em 8x",
    sessao: "sesn_teste",
  });
  // The first card asks no more: only the newest answer's does.
  await expect(go).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("a launch in the conversation is the owner's tap, said there and undone there", async ({
  page,
}) => {
  const writes = sent(page, "POST", /^\/api\/entries/);
  const errors = await open(page, "/mia", waiting, MIA_API);
  await answerWith(page, ANSWERS.lancar);
  await askMia(page, "Paguei R$ 18 na padaria no Pix, lança aí");
  const talk = page.getByRole("list", { name: "Conversa com a Mia" });
  await expect(talk.getByText("Se não lançar agora, ele fica em Para lançar.")).toBeVisible();
  // Her answer alone writes nothing.
  expect(writes.filter((w) => w.path === "/api/entries")).toEqual([]);
  await talk.getByRole("button", { name: /^Lançar/ }).click();
  await expect(talk.getByText("Lançado no Diário de 3 out")).toBeVisible();
  expect(writes.filter((w) => w.path === "/api/entries")).toHaveLength(1);
  await talk.locator(".mia-done").getByRole("button", { name: "Desfazer" }).click();
  await expect(talk.getByRole("button", { name: /^Lançar/ })).toBeVisible();
  expect(writes.filter((w) => w.path.endsWith("/undo"))).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("stopped after she left an item in Para lançar, its card still comes", async ({ page }) => {
  let left = false;
  const errors = await open(page, "/mia", projection, MIA_API);
  // The item is in the queue only once she left it there.
  await page.route("**/api/projection*", (route) =>
    route.fulfill({ contentType: "application/json", body: left ? waiting : projection }),
  );
  await neverEnds(page, ANSWERS.lancar.slice(0, 3));
  await page.getByRole("textbox", { name: "Pergunta para a Mia" }).fill("Paguei R$ 18 na padaria");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByText("Ainda não foi pra planilha.")).toBeVisible();
  left = true;
  // A tap this close to Enviar would be its second one, so it does not stop her.
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByRole("button", { name: /^Lançar R/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("spoken words go after what was already typed, and wait to be sent", async ({ page }) => {
  await page.addInitScript(() => {
    class Fake {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => {
          this.onresult?.({ results: [[{ transcript: "uma cadeira de 600 reais" }]] });
          this.onend?.();
        });
      }
      stop() {}
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Fake, webkitSpeechRecognition: Fake });
  });
  const asked = sent(page, "POST", /^\/api\/mia2$/);
  const errors = await open(page, "/mia", projection, MIA_API);
  const field = page.getByRole("textbox", { name: "Pergunta para a Mia" });
  await field.fill("Posso comprar ");
  await page.getByRole("button", { name: "Falar" }).click();
  await expect(field).toHaveValue("Posso comprar uma cadeira de 600 reais");
  expect(asked).toEqual([]);
  expect(errors).toEqual([]);
});

test("a microphone that is not allowed says so, and the field is still there", async ({ page }) => {
  await page.addInitScript(() => {
    class Fake {
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => {
          this.onerror?.({ error: "not-allowed" });
          this.onend?.();
        });
      }
      stop() {}
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Fake, webkitSpeechRecognition: Fake });
  });
  const errors = await open(page, "/mia", projection, MIA_API);
  await page.getByRole("button", { name: "Falar" }).click();
  await expect(page.getByRole("alert")).toContainText("O microfone está bloqueado");
  await expect(page.getByRole("button", { name: "Falar" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(errors).toEqual([]);
});

test("a long question is read whole before it goes, and Enter sends it", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const asked = sent(page, "POST", /^\/api\/mia2$/);
  const errors = await open(page, "/mia", projection, MIA_API);
  await answerWith(page, ANSWERS.aperta);
  const field = page.getByRole("textbox", { name: "Pergunta para a Mia" });
  const long = "Posso comprar uma geladeira de R$ 3.000 no Pix ou em 5x no cartão?";
  await field.fill(long);
  const fits = await field.evaluate((f) => f.scrollHeight <= f.clientHeight && f.clientHeight > 60);
  expect(fits).toBe(true);
  await field.press("Shift+Enter");
  expect(asked).toEqual([]);
  await field.fill(long);
  await field.press("Enter");
  await expect(field).toHaveValue("");
  await expect.poll(() => field.evaluate((f) => f.clientHeight)).toBe(52);
  expect(asked.map((a) => (a.body as { pergunta: string }).pergunta)).toEqual([long]);
  expect(errors).toEqual([]);
});

test("stopped after her chart came, its numbers still open in a table", async ({ page }) => {
  const errors = await open(page, "/mia", projection, MIA_API);
  const upTo = ANSWERS.grafico.findIndex((l) => l.t === "grafico") + 1;
  await neverEnds(page, ANSWERS.grafico.slice(0, upTo));
  await page.getByRole("textbox", { name: "Pergunta para a Mia" }).fill("Como foram os meses?");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByText("Saídas por mês").first()).toBeVisible();
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Parar" }).click();
  await page.getByRole("button", { name: "Ver em tabela" }).click();
  await expect(page.getByRole("table")).toBeVisible();
  expect(errors).toEqual([]);
});

test("what she noted is undone in a tap", async ({ page }) => {
  const undone = sent(page, "POST", /lembrancas\/desfazer/);
  const errors = await open(page, "/mia", waiting, MIA_API);
  await answerWith(page, ANSWERS.lancar);
  await askMia(page, "A padaria é sempre no Pix");
  await page.locator(".mia-noted").getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("Desfeito. Não vou usar isso.")).toBeVisible();
  expect(undone.map((u) => u.body)).toEqual([
    { texto: "A padaria é sempre no Pix.", caminho: "/padaria.md" },
  ]);
  expect(errors).toEqual([]);
});

test("under an answer: what she read, the table, and what was not good", async ({ page }) => {
  const rated = sent(page, "POST", /mia2\/avaliar/);
  const errors = await open(page, "/mia", projection, MIA_API);
  await answerWith(page, ANSWERS.leu);
  await askMia(page, "Quanto vem nas faturas de dezembro?");
  const read = page.getByRole("button", { name: "Leu Faturas, Parcelas e Bancos" });
  await expect(read).toHaveAttribute("aria-expanded", "false");
  await read.click();
  await expect(page.getByText(/^Cartão Azul e Cartão Verde, planilha lida/)).toBeVisible();
  await page.getByRole("button", { name: "Não gostei" }).click();
  await page.getByRole("button", { name: "Número errado" }).click();
  await expect(page.getByText("Guardado para revisar depois.")).toBeVisible();
  // Which answer and why, never its words or values.
  expect(rated.map((r) => r.body)).toEqual([
    { sessao: "sesn_teste", n: 1, boa: false },
    { sessao: "sesn_teste", n: 1, boa: false, motivo: "numero" },
  ]);
  await answerWith(page, ANSWERS.grafico);
  await askMia(page, "Como foram meus últimos 6 meses?");
  await page.getByRole("button", { name: "Ver em tabela" }).click();
  await expect(page.getByRole("table").getByRole("row", { name: "Set R$ 4.180,40" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a photo goes small, in JPEG, with the question, and never by itself", async ({ page }) => {
  const errors = await open(page, "/mia", projection, MIA_API);
  const asked = await answerWith(page, ANSWERS.leu);
  await page.getByRole("button", { name: "Enviar foto ou fatura" }).click();
  const picking = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Foto ou print" }).click();
  await (await picking).setFiles(join(import.meta.dirname, "../public/screenshots/wide-hoje.png"));
  await expect(page.getByAltText("Foto para enviar")).toBeVisible();
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect.poll(() => asked.length).toBe(1);
  const foto = asked[0]?.foto as { tipo: string; dados: string };
  expect(foto.tipo).toBe("image/jpeg");
  expect(foto.dados.startsWith("/9j/")).toBe(true);
  const [w, h] = await page.getByAltText("Foto enviada").evaluate((e) => {
    const i = e as HTMLImageElement;
    return [i.naturalWidth, i.naturalHeight];
  });
  expect(Math.max(w ?? 0, h ?? 0)).toBeLessThanOrEqual(1568);
  expect(errors).toEqual([]);
});

test("Conversas opens one where it stopped, and deletes only after asking", async ({ page }) => {
  const deleted = sent(page, "DELETE", /mia2\/conversas/);
  const errors = await open(page, "/mia", projection, MIA_API);
  await page.getByRole("link", { name: "Conversas" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Conversas" })).toBeFocused();
  await page.getByRole("button", { name: /^Posso comprar uma cadeira/ }).click();
  await expect(page).toHaveURL(/\/mia$/);
  await expect(page.getByText(/^Hum, aperta/)).toBeVisible();
  // The next question goes on in the same conversation.
  const asked = await answerWith(page, ANSWERS.leu);
  await askMia(page, "E no Pix?");
  expect(asked[0]).toMatchObject({ pergunta: "E no Pix?", sessao: "sesn_cadeira" });
  await page.getByRole("link", { name: "Conversas" }).click();
  await page.getByRole("button", { name: "Apagar Resumo da semana" }).click();
  await expect(page.getByText("Apagar esta conversa?")).toBeVisible();
  // Which one: the row that said it gave its place to the question.
  await expect(page.locator(".mia-ask")).toContainText("Resumo da semana");
  await expect(page.getByRole("button", { name: "Cancelar" })).toBeFocused();
  expect(deleted).toEqual([]);
  await page.getByRole("button", { name: "Apagar", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Resumo da semana/ })).toHaveCount(0);
  expect(deleted.map((d) => d.path)).toEqual(["/api/mia2/conversas/sesn_semana"]);
  expect(errors).toEqual([]);
});

test("her routine deleted before it was shown does not come back", async ({ page }) => {
  const errors = await open(page, "/mia", projection, MIA_API);
  // The routine arrives while she answers, so the screen does not open it yet.
  let kept = true;
  let arrive = () => {};
  const asked = new Promise<void>((done) => {
    arrive = done;
  });
  await page.route("**/api/mia2/rotina", async (r) => {
    await asked;
    await r.fulfill({ json: { rotina: kept ? ROUTINE : null } });
  });
  await page.reload();
  await neverEnds(page, ANSWERS.leu.slice(0, 2));
  await page.getByRole("textbox", { name: "Pergunta para a Mia" }).fill("Quanto cabe?");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Parar" })).toBeVisible();
  const came = page.waitForResponse("**/api/mia2/rotina");
  arrive();
  await came;
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Parar" }).click();
  await page.getByRole("link", { name: "Conversas" }).click();
  await page.getByRole("button", { name: "Apagar Resumo da semana" }).click();
  kept = false;
  await page.getByRole("button", { name: "Apagar", exact: true }).click();
  // Deleted, not only asked: the question left with its row.
  await expect(page.getByText("Apagar esta conversa?")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Resumo da semana/ })).toHaveCount(0);
  await page.goBack();
  await expect(page.getByText("Quanto cabe?")).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByText(ROUTINE.titulo)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("deleting every conversation takes the open one too, and says what else goes", async ({
  page,
}) => {
  const errors = await open(page, "/mia", projection, {
    ...MIA_API,
    "/api/mia2/conversas": { ...TALKS, antigas: 3 },
  });
  await answerWith(page, ANSWERS.leu);
  await askMia(page, "Quanto vem nas faturas de dezembro?");
  await page.route("**/api/mia2/conversas", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({ json: { restam: 0 } })
      : route.fallback(),
  );
  await page.getByRole("link", { name: "Conversas" }).click();
  await page.getByRole("button", { name: "Apagar todas as conversas" }).click();
  await expect(page.getByText(/Mais 3 conversas anteriores/)).toBeVisible();
  await page.getByRole("button", { name: "Apagar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Apagar", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByRole("heading", { name: "Oi, eu sou a Mia." })).toBeVisible();
  expect(errors).toEqual([]);
});

test("O que a Mia lembra: one goes after asking, and the switch turns it all off", async ({
  page,
}) => {
  const deleted = sent(page, "DELETE", /mia2\/lembrancas/);
  const prefs = sent(page, "PUT", /mia2\/preferencias/);
  const errors = await open(page, "/ajustes", projection, {
    ...MIA_API,
    "/api/mia2/preferencias": { sobre: true, memoria: false },
  });
  await page.getByRole("link", { name: /^Mia/ }).click();
  await page.getByRole("link", { name: "O que a Mia lembra" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("O que a Mia lembra");
  // Read once with the note there; from here on the list comes without it.
  const forget = page.getByRole("button", { name: /^Apagar: O Cartão Verde/ });
  await expect(forget).toBeVisible();
  await page.route("**/api/mia2/lembrancas", (route) =>
    route.fulfill({ json: { ...MEMORIES, lembrancas: MEMORIES.lembrancas.slice(1) } }),
  );
  await forget.click();
  await page.getByRole("button", { name: "Apagar", exact: true }).click();
  await expect(page.getByText(/^O Cartão Verde/)).toHaveCount(0);
  expect(deleted.map((d) => d.path)).toEqual(["/api/mia2/lembrancas/m1"]);
  await page.getByRole("switch", { name: /Lembrar entre conversas/ }).click();
  await expect(page.getByRole("switch", { name: /Lembrar entre conversas/ })).not.toBeChecked();
  expect(prefs.map((p) => p.body)).toEqual([{ memoria: false }]);
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page).toHaveURL(/\/ajustes\?p=mia$/);
  expect(errors).toEqual([]);
});

test("hidden values stay hidden on every page of hers", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("neko.hideValues", "1"));
  const errors = await open(page, "/mia", waiting, MIA_API);
  const amount = /\d+,\d{2}|R\$\s?\d|\d\.\d{3}|\d\s+pontos?/;
  const words = () =>
    page.locator("main").evaluate((e) => e.outerHTML.replace(/<svg.*?<\/svg>/gs, ""));
  for (const lines of [
    ANSWERS.aperta,
    ANSWERS.grafico,
    ANSWERS.leu,
    ANSWERS.vales,
    ANSWERS.lancar,
  ]) {
    await answerWith(page, lines);
    await askMia(page, "Quanto foi?");
    // Her voice would say them aloud.
    await expect(page.getByRole("button", { name: /^Ouvir/ })).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Ver em tabela" }).click();
  expect(await words()).not.toMatch(amount);
  // The names in a chart are her own words, and may carry an amount.
  const named = { valores: [3200, 3900] };
  await answerWith(page, [
    { t: "sessao", id: "sesn_nomes" },
    {
      t: "grafico",
      id: "g2",
      grafico: {
        titulo: "Contra R$ 3.500,00",
        tipo: "linha",
        rotulos: ["até R$ 10,00", "acima de R$ 10,00"],
        series: [
          { ...named, nome: "Com R$ 100,00" },
          { ...named, nome: "Com R$ 200,00" },
        ],
        limite: { nome: "Meta de R$ 3.500,00", valor: 3500 },
      },
    },
    { t: "mensagem", id: "m9", texto: "Aí está.", valores: {} },
    { t: "fim", turno: 1 },
  ]);
  await askMia(page, "E contra a meta?");
  await page.getByRole("button", { name: "Ver em tabela" }).last().click();
  await expect(page.getByText(/^Meta de/)).toBeVisible();
  expect(await words()).not.toMatch(amount);
  await page.getByRole("link", { name: "Conversas" }).click();
  await expect(page.getByRole("button", { name: /^Resumo da semana/ })).toBeVisible();
  expect(await words()).not.toMatch(amount);
  expect(errors).toEqual([]);
});
