import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  cents,
  type HealthIssue,
  type Insight,
  type Reserve,
  reserveSteps,
  type SaldoWaiting,
  savingStep,
  type Win,
} from "@neko/engine";
import { describe, expect, it } from "vitest";
import { winShareText, winText } from "../src/shared/wins.ts";
import { insightView, issueText } from "../src/web/Alerts.tsx";
import {
  bankSaid,
  bankText,
  billMove,
  closesIn,
  days,
  detailsLabel,
  hideMoneyIn,
  historyCount,
  jumpLabel,
  latestPurchases,
  merchantName,
  money,
  morePurchases,
  paybackFollows,
  purchasesText,
  readAtLabel,
  readDayLabel,
  relativeDay,
  roundMoney,
  shortDate,
  signed,
  stalledShort,
  stalledText,
  toCents,
  undoneText,
  unmatchedText,
  waitingText,
} from "../src/web/format.ts";
import {
  CARDS_COME_FROM,
  costLabel,
  dailySourceText,
  HABIT,
  HINTS,
  IDEAS,
  LEARN_INTRO,
  RESERVE,
  resultNote,
  saveStepText,
  stepHint,
  stepLine,
  stepsMeta,
  stepsRule,
  streakLabel,
  TOP_COLOUR,
  TOTALS,
} from "../src/web/learn.ts";
import { milestoneText } from "../src/web/Streak.tsx";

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

/**
 * Every sentence and label the site and the Android app both show, as the site says it: the
 * app's unit tests (CopyContractTest.kt) read this file and fail when a word differs, the same
 * way the category icons are kept equal. UPDATE_CONTRACT=1 rewrites it after a copy change.
 */
const contract = () => ({
  learn: {
    hints: HINTS,
    intro: LEARN_INTRO,
    cardsComeFrom: CARDS_COME_FROM,
    topColour: TOP_COLOUR,
    ideas: IDEAS,
    habit: HABIT,
    reserve: RESERVE,
    totals: TOTALS,
  },
  format: {
    money: [0, 1_234_56, 1_000_000_05, -7_50].map((c) => [c, money(c)]),
    signed: [
      [10_00, "+"],
      [-10_00, "−"],
      [0, "+"],
    ].map(([c, s]) => [c, s, signed(c as number, s as "+" | "−")]),
    shortDate: ["2026-10-13", "2027-01-01"].map((d) => [d, shortDate(d)]),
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
    // Banks Meu Pluggy stopped reading: one, and a few.
    stalled: [
      [{ label: "Inter", since: "2026-11-12" }],
      [
        { label: "Bradesco", since: "2026-11-09" },
        { label: "Inter", since: "2026-11-12" },
        { label: "Itaú", since: "2026-11-12" },
      ],
    ].map((b) => [b, stalledText(b)]),
    stalledShort: [
      [{ label: "Inter", since: "2026-11-12" }],
      [
        { label: "Inter", since: "2026-11-12" },
        { label: "Itaú", since: "2026-11-12" },
      ],
      [
        { label: "Bradesco", since: "2026-11-09" },
        { label: "Inter", since: "2026-11-12" },
        { label: "Itaú", since: "2026-11-12" },
      ],
    ].map((b) => [b, stalledShort(b)]),
    closesIn: [1, 2, 4].map((n) => [n, closesIn(n)]),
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
      "Nada aqui tem valor.",
    ].map((t) => [t, hideMoneyIn(t)]),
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
    // A bill's change on Para lançar: which way, what it is made of, and the row with the rest.
    billMove: [42_104, -2_000].map((c) => [c, billMove(c)]),
    purchases: [
      [17, 0, "2026-12-11", "2026-12-14"],
      [2, 1, "2026-10-03", "2026-10-03"],
      [3, 0, "2026-11-28", "2026-12-02"],
      [0, 1, "2026-10-05", "2026-10-05"],
      [1, 0, null, null],
    ].map(([buys, refunds, from, to]) => [
      buys,
      refunds,
      from,
      to,
      purchasesText({
        buys: buys as number,
        refunds: refunds as number,
        from: from as string | null,
        to: to as string | null,
      }),
    ]),
    latestPurchases: [
      [1, "2026-10-02"],
      [3, "2026-10-04"],
      [2, null],
    ].map(([n, to]) => [n, to, latestPurchases(n as number, to as string | null)]),
    detailsLabel: (
      [
        [0, ["2026-11-12"]],
        [0, ["2026-11-12", "2026-12-12"]],
        [1, ["2026-11-12"]],
        [2, []],
      ] as const
    ).map(([bank, days]) => [bank, days, detailsLabel(bank, days)]),
    unmatchedText: [
      ["2027-01-12", 331254, true],
      ["2026-11-12", 200000, false],
    ].map(([due, bill, other]) => [
      due,
      bill,
      other,
      unmatchedText(due as string, bill as number, other as boolean),
    ]),
    bankSaid: [[331254]].map(([bill]) => [bill, bankSaid(bill as number)]),
    paybackFollows: [[0], [30000]].map(([ahead]) => [ahead, paybackFollows(ahead as number)]),
    historyCount: [
      [1, 0],
      [3, 0],
      [0, 1],
      [2, 4],
    ].map(([launched, ignored]) => [launched, ignored, historyCount(launched, ignored)]),
    undoneText: [
      "Lançado: Fatura Cartão Azul, R$ 3.259,11",
      "Ignorado: Pix Feira do Bairro",
      "Lançado na planilha",
    ].map((said) => [said, undoneText(said)]),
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
    morePurchases: [
      [14, 3],
      [1, 3],
      [3, 0],
    ].map(([hidden, shown]) => [hidden, shown, morePurchases(hidden as number, shown as number)]),
  },
  labels: {
    streak: [
      [0, false],
      [1, false],
      [12, false],
      [12, true],
    ].map(([n, atRisk]) => [n, atRisk, streakLabel(n as number, atRisk as boolean)]),
    milestone: [7, 66, 500].map((m) => [m, milestoneText(m)]),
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
      return [s, kept, stepsMeta(s, kept), stepLine(s, kept), stepHint(s, kept), stepsRule(s)];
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
  insights: INSIGHTS.map((insight) => {
    const v = insightView(insight);
    return { insight, title: v?.title, detail: v?.detail };
  }),
  issues: ISSUES.map((issue) => ({ issue, ...issueText(issue) })),
  wins: WINS.map((win) => ({ win, text: winText(win), share: winShareText(win) })),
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
      c.learn.habit.done,
      ...Object.values(c.learn.totals),
      ...c.insights.flatMap((i) => [i.title ?? "", i.detail ?? ""]),
      ...c.issues.flatMap((i) => [i.title, i.detail]),
      ...c.wins.map((w) => w.text),
      ...c.labels.steps.flatMap(([, , meta, line, hint, rule]) => [
        meta,
        line,
        ...(hint ? [hint] : []),
        rule,
      ]),
      ...c.labels.saveStep.map(([, text]) => text ?? ""),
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
