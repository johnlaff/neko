import {
  addDays,
  type BankMovement,
  type CanSpend,
  type CellRef,
  type Cents,
  divFloor,
  groupUpcomingByDay,
  type Habit,
  type HealthIssue,
  type Insight,
  type Reserve,
  type Saving,
  type SavingStep,
  type StalledBank,
  savingStep,
  type UpcomingDay,
} from "@neko/engine";
import {
  allLaunched,
  type IgnoredItem,
  type LaunchedView,
  type QueueItemView,
  type SaldoView,
  saldoView,
} from "./queue.ts";
import { sheetCellUrl } from "./sheet.ts";
import type { DailySource, MiaNote, PrevistoView, ProjectionResponse, Story } from "./types.ts";

/** Conferência looks back this far: older differences are history, not something to fix today. */
export const HEALTH_DAYS = 60;
/** The payday saving shows on Hoje on its day only; Mês marks the day all month. */
export const saveToday = (saving: Saving | null | undefined, today: string): Saving | null =>
  saving?.date === today ? saving : null;

/** Where saving it all would leave the reserve's steps; null without a reserve yet. */
export const saveStep = (save: Saving | null, reserve: Reserve | null | undefined) =>
  save && reserve ? savingStep(reserve, save.amount) : null;

/**
 * Warnings that show on Hoje: all but the ones Mês says better, a fixed bill that went up (Para onde
 * foi shows it all month), next month's income already taken and a month ahead with no spending yet.
 */
export const inHoje = (i: Insight): boolean =>
  i.kind !== "fixed-up" && i.kind !== "income-committed" && i.kind !== "no-spending-ahead";

/** Warnings that show on Mês: those, and a month ahead that spends more than comes in. */
export const inMes = (i: Insight): boolean => !inHoje(i) || i.kind === "month-negative";

/** The month a Mês warning is about, as "2026-11"; a fixed bill that went up, today's. */
export const warningMonth = (i: Insight, today: string): string =>
  "month" in i && "year" in i ? `${i.year}-${String(i.month).padStart(2, "0")}` : today.slice(0, 7);

/** Stable name of a Conferência point, kept in settings once checked. */
export const issueKey = (i: HealthIssue) => `${i.kind}|${i.date}|${i.ref.tab}!${i.ref.a1}`;

/** Where the usual card stands against its plan: past it, on pace, or ahead of the pace. */
export type Pace = "over" | "on-pace" | "ahead";

export const paceOf = (cs: CanSpend): Pace =>
  cs.overBy > 0 ? "over" : cs.paceGap >= 0 ? "on-pace" : "ahead";

/**
 * The simulator's amount per day, which Neko no longer shows: Android 0.73 and older cannot read it
 * without one. The one money division outside the engine, for those builds only: drop it once
 * they are gone.
 */
export const legacyPerDay = (left: Cents, daysLeft: number): Cents =>
  divFloor(left, Math.max(1, daysLeft));

export interface TodayIssue {
  readonly issue: HealthIssue;
  /** Opens the sheet on the cell the issue is about. */
  readonly url: string;
}

const brl = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A movement as a line of the sheet's day note: "R$ 19,90 - Padaria", the amount unsigned. */
export const noteLine = (m: BankMovement): string =>
  `R$ ${brl.format(Math.abs(m.amount) / 100)} - ${m.description.trim()}`;

/** Opens the sheet on the cell a line is about; null when the sheet has no such day. */
export interface CellLink {
  readonly url: string | null;
}

export interface MissingMovement extends BankMovement {
  /** Ready to paste into the day's note, in the Entrada or the Saída column. */
  readonly line: string;
}

/**
 * Hoje, ready to draw: what the Android app and its widget show. Clients only format it; every
 * grouping, filter and sum is done here, next to the tests.
 */
export interface TodayView {
  readonly today: string;
  readonly balanceToday: number | null;
  readonly todayLogged: boolean;
  /** Opens the sheet on today's row; null when the sheet has no row for today. */
  readonly todayUrl: string | null;
  readonly canSpend: (CanSpend & { readonly pace: Pace }) | null;
  readonly dailyForecast: number;
  readonly dailySource: DailySource;
  readonly upcoming: readonly UpcomingDay[];
  readonly upcomingCount: number;
  readonly insights: readonly Insight[];
  /** The payday saving, on its day only. */
  readonly saving: Saving | null;
  /** What that saving does to the reserve's steps; null without it or past the last step. */
  readonly savingStep: SavingStep | null;
  /** Conferência points of the last 60 days not yet marked as checked, newest first. */
  readonly issues: readonly TodayIssue[];
  /** All points in the window, checked or not: tells "all fine" from "only checked ones left". */
  readonly issuesInWindow: number;
  readonly readAt: string;
  /** Days the sheet changed, as a streak; null from a Worker that predates it. */
  readonly habit: Habit | null;
  /** Account movements the sheet does not have yet; null with no bank linked. */
  readonly bankMissing: readonly MissingMovement[] | null;
  /** Para lançar; null with no bank linked. */
  readonly queue: readonly (QueueItemView & CellLink)[] | null;
  /** Para lançar items set aside with Ignorar, to bring back; empty with no bank. */
  readonly ignored: readonly IgnoredItem[];
  /** Today's launches still in the sheet, to undo after the toast; empty with no bank. */
  readonly launched: readonly (LaunchedView & CellLink)[];
  /** How fresh the bank numbers are, beside Atualizar no Meu Pluggy; null with no bank linked yet. */
  readonly bankSyncedAt: string | null;
  /** Yesterday's Saldo against the bank: the last thing Para lançar asks, or a closed day. */
  readonly saldo: SaldoView | null;
  /** Para lançar says "Dia fechado": Hoje on screen counts the day in the streak. */
  readonly allLaunched: boolean;
  /** Banks Meu Pluggy has not read for two days or more: Para lançar may be missing their news. */
  readonly stalled: readonly StalledBank[];
  /** Off in Ajustes, or no writer key yet: the app shows no launch buttons. */
  readonly writing: boolean;
  /** Cards a purchase can be launched on: the closing day is known. */
  readonly entryCards: readonly string[];
  /** The Diário previsto, for its review every 3 months; null from an older Worker. */
  readonly previsto: PrevistoView | null;
  /** Mia's line at the top: what the daily watch found, or her routine; null when none. */
  readonly nota: MiaNote | null;
  /** The moment to open or to offer in the top (specs/009-momentos); null when none. */
  readonly moment: Story | null;
}

export const todayView = (r: ProjectionResponse, reviewed: readonly string[]): TodayView => {
  const p = r.projection;
  const cellUrl = (tab: string, a1: string) => sheetCellUrl(r.sheet.id, r.sheet.tabs[tab], a1);
  const linked = <T extends { readonly ref: CellRef | null }>(x: T): T & CellLink => ({
    ...x,
    url: x.ref ? cellUrl(x.ref.tab, x.ref.a1) : null,
  });
  const since = addDays(p.today, -HEALTH_DAYS);
  const inWindow = p.health.filter((i) => i.date >= since).reverse();
  const seen = new Set(reviewed);
  const save = saveToday(p.saving, p.today);
  return {
    today: p.today,
    balanceToday: p.balanceToday,
    todayLogged: p.todayLogged,
    todayUrl: p.todayRef ? cellUrl(p.todayRef.tab, p.todayRef.a1) : null,
    canSpend: p.canSpend ? { ...p.canSpend, pace: paceOf(p.canSpend) } : null,
    dailyForecast: p.dailyForecast,
    dailySource: r.daily.source,
    upcoming: groupUpcomingByDay(p.upcoming),
    upcomingCount: p.upcoming.length,
    insights: (p.insights ?? []).filter(inHoje),
    saving: save,
    savingStep: saveStep(save, p.reserve),
    issues: inWindow
      .filter((i) => !seen.has(issueKey(i)))
      .map((issue) => ({ issue, url: cellUrl(issue.ref.tab, issue.ref.a1) })),
    issuesInWindow: inWindow.length,
    readAt: r.sheet.readAt,
    habit: r.habit ?? null,
    bankMissing: r.bank ? r.bank.missing.map((m) => ({ ...m, line: noteLine(m) })) : null,
    queue: r.bank ? (r.bank.queue ?? []).map(linked) : null,
    ignored: r.bank?.ignored ?? [],
    launched: (r.bank?.launched ?? []).map(linked),
    bankSyncedAt: r.bank?.syncedAt ?? null,
    saldo: saldoView(r.bank?.saldo),
    allLaunched: allLaunched(r.bank?.queue, r.bank?.saldo),
    stalled: r.bank?.stalled ?? [],
    writing: r.writing ?? false,
    entryCards: r.cardsKnown.filter((c) => !c.closingEstimated).map((c) => c.name),
    previsto: r.previsto ?? null,
    nota: r.nota ?? null,
    moment: r.moments?.now ?? null,
  };
};
