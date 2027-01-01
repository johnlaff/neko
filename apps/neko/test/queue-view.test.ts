import {
  type BillPurchases,
  cents,
  type EntryInput,
  localDate,
  project,
  type QueueItem,
  type SaldoWaiting,
} from "@neko/engine";
import { describe, expect, it } from "vitest";
import {
  allLaunched,
  draftLines,
  type LaunchedOp,
  launchedView,
  queueView,
  saldoView,
  typedLines,
} from "../src/shared/queue.ts";

describe("queue lines", () => {
  it("shows a saving as the Saída it adds and the change to the month's Economia", () => {
    const saving = (kind: "reserva" | "resgate") =>
      draftLines(
        {
          type: "new",
          kind,
          amount: cents(50000),
          description: "Reserva",
          date: localDate("2026-10-15"),
        },
        [],
        [],
      );
    const economia = {
      label: "Economia de out",
      what: "Economia",
      day: null,
      change: "economia",
      before: null,
    };
    expect(saving("reserva")).toEqual([
      {
        label: "Saída de 15\u00a0out",
        what: "Saída",
        day: "15\u00a0out",
        change: "new",
        before: 0,
        after: 50000,
      },
      { ...economia, after: 50000 },
    ]);
    expect(saving("resgate")[1]).toEqual({ ...economia, after: -50000 });
  });

  const visa = { name: "Visa", closingDay: 29, dueDay: 12, closingEstimated: false };

  it("shows a bill by the card's own line, whatever else is due that day", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    // Two cards due on Nov 12: 319,41 and 100,00.
    const days = ledger("2026-11-01", 30, 0, {
      "2026-11-12": { saida: cell(41941, [item(31941, "Visa"), item(10000, "Visa Lia")]) },
    });
    const bill = {
      type: "card" as const,
      card: "Visa",
      bills: [{ due: localDate("2026-11-12"), was: cents(31941), amount: cents(40255) }],
    };
    expect(draftLines(bill, days, [visa])).toEqual([
      {
        label: "Saída de 12\u00a0nov",
        what: "Saída",
        day: "12\u00a0nov",
        change: "edit",
        before: 31941,
        after: 40255,
      },
    ]);
    // A purchase typed on the card adds to that same line, not to the other card's.
    const bought = {
      type: "new" as const,
      kind: "cartao" as const,
      card: "Visa",
      amount: cents(1250),
      description: "Padaria",
      date: localDate("2026-10-20"),
    };
    expect(draftLines(bought, days, [visa])).toMatchObject([
      { label: "Fatura de 12\u00a0nov", before: 31941, after: 33191 },
    ]);
    // Nor to a bill of the same name that is no card's.
    const mixed = ledger("2026-11-01", 30, 0, {
      "2026-11-12": { saida: cell(36941, [item(31941, "Visa"), item(5000, "Visa", "contas")]) },
    });
    expect(draftLines(bought, mixed, [visa])).toMatchObject([{ before: 31941, after: 33191 }]);
  });

  it("shows a new line by what the day's whole cell goes from and to", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    const days = ledger("2026-10-01", 30, 0, {
      "2026-10-03": { diario: cell(5638, [item(5638, "Padaria", null)]) },
      "2026-10-04": { diario: cell(10000, [item(10000, "Previsto", null)]) },
    });
    const spent = (date: string) =>
      draftLines(
        {
          type: "new",
          kind: "diario",
          amount: cents(4250),
          description: "Mercado",
          date: localDate(date),
        },
        days,
        [],
      );
    expect(spent("2026-10-03")).toMatchObject([
      { label: "Diário de 3\u00a0out", before: 5638, after: 9888 },
    ]);
    // The Diário previsto of the day gives way to what was really spent.
    expect(spent("2026-10-04")).toMatchObject([{ before: 10000, after: 4250 }]);
  });

  it("says the same while the value is still being typed, from the days already read", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-04": { diario: cell(10000, [item(10000, "Previsto", null)]) },
      "2026-11-12": { saida: cell(41941, [item(31941, "Visa"), item(10000, "Visa Lia")]) },
    });
    const projection = project(days, localDate("2026-10-05"), {
      dailyForecast: cents(0),
      usualCard: null,
      cycleBudget: null,
      cards: [visa],
      othersCards: [],
    });
    const typed = (over: Partial<EntryInput>) => {
      const draft = {
        type: "new" as const,
        kind: "diario" as const,
        amount: cents(4250),
        description: "Mercado",
        date: localDate("2026-10-04"),
        ...over,
      };
      const lines = typedLines(draft, projection, [visa]);
      if (lines) expect(lines).toEqual(draftLines(draft, days, [visa]));
      return lines?.map((l) => [l.label, l.before, l.after]);
    };
    expect(typed({})).toEqual([["Diário de 4\u00a0out", 10000, 4250]]);
    expect(typed({ kind: "reserva" })).toEqual([
      ["Saída de 4\u00a0out", 0, 4250],
      ["Economia de out", null, 4250],
    ]);
    expect(typed({ kind: "cartao", card: "Visa", installments: 2 })).toEqual([
      ["Fatura de 12\u00a0nov", 31941, 34066],
      ["Fatura de 12\u00a0dez", 0, 2125],
    ]);
    // Parcels past the last day of the sheet, or a day it does not have: nothing to show.
    expect(typed({ kind: "cartao", card: "Visa", installments: 12 })).toBeUndefined();
    expect(typed({ date: localDate("2031-10-04") })).toBeUndefined();
  });
});

describe("payback lines", () => {
  it("call the money that comes back by its name, not by the column", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    const days = ledger("2026-11-01", 30, 0, {
      "2026-11-12": {
        saida: cell(36219, [item(36219, "Visa Lia")]),
        entrada: cell(53726, [item(53726, "Visa Lia")]),
      },
    });
    const lia = { name: "Visa Lia", closingDay: 29, dueDay: 12, closingEstimated: false };
    const due = localDate("2026-11-12");
    expect(
      draftLines(
        {
          type: "card",
          card: "Visa Lia",
          bills: [{ due, was: cents(36219), amount: cents(200000) }],
          also: [
            {
              line: {
                date: due,
                column: "entrada",
                section: null,
                description: "Visa Lia",
                amount: cents(53726),
              },
              amount: cents(200000),
            },
          ],
        },
        days,
        [lia],
      ).map((l) => [l.what, l.day, l.before, l.after]),
    ).toEqual([
      ["Saída", "12\u00a0nov", 36219, 200000],
      ["Reembolso", "12\u00a0nov", 53726, 200000],
    ]);
  });
});

describe("allLaunched", () => {
  const saldo = (diff: number, waiting: SaldoWaiting[] = []) => ({
    date: localDate("2026-10-14"),
    sheet: cents(100000),
    bank: cents(100000 - diff),
    launching: cents(0),
    diff: cents(diff),
    stale: [],
    waiting,
  });
  it("is the day Para lançar says Dia fechado", () => {
    expect(allLaunched([], saldo(0))).toBe(true);
    // Only planned lines the bank has not moved yet: nothing to fix either.
    const english: SaldoWaiting = {
      date: localDate("2026-10-14"),
      column: "saida",
      description: "Inglês",
      amount: cents(19900),
    };
    expect(allLaunched([], saldo(19900, [english]))).toBe(true);
  });
  it("is not while something waits, the Saldo does not bate, or there is no bank", () => {
    expect(allLaunched([{}], saldo(0))).toBe(false);
    expect(allLaunched([], saldo(1990))).toBe(false);
    expect(allLaunched([], null)).toBe(false);
    expect(allLaunched(null, saldo(0))).toBe(false);
    expect(allLaunched(undefined, undefined)).toBe(false);
  });
});

describe("a card bill the purchases don't explain", () => {
  it("offers Outro valor for that bill, with what came back ahead for its payback", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    // 300,00 of the Visa Lia bill came back on Nov 1, before its due day.
    const days = ledger("2026-10-20", 30, 0, {
      "2026-11-01": { entrada: cell(30000, [item(30000, "Visa Lia", null)]) },
    });
    const lia = { name: "Visa Lia", closingDay: 29, dueDay: 12, closingEstimated: false };
    const due = localDate("2026-11-12");
    const line = (n: number) => ({
      description: `Compra ${n}`,
      amount: cents(1000 * n),
      date: localDate("2026-11-0" + n),
      installment: null,
      installments: null,
      card: "Visa Lia",
      billMonth: "2026-11",
      bank: "b",
      bankReadOn: null,
    });
    const bill = (exact: boolean) =>
      queueView(
        [
          {
            key: "card:visa lia:2026-11-12=100000>150000",
            kind: "cartao",
            date: due,
            bank: [],
            options: [
              {
                label: "Fatura",
                draft: {
                  type: "card",
                  card: "Visa Lia",
                  bills: [{ due, was: cents(100000), amount: cents(150000) }],
                },
              },
            ],
            purchases: [
              {
                due,
                exact,
                bill: cents(150000),
                change: cents(50000),
                total: cents(6000),
                repeated: cents(0),
                rounding: cents(0),
                lines: [line(1), line(2), line(3)],
              },
            ],
          },
        ],
        days,
        [lia],
      )[0];
    expect(bill(false)).toMatchObject({
      amount: 150000,
      adjust: { due, bank: 150000, ahead: 30000 },
    });
    expect(bill(true)?.adjust).toBeUndefined();
  });

  it("asks about the open bill first, when a closed one is also unexplained", () => {
    const closedDue = localDate("2026-10-12");
    const due = localDate("2026-11-12");
    const group = (d: typeof due, closed: boolean) => ({
      due: d,
      exact: false,
      bill: cents(150000),
      change: cents(50000),
      total: cents(1000),
      repeated: cents(0),
      rounding: cents(0),
      closed,
      lines: [
        {
          description: "Compra",
          amount: cents(1000),
          date: localDate("2026-10-02"),
          installment: null,
          installments: null,
          card: "Visa",
          billMonth: "2026-10",
          bank: "b",
          bankReadOn: null,
        },
      ],
    });
    const [view] = queueView(
      [
        {
          key: "card:visa:2026-10-12=100000>150000,2026-11-12=100000>150000",
          kind: "cartao",
          date: closedDue,
          bank: [],
          options: [
            {
              label: "",
              draft: {
                type: "card",
                card: "Visa",
                bills: [
                  { due: closedDue, was: cents(100000), amount: cents(150000) },
                  { due, was: cents(100000), amount: cents(150000) },
                ],
              },
            },
          ],
          purchases: [group(closedDue, true), group(due, false)],
        },
      ],
      [],
      [],
    );
    expect(view?.adjust).toEqual({ due, bank: 150000, ahead: 0 });
    expect(view?.ask?.bill).toBe("fatura de 12\u00a0nov");
  });
});

describe("a card bill in words", () => {
  const due = localDate("2026-11-12");
  const line = (amount: number, over: Partial<BillPurchases["lines"][number]> = {}) => ({
    description: "Compra",
    amount: cents(amount),
    date: localDate("2026-10-03"),
    installment: null,
    installments: null,
    card: "Itaú Gold",
    billMonth: "2026-11",
    ...over,
  });
  const group = (over: Partial<BillPurchases>): BillPurchases => ({
    due,
    exact: true,
    bill: cents(325911),
    change: cents(42104),
    total: cents(41604),
    repeated: cents(400),
    rounding: cents(100),
    closed: false,
    lines: [21000, 12645, 5290, 1873, 900, -104].map((n) => line(n)),
    ...over,
  });
  const view = (
    purchases: BillPurchases[],
    bills = [{ due, was: cents(283807), amount: cents(325911) }],
    others: string[] = [],
  ) => {
    const item: QueueItem = {
      key: "card",
      kind: "cartao",
      date: due,
      bank: [],
      options: [{ label: "", draft: { type: "card", card: "Itaú Gold", bills } }],
      purchases,
    };
    return queueView([item], [], [], others)[0];
  };

  it("counts what is new, and sums what is out of sight in one row", () => {
    const v = view([group({})]);
    expect(v).toMatchObject({
      title: "Fatura do Itaú Gold",
      sub: "Vence 12\u00a0nov",
      hint: "5 compras novas e 1 estorno · vence 12\u00a0nov",
      brand: "Itaú Gold",
      amount: 42104,
      options: [{ name: "Fatura do Itaú Gold", go: { text: "Lançar", amount: 42104 } }],
      ask: null,
    });
    const [g] = v?.purchases ?? [];
    expect(g?.head).toBe("5 compras novas e 1 estorno na fatura");
    expect(g?.rest).toEqual({ text: "Mais 2 compras, 1 estorno e 2 ajustes", amount: 3169 });
    // What is in sight plus that row is the change, to the cent.
    const seen = (g?.lines ?? []).slice(0, g?.shown).reduce((n, l) => n + l.amount, 0);
    expect(seen + (g?.rest?.amount ?? 0)).toBe(42104);
  });

  it("asks, by the bank's name, about a total that came without its purchases", () => {
    const v = view([group({ exact: false, bill: cents(200000) })], undefined, ["Itaú Gold"]);
    expect(v).toMatchObject({
      sub: "De outra pessoa · vence 12\u00a0nov",
      hint: "Diferente da planilha",
      ask: {
        app: "app do Itaú",
        bill: "fatura",
        amount: 200000,
        why: "O Itaú mandou esse total sem as compras que explicam a diferença.",
      },
    });
    expect(v?.purchases[0]).toMatchObject({ head: null, rest: null });
  });

  it("asks about the one bill the bank's app shows for the cards of the same account", () => {
    const v = view([
      group({
        exact: false,
        closed: true,
        bill: cents(200000),
        shared: { cards: ["Itaú Gold", "Itaú Lia"], total: cents(260000) },
      }),
    ]);
    expect(v?.ask).toEqual({
      app: "app do Itaú",
      bill: "fatura",
      amount: 260000,
      why: "É o total de Itaú Gold e Itaú Lia. O Itaú não mandou as compras que explicam a diferença: ela entra na linha Itaú Gold.",
    });
    // What goes to the sheet is still this card's part.
    expect(v?.purchases[0]?.bill).toBe(200000);
  });

  it("names the bill it asks about when it is not the item's first", () => {
    const next = localDate("2026-12-12");
    const v = view(
      [group({}), group({ due: next, exact: false })],
      [
        { due, was: cents(1), amount: cents(2) },
        { due: next, was: cents(1), amount: cents(2) },
      ],
    );
    expect(v?.ask?.bill).toBe("fatura de 12\u00a0dez");
    expect(v?.options[0]).toMatchObject({
      amount: null,
      go: { text: "Lançar nas 2 faturas", amount: null },
    });
  });

  it("asks about every bill that moves with nothing to explain it, up or down", () => {
    const bare = { exact: false, lines: [], total: cents(0) };
    expect(view([group(bare)])?.ask?.amount).toBe(325911);
    const falls = view(
      [group({ ...bare, closed: true, bill: cents(200000), change: cents(-83807) })],
      [{ due, was: cents(283807), amount: cents(200000) }],
    );
    // The question says it all: no sentence beside it, and no value typed over a closed bill.
    expect(falls).toMatchObject({ ask: { bill: "fatura", amount: 200000 }, note: "" });
    expect(falls?.adjust).toBeUndefined();
  });

  it("offers Outro valor for the very bill it asks about", () => {
    const next = localDate("2026-12-12");
    const v = view(
      [
        group({ exact: false, closed: true, bill: cents(45000) }),
        group({ due: next, exact: false, bill: cents(57000) }),
      ],
      [
        { due, was: cents(41000), amount: cents(45000) },
        { due: next, was: cents(50000), amount: cents(57000) },
      ],
    );
    expect(v?.ask).toMatchObject({ bill: "fatura de 12\u00a0dez", amount: 57000 });
    expect(v?.adjust).toMatchObject({ due: next, bank: 57000 });
  });

  it("names a payback fixed on its own by its value, not by the bill it leaves alone", () => {
    const line = {
      date: due,
      column: "entrada" as const,
      section: null,
      description: "Itaú Gold",
      amount: cents(50000),
    };
    const item: QueueItem = {
      key: "card",
      kind: "cartao",
      date: due,
      bank: [],
      options: [
        {
          label: "",
          draft: {
            type: "card",
            card: "Itaú Gold",
            bills: [{ due, was: cents(50000), amount: cents(50000) }],
            also: [{ line, amount: cents(30000) }],
          },
        },
      ],
    };
    expect(queueView([item], [], [])[0]).toMatchObject({
      amount: 30000,
      ask: null,
      options: [{ amount: 30000, go: { text: "Lançar", amount: 30000 } }],
    });
  });

  it("says the sheet has the bill and not its payback, and how many Lançar writes", () => {
    const missing = (dues: readonly string[]): QueueItem => ({
      key: "card",
      kind: "cartao",
      date: localDate(dues[0] ?? ""),
      bank: [],
      options: [
        {
          label: "",
          draft: {
            type: "card",
            card: "Visa Lia",
            bills: dues.map((d) => ({ due: localDate(d), was: cents(4000), amount: cents(4000) })),
            also: dues.map((d) => ({
              line: {
                date: localDate(d),
                column: "entrada" as const,
                section: null,
                description: "Visa Lia",
                amount: cents(0),
              },
              amount: cents(4000),
            })),
          },
        },
      ],
    });
    const [two] = queueView([missing(["2026-11-12", "2026-12-12"])], [], [], ["Visa Lia"]);
    expect(two).toMatchObject({
      hint: "Fatura sem reembolso",
      note: "A planilha tem a fatura, mas não tem o reembolso dela.",
      amount: 4000,
      ask: null,
      options: [{ amount: null, go: { text: "Lançar os 2 reembolsos", amount: null } }],
    });
    expect(two?.options[0]?.lines).toEqual([
      {
        label: "Reembolso de 12\u00a0nov",
        what: "Reembolso",
        day: "12\u00a0nov",
        change: "edit",
        before: 0,
        after: 4000,
      },
      expect.objectContaining({ label: "Reembolso de 12\u00a0dez", before: 0, after: 4000 }),
    ]);
    const [one] = queueView([missing(["2026-11-12"])], [], [], ["Visa Lia"]);
    expect(one?.options[0]).toMatchObject({ amount: 4000, go: { text: "Lançar", amount: 4000 } });
  });
});

describe("a movement that may be one line or another", () => {
  it("gives each option its own name, value and button", () => {
    const date = localDate("2026-10-29");
    const fix = (
      column: "entrada" | "saida",
      description: string,
      was: number,
      amount: number,
    ) => ({
      label: description,
      draft: {
        type: "fix" as const,
        line: { date, column, section: null, description, amount: cents(was) },
        amount: cents(amount),
        date,
        description,
      },
    });
    const [view] = queueView(
      [
        {
          key: "mov:1",
          kind: "entrada",
          date,
          bank: [{ date, amount: cents(575000), description: "SALARIO", label: "Nubank" }],
          options: [
            fix("entrada", "Salário", 600000, 605000),
            fix("saida", "Plano de saúde", 30000, 25000),
          ],
        },
      ],
      [],
      [],
    );
    expect(view?.options.map((o) => [o.name, o.amount, o.go.amount])).toEqual([
      ["Salário", 605000, 605000],
      ["Plano de saúde", 25000, 25000],
    ]);
  });
});

describe("Saldo in words", () => {
  const read = (banks: string[], over = {}) =>
    saldoView({
      date: localDate("2026-10-04"),
      sheet: cents(1784247),
      bank: cents(2353747),
      launching: cents(0),
      diff: cents(569500),
      stale: [],
      waiting: [],
      banks,
      ...over,
    });
  it("is named after the bank it compares, and closes with one entry", () => {
    expect(read(["Nubank"])).toMatchObject({
      key: "saldo:569500",
      title: "Saldo do Nubank",
      sub: "No fim de 4\u00a0out",
      brand: "Nubank",
      draft: { type: "new", kind: "entrada", amount: 569500, date: "2026-10-04" },
    });
    expect(read(["Nubank", "Itaú"])).toMatchObject({ title: "Saldo no banco", brand: null });
    expect(read(["Nubank"], { ignored: true })?.draft).toBeNull();
  });
});

describe("Lançados hoje", async () => {
  const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
  type Item = ReturnType<typeof item>;
  /** What a write left in its cell. */
  const left = (...items: Item[]) => {
    const total = items.reduce((n, i) => n + i.amount, 0);
    return { after: { total: cents(total), items } };
  };
  const op = (over: Partial<LaunchedOp>): LaunchedOp => ({
    entryId: "e1",
    part: 0,
    createdAt: "2026-11-12T14:00:00.000Z",
    state: "done",
    date: localDate("2026-11-12"),
    column: "saida",
    target: "line",
    amount: cents(32000),
    description: "Visa",
    ...left(item(32000, "Visa")),
    ...over,
  });
  const today = localDate("2026-11-12");

  it("lists today's launches, the newest first, each with its first line and where it went", () => {
    const days = ledger("2026-11-01", 30, 0, {
      "2026-11-12": {
        saida: cell(32000, [item(32000, "Visa")]),
        entrada: cell(32000, [item(32000, "Visa", null)]),
      },
      "2026-11-10": { diario: cell(1890, [item(1890, "Padaria", null)]) },
      "2026-11-09": { saida: cell(32000, [item(32000, "Reserva", "reserva")]) },
    });
    const view = launchedView(
      [
        op({}),
        op({ part: 1, column: "entrada", ...left(item(32000, "Visa", null)) }),
        op({
          entryId: "e2",
          createdAt: "2026-11-12T15:00:00.000Z",
          date: localDate("2026-11-10"),
          column: "diario",
          amount: cents(1890),
          description: "Padaria",
          ...left(item(1890, "Padaria", null)),
        }),
        // Yesterday, in São Paulo (00:30 on the 12th in UTC is 21:30 on the 11th there).
        op({ entryId: "e3", createdAt: "2026-11-12T00:30:00.000Z" }),
        op({ entryId: "e4", state: "undone" }),
        // The Diário previsto from Ajustes.
        op({ entryId: "e5", column: "diario", description: "Previsto", amount: cents(4500) }),
        // A saving: its Economia cell is no line.
        op({
          entryId: "e6",
          createdAt: "2026-11-12T13:00:00.000Z",
          date: localDate("2026-11-09"),
          description: "Reserva",
          ...left(item(32000, "Reserva", "reserva")),
        }),
        op({ entryId: "e6", part: 1, target: "economia", ...left() }),
      ],
      days,
      today,
      new Map([["e2", "Nubank"]]),
    );
    const undoable = { changed: false, undoFirst: null, ref: { tab: "t", a1: "A1" } };
    expect(view).toEqual([
      {
        ...undoable,
        entryId: "e2",
        title: "Padaria",
        amount: 1890,
        where: "10\u00a0nov · Diário",
        brand: "Nubank",
      },
      {
        ...undoable,
        entryId: "e1",
        title: "Visa",
        amount: 32000,
        where: "12\u00a0nov · Saída e mais 1 linha",
        brand: null,
      },
      {
        ...undoable,
        entryId: "e6",
        title: "Reserva",
        amount: 32000,
        where: "9\u00a0nov · Saída",
        brand: null,
      },
    ]);
  });

  it("names a moved line by where it went, and a day the sheet lost as changed", () => {
    const days = ledger("2026-11-01", 30, 0, {
      "2026-11-14": { saida: cell(32000, [item(32000, "Aluguel")]) },
    });
    const moved = [
      // The move empties the planned day first, then writes the bank's day.
      op({
        date: localDate("2026-11-15"),
        amount: cents(0),
        description: "Aluguel",
        ...left(),
      }),
      op({
        part: 1,
        date: localDate("2026-11-14"),
        description: "Aluguel",
        ...left(item(32000, "Aluguel")),
      }),
    ];
    expect(launchedView(moved, days, today)).toEqual([
      expect.objectContaining({
        amount: 32000,
        where: "14\u00a0nov · Saída e mais 1 linha",
        changed: false,
      }),
    ]);
    const lost = [op({ date: localDate("2027-03-01") })];
    expect(launchedView(lost, days, today)[0]?.changed).toBe(true);
  });

  const spent = (id: string, hour: number, ...items: Item[]) => {
    const own = items.at(-1) as Item;
    return op({
      entryId: id,
      createdAt: `2026-11-12T${hour}:00:00.000Z`,
      column: "diario",
      amount: own.amount,
      description: own.description,
      ...left(...items),
    });
  };
  const feira = item(4250, "Feira", null);
  const bar = item(2000, "Bar", null);
  const bala = item(700, "Bala", null);
  /** Each launch of the day and what its row says: Desfazer, what to undo first, or the sheet. */
  const rows = (ops: LaunchedOp[], ...items: Item[]) => {
    const total = items.reduce((n, i) => n + i.amount, 0);
    const days = ledger("2026-11-01", 30, 0, { "2026-11-12": { diario: cell(total, items) } });
    return launchedView(ops, days, today).map((v) => [
      v.entryId,
      v.undoFirst?.title ?? (v.changed ? "planilha" : "Desfazer"),
    ]);
  };

  it("offers Desfazer for the last launch of a cell, and names it on the ones before", () => {
    const three = [
      spent("a", 12, feira),
      spent("b", 13, feira, bar),
      spent("c", 14, feira, bar, bala),
    ];
    expect(rows(three, feira, bar, bala)).toEqual([
      ["c", "Desfazer"],
      ["b", "Bala"],
      ["a", "Bala"],
    ]);
    const undone = three.map((o) => (o.entryId === "c" ? { ...o, state: "undone" as const } : o));
    expect(rows(undone, feira, bar)).toEqual([
      ["b", "Desfazer"],
      ["a", "Bar"],
    ]);
  });

  it("leaves them all to the sheet once the owner changes the cell, a name included", () => {
    const two = [spent("a", 12, feira), spent("b", 13, feira, bar)];
    for (const now of [
      [feira, bar, bala],
      [feira, item(2000, "Boteco", null)],
    ])
      expect(rows(two, ...now)).toEqual([
        ["b", "planilha"],
        ["a", "planilha"],
      ]);
  });

  it("holds a saving until the later one of its month is undone, whatever their days", () => {
    const saved = (id: string, day: number, amount: number) => {
      const on = { entryId: id, date: localDate(`2026-11-${day}`), description: "Reserva" };
      const createdAt = `2026-11-12T${day}:00:00.000Z`;
      return [
        op({ ...on, createdAt, ...left(item(amount, "Reserva", "reserva")) }),
        op({ ...on, createdAt, part: 1, target: "economia", ...left() }),
      ];
    };
    const days = ledger("2026-11-01", 30, 0, {
      "2026-11-10": { saida: cell(50000, [item(50000, "Reserva", "reserva")]) },
      "2026-11-11": { saida: cell(30000, [item(30000, "Reserva", "reserva")]) },
    });
    const view = launchedView([...saved("a", 10, 50000), ...saved("b", 11, 30000)], days, today);
    expect(view.map((v) => [v.entryId, v.changed, v.undoFirst?.title ?? null])).toEqual([
      ["b", false, null],
      ["a", true, "Reserva"],
    ]);
  });
});
