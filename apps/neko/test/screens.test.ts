import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type BankCardLine,
  cents,
  ownerKey,
  paceMonthly,
  simulateInstallments,
} from "@neko/engine";
import { describe, expect, it } from "vitest";
import {
  ajustesView,
  type InvoiceRow,
  invoicesView,
  monthsView,
  scenarioView,
  scenarioViews,
  simulateView,
} from "../src/shared/screens.ts";
import { type ProjectionResponse, UserSettings } from "../src/shared/types.ts";
import { cardLine } from "../src/web/faturas/text.ts";
import type { Env } from "../src/worker/env.ts";
import worker from "../src/worker/index.ts";

const fixture = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "e2e", "projection.json"), "utf8"),
) as ProjectionResponse;

type Cards = ProjectionResponse["projection"]["cards"];

/** The fixture's cards replaced, to try the screen's groupings. */
const withCards = (cards: Cards): ProjectionResponse => ({
  ...fixture,
  projection: { ...fixture.projection, cards },
});

const card = (
  name: string,
  over: Partial<Cards[number]> & { due?: string; estimated?: boolean } = {},
): Cards[number] => {
  const { due = "2026-11-12", estimated = false, ...rest } = over;
  return {
    card: { name, dueDay: 12, closingDay: 5, closingEstimated: estimated },
    cycle: { start: "2026-10-06", closing: "2026-11-05", due },
    onSheet: 100_00,
    closesInDays: 31,
    payInDays: 38,
    bestDay: 6,
    bestDate: "2026-11-06",
    reimbursed: false,
    others: false,
    usual: false,
    ...rest,
  };
};

describe("invoices view", () => {
  it("lists each month with every card due in it, opening on the next bill to pay", () => {
    const v = invoicesView(fixture);
    expect(v.current).toBe(fixture.projection.invoiceMonth);
    const now = v.months.find((m) => m.key === v.current);
    expect(now?.cards.map((c) => c.card)).toEqual(expect.arrayContaining(["Cartão Azul"]));
    expect(now?.total).toBe(now?.cards.reduce((t, c) => t + c.amount, 0));
    expect(v.months.at(0)?.past).toBe(true);
    expect(v.average).toBe(fixture.projection.invoicesAverage);
  });

  it("puts the bank's side on each card and only flags a real disagreement", () => {
    const v = invoicesView(fixture);
    const checked = v.months.flatMap((m) => m.cards).filter((c) => c.bank !== null);
    expect(checked.length).toBeGreaterThan(0);
    for (const c of checked) expect(c.bank?.disagrees).toBe((c.bank?.gap ?? 0) > 0);
    const m = v.months.find((x) => x.bank !== null);
    expect(m?.bank?.disagree).toBe(m?.cards.filter((c) => c.bank?.disagrees).length);
  });

  it("says a card is linked when the bank has it, whatever is known of its bills", () => {
    const bank = fixture.bank as NonNullable<ProjectionResponse["bank"]>;
    const [seen] = bank.checks;
    // A closed bill with no purchase: the bank left them out, or its total came by e-mail.
    const checks = [...bank.checks, { ...seen, card: "Cartão Verde", closed: true, lines: [] }];
    const verde = (linked?: string[]) =>
      invoicesView({ ...fixture, bank: { ...bank, checks, linked } } as ProjectionResponse)
        .months.flatMap((m) => m.cards)
        .find((c) => c.card === "Cartão Verde")?.linked;
    expect(verde(["Cartão Azul"])).toBe(false);
    expect(verde(["Cartão Azul", "Cartão Verde"])).toBe(true);
    // A copy kept from before the list goes by the signs it has.
    expect(verde()).toBe(true);
  });

  it("gives each card its own history across the months shown", () => {
    const v = invoicesView(fixture);
    const azul = v.months.flatMap((m) => m.cards).find((c) => c.card === "Cartão Azul");
    expect(azul?.history.map((h) => h.month)).toEqual(v.months.map((m) => m.key));
  });

  it("carries Livelo's points, and none in a copy kept from before them", () => {
    expect(invoicesView(fixture).points?.balance).toBe(48_250);
    const { points: _, ...old } = fixture;
    expect(invoicesView(old).points).toBeNull();
  });

  it("carries VR and VA, and none in a copy kept from before them", () => {
    expect(invoicesView(fixture).vouchers?.cards.map((c) => c.balance)).toEqual([802_00, 470_55]);
    const { vouchers: _, ...old } = fixture;
    expect(invoicesView(old).vouchers).toBeNull();
  });

  it("reads a copy kept on the device from before a bill said the day it is paid back", () => {
    const old = structuredClone(fixture) as unknown as {
      projection: { invoices: { cards: { reimbursed: boolean; payback?: string | null }[] }[] };
    };
    for (const c of old.projection.invoices.flatMap((m) => m.cards)) {
      c.reimbursed = true;
      delete c.payback;
    }
    const [first] = invoicesView(old as unknown as ProjectionResponse).months.flatMap(
      (m) => m.cards,
    );
    expect(first?.payback).toBeNull();
    expect(
      cardLine({ ...(first as InvoiceRow), others: false, owner: null }, "2026-10-05"),
    ).toMatch(/^Com reembolso · /);
  });

  it("says the last digits of the cards the bank knows by number", () => {
    const cards = invoicesView(fixture).months.flatMap((m) => m.cards);
    expect(cards.find((c) => c.card === "Cartão Azul")?.last4).toBe("4321");
    expect(cards.find((c) => c.card === "Cartão Verde")?.last4).toBeNull();
  });

  it("keeps the owner's own part of a purchase split with someone", () => {
    const lines = invoicesView(fixture)
      .months.flatMap((m) => m.cards)
      .flatMap((c) => c.bank?.lines ?? []);
    const of = (start: string) => {
      const l = lines.find((x) => x.description.startsWith(start));
      return [l?.amount, l?.part, l?.mine];
    };
    expect(of("LOJA DE MÓVEIS")).toEqual([450_00, 225_00, 225_00]);
    // All of it is someone's, and one that is all the owner's: nothing left to tell apart.
    expect(of("FONE")).toEqual([129_90, 129_90, null]);
    expect(of("Compras do ciclo")).toEqual([300_00, null, null]);
  });

  it("counts a refund in whose the bill is, so the parts add up to the bank's figure", () => {
    const refunded = structuredClone(fixture);
    const check = refunded.bank?.checks.find((c) => c.due.startsWith("2026-11"));
    const lines = (check?.lines ?? []) as BankCardLine[];
    const [first] = lines;
    if (!check || !first) throw new Error("the fixture has no bank lines in November");
    lines.push({
      ...first,
      description: "ESTORNO LOJA",
      amount: cents(-50_00),
      installment: null,
      installments: null,
    });
    Object.assign(check, { bank: check.bank - 50_00 });
    const row = invoicesView(refunded)
      .months.find((m) => m.key === "2026-11")
      ?.cards.find((c) => c.card === check.card);
    const theirs = row?.split?.theirs.reduce((sum, t) => sum + t.amount, 0) ?? 0;
    expect(theirs).toBe(354_90);
    expect((row?.split?.mine ?? 0) + theirs).toBe(
      row?.bank?.lines.reduce((sum, l) => sum + l.amount, 0),
    );
    expect(row?.split?.mine).toBe(525_00 - 50_00);
  });

  it("keeps the subscriptions the owner took out within reach when none is left", () => {
    const only = structuredClone(fixture);
    const subs = only.bank?.subscriptions;
    if (!subs) throw new Error("the fixture has no subscriptions");
    Object.assign(subs, { items: [], hidden: subs.items.slice(0, 1), total: 0, undecided: 0 });
    expect(invoicesView(only).subscriptions?.hidden).toHaveLength(1);
    Object.assign(subs, { hidden: [] });
    expect(invoicesView(only).subscriptions).toBeNull();
  });

  it("leaves the buying choice out with a single card of your own", () => {
    expect(invoicesView(fixture).buyToday).toEqual([]);
  });

  it("groups your cards that charge on the same dates, longest wait first", () => {
    const v = invoicesView(
      withCards([
        card("Azul", { usual: true, payInDays: 10, due: "2026-10-12", bestDate: "2026-10-06" }),
        card("Amazon", { estimated: true }),
        card("Itau"),
        card("Lia", { others: true, payInDays: 60 }),
        card("Vazio", { onSheet: 0 }),
      ]),
    );
    expect(v.buyToday).toEqual([
      {
        cards: ["Amazon", "Itau"],
        payInDays: 38,
        due: "2026-11-12",
        bestDate: "2026-11-06",
        estimated: true,
      },
      {
        cards: ["Azul"],
        payInDays: 10,
        due: "2026-10-12",
        bestDate: "2026-10-06",
        estimated: false,
      },
    ]);
  });

  it("says when the sheet has no card", () => {
    const v = invoicesView(withCards([]));
    expect(v).toMatchObject({ hasCards: false, buyToday: [] });
  });
});

describe("parcels view", () => {
  type Check = NonNullable<ProjectionResponse["bank"]>["checks"][number];
  type Line = Check["lines"][number];
  const parcel = (
    description: string,
    amount: number,
    billMonth: string,
    installment: number,
    installments: number,
    cardName = "Cartão Azul",
  ) =>
    ({
      card: cardName,
      amount,
      billMonth,
      description,
      installment,
      installments,
      date: "2026-07-03",
    }) as Line;
  const check = (cardName: string, due: string, lines: Line[], sheet?: number): Check => {
    const bank = lines.reduce((t, l) => t + l.amount, 0);
    return {
      card: cardName,
      due,
      bank,
      parcels: bank,
      sheet: sheet ?? bank,
      gap: bank - (sheet ?? bank),
      closed: false,
      disagrees: false,
      lines,
    } as Check;
  };
  const sofa = parcel("SOFA CASA 04/10", 300_00, "2026-10", 4, 10);
  const lia = { key: ownerKey(sofa as never) ?? "", person: "Lia", share: 150_00 };
  /** September's bill already due, October's to pay, and a card the owner's friend Lia pays. */
  const bills = (sheet?: number) => [
    check("Cartão Azul", "2026-09-12", [
      parcel("NOTEBOOK 04/10", 420_00, "2026-09", 4, 10),
      parcel("CURSO ONLINE 12/12", 97_00, "2026-09", 12, 12),
    ]),
    check(
      "Cartão Azul",
      "2026-10-12",
      [
        parcel("NOTEBOOK 05/10", 420_00, "2026-10", 5, 10),
        parcel("TENIS CORRIDA 01/03", 80_00, "2026-10", 1, 3),
        sofa,
      ],
      sheet,
    ),
    check("Cartão da Lia", "2026-10-12", [
      parcel("SMARTPHONE 06/10", 150_00, "2026-10", 6, 10, "Cartão da Lia"),
    ]),
  ];
  const withBills = (checks: Check[]): ProjectionResponse => {
    const p = fixture.projection;
    if (!p.canSpend || !fixture.bank) throw new Error("fixture has a usual card and a bank");
    return {
      ...fixture,
      projection: {
        ...p,
        cards: [...p.cards, card("Cartão da Lia", { others: true })],
        canSpend: { ...p.canSpend, budgetSource: "configured", budget: cents(3_000_00) },
      },
      bank: { ...fixture.bank, checks, owners: [lia] },
    };
  };

  it("tells what a person still owes in parcels as Parcelas does, a plan on a later bill too", () => {
    const fone = parcel("FONE 01/03", 129_90, "2026-11", 1, 3);
    const p = withBills([...bills(), check("Cartão Azul", "2026-11-12", [fone])]);
    if (!p.bank) throw new Error("withBills has a bank");
    const later = { key: ownerKey(fone as never) ?? "", person: "Lia" };
    const v = invoicesView({ ...p, bank: { ...p.bank, owners: [lia, later] } });
    const side = v.parcels?.sides.find((s) => s.person === "Lia");
    const owed = v.months
      .find((m) => m.key === v.parcels?.month)
      ?.owed.find((o) => o.person === "Lia");
    // Her half of the sofa, the parcels on her own card and the earphones bought for November.
    expect(owed?.later).toBe(6 * 150_00 + 4 * 150_00 + 3 * 129_90);
    expect(owed?.later).toBe((side?.left ?? 0) - (side?.now ?? 0));
    expect(owed?.until).toBe(side?.last);
  });

  it("a person with two cards owes both bills, and a purchase marked on them only once", () => {
    const mine = parcel("SMARTPHONE 06/10", 150_00, "2026-10", 6, 10, "Cartão da Lia");
    const p = withBills([
      check("Cartão da Lia", "2026-10-12", [mine]),
      check("Cartão Roxo", "2026-10-20", []),
    ]);
    if (!p.bank) throw new Error("withBills has a bank");
    const roxo = card("Cartão Roxo", { others: true });
    const month = p.projection.invoices.find((m) => m.month === "2026-10");
    const bill = month?.cards[0];
    if (!month || !bill) throw new Error("the fixture has bills in October");
    const row = (name: string, amount: number) => ({
      ...bill,
      card: name,
      amount: cents(amount),
      others: true,
    });
    const v = invoicesView({
      ...p,
      people: [{ name: "Lia", color: "teal", phone: null, cards: ["Cartão Roxo"] }],
      projection: {
        ...p.projection,
        cards: [...p.projection.cards, roxo],
        invoices: [{ ...month, cards: [row("Cartão da Lia", 100_00), row("Cartão Roxo", 200_00)] }],
      },
      bank: {
        ...p.bank,
        owners: [{ key: ownerKey(mine as never) ?? "", person: "Lia", share: cents(20_00) }],
      },
    });
    const owed = v.months[0]?.owed ?? [];
    expect(owed).toHaveLength(1);
    expect(owed[0]).toMatchObject({ person: "Lia", total: 300_00, items: [] });
    expect(owed[0]?.cards.map((c) => [c.card, c.amount])).toEqual([
      ["Cartão da Lia", 100_00],
      ["Cartão Roxo", 200_00],
    ]);
  });

  it("adds up the owner's parcels on the month's bills, with their weight and what changed", () => {
    const v = invoicesView(withBills(bills()));
    expect(v.parcels?.month).toBe(fixture.projection.invoiceMonth);
    const [mine, theirs, ...rest] = v.parcels?.sides ?? [];
    expect(rest).toEqual([]);
    const income = fixture.projection.months.find((m) => m.year === 2026 && m.month === 10);
    expect(mine).toMatchObject({
      person: null,
      count: 3,
      // The notebook, the sneakers and the owner's half of the sofa.
      now: 650_00,
      ofIncome: Math.round((650_00 * 100) / (income?.ownIncome ?? 1)),
      ofCeiling: 22,
      previous: { month: "2026-09", amount: 667_00, started: 1, ended: 1 },
      left: 420_00 * 6 + 80_00 * 3 + 150_00 * 7,
      after: 420_00 * 5 + 80_00 * 2 + 150_00 * 6,
      last: "2027-04",
    });
    expect(mine?.months.map((m) => [m.key, m.amount, m.ending])).toEqual([
      ["2026-10", 650_00, []],
      ["2026-11", 650_00, []],
      ["2026-12", 650_00, ["TENIS CORRIDA 01/03"]],
      ["2027-01", 570_00, []],
      ["2027-02", 570_00, []],
      ["2027-03", 570_00, ["NOTEBOOK 04/10"]],
      ["2027-04", 150_00, ["SOFA CASA 04/10"]],
    ]);
    expect(mine?.months[3]?.ofCeiling).toBe(19);
    expect(mine?.groups.map((g) => [g.last, g.frees, g.plans.length])).toEqual([
      ["2026-12", 80_00, 1],
      ["2027-03", 420_00, 1],
      ["2027-04", 150_00, 1],
    ]);
    expect(mine?.groups[1]?.plans[0]).toMatchObject({
      card: "Cartão Azul",
      installment: 5,
      installments: 10,
      first: "2026-06",
      amount: 420_00,
      part: 420_00,
      paid: 420_00 * 4,
      left: 420_00 * 6,
      person: null,
    });
    expect(mine?.groups[2]?.plans[0]).toMatchObject({
      key: lia.key,
      part: 150_00,
      person: "Lia",
      share: 150_00,
      theirCard: false,
    });
    expect(mine?.ended).toMatchObject({ month: "2026-09", amount: 97_00 });
    expect(mine?.ended?.plans[0]).toMatchObject({ installment: 12, left: 0 });
    // Lia's: her half of the sofa and the phone on her own card, out of the owner's income.
    expect(theirs).toMatchObject({ person: "Lia", count: 2, now: 300_00, ofIncome: null });
    expect(theirs?.groups.flatMap((g) => g.plans.map((p) => [p.description, p.theirCard]))).toEqual(
      [
        ["SMARTPHONE 06/10", true],
        ["SOFA CASA 04/10", false],
      ],
    );
    expect(v.parcels?.short).toEqual([]);
    expect(v.parcels?.shortBy).toBe(0);
    expect(v.parcels?.leftOut).toEqual([]);
  });

  it("names a bill whose sheet amount is short of its parcels, and a card with nothing to read", () => {
    const short = invoicesView(withBills(bills(500_00)));
    expect(short.parcels?.short).toEqual([
      { card: "Cartão Azul", due: "2026-10-12", missing: 300_00 },
    ]);
    expect(short.parcels?.shortBy).toBe(300_00);
    const only = invoicesView(withBills(bills().slice(2)));
    expect(only.parcels?.sides.map((s) => s.person)).toEqual(["Lia"]);
    expect(only.parcels?.leftOut).toEqual(["Cartão Azul"]);
  });

  it("tells when a card's parcels end, and is null with no parcels", () => {
    const v = invoicesView(withBills(bills()));
    const azul = v.months
      .find((m) => m.key === "2026-10")
      ?.cards.find((c) => c.card === "Cartão Azul");
    expect(azul?.bank?.parcelsUntil).toBe("2027-04");
    expect(invoicesView(withBills([])).parcels).toBeNull();
  });
});

describe("months view", () => {
  it("opens on today's month and marks the closed and the coming ones", () => {
    const v = monthsView(fixture);
    expect(v.current).toBe("2026-10");
    const at = v.months.findIndex((m) => m.key === "2026-10");
    expect(v.months[at]).toMatchObject({ past: false, future: false });
    expect(v.months[at - 1]?.past).toBe(true);
    expect(v.months[at + 1]?.future).toBe(true);
  });

  it("brings the warnings about the month and the months ahead, which Hoje leaves out", () => {
    const up = { kind: "fixed-up", label: "aluguel", amount: 1_950_00, change: 50_00 } as const;
    const r = {
      ...fixture,
      projection: { ...fixture.projection, insights: [...fixture.projection.insights, up] },
    } as ProjectionResponse;
    expect(monthsView(r).warnings).toEqual([
      { kind: "month-negative", year: 2026, month: 11, amount: 58028, share: 77 },
      up,
    ]);
  });

  it("leaves out the performance of months without lines", () => {
    const empty = {
      ...fixture,
      projection: {
        ...fixture.projection,
        months: fixture.projection.months.map((m) => ({ ...m, entrada: 0, saida: 0, diario: 0 })),
      },
    } as ProjectionResponse;
    expect(monthsView(empty).months.every((m) => m.result === null)).toBe(true);
    expect(monthsView(fixture).months.some((m) => m.result !== null)).toBe(true);
  });
});

describe("months termômetro", () => {
  it("brings each month's days and the next payday's saving", () => {
    const v = monthsView(fixture);
    const now = v.months.find((m) => m.key === v.current);
    expect(now?.days).toEqual(
      fixture.projection.months.find((m) => m.year === now?.year && m.month === now?.month)?.days,
    );
    expect(now?.days.length).toBeGreaterThan(0);
    expect(v.saving).toEqual(fixture.projection.saving);
  });
});

describe("simulate view", () => {
  it("answers as the site's simulator does", () => {
    const cs = fixture.projection.canSpend;
    if (!cs) throw new Error("fixture has a usual card");
    expect(simulateView(fixture, 600_00 as never, 3)).toMatchObject(
      simulateInstallments(cs, fixture.projection.months, 600_00 as never, 3),
    );
  });

  it("still sends the old amount per day, which Android 0.73 and older cannot read without", () => {
    // (R$ 2.945,00 − R$ 732,20 − R$ 200,00 of the first parcel) over the 27 days left.
    expect(simulateView(fixture, 600_00 as never, 3)?.cycle.perDay).toBe(7454);
  });

  it("has nothing to simulate without a usual card", () => {
    const none = { ...fixture, projection: { ...fixture.projection, canSpend: null } };
    expect(simulateView(none, 100_00 as never, 1)).toBeNull();
  });
});

describe("scenario view", () => {
  it("is the sheet as it is with no pace and no change, from today on", () => {
    const r = scenarioView(fixture, null, { pace: "planilha", changes: [] });
    expect(r.days[0]?.date).toBe(fixture.projection.today);
    expect(r.days.every((d) => d.sim === d.sheet)).toBe(true);
  });

  it("puts a purchase's first parcel on the usual card's next bill", () => {
    const usual = fixture.projection.cards.find((c) => c.usual);
    if (!usual) throw new Error("fixture has a usual card");
    const r = scenarioView(fixture, null, {
      pace: "planilha",
      changes: [{ kind: "compra", amount: 300_00 as never, count: 1 }],
    });
    const due = r.days.find((d) => d.date === usual.cycle.due);
    expect(due && due.sheet - due.sim).toBe(300_00);
  });

  it("starts at the ceiling when there is one, else on the sheet, and never on a pace it lacks", () => {
    expect(scenarioView(fixture, null, { changes: [] }).pace).toBe("planilha");
    expect(scenarioView(fixture, 3_000_00 as never, { changes: [] }).pace).toBe("teto");
    expect(scenarioView(fixture, null, { pace: "teto", changes: [] }).pace).toBe("planilha");
    expect(scenarioView(fixture, 3_000_00 as never, { pace: "media", changes: [] }).pace).toBe(
      "media",
    );
  });

  it("answers every pace at once, the one it opens on first, so a chip never waits", () => {
    const changes = [
      {
        kind: "saida" as const,
        amount: 100_00 as never,
        date: fixture.projection.today as never,
        months: 1,
      },
    ];
    const all = scenarioViews(fixture, 3_000_00 as never, changes);
    expect(all.map((v) => v.pace)).toEqual(["teto", "planilha", "media"]);
    expect(all[0]).toEqual(scenarioView(fixture, 3_000_00 as never, { changes }));
    expect(all[2]).toEqual(scenarioView(fixture, 3_000_00 as never, { pace: "media", changes }));
    expect(scenarioViews(fixture, null, []).map((v) => v.pace)).toEqual(["planilha", "media"]);
  });

  it("tells the screen the sheet's last day, the usual card and the paces it allows", () => {
    const r = scenarioView(fixture, null, { changes: [] });
    expect(r.today).toBe(fixture.projection.today);
    expect(r.readAt).toBe(fixture.sheet.readAt);
    expect(r.end).toBe(r.days.at(-1)?.date);
    expect(r.end).toBe("2026-12-31");
    expect(r.card).toBe("Cartão Azul");
    expect(r.due).toBe(fixture.projection.cards.find((c) => c.usual)?.cycle.due);
    expect(r.paces).toEqual(["planilha", "media"]);
    expect(scenarioView(fixture, 3_000_00 as never, { changes: [] }).paces).toEqual([
      "planilha",
      "teto",
      "media",
    ]);
    expect(r.canSpend).toEqual({
      mode: fixture.projection.canSpend?.mode,
      left: fixture.projection.canSpend?.left,
      overBy: fixture.projection.canSpend?.overBy,
      due: fixture.projection.canSpend?.due,
    });
  });

  it("leaves out a change the engine refuses, names its place, and answers with the others", () => {
    const today = fixture.projection.today;
    const r = scenarioView(fixture, null, {
      pace: "planilha",
      changes: [
        { kind: "saida", amount: 100_00 as never, date: today as never, months: 1 },
        { kind: "saida", amount: 100_00 as never, date: "2000-01-01" as never, months: 1 },
      ],
    });
    expect(r.refused).toEqual([1]);
    expect(r.effects).toHaveLength(1);
    expect(scenarioView(fixture, null, { changes: [] }).refused).toEqual([]);
  });

  it("tells where the pace starts to count: next month, never on the sheet as it is", () => {
    const today = fixture.projection.today;
    expect(scenarioView(fixture, null, { pace: "planilha", changes: [] }).paceFrom).toBeNull();
    const from = scenarioView(fixture, 3_000_00 as never, { pace: "teto", changes: [] }).paceFrom;
    expect(from?.endsWith("-01")).toBe(true);
    expect(from && from > today).toBe(true);
    expect(from?.slice(0, 7)).not.toBe(today.slice(0, 7));
  });

  it("tells what each pace spends a month, so the screen can say which one is the cautious one", () => {
    const p = fixture.projection;
    const media = paceMonthly("media", p.months, p.today, null);
    expect(scenarioView(fixture, null, { changes: [] }).spends).toEqual({ teto: null, media });
    expect(scenarioView(fixture, 3_000_00 as never, { changes: [] }).spends).toEqual({
      teto: 3_000_00,
      media,
    });
  });

  it("holds the ceiling back from next month on", () => {
    const r = scenarioView(fixture, 1_000_000_00 as never, { pace: "teto", changes: [] });
    expect(r.monthly).toBe(1_000_000_00);
    expect(r.months[0]?.endSim).toBe(r.months[0]?.endSheet);
    expect(r.months.slice(1).every((m) => m.endSim < m.endSheet)).toBe(true);
  });
});

describe("ajustes view", () => {
  it("brings the settings, the sheet's cards and the diário in use", () => {
    const settings = UserSettings.parse({ othersCards: ["Cartão Verde"] });
    const v = ajustesView(fixture, settings);
    expect(v.settings).toBe(settings);
    expect(v.cards.map((c) => c.name)).toEqual(["Cartão Azul", "Cartão Verde"]);
    expect(v.dailyAuto).toBe(fixture.projection.dailyForecast);
    expect(v.canSpend).toEqual({ ...fixture.projection.canSpend, pace: "ahead" });
  });

  it("says which card Automático is, until the owner picks one", () => {
    const { cards } = fixture.projection;
    expect(ajustesView(fixture, UserSettings.parse({})).autoCard).toBe(
      cards.find((c) => c.usual)?.card.name,
    );
    const picked = UserSettings.parse({ usualCard: "Cartão Verde" });
    expect(ajustesView(fixture, picked).autoCard).toBeNull();
  });

  it("lists the people in Ajustes, then the ones known only from a purchase", () => {
    const settings = UserSettings.parse({
      othersCards: ["Cartão Verde"],
      people: [{ name: "Bia", color: "rose", cards: ["Cartão Verde", "Cartão Azul"] }],
      owners: [
        { key: "a", person: "Bia", share: 10_00 },
        { key: "b", person: "Rafa" },
      ],
    });
    // The blue card is the owner's again: an old answer on the person does not take it back.
    expect(ajustesView(fixture, settings).people).toMatchObject([
      { name: "Bia", color: "rose", cards: ["Cartão Verde"], splits: 1, named: true },
      { name: "Rafa", color: "teal", cards: [], splits: 1, named: true },
    ]);
  });

  it("a card's owner in Faturas is the one Ajustes says", () => {
    const people = [{ name: "Bia", color: "teal" as const, phone: null, cards: ["Cartão Verde"] }];
    const rows = invoicesView({ ...fixture, people }).months.flatMap((m) => m.cards);
    expect(rows.find((c) => c.card === "Cartão Verde" && c.others)?.owner).toBe("Bia");
    expect(invoicesView({ ...fixture, people }).people).toContain("Bia");
  });
});

describe("screen routes", () => {
  const env = { ALLOWED_EMAILS: "dono@example.com", SESSION_SECRET: "test-secret" } as Env;
  it.each([
    "/api/invoices",
    "/api/months",
    "/api/ajustes",
    "/api/simulate?amount=100&count=1",
    "/api/history",
    "/api/sessions",
  ])("keeps %s behind a session", async (path) => {
    const res = await worker.fetch(
      new Request(`https://neko.test${path}`) as never,
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(401);
  });
});

/**
 * The Android app parses these files in its unit tests, so both sides agree on field names.
 * UPDATE_CONTRACT=1 rewrites them after an intended change to a view.
 */
describe("android screen contracts", () => {
  const settings = UserSettings.parse({
    othersCards: ["Cartão Verde"],
    dailyForecast: 150_00,
    ownName: "Rafa",
    people: [{ name: "Bia", color: "rose", phone: "5511987654321", cards: ["Cartão Verde"] }],
  });
  it.each([
    ["invoices.json", invoicesView(fixture)],
    ["months.json", monthsView(fixture)],
    ["ajustes.json", ajustesView(fixture, settings)],
    ["simulate.json", simulateView(fixture, 600_00 as never, 3)],
    [
      "scenario.json",
      scenarioView(fixture, 3_000_00 as never, {
        changes: [
          { kind: "compra", amount: 600_00 as never, count: 3 },
          { kind: "saida", amount: 1_500_00 as never, date: "2026-10-20" as never, months: 3 },
        ],
      }),
    ],
  ])("%s matches what the Worker sends for the e2e fixture", (file, view) => {
    const path = join(import.meta.dirname, "../../android/app/src/test/resources", file);
    if (process.env.UPDATE_CONTRACT) writeFileSync(path, `${JSON.stringify(view, null, 2)}\n`);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(view);
  });
});
