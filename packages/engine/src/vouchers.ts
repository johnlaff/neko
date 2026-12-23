import type { LocalDate } from "./date.ts";
import type { Cents } from "./money.ts";

/**
 * Meal vouchers (VR and VA), as the company that runs them (Alelo) shows each card. They only pay for
 * food, so they are never the owner's money here: they do not enter the sheet, the balance or the
 * ceiling, and what the company does not say (a date, an amount a day) is not worked out.
 */
export type VoucherKind = "refeicao" | "alimentacao";

export interface VoucherMove {
  readonly date: LocalDate;
  /** The store, or what the company calls a credit. */
  readonly who: string;
  /** Signed: what it did to the card. */
  readonly amount: Cents;
}

export interface VoucherCard {
  readonly kind: VoucherKind;
  readonly last4: string;
  /** The instant it was read (ISO, UTC). */
  readonly at: string;
  readonly balance: Cents;
  /** What the company suggests spending a day; null when it suggests nothing. */
  readonly daily: Cents | null;
  /** The day the last benefit came in. */
  readonly latest: LocalDate | null;
  /** The day the company expects the next one; null while it has not said. */
  readonly next: LocalDate | null;
  /** Newest first. */
  readonly moves: readonly VoucherMove[];
}

/** Whether [whole] has each of [some], two equal purchases counting as two. */
const isPartOf = (some: readonly VoucherMove[], whole: readonly VoucherMove[]) => {
  const left = whole.map((m) => `${m.amount} ${m.who}`);
  return some.every((m) => {
    const i = left.indexOf(`${m.amount} ${m.who}`);
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  });
};

/**
 * What is kept of a card's statement once it is read again. The reading is whole from its oldest day
 * on, and goes only a few months back, so what is older comes from before; of its oldest day it may
 * have lost the start, and then the day stays as it was. With no day in common, months may be missing
 * between them: only the reading stays.
 */
export const mergeStatement = (
  kept: readonly VoucherMove[],
  read: readonly VoucherMove[],
): readonly VoucherMove[] => {
  const from = read.at(-1)?.date;
  if (from === undefined) return kept;
  if ((kept[0]?.date ?? "") < from) return read;
  const on = (moves: readonly VoucherMove[]) => moves.filter((m) => m.date === from);
  const [before, now] = [on(kept), on(read)];
  return [
    ...read.filter((m) => m.date > from),
    ...(isPartOf(now, before) ? before : now),
    ...kept.filter((m) => m.date < from),
  ];
};

/**
 * Two cards of the same money: a cancelled card goes on showing the balance and the last benefit of
 * the one that took its place.
 */
const sameWallet = (a: VoucherCard, b: VoucherCard) =>
  a.kind === b.kind && a.balance === b.balance && a.latest === b.latest;

/** Of two cards of the same money, whether [a] is the one in use: nothing new comes into the other. */
const isNewer = (a: VoucherCard, b: VoucherCard) => {
  const [last, other] = [a.moves[0]?.date ?? "", b.moves[0]?.date ?? ""];
  return last === other ? a.moves.length > b.moves.length : last > other;
};

/**
 * The cards to show, Refeição first: those of the last reading, each wallet once, without the ones
 * that hold nothing and never moved. If none is left, the reading had only those, and they stay.
 */
export const vouchersNow = (cards: readonly VoucherCard[]): readonly VoucherCard[] => {
  const last = cards.reduce((at, c) => (c.at > at ? c.at : at), "");
  const wallets: VoucherCard[] = [];
  for (const card of cards.filter((c) => c.at === last)) {
    const i = wallets.findIndex((w) => sameWallet(w, card));
    const twin = wallets[i];
    if (!twin) wallets.push(card);
    else if (isNewer(card, twin)) wallets[i] = card;
  }
  const used = wallets.filter((c) => c.balance !== 0 || c.moves.length > 0);
  return (used.length > 0 ? used : wallets).sort(
    (a, b) => Number(a.kind === "alimentacao") - Number(b.kind === "alimentacao"),
  );
};
