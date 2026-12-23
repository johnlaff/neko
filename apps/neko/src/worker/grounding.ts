/**
 * Mia 2's number check: every R$ and every count of points she writes must have come out of a Neko
 * tool, out of code she ran on those numbers, or out of the owner's own question. What does not is
 * marked, never trusted. Points are never money: what a tool said of one never vouches for the other.
 */

import { beforeNumber } from "../shared/note.ts";

/** The screen a number was read from, so a checked value can lead back to it. */
export type Tela = "hoje" | "faturas" | "mes" | "simular";

export interface Source {
  readonly tela?: Tela | undefined;
  /** `AAAA-MM`, when the number belongs to one month. */
  readonly mes?: string | undefined;
}

/** Every number seen so far, without sign, with where it was first seen. */
export interface Seen {
  /** In cents. */
  readonly money: Map<number, Source>;
  readonly points: Map<number, Source>;
}
export const newSeen = (): Seen => ({ money: new Map(), points: new Map() });

/** Where each tool's numbers are shown in the app; the month comes from the data itself. */
const TOOL_TELA: Record<string, Tela> = {
  hoje: "hoje",
  periodo: "hoje",
  reserva: "hoje",
  para_lancar: "hoje",
  semana: "hoje",
  faturas: "faturas",
  parcelas: "faturas",
  mes: "mes",
  comparar_meses: "mes",
  gasto_com: "mes",
  resumo_meses: "mes",
  dias_do_mes: "mes",
  simular: "simular",
  posso_comprar: "simular",
  vales: "faturas",
  pontos: "faturas",
};
/** The one whose numbers are points. */
const POINTS_TOOL = "pontos";

const MONTH = /^\d{4}-\d{2}$/;

const keep = (seen: Map<number, Source>, n: number, source: Source) => {
  if (Number.isFinite(n) && !seen.has(n)) seen.set(n, source);
};
const keepMoney = (seen: Seen, reais: number, source: Source) =>
  keep(seen.money, Math.round(Math.abs(reais) * 100), source);
const keepPoints = (seen: Seen, points: number, source: Source) => {
  const n = Math.abs(points);
  // Livelo's word is worth more than the question's: it leads to the screen.
  if (source.tela && !seen.points.get(n)?.tela) seen.points.delete(n);
  keep(seen.points, n, source);
};

/**
 * The numbers of a Neko tool's answer (JSON in reais). A number inside an object that names its
 * month (`"mes": "2026-09"`) leads to that month; `mes` asked of the tool is the fallback.
 */
export const seeToolResult = (seen: Seen, tool: string, input: unknown, text: string) => {
  // It only repeats the entry she proposed: a value read off a photo is not one the Neko knows.
  if (tool === "propor_lancamento") return;
  const tela = TOOL_TELA[tool];
  const see = tool === POINTS_TOOL ? keepPoints : keepMoney;
  const asked = (input as { mes?: unknown } | null)?.mes;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    seeText(seen, text, { tela });
    return;
  }
  const walk = (v: unknown, mes: string | undefined) => {
    // Faturas opens as it is, not on a month.
    if (typeof v === "number") see(seen, v, tela === "faturas" ? { tela } : { tela, mes });
    else if (Array.isArray(v)) for (const x of v) walk(x, mes);
    else if (v && typeof v === "object") {
      const own = (v as { mes?: unknown }).mes;
      const here = typeof own === "string" && MONTH.test(own) ? own : mes;
      for (const x of Object.values(v)) walk(x, here);
    }
  };
  walk(data, typeof asked === "string" && MONTH.test(asked) ? asked : undefined);
};

/**
 * The numbers of free text: code output (`1234.5`, `1,234.50`) or the owner's question
 * (`R$ 1.234,56`, `2000`, `12 mil pontos`). A form that reads two ways keeps both readings, and a
 * number that does not say what it counts may be reais or points.
 */
export const seeText = (seen: Seen, text: string, source: Source = {}) => {
  for (const m of text.replaceAll("*", " ").matchAll(COUNTED)) {
    const [, sign, token = "", mil, unit = "", percent] = m;
    if (percent) continue;
    const isPoints = /^p/i.test(unit);
    for (const reading of readings(token)) {
      const n = mil ? reading * 1_000 : reading;
      if (!isPoints) keepMoney(seen, n, source);
      if (!sign && (isPoints || !unit)) keepPoints(seen, n, source);
    }
  }
};
const COUNTED =
  /(R\$\s*[−+-]?\s*)?(\d[\d.,]*\d|\d)(?:[^\S\n]+(mil)\b)?(?:[^\S\n]+(reais|pontos?)\b([^\S\n]+percentua)?)?/gi;

const readings = (token: string): number[] => {
  const dot = token.lastIndexOf(".");
  const comma = token.lastIndexOf(",");
  const plain = (s: string) => Number(s);
  if (dot < 0 && comma < 0) return [plain(token)];
  if (dot >= 0 && comma >= 0) {
    // The later mark is the decimal one: 1.234,56 or 1,234.56.
    return comma > dot
      ? [plain(token.replaceAll(".", "").replace(",", "."))]
      : [plain(token.replaceAll(",", ""))];
  }
  const mark = dot >= 0 ? "." : ",";
  const groups = token.split(mark);
  const thousands = groups.slice(1).every((g) => g.length === 3);
  const out: number[] = [];
  if (thousands) out.push(plain(groups.join("")));
  if (groups.length === 2) out.push(plain(groups.join(".")));
  return out;
};

/** A money value as she writes it: `R$ 1.234,56`, `R$ 1.234`, `−R$ 300`, `R$ -300`. */
const MONEY =
  /[−-]?\s?R\$\s?[−-]?\s?\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?(?!\d)|[−-]?\s?R\$\s?[−-]?\s?\d+(?:,\d{1,2})?(?![\d.])/g;

/** "3 pontos percentuais" and "2 pontos de atenção" are not Livelo's. */
const OTHER =
  "(?!(?:[^\\S\\n]|\\*)+(?:percentua|de aten|de melhor|de vista|importante|positiv|negativ|princip|frac|fort))";
/** A count of points as she writes it, `48.250 pontos`. */
const POINTS = new RegExp(
  `(?<![\\d.,])\\d(?:[\\d.,]*\\d)?(?:[^\\S\\n]+mil)?[^\\S\\n]+pontos?\\b${OTHER}`,
  "gi",
);
/** The same with bold that ends or starts between the number and its word. */
const SPLIT = new RegExp(
  `(\\d(?:[\\d.,]*\\d)?)((?:[^\\S\\n]|\\*)+)(?:(mil)((?:[^\\S\\n]|\\*)+))?(pontos?\\b)${OTHER}`,
  "gi",
);
/** A whole number that does not say what it counts: not `R$`, a cent, a percentage or `12 dias`. */
const BARE =
  /(?<![\d.,]|R\$[\s*−+-]*)(?:\d[\d.]*(?:,\d+)?[^\S\n]+mil\b|\d{1,3}(?:\.\d{3})+|\d{3,})(?![\d%]|[.,]\d|(?:[^\S\n]|\*)+(?:%|(?:mil|pontos?|rea[il]s?|centavos?|milhas?|dias?|m[eê]s|meses|anos?|vez|vezes|horas?|minutos?|km|viage(?:m|ns)|corridas?|compras?|trocas?)\b))/gi;

/** `48.250 pontos` and `12,5 mil pontos` as a count; NaN for what is not one, like `48.250,4`. */
const countOf = (texto: string) => {
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?[^\S\n]+(mil\b)?/i.exec(texto);
  if (!m) return Number.NaN;
  const [, whole = "", part = "", mil] = m;
  if (part.length > (mil ? 3 : 0)) return Number.NaN;
  return Number(whole.replaceAll(".", "") + (mil ? part.padEnd(3, "0") : ""));
};

const marks = (s: string) => s.split("**").length - 1;

/**
 * Her points with their word in reach: the app finds, checks, links and hides the two as one. So
 * "**48.250** pontos" is "**48.250 pontos**", and a number of Livelo's left without the word, as in
 * "tem 48.250 pontos, e 3.100 vencem em abril", gets it.
 */
export const withUnit = (seen: Seen, text: string) => {
  const line = text.replace(/(\d(?:[^\S\n]+mil)?\**)\s*\n\s*(?=\**pontos?\b)/gi, "$1 ");
  return line
    .replace(SPLIT, (_, n, a, mil, b, word, at: number) => {
      const whole = `${n}${mil ? ` ${mil}` : ""} ${word}`;
      if (marks(`${a}${b ?? ""}`) !== 1) return whole;
      // The one mark between them closes the number's bold, or opens the word's.
      return marks(line.slice(0, at)) % 2 === 1 ? `${whole}**` : `**${whole}`;
    })
    .replace(BARE, (n) => {
      const count = countOf(`${n} `);
      // Only one Livelo gave: a number of the question or of a sum may count anything. Nor a year.
      const year = /^\d{4}$/.test(n) && count >= 1900 && count < 2100;
      return seen.points.get(count)?.tela && !year ? `${n} pontos` : n;
    });
};

/**
 * Her text while it still comes, without a number at its end that may turn out to be points: the
 * app would show it before it could know to hide it. Money says what it is first (`R$`).
 */
export const arriving = (seen: Seen, text: string) => withUnit(seen, beforeNumber(text));

export interface Checked {
  readonly texto: string;
  readonly conferido: boolean;
  readonly tela?: Tela | undefined;
  readonly mes?: string | undefined;
}

/** Each money value and count of points in `text`, as written, and whether it came from somewhere. */
export const checkText = (seen: Seen, text: string): Checked[] => {
  const out = new Map<string, Checked>();
  for (const [raw] of text.matchAll(MONEY)) {
    const texto = raw.trim();
    if (out.has(texto)) continue;
    const digits = texto.replace(/^[^\d]*/, "");
    const cents = Math.round(Math.abs(Number(digits.replaceAll(".", "").replace(",", "."))) * 100);
    const source = find(seen, cents, digits.includes(","));
    out.set(texto, { texto, conferido: source !== null, ...(source ?? {}) });
  }
  for (const [texto] of text.matchAll(POINTS)) {
    const source = seen.points.get(countOf(texto));
    out.set(texto, { texto, conferido: source !== undefined, ...source });
  }
  return [...out.values()];
};

/**
 * Where a value came from: the exact cents, or, written without cents, any number that rounds or
 * truncates to the same reais.
 */
const find = ({ money }: Seen, cents: number, exact: boolean): Source | null => {
  const hit = money.get(cents);
  if (hit) return hit;
  if (exact) return null;
  for (const [c, source] of money) {
    if (Math.round(c / 100) * 100 === cents || Math.trunc(c / 100) * 100 === cents) return source;
  }
  return null;
};

/** Where a chart's or a board's value (reais) came from, with the same rounding allowance. */
export const sourceOf = (seen: Seen, reais: number): Source | null => {
  const cents = Math.round(Math.abs(reais) * 100);
  return find(seen, cents, cents % 100 !== 0);
};

/** Whether a chart's value (reais) came from somewhere. */
export const seenValue = (seen: Seen, reais: number) => sourceOf(seen, reais) !== null;
