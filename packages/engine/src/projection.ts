import { checkBalances } from "./balance.ts";
import { type Fixed, monthFixed, monthOutflows, type Outflow, UNITEMIZED } from "./breakdown.ts";
import {
  billLines,
  billOnSheet,
  type CardConfig,
  type Cycle,
  cycleContaining,
  cycleForDueMonth,
  isCardItem,
  normalizeName,
} from "./cards.ts";
import { addDays, daysInMonth, diffDays, type LocalDate, parts, ymd } from "./date.ts";
import { realDiario } from "./forecast.ts";
import { type HealthIssue, missingBills, sheetHealth } from "./health.ts";
import { firstUnplannedMonth, type Insight, insights } from "./insights.ts";
import { type CellRef, forecastIn, type Ledger, type NoteItem } from "./ledger.ts";
import { add, type Cents, cents, divFloor, mul, sub, ZERO } from "./money.ts";
import { paybackName, paybackPerson } from "./owners.ts";
import { type MonthRecap, monthRecap } from "./recap.ts";
import { type Reserve, reserve, type YearTotals, yearTotals } from "./reserve.ts";
import { ceilingHeld, ownCardBills, type Saving, saveable } from "./savings.ts";
import { type DayMove, type ThermoDay, thermometer } from "./thermometer.ts";

export interface Settings {
  /** Expected variable spending per day (the method's "diário"). Null: inferred from past bills. */
  readonly dailyForecast: Cents | null;
  /** Card whose cycle sets the pace in "Ainda cabem". Null: the card with the largest bills. */
  readonly usualCard: string | null;
  /**
   * The month's ceiling: the owner's bills due next month (all his cards, not someone else's) and
   * this month's Pix the sheet did not plan. With the bank (`cardsSpent`, `pixSpent`) Hoje shows
   * what still fits; without it, the usual card's cycle. Null: diário × days in the cycle.
   */
  readonly cycleBudget: Cents | null;
  /**
   * What the bank already puts on the owner's bills due next month: purchases, parcels and
   * subscriptions (`cardsBillSpend`). Null without a bank.
   */
  readonly cardsSpent?: Cents | null;
  /** Pix, debit and cash this month that nothing in the sheet planned (`variableSpend`). */
  readonly pixSpent?: Cents | null;
  readonly cards: readonly CardConfig[];
  /** Cards someone else pays (e.g. a partner's card): left out of your spending pace. */
  readonly othersCards: readonly string[];
  /**
   * People who pay back part of the owner's purchases (Faturas › De quem é): an Entrada named
   * after one ("Graphisoft Lia") is a payback, not income.
   */
  readonly people?: readonly string[];
  /**
   * The Diário previsto is on (specs/005-lancamentos, Fase 3): "Ainda cabem" follows the month,
   * the day's value against what the bank shows spent this month before today.
   */
  readonly previsto?: { readonly value: Cents; readonly spent: Cents } | null;
}

export interface CardView {
  readonly card: CardConfig;
  readonly cycle: Cycle;
  /** What the sheet already holds for this bill. */
  readonly onSheet: Cents;
  /** Days left in the cycle, today and the closing day included. */
  readonly closesInDays: number;
  /** Days from a purchase made today to the bill that pays it. */
  readonly payInDays: number;
  /** Day of the month right after closing: purchases then wait the longest to be paid. */
  readonly bestDay: number;
  /** The next such day, from today on: the day after this cycle closes. */
  readonly bestDate: LocalDate;
  readonly reimbursed: boolean;
  /** Paid by someone else, per settings. */
  readonly others: boolean;
  readonly usual: boolean;
}

export interface CanSpend {
  /**
   * `cycle`: the usual card's bill against its plan for the cycle. `month`: with the Diário
   * previsto on, the month's spending (cards and Pix, as the bank shows it) against the Diário.
   * `cards`: the owner's bills due next month, all his cards, against the ceiling set for them.
   */
  readonly mode: "cycle" | "month" | "cards";
  readonly card: string;
  readonly budget: Cents;
  readonly budgetSource: "configured" | "diario";
  readonly accumulated: Cents;
  /** What still fits: the budget minus what was spent, zero once past it. */
  readonly left: Cents;
  /**
   * `left` over the days left, today included: "R$ 81,95 por dia até o fim do mês", said on Hoje
   * only while the month is ahead of the Diário. A reading of what is left, not a new Diário: the
   * value on the sheet does not change with a day above it (Breno, "ajuste automático do diário").
   */
  readonly perDay: Cents;
  /** How much of the budget is used, as a whole percent (`usedPercent`); null without a budget. */
  readonly usedPercent: number | null;
  readonly daysLeft: number;
  readonly closing: LocalDate;
  /** When this bill leaves the account. */
  readonly due: LocalDate;
  readonly cycleDays: number;
  /** Share of the budget the cycle allows up to today, spread evenly over its days. */
  readonly paceExpected: Cents;
  /** paceExpected − accumulated: positive is room under the pace, negative is ahead of it. */
  readonly paceGap: Cents;
  /** How much the bill already passed the cycle budget; zero while under it. */
  readonly overBy: Cents;
  /** Days without spending that would bring the month back to the pace; 0 when on it. */
  readonly daysBehind: number;
  /** `cards`: the last mark of the ceiling the month reached, for the 50/75/100% warnings. */
  readonly used?: 0 | 50 | 75 | 100;
  /** `cards`: `accumulated` in its two parts, next month's bills and this month's Pix. */
  readonly bills?: Cents;
  readonly pix?: Cents;
  /** `cycle`: the usual card's closing day is a guess (due day − 7), so its date is marked. */
  readonly closingEstimated?: boolean;
}

/**
 * The last of 50%, 75% and 100% of the ceiling that the spending reached; 0 below half, and with
 * nothing spent (a ceiling of zero is not reached before the first purchase).
 */
export const ceilingMark = (spent: Cents, budget: Cents): 0 | 50 | 75 | 100 => {
  if (spent <= 0) return 0;
  return spent >= budget ? 100 : spent * 4 >= budget * 3 ? 75 : spent * 2 >= budget ? 50 : 0;
};

export interface Simulation {
  /** Budget left for the cycle after the purchase; below zero when it goes past it. */
  readonly remaining: Cents;
  readonly due: LocalDate;
}

/** A purchase made today on the usual card: what is left of the plan after it. */
export const simulatePurchase = (cs: CanSpend, amount: Cents): Simulation => ({
  remaining: sub(sub(cs.budget, cs.accumulated), amount),
  due: cs.due,
});

/**
 * The budget used, as a whole percent, rounded down so it never says 75% before the top turns amber
 * nor 100% while something still fits; past the budget it is at least 101. Null without a budget.
 */
export const usedPercent = (spent: Cents, budget: Cents): number | null => {
  if (budget <= 0) return null;
  const share = Math.max(0, Math.floor((spent * 100) / budget));
  return spent > budget ? Math.max(101, share) : share;
};

/** Where spending stands against a budget: what still fits, or by how much it went past. */
const standing = (budget: Cents, spent: Cents, daysLeft: number) => {
  const left = spent < budget ? sub(budget, spent) : ZERO;
  return {
    left,
    overBy: spent > budget ? sub(spent, budget) : ZERO,
    perDay: divFloor(left, Math.max(1, daysLeft)),
    usedPercent: usedPercent(spent, budget),
  };
};

/** A closed bill of the usual card, as the sheet holds it. */
export interface PastBill {
  readonly due: LocalDate;
  readonly amount: Cents;
}

export interface MonthView {
  readonly year: number;
  readonly month: number;
  readonly entrada: Cents;
  readonly saida: Cents;
  readonly diario: Cents;
  readonly sobra: Cents;
  readonly startBalance: Cents;
  /** The sheet's balance on the month's last day: Neko adds nothing of its own to it. */
  readonly endSheet: Cents;
  /**
   * endSheet minus startBalance: the method's "performance", whether the month made a profit or
   * a loss (aulas/02 … 03-aula-3-analises-e-cenarios [01:26]).
   */
  readonly result: Cents;
  /** The month's Saída by description, largest first. */
  readonly outflows: readonly Outflow[];
  readonly fixed: readonly Fixed[];
  /** Sum of `fixed`: what the month commits to before any day-to-day spending. */
  readonly fixedTotal: Cents;
  /** Every day of the month on the termômetro, in order. */
  readonly days: readonly ThermoDay[];
  /**
   * Saída lines under a `Reserva:` header: money kept, not spent. The method's Economia
   * (aulas/02 … 03-aula-3-analises-e-cenarios [18:58]).
   */
  readonly saved: Cents;
  /**
   * saved / ownIncome as a whole percent, rounded; null without income. The method aims at 20–30%
   * and takes paybacks off the income it counts this over.
   */
  readonly savedShare: number | null;
  /** `saved` from lines dated up to today only: what has really been put away so far. */
  readonly savedToDate: Cents;
  /** `ownIncome` from lines dated up to today only. */
  readonly entradaToDate: Cents;
  /**
   * Saída plus diário minus what was saved, a card someone else pays and what is paid back: what
   * the month cost you to live (curso 05, aula 01).
   */
  readonly livingCost: Cents;
  /**
   * Entrada without the money that only pays something back (a reimbursed bill, someone's card or
   * part of a purchase, a repasse) nor money drawn from the reserve.
   */
  readonly ownIncome: Cents;
  /**
   * The method's diário médio real (app do Breno, aula 4): what a day really cost. The diário
   * spent so far over the days gone, plus your card bills due in the month over all its days:
   * for whoever pays by card the bills are the diário (the same reading as the inferred diário),
   * and a bill is a whole month of purchases. Previsto lines are not spending. Null on a month
   * still ahead.
   */
  readonly dailyAverage: Cents | null;
  /** Saída already on the sheet without what is paid back or kept: the income it already takes. */
  readonly committed: Cents;
}

/**
 * `Reserva:`, `RESERVA DE EMERGÊNCIA` and the like, however the owner spells the header. Only
 * the reserve counts as kept: lines under `Investimento:` hold things like a pension plan or a
 * course, money that left the account and cannot be drawn on the spot (curso 05, aula 01).
 */
export const isSavingItem = (i: NoteItem): boolean => i.section?.startsWith("reserva") ?? false;

export interface UpcomingItem {
  readonly date: LocalDate;
  readonly description: string;
  readonly amount: Cents;
  readonly kind: "card" | "bill" | "income";
}

/** One card line on a due date, as the sheet holds it. */
export interface BillLine {
  readonly due: LocalDate;
  readonly card: string;
  readonly amount: Cents;
  readonly reimbursed: boolean;
}

/** Where a bill stands today, from its card's dates. */
export type BillState = "due" | "closed" | "open" | "future";

/** One card's bill in a month, as the sheet holds it. */
export interface InvoiceCard {
  readonly card: string;
  readonly cycle: Cycle;
  readonly amount: Cents;
  /** `due`: its due day passed. `closed`: closed, not due yet. `open`: takes purchases today. */
  readonly state: BillState;
  /** Days left until it closes, today and the closing day included; 0 unless open. */
  readonly closesInDays: number;
  readonly closingEstimated: boolean;
  readonly reimbursed: boolean;
  /** The day of the Entrada that pays it back; null when none does, or when only a tag says so. */
  readonly payback: LocalDate | null;
  readonly others: boolean;
}

/** Every card due in one month: what leaves the account for cards that month. */
export interface InvoiceMonth {
  /** Due month, `YYYY-MM`. */
  readonly month: string;
  readonly total: Cents;
  /** Cards with a line that month, by due day. */
  readonly cards: readonly InvoiceCard[];
}

export interface Projection {
  readonly today: LocalDate;
  readonly balanceToday: Cents | null;
  /** Today's Data cell, to open the sheet right on today's row. */
  readonly todayRef: CellRef | null;
  /** Today's diário already has a value, so the day's spending is on the sheet. */
  readonly todayLogged: boolean;
  readonly dailyForecast: Cents;
  readonly dailyForecastSource: "configured" | "inferred";
  readonly canSpend: CanSpend | null;
  readonly cards: readonly CardView[];
  readonly months: readonly MonthView[];
  readonly upcoming: readonly UpcomingItem[];
  /** Card lines due from 3 months before today to 3 months after, for the bills history. */
  readonly bills: readonly BillLine[];
  /** Up to 6 bills of the usual card before the open one, oldest first. */
  readonly history: readonly PastBill[];
  /** Card bills by due month, from 6 months before today's up to the last one with a bill. */
  readonly invoices: readonly InvoiceMonth[];
  /** The month of the next bill still to pay (the last month when all are paid); null without bills. */
  readonly invoiceMonth: string | null;
  /** Mean of the non-empty months in `invoices` before today's; null when there is none. */
  readonly invoicesAverage: Cents | null;
  /** Mean of the non-empty bills in `history`; null when there is none. */
  readonly historyAverage: Cents | null;
  /** Open bill of the usual card, as on the sheet, minus historyAverage; null without history. */
  readonly openVsAverage: Cents | null;
  readonly health: readonly HealthIssue[];
  /** How much the flow lets you set aside on the next payday; null when it does not. */
  readonly saving: Saving | null;
  /** Actionable warnings, worst first; empty when all is calm. */
  readonly insights: readonly Insight[];
  /** The method's emergency reserve from the sheet's months; null before a month closed. */
  readonly reserve: Reserve | null;
  /** The Economia tab: each year's entradas and what was kept, oldest first. */
  readonly years: readonly YearTotals[];
  /** The month that just closed, during the first week of the next; null otherwise. */
  readonly recap: MonthRecap | null;
}

const UPCOMING_DAYS = 7;
const HISTORY_BILLS = 6;
// Nine columns at most: on a phone each month's label still fits on one line.
const INVOICE_MONTHS_BACK = 5;
const INVOICE_MONTHS_AHEAD = 3;

const averageOf = (xs: Cents[]): Cents | null =>
  xs.length === 0 ? null : cents(Math.round(add(...xs) / xs.length));

const REIMBURSE_WINDOW_DAYS = 15;

/**
 * Card lines someone else pays back: tagged `#reembolso` in the note, or matched by an Entrada
 * line of the same amount within 15 days of the due date (each Entrada pays back one line).
 * Either way they net to zero for your own spending. `paybacks` are the Entrada lines matched, and
 * `on` the day of each card line's.
 */
export const reimbursements = (
  ledger: Ledger,
): {
  readonly lines: Set<NoteItem>;
  readonly paybacks: Set<NoteItem>;
  readonly on: Map<NoteItem, LocalDate>;
} => {
  const out = new Set<NoteItem>();
  const on = new Map<NoteItem, LocalDate>();
  const used = new Set<NoteItem>();
  ledger.forEach((row, i) => {
    for (const item of row.saida.items) {
      if (!isCardItem(item) || item.amount === 0) continue;
      if (/#reembolso\b/i.test(item.description)) {
        out.add(item);
        continue;
      }
      // Same day first, then outward, so the closest Entrada wins.
      for (let k = 0; k <= REIMBURSE_WINDOW_DAYS; k++) {
        const match = [ledger[i + k], ledger[i - k]]
          .flatMap((r) => r?.entrada.items.map((e) => ({ e, date: r.date })) ?? [])
          .find(({ e }) => e.amount === item.amount && !used.has(e));
        if (match) {
          used.add(match.e);
          out.add(item);
          on.set(item, match.date);
          break;
        }
      }
    }
  });
  return { lines: out, paybacks: used, on };
};

export const findReimbursed = (ledger: Ledger): Set<NoteItem> => reimbursements(ledger).lines;

/**
 * A Saída paid back the same day by an Entrada of the same name and amount (a loan installment
 * someone else pays): both lines, which net to zero.
 */
const passThrough = (row: Ledger[number]): Set<NoteItem> => {
  const out = new Set<NoteItem>();
  const key = (i: NoteItem) => `${normalizeName(i.description)}|${i.amount}`;
  for (const o of row.saida.items) {
    if (o.amount === 0 || out.has(o)) continue;
    const back = row.entrada.items.find((e) => !out.has(e) && key(e) === key(o));
    if (back) {
      out.add(o);
      out.add(back);
    }
  }
  return out;
};

/** Card lines that are not your own spending: paid back, or on a card someone else pays. */
export const notMyCardLines = (
  ledger: Ledger,
  othersCards: readonly string[],
  reimbursed: Set<NoteItem> = findReimbursed(ledger),
): Set<NoteItem> => {
  const others = new Set(othersCards.map(normalizeName));
  const out = new Set(reimbursed);
  for (const row of ledger)
    for (const i of row.saida.items)
      if (isCardItem(i) && others.has(normalizeName(i.description))) out.add(i);
  return out;
};

/** Average daily card spending over the last 3 full months before today, rounded up to reais. */
export const inferDailyForecast = (
  ledger: Ledger,
  today: LocalDate,
  notMine: Set<NoteItem> = findReimbursed(ledger),
): Cents => {
  const { year, month } = parts(today);
  const from = `${month <= 3 ? year - 1 : year}-${String(((month - 4 + 12) % 12) + 1).padStart(2, "0")}-01`;
  const to = `${year}-${String(month).padStart(2, "0")}-01`;
  let total = 0;
  let days = 0;
  for (const row of ledger) {
    if (row.date < from || row.date >= to) continue;
    days++;
    const skip = notMine;
    for (const item of row.saida.items)
      if (isCardItem(item) && !skip.has(item)) total += item.amount;
    total += row.diario.amount;
  }
  if (days === 0) return ZERO;
  return cents(Math.ceil(total / days / 100) * 100);
};

const pickUsualCard = (
  ledger: Ledger,
  cards: readonly CardConfig[],
  today: LocalDate,
  reimbursed: Set<NoteItem>,
) => {
  const totals = new Map<string, number>();
  for (const row of ledger) {
    if (row.date >= today || diffDays(row.date, today) > 120) continue;
    const skip = reimbursed;
    for (const item of row.saida.items) {
      if (!isCardItem(item) || skip.has(item)) continue;
      const key = normalizeName(item.description);
      totals.set(key, (totals.get(key) ?? 0) + item.amount);
    }
  }
  let best: CardConfig | null = null;
  for (const c of cards) {
    if (
      !best ||
      (totals.get(normalizeName(c.name)) ?? 0) > (totals.get(normalizeName(best.name)) ?? 0)
    )
      best = c;
  }
  return best;
};

/** A cell's note lines as moves, plus whatever part of its amount no line explains. */
const cellMoves = (
  cell: Ledger[number]["entrada"],
  kind: (i: NoteItem) => "income" | "bill" | "card",
): DayMove[] => {
  const moves: DayMove[] = cell.items
    .filter((i) => i.amount !== 0)
    .map((i) => ({ kind: kind(i), description: i.description, amount: i.amount }));
  const rest = sub(cell.amount, add(ZERO, ...cell.items.map((i) => i.amount)));
  if (rest !== 0)
    moves.push({
      kind: kind({ amount: rest, description: "", section: null }),
      description: "",
      amount: rest,
    });
  return moves;
};

export const billState = (cycle: Cycle, today: LocalDate): BillState =>
  cycle.due < today
    ? "due"
    : cycle.closing < today
      ? "closed"
      : cycle.start < today
        ? "open"
        : "future";

/**
 * The sheet's card lines by due month. A month the sheet has no row for is left out, and so are
 * empty months after the last one with a bill: they say nothing yet.
 */
const invoiceMonths = (
  ledger: Ledger,
  cards: readonly CardConfig[],
  today: LocalDate,
  others: ReadonlySet<string>,
  { lines: reimbursed, on }: ReturnType<typeof reimbursements>,
): InvoiceMonth[] => {
  const { year, month } = parts(today);
  const out: InvoiceMonth[] = [];
  for (let k = -INVOICE_MONTHS_BACK; k <= INVOICE_MONTHS_AHEAD; k++) {
    const i = year * 12 + (month - 1) + k;
    const [y, m] = [Math.floor(i / 12), (i % 12) + 1];
    const lines: InvoiceCard[] = [];
    let known = false;
    for (const card of cards) {
      const cycle = cycleForDueMonth(card, y, m);
      const items = billLines(ledger, card, cycle.due, cycle.due <= today);
      if (items === null) continue;
      known = true;
      const amount = add(ZERO, ...items.map((i) => i.amount));
      if (amount === 0) continue;
      const key = normalizeName(card.name);
      const state = billState(cycle, today);
      lines.push({
        card: card.name,
        cycle,
        amount,
        state,
        closesInDays: state === "open" ? diffDays(today, cycle.closing) + 1 : 0,
        closingEstimated: card.closingEstimated,
        reimbursed: items.some((it) => reimbursed.has(it)),
        payback:
          items
            .flatMap((it) => on.get(it) ?? [])
            .sort()
            .at(-1) ?? null,
        others: others.has(key),
      });
    }
    if (!known) continue;
    lines.sort((a, b) => a.cycle.due.localeCompare(b.cycle.due) || a.card.localeCompare(b.card));
    out.push({
      month: `${y}-${String(m).padStart(2, "0")}`,
      total: add(ZERO, ...lines.map((l) => l.amount)),
      cards: lines,
    });
  }
  while (out.length > 0 && out.at(-1)?.total === 0 && (out.at(-1)?.month ?? "") > today) out.pop();
  return out;
};

export const project = (ledger: Ledger, today: LocalDate, settings: Settings): Projection => {
  const last = ledger.at(-1);
  if (!last) throw new Error("empty ledger");
  const byDate = new Map(ledger.map((r) => [r.date, r]));
  const computed = new Map(checkBalances(ledger).map((c) => [c.row.date, c.computed]));
  const sheetBalance = (d: LocalDate): Cents => byDate.get(d)?.saldo ?? computed.get(d) ?? ZERO;

  const others = new Set(settings.othersCards.map(normalizeName));
  const back = reimbursements(ledger);
  const { lines: reimbursed, paybacks } = back;
  const notMine = notMyCardLines(ledger, settings.othersCards, reimbursed);
  const dailyForecast = settings.dailyForecast ?? inferDailyForecast(ledger, today, notMine);
  const usual =
    (settings.usualCard &&
      settings.cards.find(
        (c) => normalizeName(c.name) === normalizeName(settings.usualCard ?? ""),
      )) ||
    pickUsualCard(ledger, settings.cards, today, notMine);

  const cards: CardView[] = settings.cards.map((card) => {
    const cycle = cycleContaining(card, today);
    const row = byDate.get(cycle.due);
    const onSheet = billOnSheet(ledger, card, cycle.due) ?? ZERO;
    const isUsual = usual !== null && normalizeName(card.name) === normalizeName(usual.name);
    const isReimbursed =
      row?.saida.items.some(
        (i) => reimbursed.has(i) && normalizeName(i.description) === normalizeName(card.name),
      ) ?? false;
    return {
      card,
      cycle,
      onSheet,
      closesInDays: diffDays(today, cycle.closing) + 1,
      payInDays: diffDays(today, cycle.due),
      bestDay: parts(addDays(cycle.closing, 1)).day,
      bestDate: addDays(cycle.closing, 1),
      reimbursed: isReimbursed,
      others: others.has(normalizeName(card.name)),
      usual: isUsual,
    };
  });

  let canSpend: CanSpend | null = null;
  const usualView = cards.find((c) => c.usual);
  const previsto = settings.previsto;
  if (previsto && previsto.value > 0) {
    // The month, day by day: what the bank shows spent before today against the Diário.
    const { year, month, day } = parts(today);
    const monthDays = daysInMonth(year, month);
    const budget = mul(previsto.value, monthDays);
    const daysLeft = monthDays - day + 1;
    const paceExpected = mul(previsto.value, day - 1);
    const paceGap = sub(paceExpected, previsto.spent);
    const closing = ymd(year, month, monthDays);
    canSpend = {
      mode: "month",
      card: usualView?.card.name ?? "",
      budget,
      budgetSource: "diario",
      accumulated: previsto.spent,
      ...standing(budget, previsto.spent, daysLeft),
      daysLeft,
      closing,
      due: usualView?.cycle.due ?? closing,
      cycleDays: monthDays,
      paceExpected,
      paceGap,
      daysBehind: paceGap < 0 ? Math.ceil(-paceGap / previsto.value) : 0,
    };
  } else if (settings.cycleBudget !== null && settings.cardsSpent != null) {
    // Next month's bills on all the owner's cards and this month's unplanned Pix: what the bank
    // already shows against the ceiling. Parcels and subscriptions sit on a bill from the start, so
    // there is no even pace: the dot stands where the spending is.
    const { year, month, day } = parts(today);
    const monthDays = daysInMonth(year, month);
    const budget = settings.cycleBudget;
    const pix = settings.pixSpent ?? ZERO;
    const spent = add(settings.cardsSpent, pix);
    const daysLeft = monthDays - day + 1;
    const closing = ymd(year, month, monthDays);
    const next = parts(addDays(closing, 1));
    canSpend = {
      mode: "cards",
      card: "",
      budget,
      budgetSource: "configured",
      accumulated: spent,
      ...standing(budget, spent, daysLeft),
      daysLeft,
      closing,
      due: ymd(next.year, next.month, daysInMonth(next.year, next.month)),
      cycleDays: monthDays,
      paceExpected: spent,
      paceGap: ZERO,
      daysBehind: 0,
      used: ceilingMark(spent, budget),
      bills: settings.cardsSpent,
      pix,
    };
  } else if (usualView) {
    const cycleDays = diffDays(usualView.cycle.start, usualView.cycle.closing);
    const budget = settings.cycleBudget ?? mul(dailyForecast, cycleDays);
    const daysLeft = Math.max(1, usualView.closesInDays);
    const daysIn = Math.min(cycleDays, Math.max(0, cycleDays - daysLeft + 1));
    canSpend = {
      mode: "cycle",
      card: usualView.card.name,
      budget,
      budgetSource: settings.cycleBudget === null ? "diario" : "configured",
      accumulated: usualView.onSheet,
      ...standing(budget, usualView.onSheet, daysLeft),
      daysLeft,
      closing: usualView.cycle.closing,
      closingEstimated: usualView.card.closingEstimated,
      due: usualView.cycle.due,
      cycleDays,
      paceExpected: divFloor(mul(budget, daysIn), cycleDays),
      paceGap: sub(divFloor(mul(budget, daysIn), cycleDays), usualView.onSheet),
      daysBehind: 0,
    };
  }

  const history: PastBill[] = [];
  if (usualView) {
    let cycle = usualView.cycle;
    for (let i = 0; i < HISTORY_BILLS; i++) {
      cycle = cycleContaining(usualView.card, cycle.start);
      const amount = billOnSheet(ledger, usualView.card, cycle.due, cycle.due <= today);
      if (amount === null) break;
      history.unshift({ due: cycle.due, amount });
    }
  }

  const cardNames = settings.cards.map((c) => c.name);
  const people = settings.people ?? [];
  const months: MonthView[] = [];
  // Per month, for the diário médio: real diário up to today and your card bills.
  const spent: { diario: Cents; cards: Cents }[] = [];
  for (const row of ledger) {
    const { year, month } = parts(row.date);
    let m = months.at(-1);
    if (!m || m.year !== year || m.month !== month) {
      const prev = addDays(row.date, -1);
      const fixed = monthFixed(ledger, year, month, cardNames);
      m = {
        year,
        month,
        entrada: ZERO,
        saida: ZERO,
        diario: ZERO,
        sobra: ZERO,
        startBalance: byDate.has(prev)
          ? sheetBalance(prev)
          : sub(
              sheetBalance(row.date),
              sub(row.entrada.amount, add(row.saida.amount, row.diario.amount)),
            ),
        endSheet: ZERO,
        result: ZERO,
        outflows: monthOutflows(ledger, year, month, cardNames, settings.othersCards),
        fixed,
        fixedTotal: add(ZERO, ...fixed.map((f) => f.amount)),
        days: [],
        saved: ZERO,
        savedShare: null,
        savedToDate: ZERO,
        entradaToDate: ZERO,
        livingCost: ZERO,
        ownIncome: ZERO,
        committed: ZERO,
        dailyAverage: null,
      };
      months.push(m);
      spent.push({ diario: ZERO, cards: ZERO });
    }
    const entrada = add(m.entrada, row.entrada.amount);
    const saida = add(m.saida, row.saida.amount);
    const diario = add(m.diario, row.diario.amount);
    // Money drawn back from the reserve (an Entrada under `Reserva:`) takes from what was kept.
    const keptToday = add(ZERO, ...row.saida.items.filter(isSavingItem).map((i) => i.amount));
    const savedToday = sub(
      keptToday,
      add(ZERO, ...row.entrada.items.filter(isSavingItem).map((i) => i.amount)),
    );
    const saved = add(m.saved, savedToday);
    const past = row.date <= today;
    const through = passThrough(row);
    // A cell without a note counts whole; noted lines that are not yours come off it.
    const without = (c: Ledger[number]["saida"], skip: (i: NoteItem) => boolean) =>
      sub(c.amount, add(ZERO, ...c.items.filter(skip).map((i) => i.amount)));
    const paidBack = (i: NoteItem) => through.has(i) || reimbursed.has(i) || isSavingItem(i);
    // Income of the owner's own: what someone sends to pay back a card or a purchase of theirs
    // (the method takes paybacks off when it counts what was kept), money that only passes
    // through, and money drawn from the reserve are not.
    const ownToday = without(
      row.entrada,
      (i) =>
        through.has(i) ||
        paybacks.has(i) ||
        // What someone sends for the card they use, ahead, on the due day or late, in any amount.
        others.has(paybackName(i.description)) ||
        paybackPerson(paybackName(i.description), people) !== null ||
        isSavingItem(i),
    );
    const own = add(m.ownIncome, ownToday);
    const balance = sheetBalance(row.date);
    const so = spent[spent.length - 1];
    if (so) {
      if (past) so.diario = add(so.diario, realDiario(row.diario));
      for (const i of row.saida.items)
        if (isCardItem(i) && !notMine.has(i)) so.cards = add(so.cards, i.amount);
    }
    const moves: DayMove[] = [
      ...cellMoves(row.entrada, () => "income"),
      ...cellMoves(row.saida, (i) => (isCardItem(i) ? "card" : "bill")),
      ...(row.diario.amount !== 0
        ? [{ kind: "diario" as const, description: "", amount: row.diario.amount }]
        : []),
    ];
    months[months.length - 1] = {
      ...m,
      days: [
        ...m.days,
        {
          day: parts(row.date).day,
          balance,
          band: thermometer(balance),
          future: row.date > today,
          moves,
          ...(forecastIn(row.diario) > 0 ? { forecast: forecastIn(row.diario) } : {}),
        },
      ],
      entrada,
      saida,
      diario,
      sobra: sub(entrada, add(saida, diario)),
      endSheet: balance,
      result: sub(balance, m.startBalance),
      saved,
      savedShare: own > 0 ? Math.round((saved * 100) / own) : null,
      savedToDate: past ? add(m.savedToDate, savedToday) : m.savedToDate,
      entradaToDate: past ? add(m.entradaToDate, ownToday) : m.entradaToDate,
      livingCost: add(
        m.livingCost,
        without(row.saida, (i) => paidBack(i) || notMine.has(i)),
        row.diario.amount,
      ),
      ownIncome: own,
      committed: add(m.committed, without(row.saida, paidBack)),
    };
  }

  const now = parts(today);
  months.forEach((m, i) => {
    const s = spent[i];
    const key = m.year * 12 + m.month;
    const at = now.year * 12 + now.month;
    if (!s || key > at) return;
    const days = daysInMonth(m.year, m.month);
    months[i] = {
      ...m,
      dailyAverage: cents(Math.round(s.diario / (key === at ? now.day : days) + s.cards / days)),
    };
  });

  const upcoming: UpcomingItem[] = [];
  for (let i = 0; i < UPCOMING_DAYS; i++) {
    const row = byDate.get(addDays(today, i));
    if (!row) break;
    // A bill someone pays back the same day (same name, same amount) nets to zero: nothing to do.
    const key = (i: NoteItem) => `${normalizeName(i.description)}|${i.amount}`;
    const backIn = new Set(row.entrada.items.map(key));
    const paidOut = new Set(row.saida.items.map(key));
    for (const item of row.saida.items) {
      if (item.amount === 0 || backIn.has(key(item))) continue;
      upcoming.push({
        date: row.date,
        description: item.description,
        amount: item.amount,
        kind: isCardItem(item) ? "card" : "bill",
      });
    }
    for (const item of row.entrada.items) {
      if (item.amount === 0 || paidOut.has(key(item))) continue;
      upcoming.push({
        date: row.date,
        description: item.description,
        amount: item.amount,
        kind: "income",
      });
    }
    // What the cell holds beyond its note lines still moves the balance, so it is listed too.
    const rest = (c: typeof row.saida) => sub(c.amount, add(ZERO, ...c.items.map((i) => i.amount)));
    const outRest = rest(row.saida);
    if (outRest > 0)
      upcoming.push({ date: row.date, description: UNITEMIZED, amount: outRest, kind: "bill" });
    const inRest = rest(row.entrada);
    if (inRest > 0)
      upcoming.push({ date: row.date, description: UNITEMIZED, amount: inRest, kind: "income" });
  }

  const bills: BillLine[] = [];
  for (const row of ledger) {
    const d = diffDays(today, row.date);
    if (d < -100 || d > 100) continue;
    const skip = reimbursed;
    for (const item of row.saida.items) {
      if (!isCardItem(item) || item.amount === 0) continue;
      bills.push({
        due: row.date,
        card: item.description,
        amount: item.amount,
        reimbursed: skip.has(item),
      });
    }
  }

  const invoices = invoiceMonths(ledger, settings.cards, today, others, back);
  const nowMonth = today.slice(0, 7);
  const invoiceMonth =
    invoices.find((m) => m.cards.some((c) => c.state !== "due"))?.month ??
    invoices.at(-1)?.month ??
    null;

  const historyAverage = averageOf(history.filter((h) => h.amount !== 0).map((h) => h.amount));

  const unplanned = firstUnplannedMonth(months, today);
  const plannedUntil = unplanned && ymd(unplanned.year, unplanned.month, 1);
  const held =
    settings.cycleBudget === null
      ? () => ZERO
      : ceilingHeld(ownCardBills(months), today, settings.cycleBudget);

  const view: Omit<Projection, "insights"> = {
    today,
    balanceToday: byDate.has(today) ? sheetBalance(today) : null,
    todayRef: byDate.get(today)?.dateRef ?? null,
    // The Diário previsto is not something logged: only what was really spent counts.
    todayLogged: (() => {
      const row = byDate.get(today);
      return row ? realDiario(row.diario) !== 0 : false;
    })(),
    dailyForecast,
    dailyForecastSource: settings.dailyForecast === null ? "inferred" : "configured",
    canSpend,
    cards,
    months,
    upcoming,
    bills,
    invoices,
    invoiceMonth,
    invoicesAverage: averageOf(
      invoices.filter((m) => m.month < nowMonth && m.total !== 0).map((m) => m.total),
    ),
    history,
    historyAverage,
    openVsAverage:
      historyAverage === null || !usualView ? null : sub(usualView.onSheet, historyAverage),
    health: [...sheetHealth(ledger), ...missingBills(ledger, settings.cards, today)].sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
    // Past a month with no spending on the sheet the balances are too rosy to save from, and the
    // bills ahead still take what the ceiling lets them.
    saving: saveable(
      ledger
        .filter((row) => row.date >= today && (plannedUntil === null || row.date < plannedUntil))
        .map((row) => ({
          date: row.date,
          balance: sub(sheetBalance(row.date), held(row.date)),
          income: row.entrada.amount,
        })),
    ),
    reserve: reserve(months, parts(today)),
    recap: monthRecap(months, today),
    years: [...new Set(months.map((m) => m.year))]
      .sort((a, b) => a - b)
      .map((y) => yearTotals(months, y)),
  };
  return { ...view, insights: insights(view) };
};

/** How the current month's projected end moved between the first and last reading. */
export const historyDelta = (points: readonly { monthEndProjected: Cents }[]): Cents | null => {
  const first = points[0];
  const last = points.at(-1);
  return first && last && first !== last
    ? sub(last.monthEndProjected, first.monthEndProjected)
    : null;
};

export interface UpcomingDay {
  readonly date: LocalDate;
  readonly items: readonly UpcomingItem[];
  /** Income minus everything else due that day. */
  readonly net: Cents;
}

/** Upcoming items grouped by date, in the order they arrive, with each day's net. */
export const groupUpcomingByDay = (items: readonly UpcomingItem[]): UpcomingDay[] => {
  const days: { date: LocalDate; items: UpcomingItem[]; net: Cents }[] = [];
  for (const item of items) {
    let day = days.at(-1);
    if (day?.date !== item.date) {
      day = { date: item.date, items: [], net: ZERO };
      days.push(day);
    }
    day.items.push(item);
    day.net = item.kind === "income" ? add(day.net, item.amount) : sub(day.net, item.amount);
  }
  return days;
};
