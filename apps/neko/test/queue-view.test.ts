import { cents, localDate, type SaldoWaiting } from "@neko/engine";
import { describe, expect, it } from "vitest";
import { allLaunched, draftLines } from "../src/shared/queue.ts";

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
        label: "15/10 · Saída · Reserva",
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
        label: "12/11 · Saída · Visa",
        change: "edit",
        before: 31941,
        after: 40255,
        diff: 8314,
        cell: {
          label: "Total da Saída em 12/11",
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
      note: "Reembolso igual à fatura",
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
