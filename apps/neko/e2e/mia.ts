import type { Page } from "@playwright/test";
import type {
  Mia2Conversas,
  Mia2Lembrancas,
  Mia2Line,
  Mia2Rotina,
  Mia2Turno,
} from "../src/shared/types.ts";
import { API } from "./fixtures.ts";

// Mia with her agent on, as the smoke and visual tests see her: invented data only (AGENTS.md).

const CARD = { conferido: true, tela: "faturas" } as const;
const OK = { conferido: true } as const;
const SESSION = "sesn_teste";

export const MIA_ON = {
  ligada: true,
  usadoPct: 3,
  pausadaAte: null,
  versao: 2,
  sobre: true,
  memoria: true,
  voz: true,
};

export const TALKS: Mia2Conversas = {
  conversas: [
    {
      id: "sesn_cadeira",
      titulo: "Posso comprar uma cadeira de R$ 600 em 3x?",
      linha: "Hum, aperta. Este mês ainda dá: cabem R$ 1.700,00 com a compra.",
      em: "2026-10-05T11:20:00.000Z",
      tipo: null,
      tom: null,
    },
    {
      id: "sesn_semana",
      titulo: "Resumo da semana",
      linha: "Semana fechada: R$ 812,40 em cartões e Pix.",
      em: "2026-10-04T21:00:00.000Z",
      tipo: "semana",
      tom: null,
    },
    {
      id: "sesn_setembro",
      titulo: "Fechamento de setembro",
      linha: "Setembro fechou com R$ 212,40 de sobra.",
      em: "2026-09-26T12:00:00.000Z",
      tipo: "mes",
      tom: null,
    },
    {
      id: "sesn_saldo",
      titulo: "Por que o saldo caiu?",
      linha: "Caiu R$ 1.900,00 no dia 10: o aluguel e a fatura no mesmo dia.",
      em: "2026-09-20T12:00:00.000Z",
      tipo: null,
      tom: null,
    },
  ],
  antigas: 0,
};

export const MEMORIES: Mia2Lembrancas = {
  ligada: true,
  lembrancas: [
    {
      id: "m1",
      texto: "O Cartão Verde é da Bia. Ela devolve a parte dela no começo do mês.",
      em: "2026-10-02T12:00:00.000Z",
    },
    {
      id: "m2",
      texto: "Você quer chegar a 6 meses de reserva até dezembro de 2027.",
      em: "2026-09-14T12:00:00.000Z",
    },
    {
      id: "m3",
      texto: "Prefere respostas curtas, sem gráfico quando não pedir.",
      em: "2026-08-12T12:00:00.000Z",
    },
  ],
};

const READ: Mia2Line = {
  t: "leu",
  fontes: [
    {
      nome: "Faturas",
      detalhe: "Cartão Azul e Cartão Verde",
      de: "planilha",
      lida: "2026-10-05T09:00:00.000Z",
    },
    { nome: "Parcelas", detalhe: "Geladeira", de: "planilha", lida: "2026-10-05T09:00:00.000Z" },
    { nome: "Bancos", detalhe: "Banco Azul", de: "bancos", lida: "2026-10-05T09:00:00.000Z" },
  ],
};

/** Her answers, by the kind of thing they show. */
export const ANSWERS = {
  aperta: [
    { t: "sessao", id: SESSION },
    {
      t: "veredito",
      id: "v1",
      veredito: "aperta",
      valor: 600,
      parcelas: 3,
      meio: "cartao",
      cartao: "Cartão Azul",
      dura: null,
    },
    {
      t: "mensagem",
      id: "m1",
      texto:
        "Hum, aperta. Este mês ainda dá: cabem **R$ 1.700,00** com a compra. O aperto é em dezembro: as faturas com a parcela passam **R$ 304,32** do teto.",
      valores: { "R$ 1.700,00": OK, "R$ 304,32": OK },
    },
    {
      t: "numeros",
      id: "n1",
      numeros: [
        { rotulo: "Faturas de dezembro", valor: 2804.32, nota: "com a parcela", tela: "faturas" },
        { rotulo: "Parcela", valor: 200, nota: "3x, a última em jan" },
      ],
    },
    { t: "fim", turno: 1, segundos: 11 },
  ],
  grafico: [
    { t: "sessao", id: SESSION },
    {
      t: "mensagem",
      id: "m1",
      texto:
        "Em setembro saíram **R$ 4.180,40**, R$ 580,40 acima do teto de R$ 3.600. Quem puxou foram as faturas: **R$ 3.020,15**.",
      valores: { "R$ 4.180,40": OK, "R$ 580,40": OK, "R$ 3.600": OK, "R$ 3.020,15": CARD },
    },
    {
      t: "grafico",
      id: "g1",
      grafico: {
        titulo: "Saídas por mês",
        nota: "Out até o dia 5",
        tipo: "barras",
        rotulos: ["mai", "jun", "jul", "ago", "set", "out"],
        series: [{ nome: "Saídas", valores: [3920, 4260, 3780, 4390, 4180.4, 1240] }],
        destaque: "set",
        limite: { nome: "Teto", valor: 3600 },
      },
    },
    { t: "fim", turno: 1, segundos: 10 },
  ],
  leu: [
    { t: "sessao", id: SESSION },
    {
      t: "mensagem",
      id: "m1",
      texto:
        "**R$ 2.717,17** até agora, somando os dois cartões. O Cartão Azul tem **R$ 2.604,32**, com a parcela da geladeira; o Cartão Verde, R$ 112,85.",
      valores: { "R$ 2.717,17": CARD, "R$ 2.604,32": CARD, "R$ 112,85": CARD },
    },
    READ,
    { t: "fim", turno: 1, segundos: 12 },
  ],
  // Money that is not the sheet's, and points, which are not money (specs/011 and 012).
  vales: [
    { t: "sessao", id: SESSION },
    {
      t: "mensagem",
      id: "m1",
      texto:
        "No Refeição tem **R$ 312,40**, e no Alimentação, **R$ 508,15**. Na Livelo são **48.250 pontos**, e 3.100 pontos vencem em abril.",
      valores: {
        "R$ 312,40": CARD,
        "R$ 508,15": CARD,
        "48.250 pontos": CARD,
        "3.100 pontos": CARD,
      },
    },
    {
      t: "leu",
      fontes: [
        { nome: "Alelo", detalhe: "Vales lidos em 5 out, às 08:20" },
        { nome: "Pontos Livelo", detalhe: "Lidos em 4 out, às 19:05" },
      ],
    },
    { t: "fim", turno: 1, segundos: 9 },
  ],
  escolha: [
    { t: "sessao", id: SESSION },
    { t: "mensagem", id: "m1", texto: "Pra ver se cabe, me diz:", valores: {} },
    { t: "escolha", id: "c1", cartao: "Cartão Azul" },
    { t: "fim", turno: 1 },
  ],
  lancar: [
    { t: "sessao", id: SESSION },
    {
      t: "mensagem",
      id: "m1",
      texto: "Ainda não foi pra planilha. Confere antes de lançar:",
      valores: {},
    },
    {
      t: "lancamento",
      id: "l1",
      // The item of Para lançar in queue-states.json.
      chave: "mia:11111111-2222-4333-8444-777777777777",
      nome: "Padaria",
      valor: 18,
    },
    {
      t: "anotei",
      id: "a1",
      texto: "A padaria é sempre no Pix.",
      caminho: "/padaria.md",
    },
    { t: "fim", turno: 1 },
  ],
  pensando: [
    { t: "sessao", id: SESSION },
    { t: "status", texto: "Lendo a planilha…", passo: "Planilha" },
    { t: "status", texto: "Lendo as parcelas…", passo: "Parcelas" },
    { t: "status", texto: "Lendo as faturas…", passo: "Faturas" },
  ],
  falhou: [
    { t: "sessao", id: SESSION },
    { t: "erro", motivo: "falha" },
  ],
} satisfies Record<string, readonly Mia2Line[]>;

export const ROUTINE: Mia2Rotina = {
  id: "mes:2026-09",
  tipo: "mes",
  titulo: "Fechamento de setembro",
  dia: "2026-10-01",
  sessao: "sesn_setembro",
  tom: "neg",
  partes: [
    {
      t: "mensagem",
      id: "m1",
      texto:
        "Setembro fechou **R$ 1.180,40** no vermelho. Foram R$ 640,15 para a Economia, 9% das entradas.",
      valores: { "R$ 1.180,40": OK, "R$ 640,15": { ...OK, tela: "mes", mes: "2026-09" } },
    },
    {
      t: "numeros",
      id: "n1",
      numeros: [
        { rotulo: "Guardado", valor: 640.15, nota: "9% das entradas" },
        { rotulo: "Diário médio", valor: 92.3, nota: "por dia" },
      ],
    },
  ],
  segundos: 9,
};

const TURNS: readonly Mia2Turno[] = [
  {
    n: 1,
    pergunta: "Posso comprar uma cadeira de R$ 600 em 3x?",
    foto: false,
    partes: ANSWERS.aperta.flatMap((l) =>
      l.t === "veredito" || l.t === "mensagem" || l.t === "numeros" ? [l] : [],
    ),
    fontes: READ.t === "leu" ? READ.fontes : [],
    fim: null,
    nota: null,
    segundos: 11,
  },
];

export const MIA_API: Record<string, unknown> = {
  ...API,
  "/api/mia": MIA_ON,
  "/api/mia2/rotina": { rotina: null },
  "/api/mia2/conversas": TALKS,
  "/api/mia2/conversas/sesn_cadeira": { conversa: TALKS.conversas[0], turnos: TURNS },
  "/api/mia2/lembrancas": MEMORIES,
};

export const ndjson = (lines: readonly Mia2Line[]) =>
  lines.map((l) => `${JSON.stringify(l)}\n`).join("");

/** Her next answers; what was asked comes back, in order. */
export const answerWith = async (page: Page, lines: readonly Mia2Line[]) => {
  const asked: { pergunta: string; sessao?: string; foto?: unknown }[] = [];
  await page.route("**/api/mia2", (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({
      status: 200,
      headers: { "content-type": "application/x-ndjson" },
      body: ndjson(lines),
    });
  });
  return asked;
};

/** Her answer starts and stays open until it is stopped, with these lines so far. */
export const neverEnds = (page: Page, lines: readonly Mia2Line[]) =>
  page.evaluate((body) => {
    const real = window.fetch;
    window.fetch = (to, init) =>
      to === "/api/mia2"
        ? Promise.resolve(
            new Response(
              new ReadableStream({
                start: (c) => {
                  c.enqueue(new TextEncoder().encode(body));
                  // Parar ends it as the browser does.
                  init?.signal?.addEventListener("abort", () =>
                    c.error(new DOMException("Aborted", "AbortError")),
                  );
                },
              }),
              { headers: { "content-type": "application/x-ndjson" } },
            ),
          )
        : real(to, init);
  }, ndjson(lines));

/** Asks in her field and waits for the answer to be whole. */
export const askMia = async (page: Page, pergunta: string) => {
  await page.getByRole("textbox", { name: "Pergunta para a Mia" }).fill(pergunta);
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await page.getByRole("button", { name: "Enviar", exact: true }).waitFor();
};
