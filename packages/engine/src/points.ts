import { diffDays, type LocalDate } from "./date.ts";

/**
 * The balance of a points programme (Livelo), kept from what the programme itself says: its last
 * official balance, plus what came in and minus what went out since. Points are never money here:
 * they do not enter the sheet, the balance or the ceiling.
 */
export interface PointsEvent {
  /**
   * `saldo` is the programme's own balance, which already counts the `points` a card's bill gave
   * with it (none when read on its own site); `vencimento` is points about to expire: all of them
   * from `date` on, or 0 when read on `date` that there are none. Read day by day it is one event
   * a day, all of the same instant, each with what they add up to as its `balance`.
   */
  readonly kind: "saldo" | "credito" | "troca" | "devolucao" | "vencimento";
  /**
   * The instant it was said (ISO, UTC), which orders the events: a balance of a day comes before a
   * credit of that same day's evening, so the day alone cannot tell what it already counts.
   */
  readonly at: string;
  readonly date: LocalDate;
  /** The card's bank, or the partner the points came from or went to; null for the programme. */
  readonly who: string | null;
  /** Always positive; the kind says the direction. */
  readonly points: number;
  /** In `saldo`, the balance; in a `vencimento` read day by day, the sum of its days. */
  readonly balance: number | null;
}

export interface PointsMove {
  /** `ajuste`: the official balance came different, and no event says why. */
  readonly kind: "cartao" | "credito" | "troca" | "devolucao" | "ajuste";
  readonly date: LocalDate;
  readonly who: string | null;
  /** Signed: what it did to the balance. */
  readonly points: number;
}

/** Points that expire on a day. */
export interface PointsLapse {
  readonly date: LocalDate;
  readonly points: number;
}

export interface PointsLedger {
  readonly balance: number;
  /** The day of the programme's last official balance. */
  readonly checked: LocalDate;
  /** The instant of the last event the balance counts. */
  readonly at: string;
  /** Newest first. */
  readonly moves: readonly PointsMove[];
  /** The balance was last read on the programme's own site, and no e-mail has moved it since. */
  readonly read: boolean;
  /**
   * The next points to expire, as last read: 0 when the programme said there are none. Null when
   * never read, when that is too old to hold, and once points left, by an exchange or with no word
   * of why: they may be the ones that went.
   */
  readonly expiring: PointsExpiring | null;
}

/** How many points expire in the year after `at`, when they were read, and the first day some do. */
export interface PointsExpiring extends PointsLapse {
  readonly at: string;
  /** Each day some do, the soonest first; null when only their sum was read. */
  readonly dates: readonly PointsLapse[] | null;
}

/**
 * Days a reading of none holds. The programme looks 365 days ahead; in the last 30 of them there may
 * already be points about to expire that it could not see.
 */
const NONE_HOLDS = 335;

/**
 * In the order they were said. At the same instant the official balance comes after what moves it,
 * so it already counts the rest, and of two balances the higher one does; what expires, read with
 * a balance, comes after it.
 */
const inOrder = (a: PointsEvent, b: PointsEvent): number =>
  a.at === b.at ? rank(a) - rank(b) : a.at < b.at ? -1 : 1;
const rank = (e: PointsEvent) =>
  e.kind === "vencimento" ? Number.MAX_SAFE_INTEGER : (e.balance ?? -1);

const holds = ({ points, date }: PointsLapse, today: LocalDate) =>
  points === 0 ? diffDays(date, today) < NONE_HOLDS : date >= today;

/**
 * What still expires of a reading, null when it no longer holds. A day that passed took only its own
 * points; of a sum, nobody knows how many went.
 */
const upcoming = (e: PointsExpiring, today: LocalDate): PointsExpiring | null => {
  if (!e.dates) return holds(e, today) ? e : null;
  const dates = e.dates
    .filter((d) => d.date >= today)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const [first] = dates;
  return first
    ? { ...e, date: first.date, points: dates.reduce((sum, d) => sum + d.points, 0), dates }
    : null;
};

/** Null until the programme says a balance: credits alone do not tell how many points there are. */
export const pointsLedger = (
  events: readonly PointsEvent[],
  today: LocalDate,
): PointsLedger | null => {
  const moves: PointsMove[] = [];
  let balance: number | null = null;
  let checked: LocalDate | null = null;
  let last = "";
  let read = false;
  let expiring: PointsExpiring | null = null;
  for (const e of [...events].sort(inOrder)) {
    if (e.kind === "vencimento") {
      const { at, date, points } = e;
      const before: readonly PointsLapse[] =
        expiring?.at === at && expiring.dates ? expiring.dates : [];
      expiring = {
        points: e.balance ?? points,
        date,
        at,
        dates: e.balance === null ? null : [...before, { date, points }],
      };
      continue;
    }
    last = e.at;
    read = e.kind === "saldo" && e.who === null;
    if (e.kind === "saldo") {
      const official = e.balance ?? 0;
      const gap: number = balance === null ? 0 : official - (balance + e.points);
      if (gap < 0) expiring = null;
      if (gap !== 0) moves.push({ kind: "ajuste", date: e.date, who: null, points: gap });
      if (e.points > 0) moves.push({ kind: "cartao", date: e.date, who: e.who, points: e.points });
      balance = official;
      checked = e.date;
      continue;
    }
    if (e.kind === "troca") expiring = null;
    const points = e.kind === "troca" ? -e.points : e.points;
    moves.push({ kind: e.kind, date: e.date, who: e.who, points });
    if (balance !== null) balance += points;
  }
  if (balance === null || checked === null) return null;
  return {
    balance,
    checked,
    at: last,
    moves: moves.reverse(),
    read,
    expiring: expiring && upcoming(expiring, today),
  };
};
