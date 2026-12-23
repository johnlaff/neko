import {
  diffDays,
  type LocalDate,
  todayIn,
  type VoucherCard,
  type VoucherKind,
  type VoucherMove,
  vouchersNow,
} from "@neko/engine";
import {
  bankText,
  clockText,
  historyBegin,
  historyNote,
  merchantName,
  monthTitle,
  readDay,
  shortDay,
} from "./text.ts";

/** Which cards the statement shows: both, or one kind. */
export type VoucherFilter = "tudo" | VoucherKind;

export interface VoucherCardView {
  readonly kind: VoucherKind;
  /** `Refeição`, with the card's last digits when there are two of a kind. */
  readonly name: string;
  /** `VR`, `VA`, told apart as the names are: Faturas' line. */
  readonly short: string;
  readonly balance: number;
}

/** When the next benefit comes: one line for all the cards, or one for each day Alelo said. */
export interface VoucherBenefitView {
  /** `Próximo benefício em 30 out`. */
  readonly title: string;
  /** `Data que a Alelo prevê · último em 30 set`. */
  readonly note: string;
  /** What was read no longer holds: only a new reading tells. */
  readonly late: boolean;
}

/** What Alelo suggests spending a day on a card; the amount apart, so the eye can hide it. */
export interface VoucherDailyView {
  readonly name: string;
  readonly amount: number;
  readonly note: string;
}

export interface VoucherRowView {
  readonly kind: VoucherKind;
  readonly title: string;
  /** `5 out`. */
  readonly day: string;
  /** Signed: what it did to the card. */
  readonly amount: number;
}

export interface VoucherSums {
  readonly in: number;
  readonly out: number;
}

export interface VoucherMonthView {
  /** `yyyy-MM`. */
  readonly key: string;
  /** `Outubro`, or `Dezembro de 2025` outside today's year. */
  readonly name: string;
  /** What came in and went out, for each thing the statement can show. */
  readonly sums: Readonly<Record<VoucherFilter, VoucherSums>>;
  readonly rows: readonly VoucherRowView[];
}

/** Faturas › Alelo (specs/012-alelo), the same on the site and on Android. */
export interface VouchersView {
  /** `Lido na Alelo hoje, 08:20`; empty before the first reading. */
  readonly source: string;
  /** `lido em 28 set`, once a card's next benefit is overdue: Faturas says it. Empty while it holds. */
  readonly late: string;
  /** Refeição first; empty before the first reading. */
  readonly cards: readonly VoucherCardView[];
  readonly benefits: readonly VoucherBenefitView[];
  readonly daily: readonly VoucherDailyView[];
  /** Newest first, a year at most. */
  readonly months: readonly VoucherMonthView[];
  /** `O histórico começa em 15 set.`, as in Pontos Livelo; empty with no movement. */
  readonly footnote: string;
}

/** Days a reading with no day for the next benefit holds: they come every month. */
const NO_DAY_HOLDS = 30;

const NAMES: Record<VoucherKind, string> = { refeicao: "Refeição", alimentacao: "Alimentação" };
const SHORT: Record<VoucherKind, string> = { refeicao: "VR", alimentacao: "VA" };

/** `hoje`, `amanhã`, `em 30 out`. */
const onDay = (day: LocalDate, today: LocalDate) => {
  const left = diffDays(today, day);
  return left === 0 ? "hoje" : left === 1 ? "amanhã" : `em ${shortDay(day)}`;
};

const nameIn = (cards: readonly VoucherCard[], c: VoucherCard, names = NAMES) =>
  cards.filter((o) => o.kind === c.kind).length > 1 ? `${names[c.kind]} ${c.last4}` : names[c.kind];

/** Whether what a card said of the next benefit is over: its day went by, or a month did with none. */
const isLate = (c: VoucherCard, today: LocalDate) =>
  c.next === null ? diffDays(todayIn(new Date(c.at)), today) >= NO_DAY_HOLDS : c.next < today;

/** The cards that expect the next benefit on one day; `who` names them when the others do not. */
const benefit = (
  cards: readonly [VoucherCard, ...VoucherCard[]],
  who: string | null,
  today: LocalDate,
): VoucherBenefitView => {
  const [{ next }] = cards;
  const late = isLate(cards[0], today);
  const said = (alone: string, named: string) => (who === null ? alone : `${who}: ${named}`);
  const last = cards.reduce<LocalDate | null>(
    (day, c) => (c.latest !== null && (day === null || c.latest > day) ? c.latest : day),
    null,
  );
  const note = (text: string) => (last === null ? text : `${text} · último ${onDay(last, today)}`);
  if (next === null)
    return {
      title: said("Próximo benefício ainda sem data", "próximo ainda sem data"),
      note: late
        ? "Leia de novo para ver se a Alelo já informou"
        : note("Esperando a Alelo informar"),
      late,
    };
  if (late)
    return {
      title: said(
        `O benefício era previsto para ${shortDay(next)}`,
        `era previsto para ${shortDay(next)}`,
      ),
      note: "Leia de novo para ver se já caiu",
      late,
    };
  return {
    title: said(`Próximo benefício ${onDay(next, today)}`, `próximo ${onDay(next, today)}`),
    note: note("Data que a Alelo prevê"),
    late,
  };
};

const benefitsOf = (cards: readonly VoucherCard[], today: LocalDate) => {
  const days = [...new Set(cards.map((c) => c.next))];
  return days.flatMap((next) => {
    const [first, ...rest] = cards.filter((c) => c.next === next);
    if (!first) return [];
    const who = [first, ...rest].map((c) => nameIn(cards, c)).join(" e ");
    return [benefit([first, ...rest], days.length > 1 ? who : null, today)];
  });
};

const dailyOf = (cards: readonly VoucherCard[], today: LocalDate): readonly VoucherDailyView[] =>
  cards.flatMap((c) => {
    if (c.daily === null || isLate(c, today)) return [];
    const read = todayIn(new Date(c.at));
    return [
      {
        name: nameIn(cards, c),
        amount: c.daily,
        note:
          read === today
            ? "Gasto diário que a Alelo sugere"
            : `Gasto diário que a Alelo sugeriu em ${shortDay(read)}`,
      },
    ];
  });

/** `Estorno de 18,50 reais`: the amount has its own place on the row, where it can be hidden. */
const AMOUNT_IN_NAME =
  /(?:\s+de)?\s*(?:R\$\s*\d[\d.]*(?:,\d{2})?|\d[\d.]*,\d{2}|\d[\d.]*(?=\s*reais\b))(?:\s*reais\b)?/gi;

/** A credit by what it is, "Seu Benefício Caiu" on Alelo's site; a purchase by its store. */
const titleOf = ({ who, amount }: VoucherMove) => {
  if (amount > 0 && /benef[ií]cio/i.test(who)) return "Benefício";
  const name = who.replace(AMOUNT_IN_NAME, "").trim();
  return name ? bankText(merchantName(name)) : amount > 0 ? "Crédito" : "Compra";
};

type Move = VoucherMove & { readonly kind: VoucherKind };

const sumsOf = (moves: readonly Move[]): VoucherSums => ({
  in: moves.reduce((sum, m) => sum + Math.max(0, m.amount), 0),
  out: moves.reduce((sum, m) => sum + Math.max(0, -m.amount), 0),
});

const monthView = (key: string, moves: readonly Move[], today: LocalDate): VoucherMonthView => ({
  key,
  name: monthTitle(key, today),
  sums: {
    tudo: sumsOf(moves),
    refeicao: sumsOf(moves.filter((m) => m.kind === "refeicao")),
    alimentacao: sumsOf(moves.filter((m) => m.kind === "alimentacao")),
  },
  rows: moves.map((m) => ({
    kind: m.kind,
    title: titleOf(m),
    day: shortDay(m.date),
    amount: m.amount,
  })),
});

export const vouchersView = (read: readonly VoucherCard[], today: LocalDate): VouchersView => {
  const cards = vouchersNow(read);
  const at = cards[0]?.at;
  const late = cards.some((c) => isLate(c, today));
  const moves = cards
    .flatMap((c) => c.moves.map((m) => ({ ...m, kind: c.kind })))
    .sort((a, b) => b.date.localeCompare(a.date));
  const begin = historyBegin(today);
  const keys = [...new Set(moves.map((m) => m.date.slice(0, 7)))].filter((key) => key >= begin);
  const first = moves.at(-1)?.date;
  return {
    source: at ? `Lido na Alelo ${readDay(at, today)}, ${clockText(at)}` : "",
    late: at && late ? `lido ${readDay(at, today)}` : "",
    cards: cards.map((c) => ({
      kind: c.kind,
      name: nameIn(cards, c),
      short: nameIn(cards, c, SHORT),
      balance: c.balance,
    })),
    benefits: benefitsOf(cards, today),
    daily: dailyOf(cards, today),
    months: keys.map((key) =>
      monthView(
        key,
        moves.filter((m) => m.date.startsWith(key)),
        today,
      ),
    ),
    footnote: first ? historyNote(first, today) : "",
  };
};
