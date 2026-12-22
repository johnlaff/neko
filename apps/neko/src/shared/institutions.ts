export interface BankPaint {
  /** The bill's card, a gradient in three stops: a light one, the brand's, a dark one. */
  readonly card: readonly [string, string, string];
  /** The words on it, 4.5:1 or more on all three. */
  readonly ink: string;
  /**
   * Its part of a bar, per theme: in a month behind, then in the one picked. Both hold 3:1 against
   * a panel, which most brand colours do not on one theme or the other.
   */
  readonly bar: {
    readonly dark: readonly [string, string];
    readonly light: readonly [string, string];
  };
}

/** A card of a bank the app does not know: warm grey, as the rest of the app. */
export const NEUTRAL_PAINT: BankPaint = {
  card: ["#4A453E", "#37332D", "#24211D"],
  ink: "#FFFFFF",
  bar: { dark: ["#69655E", "#87837C"], light: ["#96918A", "#37332D"] },
};

/**
 * Banks and card issuers the app recognises by a card's name in the sheet, to show the issuer's
 * official mark instead of two letters. Each mark is the issuer's own vector artwork in one colour
 * (web/bankMarks.ts, Android res/drawable/bank_*.xml), shown only to tell the owner's own cards
 * apart. `bg`/`fg` are the brand colours of its tile. Order matters: the first match wins, and
 * Amazon comes first because its card is issued by Bradescard.
 */
export const INSTITUTIONS = [
  {
    slug: "amazon",
    name: "Amazon",
    words: ["amazon"],
    bg: "#232F3E",
    fg: "#FF9900",
    paint: {
      card: ["#374454", "#232F3E", "#101C29"],
      ink: "#FFFFFF",
      bar: { dark: ["#586677", "#778597"], light: ["#8593A5", "#232F3E"] },
    },
  },
  {
    slug: "itau",
    name: "Itaú",
    words: ["itau", "itaucard"],
    bg: "#FF6200",
    fg: "#FFFFFF",
    paint: {
      card: ["#FF9A3D", "#EC7000", "#CB6003"],
      ink: "#1C1000",
      bar: { dark: ["#A34C02", "#EC7000"], light: ["#E96F02", "#B35301"] },
    },
  },
  {
    slug: "bradesco",
    name: "Bradesco",
    words: ["bradesco"],
    bg: "#CC092F",
    fg: "#FFFFFF",
    paint: {
      card: ["#DF2B3E", "#CC092F", "#88011B"],
      ink: "#FFFFFF",
      bar: { dark: ["#CB062E", "#F13F4D"], light: ["#FF565D", "#CC092F"] },
    },
  },
  {
    slug: "inter",
    name: "Banco Inter",
    words: ["inter", "banco inter"],
    bg: "#EA7100",
    fg: "#FFFFFF",
    paint: {
      card: ["#FF9047", "#EA7100", "#C96104"],
      ink: "#1C1000",
      bar: { dark: ["#A24D04", "#EA7100"], light: ["#E87004", "#B25505"] },
    },
  },
  {
    slug: "nubank",
    name: "Nubank",
    words: ["nubank", "nu"],
    bg: "#820AD1",
    fg: "#FFFFFF",
    paint: {
      card: ["#9B3FF0", "#820AD1", "#5A0791"],
      ink: "#FFFFFF",
      bar: { dark: ["#9029E2", "#AC57FE"], light: ["#B570FE", "#820AD1"] },
    },
  },
  {
    slug: "mercadopago",
    name: "Mercado Pago",
    words: ["mercado pago", "mercadopago"],
    bg: "#00BCFF",
    fg: "#0A0080",
    paint: {
      card: ["#80D2FE", "#00BCFF", "#058EC1"],
      ink: "#1C1000",
      bar: { dark: ["#036C95", "#00BCFF"], light: ["#009CD4", "#0077A3"] },
    },
  },
  {
    slug: "bancodobrasil",
    name: "Banco do Brasil",
    words: ["banco do brasil", "bb", "ourocard"],
    bg: "#FCFC30",
    fg: "#465EFF",
    paint: {
      card: ["#FEFF4E", "#FCFC30", "#CDCD08"],
      ink: "#1C1000",
      bar: { dark: ["#696900", "#FCFC30"], light: ["#989706", "#737305"] },
    },
  },
  {
    slug: "sicoob",
    name: "Sicoob",
    words: ["sicoob", "sicoobcard"],
    bg: "#003641",
    fg: "#C9D200",
    paint: {
      card: ["#1B4B57", "#003641", "#002128"],
      ink: "#FFFFFF",
      bar: { dark: ["#3D6C78", "#5C8B97"], light: ["#6999A6", "#003641"] },
    },
  },
  {
    slug: "santander",
    name: "Santander",
    words: ["santander"],
    bg: "#EC0000",
    fg: "#FFFFFF",
    paint: {
      card: ["#EA0101", "#EA0101", "#A40101"],
      ink: "#FFFFFF",
      bar: { dark: ["#CC0301", "#FE2A1E"], light: ["#FF5847", "#E00302"] },
    },
  },
  {
    slug: "caixa",
    name: "Caixa",
    words: ["caixa", "cef"],
    bg: "#005CA9",
    fg: "#FFFFFF",
    paint: {
      card: ["#2674C3", "#005CA9", "#013667"],
      ink: "#FFFFFF",
      bar: { dark: ["#1366B3", "#3A86D7"], light: ["#4A95E7", "#005CA9"] },
    },
  },
  {
    slug: "c6bank",
    name: "C6 Bank",
    words: ["c6", "c6 bank", "c6bank"],
    bg: "#242424",
    fg: "#FFFFFF",
    paint: {
      card: ["#383838", "#242424", "#121212"],
      ink: "#FFFFFF",
      bar: { dark: ["#656565", "#838383"], light: ["#929292", "#242424"] },
    },
  },
  {
    slug: "picpay",
    name: "PicPay",
    words: ["picpay"],
    bg: "#21C25E",
    fg: "#FFFFFF",
    paint: {
      card: ["#49DC77", "#21C25E", "#049342"],
      ink: "#1C1000",
      bar: { dark: ["#037533", "#21C25E"], light: ["#01A84D", "#008039"] },
    },
  },
  {
    slug: "xp",
    name: "XP Investimentos",
    words: ["xp", "xp investimentos"],
    bg: "#000000",
    fg: "#FFFFFF",
    paint: {
      card: ["#333333", "#1A1A1A", "#000000"],
      ink: "#FFFFFF",
      bar: { dark: ["#656565", "#838383"], light: ["#929292", "#0A0A0A"] },
    },
  },
] as const;

export type Institution = (typeof INSTITUTIONS)[number];

/** Lowercase words without accents: "Itaú Personnalité" → " itau personnalite ". */
const words = (s: string) =>
  ` ${s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

/** The issuer a card's name points to, by whole words only ("Inter" yes, "Internet" no). */
export const institutionOf = (name: string): Institution | null => {
  const w = words(name);
  return INSTITUTIONS.find((i) => i.words.some((word) => w.includes(` ${word} `))) ?? null;
};

/** The colours of a card's bill, by the bank its name points to. */
export const paintOf = (name: string): BankPaint => institutionOf(name)?.paint ?? NEUTRAL_PAINT;

/**
 * Whether a card's name says more than its bank's mark already does: "Nubank" does not, "Nubank
 * Ana" and a bank with no mark do.
 */
export const needsName = (name: string): boolean => {
  const inst = institutionOf(name);
  return inst === null || !inst.words.some((word) => words(name) === ` ${word} `);
};
