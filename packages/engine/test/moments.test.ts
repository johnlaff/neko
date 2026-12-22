import { describe, expect, it } from "vitest";
import {
  type BankCardLine,
  type BankMovement,
  cents,
  closedSpend,
  dayCounts,
  goalReached,
  keptLately,
  localDate,
  type MonthView,
  monthBefore,
  monthClose,
  type Reserve,
  type SpendInput,
  yearRecap,
} from "../src/index.ts";
import { cell, item, ledger } from "./builders.ts";

const d = localDate;

/** An invented month: R$ 5.000 in, R$ 4.000 out, R$ 600 of it kept. */
const month = (year: number, m: number, extra: Partial<MonthView> = {}) =>
  ({
    year,
    month: m,
    entrada: cents(5000_00),
    saida: cents(3800_00),
    diario: cents(200_00),
    sobra: cents(1000_00),
    startBalance: cents(0),
    endSheet: cents(1000_00),
    result: cents(1000_00),
    outflows: [],
    days: [],
    saved: cents(600_00),
    savedShare: 12,
    ownIncome: cents(5000_00),
    livingCost: cents(3400_00),
    ...extra,
  }) as unknown as MonthView;
const card = (amount: number, others = false) => ({
  label: "Visa",
  amount: cents(amount),
  kind: "card",
  others,
});

describe("monthClose", () => {
  it("sums up a closed month: what came in, what left, the balance and the days below zero", () => {
    const days = [{ balance: cents(-1) }, { balance: cents(0) }, { balance: cents(1000_00) }];
    const m = month(2026, 9, { days: days as unknown as MonthView["days"] });
    expect(monthClose([m], 2026, 9)).toMatchObject({
      lastDay: 30,
      balance: 1000_00,
      entrada: 5000_00,
      saiu: 4000_00,
      redDays: 1,
      saved: 600_00,
      savedShare: 12,
      inRange: null,
      record: null,
    });
  });

  it("is never a story for a month that ended in the red, or one with no lines", () => {
    expect(monthClose([month(2026, 9, { endSheet: cents(-1) })], 2026, 9)).toBeNull();
    const empty = { entrada: cents(0), saida: cents(0), diario: cents(0) };
    expect(monthClose([month(2026, 8), month(2026, 9, empty)], 2026, 9)).toBeNull();
    expect(monthClose([month(2026, 8)], 2026, 9)).toBeNull();
  });

  it("counts the months of the year inside the method's 20 to 30%, both ends in", () => {
    const at = (y: number, m: number, savedShare: number | null) => month(y, m, { savedShare });
    const ms = [at(2025, 12, 25), at(2026, 7, 20), at(2026, 8, 31), at(2026, 9, 30)];
    expect(monthClose(ms, 2026, 7)?.inRange).toBe(1);
    expect(monthClose(ms, 2026, 8)?.inRange).toBeNull();
    expect(monthClose(ms, 2026, 9)?.inRange).toBe(2);
    expect(monthClose([at(2026, 9, 19)], 2026, 9)?.inRange).toBeNull();
    expect(monthClose([at(2026, 9, null)], 2026, 9)?.inRange).toBeNull();
  });

  it("calls the balance a record from the sixth month of history on, only when it beats all", () => {
    const ends = [100, 900, 300, 400, 500];
    const before = ends.map((e, i) => month(2026, i + 1, { endSheet: cents(e) }));
    const last = (e: number, ms = before) =>
      monthClose([...ms, month(2026, 6, { endSheet: cents(e) })], 2026, 6)?.record;
    expect(last(901)).toMatchObject({ before: { month: 2, balance: 900 } });
    expect(last(901)?.ends).toHaveLength(6);
    expect(last(900)).toBeNull();
    expect(last(901, before.slice(1))).toBeNull();
  });
});

describe("closedSpend", () => {
  const buy = (date: string, amount: number, over: Partial<BankCardLine> = {}): BankCardLine => ({
    card: "Visa",
    amount: cents(amount),
    billMonth: "2026-11",
    description: "LOJA",
    installment: null,
    installments: null,
    date: d(date),
    ...over,
  });
  const mov = (date: string, amount: number): BankMovement => ({
    date: d(date),
    amount: cents(amount),
    description: "Pix enviado Feira",
    account: "cc",
    id: `${date}${amount}`,
  });
  const input = (over: Partial<SpendInput> = {}): SpendInput => ({
    ledger: ledger("2026-07-01", 184, 0),
    today: d("2026-11-02"),
    movements: [mov("2026-08-01", -1_00), mov("2026-10-31", -50_00), mov("2026-11-01", -70_00)],
    lines: [
      buy("2026-08-01", 1_00, { billMonth: "2026-09" }),
      buy("2026-10-05", 300_00),
      buy("2026-10-06", 90_00, { card: "Lia" }),
      buy("2026-11-01", 25_00, { billMonth: "2026-12" }),
    ],
    othersCards: ["Lia"],
    savingsAccounts: new Set(),
    savedOrigins: new Set(),
    ...over,
  });

  it("takes the bills due in the month after and the closed month's own Pix", () => {
    expect(closedSpend(input())).toEqual({ month: "2026-10", bills: 300_00, pix: 50_00 });
  });

  it("says nothing when the bank began in the middle of those bills", () => {
    const late = input({ movements: [mov("2026-09-15", -1_00), mov("2026-10-31", -50_00)] });
    expect(closedSpend(late)).toBeNull();
    expect(closedSpend(input({ lines: [] }))).toBeNull();
  });

  it("crosses the year", () => {
    expect(monthBefore(d("2027-01-01"))).toEqual({ year: 2026, month: 12 });
    expect(monthBefore(d("2026-12-31"))).toEqual({ year: 2026, month: 11 });
  });
});

describe("goals of the reserve", () => {
  const reserve = (kept: number): Reserve => ({
    cost: cents(4000_00),
    costMonths: 3,
    min: cents(24_000_00),
    max: cents(48_000_00),
    kept: cents(kept),
    coveredTenths: 0,
  });

  it("tells each day of the last week that moved the reserve, less what was drawn back", () => {
    const at = (day: string, saida: number, entrada = 0) => ({
      [day]: {
        saida: cell(saida, [item(saida, "Caixinha", "reserva")]),
        entrada: cell(entrada, [item(entrada, "Caixinha", "reserva")]),
      },
    });
    const rows = ledger("2026-10-01", 31, 0, {
      ...at("2026-10-05", 100_00),
      ...at("2026-10-06", 300_00),
      ...at("2026-10-12", 500_00, 50_00),
      ...at("2026-10-13", 900_00),
    });
    expect(keptLately(rows, d("2026-10-12"))).toEqual([
      { date: "2026-10-06", amount: 300_00 },
      { date: "2026-10-12", amount: 450_00 },
    ]);
  });

  const one = (amount: number) => [{ date: d("2026-10-12"), amount: cents(amount) }];

  it("tells the day that crossed it, not the ones after", () => {
    const lately = [
      { date: d("2026-12-28"), amount: cents(300_00) },
      { date: d("2027-01-02"), amount: cents(50_00) },
    ];
    expect(goalReached(reserve(12_250_00), lately)?.on).toBe("2026-12-28");
    expect(goalReached(reserve(12_040_00), lately)?.on).toBe("2027-01-02");
  });

  it("tells the goal that the last savings crossed", () => {
    expect(goalReached(reserve(12_100_00), one(200_00))).toMatchObject({
      step: { months: 3 },
      index: 3,
      next: { months: 6 },
      missing: 11_900_00,
    });
    expect(goalReached(reserve(3_000_00), one(1_00))).toMatchObject({
      step: { months: null },
      index: 1,
    });
  });

  it("tells the highest when two were crossed, and nothing when none was", () => {
    expect(goalReached(reserve(12_000_00), one(11_000_00))?.step.months).toBe(3);
    expect(goalReached(reserve(12_200_00), one(200_00))).toBeNull();
    expect(goalReached(reserve(12_000_00), one(0))).toBeNull();
    expect(goalReached(reserve(12_000_00), one(-500_00))).toBeNull();
    expect(goalReached(reserve(48_000_00), one(1))).toMatchObject({ index: 5, next: null });
  });
});

describe("dayCounts", () => {
  const run = (from: number, n: number) =>
    Array.from({ length: n }, (_, i) => d(`2026-09-${String(from + i).padStart(2, "0")}`));

  it("counts each day once, edited or checked, in total and by month", () => {
    const c = dayCounts([...run(29, 2), d("2026-10-03")], [d("2026-10-03")], d("2026-10-04"), 2);
    expect(c).toEqual({
      total: 3,
      since: "2026-09-29",
      months: { "2026-09": 2, "2026-10": 1 },
      best: 2,
      mark: null,
    });
  });

  it("marks the 7th day for a week, whatever the gaps", () => {
    const days = [...run(1, 5), d("2026-09-20"), d("2026-09-25"), d("2026-09-26")];
    expect(dayCounts(days, [], d("2026-10-01"), 5).mark).toEqual({ days: 7, date: "2026-09-25" });
    expect(dayCounts(days, [], d("2026-10-02"), 5).mark).toBeNull();
    // A day still ahead does not count.
    expect(dayCounts(days, [], d("2026-09-24"), 5).mark).toBeNull();
  });

  it("is empty with no days", () => {
    expect(dayCounts([], [], d("2026-10-01"), 0)).toMatchObject({ total: 0, since: null });
  });
});

describe("yearRecap", () => {
  const year = [
    month(2025, 12),
    month(2026, 1, { outflows: [card(900_00)] as unknown as MonthView["outflows"] }),
    month(2026, 2, {
      sobra: cents(-200_00),
      outflows: [card(1500_00), card(5000_00, true)] as unknown as MonthView["outflows"],
    }),
    month(2026, 3, { sobra: cents(1200_00) }),
  ];

  it("adds the year up and finds the month with the most left over", () => {
    expect(yearRecap(year, 2026, cents(1000_00))).toMatchObject({
      entrada: 15_000_00,
      saiu: 12_000_00,
      sobra: 2000_00,
      bills: 2400_00,
      billsAverage: 1200_00,
      best: { month: 3 },
      under: { ceiling: 1000_00, months: [1, 3] },
      saved: 1800_00,
      savedShare: 12,
    });
  });

  it("has no best month when nothing was ever left, and no ceiling without one", () => {
    const flat = year.map((m) => ({ ...m, sobra: cents(0) }));
    expect(yearRecap(flat, 2026, null)).toMatchObject({ best: null, under: null });
  });

  it("does not tell a year with too few months", () => {
    expect(yearRecap(year, 2025, null)).toBeNull();
  });
});
