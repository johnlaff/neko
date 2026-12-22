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
