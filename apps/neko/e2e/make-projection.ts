/**
 * Writes e2e/projection.json from an invented ledger, so the smoke test runs on realistic shapes
 * without anyone's real finances, and e2e/queue-states.json with the items of Para lançar that the
 * first one leaves out. Run: node --experimental-strip-types e2e/make-projection.ts
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  addDays,
  billChecks,
  buildQueue,
  type CellValue,
  cents,
  type DayRow,
  habit,
  inferCards,
  type LocalDate,
  launchingMoves,
  localDate,
  type MiaProposal,
  mergeCards,
  type NoteItem,
  ownerKey,
  type PointsEvent,
  parts,
  pointsLedger,
  project,
  saldoCheck,
  subscriptionList,
  unmatchedMovements,
  type VoucherCard,
  variableSpend,
  type WatchNews,
} from "../../../packages/engine/src/index.ts";
import { miaNote } from "../src/shared/note.ts";
import { pointsView } from "../src/shared/points.ts";
import { ignoredView, queueView } from "../src/shared/queue.ts";
import type { ProjectionResponse } from "../src/shared/types.ts";
import { vouchersView } from "../src/shared/vouchers.ts";

/** Seeded, so the fixture only changes when this file does. */
const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rand = mulberry32(2026);
const between = (lo: number, hi: number) => Math.round(lo + rand() * (hi - lo));

const TODAY = localDate("2026-10-05");
const YESTERDAY = addDays(TODAY, -1);
const START = localDate("2025-01-01");
const DAYS = 730;
const TAB = (d: LocalDate) => String(parts(d).year);

const item = (amount: number, description: string, section: string | null): NoteItem => ({
  amount: cents(amount),
  description,
  section,
});
const cellOf = (items: NoteItem[], ref: string, d: LocalDate): CellValue => ({
  amount: cents(items.reduce((s, i) => s + i.amount, 0)),
  items,
  unparsed: [],
  ref: { tab: TAB(d), a1: ref },
});

/** Monthly card bills, in cents: the usual card grows a little toward the end of the year. */
const azul = (month: number) => between(2_400_00, 3_600_00) + month * 20_00;

const rows: DayRow[] = [];
let saldo = 8_500_00;
for (let i = 0, d = START; i < DAYS; i++, d = addDays(d, 1)) {
  const { day, month } = parts(d);
  const entrada: NoteItem[] = [];
  const saida: NoteItem[] = [];
  if (day === 5) entrada.push(item(5_600_00, "Salário", null));
  if (day === 20) entrada.push(item(1_900_00, "Adiantamento", null));
  if (day === 10) {
    saida.push(item(1_900_00, "Aluguel", "contas"));
    saida.push(item(between(180_00, 260_00), "Luz", "contas"));
    saida.push(item(120_00, "Internet", "contas"));
  }
  if (day === 15) saida.push(item(320_00, "Academia e curso", "contas"));
  if (day === 12) {
    saida.push(item(azul(month), "Cartão Azul", "cartoes"));
    saida.push(item(between(300_00, 700_00), "Cartão Verde", "cartoes"));
  }
  if (day === 20) saida.push(item(800_00, "Poupança", "reserva"));
  // Her payback, named after her card as the sheet does.
  if (day === 12) entrada.push(item(between(300_00, 700_00), "Cartão Verde", null));
  // Months after today hold what is already known, bills and fixed costs, and the Diário
  // previsto from yesterday on: yesterday's is still there to close.
  const past = d <= TODAY;
  const diario: NoteItem[] =
    d >= YESTERDAY
      ? [item(95_00, "Previsto", null)]
      : past && day % 3 === 0
        ? [item(between(15_00, 90_00), "Padaria e mercado", null)]
        : [];
  const col = (n: number) => `${String.fromCharCode(65 + (month - 1) * 4 + n)}${day + 4}`;
  const e = cellOf(entrada, col(0), d);
  const s = cellOf(saida, col(1), d);
  const di = cellOf(diario, col(2), d);
  saldo += e.amount - s.amount - di.amount;
  rows.push({
    date: d,
    entrada: e,
    saida: s,
    diario: di,
    saldo: cents(saldo),
    saldoRef: { tab: TAB(d), a1: col(3) },
    dateCellOk: true,
    dateRef: { tab: TAB(d), a1: `A${day + 4}` },
  });
}

const cards = mergeCards(inferCards(rows), []);
const dailyForecast = cents(95_00);

/** An invented bank: the usual card's next bills and a few account movements, two of them new. */
const bankLine = (
  amount: number,
  billMonth: string,
  description: string,
  n?: number,
  of?: number,
) => ({
  card: "Cartão Azul",
  amount: cents(amount),
  billMonth,
  description,
  installment: n ?? null,
  installments: of ?? null,
  date: localDate("2026-10-02"),
});
const movements = [
  {
    id: "m1",
    date: localDate("2026-10-05"),
    amount: cents(5_600_00),
    description: "SALARIO",
    account: "conta",
  },
  {
    id: "m2",
    date: localDate("2026-10-03"),
    amount: cents(-42_50),
    description: "PIX FEIRA DO BAIRRO",
    account: "conta",
  },
  {
    id: "m3",
    date: localDate("2026-10-04"),
    amount: cents(150_00),
    description: "PIX RECEBIDO ANA",
    account: "conta",
  },
  // Money to a second account of the owner's, which Neko asks about once.
  {
    id: "m4",
    date: localDate("2026-10-02"),
    amount: cents(-500_00),
    description: "PIX ENVIADO MESMA TITULARIDADE",
    account: "conta",
  },
  {
    id: "m5",
    date: localDate("2026-10-02"),
    amount: cents(500_00),
    description: "PIX RECEBIDO MESMA TITULARIDADE",
    account: "outra",
  },
];
const lines = [
  bankLine(300_00, "2026-11", "Compras do ciclo"),
  bankLine(450_00, "2026-11", "LOJA DE MÓVEIS PARC 03/06", 3, 6),
  bankLine(129_90, "2026-11", "FONE PARC 01/03", 1, 3),
];
// The Diário previsto is on since July: its value against the month, and the review is due.
const spendInput = {
  ledger: rows,
  today: TODAY,
  movements,
  lines,
  othersCards: ["Cartão Verde"],
  savingsAccounts: new Set<string>(),
  savedOrigins: new Set<string>(),
};
const projection = project(rows, TODAY, {
  dailyForecast,
  usualCard: null,
  cycleBudget: null,
  cards,
  othersCards: ["Cartão Verde"],
  previsto: {
    value: dailyForecast,
    spent: variableSpend(spendInput, localDate("2026-10-01"), TODAY).total,
  },
});
/** Set aside with Ignorar, so left out of the month's spending above. */
const ignored = {
  id: "m6",
  date: localDate("2026-10-02"),
  amount: cents(-27_00),
  description: "PIX LANCHONETE DA ESQUINA",
  account: "conta",
};
const IGNORED = `mov:${ignored.id}`;
const queueOf = (moves: typeof movements, proposals: readonly MiaProposal[] = []) =>
  buildQueue({
    ledger: rows,
    cards,
    today: TODAY,
    since: addDays(TODAY, -10),
    movements: moves,
    proposals,
    // A purchase of September's end already on November's bill, 4 cents under what the sheet has
    // for it (the bank rounding a parcel its own way): the bill rises past the sheet's.
    lines: [
      ...lines,
      { ...bankLine(1_958_13, "2026-11", "LOJA"), date: localDate("2026-09-30") },
      // The newest ones are what the sheet lacks: Para lançar names them, biggest first.
      { ...bankLine(52_90, "2026-11", "PADARIA DO ZE"), date: localDate("2026-10-04") },
      { ...bankLine(18_73, "2026-11", "FARMACIA CENTRAL"), date: localDate("2026-10-04") },
      { ...bankLine(210_00, "2026-11", "POSTO DA AVENIDA"), date: localDate("2026-10-03") },
      { ...bankLine(9_00, "2026-11", "CAFE DA PRACA"), date: localDate("2026-10-03") },
      { ...bankLine(4_00, "2026-11", "UBER *TRIP"), date: localDate("2026-10-03") },
      { ...bankLine(126_45, "2026-11", "MERCADO BOM PRECO"), date: localDate("2026-10-02") },
      // Someone else's card: its bill and her payback rise together, unless only the bill is picked.
      { ...bankLine(2_000_00, "2026-11", "LIVRARIA"), card: "Cartão Verde" },
    ],
    closed: [],
    othersCards: ["Cartão Verde"],
    accounts: [
      { id: "conta", label: "Nubank", use: "corrente" },
      { id: "outra", label: "Banco Verde", use: null },
    ],
    savedOrigins: new Set(),
    decided: new Set(),
    forecast: dailyForecast,
  });
const own = movements.filter((m) => m.id === "m4" || m.id === "m5");
const built = queueOf([...movements.filter((m) => !own.includes(m)), ignored]);
const queue = built.filter((i) => i.key !== IGNORED);
/**
 * Invented monthly charges on the usual card: one that went up, a new one, one marked to cancel
 * that charged again, one kept, one split with Bia every month, and one cut in July.
 */
function subscriptionsView() {
  const monthly = (amount: number, description: string, dates: string[]) =>
    dates.map((d) => ({ ...bankLine(amount, "2026-11", description), date: localDate(d) }));
  return subscriptionList(
    [
      ...monthly(219_00, "CURSO DE IDIOMAS", [
        "2026-06-05",
        "2026-07-05",
        "2026-08-05",
        "2026-09-05",
      ]),
      ...monthly(100_00, "ASSISTENTE VIRTUAL", ["2026-07-01", "2026-08-01", "2026-09-01"]),
      ...monthly(110_00, "ASSISTENTE VIRTUAL", ["2026-10-01"]),
      ...monthly(99_90, "ACADEMIA DO BAIRRO", ["2026-07-25", "2026-08-25", "2026-09-25"]),
      ...monthly(49_90, "NUVEM DE FOTOS", ["2026-08-28", "2026-09-28"]),
      ...monthly(39_90, "STREAMING DE FILMES", ["2026-08-03", "2026-09-03", "2026-10-03"]),
      ...monthly(21_90, "MUSICA", ["2026-07-12", "2026-08-12", "2026-09-12"]),
      ...monthly(9_90, "JORNAL DIGITAL", ["2026-07-16", "2026-08-16", "2026-09-16"]),
      ...monthly(19_90, "APP DE TREINO", ["2026-06-15", "2026-07-15"]),
    ],
    TODAY,
    ["Cartão Verde"],
    {
      cancel: ["streamingdefilmes|3990", "appdetreino|1990"],
      cancelOn: {
        "streamingdefilmes|3990": localDate("2026-09-20"),
        "appdetreino|1990": localDate("2026-07-28"),
      },
      kept: ["jornaldigital|990"],
      owners: [{ key: "cartao azul|musica|2190|mensal", person: "Bia", share: cents(10_95) }],
    },
  );
}
const bank = {
  syncedAt: "2026-10-05T09:00:00.000Z",
  queue: queueView(queue, rows, cards, ["Cartão Verde"]),
  // One item set aside with Ignorar, to bring back from Para lançar's foot.
  ignored: ignoredView(
    built.filter((i) => i.key === IGNORED),
    rows,
    cards,
  ),
  // Two launches of today, at the same foot: one to undo, one changed in the sheet since.
  launched: [
    {
      entryId: "11111111-2222-4333-8444-555555555555",
      title: "Sorveteria",
      amount: cents(23_50),
      where: "4\u00a0out · Diário",
      changed: false,
      undoFirst: null,
      brand: "Nubank",
      ref: { tab: "2026", a1: "AM8" },
    },
    {
      entryId: "11111111-2222-4333-8444-666666666666",
      title: "Salário",
      amount: cents(5_000_00),
      where: "1\u00a0out · Entrada",
      changed: true,
      undoFirst: null,
      brand: null,
      ref: { tab: "2026", a1: "AK5" },
    },
  ],
  saldo: {
    ...saldoCheck(
      rows,
      TODAY,
      [{ label: "Nubank", balance: cents(2_353_747), readOn: TODAY }],
      movements,
      launchingMoves(queue, rows, cards, YESTERDAY) ?? undefined,
    ),
    banks: ["Nubank"],
    ignored: false,
  },
  checks: billChecks(rows, cards, lines, TODAY),
  linked: ["Cartão Azul"],
  cardEnds: [{ card: "Cartão Azul", last4: "4321" }],
  missing: unmatchedMovements(rows, movements, TODAY),
  subscriptions: subscriptionsView(),
  // The earphones are an invented friend's, and she pays half of the furniture: they leave the
  // ceiling (the furniture, her half) and show up as to receive.
  owners: [
    { key: ownerKey(lines[2] as (typeof lines)[number]) ?? "", person: "Bia" },
    {
      key: ownerKey(lines[1] as (typeof lines)[number]) ?? "",
      person: "Bia",
      share: cents(225_00),
    },
    { key: "cartao azul|musica|2190|mensal", person: "Bia", share: cents(10_95) },
  ],
};

/** An invented cinema charged twice on the usual card: the daily watch's news, on Mia's line. */
const watch: WatchNews[] = [
  {
    kind: "repetida",
    key: "repetida|cinemaestrela|6400|cartao azul|2026-10-03",
    description: "CINEMA ESTRELA",
    card: "Cartão Azul",
    amount: cents(64_00),
    dates: [localDate("2026-10-03"), localDate("2026-10-04")],
    date: localDate("2026-10-04"),
    dispute: false,
  },
];

/** Livelo's points, invented: a year of card bills with the official balance, rides, two exchanges and a reading. */
const livelo = (
  day: string,
  points: number,
  more: Partial<PointsEvent> = { kind: "credito", who: "Uber" },
): PointsEvent => ({
  kind: "credito",
  at: `${day}T11:12:00.000Z`,
  date: localDate(day),
  who: null,
  points,
  balance: null,
  ...more,
});
const rides = (month: string, given: readonly (readonly [day: number, points: number])[]) =>
  given.map(([day, points]) => livelo(`${month}-${String(day).padStart(2, "0")}`, points));
/** The months before the last three: what each one did to the balance, and what was exchanged in it. */
let livelosBalance = 34_574;
const year = (
  [
    ["2025-11", 1_522],
    ["2025-12", 1_840],
    ["2026-01", 1_698],
    ["2026-02", 1_655],
    ["2026-03", 1_702],
    ["2026-04", 1_588],
    ["2026-05", 1_760],
    ["2026-06", -1_351, 3_000],
    ["2026-07", 1_731],
  ] as const
).flatMap(([month, net, spent = 0]) => {
  const card = net + spent - 36;
  const balance = livelosBalance + 18 + card;
  livelosBalance += net;
  return [
    ...rides(month, [
      [3, 6],
      [7, 5],
      [12, 7],
    ]),
    livelo(`${month}-14`, card, { kind: "saldo", who: "Bradesco", balance }),
    ...rides(month, [
      [18, 6],
      [23, 5],
      [27, 7],
    ]),
    ...(spent ? [livelo(`${month}-20`, spent, { kind: "troca", who: "Amazon" })] : []),
  ];
});
/** What expires in the year ahead: 14.799 points, on the days of each month. */
const lapses = (
  [
    ["2027-01", [[31, 1_200]]],
    [
      "2027-02",
      [
        [2, 7],
        [9, 8],
        [14, 1_640],
      ],
    ],
    [
      "2027-03",
      [
        [1, 6],
        [4, 5],
        [11, 7],
        [15, 1_684],
      ],
    ],
    [
      "2027-04",
      [
        [6, 8],
        [14, 1_580],
      ],
    ],
    [
      "2027-05",
      [
        [3, 6],
        [7, 5],
        [14, 1_736],
        [21, 7],
        [28, 6],
      ],
    ],
    [
      "2027-06",
      [
        [8, 5],
        [14, 1_638],
        [21, 6],
      ],
    ],
    [
      "2027-07",
      [
        [2, 6],
        [9, 7],
        [14, 1_713],
        [16, 5],
      ],
    ],
    [
      "2027-08",
      [
        [4, 7],
        [10, 6],
        [14, 1_772],
        [18, 5],
        [23, 6],
        [29, 7],
      ],
    ],
    [
      "2027-09",
      [
        [1, 6],
        [10, 5],
        [15, 1_693],
        [24, 7],
      ],
    ],
  ] as const
).flatMap(([month, days]) =>
  days.map(([day, points]) => ({
    date: localDate(`${month}-${String(day).padStart(2, "0")}`),
    points,
  })),
);
const expiring = lapses.reduce((sum, d) => sum + d.points, 0);
const ledger = pointsLedger(
  [
    ...year,
    ...rides("2026-08", [
      [1, 5],
      [4, 7],
      [6, 6],
      [7, 4],
      [10, 8],
      [11, 5],
      [12, 5],
    ]),
    livelo("2026-08-14", 1_712, { kind: "saldo", who: "Bradesco", balance: 48_471 }),
    ...rides("2026-08", [
      [17, 6],
      [18, 5],
      [20, 7],
      [21, 4],
      [24, 6],
      [25, 5],
      [27, 7],
      [28, 6],
      [31, 5],
    ]),
    ...rides("2026-09", [
      [2, 6],
      [3, 5],
      [4, 7],
      [8, 5],
      [10, 6],
      [11, 6],
    ]),
    livelo("2026-09-09", 2_000, { kind: "troca", who: "PagStix" }),
    livelo("2026-09-15", 1_640, { kind: "saldo", who: "Bradesco", balance: 48_197 }),
    ...rides("2026-09", [
      [17, 6],
      [18, 5],
      [22, 7],
      [24, 6],
      [25, 7],
      [30, 5],
    ]),
    ...rides("2026-10", [
      [1, 4],
      [3, 7],
      [5, 6],
    ]),
    // Read on Livelo's page, on the phone: the balance the e-mails already gave, and what expires.
    livelo("2026-10-02", 0, { kind: "saldo", balance: 48_237 }),
    ...lapses.map(({ date, points }) =>
      livelo("2026-10-02", points, { kind: "vencimento", date, balance: expiring }),
    ),
  ],
  TODAY,
);

/** VR and VA as the phone read them on Alelo's site, invented: `[day, store, amount]`, newest first. */
const voucher = (
  kind: VoucherCard["kind"],
  more: Pick<VoucherCard, "last4" | "balance" | "daily">,
  moves: readonly (readonly [day: string, who: string, amount: number])[],
): VoucherCard => ({
  ...more,
  kind,
  at: "2026-10-05T11:20:00.000Z",
  latest: localDate("2026-09-30"),
  next: localDate("2026-10-30"),
  moves: moves.map(([day, who, amount]) => ({ date: localDate(day), who, amount: cents(amount) })),
});
const vouchers = [
  voucher("refeicao", { last4: "2222", balance: cents(802_00), daily: cents(32_08) }, [
    ["2026-10-05", "PADARIA AURORA", -18_50],
    ["2026-10-02", "CANTINA DA PRAÇA", -44_00],
    ["2026-10-01", "RESTAURANTE BOM PRATO", -38_90],
    ["2026-09-30", "Seu Benefício Caiu", 880_00],
    ["2026-09-29", "CAFÉ DO PORTO", -21_00],
    ["2026-09-18", "CANTINA DA PRAÇA", -46_50],
    ["2026-08-31", "Seu Benefício Caiu", 880_00],
    ["2026-08-21", "RESTAURANTE BOM PRATO", -38_90],
    ["2026-08-05", "PADARIA AURORA", -17_00],
    ["2026-07-31", "Seu Benefício Caiu", 880_00],
    ["2026-07-15", "CAFÉ DO PORTO", -21_00],
  ]),
  voucher("alimentacao", { last4: "1111", balance: cents(470_55), daily: null }, [
    ["2026-10-04", "HORTIFRUTI CENTRAL", -47_90],
    ["2026-10-03", "MERCADO BELA VISTA", -214_30],
    ["2026-09-30", "Seu Benefício Caiu", 620_00],
    ["2026-09-27", "MERCADO BELA VISTA", -132_45],
    ["2026-08-31", "Seu Benefício Caiu", 620_00],
    ["2026-08-15", "HORTIFRUTI CENTRAL", -62_10],
    ["2026-07-31", "Seu Benefício Caiu", 620_00],
  ]),
];

const response: ProjectionResponse = {
  points: ledger && pointsView(ledger, TODAY),
  vouchers: vouchersView(vouchers, TODAY),
  projection,
  daily: { value: dailyForecast, source: "inferred", sheetNote: null, inferred: dailyForecast },
  cardsKnown: cards,
  sheet: {
    id: "planilha-de-exemplo",
    version: "1",
    modifiedTime: "2026-10-05T11:00:00.000Z",
    readAt: "2026-10-05T11:00:00.000Z",
    tabs: { "2025": 1, "2026": 2 },
  },
  // Twelve days in a row, with one rest day: today is still open.
  habit: habit(
    Array.from({ length: 13 }, (_, i) => addDays(TODAY, i - 13)).filter((d) => d !== "2026-09-30"),
    TODAY,
  ),
  writing: true,
  bank: { ...bank, watch },
  nota: miaNote({ watch, subscriptions: [], rotina: null, seen: [], mia: true }),
  previsto: {
    on: true,
    value: dailyForecast,
    since: "2026-07-01",
    suggestion: {
      cards: cents(6_900_00),
      pix: cents(2_100_00),
      total: cents(9_000_00),
      perDay: cents(100_00),
      from: localDate("2026-07-07"),
      days: 90,
    },
    review: { real: 100_00, from: "2026-07-07" },
    lastYear: 2026,
  },
};

const LATER = ["2026-12-12", "2027-01-12", "2027-02-12"].map(localDate);

const write = (file: string, value: unknown) =>
  writeFileSync(join(import.meta.dirname, file), `${JSON.stringify(value, null, 2)}\n`);

write("projection.json", response);
write("queue-states.json", {
  /** What Neko asks once about an account of the owner's it had never seen. */
  question: queueView(queueOf(own), rows, cards).find((i) => i.kind === "conta-propria"),
  /** An entry told to Mia, with the owner's own sentence. */
  mia: queueView(
    queueOf(
      [],
      [
        {
          id: "11111111-2222-4333-8444-777777777777",
          entry: {
            kind: "diario",
            amount: cents(18_00),
            date: localDate("2026-10-03"),
            description: "Padaria",
          },
          said: "Gastei 18 na padaria ontem",
        },
      ],
    ),
    rows,
    cards,
  ).find((i) => i.said),
  /** Money set aside: a line on its day, and the month's Economia, which has no day. */
  reserve: queueView(
    [
      {
        key: "mov:reserva",
        kind: "guardar",
        date: YESTERDAY,
        bank: [
          {
            date: YESTERDAY,
            amount: cents(-300_00),
            description: "APLICACAO CAIXINHA",
            label: "Nubank",
          },
        ],
        options: [
          {
            label: "",
            draft: {
              type: "new",
              kind: "reserva",
              amount: cents(300_00),
              date: YESTERDAY,
              description: "Reserva",
            },
          },
        ],
      },
    ],
    rows,
    cards,
  )[0],
  /** Bills of someone else's card already in the sheet, with no payback planned for them yet. */
  payback: queueView(
    [
      {
        key: "card:cartao verde:reembolso",
        kind: "cartao",
        date: localDate("2026-12-12"),
        bank: [],
        options: [
          {
            label: "",
            draft: {
              type: "card",
              card: "Cartão Verde",
              bills: LATER.map((due) => ({ due, was: cents(64_90), amount: cents(64_90) })),
              also: LATER.map((date) => ({
                line: {
                  date,
                  column: "entrada",
                  section: null,
                  description: "Cartão Verde",
                  amount: cents(0),
                },
                amount: cents(64_90),
                add: true,
              })),
            },
          },
        ],
      },
    ],
    rows,
    cards,
    ["Cartão Verde"],
  )[0],
  /** The Diário previsto of many days at once: one line, of no day. */
  forecast: queueView(
    [
      {
        key: "previsto:mes",
        kind: "previsto",
        date: addDays(TODAY, 1),
        bank: [],
        options: [
          {
            label: "",
            draft: {
              type: "forecast",
              value: dailyForecast,
              days: [1, 2, 3].map((n) => addDays(TODAY, n)),
            },
          },
        ],
      },
    ],
    rows,
    cards,
  )[0],
});
