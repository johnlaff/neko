import { cents, localDate, type SaldoWaiting } from "@neko/engine";
import { describe, expect, it } from "vitest";
import {
  allLaunched,
  draftLines,
  type LaunchedOp,
  launchedView,
  queueView,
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
    expect(saving("reserva")).toEqual([
      {
        label: "15\u00a0out · Saída · Reserva",
        change: "new",
        before: null,
        after: 50000,
        diff: null,
        cell: null,
      },
      {
        label: "Economia de out",
        change: "economia",
        before: null,
        after: 50000,
        diff: null,
        cell: null,
      },
    ]);
    expect(saving("resgate")[1]).toEqual({
      label: "Economia de out",
      change: "economia",
      before: null,
      after: -50000,
      diff: null,
      cell: null,
    });
  });

  it("shows a card's own line and, when the day has more, the day's whole Saída", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    // Two cards due on Nov 12: 319,41 and 100,00.
    const days = ledger("2026-11-01", 30, 0, {
      "2026-11-12": { saida: cell(41941, [item(31941, "Visa"), item(10000, "Visa Lia")]) },
    });
    const visa = { name: "Visa", closingDay: 29, dueDay: 12, closingEstimated: false };
    expect(
      draftLines(
        {
          type: "card",
          card: "Visa",
          bills: [{ due: localDate("2026-11-12"), was: cents(31941), amount: cents(40255) }],
        },
        days,
        [visa],
      ),
    ).toEqual([
      {
        label: "12\u00a0nov · Saída · Visa",
        change: "edit",
        before: 31941,
        after: 40255,
        diff: 8314,
        cell: {
          label: "Total da Saída em 12\u00a0nov",
          before: 41941,
          after: 50255,
          date: "2026-11-12",
        },
      },
    ]);
  });
});

describe("payback lines", () => {
  it("say the payback follows the bill, or the bill less what already came back", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    const days = ledger("2026-11-01", 30, 0, {
      "2026-11-12": {
        saida: cell(36219, [item(36219, "Visa Lia")]),
        entrada: cell(53726, [item(53726, "Visa Lia")]),
      },
    });
    const lia = { name: "Visa Lia", closingDay: 29, dueDay: 12, closingEstimated: false };
    const due = localDate("2026-11-12");
    const back = (amount: number) =>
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
              amount: cents(amount),
            },
          ],
        },
        days,
        [lia],
      ).find((l) => l.label.includes("Entrada"));
    expect(back(200000)).toMatchObject({
      before: 53726,
      after: 200000,
      note: "Reembolso igual ao total da fatura",
    });
    expect(back(150000)?.note).toBe("Reembolso: fatura menos o que já voltou");
  });
});

describe("allLaunched", () => {
  const saldo = (diff: number, waiting: SaldoWaiting[] = []) => ({
    date: localDate("2026-10-14"),
    sheet: cents(100000),
    bank: cents(100000 - diff),
    diff: cents(diff),
    stale: [],
    waiting,
  });
  it("is the day Para lançar says Tudo lançado", () => {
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

  it("skips a closed bill for the next open one the purchases don't explain", () => {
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
  });
});

describe("Lançados hoje", () => {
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
    afterTotal: cents(32000),
    ...over,
  });

  it("lists today's launches, the newest first, each with its first line and where it went", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    const days = ledger("2026-11-01", 30, 0, {
      "2026-11-12": {
        saida: cell(32000, [item(32000, "Visa")]),
        entrada: cell(32000, [item(32000, "Visa", null)]),
      },
      "2026-11-10": { diario: cell(1890, [item(1890, "Padaria", null)]) },
    });
    const view = launchedView(
      [
        op({}),
        op({ part: 1, column: "entrada", description: "Visa" }),
        op({
          entryId: "e2",
          createdAt: "2026-11-12T15:00:00.000Z",
          date: localDate("2026-11-10"),
          column: "diario",
          amount: cents(1890),
          description: "Padaria",
          afterTotal: cents(1890),
        }),
        // Yesterday, in São Paulo (00:30 on the 12th in UTC is 21:30 on the 11th there).
        op({ entryId: "e3", createdAt: "2026-11-12T00:30:00.000Z" }),
        op({ entryId: "e4", state: "undone" }),
        // The Diário previsto from Ajustes.
        op({
          entryId: "e5",
          column: "diario",
          description: "Previsto",
          amount: cents(4500),
          afterTotal: cents(4500),
        }),
        // A saving: its Economia cell is no line.
        op({ entryId: "e6", description: "Reserva", afterTotal: cents(99999) }),
        op({ entryId: "e6", part: 1, target: "economia", column: "saida" }),
      ],
      days,
      localDate("2026-11-12"),
    );
    expect(view).toEqual([
      {
        entryId: "e2",
        title: "Padaria",
        amount: 1890,
        where: "10\u00a0nov · Diário",
        changed: false,
      },
      {
        entryId: "e1",
        title: "Visa",
        amount: 32000,
        where: "12\u00a0nov · Saída e mais 1 linha",
        changed: false,
      },
      {
        entryId: "e6",
        title: "Reserva",
        amount: 32000,
        where: "12\u00a0nov · Saída",
        // The day's Saída holds 320,00, not the 999,99 written: changed since.
        changed: true,
      },
    ]);
  });

  it("names a moved line by where it went, and a day the sheet lost as changed", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    const days = ledger("2026-11-01", 30, 0, {
      "2026-11-14": { saida: cell(32000, [item(32000, "Aluguel")]) },
    });
    const moved = [
      // The move empties the planned day first, then writes the bank's day.
      op({
        date: localDate("2026-11-15"),
        amount: cents(0),
        description: "Aluguel",
        afterTotal: cents(0),
      }),
      op({ part: 1, date: localDate("2026-11-14"), description: "Aluguel" }),
    ];
    expect(launchedView(moved, days, localDate("2026-11-12"))).toEqual([
      expect.objectContaining({
        amount: 32000,
        where: "14\u00a0nov · Saída e mais 1 linha",
        changed: false,
      }),
    ]);
    const lost = [op({ date: localDate("2027-03-01") })];
    expect(launchedView(lost, days, localDate("2026-11-12"))[0]?.changed).toBe(true);
  });
});
