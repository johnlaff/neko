import { describe, expect, it } from "vitest";
import {
  type BankCardLine,
  type BankMovement,
  buildQueue,
  type CardConfig,
  ceilingMark,
  cents,
  isFreeDiario,
  isOnlyForecast,
  lastWeekSpend,
  localDate,
  matchMovements,
  monthsSince,
  project,
  type QueueInput,
  realDiario,
  type SpendInput,
  suggestDaily,
  usedPercent,
  variableSpend,
} from "../src/index.ts";
import { cell, item, ledger } from "./builders.ts";

const d = localDate;
const visa: CardConfig = { name: "Visa", closingDay: 3, dueDay: 10, closingEstimated: false };
const today = d("2026-10-20");
const forecast = (amount: number) => cell(amount, [item(amount, "Previsto", null)]);

const mov = (date: string, amount: number, description: string, account = "cc"): BankMovement => ({
  date: d(date),
  amount: cents(amount),
  description,
  account,
  id: `${date}-${amount}`,
});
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

const spendInput = (over: Partial<SpendInput> = {}): SpendInput => ({
  ledger: ledger("2026-07-01", 184, 0),
  today,
  movements: [],
  lines: [],
  othersCards: ["Lia"],
  savingsAccounts: new Set(),
  savedOrigins: new Set(),
  ...over,
});

describe("Diário cells", () => {
  it("tells a free Diário, Neko's forecast, and what was really spent", () => {
    expect(isFreeDiario(cell())).toBe(true);
    expect(isFreeDiario(forecast(4500))).toBe(false);
    expect(isOnlyForecast(forecast(4500))).toBe(true);
    expect(
      isOnlyForecast(cell(5700, [item(4500, "Previsto", null), item(1200, "Café", null)])),
    ).toBe(false);
    expect(realDiario(cell(5700, [item(4500, "Previsto", null), item(1200, "Café", null)]))).toBe(
      1200,
    );
  });

  it("never matches a bank movement to a forecast", () => {
    const days = ledger("2026-10-01", 31, 0, { "2026-10-15": { diario: forecast(4500) } });
    const m = matchMovements(days, [mov("2026-10-15", -4500, "PIX PADARIA")], today);
    expect(m.unmatched).toHaveLength(1);
  });
});

describe("variableSpend", () => {
  it("counts the owner's card purchases at full value and the Pix nothing planned", () => {
    const days = ledger("2026-07-01", 184, 0, {
      "2026-10-05": { saida: cell(30000, [item(30000, "Aluguel", "contas")]) },
    });
    const spend = variableSpend(
      spendInput({
        ledger: days,
        lines: [
          buy("2026-10-02", 5000),
          // 3 parcels of R$ 100: the purchase is R$ 300.
          buy("2026-10-03", 10000, { installment: 1, installments: 3 }),
          // A later parcel of an older purchase: already counted when it was made.
          buy("2026-10-03", 2000, { installment: 2, installments: 5 }),
          buy("2026-10-04", 9000, { card: "Lia" }),
          buy("2026-10-06", -120000, { description: "PAGAMENTO RECEBIDO" }),
          buy("2026-10-07", -1000, { description: "ESTORNO LOJA" }),
          buy("2026-09-30", 7000),
        ],
        movements: [
          mov("2026-10-05", -30000, "PIX ALUGUEL"),
          mov("2026-10-08", -2500, "PIX PADARIA"),
          mov("2026-10-09", 500000, "SALARIO"),
          mov("2026-10-10", -40000, "PAGAMENTO FATURA"),
          mov("2026-10-11", -10000, "APLICACAO", "reserva"),
          mov("2026-10-12", -8000, "PIX POUPANCA"),
        ],
        savingsAccounts: new Set(["reserva"]),
        savedOrigins: new Set(["pix poupanca"]),
      }),
      d("2026-10-01"),
      d("2026-10-20"),
    );
    expect(spend).toEqual({ cards: 5000 + 30000 - 1000, pix: 2500, total: 36500 });
  });

  it("adds up the last whole week, Sunday to Saturday, and the one before, without others' purchases", () => {
    // Sunday 15/11: last week is 08/11 to 14/11, the one before 01/11 to 07/11.
    const input = spendInput({
      today: d("2026-11-15"),
      lines: [
        buy("2026-10-20", 1000),
        buy("2026-11-02", 4000),
        buy("2026-11-08", 5000),
        buy("2026-11-14", 2500),
        // Today's purchase belongs to the new week.
        buy("2026-11-15", 9900),
        // Marked as the brother's: he pays it back.
        buy("2026-11-10", 7000, { description: "ACADEMIA" }),
      ],
      movements: [
        mov("2026-10-20", 500000, "SALARIO"),
        mov("2026-11-09", -1500, "PIX PADARIA"),
        mov("2026-11-03", -500, "PIX CAFE"),
      ],
    });
    const marks = [{ key: "visa|academia|7000|2026-11-10", person: "Irmão" }];
    expect(lastWeekSpend(input, marks)).toEqual({
      from: "2026-11-08",
      to: "2026-11-14",
      total: 5000 + 2500 + 1500,
      previous: 4000 + 500,
    });
    // Any day of the week looks back at the same closed week.
    expect(lastWeekSpend({ ...input, today: d("2026-11-21") }, marks)?.from).toBe("2026-11-08");
  });

  it("says nothing of a week the bank does not cover", () => {
    const recent = spendInput({
      today: d("2026-11-15"),
      lines: [buy("2026-11-04", 4000)],
      movements: [mov("2026-11-04", -500, "PIX CAFE")],
    });
    // The week before last is only partly there: no comparison.
    expect(lastWeekSpend(recent)).toMatchObject({ total: 0, previous: null });
    const newer = spendInput({
      today: d("2026-11-15"),
      lines: [buy("2026-11-10", 4000)],
      movements: [],
    });
    expect(lastWeekSpend(newer)).toBeNull();
  });

  it("suggests a day's value from the last 90 days, rounded up to reais", () => {
    const s = suggestDaily(
      spendInput({
        lines: [buy("2026-07-25", 100000), buy("2026-10-19", 1000)],
        movements: [mov("2026-06-01", -1000, "PIX"), mov("2026-09-01", -350000, "PIX MERCADO")],
      }),
    );
    // Cards start on 25/07, so the window does too: 87 days, R$ 4.510 in all.
    expect(s).toMatchObject({ from: "2026-07-25", days: 87, cards: 101000, pix: 350000 });
    expect(s?.perDay).toBe(5200);
  });

  it("does not guess from less than four weeks of bank data", () => {
    expect(
      suggestDaily(
        spendInput({ lines: [buy("2026-10-01", 1000)], movements: [mov("2026-10-01", -1, "X")] }),
      ),
    ).toBeNull();
  });

  it("counts calendar months for the review", () => {
    expect(monthsSince(d("2026-10-09"), d("2027-01-08"))).toBe(2);
    expect(monthsSince(d("2026-10-09"), d("2027-01-09"))).toBe(3);
  });
});

const queue = (over: Partial<QueueInput>) =>
  buildQueue({
    ledger: ledger("2026-10-01", 92, 0),
    cards: [visa],
    today,
    since: d("2026-09-10"),
    movements: [],
    lines: [],
    closed: [],
    othersCards: [],
    accounts: [{ id: "cc", label: "Banco A", use: "corrente" }],
    savedOrigins: new Set(),
    decided: new Set(),
    ...over,
  });

describe("Para lançar: the Diário previsto", () => {
  it("takes the forecast off the days that passed, except one with a Pix still to launch", () => {
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-17": { diario: forecast(4500) },
      "2026-10-18": { diario: forecast(4500) },
      "2026-10-19": { diario: forecast(4500) },
      "2026-10-20": { diario: forecast(4500) },
    });
    const items = queue({ ledger: days, movements: [mov("2026-10-18", -2000, "PIX FEIRA")] });
    expect(items.map((i) => [i.kind, i.date])).toEqual([
      ["previsto", "2026-10-17"],
      ["diario", "2026-10-18"],
    ]);
    expect(items[0]?.options[0]?.draft).toEqual({
      type: "forecast",
      value: 0,
      days: ["2026-10-17", "2026-10-19"],
    });
  });

  it("offers the forecast for empty days ahead, like a new year tab, only while it is on", () => {
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-20": { diario: forecast(4500) },
      "2026-10-22": { diario: cell(1000, [item(1000, "Café", null)]) },
    });
    expect(queue({ ledger: days })).toEqual([]);
    const [fill] = queue({ ledger: days, forecast: cents(4500) });
    expect(fill?.key).toBe("previsto:preencher:4500:2026-10-21:2026-12-31:71");
    expect(fill?.options[0]?.draft).toMatchObject({ type: "forecast", value: 4500 });
  });
});

describe("Ainda cabem with the Diário previsto", () => {
  const settings = {
    dailyForecast: cents(5000),
    usualCard: null,
    cycleBudget: null,
    cards: [visa],
    othersCards: [],
  };

  it("follows the month: what still fits of the Diário, with the pace marked and what it gives a day", () => {
    const p = project(ledger("2026-10-01", 92, 0), today, {
      ...settings,
      previsto: { value: cents(5000), spent: cents(113000) },
    });
    expect(p.canSpend).toMatchObject({
      mode: "month",
      card: "Visa",
      budget: 155000,
      accumulated: 113000,
      left: 42000,
      daysLeft: 12,
      closing: "2026-10-31",
      paceExpected: 95000,
      paceGap: -18000,
      daysBehind: 4,
    });
    // R$ 420 for the 12 days left, today included: what is still left of the month gives this a day.
    // The Diário itself stays R$ 50,00: Neko never writes another value over it.
    expect(p.canSpend).toMatchObject({ perDay: 3500, usedPercent: 72 });
  });

  it("keeps the card's cycle when the Diário previsto is off", () => {
    const p = project(ledger("2026-10-01", 92, 0), today, settings);
    expect(p.canSpend).toMatchObject({ mode: "cycle", daysBehind: 0 });
  });

  it("with a ceiling and the bank, weighs next month's bills on all the owner's cards", () => {
    const p = project(ledger("2026-10-01", 92, 0), today, {
      ...settings,
      cycleBudget: cents(310000),
      cardsSpent: cents(200000),
    });
    expect(p.canSpend).toMatchObject({
      mode: "cards",
      budget: 310000,
      budgetSource: "configured",
      accumulated: 200000,
      daysLeft: 12,
      closing: "2026-10-31",
      due: "2026-11-30",
      paceExpected: 200000,
      paceGap: 0,
      overBy: 0,
      left: 110000,
      used: 50,
    });
  });

  it("counts the month's unplanned Pix with the bills under the same ceiling", () => {
    const p = project(ledger("2026-10-01", 92, 0), today, {
      ...settings,
      cycleBudget: cents(360000),
      cardsSpent: cents(200000),
      pixSpent: cents(95000),
    });
    expect(p.canSpend).toMatchObject({
      mode: "cards",
      budget: 360000,
      accumulated: 295000,
      bills: 200000,
      pix: 95000,
      left: 65000,
      used: 75,
    });
  });

  it("marks 50, 75 and 100% of the ceiling, and nothing left past it", () => {
    expect(
      [0, 49_99, 50_00, 74_99, 75_00, 99_99, 100_00, 130_00].map((s) =>
        ceilingMark(cents(s), cents(100_00)),
      ),
    ).toEqual([0, 0, 50, 50, 75, 75, 100, 100]);
    // A ceiling of zero with nothing spent is not reached.
    expect([0, 1].map((s) => ceilingMark(cents(s), cents(0)))).toEqual([0, 100]);
    const p = project(ledger("2026-10-01", 92, 0), today, {
      ...settings,
      cycleBudget: cents(310000),
      cardsSpent: cents(330000),
    });
    expect(p.canSpend).toMatchObject({ left: 0, overBy: 20000, used: 100, perDay: 0 });
  });

  it("says how much of the budget is used without rounding past what the top says", () => {
    expect(
      [
        [-20_00, 100_00],
        [0, 100_00],
        // Not 75% before the top turns amber, not 100% while something still fits.
        [74_99, 100_00],
        [99_99, 100_00],
        [100_00, 100_00],
        // Past it, never "100%": over by a cent is already over.
        [100_01, 100_00],
        [290_000, 250_000],
        [10_00, 0],
      ].map(([s = 0, b = 0]) => usedPercent(cents(s), cents(b))),
    ).toEqual([0, 0, 74, 99, 100, 101, 116, null]);
  });

  it("keeps the usual card's cycle for the ceiling without a bank", () => {
    const p = project(ledger("2026-10-01", 92, 0), today, {
      ...settings,
      cycleBudget: cents(310000),
      cardsSpent: null,
    });
    expect(p.canSpend).toMatchObject({ mode: "cycle", budget: 310000 });
  });

  it("does not count the forecast as today's logging", () => {
    const days = ledger("2026-10-01", 92, 0, { "2026-10-20": { diario: forecast(4500) } });
    expect(project(days, today, settings).todayLogged).toBe(false);
  });
});
