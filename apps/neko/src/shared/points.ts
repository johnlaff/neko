import {
  clockIn,
  diffDays,
  type LocalDate,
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

/** What expires next, as Livelo's own page said it when the owner last opened it on the phone. */
export interface PointsExpiryView {
  /** 0 when Livelo said there is nothing to expire. */
  readonly points: number;
  /** `Vencem a partir de 31 jan`, `Nenhum ponto a vencer`. */
  readonly title: string;
  /** `Soma de 12 meses · lido na Livelo em 5 out`, with the days left when they are few. */
  readonly note: string;
  /** Close enough to say so in Faturas too. */
  readonly soon: boolean;
  /** `a partir de 31 jan`, to follow the points in a sentence; empty with none. */
  readonly when: string;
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
  /** The day the history begins, while all of it is on screen; null once older months left it. */
  readonly since: LocalDate | null;
}

const MONTHS_SHOWN = 12;
/** Days before points expire when Faturas starts to say so. */
const SOON = 30;

const monthOf = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1] ?? "";
const shortDay = (day: LocalDate) => `${Number(day.slice(8, 10))} ${monthOf(day).slice(0, 3)}`;
const capitalize = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
const two = (n: number) => String(n).padStart(2, "0");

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
      return row("troca", `Troca ${who === "PagStix" ? "no" : "em"} ${who}`, day);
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
  const name = capitalize(monthOf(key));
  return {
    key,
    name: key.slice(0, 4) === today.slice(0, 4) ? name : `${name} de ${key.slice(0, 4)}`,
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

/** `na Livelo em 5 out`, `na Livelo hoje`: the day the owner opened its page. */
const onLivelo = (at: string, today: LocalDate) => {
  const day = todayIn(new Date(at));
  if (day === today) return "na Livelo hoje";
  const year = day.slice(0, 4);
  return `na Livelo em ${shortDay(day)}${year === today.slice(0, 4) ? "" : ` de ${year}`}`;
};

const expiryView = (
  { points, date, at }: NonNullable<PointsLedger["expiring"]>,
  today: LocalDate,
): PointsExpiryView => {
  const read = `lido ${onLivelo(at, today)}`;
  // Livelo looks twelve months ahead, and of what expires in them says only the sum and the first day.
  if (points === 0)
    return {
      points,
      title: "Nenhum ponto a vencer",
      note: `Em 12 meses · ${read}`,
      soon: false,
      when: "",
    };
  const left = diffDays(today, date);
  const day =
    left === 0
      ? "hoje"
      : left === 1
        ? "amanhã"
        : // A day this far is read as the one of this year.
          `${shortDay(date)}${left > 360 ? ` de ${date.slice(0, 4)}` : ""}`;
  const soon = left <= SOON;
  return {
    points,
    // The same words for a single point: with the values hidden, "Vence" would tell it.
    title: `Vencem a partir de ${day}`,
    note: `${soon && left > 1 ? `Faltam ${left} dias · soma` : "Soma"} de 12 meses · ${read}`,
    soon,
    when: `a partir de ${day}`,
  };
};

export const pointsView = (ledger: PointsLedger, today: LocalDate): PointsView => {
  const last = new Date(ledger.at);
  const day = todayIn(last);
  const keys = [...new Set(ledger.moves.map((m) => m.date.slice(0, 7)))].sort().reverse();
  return {
    balance: ledger.balance,
    source: ledger.read
      ? `Conferido ${onLivelo(ledger.at, today)}, ${clock(last)}`
      : `Pelos e-mails da Livelo · último ${day === today ? "hoje" : shortDay(day)}, ${clock(last)}`,
    expiry: ledger.expiring && expiryView(ledger.expiring, today),
    months: keys.slice(0, MONTHS_SHOWN).map((key) =>
      monthView(
        key,
        ledger.moves.filter((m) => m.date.startsWith(key)),
        today,
      ),
    ),
    since: keys.length > MONTHS_SHOWN ? null : (ledger.moves.map((m) => m.date).sort()[0] ?? null),
  };
};
