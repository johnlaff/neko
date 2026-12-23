import type { PointsExpiryView, PointsMonthView } from "../../shared/points.ts";
import type { BankLineView, InvoiceRow } from "../../shared/screens.ts";
import type {
  VoucherCardView,
  VoucherDailyView,
  VoucherFilter,
  VoucherRowView,
  VoucherSums,
  VouchersView,
} from "../../shared/vouchers.ts";
import { capitalize, closesIn, DOTS, money, monthName, shortDate, signed } from "../format.ts";
import { valuesHidden } from "../privacy.ts";

export const monthOf = (key: string) => monthName(Number(key.slice(5, 7)));
export const shortMonth = (key: string) => capitalize(monthOf(key).slice(0, 3));
const dayIndex = (iso: string) => Date.parse(`${iso}T12:00:00Z`) / 86_400_000;

/** `2027-06` → `jun/27`, the way a bill says when a plan ends. */
export const monthYear = (key: string) => `${monthOf(key).slice(0, 3)}/${key.slice(2, 4)}`;

const daysTo = (date: string, today: string) => Math.round(dayIndex(date) - dayIndex(today));

/** Non-breaking: a wrap falls at the "·", never inside the date. */
const whole = (text: string) => text.replaceAll(" ", "\u00a0");

/** `vence hoje`, `vence amanhã`, `vence 12 nov`. */
export const dueText = (due: string, today: string) => {
  const d = daysTo(due, today);
  return whole(d === 0 ? "vence hoje" : d === 1 ? "vence amanhã" : `vence ${shortDate(due)}`);
};

/** A bill the sheet has coming back: the day it does, and that it did only once that day passed. */
const paidBack = ({ due, payback }: InvoiceRow, today: string) => {
  if (payback === null) return "Com reembolso";
  if (payback < today) return "Reembolsada";
  if (payback === today) return "Reembolso hoje";
  const sameMonth = payback.slice(0, 7) === due.slice(0, 7);
  return whole(`Reembolso ${sameMonth ? `dia ${Number(payback.slice(8))}` : shortDate(payback)}`);
};

/** Whose bill it is, when not the owner's own; null for his. */
export const billOwner = (c: InvoiceRow, today: string) => {
  if (c.owner) return `De ${c.owner}`;
  if (c.others) return "De outra pessoa";
  return c.reimbursed ? paidBack(c, today) : null;
};

/**
 * The bill in one line on its card: whose it is when not the owner's, else where it stands; then
 * the day it is due, only the day since the month is the screen's.
 */
export const cardLine = (c: InvoiceRow, today: string) => {
  const who = billOwner(c, today);
  const day = Number(c.due.slice(8, 10));
  const d = daysTo(c.due, today);
  const due = whole(
    c.state === "due"
      ? `venceu dia ${day}`
      : d === 0
        ? "vence hoje"
        : d === 1
          ? "vence amanhã"
          : `vence dia ${day}`,
  );
  const state =
    who ??
    (c.state === "due" || c.state === "future"
      ? null
      : c.state === "closed" || c.bank?.closed
        ? "Fechada"
        : c.bank?.onlyParcels
          ? "Só parcelas por enquanto"
          : closesIn(c.closesInDays, c.closingEstimated));
  return state ? `${state} · ${due}` : capitalize(due);
};

/** Where the bill's cycle stands, for the pill on its page: `Deve fechar 5 nov`, `Fechada`. */
export const closeText = (c: InvoiceRow, today: string) => {
  if (c.state === "due" || c.state === "closed" || c.bank?.closed) return "Fechada";
  const d = daysTo(c.closing, today);
  const verb = c.closingEstimated ? "Deve fechar" : "Fecha";
  return whole(`${verb} ${d === 0 ? "hoje" : d === 1 ? "amanhã" : shortDate(c.closing)}`);
};

/** Under the card's name on its page: `Fatura de novembro · vence 12 nov`. */
export const billTitle = (c: InvoiceRow, today: string) => {
  const due = c.state === "due" ? whole(`venceu ${shortDate(c.due)}`) : dueText(c.due, today);
  return capitalize(
    [billOwner(c, today), `fatura de ${monthOf(c.due.slice(0, 7))}`, due]
      .filter(Boolean)
      .join(" · "),
  );
};

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/** A purchase's day on its bill: `Hoje`, `Ontem, 19 nov`, `Segunda, 17 nov`. */
export const buyDay = (date: string, today: string) => {
  const d = -daysTo(date, today);
  if (d === 0) return "Hoje";
  if (d === 1) return `Ontem, ${shortDate(date)}`;
  return `${WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? ""}, ${shortDate(date)}`;
};

export const isParcel = (l: Pick<BankLineView, "installments">) => (l.installments ?? 1) > 1;

/** A purchase's first letter, for its avatar when no category fits: the way banks show a store. */
export const initialOf = (name: string) => name.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? "";

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Names in a sentence: `Fone`, `Fone e Sofá`, `Fone, Sofá e Curso`. */
export const listed = (names: readonly string[]) =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;

/** `junho`, or `junho de 2027` outside today's year. */
export const monthLong = (key: string, today: string) =>
  key.slice(0, 4) === today.slice(0, 4) ? monthOf(key) : `${monthOf(key)} de ${key.slice(0, 4)}`;

/** `2026-11` plus `n` months. */
export const monthAfter = (key: string, n: number) => {
  const at = Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1 + n;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
};

const grouped = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
/** Points as the screen says them, `48.250`; they hide with the values, as an amount does. */
export const points = (n: number) =>
  valuesHidden() ? DOTS : `${n < 0 ? "−" : ""}${grouped.format(Math.abs(n))}`;

/** What a movement did to the balance: `+17`, `−2.000`. */
export const signedPoints = (n: number) => `${n < 0 ? "−" : "+"}${points(Math.abs(n))}`;

export const pointsWord = (n: number) => (n === 1 && !valuesHidden() ? "ponto" : "pontos");

/** `48.250 pontos`, `1 ponto`. */
export const pointsText = (n: number) => `${points(n)} ${pointsWord(n)}`;

/** Faturas' line when points are about to expire: `1.200 pontos vencem em 31 out`. */
export const pointsExpiring = (e: Pick<PointsExpiryView, "points" | "when">) =>
  `${pointsText(e.points)} ${pointsWord(e.points) === "ponto" ? "vence" : "vencem"} ${e.when}`;

/** What expires, before it is read on the phone or once that reading no longer holds. */
export const EXPIRY = "Quando os pontos vencem";

/** The page with nothing to show: before Livelo's first balance, or when it could not be read. */
export const NO_POINTS = "Sem pontos para mostrar agora. Eles vêm dos e-mails da Livelo.";

/** What a month did to the balance, for the older ones: `+1.803`, `−1.351`. */
export const pointsNet = (m: Pick<PointsMonthView, "in" | "out">) => signedPoints(m.in - m.out);

/** A month's points beside its name: `Entraram 1.711 · saíram 2.000`. */
export const pointsSums = (m: Pick<PointsMonthView, "in" | "out">) =>
  capitalize(
    [m.in > 0 && `entraram ${points(m.in)}`, m.out > 0 && `saíram ${points(m.out)}`]
      .filter(Boolean)
      .join(" · "),
  );

/** The page when VR and VA could not be read now. */
export const NO_VOUCHERS = "Sem VR e VA para mostrar agora. A última leitura continua guardada.";

/**
 * Faturas' line: `VR R$ 802,00 · VA R$ 470,55`, with when they were read once that no longer holds,
 * or what the page is before the first reading.
 */
export const vouchersLine = (
  v: Pick<VouchersView, "late"> & {
    readonly cards: readonly Pick<VoucherCardView, "short" | "balance">[];
  },
) =>
  [...v.cards.map((c) => `${c.short}\u00a0${money(c.balance)}`), v.late]
    .filter(Boolean)
    .join(" · ") || "Saldo do seu VR e do seu VA";

/** `R$ 32,08 por dia na Refeição`. */
export const voucherDaily = (d: Pick<VoucherDailyView, "amount" | "name">) =>
  `${money(d.amount)} por dia na ${d.name}`;

/** A month's money beside its name: `Entraram R$ 880,00 · saíram R$ 101,40`. */
export const voucherSums = (m: VoucherSums) =>
  capitalize(
    [m.in > 0 && `entraram ${money(m.in)}`, m.out > 0 && `saíram ${money(m.out)}`]
      .filter(Boolean)
      .join(" · "),
  );

export const VOUCHER_KINDS: Record<VoucherRowView["kind"], string> = {
  refeicao: "Refeição",
  alimentacao: "Alimentação",
};

/** Under a movement: `5 out · Refeição`, or only the day while one card is on screen. */
export const voucherNote = (r: Pick<VoucherRowView, "day" | "kind">, filter: VoucherFilter) =>
  filter === "tudo" ? `${r.day} · ${VOUCHER_KINDS[r.kind]}` : r.day;

/** What a movement did to the card: `−R$ 18,50`, `+R$ 880,00`. */
export const voucherAmount = (cents: number) => signed(cents, cents < 0 ? "−" : "+");
