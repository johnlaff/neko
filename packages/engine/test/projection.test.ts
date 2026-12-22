import { describe, expect, it } from "vitest";
import {
  type CardConfig,
  cents,
  findReimbursed,
  groupUpcomingByDay,
  historyDelta,
  inferDailyForecast,
  localDate,
  project,
  type Settings,
  simulatePurchase,
} from "../src/index.ts";
import { cell, item, ledger } from "./builders.ts";

const visa: CardConfig = { name: "Visa", closingDay: 3, dueDay: 10, closingEstimated: false };
const verde: CardConfig = { name: "Verde", closingDay: 3, dueDay: 10, closingEstimated: false };
const settings = (over: Partial<Settings> = {}): Settings => ({
  dailyForecast: cents(100_00),
  usualCard: "Visa",
  cycleBudget: null,
  cards: [visa],
  othersCards: [],
  ...over,
});

// Oct 1 → Dec 31 2026, R$ 10k on Oct 1, Visa bill of R$ 450 due Nov 10 already on the sheet.
const base = () =>
  ledger("2026-10-01", 92, 10_000_00, {
    "2026-11-10": { saida: cell(450_00, [item(450_00, "Visa")]) },
  });

describe("credit mode projection", () => {
  const today = localDate("2026-10-20");
  const p = project(base(), today, settings());

  it("shows the usual card's open bill as the sheet holds it, with no diário added", () => {
    expect(p.cards[0]).toMatchObject({ onSheet: 450_00, closesInDays: 15 });
  });

  it("says how long a purchase today takes to be paid and the card's best day to buy", () => {
    // Visa closes on the 3rd, due on the 10th: bought Oct 20, paid Nov 10 = 21 days.
    expect(p.cards[0]).toMatchObject({ payInDays: 21, bestDay: 4, bestDate: "2026-11-04" });
    // Bought the day after closing, it waits for the next bill: Nov 4 → Dec 10 = 36 days.
    const after = project(base(), localDate("2026-11-04"), settings());
    expect(after.cards[0]).toMatchObject({ payInDays: 36, bestDate: "2026-12-04" });
  });

  it("says what still fits in the cycle, how much of it is used and what that gives a day", () => {
    // Cycle Oct 3 → Nov 3 = 31 days × R$ 100 = R$ 3.100; minus R$ 450 on the bill → R$ 2.650.
    // 450 / 3.100 = 14,5%, and R$ 2.650 over the 15 days left = R$ 176,66 a day.
    expect(p.canSpend).toMatchObject({
      budget: 3100_00,
      accumulated: 450_00,
      daysLeft: 15,
      left: 2650_00,
      usedPercent: 14,
      perDay: 176_66,
    });
  });

  it("says when the cycle's closing day is only estimated, so Hoje marks the date", () => {
    expect(p.canSpend?.closingEstimated).toBe(false);
    const guessed = settings({ cards: [{ ...visa, closingEstimated: true }] });
    expect(project(base(), today, guessed).canSpend?.closingEstimated).toBe(true);
  });

  it("tells whether today's diário is already logged", () => {
    expect(p.todayLogged).toBe(false);
    const l = ledger("2026-10-01", 92, 10_000_00, { "2026-10-20": { diario: cell(42_00) } });
    expect(project(l, today, settings()).todayLogged).toBe(true);
  });

  it("ends each month on the sheet's balance", () => {
    expect(p.months.find((m) => m.month === 11)?.endSheet).toBe(9550_00);
    expect(p.months.find((m) => m.month === 12)?.endSheet).toBe(9550_00);
  });

  it("gives each month's result (the method's performance) from the sheet's balances", () => {
    expect(p.months.map((m) => m.result)).toEqual([0, -450_00, 0]);
  });

  it("separates what the month saved from what it cost, as the method's Economia does", () => {
    // Nov: R$ 5.000 in; R$ 1.200 out, of which R$ 300 under "Reserva:" and R$ 200 under
    // "RESERVA DE EMERGÊNCIA"; R$ 150 of diário. A pension under "Investimento:" is a cost.
    const l = ledger("2026-10-01", 92, 10_000_00, {
      "2026-11-05": { entrada: cell(5000_00, [item(5000_00, "Salário", null)]) },
      "2026-11-06": {
        saida: cell(1200_00, [
          item(300_00, "Poupança", "reserva"),
          item(200_00, "Tesouro Selic", "reserva de emergencia"),
          item(200_00, "Previdência", "investimento"),
          item(500_00, "Visa"),
        ]),
        diario: cell(150_00),
      },
    });
    const nov = project(l, today, settings()).months.find((m) => m.month === 11);
    expect(nov).toMatchObject({ saved: 500_00, savedShare: 10, livingCost: 850_00 });
    // No income, no share: a ratio over nothing says nothing.
    const dec = project(l, today, settings()).months.find((m) => m.month === 12);
    expect(dec).toMatchObject({ saved: 0, savedShare: null, livingCost: 0 });
    // The Economia tab of the year, and the reserve once a month has closed.
    const all = project(l, today, settings());
    // Every line is still ahead of today: nothing has come in or been kept yet.
    expect(all.years).toEqual([{ year: 2026, entrada: 0, saved: 0, savedShare: null }]);
    expect(all.reserve).toBeNull();
    const december = project(l, localDate("2026-12-10"), settings());
    expect(december.years).toEqual([
      { year: 2026, entrada: 5000_00, saved: 500_00, savedShare: 10 },
    ]);
    expect(december.reserve).toMatchObject({ cost: 850_00, kept: 500_00 });
    // On the 5th the deposits of the 6th are only planned: the month still shows them, the
    // reserve does not count them yet.
    const fifth = project(l, localDate("2026-11-05"), settings());
    expect(fifth.months.find((m) => m.month === 11)).toMatchObject({
      saved: 500_00,
      savedToDate: 0,
    });
    expect(fifth.years).toEqual([{ year: 2026, entrada: 5000_00, saved: 0, savedShare: 0 }]);
  });

  it("gives each month's real diário médio: the diário and your card bills, per day", () => {
    // Oct: R$ 310 of diário on the 5th, R$ 62 of it a Previsto line; the Visa bill of R$ 620 due
    // on the 10th, and the partner's card, which is not yours. Nov: only a planned diário.
    const l = ledger("2026-10-01", 92, 10_000_00, {
      "2026-10-05": {
        diario: cell(310_00, [item(248_00, "Mercado", null), item(62_00, "Previsto", null)]),
      },
      "2026-10-10": { saida: cell(1020_00, [item(620_00, "Visa"), item(400_00, "Azul")]) },
      "2026-11-20": { diario: cell(90_00) },
    });
    const at = (d: string) =>
      project(l, localDate(d), settings({ othersCards: ["Azul"] })).months.map(
        (m) => m.dailyAverage,
      );
    // Closed, October is 248 + 620 over its 31 days; on the 20th the diário so far counts over
    // the 20 days gone, the month's bills over the whole month. A month ahead has none yet.
    expect(at("2026-11-02")[0]).toBe(28_00);
    expect(at("2026-10-20")).toEqual([12_40 + 20_00, null, null]);
    expect(at("2026-11-02")[1]).toBe(0);
  });

  it("leaves what is paid back and a card someone else pays out of the cost of living", () => {
    // Nov: R$ 5.000 of salary. A car installment someone pays back the same day (R$ 1.000 in and
    // out), the partner's card paid back by her (R$ 800), and the partner's other card that she
    // did not pay back this month (R$ 300). Own spending: rent R$ 1.500 and the Visa R$ 2.000.
    const l = ledger("2026-10-01", 92, 10_000_00, {
      "2026-11-05": {
        entrada: cell(6000_00, [item(5000_00, "Salário", null), item(1000_00, "Carro 3/36", null)]),
        saida: cell(1000_00, [item(1000_00, "Carro 3/36", null)]),
      },
      "2026-11-10": {
        saida: cell(4600_00, [
          item(1500_00, "Aluguel", "contas"),
          item(2000_00, "Visa"),
          item(800_00, "Verde"),
          item(300_00, "Azul"),
        ]),
      },
      "2026-11-12": { entrada: cell(800_00, [item(800_00, "Ana", null)]) },
    });
    const nov = project(
      l,
      today,
      settings({ cards: [visa, verde], othersCards: ["Azul"] }),
    ).months.find((m) => m.month === 11);
    // What it cost you: rent and your card. What your income already pays: also the other card
    // nobody paid back. What came in for you: the salary.
    expect(nov).toMatchObject({ livingCost: 3500_00, committed: 3800_00, ownIncome: 5000_00 });
  });

  it("money someone sends for the card they use is not income, sent ahead, on the due day or late", () => {
    // Her card's bill of R$ 900 is paid back R$ 400 ahead and R$ 500 on the due day; October's
    // payback of R$ 300 came late, on 3 November.
    const l = ledger("2026-10-01", 92, 10_000_00, {
      "2026-11-03": {
        entrada: cell(700_00, [item(400_00, "Azul", null), item(300_00, "Azul atrasado", null)]),
      },
      "2026-11-05": { entrada: cell(5000_00, [item(5000_00, "Salário", null)]) },
      "2026-11-12": {
        entrada: cell(500_00, [item(500_00, "Azul", null)]),
        saida: cell(900_00, [item(900_00, "Azul")]),
      },
    });
    const nov = project(l, today, settings({ cards: [visa], othersCards: ["Azul"] })).months.find(
      (m) => m.month === 11,
    );
    expect(nov).toMatchObject({ ownIncome: 5000_00 });
  });

  it("counts what was kept over the owner's own income: paybacks of a card or a purchase are not his", () => {
    // Salary R$ 5.000 and R$ 500 kept. Her card is paid back R$ 900 and her part of a purchase
    // on his card R$ 600: 10% of his income, not 7% of everything that came in (the method takes
    // paybacks off before it counts what was kept).
    const l = ledger("2026-10-01", 92, 10_000_00, {
      "2026-11-05": {
        entrada: cell(5000_00, [item(5000_00, "Salário", null)]),
        saida: cell(500_00, [item(500_00, "Reserva", "reserva")]),
      },
      "2026-11-12": {
        entrada: cell(1500_00, [item(900_00, "Azul", null), item(600_00, "Estudio Ana", null)]),
        saida: cell(900_00, [item(900_00, "Azul")]),
      },
    });
    const all = project(
      l,
      localDate("2026-11-30"),
      settings({ cards: [visa], othersCards: ["Azul"], people: ["Ana"] }),
    );
    const nov = all.months.find((m) => m.month === 11);
    expect(nov).toMatchObject({ ownIncome: 5000_00, saved: 500_00, savedShare: 10 });
    expect(all.years).toEqual([{ year: 2026, entrada: 5000_00, saved: 500_00, savedShare: 10 }]);
  });

  it("a resgate, an Entrada under Reserva:, takes back from what was kept", () => {
    // R$ 500 kept on the 6th, R$ 200 drawn back on the 20th: the month kept R$ 300, and the
    // money drawn back is not a cost of living.
    const l = ledger("2026-10-01", 92, 10_000_00, {
      "2026-11-05": { entrada: cell(5000_00, [item(5000_00, "Salário", null)]) },
      "2026-11-06": {
        saida: cell(500_00, [item(500_00, "Poupança", "reserva")]),
        diario: cell(150_00),
      },
      "2026-11-20": { entrada: cell(200_00, [item(200_00, "Poupança", "reserva")]) },
    });
    const december = project(l, localDate("2026-12-10"), settings());
    expect(december.months.find((m) => m.month === 11)).toMatchObject({
      saved: 300_00,
      savedToDate: 300_00,
      livingCost: 150_00,
    });
    expect(december.reserve).toMatchObject({ kept: 300_00 });
  });

  it("a configured cycle budget wins over diário × days", () => {
    expect(project(base(), today, settings({ cycleBudget: cents(2000_00) })).canSpend?.left).toBe(
      1550_00,
    );
  });

  it("picks the card with the largest past bills when none is chosen, ignoring reimbursed ones", () => {
    const l = ledger("2026-09-01", 122, 0, {
      "2026-09-10": {
        saida: cell(3000_00, [item(1000_00, "Visa"), item(2000_00, "Verde")]),
        entrada: cell(2000_00, [item(2000_00, "Reembolso Verde", null)]),
      },
    });
    const p2 = project(l, today, settings({ usualCard: null, cards: [visa, verde] }));
    expect(p2.cards.find((c) => c.usual)?.card.name).toBe("Visa");
  });

  it("leaves cards someone else pays out of the pace and the usual-card choice", () => {
    const l = ledger("2026-07-01", 153, 0, {
      "2026-07-10": { saida: cell(4000_00, [item(1000_00, "Visa"), item(3000_00, "Verde")]) },
    });
    const s = settings({
      usualCard: null,
      dailyForecast: null,
      cards: [visa, verde],
      othersCards: ["verde"],
    });
    const p3 = project(l, today, s);
    expect(p3.cards.find((c) => c.usual)?.card.name).toBe("Visa");
    expect(p3.cards.find((c) => c.card.name === "Verde")?.others).toBe(true);
    expect(p3.dailyForecast).toBe(11_00); // 1000 / 92 days → 10.87 → 11
  });
});

describe("inferred diário", () => {
  it("averages card and diário spending over the last 3 full months, rounded up to reais", () => {
    const l = ledger("2026-07-01", 92, 0, {
      "2026-07-10": { saida: cell(3000_00, [item(3000_00, "Visa")]) },
      "2026-08-10": { saida: cell(3000_00, [item(3000_00, "Visa"), item(0, "Itau")]) },
      "2026-09-10": {
        saida: cell(3200_00, [item(3000_00, "Visa"), item(200_00, "Luz", "contas")]),
      },
    });
    // 9000 / 92 days = 97.83 → 98
    expect(inferDailyForecast(l, localDate("2026-10-04"))).toBe(98_00);
  });
});

describe("reimbursed cards", () => {
  it("matches an Entrada of the same amount within 15 days, not only the same day", () => {
    const l = ledger("2026-09-01", 30, 0, {
      "2026-09-12": { saida: cell(500_00, [item(300_00, "Visa"), item(200_00, "Verde")]) },
      "2026-09-20": { entrada: cell(200_00, [item(200_00, "Pix Verde", null)]) },
    });
    const r = findReimbursed(l);
    expect([...r].map((i) => i.description)).toEqual(["Verde"]);
  });
  it("honors a #reembolso tag", () => {
    const l = ledger("2026-09-01", 30, 0, {
      "2026-09-12": { saida: cell(200_00, [item(200_00, "Verde #reembolso:Verde")]) },
    });
    expect(findReimbursed(l).size).toBe(1);
  });
});

describe("cycle pace, purchase simulation and bill history", () => {
  const today = localDate("2026-10-20");
  const l = ledger("2026-08-01", 153, 10_000_00, {
    "2026-09-10": { saida: cell(700_00, [item(700_00, "Visa")]) },
    "2026-10-10": { saida: cell(800_00, [item(800_00, "Visa")]) },
    "2026-11-10": { saida: cell(450_00, [item(450_00, "Visa")]) },
  });
  const p = project(l, today, settings());

  it("says how much of the cycle budget the pace allows up to today", () => {
    // Cycle Oct 3 → Nov 3 = 31 days; Oct 4 → Oct 20 = 17 days in, so 17/31 of R$ 3.100.
    expect(p.canSpend).toMatchObject({
      cycleDays: 31,
      paceExpected: 1700_00,
      paceGap: 1250_00,
      overBy: 0,
      due: "2026-11-10",
    });
  });

  it("simulates a purchase today on the usual card", () => {
    const cs = p.canSpend;
    if (!cs) throw new Error("no canSpend");
    // 3.100 − 450 − 300: what is left of the plan, not spread over the 15 days.
    expect(simulatePurchase(cs, cents(300_00))).toEqual({ remaining: 2350_00, due: "2026-11-10" });
  });

  it("lists past bills of the usual card, oldest first, without the open one", () => {
    expect(p.history.map((h) => [h.due, h.amount])).toEqual([
      ["2026-08-10", 0],
      ["2026-09-10", 700_00],
      ["2026-10-10", 800_00],
    ]);
    // The empty August bill is left out of the mean.
    expect(p.historyAverage).toBe(750_00);
    // Open Nov bill: R$ 450 on the sheet, against a R$ 750 average.
    expect(p.openVsAverage).toBe(-300_00);
  });
});

describe("history delta", () => {
  it("reports how the month-end moved, or null with a single reading", () => {
    expect(historyDelta([{ monthEndProjected: cents(100_00) }])).toBeNull();
    expect(
      historyDelta([{ monthEndProjected: cents(100_00) }, { monthEndProjected: cents(70_00) }]),
    ).toBe(-30_00);
  });
});

describe("upcoming", () => {
  it("leaves out a bill paid back the same day by an income of the same name and amount", () => {
    const l = ledger("2026-10-01", 40, 5_000_00, {
      "2026-10-07": {
        saida: cell(964_37, [
          item(890_37, "Financiamento Carro 7/48", "contas"),
          item(74_00, "Vivo", "contas"),
        ]),
        entrada: cell(890_37, [item(890_37, "Financiamento carro 7/48", null)]),
      },
    });
    const p = project(l, localDate("2026-10-05"), settings());
    expect(p.upcoming.map((u) => [u.description, u.kind])).toEqual([["Vivo", "bill"]]);
  });
});

describe("upcoming without detail", () => {
  it("lists what a cell holds beyond its note lines, so the days add up to the sheet", () => {
    const l = ledger("2026-10-01", 40, 5_000_00, {
      "2026-10-06": { saida: cell(300_00, [item(74_00, "Vivo", "contas")]) },
      "2026-10-07": { entrada: cell(200_00) },
    });
    const p = project(l, localDate("2026-10-05"), settings());
    expect(p.upcoming.map((u) => [u.date, u.description, u.amount, u.kind])).toEqual([
      ["2026-10-06", "Vivo", 74_00, "bill"],
      ["2026-10-06", "Sem detalhe", 226_00, "bill"],
      ["2026-10-07", "Sem detalhe", 200_00, "income"],
    ]);
  });
});

describe("upcoming by day", () => {
  it("groups items by date in order and nets each day, income positive", () => {
    const d1 = localDate("2026-10-05");
    const d2 = localDate("2026-10-07");
    const days = groupUpcomingByDay([
      { date: d1, description: "Vivo", amount: cents(64_90), kind: "bill" },
      { date: d1, description: "Ajuste", amount: cents(10_00), kind: "income" },
      { date: d2, description: "Carro", amount: cents(890_37), kind: "bill" },
      { date: d2, description: "Carro", amount: cents(890_37), kind: "income" },
    ]);
    expect(days.map((d) => [d.date, d.items.length, d.net])).toEqual([
      [d1, 2, -54_90],
      [d2, 2, 0],
    ]);
  });
});

describe("bills by month, all cards", () => {
  // Visa closes on the 3rd and is due on the 10th; Verde closes on the 25th, due on the 2nd.
  const verdeLate: CardConfig = {
    name: "Verde",
    closingDay: 25,
    dueDay: 2,
    closingEstimated: true,
  };
  const today = localDate("2026-10-20");
  const l = ledger("2026-03-01", 300, 10_000_00, {
    "2026-03-10": { saida: cell(100_00, [item(100_00, "Visa")]) },
    "2026-04-10": { saida: cell(200_00, [item(200_00, "Visa")]) },
    "2026-09-10": { saida: cell(700_00, [item(700_00, "Visa")]) },
    "2026-10-02": { saida: cell(50_00, [item(50_00, "Verde")]) },
    "2026-10-10": { saida: cell(800_00, [item(800_00, "Visa")]) },
    "2026-11-02": { saida: cell(60_00, [item(60_00, "Verde")]) },
    "2026-11-10": { saida: cell(450_00, [item(450_00, "Visa")]) },
    "2026-12-10": { saida: cell(90_00, [item(90_00, "Visa")]) },
  });
  const p = project(l, today, settings({ cards: [visa, verdeLate] }));

  it("adds up every card due in each month, five months back up to the last one with a bill", () => {
    expect(p.invoices.map((m) => [m.month, m.total])).toEqual([
      ["2026-05", 0],
      ["2026-06", 0],
      ["2026-07", 0],
      ["2026-08", 0],
      ["2026-09", 700_00],
      ["2026-10", 850_00],
      ["2026-11", 510_00],
      ["2026-12", 90_00],
    ]);
  });

  it("says where each bill stands today, from the card's dates", () => {
    const oct = p.invoices.find((m) => m.month === "2026-10");
    expect(oct?.cards.map((c) => [c.card, c.state])).toEqual([
      ["Verde", "due"],
      ["Visa", "due"],
    ]);
    const nov = p.invoices.find((m) => m.month === "2026-11");
    // Verde closes on Oct 25 and Visa's cycle runs to Nov 3: both still take purchases.
    expect(nov?.cards).toMatchObject([
      { card: "Verde", state: "open", closesInDays: 6, closingEstimated: true, amount: 60_00 },
      { card: "Visa", state: "open", closesInDays: 15, amount: 450_00 },
    ]);
    const dec = p.invoices.find((m) => m.month === "2026-12");
    expect(dec?.cards.map((c) => [c.card, c.state])).toEqual([["Visa", "future"]]);
  });

  it("says the day the sheet has a bill's money coming back", () => {
    const paid = ledger("2026-08-01", 150, 10_000_00, {
      "2026-10-02": { saida: cell(50_00, [item(50_00, "Verde #reembolso:Lia")]) },
      "2026-11-02": { saida: cell(60_00, [item(60_00, "Verde")]) },
      "2026-11-10": { saida: cell(450_00, [item(450_00, "Visa")]) },
      "2026-11-12": { entrada: cell(60_00, [item(60_00, "Verde Lia", null)]) },
    });
    const { invoices } = project(paid, today, settings({ cards: [visa, verdeLate] }));
    const of = (month: string) => invoices.find((m) => m.month === month)?.cards;
    expect(of("2026-11")).toMatchObject([
      { card: "Verde", reimbursed: true, payback: "2026-11-12" },
      { card: "Visa", reimbursed: false, payback: null },
    ]);
    // Only a tag says it: nobody knows the day.
    expect(of("2026-10")).toMatchObject([{ card: "Verde", reimbursed: true, payback: null }]);
  });

  it("opens on the month of the next bill to pay and averages the months before today's", () => {
    expect(p.invoiceMonth).toBe("2026-11");
    // September only: April is out of the window and the empty months are left out.
    expect(p.invoicesAverage).toBe(700_00);
  });

  it("finds a bill already due where it was paid: late, or early, on another day", () => {
    const paid = ledger("2026-08-01", 120, 10_000_00, {
      "2026-09-04": { saida: cell(40_00, [item(40_00, "Verde")]) },
      // 14 days before Sep 10 and 17 after Aug 10: September's bill, paid early.
      "2026-08-27": { saida: cell(700_00, [item(700_00, "Visa")]) },
      "2026-10-10": { saida: cell(800_00, [item(800_00, "Visa")]) },
    });
    const q = project(paid, today, settings({ cards: [visa, verdeLate] }));
    const sep = q.invoices.find((m) => m.month === "2026-09");
    expect(sep?.cards.map((c) => [c.card, c.amount, c.state])).toEqual([
      ["Verde", 40_00, "due"],
      ["Visa", 700_00, "due"],
    ]);
    expect(q.invoices.find((m) => m.month === "2026-08")?.total).toBe(0);
    expect(q.invoices.find((m) => m.month === "2026-10")?.total).toBe(800_00);
  });

  it("marks a bill that closed and is not due yet", () => {
    const q = project(l, localDate("2026-11-05"), settings({ cards: [visa, verdeLate] }));
    const nov = q.invoices.find((m) => m.month === "2026-11");
    expect(nov?.cards.map((c) => [c.card, c.state])).toEqual([
      ["Verde", "due"],
      ["Visa", "closed"],
    ]);
    expect(q.invoiceMonth).toBe("2026-11");
  });
});
