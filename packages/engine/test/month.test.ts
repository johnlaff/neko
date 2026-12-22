import { describe, expect, it } from "vitest";
import { cents, localDate, monthFalls, monthState, project, type Settings } from "../src/index.ts";
import { cell, item, ledger } from "./builders.ts";

const settings: Settings = {
  dailyForecast: cents(0),
  usualCard: null,
  cycleBudget: null,
  cards: [],
  othersCards: [],
};
const now = { year: 2026, month: 10, day: 5 };
const months = (opening: number, specs: Parameters<typeof ledger>[3]) =>
  project(ledger("2026-09-01", 91, opening, specs), localDate("2026-10-05"), settings).months;
const at = (ms: ReturnType<typeof months>, month: number) => {
  const m = ms.find((x) => x.month === month);
  if (!m) throw new Error(`no month ${month}`);
  return m;
};

describe("monthState", () => {
  it("paints a closed month by its own result, not by the balance it ended with", () => {
    const up = months(1_000_00, { "2026-09-10": { entrada: cell(500_00) } });
    expect(monthState(at(up, 9), now)).toEqual({ tone: "good", below: null });
    const down = months(9_000_00, { "2026-09-10": { saida: cell(500_00) } });
    expect(monthState(at(down, 9), now)).toEqual({ tone: "negative", below: null });
    // Up, and still owing: never green over a balance below zero.
    const owing = months(-900_00, { "2026-09-10": { entrada: cell(500_00) } });
    expect(monthState(at(owing, 9), now).tone).toBe("negative");
  });

  it("is neutral on a closed month with no lines or one that ended as it started", () => {
    expect(monthState(at(months(1_000_00, {}), 9), now).tone).toBe("neutral");
    const even = months(1_000_00, {
      "2026-09-10": { entrada: cell(300_00) },
      "2026-09-20": { saida: cell(300_00) },
    });
    expect(monthState(at(even, 9), now).tone).toBe("neutral");
  });

  it("is good on a month still open while no day from today on is below zero", () => {
    // It falls, and stays above zero: a fall is told in words, not by the top's colour.
    const ms = months(5_000_00, { "2026-10-20": { saida: cell(4_000_00) } });
    expect(monthState(at(ms, 10), now)).toEqual({ tone: "good", below: null });
    expect(monthState(at(ms, 11), now)).toEqual({ tone: "neutral", below: null });
  });

  it("warns of a dip below zero that the month's end hides, and says its first day", () => {
    const ms = months(1_000_00, {
      "2026-10-12": { saida: cell(1_500_00) },
      "2026-10-20": { entrada: cell(3_000_00) },
    });
    expect(monthState(at(ms, 10), now)).toEqual({ tone: "attention", below: 12 });
    // Already past it: what is behind today is not a warning.
    expect(monthState(at(ms, 10), { ...now, day: 21 })).toEqual({ tone: "good", below: null });
  });

  it("is negative on a month that ends below zero, from its first such day", () => {
    const ms = months(1_000_00, { "2026-11-10": { saida: cell(1_500_00) } });
    expect(monthState(at(ms, 11), now)).toEqual({ tone: "negative", below: 10 });
  });
});

describe("monthFalls", () => {
  it("names the two largest falls in day order, the card bills of a day together", () => {
    const m = at(
      months(10_000_00, {
        "2026-10-07": { saida: cell(1_900_00, [item(1_900_00, "Aluguel", null)]) },
        "2026-10-10": {
          saida: cell(3_200_00, [item(2_700_00, "Cartão Azul"), item(500_00, "Cartão Verde")]),
        },
        "2026-10-15": { saida: cell(200_00, [item(200_00, "Luz", null)]) },
      }),
      10,
    );
    expect(monthFalls(m)).toEqual([
      { day: 7, amount: 1_900_00, kind: "bill", cards: 0, label: "Aluguel" },
      { day: 10, amount: 3_200_00, kind: "cards", cards: 2, label: "" },
    ]);
  });

  it("counts what the balance fell, so an income on the day takes its part", () => {
    const m = at(
      months(10_000_00, {
        "2026-10-10": {
          entrada: cell(2_500_00),
          saida: cell(3_000_00, [item(3_000_00, "Reforma", null)]),
        },
        "2026-10-20": { saida: cell(1_000_00, [item(1_000_00, "IPVA", null)]) },
      }),
      10,
    );
    expect(monthFalls(m).map((f) => [f.day, f.amount])).toEqual([
      [10, 500_00],
      [20, 1_000_00],
    ]);
  });

  it("names nothing on a flat month or for falls too small to read", () => {
    expect(monthFalls(at(months(1_000_00, {}), 10))).toEqual([]);
    const m = at(
      months(1_000_00, {
        "2026-10-02": { entrada: cell(9_000_00) },
        "2026-10-08": { saida: cell(100_00, [item(100_00, "Luz", null)]) },
      }),
      10,
    );
    expect(monthFalls(m)).toEqual([]);
  });
});
