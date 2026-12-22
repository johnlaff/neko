import { addDays, daysInMonth, diffDays, type LocalDate, parts, ymd } from "./date.ts";
import { bankSince, type SpendInput, variableSpend } from "./forecast.ts";
import type { Ledger } from "./ledger.ts";
import { add, type Cents, cents, divFloor, sub, ZERO } from "./money.ts";
import type { OwnerMark } from "./owners.ts";
import { isSavingItem, type MonthView } from "./projection.ts";
import { monthWins, type Win } from "./recap.ts";
import { type Reserve, type ReserveStep, reserveSteps } from "./reserve.ts";
import { ownCardBills } from "./savings.ts";
import { cardsBillSpend } from "./subscriptions.ts";

/**
 * The facts behind "Virar o mês" and the moments (specs/009-momentos): what a closed month, a
 * closed year, a savings goal and the days in order amount to. All of it already happened and is on
 * the sheet or at the bank; nothing here looks ahead and nothing judges.
 */

/** The method's range for the Economia, as whole percents of the income. */
export const KEPT_RANGE = { min: 20, max: 30 } as const;
/** Months of history before a month-end balance can be called the highest one. */
export const BALANCE_RECORD_AFTER = 6;
/** Closed days, in total and not in a row, worth a moment. */
export const DAY_MARKS = [7, 30, 100, 365] as const;
/** A fact is news for this many days. */
export const NEWS_DAYS = 7;
/** Months with lines a year needs before it has a story to tell. */
const YEAR_MIN_MONTHS = 3;

const key = (m: { readonly year: number; readonly month: number }) => m.year * 12 + m.month - 1;
const moved = (m: MonthView) => m.entrada !== 0 || m.saida !== 0 || m.diario !== 0;
/** `yyyy-MM`. */
export const monthKey = (m: { readonly year: number; readonly month: number }) =>
  `${m.year}-${String(m.month).padStart(2, "0")}`;
const upTo = (months: readonly MonthView[], last: number) =>
  months.filter((m) => key(m) <= last && moved(m)).sort((a, b) => key(a) - key(b));
const outOf = (m: MonthView) => add(m.saida, m.diario);

/** The month that ended before `today`'s. */
export const monthBefore = (today: LocalDate): { year: number; month: number } => {
  const { year, month } = parts(today);
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
};

/** A month-end balance, for the line of the highest one. */
export interface MonthEndPoint {
  readonly year: number;
  readonly month: number;
  readonly balance: Cents;
}

export interface MonthClose {
  readonly year: number;
  readonly month: number;
  /** The month's last day. */
  readonly lastDay: number;
  /** The sheet's balance on it. */
  readonly balance: Cents;
  readonly entrada: Cents;
  /** Saída plus Diário. */
  readonly saiu: Cents;
  readonly result: Cents;
  /** Days that ended below zero. */
  readonly redDays: number;
  readonly saved: Cents;
  readonly savedShare: number | null;
  readonly ownIncome: Cents;
  /** Which month of the year inside the method's range it is, from 1; null out of the range. */
  readonly inRange: number | null;
  /** The balance is the highest of all month ends so far; `ends` are all of them, this one last. */
  readonly record: {
    readonly before: MonthEndPoint;
    readonly ends: readonly MonthEndPoint[];
  } | null;
  readonly wins: readonly Win[];
}

const inRange = (m: MonthView) =>
  m.savedShare !== null && m.savedShare >= KEPT_RANGE.min && m.savedShare <= KEPT_RANGE.max;

/**
 * A closed month in facts, or null when the sheet has no lines for it or it ended below zero: a
 * month in the red is never a story. The caller passes only closed months.
 */
export const monthClose = (
  months: readonly MonthView[],
  year: number,
  month: number,
): MonthClose | null => {
  const at = key({ year, month });
  const lived = upTo(months, at);
  const m = lived.at(-1);
  if (!m || key(m) !== at || m.endSheet < 0) return null;
  const ends = lived.map((x) => ({ year: x.year, month: x.month, balance: x.endSheet }));
  const before = ends
    .slice(0, -1)
    .reduce<MonthEndPoint | null>((top, x) => (!top || x.balance > top.balance ? x : top), null);
  return {
    year,
    month,
    lastDay: daysInMonth(year, month),
    balance: m.endSheet,
    entrada: m.entrada,
    saiu: outOf(m),
    result: m.result,
    redDays: m.days.filter((d) => d.balance < 0).length,
    saved: m.saved,
    savedShare: m.savedShare,
    ownIncome: m.ownIncome,
    inRange: inRange(m) ? lived.filter((x) => x.year === year && inRange(x)).length : null,
    record:
      before && ends.length >= BALANCE_RECORD_AFTER && m.endSheet > before.balance
        ? { before, ends }
        : null,
    wins: monthWins(months, year, month),
  };
};

/** What the ceiling's measure (`CanSpend.mode` "cards") came to in the month that closed. */
export interface ClosedSpend {
  /** `yyyy-MM`. */
  readonly month: string;
  /** The owner's bills due in the month after. */
  readonly bills: Cents;
  /** The month's Pix the sheet did not plan. */
  readonly pix: Cents;
}

/**
 * The closed month against the ceiling, counted as Hoje counted it day by day. Null when the bank
 * does not cover the whole cycle of those bills: part of a bill would look like money left over.
 */
export const closedSpend = (
  input: SpendInput,
  marks: readonly OwnerMark[] = [],
): ClosedSpend | null => {
  const closed = monthBefore(input.today);
  const from = ymd(closed.year, closed.month, 1);
  const to = addDays(from, daysInMonth(closed.year, closed.month));
  const since = bankSince(input);
  // A bill due in the month after can start more than a month before the closed month began.
  if (!since || since > addDays(from, -31)) return null;
  return {
    month: monthKey(closed),
    bills: cardsBillSpend(input.lines, to.slice(0, 7), input.othersCards, marks),
    pix: variableSpend(input, from, to).pix,
  };
};

/** What one day put in the reserve, less what it took out. */
export interface KeptDay {
  readonly date: LocalDate;
  readonly amount: Cents;
}

/** Each day of the last week, today included, that moved the reserve, in order. */
export const keptLately = (ledger: Ledger, today: LocalDate): KeptDay[] => {
  const from = addDays(today, 1 - NEWS_DAYS);
  return ledger
    .filter((r) => r.date >= from && r.date <= today)
    .map((r) => {
      const sum = (column: "saida" | "entrada") =>
        add(ZERO, ...r[column].items.filter(isSavingItem).map((i) => i.amount));
      return { date: r.date, amount: sub(sum("saida"), sum("entrada")) };
    })
    .filter((x) => x.amount !== 0)
    .sort((a, b) => a.date.localeCompare(b.date));
};

export interface GoalReached {
  readonly step: ReserveStep;
  /** The day that took the reserve past it. */
  readonly on: LocalDate;
  /** The step's place, from 1, among `steps`. */
  readonly index: number;
  readonly steps: readonly ReserveStep[];
  readonly kept: Cents;
  readonly next: ReserveStep | null;
  readonly missing: Cents;
}

/**
 * The goal that what was kept lately crossed, the highest one when it crossed two; null when it
 * crossed none. The cost of living is the same before and after, so a cheaper month alone never
 * counts as reaching a goal.
 */
export const goalReached = (r: Reserve, lately: readonly KeptDay[]): GoalReached | null => {
  const now = reserveSteps(r);
  const step = now.steps[now.reached - 1];
  let kept = sub(r.kept, add(ZERO, ...lately.map((x) => x.amount)));
  const past = () => reserveSteps({ ...r, kept }).reached >= now.reached;
  if (!step || past()) return null;
  const day = lately.find((x) => {
    kept = add(kept, x.amount);
    return past();
  });
  if (!day) return null;
  return {
    step,
    on: day.date,
    index: now.reached,
    steps: now.steps,
    kept: r.kept,
    next: now.next,
    missing: now.missing,
  };
};

/** The days the sheet was put in order, counted and not in a row. */
export interface DayCounts {
  readonly total: number;
  /** The first of them; null with none. */
  readonly since: LocalDate | null;
  /** By month, `yyyy-MM`. */
  readonly months: Readonly<Record<string, number>>;
  /** The longest run (`Habit.best`). */
  readonly best: number;
  /** The mark the total reached within the last week, and the day it did. */
  readonly mark: { readonly days: number; readonly date: LocalDate } | null;
}

/** `edits` and `checks` as `habit` takes them: the same days count. */
export const dayCounts = (
  edits: readonly LocalDate[],
  checks: readonly LocalDate[],
  today: LocalDate,
  best: number,
): DayCounts => {
  const days = [...new Set([...edits, ...checks])].filter((d) => d <= today).sort();
  const months: Record<string, number> = {};
  for (const d of days) months[d.slice(0, 7)] = (months[d.slice(0, 7)] ?? 0) + 1;
  const mark = DAY_MARKS.flatMap((n) => {
    const date = days[n - 1];
    return date && diffDays(date, today) < NEWS_DAYS ? [{ days: n, date }] : [];
  }).at(-1);
  return { total: days.length, since: days[0] ?? null, months, best, mark: mark ?? null };
};

/** One month of a closed year. */
export interface YearMonth {
  readonly month: number;
  readonly entrada: Cents;
  readonly saiu: Cents;
  readonly sobra: Cents;
  /** Bills due in it on the owner's own cards. */
  readonly bills: Cents;
}

export interface YearRecap {
  readonly year: number;
  /** The months with lines, in order. */
  readonly months: readonly YearMonth[];
  readonly entrada: Cents;
  readonly saiu: Cents;
  readonly sobra: Cents;
  readonly bills: Cents;
  /** The mean of the months with a bill; zero without any. */
  readonly billsAverage: Cents;
  /** The month with the most left over; null when none had anything left. */
  readonly best: YearMonth | null;
  /** Months whose own bills fit today's ceiling; null without a ceiling. */
  readonly under: { readonly ceiling: Cents; readonly months: readonly number[] } | null;
  readonly saved: Cents;
  /** saved over the year's own income, as a whole percent. */
  readonly savedShare: number | null;
}

/** A closed year in facts; null with too few months on the sheet to tell one. */
export const yearRecap = (
  months: readonly MonthView[],
  year: number,
  ceiling: Cents | null,
): YearRecap | null => {
  const lived = months.filter((m) => m.year === year && moved(m)).sort((a, b) => a.month - b.month);
  if (lived.length < YEAR_MIN_MONTHS) return null;
  const bills = new Map(ownCardBills(lived).map((b) => [b.month, b.amount]));
  const all = lived.map(
    (m): YearMonth => ({
      month: m.month,
      entrada: m.entrada,
      saiu: outOf(m),
      sobra: m.sobra,
      bills: bills.get(monthKey(m)) ?? ZERO,
    }),
  );
  const sum = (of: (m: YearMonth) => Cents) => add(ZERO, ...all.map(of));
  const top = all.reduce((a, b) => (b.sobra > a.sobra ? b : a));
  const billed = all.filter((m) => m.bills > 0);
  const own = add(ZERO, ...lived.map((m) => m.ownIncome));
  const saved = add(ZERO, ...lived.map((m) => m.saved));
  return {
    year,
    months: all,
    entrada: sum((m) => m.entrada),
    saiu: sum((m) => m.saiu),
    sobra: sum((m) => m.sobra),
    bills: sum((m) => m.bills),
    billsAverage: divFloor(
      sum((m) => m.bills),
      Math.max(1, billed.length),
    ),
    best: top.sobra > 0 ? top : null,
    under:
      ceiling === null
        ? null
        : { ceiling, months: all.filter((m) => m.bills <= ceiling).map((m) => m.month) },
    saved: cents(saved),
    savedShare: own > 0 ? Math.round((saved * 100) / own) : null,
  };
};
