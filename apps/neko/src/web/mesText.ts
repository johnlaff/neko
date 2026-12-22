import {
  daysInMonth,
  type Fixed,
  type Insight,
  type MonthFall,
  type MonthTone,
  splitInstallment,
} from "@neko/engine";
import type { MonthItem } from "../shared/screens.ts";
import { capitalize, money, monthName, shortDate } from "./format.ts";

/**
 * What the Mês screen says, in the same words on the site and the app (ui/MesText.kt);
 * test/copy.test.ts compares the two.
 */

type Of = Pick<MonthItem, "year" | "month">;

const pad = (n: number) => String(n).padStart(2, "0");
const dayIn = (m: Of, day: number) => shortDate(`${m.year}-${pad(m.month)}-${pad(day)}`);

/** The month's last day, as its figure and its line name it: "31 out". */
export const lastDay = (m: Of) => dayIn(m, daysInMonth(m.year, m.month));

/**
 * Over the big figure. The sheet's own balance on the month's last day is a date, not a guess:
 * before that day it still counts lines the sheet only plans, and says whose number it is.
 */
export const topLabel = (m: Pick<MonthItem, "year" | "month" | "past">) =>
  m.past
    ? `${capitalize(monthName(m.month))} terminou com`
    : `Saldo em ${lastDay(m)}, pela planilha`;

/** The month's performance in words: "Saldo caiu R$ 2.219,81"; a month ahead has not done it yet. */
export const resultLabel = (result: number, ahead: boolean) =>
  result === 0
    ? "Saldo igual ao começo"
    : result > 0
      ? `Saldo ${ahead ? "sobe" : "subiu"}`
      : `Saldo ${ahead ? "cai" : "caiu"}`;

/** Under the figure, when some day from today on ends below zero. */
export const belowText = (m: Of, day: number) => `Fica negativo em ${dayIn(m, day)}`;

/** What the top's colour says, for a screen reader when the month or a new reading changes it. */
export const toneSaid = (tone: MonthTone, past: boolean) =>
  tone === "good"
    ? past
      ? "Mês no azul"
      : "Saldo positivo até o fim do mês"
    : tone === "attention"
      ? "Saldo negativo em parte do mês"
      : tone === "negative"
        ? past
          ? "Mês no vermelho"
          : "Saldo negativo no fim do mês"
        : "";

/** Under the year's bars, on a year with months still to come. */
export const AHEAD = "Meses à frente: o que a planilha já tem";

/** Under what was kept: its share of the income, against the low end of the method's goal. */
export const keptNote = (share: number | null) =>
  share === null ? "Meta 20%" : `${share}% · meta 20%`;

/** The run of months in the blue, the closed one included: "2 meses", "seguidos". */
export const blueRun = (months: number) => ({
  value: months === 1 ? "1 mês" : `${months} meses`,
  note: months === 1 ? "até aqui" : "seguidos",
});

/** The reserve reached a goal in this month: a title and the line under it. */
export const reserveReached = (months: number, m: Of) => ({
  title: `A reserva já cobre ${months} ${months === 1 ? "mês" : "meses"}`,
  detail: `de custo de vida, desde ${monthName(m.month)}`,
});

/** Over the balance's line, at its left end: what the sheet held before the month's first day. */
export const startLabel = (past: boolean) => (past ? "Começou com" : "Começa com");

/** A day of the line, read: a day ahead is the sheet's, and says so. */
export const dayLabelIn = (m: Of, day: number, now: number | null, ahead: boolean) =>
  day === now ? "Hoje" : `${dayIn(m, day)}${ahead ? ", pela planilha" : ""}`;

/** The line's two strokes, on the month they both show in. */
export const LINE_KEY = { until: "Até hoje", ahead: "Próximos dias, pela planilha" } as const;

/** Under a destination's name: what kind of line it is in the sheet. */
export const outflowKind = (o: {
  readonly kind: "card" | "bill";
  readonly others?: boolean | undefined;
  readonly fixed: Fixed | null;
}) =>
  o.others
    ? "De outra pessoa"
    : o.kind === "card"
      ? "Fatura"
      : o.fixed?.installment
        ? installmentLine(o.fixed.installment)
        : o.fixed
          ? "Conta fixa"
          : null;

/** "7 de 48 · Faltam R$ 36.490,00 até mar 2030", under an installment's name. */
const installmentLine = (i: NonNullable<Fixed["installment"]>) =>
  `${i.paid} de ${i.total}` +
  (i.left > 0
    ? ` · Faltam ${money(i.left)} até ${monthName(i.ends.month).slice(0, 3)} ${i.ends.year}`
    : "");

/** A big fall's name on the line. */
export const fallName = (f: Pick<MonthFall, "kind" | "cards" | "label">) =>
  f.kind === "cards"
    ? f.cards > 1
      ? "Faturas"
      : "Fatura"
    : f.kind === "diario"
      ? "Diário"
      : capitalize(splitInstallment(f.label).name.split("#")[0]?.trim() || "Sem detalhe");

/** Beside a destination's amount: what changed since the month before; null when it was not there. */
export const changeText = (change: number | null | undefined) =>
  change == null
    ? null
    : change === 0
      ? "Igual"
      : `${money(Math.abs(change))} ${change > 0 ? "a mais" : "a menos"}`;

/** One of Mês's warnings: whose month, what happens, why, and the way to that month. */
export interface MonthNews {
  readonly about: string;
  readonly title: string;
  readonly detail: string;
  /** "Ver novembro"; null for one about the month in every place, as a bill that went up. */
  readonly go: string | null;
}

export const monthNews = (i: Insight, months: readonly MonthItem[]): MonthNews | null => {
  const of = (y: number, mo: number) => ({
    about: `${capitalize(monthName(mo))}, pela planilha`,
    go: `Ver ${monthName(mo)}`,
  });
  switch (i.kind) {
    case "month-negative": {
      const m = months.find((x) => x.year === i.year && x.month === i.month);
      // The month's own fall: the warning's amount leaves out what is kept, which also leaves the
      // account, so the title never says less than the balance really loses.
      const falls = m?.result != null && m.result < 0 ? -m.result : i.amount;
      const below = m?.state.below ?? null;
      return {
        ...of(i.year, i.month),
        title: `O saldo cai ${money(falls)}`,
        detail: `Sai mais do que entra. ${
          m && below !== null
            ? `Ele fica negativo em ${dayIn(m, below)}.`
            : "Ele continua positivo."
        }`,
      };
    }
    case "income-committed":
      return {
        ...of(i.year, i.month),
        title: `${i.share}% da renda já tem destino`,
        detail:
          i.amount > 0
            ? `Sobram ${money(i.amount)} para o Diário.`
            : `Faltam ${money(-i.amount)} antes do Diário.`,
      };
    case "no-spending-ahead":
      return {
        ...of(i.year, i.month),
        title: "Ainda sem gastos previstos",
        detail: "Sem Diário nem fatura lançados, esse saldo ainda está alto.",
      };
    case "fixed-up":
      return {
        about: "Conta fixa",
        title: `${capitalize(i.label)} subiu ${money(i.change)}`,
        detail: `${money(i.amount)} este mês.`,
        go: null,
      };
    default:
      return null;
  }
};
