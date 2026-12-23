import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type CanSpend,
  type ChangeEffect,
  cents,
  type Habit,
  type HealthIssue,
  type Insight,
  type Pace,
  type Reserve,
  reserveSteps,
  type SaldoWaiting,
  savingStep,
  type Win,
} from "@neko/engine";
import { describe, expect, it } from "vitest";
import { PERSON_COLORS, phoneOf, phoneText } from "../src/shared/people.ts";
import type { InvoiceRow, MonthItem } from "../src/shared/screens.ts";
import type { Mia2Fonte } from "../src/shared/types.ts";
import type { VoucherCardView } from "../src/shared/vouchers.ts";
import { winText } from "../src/shared/wins.ts";
import { insightView, issueText } from "../src/web/Alerts.tsx";
import { answerOf, boxOf, howOf } from "../src/web/Answer.tsx";
import { cardText } from "../src/web/ajustes/text.ts";
import {
  billOwner,
  EXPIRY,
  NO_POINTS,
  NO_VOUCHERS,
  pointsExpiring,
  pointsNet,
  pointsSums,
  pointsText,
  signedPoints,
  voucherAmount,
  voucherDaily,
  voucherNote,
  voucherSums,
  vouchersLine,
} from "../src/web/faturas/text.ts";
import {
  banksRead,
  bankText,
  billGap,
  billQuestion,
  closesIn,
  days,
  goText,
  hideCountsIn,
  hideMoneyIn,
  historyCount,
  jumpLabel,
  latestPurchases,
  longDay,
  merchantName,
  money,
  notUndoneText,
  paybackFollows,
  readAtLabel,
  readDayLabel,
  relativeDay,
  roundMoney,
  saidText,
  shortDate,
  signed,
  stalledText,
  stalledTitle,
  toCents,
  undoFirstText,
  undoneText,
  waitingText,
} from "../src/web/format.ts";
import {
  CARDS_COME_FROM,
  closedText,
  costLabel,
  dailySourceText,
  goalName,
  HABIT,
  HINTS,
  IDEAS,
  LAUNCH,
  LEARN_INTRO,
  RESERVE,
  resultNote,
  saveStepText,
  stepLeft,
  stepsMeta,
  stepsRule,
  streakLabel,
  streakNote,
  TOP_COLOUR,
  TOTALS,
} from "../src/web/learn.ts";
import {
  AHEAD,
  belowText,
  blueRun,
  changeText,
  dayLabelIn,
  fallName,
  keptNote,
  LINE_KEY,
  monthNews,
  outflowKind,
  reserveReached,
  resultLabel,
  startLabel,
  toneSaid,
  topLabel,
} from "../src/web/mesText.ts";
import {
  ABOUT,
  ATTACH,
  clock,
  creditLabel,
  ENDED,
  FILLS,
  fillOf,
  HELD,
  HELLO,
  HELLO_LINE,
  hintFor,
  LAUNCH_GONE,
  LAUNCH_LOADING,
  LAUNCH_WAITS,
  launchedText,
  MEMORY,
  MIA_ROLE,
  NOTE_CHANGED,
  NOTE_UNDONE,
  NOTED,
  nextQuestions,
  olderTalks,
  onlyStem,
  PAY,
  PHOTO_GONE,
  type Purchase,
  payAnswer,
  purchaseLabel,
  RATE_ASK,
  RATE_BAD,
  RATE_GOOD,
  RATE_NOTE,
  RATE_REASON,
  RATE_THANKS,
  RESTING,
  readTitle,
  SETTINGS,
  STOPPED_VALUES,
  sourceLine,
  starters,
  TALKS,
  talkDay,
  VERDICT,
  VOICE_FAILED,
  VOICE_REST,
} from "../src/web/mia/text.ts";
import {
  changeDetail,
  changeTitle,
  cutText,
  effectText,
  KIND_ASK,
  KIND_HINT,
  KIND_LABEL,
  KIND_NOUN,
  type Kind,
  lowestLabel,
  outcomes,
  PACE_LABEL,
  PACE_LINE,
  paceText,
  paceTitle,
  parcelLabel,
  premiseText,
  repeatLabel,
  whenText,
} from "../src/web/simText.ts";

const ref = { tab: "2026", a1: "BB15" };

const reserveOf = (cost: number, kept: number): Reserve => ({
  cost: cents(cost),
  costMonths: 3,
  min: cents(cost * 6),
  max: cents(cost * 12),
  kept: cents(kept),
  coveredTenths: Math.floor((kept * 10) / cost),
});

/** One of each warning, Conferência point and win, with the variations their words have. */
const INSIGHTS = [
  {
    kind: "goes-negative",
    already: false,
    start: "2026-11-12",
    deepest: -1234_56,
    deepestDate: "2026-11-20",
  },
  {
    kind: "goes-negative",
    already: true,
    start: "2026-10-04",
    until: "2026-10-30",
    deepest: -50_00,
    deepestDate: "2026-10-10",
  },
  { kind: "month-negative", year: 2026, month: 11, amount: 820_00 },
  { kind: "income-committed", year: 2026, month: 12, share: 92, amount: 400_00 },
  { kind: "income-committed", year: 2026, month: 12, share: 104, amount: -310_00 },
  { kind: "no-spending-ahead", year: 2027, month: 1 },
  { kind: "bill-above-average", card: "Cartão Azul", over: 310_40 },
  { kind: "fixed-up", label: "luz", amount: 230_00, change: 41_10 },
  { kind: "closing-estimated", card: "Cartão Verde", closing: "2026-11-03" },
] as unknown as Insight[];

const ISSUES = [
  { kind: "missing-date", date: "2026-10-02", ref },
  { kind: "note-mismatch", date: "2026-10-03", ref, column: "saida", notes: 120_00, cell: 125_00 },
  { kind: "balance-mismatch", date: "2026-10-04", ref, sheet: 900_00, computed: 905_50 },
  { kind: "missing-bill", date: "2026-10-05", ref, card: "Cartão Azul" },
  { kind: "unparsed-note", date: "2026-10-06", ref, column: "diario", lines: ["padaria 12"] },
] as unknown as HealthIssue[];

const WINS: Win[] = [
  { kind: "blue", months: 1 },
  { kind: "blue", months: 3 },
  { kind: "kept", share: 25 },
  { kind: "cards-down" },
  { kind: "record", share: 32 },
  { kind: "reserve", months: 1 },
  { kind: "reserve", months: 4 },
] as Win[];

/** Hoje's figure in each way of following the month, on track, ahead, at the mark and past it. */
const cs = (d: Partial<Record<keyof CanSpend, unknown>>) =>
  ({
    card: "",
    budgetSource: "configured",
    left: 0,
    overBy: 0,
    perDay: 0,
    daysLeft: 27,
    closing: "2026-10-31",
    due: "2026-11-30",
    paceExpected: 0,
    paceGap: 0,
    daysBehind: 0,
    // Read by the app, which takes no copy without them.
    pace: "on-pace",
    cycleDays: 31,
    ...d,
  }) as unknown as CanSpend;
const CEILING = { mode: "cards", budget: 2500_00 };
const DIARIO = { mode: "month", budget: 2945_00, budgetSource: "diario", paceExpected: 380_00 };
const CYCLE = { mode: "cycle", card: "Nubank", budget: 2945_00, paceExpected: 1000_00 };
const FIGURES = [
  cs({
    ...CEILING,
    ...{ accumulated: 600_00, left: 1900_00, usedPercent: 24, used: 0 },
    ...{ bills: 450_00, pix: 150_00 },
  }),
  cs({
    ...CEILING,
    ...{ accumulated: 2000_00, left: 500_00, usedPercent: 80, used: 75 },
    ...{ bills: 1500_00, pix: 500_00 },
  }),
  cs({
    ...CEILING,
    ...{ accumulated: 2500_00, usedPercent: 100, used: 100, bills: 2500_00, pix: 0 },
  }),
  cs({
    ...CEILING,
    ...{ accumulated: 2900_00, overBy: 400_00, usedPercent: 116, used: 100 },
    ...{ bills: 2175_00, pix: 725_00 },
  }),
  cs({
    ...DIARIO,
    ...{ accumulated: 300_00, left: 2645_00, perDay: 97_96, usedPercent: 10, paceGap: 80_00 },
  }),
  cs({
    ...DIARIO,
    ...{ accumulated: 732_20, left: 2212_80, perDay: 81_95, usedPercent: 24, paceGap: -352_20 },
  }),
  // The month's last day.
  cs({
    ...DIARIO,
    ...{ accumulated: 2900_00, left: 45_00, perDay: 45_00, usedPercent: 98, daysLeft: 1 },
    ...{ paceExpected: 2850_00, paceGap: -50_00 },
  }),
  cs({ ...DIARIO, accumulated: 3000_00, overBy: 55_00, usedPercent: 101, paceGap: -2620_00 }),
  cs({ ...CYCLE, accumulated: 600_00, left: 2345_00, usedPercent: 20, paceGap: 400_00 }),
  cs({
    ...CYCLE,
    ...{ accumulated: 1500_00, left: 1445_00, usedPercent: 50, paceGap: -500_00, daysLeft: 2 },
    closingEstimated: true,
  }),
  cs({
    ...CYCLE,
    ...{ accumulated: 1500_00, left: 1445_00, usedPercent: 50, paceGap: -500_00, daysLeft: 9 },
    ...{ closing: "2026-10-13", closingEstimated: true, budgetSource: "diario" },
  }),
  cs({ ...CYCLE, accumulated: 3245_00, overBy: 300_00, usedPercent: 110, daysLeft: 1 }),
  // No budget: nothing to take a percentage of.
  cs({ ...CEILING, budget: 0, usedPercent: null, used: 0, bills: 0, pix: 0, accumulated: 0 }),
];

const RUN: Partial<Habit> = { streak: 12, best: 12, atRisk: false, mended: false, milestone: null };
/** A run in each state its line has news for, the first that applies on top. */
const HABITS = [
  { ...RUN, atRisk: true, milestone: 7 },
  { ...RUN, streak: 21, best: 30, milestone: 21 },
  { ...RUN, mended: true },
  { ...RUN },
  { ...RUN, best: 30, editedToday: true },
  { ...RUN, best: 30, checkedToday: true },
  { ...RUN, best: 30 },
  { ...RUN, streak: 2, best: 2 },
].map((h) => ({ editedToday: false, checkedToday: false, ...h })) as Habit[];

const MONTHS = [
  { year: 2026, month: 10, past: false },
  { year: 2026, month: 9, past: true },
  { year: 2027, month: 2, past: false },
];
const OUTFLOWS = [
  { kind: "card", fixed: null },
  { kind: "card", others: true, fixed: null },
  { kind: "bill", fixed: null },
  { kind: "bill", fixed: { label: "Aluguel", amount: 1900_00 } },
  {
    kind: "bill",
    fixed: {
      label: "Moto",
      amount: 890_00,
      installment: { paid: 7, total: 48, left: 36490_00, ends: { year: 2030, month: 3 } },
    },
  },
  {
    kind: "bill",
    fixed: {
      label: "Moto",
      amount: 890_00,
      installment: { paid: 48, total: 48, left: 0, ends: { year: 2026, month: 10 } },
    },
  },
] as unknown as Parameters<typeof outflowKind>[0][];
const FALLS = [
  { kind: "cards", cards: 1, label: "Cartão Azul" },
  { kind: "cards", cards: 2, label: "Cartão Azul" },
  { kind: "diario", cards: 0, label: "" },
  { kind: "bill", cards: 0, label: "aluguel" },
  { kind: "bill", cards: 0, label: "moto 7/48 #1" },
  { kind: "bill", cards: 0, label: "" },
] as Parameters<typeof fallName>[0][];
/** The months a warning can be about: one that goes below zero, and one that only falls. */
const AHEAD_MONTHS = [
  { year: 2026, month: 11, result: -1380_28, state: { tone: "negative", below: 14 } },
] as unknown as MonthItem[];

const answered = (d: Partial<Parameters<typeof premiseText>[0]>) =>
  ({
    pace: "planilha",
    today: "2026-10-05",
    end: "2026-12-31",
    lowest: { date: "2026-12-31", balance: 11710_00 },
    sheetLowest: { date: "2026-12-31", balance: 11710_00 },
    firstNegative: null,
    full: [],
    ...d,
  }) as unknown as Parameters<typeof premiseText>[0];
const SIM_ANSWERS = [
  answered({}),
  answered({ end: "2027-12-31" } as never),
  answered({ lowest: { date: "2026-12-10", balance: 11110_00 } } as never),
  answered({ pace: "teto", lowest: { date: "2026-12-10", balance: 5710_00 } } as never),
  answered({
    pace: "media",
    lowest: { date: "2026-12-10", balance: -300_00 },
    firstNegative: { date: "2026-12-10", balance: -300_00 },
  } as never),
];
const simEffect = (d: Partial<ChangeEffect>): ChangeEffect =>
  ({
    lowest: 0,
    lowestBalance: 1000_00,
    end: 0,
    inPace: null,
    cycle: null,
    counted: 1,
    of: 1,
    ...d,
  }) as ChangeEffect;
const held = (count: number, amount: number, perMonth: number, until: string) =>
  ({ count, amount, perMonth, until }) as unknown as ChangeEffect["inPace"];
const simAnswer = (pace: Pace, lowest: number, end: number, effects: ChangeEffect[] = []) =>
  ({ pace, effect: { lowest, end }, effects }) as unknown as Parameters<typeof effectText>[0];
const SIM_EFFECTS: [Parameters<typeof effectText>[0], Kind | null][] = [
  [simAnswer("planilha", 0, 0), "compra"],
  [simAnswer("planilha", 0, 0), null],
  [simAnswer("planilha", -600_00, -600_00), "compra"],
  [simAnswer("planilha", 500_00, 500_00), "entrada"],
  [simAnswer("planilha", -300_00, -1800_00), null],
  [simAnswer("planilha", 0, -1800_00), "saida"],
  [simAnswer("planilha", -300_00, 700_00), null],
  [simAnswer("teto", 0, 0, [simEffect({ inPace: held(3, 600_00, 200_00, "2026-12") })]), "compra"],
  [simAnswer("media", 0, 0, [simEffect({ inPace: held(1, 90_00, 90_00, "2026-11") })]), "compra"],
];
const simPlan = (canSpend: CanSpend) =>
  ({ today: "2026-10-05", canSpend }) as unknown as Parameters<typeof outcomes>[0];
/** The plan with the purchase in it: what is left of it, or below zero by how much it is passed. */
const plan = (remaining: number) =>
  ({ remaining, due: "2026-11-10" }) as unknown as ChangeEffect["cycle"];
const SIM_OUTCOMES: [
  Parameters<typeof outcomes>[0],
  { kind: Kind; count: number },
  ChangeEffect,
][] = [
  // Its first parcel is in the Diário of the month; the next one weighs on November.
  [
    simPlan(FIGURES[4] as CanSpend),
    { kind: "compra", count: 3 },
    simEffect({
      cycle: plan(2013_00),
      lowest: -438_00,
      inPace: held(1, 162_00, 162_00, "2026-11"),
    }),
  ],
  [
    simPlan(FIGURES[0] as CanSpend),
    { kind: "compra", count: 1 },
    simEffect({ cycle: plan(1300_00), inPace: held(1, 600_00, 600_00, "2026-11") }),
  ],
  [
    simPlan(FIGURES[8] as CanSpend),
    { kind: "compra", count: 12 },
    simEffect({
      cycle: plan(-300_00),
      lowest: -300_00,
      inPace: held(3, 300_00, 100_00, "2027-01"),
    }),
  ],
  [
    simPlan(FIGURES[0] as CanSpend),
    { kind: "compra", count: 6 },
    simEffect({ lowest: -50_00, inPace: held(3, 250_00, 100_00, "2026-12") }),
  ],
  [simPlan(FIGURES[0] as CanSpend), { kind: "entrada", count: 1 }, simEffect({ lowest: 500_00 })],
  [
    simPlan(FIGURES[0] as CanSpend),
    { kind: "saida", count: 3 },
    simEffect({ lowest: -90_00, lowestBalance: 10_00 }),
  ],
  // Below zero with it: where it lands, not how far it fell.
  [
    simPlan(FIGURES[0] as CanSpend),
    { kind: "saida", count: 1 },
    simEffect({ lowest: -1500_00, lowestBalance: -328_95 }),
  ],
  // Still below zero with it, and it only helps.
  [
    simPlan(FIGURES[0] as CanSpend),
    { kind: "entrada", count: 1 },
    simEffect({ lowest: 200_00, lowestBalance: -100_00 }),
  ],
];
const SIM_CHANGES = [
  { kind: "compra", count: 3, date: "2026-10-05", due: "2026-11-12", pay: "Nubank", valid: true },
  { kind: "compra", count: 1, date: "2026-10-05", due: "2026-11-12", pay: "Nubank", valid: true },
  { kind: "compra", count: 1, date: "2026-10-05", due: null, pay: "Pix", valid: true },
  { kind: "entrada", count: 1, date: "2026-10-05", due: null, pay: "Pix", valid: true },
  { kind: "saida", count: 1, date: "2026-11-20", due: null, pay: "Pix", valid: true },
  { kind: "saida", count: 12, date: "2026-11-20", due: null, pay: "Pix", valid: true },
  { kind: "saida", count: 1, date: "2025-01-01", due: null, pay: "Pix", valid: false },
] as const;

const bought = (d: Partial<Purchase>): Purchase => ({
  veredito: "aperta",
  valor: 600,
  parcelas: 3,
  meio: "cartao",
  cartao: "Cartão Azul",
  dura: null,
  ...d,
});
const PURCHASES = [
  bought({}),
  bought({ dura: 96 }),
  bought({ dura: 0 }),
  bought({ dura: 1 }),
  bought({ dura: 12 }),
  bought({ dura: 18 }),
  bought({ parcelas: 1, veredito: "nao_cabe" }),
  bought({ meio: "pix", parcelas: 1, veredito: "cabe" }),
  bought({ cartao: null, valor: 1234.56 }),
];
const BILLS = { de: "planilha", nome: "Faturas", detalhe: "Cartão Azul" } as const;
const SOURCES: Mia2Fonte[] = [
  { ...BILLS },
  { de: "planilha", nome: "Mês", detalhe: null },
  { de: "bancos", nome: "Bancos", detalhe: "Banco Azul" },
] as Mia2Fonte[];

/**
 * Every sentence and label the site and the Android app both show, as the site says it: the
 * app's unit tests (CopyContractTest.kt) read this file and fail when a word differs, the same
 * way the category icons are kept equal. UPDATE_CONTRACT=1 rewrites it after a copy change.
 */
const contract = () => ({
  people: {
    colors: PERSON_COLORS,
    phones: [
      "(11) 98765-4321",
      "011 98765 4321",
      "1133334444",
      "+351 912 345 678",
      "5511987654321",
      "98765-4321",
      "",
    ].map((t) => {
      const digits = phoneOf(t);
      return [t, digits, digits && phoneText(digits)];
    }),
    cards: ["Nubank", "Cartão Azul", "cartao verde", "Cartões"].map((n) => [n, cardText(n)]),
  },
  points: {
    none: NO_POINTS,
    balance: [0, 1, 999, 48_250, 1_048_250, -400].map((n) => [n, pointsText(n)]),
    moves: [6, 1_640, -2_000, -10].map((n) => [n, signedPoints(n)]),
    sums: [
      [17, 0],
      [1_711, 2_000],
      [0, 10],
    ].map(([i = 0, out = 0]) => [i, out, pointsSums({ in: i, out })]),
    net: [
      [1_803, 0],
      [1_649, 3_000],
    ].map(([i = 0, out = 0]) => [i, out, pointsNet({ in: i, out })]),
    expiry: EXPIRY,
    expiring: [1, 1_200].map((n) => [n, pointsExpiring({ points: n, when: "em 31 out" })]),
  },
  vouchers: {
    none: NO_VOUCHERS,
    lines: (
      [
        [[], ""],
        [[["VR", 802_00]], ""],
        [
          [
            ["VR", 802_00],
            ["VA", 470_55],
          ],
          "lido em 28 set",
        ],
      ] as [[string, number][], string][]
    ).map(([cards, late]) => [
      cards,
      late,
      vouchersLine({ cards: cards.map(([short, balance]) => ({ short, balance })), late }),
    ]),
    daily: voucherDaily({ amount: 32_08, name: "Refeição" }),
    sums: [
      [0, 363_60],
      [1_500_00, 199_95],
      [880_00, 0],
    ].map(([i = 0, out = 0]) => [i, out, voucherSums({ in: i, out })]),
    notes: (["tudo", "refeicao"] as const).map((f) => [
      f,
      voucherNote({ day: "5 out", kind: "refeicao" }, f),
    ]),
    moves: [-18_50, 880_00].map((c) => [c, voucherAmount(c)]),
  },
  learn: {
    hints: HINTS,
    intro: LEARN_INTRO,
    cardsComeFrom: CARDS_COME_FROM,
    topColour: TOP_COLOUR,
    ideas: IDEAS,
    habit: HABIT,
    reserve: RESERVE,
    totals: TOTALS,
    launch: LAUNCH,
  },
  format: {
    money: [0, 1_234_56, 1_000_000_05, -7_50].map((c) => [c, money(c)]),
    signed: [
      [10_00, "+"],
      [-10_00, "−"],
      [0, "+"],
    ].map(([c, s]) => [c, s, signed(c as number, s as "+" | "−")]),
    shortDate: ["2026-10-13", "2027-01-01"].map((d) => [d, shortDate(d)]),
    longDay: ["2026-10-05", "2026-10-10", "2027-01-01"].map((d) => [d, longDay(d)]),
    relativeDay: [
      ["2026-10-05", "2026-10-05"],
      ["2026-10-06", "2026-10-05"],
      ["2026-10-09", "2026-10-05"],
      ["2026-10-11", "2026-10-05"],
    ].map(([d, t]) => [d, t, relativeDay(d as string, t as string)]),
    days: [1, 3].map((n) => [n, days(n)]),
    // The Saldo's planned lines the bank has not moved yet: one, a few, both directions.
    waiting: [
      [{ date: "2026-10-29", column: "saida", description: "Aulas Inglês", amount: 199_00 }],
      [{ date: "2026-11-10", column: "entrada", description: "Despesas de Casa", amount: 300_00 }],
      [
        { date: "2026-11-02", column: "saida", description: "Fatura Vivo", amount: 64_90 },
        { date: "2026-11-03", column: "saida", description: "Faculdade", amount: 289_90 },
        { date: "2026-11-04", column: "saida", description: "Academia", amount: 89_90 },
      ],
      [
        { date: "2026-11-10", column: "entrada", description: "Despesas de Casa", amount: 300_00 },
        { date: "2026-11-11", column: "entrada", description: "Reembolso", amount: 45_00 },
      ],
      [
        { date: "2026-11-10", column: "entrada", description: "Despesas de Casa", amount: 300_00 },
        { date: "2026-11-10", column: "saida", description: "Aluguel", amount: 1_350_00 },
      ],
    ].map((w) => [w, waitingText(w as SaldoWaiting[])]),
    // A closed day: the Saldo matches, waits on the bank, or its difference was set aside.
    closed: [
      { diff: 0, waiting: [] },
      {
        diff: 199_00,
        waiting: [
          { date: "2026-10-29", column: "saida", description: "Aulas Inglês", amount: 199_00 },
        ],
      },
      { diff: -5_00, waiting: [] },
    ].map((s) => [s.diff, s.waiting, closedText(s as Parameters<typeof closedText>[0])]),
    // Banks Meu Pluggy stopped reading: one, two and a few.
    stalled: [
      [{ label: "Inter", since: "2026-11-12" }],
      [
        { label: "Caixa", since: "2026-11-09" },
        { label: "Itaú", since: "2026-11-12" },
      ],
      [
        { label: "Bradesco", since: "2026-11-09" },
        { label: "Inter", since: "2026-11-12" },
        { label: "Itaú", since: "2026-11-12" },
      ],
    ].map((b) => [b, stalledTitle(b), stalledText(b)]),
    closesIn: [1, 2, 4].map((n) => [n, closesIn(n)]),
    // A bill the sheet has coming back, due 2 jan and read on 21 dez, 12 jan and 13 jan: it only
    // "came back" once its day passed.
    paidBack: [
      ["2027-01-12", "2026-12-21"],
      ["2027-01-12", "2027-01-12"],
      ["2027-01-12", "2027-01-13"],
      ["2027-02-03", "2026-12-21"],
      [null, "2026-12-21"],
    ].map(([payback, today]) => [
      payback,
      today,
      billOwner({ due: "2027-01-02", reimbursed: true, payback } as InvoiceRow, today as string),
    ]),
    // An estimated closing day is said in words: "Deve fechar".
    closesInEstimated: [1, 2, 4].map((n) => [n, closesIn(n, true)]),
    // Whole reais, but under a real the cents stay so the sign is not lost; half a real rounds
    // away from zero both ways.
    roundMoney: [0, 30, -30, 50, -50, 99, -99, 100, 150, -150, 250, -250, 12_345, -1_234_567].map(
      (c) => [c, roundMoney(c)],
    ),
    // Text that comes ready (Mia's line) hides its amounts like the rest.
    hideMoneyIn: [
      "Cinema Estrela cobrou R$\u00a064,00 duas vezes, em 3 e 4 out.",
      "Saíram −R$ 1.234,56 e entraram R$ 5.",
      "Um ajuste de R$ +10,00 e outro de - R$ 3,20.",
      "Próxima meta: R$\u00a03 mil, em 4 milhas.",
      "Nada aqui tem valor.",
    ].map((t) => [t, hideMoneyIn(t)]),
    // Mia's words hide every number but the ones that tell nothing, whatever their unit.
    hideCountsIn: [
      "Você tem **48.250 pontos**, e 1 ponto vence em janeiro. Desses, 80 vencem em abril.",
      "Dos 48.250, 800 vencem.\n- Saldo: **48250**\n- 12,5 MIL\u202fpontos da Uber",
      "Em janeiro vencem 80\npontos. No vale sobram R$ **1.200**, ou 1.200 reais, e R$\u00a0312,40.",
      "1. Vence dia 12, 3 e 4 out, 15 de abril de 2027 e 12/04/2027.\n2. Em 2026, 12% em 3 compras de 10x no C6.",
      "Cerca de 2048 pontos, mais 20 outros. São 80 de 48.250 pon",
      "Nada aqui tem valor.",
    ].map((t) => [t, hideCountsIn(t)]),
    // The bank-read day is São Paulo's day, not UTC's.
    // A day that does not exist reads as nothing, never "30 fev" or "45 ".
    readDay: [
      "2026-10-05T01:00:00Z",
      "2026-10-05T15:00:00.000Z",
      "2026-10-05",
      "2026-02-30",
      "2026-13-45",
      "não é data",
    ].map((d) => [d, readDayLabel(d)]),
    readAt: ["2026-10-05T11:00:00Z", "não é data"].map((d) => [d, readAtLabel(d)]),
    bankText: [
      "PIX FEIRA DO BAIRRO",
      "PIX RECEBIDO ANA",
      "PAG*LOJA 123 SÃO PAULO",
      "Uber *Trip",
    ].map((t) => [t, bankText(t)]),
    merchantName: [
      "DL      *UberRides",
      "MP*MERCADOLIVRE",
      "PAYPAL *NETFLIX",
      "UBER  *TRIP",
      "DL *",
    ].map((t) => [t, merchantName(t)]),
    // Para lançar: how far a bill no purchase explains is from the sheet, and what it asks.
    billGap: [163_781, -2_000].map((c) => [c, billGap(c)]),
    billQuestion: [
      { app: "app do Itaú", bill: "fatura", amount: cents(200_000), why: "" },
      { app: "app da Caixa", bill: "fatura de 12 dez", amount: cents(9_990), why: "" },
    ].map((ask) => [ask, billQuestion(ask)]),
    saidText: ["Gastei 42,50 no mercado ontem"].map((said) => [said, saidText(said)]),
    goText: [
      { text: "Lançar", amount: 4_250 },
      { text: "Lançar", amount: null },
    ].map((go) => [go, goText(go)]),
    // When the banks were read, on São Paulo's day: only the hour today, the day too before it.
    banksRead: [
      ["2026-10-05T09:00:00.000Z", "2026-10-05"],
      ["2026-10-05T01:00:00.000Z", "2026-10-05"],
      ["2026-10-04T21:30:00.000Z", "2026-10-05"],
      [null, "2026-10-05"],
    ].map(([iso, today]) => [iso, today, banksRead(iso as string | null, today as string)]),
    paybackFollows: [[0], [30000]].map(([ahead]) => [ahead, paybackFollows(ahead as number)]),
    historyCount: [
      [1, 0],
      [3, 0],
      [0, 1],
      [2, 4],
    ].map(([launched, ignored]) => [launched, ignored, historyCount(launched, ignored)]),
    undoneText: [
      "Lançado: Fatura do Cartão Azul, R$ 421,04",
      "Ignorado: Pix Feira do Bairro",
      "Não desfez: Feira do Bairro, R$ 42,50",
      "Lançado na planilha",
    ].map((said) => [said, undoneText(said), notUndoneText(said)]),
    undoFirstText: [["Sorveteria", 2350]].map(([title, amount]) => [
      title,
      amount,
      undoFirstText({ title: title as string, amount: amount as number }),
    ]),
    toCents: [
      "42,50",
      "2.000",
      "1.950,00",
      "42.50",
      "1.23",
      "1.234",
      "1.950.5",
      "42.50.",
      "42.50,",
      "12,345",
      "1950",
      "12,",
      ",50",
      ",",
      "abc",
      "",
    ].map((typed) => [typed, toCents(typed)]),
    jumpLabel: [[5, 6]].map(([at, total]) => [at, total, jumpLabel(at as number, total as number)]),
  },
  labels: {
    streak: [
      [0, false],
      [1, false],
      [12, false],
      [12, true],
    ].map(([n, atRisk]) => [n, atRisk, streakLabel(n as number, atRisk as boolean)]),
    streakNote: HABITS.map((h) => [h, streakNote(h)]),
    // The reserve's steps: nothing kept, on the way, a first step left out, past the last one.
    steps: (
      [
        [6000_00, 0],
        [6000_00, 1000_00],
        [6000_00, 20000_00],
        [6000_00, 40000_00],
        [2500_00, 0],
        [4000_00, 50000_00],
      ] as const
    ).map(([cost, kept]) => {
      const s = reserveSteps(reserveOf(cost, kept));
      return [s, kept, stepsMeta(s, kept), stepLeft(s, kept), s.steps.map(goalName), stepsRule(s)];
    }),
    saveStep: (
      [
        [6000_00, 0, 1800_00],
        [6000_00, 1000_00, 2000_00],
        [6000_00, 1000_00, 5500_00],
        [4000_00, 22000_00, 3000_00],
      ] as const
    ).map(([cost, kept, amount]) => {
      const s = savingStep(reserveOf(cost, kept), cents(amount));
      return [s, s && saveStepText(s)];
    }),
    cost: [1, 3].map((m) => [m, costLabel(m)]),
    result: [true, false].map((down) => [down, resultNote(down)]),
    dailySource: (["settings", "sheet-note", "inferred"] as const).map((s) => [
      s,
      dailySourceText(s),
    ]),
  },
  // The Diário in use is R$ 95,00 a day, inferred from the sheet.
  answers: FIGURES.map((canSpend) => ({
    canSpend,
    ...answerOf(canSpend),
    box: boxOf(canSpend, 95_00),
    how: howOf(canSpend, 95_00, "inferred"),
  })),
  mes: {
    aheadKey: AHEAD,
    lineKey: LINE_KEY,
    top: MONTHS.map((m) => [m, topLabel(m), startLabel(m.past), belowText(m, 9)]),
    result: [-2219_81, 0, 784_32].flatMap((r) =>
      [false, true].map((ahead) => [r, ahead, resultLabel(r, ahead)]),
    ),
    tone: (["good", "attention", "negative", "neutral"] as const).flatMap((tone) =>
      [false, true].map((past) => [tone, past, toneSaid(tone, past)]),
    ),
    kept: [null, 0, 11, 25].map((share) => [share, keptNote(share)]),
    blue: [1, 3].map((n) => [n, blueRun(n)]),
    reached: [1, 3].map((n) => [n, reserveReached(n, { year: 2026, month: 9 })]),
    day: (
      [
        [5, 5, false],
        [12, 5, true],
        [31, null, true],
        [1, null, false],
      ] as const
    ).map(([day, now, ahead]) => [
      day,
      now,
      ahead,
      dayLabelIn({ year: 2026, month: 10 }, day, now, ahead),
    ]),
    outflow: OUTFLOWS.map((o) => [o, outflowKind(o)]),
    change: [null, 0, 15_98, -163_26].map((c) => [c, changeText(c)]),
    falls: FALLS.map((f) => [f, fallName(f)]),
    news: INSIGHTS.map((i) => [i, monthNews(i, AHEAD_MONTHS)]),
    aheadMonths: AHEAD_MONTHS,
  },
  sim: {
    paces: PACE_LABEL,
    lines: PACE_LINE,
    kinds: (["compra", "entrada", "saida"] as const).map((k) => [
      k,
      KIND_LABEL[k],
      KIND_HINT[k],
      KIND_ASK[k],
      KIND_NOUN[k],
    ]),
    parcel: [1, 3].map((n) => [n, parcelLabel(n)]),
    repeat: [1, 12].map((n) => [n, repeatLabel(n)]),
    paceTitle: ["2026-10-05", "2026-12-31"].map((d) => [d, paceTitle(d)]),
    paceText: (["planilha", "teto", "media"] as const).map((k) => [
      k,
      k === "planilha" ? null : 3000_00,
      paceText(k, k === "planilha" ? null : cents(3000_00)),
    ]),
    answers: SIM_ANSWERS.map((r) => ({ r, label: lowestLabel(r), premise: premiseText(r) })),
    effects: SIM_EFFECTS.map(([r, single]) => [r, single, effectText(r, single)]),
    outcomes: SIM_OUTCOMES.map(([r, change, effect]) => ({
      r,
      change,
      effect,
      said: outcomes(r, change, effect),
    })),
    when: SIM_CHANGES.map((c) => [c, whenText(c, "2026-10-05"), changeDetail(c, "2026-10-05")]),
    cut: (["compra", "entrada"] as const).map((k) => [
      k,
      cutText(k, simEffect({ counted: 3, of: 12 }), "2026-12-31", "2026-10-05"),
    ]),
    title: [null, 600_00].map((a) => [a, changeTitle("compra", a === null ? null : cents(a))]),
  },
  mia: {
    role: MIA_ROLE,
    hello: HELLO,
    helloLine: HELLO_LINE,
    fills: FILLS,
    verdict: VERDICT,
    rate: {
      good: RATE_GOOD,
      bad: RATE_BAD,
      ask: RATE_ASK,
      note: RATE_NOTE,
      thanks: RATE_THANKS,
      reasons: RATE_REASON,
    },
    pay: PAY,
    launch: { waits: LAUNCH_WAITS, gone: LAUNCH_GONE, loading: LAUNCH_LOADING },
    noted: { title: NOTED, undone: NOTE_UNDONE, changed: NOTE_CHANGED },
    ended: ENDED,
    lines: {
      stoppedValues: STOPPED_VALUES,
      photoGone: PHOTO_GONE,
      resting: RESTING,
      held: HELD,
      voiceRest: VOICE_REST,
      voiceFailed: VOICE_FAILED,
    },
    attach: ATTACH,
    talks: TALKS,
    memory: MEMORY,
    about: ABOUT,
    settings: SETTINGS,
    starters: (["hoje", "faturas", "mes"] as const).map((t) => [t, starters(t)]),
    purchase: PURCHASES.map((v) => [v, purchaseLabel(v, false), purchaseLabel(v, true)]),
    hint: Object.keys(FILLS).flatMap((q) =>
      [undefined, PURCHASES[6]].map((v) => [
        q,
        v ?? null,
        hintFor(FILLS[q] as (typeof FILLS)[string], v, false),
      ]),
    ),
    stem: [
      "",
      "Posso comprar",
      "posso comprar…",
      "Posso comprar um sofá",
      "E se eu parcelar em",
    ].map((t) => [t, onlyStem(t), fillOf(t)?.hint ?? null]),
    next: (
      [
        [["Quanto ainda cabe este mês?"], "hoje", null, null],
        [["quanto ainda cabe este mês"], "mes", null, null],
        [["Resumo da semana"], "hoje", "semana", null],
        [["Fechamento de setembro"], "hoje", "mes", null],
        ...PURCHASES.slice(5, 8).map((v) => [["Posso comprar um sofá?"], "faturas", null, v]),
      ] as [string[], "hoje" | "faturas" | "mes", "semana" | "mes" | null, Purchase | null][]
    ).map(([asked, topic, routine, v]) => [
      asked,
      topic,
      routine,
      v,
      nextQuestions(asked, topic, routine ?? undefined, v ?? undefined),
    ]),
    clock: [6, 11, 72].map((s) => [s, clock(s)]),
    read: [1, 2, 3].map((n) => [SOURCES.slice(0, n), readTitle(SOURCES.slice(0, n))]),
    source: SOURCES.flatMap((s) =>
      [null, { day: "2026-10-05", time: "06:00" }, { day: "2026-10-03", time: "21:30" }].map(
        (when) => [s, when, sourceLine(s, when, "2026-10-05")],
      ),
    ),
    credit: creditLabel("Cartão Azul"),
    answer: (
      [
        [null, null],
        ["Cartão Azul", 6],
      ] as const
    ).map(([card, times]) => [card, times, payAnswer(card, times)]),
    launched: [null, "Diário de 5 out", "Entrada de 5 out", "Saída de 5 out"].map((l) => [
      l,
      launchedText(l),
    ]),
    older: [1, 3].map((n) => [n, olderTalks(n)]),
    day: ["2026-10-05", "2026-10-04", "2026-10-03", "2026-09-29", "2026-09-28", "2025-12-30"].map(
      (d) => [d, talkDay(d, "2026-10-05")],
    ),
  },
  insights: INSIGHTS.map((insight) => {
    const v = insightView(insight);
    return { insight, title: v?.title, detail: v?.detail };
  }),
  issues: ISSUES.map((issue) => ({ issue, ...issueText(issue) })),
});

describe("copy contract", () => {
  it("starts every label and line with a capital letter", () => {
    const c = contract();
    const lines = [
      ...Object.values(c.learn.hints),
      c.learn.intro,
      c.learn.habit.rule,
      c.learn.habit.atRisk,
      c.learn.habit.mended,
      c.learn.habit.checkedToday,
      c.learn.habit.editedToday,
      c.learn.habit.best,
      ...Object.values(c.learn.habit.legend),
      ...c.labels.streakNote.map(([, note]) => note as string | null).filter((n) => n !== null),
      ...c.answers.flatMap((a) => [a.title, a.said, ...a.how]),
      ...c.answers.flatMap((a) => (a.box ? [a.box.title, a.box.text] : [])),
      ...Object.values(c.learn.totals),
      ...Object.values(c.learn.launch).flat(),
      ...c.insights.flatMap((i) => [i.title ?? "", i.detail ?? ""]),
      ...c.issues.flatMap((i) => [i.title, i.detail]),
      ...WINS.map(winText),
      ...c.labels.steps.flatMap(([, , meta, left, , rule]) => [
        meta as string,
        (left as { before: string }).before,
        rule as string,
      ]),
      ...c.mes.top.flatMap(([, top, start, below]) => [top, start, below] as string[]),
      ...c.mes.tone.map(([, , said]) => said as string).filter(Boolean),
      ...c.mes.news.flatMap(([, n]) => {
        const news = n as ReturnType<typeof monthNews>;
        return news ? [news.about, news.title, news.detail] : [];
      }),
      ...c.sim.answers.flatMap((a) => [a.label, a.premise]),
      ...c.sim.effects.map(([, , said]) => said as string),
      ...c.sim.outcomes.flatMap((o) => o.said.map((x) => x.title)),
      ...c.sim.when.map(([, , detail]) => detail as string),
      ...c.labels.saveStep.map(([, text]) => text ?? ""),
      ...[c.mia.ended, c.mia.fills, c.mia.verdict]
        .flatMap((o) => Object.values(o).flatMap((v) => Object.values(v)))
        .filter((l) => /^[A-ZÀ-Ý]/.test(l) || l.includes(" ")),
      ...[c.mia.rate.reasons, c.mia.pay, c.mia.launch, c.mia.noted, c.mia.lines, c.mia.attach]
        .concat([c.mia.talks, c.mia.memory, c.mia.settings] as never)
        .flatMap((o) => Object.values(o)),
      ...c.mia.about.rows.flatMap((r) => [r.title, r.text]),
      ...c.mia.next.flatMap(([, , , , said]) => said as string[]),
      ...c.mia.source.map(([, , said]) => said as string).filter(Boolean),
      ...c.mia.day.map(([, said]) => said as string),
    ];
    for (const l of lines) expect(l, l).toMatch(/^[A-ZÀ-Ý0-9"]/);
  });

  it("matches the file the Android app checks its words against", () => {
    const path = join(import.meta.dirname, "../../android/app/src/test/resources/copy.json");
    const c = contract();
    if (process.env.UPDATE_CONTRACT) writeFileSync(path, `${JSON.stringify(c, null, 2)}\n`);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(JSON.parse(JSON.stringify(c)));
  });
});
