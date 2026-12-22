import type { Cents, Change, LocalDate } from "@neko/engine";
import { toCents } from "../format.ts";
import { type Kind, PIX } from "../simText.ts";

/** Past this a typo, not a plan: R$ 10 milhões. */
const MAX_AMOUNT = 1_000_000_000;
/**
 * An amount as the owner writes it, also half typed: `250`, `1.500,50`, `1.500,`. A dot after the
 * comma (`1,500.50`), a sign or a letter is a typo, and it says so at once, while typing, so no
 * message ever appears under a finger on its way to another button.
 */
const PT_MONEY = /^\d[\d.]*(,\d{0,2})?$/;

export interface Row {
  readonly key: number;
  readonly kind: Kind;
  readonly typed: string;
  /** Parcels of a purchase, or months of money in or out. */
  readonly count: number;
  readonly date: string;
  /** What a purchase is paid with: a card's name, or Pix. */
  readonly pay: string;
}

export interface Asked {
  readonly key: number;
  readonly kind: Kind;
  readonly change: Change;
}

/** The typed amount in cents, or null while it is empty, malformed or past any plan. */
export const amountOf = (typed: string): Cents | null => {
  const t = typed.trim();
  if (!PT_MONEY.test(t)) return null;
  const c = toCents(t);
  return c && c <= MAX_AMOUNT ? (c as Cents) : null;
};

/** What is wrong with a typed amount; null while it is empty, right or on its way to right. */
export const typoOf = (typed: string): string | null => {
  const t = typed.trim();
  if (t === "") return null;
  // A zero on its way to "0,50" is not wrong yet: it only does not count.
  if (!PT_MONEY.test(t)) return "Use um valor como 1.500,00.";
  return (toCents(t) ?? 0) > MAX_AMOUNT ? "Valor alto demais para simular." : null;
};

/** The rows that say enough to simulate: an amount, and a day from today on. */
export const changesOf = (rows: readonly Row[], today: string, end: string): Asked[] =>
  rows.flatMap((r): Asked[] => {
    const amount = amountOf(r.typed);
    if (!amount) return [];
    const asked = (change: Change) => [{ key: r.key, kind: r.kind, change }];
    if (r.kind === "compra")
      return asked(
        r.pay === PIX
          ? { kind: "pix", amount }
          : { kind: "compra", amount, count: r.count, card: r.pay },
      );
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.date < today || r.date > end) return [];
    return asked({ kind: r.kind, amount, date: r.date as LocalDate, months: r.count });
  });
