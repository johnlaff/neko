import { addDays, clockIn, type LocalDate, localDate, todayIn } from "@neko/engine";

export const MONTHS = [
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

const monthOf = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1] ?? "";

/** `5 out`. */
export const shortDay = (day: string) => `${Number(day.slice(8, 10))} ${monthOf(day).slice(0, 3)}`;

/** `5 out`, or `30 dez de 2025` outside today's year. */
export const dayOf = (day: string, today: string) =>
  `${shortDay(day)}${day.slice(0, 4) === today.slice(0, 4) ? "" : ` de ${day.slice(0, 4)}`}`;

/** `Outubro`, or `Dezembro de 2025` outside today's year, over a month of a statement. */
export const monthTitle = (key: string, today: string) => {
  const name = monthOf(key);
  const title = `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
  return key.slice(0, 4) === today.slice(0, 4) ? title : `${title} de ${key.slice(0, 4)}`;
};

/** `hoje`, `em 5 out`, `em 30 dez de 2025`: the day the owner opened the site something came from. */
export const readDay = (at: string, today: string) => {
  const day = todayIn(new Date(at));
  return day === today ? "hoje" : `em ${dayOf(day, today)}`;
};

/** `08:20`, in São Paulo. */
export const clockText = (at: string) => {
  const { hour, minute } = clockIn(new Date(at));
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
};

/** The first month a statement shows: twelve with this one, whether or not each has something in it. */
export const historyBegin = (today: LocalDate) =>
  addDays(localDate(`${Number(today.slice(0, 4)) - 1}${today.slice(4, 7)}-01`), 31).slice(0, 7);

/** Under a statement's oldest month, from the first day it knows of: since when it is. */
export const historyNote = (first: LocalDate, today: LocalDate) => {
  const begin = historyBegin(today);
  return first.slice(0, 7) <= begin
    ? `Um ano de histórico, desde ${monthTitle(begin, today).toLowerCase()}.`
    : `O histórico começa em ${dayOf(first, today)}.`;
};

/** Joining words that stay lowercase inside a name. */
const SMALL_WORDS = new Set("a as o os e de da das do dos em na no para".split(" "));

/**
 * A bank's description as people write it: banks send "PIX FEIRA DO BAIRRO" in capitals, read as
 * "Pix Feira do Bairro". Text that already has lowercase, and words with digits, stay as sent.
 * The web's lists and the notifications both use it.
 */
export const bankText = (text: string) => {
  if (/\p{Ll}/u.test(text)) return text;
  return text
    .split(" ")
    .map((word, i) => {
      if (/\d/.test(word)) return word;
      const lower = word.toLocaleLowerCase("pt-BR");
      if (i > 0 && SMALL_WORDS.has(lower)) return lower;
      return lower.charAt(0).toLocaleUpperCase("pt-BR") + lower.slice(1);
    })
    .join(" ");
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

/**
 * How a movement is named on screen: the bank's text without what its line already says ("PIX
 * ENVIADO 1510 FEIRA DO BAIRRO" reads "Feira do Bairro", over "Pix · 15 out"). Only shown: what
 * goes into the sheet keeps the whole name.
 */
const PIX_HEAD =
  /^(?:pix|ted)\b[\s:-]*(?:(?:enviad|recebid)[oa]\b|transf\w*|qr\s?codes?\b|qrs\b)?[\s:-]*(?:(?:des|rem)\b:?)?[\s:-]*(?:\d{2}\/?\d{2}\b)?[\s:-]*(?:(?:de|da|do|para)\s+)?/i;
const DAY_TAIL = /\s+\d{2}\/\d{2}$/;
export const shownName = (text: string): string => {
  const whole = bankText(text.replace(/\s+/g, " ").trim());
  const name = whole.replace(PIX_HEAD, "").replace(DAY_TAIL, "").trim();
  return name === "" ? whole : name.charAt(0).toLocaleUpperCase("pt-BR") + name.slice(1);
};

/** Names a sentence calls "a": the rest of the banks and cards are "o". */
const SHE = /^(?:caixa|xp)\b/i;

/** "do Itaú", "da Caixa". */
export const ofThe = (name: string): string => `${SHE.test(name) ? "da" : "do"} ${name}`;

/** "O Itaú", "A Caixa", opening a sentence. */
export const theName = (name: string): string => `${SHE.test(name) ? "A" : "O"} ${name}`;
