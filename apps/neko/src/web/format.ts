import type { SaldoWaiting } from "@neko/engine";
import type { BillAsk } from "../shared/queue.ts";
import { bankLineName, bankText, merchantName, theName } from "../shared/text.ts";
import { valuesHidden } from "./privacy.ts";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
/** Shown in place of every amount while values are hidden. */
/** What stands for a number while values are hidden, where the R$ is already on screen. */
export const DOTS = "••••";
export const HIDDEN_MONEY = `R$\u00a0${DOTS}`;
/** Any amount written into a sentence by the Worker or Mia: `R$ 64,00`, `−R$ 1.234,56`, `R$ +5`, `R$ 3 mil`. */
const MONEY_IN_TEXT = /(?:[−+-]\s?)?R\$\s?[−+-]?\s?[\d.,]*\d(?:\s+mil\b)?/g;
/** A sentence with its amounts hidden, so text that comes ready (Mia's line) hides like the rest. */
export const hideMoneyIn = (text: string) => text.replace(MONEY_IN_TEXT, () => HIDDEN_MONEY);

const DAY = "(?:3[01]|[12]?\\d)";
const MONTH =
  "(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez|janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?!\\p{L})";
/** What a number may be without telling an amount. Money is here because `hideMoneyIn` hides it. */
const TELLS_NOTHING = [
  MONEY_IN_TEXT.source,
  // The number of a list's item, and a name with digits, like C6.
  "^\\s*\\d{1,2}[.)](?=\\s)",
  "\\p{L}+\\d[\\p{L}\\d]*",
  // Dates: `dia 12`, `12/04`, `3 e 4 out`, `abril de 2027`, `em 2026.`
  `(?<!\\p{L})dias?\\s+${DAY}(?!\\d|[.,]\\d)`,
  "\\d{1,2}/(?:20\\d\\d|\\d{1,2}(?:/\\d{2,4})?)(?!\\d)",
  `${DAY}º?(?:\\s+[ea]\\s+${DAY})?(?:\\s+de\\s+|\\s+|/)${MONTH}`,
  `(?<!\\p{L})${MONTH}(?:\\s+de\\s+|\\s+|/)20\\d\\d(?!\\d|[.,]\\d)`,
  "(?<!\\p{L})(?:de|em|até|desde)\\s+20\\d\\d(?=\\s+[^\\sp\\d]|[.,](?!\\d)|[;:!?)])",
  // Percentages and everyday counts.
  "\\d{1,3}(?:,\\d+)?\\s?%",
  "\\d{1,3}(?:x|\\s+(?:dias?|semanas?|m[eê]s|meses|anos?|horas?|vez|vezes|parcelas?|compras?|faturas?))(?!\\p{L})",
].join("|");
const COUNTS_IN_TEXT = new RegExp(
  `(${TELLS_NOTHING})|[−+-]?\\d(?:[\\d.,]*\\d)?(?:\\s+mil(?!\\p{L}))?([^\\S\\n]+pontos?(?!\\p{L}))?`,
  "gimu",
);
/**
 * Mia's words with every number hidden but the ones known to tell nothing. Points say what they are
 * only after the number, or not at all ("dos 48.250, 800 vencem"), so nothing waits for the word.
 */
export const hideCountsIn = (text: string) =>
  text.replace(COUNTS_IN_TEXT, (_, plain?: string, unit?: string) =>
    // The word stays plural, or a single point would show.
    plain !== undefined ? plain : unit ? `${DOTS} pontos` : DOTS,
  );
/** Words of Mia's, or the owner's to her, as they are or with every amount hidden. */
export const maskMia = (text: string) => (valuesHidden() ? hideMoneyIn(hideCountsIn(text)) : text);
/** The sentence as it is, or with its amounts hidden while values are hidden. */
export const maskMoney = (text: string) => (valuesHidden() ? hideMoneyIn(text) : text);
/** A sentence in parts, its amounts (hidden or not) apart from the words. */
export const moneyParts = (text: string) =>
  text
    .split(/((?:[−+-]\s?)?R\$\s?(?:[−+-]?\s?[\d.,]*\d|••••))/)
    .map((t, i) => ({ text: t, money: i % 2 === 1 }))
    .filter((p) => p.text !== "");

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

const listed = (names: readonly string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : (names[0] ?? "");

/**
 * Banks Meu Pluggy stopped reading, on their card over Para lançar: which and since when, then what
 * is missing because of it. The Android app (Format.stalledTitle, stalledText) says it the same way.
 */
export const stalledTitle = (stalled: readonly { label: string; since: string }[]) => {
  // "O Nubank e o Itaú": only the first article opens the sentence.
  const names = listed(
    stalled.map((b, i) =>
      i === 0 ? theName(b.label) : theName(b.label).replace(/^./, (a) => a.toLowerCase()),
    ),
  );
  return stalled.length === 1
    ? `${names} não atualiza desde ${shortDate(stalled[0]?.since ?? "")}`
    : `${names} não atualizam`;
};
export const stalledText = (stalled: readonly { label: string; since: string }[]) =>
  stalled.length === 1
    ? "O que você gastou depois disso ainda não aparece em Para lançar."
    : `${listed(stalled.map((b) => `${b.label} desde ${shortDate(b.since)}`))}. O que você gastou depois disso ainda não aparece em Para lançar.`;

/**
 * On a closed day, the planned lines the bank does not show yet: "Aulas Inglês (R$ 199,00, 29 out)
 * ainda não aparece no banco." Not paid yet, or paid and not listed yet: either way, nothing to
 * launch. The Android app (Format.waitingText) says it the same way.
 */
export const waitingText = (waiting: readonly SaldoWaiting[]) => {
  const names = waiting.map((w) => `${w.description} (${money(w.amount)}, ${shortDate(w.date)})`);
  return `${listed(names)} ainda não ${waiting.length > 1 ? "aparecem" : "aparece"} no banco.`;
};

/** Under a bill's new total that no purchase explains: "R$ 1.637,81 acima do valor da planilha". */
export const billGap = (change: number) =>
  `${money(Math.abs(change))} ${change < 0 ? "abaixo" : "acima"} do valor da planilha`;

/** The question a bill like that asks before Lançar: "No app do Itaú, a fatura é R$ 2.000,00?". */
export const billQuestion = (ask: BillAsk) =>
  `No ${ask.app}, a ${ask.bill} é ${money(ask.amount)}?`;

/** Outro valor, when the bill has a payback: where it goes, and what already came back. */
export const paybackFollows = (ahead: number) =>
  ahead > 0
    ? `Como o cartão é de outra pessoa, o reembolso vai para o mesmo valor, menos ${money(ahead)} que já voltou.`
    : "Como o cartão é de outra pessoa, o reembolso vai para o mesmo valor.";

/**
 * What the owner told Mia, in quotes. With the values hidden, null: a value said in words ("cento
 * e vinte reais") has no digits to cover.
 */
export const saidText = (said: string) => (valuesHidden() ? null : `“${said}”`);

/** What Lançar says, with the value it launches: "Lançar R$ 42,50". Hidden, only the word. */
export const goText = (go: { readonly text: string; readonly amount: number | null }) =>
  go.amount === null || valuesHidden() ? go.text : `${go.text} ${money(go.amount)}`;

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

export { bankLineName, bankText, merchantName };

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

/** What a toast is about: "Lançado: Sorveteria, R$ 23,50" → "Sorveteria, R$ 23,50". */
const toastSubject = (said: string) => /^(?:Lançado|Ignorado|Não desfez): (.+)$/.exec(said)?.[1];

/** Desfazer on the toast says what came back: "Lançado: Sorveteria, R$ 23,50" → "Desfeito: Sorveteria, R$ 23,50". */
export const undoneText = (said: string) => {
  const what = toastSubject(said);
  return what ? `Desfeito: ${what}` : "Desfeito";
};

/** The same when it failed and only gets to say so after another launch: which one it was. */
export const notUndoneText = (said: string) => {
  const what = toastSubject(said);
  return what ? `Não desfez: ${what}` : "Não desfez";
};

/** On a launch another one came after in the same cell: "Desfaça antes: Sorveteria, R$ 23,50". */
export const undoFirstText = (later: { readonly title: string; readonly amount: number }) =>
  `Desfaça antes: ${later.title}, ${money(later.amount)}`;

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
/** Today in São Paulo, `2026-10-05`. */
export const civilToday = () => SP_DAY.format(new Date());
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

/** Under Para lançar: "Bancos lidos às 06:00", or with the day when it was not today. */
export const banksRead = (iso: string | null, today: string) => {
  const d = new Date(iso ?? "");
  if (Number.isNaN(d.getTime())) return "Bancos ainda não lidos";
  return SP_DAY.format(d) === today
    ? `Bancos lidos às ${SP_TIME.format(d)}`
    : `Bancos lidos em ${readAtLabel(iso)}`;
};

/** A moment's day and time in São Paulo, for words of its own; null when unreadable. */
export const momentOf = (iso: string | null | undefined) => {
  const d = new Date(iso ?? "");
  return Number.isNaN(d.getTime()) ? null : { day: SP_DAY.format(d), time: SP_TIME.format(d) };
};

/** When the sheet was read, in the same date style as the rest of the app: `4 out, 21:11`. */
export const readAtLabel = (iso: string | null) => {
  const d = new Date(iso ?? "");
  if (Number.isNaN(d.getTime())) return "";
  return `${shortDate(SP_DAY.format(d))}, ${SP_TIME.format(d)}`;
};
