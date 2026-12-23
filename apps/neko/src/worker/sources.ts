import type { Mia2Fonte } from "../shared/types.ts";
import { readBy, SCREEN_TOOL } from "./grounding.ts";

/**
 * "Leu Faturas, Parcelas e Bancos" (specs/004-mia): what an answer read, told by the tools that
 * answered, and the step the wait shows while each one works. Never what she thought, only where
 * the numbers came from.
 */

/** A Neko tool that answered in this turn. */
export interface Read {
  readonly tool: string;
  readonly input: unknown;
  /** Its answer, JSON as the MCP server sent it. */
  readonly text: string;
}

/** When the sheet and the banks were last read, and the banks' names. */
export interface Readings {
  readonly planilha: string;
  readonly bancos: string | null;
  readonly nomes: readonly string[];
}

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
const monthOf = (key: unknown) => {
  const m = typeof key === "string" ? /^(\d{4})-(\d{2})$/.exec(key) : null;
  return m ? (MONTHS[Number(m[2]) - 1] ?? null) : null;
};
const listOf = (items: readonly string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const parse = (text: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};
const field = (v: unknown, name: string) => (v as Record<string, unknown> | null)?.[name];
const strings = (v: unknown) => (typeof v === "string" && v ? [v] : []);

/** What she searched for. One with a number stays out: this line shows with the values hidden. */
const searched = (input: unknown) =>
  strings(field(input, "termo"))
    .filter((t) => !/\p{N}/u.test(t))
    .map((t) => `com "${t}"`);

/** "Lidos em 5 out, às 08:20", from `lido_em`: what each says of itself, whatever day it is seen. */
const readOn = (what: string, out: Record<string, unknown>) => {
  const at = /^\d{4}-(\d{2})-(\d{2}) (\d{2}:\d{2})$/.exec(String(out.lido_em));
  const month = at && MONTHS[Number(at[1]) - 1];
  return month ? [`${what} ${Number(at[2])} ${month.slice(0, 3)}, às ${at[3]}`] : [];
};

const range = (input: unknown) => {
  const from = monthOf(field(input, "de"));
  const to = monthOf(field(input, "ate"));
  if (!from || !to) return [];
  return [from === to ? from : `${from} a ${to}`];
};

/** Each tool, and each screen `tela` reads, as the app names its place, and what of it was read. */
const PLACES: Record<
  string,
  {
    readonly nome: string;
    readonly banco?: true;
    /** Not in the sheet nor from the banks; what has a reading of its own says when in `detalhe`. */
    readonly aparte?: true;
    readonly detalhe?: (input: unknown, out: Record<string, unknown>) => readonly string[];
    /** The month of the bills it was asked for: said once, after the rest. */
    readonly fatura?: (input: unknown) => readonly string[];
  }
> = {
  hoje: { nome: "Hoje" },
  mes: { nome: "Mês", detalhe: (i) => strings(monthOf(field(i, "mes"))) },
  dias_do_mes: { nome: "Mês", detalhe: (i) => strings(monthOf(field(i, "mes"))) },
  comparar_meses: {
    nome: "Mês",
    detalhe: (i) => [...strings(monthOf(field(i, "a"))), ...strings(monthOf(field(i, "b")))],
  },
  resumo_meses: { nome: "Mês", detalhe: range },
  gasto_com: {
    nome: "Saídas",
    detalhe: searched,
  },
  faturas: {
    nome: "Faturas",
    detalhe: (_, o) =>
      Array.isArray(o.cartoes) ? o.cartoes.flatMap((c) => strings(field(c, "cartao"))) : [],
  },
  parcelas: {
    nome: "Parcelas",
    banco: true,
    detalhe: (_, o) => {
      const n = Array.isArray(o.compras) ? o.compras.length : 0;
      return n === 0 ? [] : [n === 1 ? "1 compra" : `${n} compras`];
    },
  },
  reserva: { nome: "Reserva" },
  semana: { nome: "Semana passada", banco: true },
  simular: { nome: "Simular" },
  posso_comprar: { nome: "Simular", detalhe: () => ["posso comprar"] },
  para_lancar: { nome: "Para lançar", banco: true },
  vigia: { nome: "Vigia dos cartões", banco: true },
  vales: { nome: "Alelo", aparte: true, detalhe: (_, o) => readOn("vales lidos em", o) },
  compras: {
    nome: "Compras dos cartões",
    banco: true,
    detalhe: (i, o) => [
      ...searched(i),
      ...strings(field(o, "cartao")),
      ...strings(field(o, "pessoa")).map((p) => (p === "dono" ? "as suas" : p)),
    ],
    fatura: (i) => strings(monthOf(field(i, "fatura"))),
  },
  assinaturas: { nome: "Assinaturas", banco: true },
  bancos: { nome: "Bancos e contas", banco: true },
  ajustes: { nome: "Ajustes", aparte: true },
  notificacoes: { nome: "Notificações", aparte: true },
  uso: { nome: "Uso do Neko", aparte: true },
  conversas: { nome: "Conversas", aparte: true },
  ajuda: { nome: "Ajuda", aparte: true },
  pontos: { nome: "Pontos Livelo", aparte: true, detalhe: (_, o) => readOn("lidos em", o) },
};

/** What the steps under the wait call this reading; none for what is not a place of the app. */
export const stepOf = (called: string, input: unknown): string | undefined => {
  const tool = readBy(called, input);
  const month = monthOf(field(input, "mes"));
  if ((tool === "mes" || tool === "dias_do_mes") && month) return upper(month);
  if (tool === "hoje") return "O dia de hoje";
  if (tool === "comparar_meses" || tool === "resumo_meses") return "Os meses";
  if (tool === "posso_comprar") return "A compra no seu mês";
  if (tool === "simular") return "Os próximos meses";
  if (tool === "bash") return "As contas";
  return PLACES[tool]?.nome;
};

/** The places an answer read, each once, in the order she read them; the banks come last. */
export const sourcesOf = (reads: readonly Read[], when: Readings | null): Mia2Fonte[] => {
  const places = new Map<
    string,
    { details: Set<string>; bills: Set<string>; banco: boolean; aparte: boolean }
  >();
  for (const r of reads) {
    const place = PLACES[readBy(r.tool, r.input)];
    if (!place) continue;
    const at = places.get(place.nome) ?? {
      details: new Set<string>(),
      bills: new Set<string>(),
      banco: false,
      aparte: place.aparte === true,
    };
    for (const d of place.detalhe?.(r.input, parse(r.text)) ?? []) at.details.add(d);
    for (const m of place.fatura?.(r.input) ?? []) at.bills.add(m);
    at.banco ||= place.banco === true;
    places.set(place.nome, at);
  }
  const saidOf = (details: ReadonlySet<string>, bills: ReadonlySet<string>) =>
    [listOf([...details]), bills.size > 0 ? `faturas de ${listOf([...bills])}` : ""]
      .filter(Boolean)
      .join(", ");
  const out: Mia2Fonte[] = [...places].map(([nome, { details, bills, banco, aparte }]) => ({
    nome,
    ...(details.size + bills.size > 0 ? { detalhe: upper(saidOf(details, bills)) } : {}),
    ...(aparte
      ? {}
      : banco
        ? { de: "bancos" as const }
        : { de: "planilha" as const, lida: when?.planilha }),
  }));
  // The whole Faturas screen has the sheet's side and the bank's; the tool of that name, the sheet's.
  const both = reads.some((r) => r.tool === SCREEN_TOOL && readBy(r.tool, r.input) === "faturas");
  if (when?.bancos && (both || [...places.values()].some((p) => p.banco)))
    out.push({
      nome: "Bancos",
      ...(when.nomes.length > 0 ? { detalhe: listOf(when.nomes) } : {}),
      de: "bancos",
      lida: when.bancos,
    });
  return out;
};
