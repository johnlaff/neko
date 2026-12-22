import type { Cents } from "./money.ts";
import { sub } from "./money.ts";
import type { MonthView } from "./projection.ts";

/**
 * What the Mês screen says of one month besides its numbers: the state its top is painted in, and
 * the falls worth a name on the line of its balance. Read from the sheet's own days: nothing is
 * predicted.
 */

/**
 * `good`: a closed month that ended with more than it started, or one whose balance never goes below
 * zero from today on. `attention`: it ends above zero, but some day from today on is below it.
 * `negative`: a closed month that ended with less than it started, or one that ends below zero.
 * `neutral`: a month with no lines, or a closed one that ended as it started.
 */
export type MonthTone = "good" | "attention" | "negative" | "neutral";

export interface MonthState {
  readonly tone: MonthTone;
  /** The first day from today on that ends below zero, on a month not closed; null without one. */
  readonly below: number | null;
}

type StateOf = Pick<
  MonthView,
  "year" | "month" | "entrada" | "saida" | "diario" | "result" | "endSheet" | "days"
>;

export const monthState = (m: StateOf, today: { year: number; month: number; day: number }) => {
  const at = m.year * 12 + m.month - (today.year * 12 + today.month);
  const moved = m.entrada !== 0 || m.saida !== 0 || m.diario !== 0;
  const state = (tone: MonthTone, below: number | null = null): MonthState => ({ tone, below });
  if (at < 0) {
    if (!moved || m.result === 0) return state(m.endSheet < 0 ? "negative" : "neutral");
    return state(m.result < 0 || m.endSheet < 0 ? "negative" : "good");
  }
  const below = m.days.find((d) => (at > 0 || d.day >= today.day) && d.balance < 0)?.day ?? null;
  if (m.endSheet < 0) return state("negative", below);
  if (below !== null) return state("attention", below);
  return state(moved || at === 0 ? "good" : "neutral");
};

/** A day the balance fell by a lot, and what took most of it. */
export interface MonthFall {
  readonly day: number;
  /** How much lower the day ended than the one before. */
  readonly amount: Cents;
  /** What took most of it: the card bills together, or one line of the sheet. */
  readonly kind: "cards" | "bill" | "diario";
  /** How many card bills, when they are what it is. */
  readonly cards: number;
  /** The line's own words in the sheet; empty when it has none, and for the card bills. */
  readonly label: string;
}

/** At most this many names on the line: more would cover it. */
export const FALLS_SHOWN = 2;
/** A fall smaller than this part of the line's height is drawn, not named. */
export const FALL_SHARE = 0.2;

/** The month's largest falls, in day order: the ones that explain the shape of the line. */
export const monthFalls = (m: Pick<MonthView, "days" | "startBalance">): MonthFall[] => {
  const balances = [m.startBalance, ...m.days.map((d) => d.balance)];
  const range = Math.max(...balances) - Math.min(...balances);
  return m.days
    .flatMap((d, i): MonthFall[] => {
      const amount = sub(balances[i] ?? m.startBalance, d.balance);
      if (amount <= 0 || amount < range * FALL_SHARE) return [];
      const bills = d.moves.filter((x) => x.kind === "card");
      const cards = bills.reduce((t, x) => t + x.amount, 0);
      const largest = d.moves
        .filter((x) => x.kind === "bill" || x.kind === "diario")
        .reduce<(typeof d.moves)[number] | null>(
          (top, x) => (top === null || x.amount > top.amount ? x : top),
          null,
        );
      if (cards > 0 && cards >= (largest?.amount ?? 0))
        return [{ day: d.day, amount, kind: "cards", cards: bills.length, label: "" }];
      // A balance typed over the formula falls with nothing on the day to blame: no name to give.
      if (!largest) return [];
      const kind = largest.kind === "diario" ? "diario" : "bill";
      return [{ day: d.day, amount, kind, cards: 0, label: largest.description }];
    })
    .sort((a, b) => b.amount - a.amount || a.day - b.day)
    .slice(0, FALLS_SHOWN)
    .sort((a, b) => a.day - b.day);
};
