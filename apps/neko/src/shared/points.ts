import {
  addDays,
  clockIn,
  diffDays,
  type LocalDate,
  localDate,
  type PointsExpiring,
  type PointsLapse,
  type PointsLedger,
  type PointsMove,
  todayIn,
} from "@neko/engine";
import { MONTHS } from "./text.ts";

/** What a movement was, for its icon. */
export type PointsIcon = "cartao" | "viagem" | "compra" | "troca" | "ajuste";

/** A line of Pontos Livelo: its words come ready, its points apart so the eye can hide them. */
export interface PointsRowView {
  readonly icon: PointsIcon;
  /** `Uber`, `Cartão Bradesco`, `Troca no PagStix`. */
  readonly title: string;
  /** `15 set · saldo conferido`, `3 viagens, até 5 out`. */
  readonly note: string;
  /** Signed: what it did to the balance. */
  readonly points: number;
  /** A partner's credits of the month, one by one, newest first; null when there is only one. */
  readonly detail: {
    /** `3 viagens em outubro`. */
    readonly note: string;
    readonly each: readonly { readonly date: LocalDate; readonly points: number }[];
  } | null;
}

export interface PointsMonthView {
  /** `yyyy-MM`. */
  readonly key: string;
  /** `Outubro`, or `Dezembro de 2025` outside today's year. */
  readonly name: string;
  readonly in: number;
  readonly out: number;
  readonly rows: readonly PointsRowView[];
}

/** A month some points expire in. */
export interface PointsExpiryMonth {
  /** `yyyy-MM`. */
  readonly key: string;
  /** `Janeiro`, or `Outubro de 2027` once this month's name comes again. */
  readonly name: string;
  /** `Dia 31`, `2 datas, 6 e 14`, `3 datas, de 2 a 14`. */
  readonly note: string;
  readonly points: number;
  /** Each day of it, `2 fev`, when there is more than one. */
  readonly days: readonly { readonly name: string; readonly points: number }[];
}

/** What expires next, as Livelo's own page said it when the owner last opened it on the phone. */
export interface PointsExpiryView {
  /** Those of the first month some do, or of the year when only the sum is known; 0 with none. */
  readonly points: number;
  /** `Vencem em janeiro`, `Vencem a partir de 31 jan`, `Nenhum ponto a vencer`. */
  readonly title: string;
  /** `Dia 31 · lido hoje`, with the days left when they are few. */
  readonly note: string;
  /** Close enough to say so in Faturas too. */
  readonly soon: boolean;
  /** `em janeiro`, to follow the points in a sentence; empty with none. */
  readonly when: string;
  /** The year, month by month; null when only its sum is known, or there is nothing in it. */
  readonly detail: {
    readonly points: number;
    /** `Próximos 12 meses · lido na Livelo hoje`. */
    readonly note: string;
    readonly months: readonly PointsExpiryMonth[];
  } | null;
}

/** Faturas › Pontos Livelo (specs/011-pontos), the same on the site and on Android. */
export interface PointsView {
  readonly balance: number;
  /** Where the balance comes from and how fresh it is. */
  readonly source: string;
  /** Null until it is read on the phone, and again once that reading no longer holds. */
  readonly expiry: PointsExpiryView | null;
  /** Newest first, a year at most. */
  readonly months: readonly PointsMonthView[];
  /** `O histórico começa em 15 set.`, `Um ano de histórico, desde novembro de 2025.` */
  readonly footnote: string;
}

/** Days before points expire when Faturas starts to say so. */
const SOON = 30;

const monthOf = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1] ?? "";
const shortDay = (day: LocalDate) => `${Number(day.slice(8, 10))} ${monthOf(day).slice(0, 3)}`;
/** `5 out`, or `30 dez de 2025` outside today's year. */
const dayOf = (day: LocalDate, today: LocalDate) =>
  `${shortDay(day)}${day.slice(0, 4) === today.slice(0, 4) ? "" : ` de ${day.slice(0, 4)}`}`;
/** This month, so many years on: `2027-10`. */
const yearOn = (today: LocalDate, years: number) =>
  `${Number(today.slice(0, 4)) + years}${today.slice(4, 7)}`;
const capitalize = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
/** `Outubro`, or `Dezembro de 2025` outside today's year. */
const monthName = (key: string, today: LocalDate) =>
  `${capitalize(monthOf(key))}${key.slice(0, 4) === today.slice(0, 4) ? "" : ` de ${key.slice(0, 4)}`}`;
const two = (n: number) => String(n).padStart(2, "0");

/** "no PagStix", "na Amazon": the partners whose article is known. */
const EXCHANGED: Readonly<Record<string, string>> = { PagStix: "no", Amazon: "na" };

/** Who a movement is from, as its line says it. */
const whoOf = (m: PointsMove) => m.who ?? "Livelo";

/** Livelo sends one e-mail a ride; any other partner sells something. */
const isRide = (who: string | null) => who === "Uber";

/** One movement on a line of its own. */
const single = (m: PointsMove): PointsRowView => {
  const day = shortDay(m.date);
  const who = whoOf(m);
  const row = (icon: PointsIcon, title: string, note: string): PointsRowView => ({
    icon,
    title,
    note,
    points: m.points,
    detail: null,
  });
  switch (m.kind) {
    case "cartao":
      return row("cartao", `Cartão ${who}`, `${day} · saldo conferido`);
    case "troca":
      return row("troca", `Troca ${EXCHANGED[who] ?? "em"} ${who}`, day);
    case "devolucao":
      return row("troca", "Pontos devolvidos", `${day} · ${who}`);
    case "ajuste":
      return row(
        "ajuste",
        "Ajuste da Livelo",
        `${day} · ${m.points > 0 ? "veio" : "saiu"} sem e-mail`,
      );
    case "credito":
      return row(isRide(m.who) ? "viagem" : "compra", who, day);
  }
};

/** What one partner gave in a month, on one line: ride by ride they would hide everything else. */
const partner = (moves: readonly PointsMove[], open: boolean): PointsRowView | null => {
  const [last] = moves;
  if (!last) return null;
  const row = single(last);
  if (moves.length === 1) return row;
  const count = `${moves.length} ${isRide(last.who) ? "viagens" : "compras"}`;
  return {
    ...row,
    // In a month that still goes on, until when they were counted.
    note: open ? `${count}, até ${shortDay(last.date)}` : count,
    points: moves.reduce((sum, m) => sum + m.points, 0),
    detail: {
      note: `${count} em ${monthOf(last.date)}`,
      each: moves.map(({ date, points }) => ({ date, points })),
    },
  };
};

const monthView = (
  key: string,
  written: readonly PointsMove[],
  today: LocalDate,
): PointsMonthView => {
  // The ledger goes by when each e-mail was written, and one can be late: here, by its own day.
  const moves = [...written].sort((a, b) => b.date.localeCompare(a.date));
  const credits = moves.filter((m) => m.kind === "credito");
  // By the name on the line: the open sheet finds its line by it, so no two may share one.
  const partners = [...new Set(credits.map(whoOf))].map((who) =>
    partner(
      credits.filter((m) => whoOf(m) === who),
      key === today.slice(0, 7),
    ),
  );
  const sum = (sign: 1 | -1) => moves.reduce((total, m) => total + Math.max(0, sign * m.points), 0);
  return {
    key,
    name: monthName(key, today),
    in: sum(1),
    out: sum(-1),
    rows: [
      ...moves.filter((m) => m.kind !== "credito").map(single),
      ...partners.filter((row) => row !== null),
    ],
  };
};

/** `08:20`, in São Paulo. */
const clock = (at: Date) => {
  const { hour, minute } = clockIn(at);
  return `${two(hour)}:${two(minute)}`;
};

/** `hoje`, `em 5 out`, `em 30 dez de 2025`: the day the owner opened Livelo's page. */
const onDay = (at: string, today: LocalDate) => {
  const day = todayIn(new Date(at));
  return day === today ? "hoje" : `em ${dayOf(day, today)}`;
};

/** Only the sum of a year and its first day, as the top of Livelo's page has it. */
const sumView = ({ points, date, at }: PointsExpiring, today: LocalDate): PointsExpiryView => {
  const read = `lido na Livelo ${onDay(at, today)}`;
  if (points === 0)
    return {
      points,
      title: "Nenhum ponto a vencer",
      note: `Em 12 meses · ${read}`,
      soon: false,
      when: "",
      detail: null,
    };
  const left = diffDays(today, date);
  // A day this far is read as the one of this year.
  const day = nearDay(left) ?? `${shortDay(date)}${left > 360 ? ` de ${date.slice(0, 4)}` : ""}`;
  const soon = left <= SOON;
  return {
    points,
    // The same words for a single point: with the values hidden, "Vence" would tell it.
    title: `Vencem a partir de ${day}`,
    note: `${soon && left > 1 ? `Faltam ${left} dias · soma` : "Soma"} de 12 meses · ${read}`,
    soon,
    when: `a partir de ${day}`,
    detail: null,
  };
};

const nearDay = (left: number) => (left === 0 ? "hoje" : left === 1 ? "amanhã" : null);

const monthLapses = (
  key: string,
  days: readonly PointsLapse[],
  today: LocalDate,
): PointsExpiryMonth => {
  const name = capitalize(monthOf(key));
  const each = days.map((d) => Number(d.date.slice(8, 10)));
  const [first, last] = [each[0], each.at(-1)];
  return {
    key,
    name: key >= yearOn(today, 1) ? `${name} de ${key.slice(0, 4)}` : name,
    note:
      days.length === 1
        ? `Dia ${first}`
        : `${days.length} datas, ${days.length === 2 ? `${first} e ${last}` : `de ${first} a ${last}`}`,
    points: days.reduce((sum, d) => sum + d.points, 0),
    days: days.length === 1 ? [] : days.map((d) => ({ name: shortDay(d.date), points: d.points })),
  };
};

/** What expires first, by the month, and the year behind it. */
const listView = (
  dates: readonly PointsLapse[],
  { points, date, at }: PointsExpiring,
  today: LocalDate,
): PointsExpiryView => {
  const month = (key: string) =>
    monthLapses(
      key,
      dates.filter((d) => d.date.startsWith(key)),
      today,
    );
  const next = month(date.slice(0, 7));
  const left = diffDays(today, date);
  const soon = left <= SOON;
  const near = nearDay(left);
  const alone = next.days.length === 0;
  const when = !soon
    ? `em ${next.name.toLowerCase()}`
    : alone
      ? (near ?? `em ${shortDay(date)}`)
      : `a partir de ${near ?? shortDay(date)}`;
  // Its days, or how many are left; with one that is today or tomorrow, the title says it all.
  const which = soon && !near ? `Faltam ${left} dias` : soon && alone ? null : next.note;
  return {
    points: next.points,
    title: `Vencem ${when}`,
    note: capitalize([which, `lido ${onDay(at, today)}`].filter(Boolean).join(" · ")),
    soon,
    when,
    detail: {
      points,
      note: `Próximos 12 meses · lido na Livelo ${onDay(at, today)}`,
      months: [...new Set(dates.map((d) => d.date.slice(0, 7)))].map(month),
    },
  };
};

const expiryView = (e: PointsExpiring, today: LocalDate): PointsExpiryView =>
  e.dates ? listView(e.dates, e, today) : sumView(e, today);

export const pointsView = (ledger: PointsLedger, today: LocalDate): PointsView => {
  const last = new Date(ledger.at);
  const day = todayIn(last);
  // Twelve months with this one, whether or not each has something to show.
  const begin = addDays(localDate(`${yearOn(today, -1)}-01`), 31).slice(0, 7);
  const keys = [...new Set(ledger.moves.map((m) => m.date.slice(0, 7)))].sort().reverse();
  const first = ledger.moves.map((m) => m.date).sort()[0] ?? ledger.checked;
  return {
    balance: ledger.balance,
    source: ledger.read
      ? `Conferido na Livelo ${onDay(ledger.at, today)}, ${clock(last)}`
      : `Pelos e-mails da Livelo · último ${day === today ? "hoje" : shortDay(day)}, ${clock(last)}`,
    expiry: ledger.expiring && expiryView(ledger.expiring, today),
    months: keys
      .filter((key) => key >= begin)
      .map((key) =>
        monthView(
          key,
          ledger.moves.filter((m) => m.date.startsWith(key)),
          today,
        ),
      ),
    footnote:
      first.slice(0, 7) <= begin
        ? `Um ano de histórico, desde ${monthName(begin, today).toLowerCase()}.`
        : `O histórico começa em ${dayOf(first, today)}.`,
  };
};
