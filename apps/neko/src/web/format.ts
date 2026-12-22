import type { SaldoWaiting } from "@neko/engine";
import { bankText } from "../shared/text.ts";
import { valuesHidden } from "./privacy.ts";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
/** Shown in place of every amount while values are hidden. */
/** What stands for a number while values are hidden, where the R$ is already on screen. */
export const DOTS = "••••";
export const HIDDEN_MONEY = `R$\u00a0${DOTS}`;
/** Any amount written into a sentence by the Worker or Mia: `R$ 64,00`, `−R$ 1.234,56`, `R$ +5`. */
const MONEY_IN_TEXT = /(?:[−+-]\s?)?R\$\s?[−+-]?\s?[\d.,]*\d/g;
/** A sentence with its amounts hidden, so text that comes ready (Mia's line) hides like the rest. */
export const hideMoneyIn = (text: string) => text.replace(MONEY_IN_TEXT, () => HIDDEN_MONEY);
/** The sentence as it is, or with its amounts hidden while values are hidden. */
export const maskMoney = (text: string) => (valuesHidden() ? hideMoneyIn(text) : text);

/**
 * Typographic minus (−) instead of a hyphen, matching the explicit signs in lists. While values
 * are hidden every amount reads the same, so nothing leaks through its length.
 */
export const money = (cents: number) =>
  valuesHidden() ? HIDDEN_MONEY : brl.format(cents / 100).replace("-", "−");

/** The amount as it is, even while values are hidden: for a message the owner chose to send. */
export const plainMoney = (cents: number) => brl.format(cents / 100).replace("-", "−");

const brlWhole = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
/**
 * Whole reais, for what has not happened (Simular): a simulation is a direction, not a value to
 * the cent, and it should not read like one.
 */
export const roundMoney = (cents: number) => {
  if (valuesHidden()) return HIDDEN_MONEY;
  // Under a real either way, whole reais would read R$ 0 or R$ 1 and lose what it is: the cents stay.
  if (cents !== 0 && Math.abs(cents) < 100) return money(cents);
  // Half a real rounds away from zero both ways, so +R$ 1,50 and −R$ 1,50 read R$ 2 and −R$ 2.
  const reais = Math.sign(cents) * Math.round(Math.abs(cents) / 100);
  return brlWhole.format(reais || 0).replace("-", "−");
};

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
export const monthName = (m: number) => MONTHS[m - 1] ?? "";

/** `2026-10-13` → `13 out`. */
export const shortDate = (iso: string) =>
  `${Number(iso.slice(8, 10))} ${monthName(Number(iso.slice(5, 7))).slice(0, 3)}`;

/** `15 nov`, or `10 fev 2027` outside today's year. */
export const dayLabel = (iso: string, today: string) =>
  iso.slice(0, 4) === today.slice(0, 4) ? shortDate(iso) : `${shortDate(iso)} ${iso.slice(0, 4)}`;

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const weekday = (iso: string) => WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()] ?? "";

export const days = (n: number) => (n === 1 ? "1 dia" : `${n} dias`);

/** Banks Meu Pluggy stopped reading, under Para lançar: what they moved since is not there yet. */
export const stalledText = (stalled: readonly { label: string; since: string }[]) => {
  const names = stalled.map((b) => `${b.label} desde ${shortDate(b.since)}`);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0];
  return `Sem atualizar: ${list}. O que mudou depois ainda não aparece aqui.`;
};

/**
 * The same banks, short, at the foot of Para lançar in place of "Bancos lidos …" (whose time is
 * the oldest bank's, so the stalled one's), in the panel's words: "Banco Azul sem atualizar desde
 * 28 set", "Inter e Itaú sem atualizar". The Android app (Format.stalledShort) says it the same way.
 */
export const stalledShort = (stalled: readonly { label: string; since: string }[]) => {
  if (stalled.length === 0) return "";
  if (stalled.length === 1) {
    const [b] = stalled;
    return `${b?.label} sem atualizar desde ${shortDate(b?.since ?? "")}`;
  }
  const names = stalled.map((b) => b.label);
  return `${names.slice(0, -1).join(", ")} e ${names.at(-1)} sem atualizar`;
};

/**
 * Under the Saldo, the planned lines the bank does not show yet: "Aulas Inglês (R$ 199,00, 29 out)
 * ainda não aparece no banco." Not paid yet, or paid and not listed yet: either way, nothing to
 * launch. The Android app (Format.waitingText) says it the same way.
 */
export const waitingText = (waiting: readonly SaldoWaiting[]) => {
  const names = waiting.map((w) => `${w.description} (${money(w.amount)}, ${shortDate(w.date)})`);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0];
  return `${list ?? ""} ainda não ${waiting.length > 1 ? "aparecem" : "aparece"} no banco.`;
};

/** A bill's change on Para lançar, before its amount: "Subiu R$ 639,90", "Caiu R$ 20,00". */
export const billMove = (change: number) => (change < 0 ? "Caiu" : "Subiu");

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * What a bill's change is made of, under it: "17 compras de 11 a 14 dez", "2 compras e 1 estorno
 * em 3 out", "3 compras de 28 nov a 2 dez". The Android app (Format.purchasesText) says it the
 * same way.
 */
export const purchasesText = (p: {
  readonly buys: number;
  readonly refunds: number;
  readonly from: string | null;
  readonly to: string | null;
}) => {
  const what = [
    p.buys > 0 ? count(p.buys, "compra", "compras") : null,
    p.refunds > 0 ? count(p.refunds, "estorno", "estornos") : null,
  ]
    .filter(Boolean)
    .join(" e ");
  if (!p.from || !p.to || what === "") return what;
  const when =
    p.from === p.to
      ? `em ${shortDate(p.to)}`
      : p.from.slice(0, 7) === p.to.slice(0, 7)
        ? `de ${Number(p.from.slice(8, 10))} a ${shortDate(p.to)}`
        : `de ${shortDate(p.from)} a ${shortDate(p.to)}`;
  return `${what} ${when}`;
};

/** The row that opens the rest of a bill's purchases: "Mais 14 compras", or "3 compras" alone. */
export const morePurchases = (hidden: number, shown: number) =>
  shown > 0 ? `Mais ${count(hidden, "compra", "compras")}` : count(hidden, "compra", "compras");

/**
 * What opens the newest purchases when none add up to a bill's change: a list, with the newest
 * day (it tells whether the bank is behind): "3 compras recentes, até 4 out".
 */
export const latestPurchases = (n: number, to: string | null) => {
  const head = count(n, "compra recente", "compras recentes");
  return to === null ? head : `${head}, ${n === 1 ? "em" : "até"} ${shortDate(to)}`;
};

/**
 * When the bank's purchases add up to nothing that explains a bill's change: the figure to check in
 * the bank's app, and what to do when it is not that: type the bank app's figure (`other`, an open
 * bill), or leave the item.
 */
export const unmatchedText = (due: string, bill: number, other: boolean) =>
  `As compras do banco não somam essa diferença. Confira no app do banco se a fatura de ${shortDate(due)} é ${money(bill)}. Se não for, use ${other ? "Outro valor" : "Ignorar"}.`;

/** Outro valor's field: what the bank said, so the owner compares it with the bank's app. */
export const bankSaid = (bill: number) => `O banco informou ${money(bill)}`;

/** Under Outro valor's field, when the bill has a payback: it follows the value typed. */
export const paybackFollows = (ahead: number) =>
  ahead > 0
    ? `O reembolso segue o valor que você escrever, menos ${money(ahead)} que já voltou.`
    : "O reembolso segue o valor que você escrever.";

/**
 * Under Para lançar, one quiet line: today's launches, still to undo, and what Ignorar set aside
 * ("2 lançados hoje · 1 ignorado"). Empty when there is neither.
 */
export const historyCount = (launched: number, ignored: number) =>
  [
    launched === 0 ? "" : launched === 1 ? "1 lançado hoje" : `${launched} lançados hoje`,
    ignored === 0 ? "" : ignored === 1 ? "1 ignorado" : `${ignored} ignorados`,
  ]
    .filter(Boolean)
    .join(" · ");

/** "5 de 6", read aloud as the button it is: it opens the list of items. */
export const jumpLabel = (at: number, total: number) => `Escolher item, ${at} de ${total}`;

/**
 * What a queue item's Detalhes holds: the bank's movements, or only the sheet's whole cells, each a
 * whole day ("Ver o dia na planilha"), which the line Lançar writes is a part of. `days` are the
 * cells' distinct days.
 */
export const detailsLabel = (bank: number, days: readonly string[]) =>
  bank > 0 || days.length === 0
    ? "Detalhes"
    : days.length === 1
      ? "Ver o dia na planilha"
      : `Ver os ${days.length} dias na planilha`;

export { bankText };

/** The usual card's closing, from `closesInDays`, which counts today: 1 is today, 2 tomorrow. */
export const closesIn = (closesInDays: number, estimated = false) => {
  // An estimated closing day says so in words ("Deve fechar"): a "≈" reads well before a date, not
  // before "hoje".
  const verb = estimated ? "Deve fechar" : "Fecha";
  return closesInDays <= 1
    ? `${verb} hoje`
    : closesInDays === 2
      ? `${verb} amanhã`
      : `${verb} em ${days(closesInDays - 1)}`;
};

export { sheetCellUrl } from "../shared/sheet.ts";

const LONG_WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const dayIndex = (iso: string) => Date.parse(`${iso}T12:00:00Z`) / 86_400_000;

/** `Hoje`, `Amanhã` or `Quinta, 9 out`, relative to the sheet's today. */
export const relativeDay = (iso: string, today: string) => {
  const diff = Math.round(dayIndex(iso) - dayIndex(today));
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Amanhã";
  const name = LONG_WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()] ?? "";
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}, ${shortDate(iso)}`;
};

/** `Segunda, 5 de outubro`: the day Hoje opens on, in its top. */
export const longDay = (iso: string) => {
  const name = LONG_WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()] ?? "";
  return `${capitalize(name)}, ${Number(iso.slice(8, 10))} de ${monthName(Number(iso.slice(5, 7)))}`;
};

/** Desfazer on the toast says what came back: "Lançado: Sorveteria, R$ 23,50" → "Desfeito: Sorveteria, R$ 23,50". */
export const undoneText = (said: string) => {
  const what = /^(?:Lançado|Ignorado): (.+)$/.exec(said)?.[1];
  return what ? `Desfeito: ${what}` : "Desfeito";
};

/** Digits with dots every three, or none, then a comma and its cents: `1.234,56`, `1234`, `12,`. */
const MONEY = /^(?:\d{1,3}(?:\.\d{3})+|\d*)(?:,\d*)?$/;

/** Parses a typed amount like `1.234,56` into cents; null when empty or invalid. */
export const toCents = (s: string): number | null => {
  const raw = s.trim();
  // "42,50", "1.950,00" and "2.000" as written here; with no comma, a final ".5" or ".50" is the
  // cents ("42.50" from a keypad with only a dot). Anything else ("42.50.", "1.950.5") is no value,
  // so a stray mark never turns into 100 times the amount.
  const dot = /^\d*\.\d{1,2}$/.test(raw);
  if (!/\d/.test(raw) || !(dot || MONEY.test(raw))) return null;
  const t = dot ? raw : raw.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
};

/** `outubro` → `Outubro`: every label starts with a capital letter. */
export const capitalize = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

/** A signed amount for ledgers: `+R$ 10,00`, `−R$ 10,00`, and no sign at zero. */
export const signed = (cents: number, sign: "+" | "−") =>
  cents === 0 ? money(0) : `${sign}${money(Math.abs(cents))}`;

const SP_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
const SP_TIME = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});
/**
 * The day of a moment, in São Paulo: `2026-10-05T01:00:00Z` is still `4 out` there. A civil date
 * stays the day it says, and an unreadable one reads as nothing rather than breaking the screen.
 */
export const readDayLabel = (iso: string) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    // A day that does not exist (30 fev) reads as nothing too, as on Android.
    const day = new Date(`${iso}T12:00:00Z`);
    return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(iso) ? shortDate(iso) : "";
  }
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : shortDate(SP_DAY.format(d));
};
/** When the sheet was read, in the same date style as the rest of the app: `4 out, 21:11`. */
export const readAtLabel = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${shortDate(SP_DAY.format(d))}, ${SP_TIME.format(d)}`;
};

/**
 * Who sold it, as a bank app shows a card line: one space between words, and without the payment
 * company the charge went through ("DL *UberRides", "MP*MERCADOLIVRE", "PAYPAL *NETFLIX").
 */
const ACQUIRER = /^(dl|pg|pag|pags|mp|ifd|ec|pp|paypal|sumup|zp|ebn|ebanx)\s*\*\s*/i;
export const merchantName = (text: string) => {
  const spaced = text.replace(/\s+/g, " ").trim();
  return spaced.replace(ACQUIRER, "") || spaced;
};

/** The bank writes the parcel into the text too ("LOJA PARC 03/06"); the line already says it. */
export const bankLineName = (l: { description: string; installment: number | null }) =>
  bankText(
    merchantName(
      l.installment === null
        ? l.description
        : l.description.replace(/\s*(parc(ela)?\.?\s*)?\d{1,2}\s*\/\s*\d{1,2}\s*$/i, ""),
    ),
  );
