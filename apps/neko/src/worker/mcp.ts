import { type CallToolResult, createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import {
  type Change,
  cents,
  checkPurchase,
  type EntryInput,
  entryFromMia,
  localDate,
  MAX_CHANGES,
  MAX_INSTALLMENTS,
  MAX_REPEAT,
  MIA_PERIODS,
  type MonthView,
  type PurchaseReason,
  refBook,
  runMiaTool,
  type ScenarioPoint,
  todayIn,
  type VoucherKind,
} from "@neko/engine";
import { z } from "zod";
import { invoicesView, scenarioInput, scenarioView } from "../shared/screens.ts";
import { clockText } from "../shared/text.ts";
import type { VoucherSums, VouchersView } from "../shared/vouchers.ts";
import { answer, count, folded, Month, pct, reais, refuse } from "./mcp-answer.ts";
import {
  ceilingOf,
  type McpData,
  PurchasesInput,
  purchasesTool,
  ScreenInput,
  type ScreenSources,
  screenTool,
} from "./mcp-screens.ts";
import type { PointsRead } from "./points.ts";
import type { VouchersRead } from "./vouchers.ts";

/**
 * Mia 2's window on Neko as MCP tools, for the agent that holds the token (Model Context Protocol,
 * both the 2026-07-28 stateless era and the 2025 one): one for each usual question, and `tela` and
 * `compras` (mcp-screens.ts) for everything else the owner sees. Nothing here writes to the sheet: all tools read, except propor_lancamento,
 * which leaves an entry in Para lançar for the owner to launch or ignore. Unlike Mia 1's tools,
 * values go out in reais, so the agent can chart and reason over them; every number it shows must
 * still come from a tool.
 */

/** Where the tools read, each only when one needs it. */
export interface McpSources extends ScreenSources {
  /** VR and VA, apart from the sheet and never mixed with it (specs/012-alelo). */
  readonly vouchers: () => Promise<VouchersRead | null>;
  /** Livelo's points, never money (specs/011-pontos). */
  readonly points: () => Promise<PointsRead | null>;
  /** Without it, propor_lancamento is left out and every tool only reads. */
  readonly propose?: Propose;
}

/**
 * Mia 1's references (`{ref, cents}` and `{ref, pct}`) back to plain values in reais and percent.
 * Money always comes as one, so a bare number is a count.
 */
const plain = (v: unknown): unknown => {
  if (typeof v === "number") return count(v);
  if (Array.isArray(v)) return v.map(plain);
  if (typeof v !== "object" || v === null) return v;
  const o = v as Record<string, unknown>;
  if (typeof o.ref === "string" && typeof o.cents === "number") return reais(o.cents);
  if (typeof o.ref === "string" && typeof o.pct === "number") return pct(o.pct);
  return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, plain(x)]));
};

/** A Mia 1 tool, same checks and words, with real values. */
const engineTool = (d: McpData, name: string, input: unknown): CallToolResult => {
  const out = runMiaTool(d.data.projection, name, input, refBook());
  return typeof out.erro === "string" ? refuse(out.erro) : answer(plain(out));
};

const keyOf = (m: MonthView) => `${m.year}-${String(m.month).padStart(2, "0")}`;
const situation = (today: string, key: string) =>
  key < today.slice(0, 7) ? "fechado" : key === today.slice(0, 7) ? "em andamento" : "futuro";
/** resumo_meses reads at most three years at once. */
const MAX_SUMMARY = 36;

const MOVE = { income: "entrada", bill: "conta", card: "cartao", diario: "diario" } as const;

const Reais = z.number().positive().max(100_000_000);
const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("Dia no formato AAAA-MM-DD.");
const SimulateInput = z.object({
  ritmo: z
    .enum(["planilha", "teto", "media"])
    .optional()
    .describe(
      "Como os meses à frente gastam: planilha (só o que já está lançado), teto (o Teto do mês de Ajustes, cartões e Pix) ou media (média dos últimos 3 meses inteiros). Sem ritmo: o teto quando existe, senão a planilha.",
    ),
  mudancas: z
    .array(
      z.discriminatedUnion("tipo", [
        z.object({
          tipo: z.literal("compra").describe("Compra hoje num cartão."),
          valor: Reais.describe("Valor total em reais."),
          parcelas: z.number().int().min(1).max(MAX_INSTALLMENTS),
          cartao: z
            .string()
            .trim()
            .min(1)
            .max(60)
            .optional()
            .describe("O nome do cartão, como Faturas mostra. Sem ele, o cartão principal."),
        }),
        z.object({
          tipo: z.literal("pix").describe("Compra hoje no Pix ou no débito, de uma vez."),
          valor: Reais.describe("Valor em reais."),
        }),
        z.object({
          tipo: z.enum(["entrada", "saida"]),
          valor: Reais.describe("Valor de cada vez, em reais."),
          data: Day,
          meses: z
            .number()
            .int()
            .min(1)
            .max(MAX_REPEAT)
            .describe("Quantos meses repete, 1 = uma vez."),
        }),
      ]),
    )
    .max(MAX_CHANGES)
    .default([]),
});

const toChange = (m: z.infer<typeof SimulateInput>["mudancas"][number]): Change => {
  const amount = cents(Math.round(m.valor * 100));
  if (m.tipo === "pix") return { kind: "pix", amount };
  if (m.tipo === "compra")
    return { kind: "compra", amount, count: m.parcelas, ...(m.cartao ? { card: m.cartao } : {}) };
  return { kind: m.tipo, amount, date: localDate(m.data), months: m.meses };
};

/** An entry the owner asked Mia to launch, in Mia 1's words (engine `entryFromMia`). */
const ProposeInput = z.object({
  tipo: z
    .enum(["pix", "entrada", "conta", "cartao"])
    .describe(
      "pix: gasto do dia a dia no Pix ou no débito (vai para o Diário). entrada: dinheiro que entrou. conta: conta paga, como luz ou aluguel. cartao: compra num cartão.",
    ),
  valor: Reais.describe("Valor em reais; numa compra parcelada, o total."),
  nome: z.string().trim().min(1).max(80).describe("Nome curto, como o dono escreve na planilha."),
  dia: Day.optional().describe("Dia do gasto ou da compra. Sem dia: hoje."),
  cartao: z
    .string()
    .max(60)
    .optional()
    .describe("Só em cartao: o nome do cartão, como a ferramenta faturas mostra."),
  parcelas: z.number().int().min(1).max(MAX_INSTALLMENTS).optional().describe("Só em cartao."),
  frase: z
    .string()
    .trim()
    .max(200)
    .optional()
    .describe(
      "O trecho em que o dono contou este lançamento, nas palavras dele, sem o resto da conversa. Aparece ao lado do lançamento em Para lançar.",
    ),
});

/**
 * Leaves one entry in Para lançar, with the owner's sentence behind it, and says its id; the owner
 * launches or ignores it there, or under her answer (`mia:<id>`).
 */
export type Propose = (entry: EntryInput, said?: string) => Promise<string>;

const proposeTool = async (
  d: McpData,
  input: z.infer<typeof ProposeInput>,
  propose: Propose,
): Promise<CallToolResult> => {
  const today = d.data.projection.today;
  // The cards Lançar à mão offers: the ones whose closing day is known.
  const cards = d.data.cardsKnown.filter((c) => !c.closingEstimated).map((c) => c.name);
  const e = entryFromMia({ ...input, dia: input.dia ?? today }, today, cards);
  if (!e?.kind)
    return refuse(
      cards.length > 0
        ? `Não conheço esse cartão. Os cartões: ${cards.join(", ")}.`
        : "Não há cartão com fechamento conhecido para lançar.",
    );
  if (e.amount === undefined || e.date === undefined || e.description === undefined)
    return refuse("Falta o valor, o dia ou o nome, ou o dia está longe demais de hoje.");
  const month = e.date.slice(0, 7);
  if (!d.data.projection.months.some((m) => keyOf(m) === month))
    return refuse(`A planilha não tem o mês ${month}.`);
  const entry: EntryInput = {
    kind: e.kind,
    amount: e.amount,
    date: e.date,
    description: e.description,
    ...(e.card ? { card: e.card } : {}),
    ...(e.installments ? { installments: e.installments } : {}),
  };
  const id = await propose(entry, input.frase || undefined);
  return answer({
    em_para_lancar: true,
    chave: `mia:${id}`,
    lancamento: {
      tipo: input.tipo,
      valor: reais(entry.amount),
      dia: entry.date,
      nome: entry.description,
      ...(entry.card ? { cartao: entry.card, parcelas: entry.installments ?? 1 } : {}),
    },
    planilha: "Ainda não mudou: muda quando o dono tocar em Lançar.",
  });
};

const point = (p: { date: string; balance: number } | null) =>
  p && { data: p.date, saldo: reais(p.balance) };

const simulateTool = (d: McpData, input: z.infer<typeof SimulateInput>): CallToolResult => {
  try {
    const v = scenarioView(d.data, ceilingOf(d), {
      pace: input.ritmo,
      changes: input.mudancas.map(toChange),
    });
    return answer({
      hoje: v.today,
      planilha_lida_em: v.readAt,
      ultimo_dia_da_planilha: v.end,
      ritmo: v.pace,
      ritmos_possiveis: v.paces,
      gasto_por_mes_no_teto: v.spends.teto === null ? null : reais(v.spends.teto),
      gasto_por_mes_na_media: v.spends.media === null ? null : reais(v.spends.media),
      ritmo_conta_a_partir_de: v.paceFrom,
      menor_saldo: point(v.lowest),
      primeiro_dia_negativo: point(v.firstNegative),
      primeiro_dia_negativo_so_com_a_planilha: point(v.sheetFirstNegative),
      melhor_caso_nos_meses: v.full,
      dia_de_guardar: v.saving && {
        dia: v.saving.date,
        entrada: reais(v.saving.income),
        da_para_guardar: reais(v.saving.amount),
        menor_saldo_depois: reais(v.saving.leftAtLowest),
      },
      efeito_das_mudancas: v.effect && {
        no_menor_saldo: reais(v.effect.lowest),
        no_fim: reais(v.effect.end),
      },
      cada_mudanca: v.effects.map((e) => ({
        no_menor_saldo: reais(e.lowest),
        no_fim: reais(e.end),
        parcelas_dentro_do_ritmo: e.inPace && {
          quantas: count(e.inPace.count),
          por_mes: reais(e.inPace.perMonth),
          ate: e.inPace.until,
        },
        datas_dentro_da_planilha: count(e.counted),
        datas_pedidas: count(e.of),
      })),
      mudancas_recusadas: v.refused.map(count),
      fim_de_cada_mes: v.months.map((m) => ({
        mes: `${m.year}-${String(m.month).padStart(2, "0")}`,
        planilha: reais(m.endSheet),
        simulacao: reais(m.endSim),
      })),
    });
  } catch (e) {
    if (e instanceof RangeError) return refuse(`Não dá para simular: ${e.message}`);
    throw e;
  }
};

const PurchaseInput = z.object({
  valor: Reais.describe("Valor total da compra, em reais."),
  parcelas: z
    .number()
    .int()
    .min(1)
    .max(MAX_INSTALLMENTS)
    .default(1)
    .describe("No cartão, em quantas vezes. No Pix, 1."),
  meio: z
    .enum(["cartao", "pix"])
    .default("cartao")
    .describe(
      "cartao: no cartão principal, a primeira parcela na próxima fatura. pix: hoje, de uma vez, no Pix ou no débito.",
    ),
  dura_meses: z
    .number()
    .int()
    .min(0)
    .max(1200)
    .optional()
    .describe(
      "Obrigatório ao parcelar. Quantos meses o bem dura: o que o dono disse ou sua estimativa pelo que é (geladeira uns 120). 0 para o que se consome logo, como comida ou serviço; viagem, os meses até ela.",
    ),
});

/** What Hoje's "Ainda cabem" measures this month. */
const MEASURE = {
  cards: "teto do mês (faturas do mês que vem e Pix deste mês)",
  month: "diário previsto do mês",
  cycle: "ciclo do cartão principal",
} as const;

const REASON: Record<PurchaseReason, string> = {
  teto: "passa do que ainda cabe neste mês",
  negativo: "deixa o saldo negativo, ou negativo mais cedo",
  meses: "num mês das parcelas, as faturas com a parcela chegam ao teto",
  duracao: "as parcelas duram mais que o bem; o método só parcela o que dura, e não além disso",
  ja_negativo: "o saldo já fica negativo sem a compra, e ela piora",
};

const purchaseTool = (d: McpData, input: z.infer<typeof PurchaseInput>): CallToolResult => {
  const { projection: p, sheet } = d.data;
  if (input.meio === "pix" && input.parcelas !== 1)
    return refuse("Pix é de uma vez: use parcelas 1.");
  const usual = p.cards.find((c) => c.usual)?.card.name ?? null;
  if (input.meio === "cartao" && usual === null)
    return refuse("Não há cartão principal para pôr a compra. Pergunte se vai no Pix.");
  if (input.parcelas > 1 && input.dura_meses === undefined)
    return refuse(
      "Parcelado: mande dura_meses, quanto o bem dura. Se não souber o que é, pergunte.",
    );
  const ceiling = ceilingOf(d);
  try {
    const c = checkPurchase(scenarioInput(d.data, ceiling), {
      amount: cents(Math.round(input.valor * 100)),
      count: input.parcelas,
      via: input.meio,
      lifeMonths: input.dura_meses,
    });
    const cs = p.canSpend;
    const first = c.parcels[0];
    const last = c.parcels.at(-1);
    const pair = (x: { with: ScenarioPoint | null; without: ScenarioPoint | null }) => ({
      sem_a_compra: point(x.without),
      com_a_compra: point(x.with),
    });
    const saving = c.saving.without ?? c.saving.with;
    return answer({
      hoje: p.today,
      planilha_lida_em: sheet.readAt,
      veredito: c.verdict,
      motivos: c.reasons.map((r) => REASON[r]),
      compra: {
        valor: input.valor,
        meio: input.meio,
        cartao: input.meio === "cartao" ? usual : null,
        parcelas: count(c.parcels.length),
        dura_meses: count(input.dura_meses ?? null),
        valor_da_parcela: first ? reais(first.amount) : null,
        primeira: first?.date ?? null,
        ultima: last?.date ?? null,
      },
      ainda_cabem:
        cs && c.now
          ? {
              medido_por: MEASURE[cs.mode],
              limite: reais(cs.budget),
              gasto_ate_agora: reais(cs.accumulated),
              antes: reais(cs.budget - cs.accumulated),
              depois: reais(c.now.remaining),
            }
          : null,
      ritmo: c.pace,
      teto_por_mes: ceiling === null ? null : reais(ceiling),
      meses_sem_folga: c.tight.map((t) => ({
        mes: t.month,
        faturas_com_a_parcela: reais(t.bills),
      })),
      menor_saldo: pair(c.lowest),
      primeiro_dia_negativo: pair(c.firstNegative),
      dia_de_guardar: saving && {
        dia: saving.date,
        sem_a_compra: c.saving.without ? reais(c.saving.without.amount) : null,
        com_a_compra: c.saving.with ? reais(c.saving.with.amount) : null,
      },
    });
  } catch (e) {
    if (e instanceof RangeError) return refuse(`Não dá para conferir: ${e.message}`);
    throw e;
  }
};

/** Months ahead of parcels an answer needs; the rest is in the total. */
const PARCEL_MONTHS = 12;

/** Faturas › Parcelas (specs/008-parcelas), the owner's side and each person's. */
const parcelsTool = (d: McpData): CallToolResult => {
  const v = invoicesView(d.data).parcels;
  if (!v) return answer({ compras: [], observacao: "Nenhuma compra parcelada nos cartões." });
  const who = (person: string | null) => person ?? "dono";
  return answer({
    faturas_de: v.month,
    resumo: v.sides.map((s) => ({
      de: who(s.person),
      compras: count(s.count),
      nas_faturas_do_mes: reais(s.now),
      falta_pagar: reais(s.left),
      ultima_fatura_com_parcela: s.last,
      parte_da_renda_pct: pct(s.ofIncome),
      parte_do_teto_pct: pct(s.ofCeiling),
      por_mes: s.months.slice(0, PARCEL_MONTHS).map((m) => ({
        fatura_de: m.key,
        parcelas: reais(m.amount),
        terminam: m.ending,
      })),
    })),
    compras: v.sides.flatMap((s) =>
      s.groups.flatMap((g) =>
        g.plans.map((p) => ({
          de: who(s.person),
          nome: p.description,
          cartao: p.card,
          parcela: `${p.installment} de ${p.installments}`,
          valor_da_parcela: reais(p.part),
          falta_pagar: reais(p.left),
          ultima_fatura: p.last,
        })),
      ),
    ),
    faturas_sem_as_parcelas_na_planilha: v.short.map((b) => ({
      cartao: b.card,
      vence: b.due,
      falta_na_planilha: reais(b.missing),
    })),
    cartoes_sem_leitura_do_banco: v.leftOut,
  });
};

/** `2026-10-05 08:20`, in São Paulo: when a voucher or the points were last read. */
const readAt = (at: string) => `${todayIn(new Date(at))} ${clockText(at)}`;

const VOUCHERS = { refeicao: "Refeição", alimentacao: "Alimentação" } as const;
const VOUCHER_KINDS = ["refeicao", "alimentacao"] as const satisfies readonly VoucherKind[];
/** `vales` lists at most this many movements, the newest. */
const MAX_VOUCHER_MOVES = 100;

const VouchersInput = z.object({
  vale: z.enum(VOUCHER_KINDS).optional().describe("Só um vale: refeicao (VR) ou alimentacao (VA)."),
  mes: Month.optional().describe("Lista as compras e os benefícios deste mês, AAAA-MM."),
  termo: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .optional()
    .describe("Lista só o que tem este nome, como uma loja, em todo o histórico ou no mês pedido."),
});

const voucherSums = (s: VoucherSums) => ({ entrou: reais(s.in), gasto: reais(s.out) });
/** VR and VA as Faturas › Alelo shows them, one beside the other, never one sum of the two. */
const vouchersTool = (
  read: VouchersRead | null,
  { vale, mes, termo }: z.infer<typeof VouchersInput>,
): CallToolResult => {
  if (!read)
    return refuse(
      "Os vales ainda não foram lidos, então não se sabe o saldo (não é zero). O dono lê em Faturas, Alelo, no botão Ver na Alelo do app Android.",
    );
  const at = readAt(read.at);
  const last = at.slice(0, 7);
  // Outside what was read there is no zero to tell: nobody knows.
  if (mes && mes > last)
    return refuse(`A última leitura dos vales é de ${at}: não se sabe nada de ${mes}.`);
  const pages = read.pages.filter((p) => !vale || p.kind === vale);
  if (pages.length === 0) return refuse("O dono não tem esse vale na última leitura.");
  const since = (v: VouchersView) => v.months.at(-1)?.key ?? last;
  if (mes && pages.every((p) => mes < since(p.view)))
    return refuse(
      `Não se sabe nada de ${mes} (não é zero). ${pages.map((p) => `${VOUCHERS[p.kind]}: ${p.view.footnote}`).join(" ")}`,
    );
  const term = termo ? folded(termo) : "";
  if (termo && !term) return refuse("O termo precisa ter letras ou números.");
  const listed = (v: VouchersView) => {
    if (mes && mes < since(v)) return { nao_se_sabe: `Nada de ${mes} foi lido (não é zero).` };
    const found = v.months
      .filter((m) => !mes || m.key === mes)
      .flatMap((m) => m.rows.map((r) => ({ ...r, mes: m.key })))
      .filter((r) => folded(r.title).includes(term));
    const total = {
      in: found.reduce((sum, r) => sum + Math.max(0, r.amount), 0),
      out: found.reduce((sum, r) => sum + Math.max(0, -r.amount), 0),
    };
    return {
      total: voucherSums(total),
      movimentos: found
        .slice(0, MAX_VOUCHER_MOVES)
        .map((r) => ({ mes: r.mes, dia: r.day, nome: r.title, valor: reais(r.amount) })),
      // In words: a count among the amounts would vouch for that many reais.
      ...(found.length > MAX_VOUCHER_MOVES
        ? { aviso: `A lista tem só os ${MAX_VOUCHER_MOVES} mais novos de ${found.length}.` }
        : {}),
    };
  };
  return answer({
    lido_em: at,
    ...(mes || term
      ? {
          o_que_o_total_conta:
            "Tudo o que a busca achou, de qualquer tipo de loja. Para um tipo só, como mercado, some as compras dele.",
        }
      : {}),
    vales: pages.map(({ kind, view: v }) => ({
      vale: VOUCHERS[kind],
      cartoes: v.cards.map((c) => ({ cartao: c.name, saldo: reais(c.balance) })),
      ...(v.late ? { leitura_antiga: true } : {}),
      ...(mes || term
        ? listed(v)
        : {
            beneficio: v.benefits.map((b) => `${b.title}. ${b.note}.`).join(" "),
            gasto_diario_que_a_alelo_sugere: v.daily.map((d) => ({
              cartao: d.name,
              valor: reais(d.amount),
              nota: d.note,
            })),
            meses: v.months.map((m) => ({ mes: m.key, ...voucherSums(m.sums[kind]) })),
          }),
      historico: v.footnote || "Nenhum movimento na última leitura.",
    })),
  });
};

/** Livelo's points as Faturas › Pontos Livelo shows them: counts, with no value in reais. */
const pointsTool = (read: PointsRead | null): CallToolResult => {
  if (!read)
    return refuse(
      "Os pontos ainda não foram lidos, então não se sabe o saldo (não é zero). O dono lê em Faturas, Pontos Livelo, no botão Ver na Livelo do app Android.",
    );
  const { view } = read;
  const { expiry } = view;
  return answer({
    unidade: "pontos",
    lido_em: readAt(read.at),
    leitura: view.source,
    saldo: view.balance,
    vencem: expiry
      ? {
          resumo: `${expiry.title}. ${expiry.note}.`,
          pontos: expiry.points,
          ...(expiry.detail
            ? {
                em_12_meses: expiry.detail.points,
                por_mes: expiry.detail.months.map((m) => ({
                  mes: m.key,
                  pontos: m.points,
                  quando: m.note,
                  ...(m.days.length > 0
                    ? { dias: m.days.map((d) => ({ dia: d.name, pontos: d.points })) }
                    : {}),
                })),
              }
            : {}),
        }
      : "Não se sabe (não é zero): ainda não foi lido, ou saíram pontos depois da última leitura. O dono lê em Faturas, Pontos Livelo, no botão Ver na Livelo do app Android.",
    meses: view.months.map((m) => ({
      mes: m.key,
      entraram: m.in,
      sairam: m.out,
      movimentos: m.rows.map((r) => ({
        nome: r.title,
        nota: r.note,
        pontos: r.points,
        ...(r.detail
          ? { um_a_um: r.detail.each.map((e) => ({ dia: e.date, pontos: e.points })) }
          : {}),
      })),
    })),
    historico: view.footnote,
  });
};

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;

/** One server with every tool, over the data `load` reads once, on the first call that needs it. */
export const nekoServer = (sources: McpSources): McpServer => {
  const { vouchers, points, propose } = sources;
  let cached: Promise<McpData> | null = null;
  const data = () => {
    cached ??= sources.load();
    return cached;
  };
  const server = new McpServer(
    { name: "neko", version: "1.0.0" },
    {
      instructions:
        "Neko lê a planilha de finanças do dono (método da Escola do Breno) e responde em reais. Nada aqui muda a planilha: propor_lancamento só deixa um lançamento em Para lançar, e ele entra na planilha quando o dono toca em Lançar. Os meses futuros têm só o que já está lançado; para ver um futuro com gasto do dia a dia, use simular. Os vales da Alelo e os pontos da Livelo ficam à parte: nenhum dos dois entra na planilha, no saldo nem no teto.",
    },
  );
  const engine = (name: string, title: string, description: string, input?: z.ZodObject) =>
    server.registerTool(
      name,
      { title, description, inputSchema: input ?? z.object({}), annotations: READ_ONLY },
      async (args) => engineTool(await data(), name, args),
    );

  engine(
    "periodo",
    "Período",
    "Converte um período em palavras (este mês, mês passado...) nos meses AAAA-MM de início e fim, a partir de hoje.",
    z.object({ expressao: z.enum(MIA_PERIODS) }),
  );
  engine(
    "hoje",
    "Hoje",
    "Saldo de hoje, quanto ainda cabe (no teto do mês com cartões e Pix, no Diário previsto ou no ciclo do cartão principal), o diário previsto por dia e o que vence nos próximos 7 dias.",
  );
  engine(
    "mes",
    "Um mês",
    "Um mês da planilha: entradas, saídas, diário, resultado (saldo final menos o inicial), guardado e a parte das entradas, custo de vida, diário médio por dia, saldos e as maiores saídas por nome.",
    z.object({ mes: Month }),
  );
  engine(
    "comparar_meses",
    "Comparar meses",
    "Compara dois meses: cada número dos dois, a diferença (b menos a), a direção e a variação em percentual.",
    z.object({
      a: Month.describe("Mês anterior, AAAA-MM."),
      b: Month.describe("Mês posterior, AAAA-MM."),
    }),
  );
  engine(
    "gasto_com",
    "Gasto com um nome",
    "Quanto saiu com um nome (mercado, aluguel, um cartão) entre dois meses, mês a mês e no total. Procura nas saídas da planilha; o diário não tem nomes, e as compras de cada fatura estão em compras.",
    z.object({
      termo: z.string().min(2).max(60),
      de: Month.describe("Primeiro mês, AAAA-MM."),
      ate: Month.describe("Último mês, AAAA-MM."),
    }),
  );
  engine(
    "faturas",
    "Faturas",
    "Cada cartão: a fatura aberta na planilha, o fechamento, o vencimento, se é o principal e se é de outra pessoa.",
  );
  engine(
    "reserva",
    "Reserva de emergência",
    "Quanto está guardado, a próxima meta (como o Mês mostra) e quanto falta para ela, o custo de vida médio, as metas do método (6 e 12 meses) e quantos meses de custo o guardado cobre.",
  );

  server.registerTool(
    "semana",
    {
      title: "Semana passada",
      description:
        "A última semana inteira, de domingo a sábado: o que cartões e Pix levaram, como o banco mostra e sem as compras de outras pessoas, a semana anterior para comparar e quantos dias foram lançados na planilha.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    async () => {
      const { week, habit } = (await data()).data;
      if (!week) return refuse("O banco não cobre a semana passada inteira.");
      return answer({
        de: week.from,
        ate: week.to,
        cartoes_e_pix: reais(week.total),
        semana_anterior: week.previous === null ? null : reais(week.previous),
        diferenca: week.previous === null ? null : reais(week.total - week.previous),
        dias_lancados: count(habit?.lastWeek ?? null),
      });
    },
  );

  server.registerTool(
    "resumo_meses",
    {
      title: "Resumo de vários meses",
      description:
        "Os números de cada mês entre dois meses, para comparar e desenhar gráficos: entradas, saídas, diário, resultado, guardado, custo de vida e saldo no fim. Até 36 meses.",
      inputSchema: z.object({
        de: Month.describe("Primeiro mês, AAAA-MM."),
        ate: Month.describe("Último mês, AAAA-MM."),
      }),
      annotations: READ_ONLY,
    },
    async ({ de, ate }) => {
      if (de > ate) return refuse("O primeiro mês vem depois do último.");
      const { projection: p } = (await data()).data;
      const months = p.months.filter((m) => keyOf(m) >= de && keyOf(m) <= ate);
      if (months.length === 0) return refuse("A planilha não tem esses meses.");
      return answer({
        meses: months.slice(0, MAX_SUMMARY).map((m) => ({
          mes: keyOf(m),
          situacao: situation(p.today, keyOf(m)),
          entradas: reais(m.entrada),
          saidas: reais(m.saida),
          diario: reais(m.diario),
          resultado: reais(m.result),
          guardado: reais(m.saved),
          custo_de_vida: reais(m.livingCost),
          saldo_no_fim: reais(m.endSheet),
        })),
        cortado_em_36_meses: months.length > MAX_SUMMARY,
      });
    },
  );

  server.registerTool(
    "dias_do_mes",
    {
      title: "Dias de um mês",
      description:
        "Cada dia de um mês como a planilha tem: o saldo no fim do dia, se é futuro e o que mexeu nele (entradas, contas, cartões e o diário, com o nome e o valor).",
      inputSchema: z.object({ mes: Month }),
      annotations: READ_ONLY,
    },
    async ({ mes }) => {
      const m = (await data()).data.projection.months.find((x) => keyOf(x) === mes);
      if (!m) return refuse("A planilha não tem esse mês.");
      return answer({
        mes,
        dias: m.days.map((day) => ({
          data: `${mes}-${String(day.day).padStart(2, "0")}`,
          saldo: reais(day.balance),
          futuro: day.future,
          movimentos: day.moves.map((x) => ({
            tipo: MOVE[x.kind],
            nome: x.description,
            valor: reais(x.amount),
          })),
        })),
      });
    },
  );

  server.registerTool(
    "simular",
    {
      title: "Simular o futuro",
      description:
        "Os saldos da planilha daqui até o último mês num ritmo de gasto e com mudanças hipotéticas (compra parcelada, entrada ou saída repetida). É a tela Simular: nada é salvo e a planilha não muda. Devolve o menor saldo, o primeiro dia negativo, quanto dá para guardar no dia do salário e o saldo no fim de cada mês, na planilha e na simulação.",
      inputSchema: SimulateInput,
      annotations: READ_ONLY,
    },
    async (input) => simulateTool(await data(), input),
  );

  server.registerTool(
    "posso_comprar",
    {
      title: "Posso comprar?",
      description:
        "Confere uma compra contra as regras do dono: o que ainda cabe neste mês (como o Hoje mostra), as faturas dos meses das parcelas contra o teto e se o saldo fica negativo, com os meses à frente no teto. Devolve o veredito (cabe, aperta ou nao_cabe), os motivos, a parcela, o que ainda cabe antes e depois, o menor saldo e o dia de guardar, com e sem a compra. Nada é salvo.",
      inputSchema: PurchaseInput,
      annotations: READ_ONLY,
    },
    async (input) => purchaseTool(await data(), input),
  );

  server.registerTool(
    "para_lancar",
    {
      title: "Para lançar",
      description:
        "O que o banco mostrou e a planilha ainda não tem: cada item com dia, tipo, nome, o que o banco viu e as opções de lançamento. Só mostra; quem lança é o dono, no app.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    async () => {
      const bank = (await data()).data.bank;
      if (!bank) return answer({ banco_ligado: false, itens: [] });
      return answer({
        banco_ligado: true,
        banco_lido_em: bank.syncedAt,
        itens: (bank.queue ?? []).map((i) => ({
          data: i.date,
          tipo: i.kind,
          nome: i.title,
          no_banco: i.bank.map((b) => ({
            data: b.date,
            valor: reais(b.amount),
            descricao: b.description,
          })),
          opcoes: i.options.map((o) => o.label).filter(Boolean),
        })),
      });
    },
  );

  server.registerTool(
    "parcelas",
    {
      title: "Compras parceladas",
      description:
        "Cada compra parcelada nos cartões, como o banco mostra: a parcela atual, o valor, quanto falta, a última fatura e, mês a mês, quanto as parcelas já compradas pesam nas próximas faturas. A parte do dono e a de cada pessoa vêm separadas. Use quando perguntarem de parcelas ou do que já está comprometido.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    async () => parcelsTool(await data()),
  );

  server.registerTool(
    "vigia",
    {
      title: "Vigia dos cartões",
      description:
        "O que a vigia diária achou nos cartões do dono nos últimos 7 dias, como o banco mostra: cobrança repetida (mesma loja e valor, até um dia de diferença), estorno ou crédito de contestação, assinatura nova ou mais cara, e assinatura que ele marcou para cancelar e cobrou de novo, com o total das assinaturas por mês. Só cobranças já feitas; nada é previsto. Compras recusadas não aparecem no banco.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    async () => {
      const bank = (await data()).data.bank;
      if (!bank) return answer({ banco_ligado: false, achados: [] });
      return answer({
        banco_ligado: true,
        banco_lido_em: bank.syncedAt,
        achados: [
          ...(bank.watch ?? []).map((n) => ({
            tipo:
              n.kind === "repetida" ? "cobranca_repetida" : n.dispute ? "contestacao" : "estorno",
            descricao: n.description,
            cartao: n.card,
            valor: reais(n.amount),
            dias: n.dates,
          })),
          ...(bank.subscriptions?.news ?? []).map((n) => ({
            tipo:
              n.kind === "nova"
                ? "assinatura_nova"
                : n.kind === "cobrou"
                  ? "cobrou_depois_de_marcar_para_cancelar"
                  : "assinatura_mais_cara",
            descricao: n.description,
            cartao: n.card,
            valor: reais(n.amount),
            antes: n.before === null ? null : reais(n.before),
            dias: [n.since, n.date],
          })),
        ],
        assinaturas_por_mes: bank.subscriptions ? reais(bank.subscriptions.total) : null,
      });
    },
  );

  server.registerTool(
    "vales",
    {
      title: "Vales da Alelo (VR e VA)",
      description:
        "O vale-refeição e o vale-alimentação do dono, como o extrato da Alelo mostrou na última leitura (lido_em): o saldo de cada um, o próximo benefício, o gasto diário que a Alelo sugere e quanto entrou e saiu por mês, em reais. Com mes ou termo, lista também cada compra e benefício (valor negativo é compra) e o total de cada vale. Use quando perguntarem de vale, VR, VA, Alelo, de quanto ainda dá para comer fora no vale, ou de gasto com mercado, restaurante e outra comida, que pode ter ido no vale e não no cartão. É dinheiro à parte: não está no saldo, no teto nem nas saídas da planilha, e cada vale tem o seu saldo.",
      inputSchema: VouchersInput,
      annotations: READ_ONLY,
    },
    async (input) => vouchersTool(await vouchers(), input),
  );

  server.registerTool(
    "pontos",
    {
      title: "Pontos Livelo",
      description:
        "Os pontos do dono na Livelo: o saldo e de quando ele é (lido_em), quantos vencem em cada mês dos próximos 12 e, mês a mês no último ano, quantos entraram e saíram e de onde vieram (cartão, Uber, trocas). Use quando perguntarem de pontos ou da Livelo. Todos os números são quantidades de pontos, não reais, e a Livelo não diz quanto eles valem em dinheiro.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    async () => pointsTool(await points()),
  );

  server.registerTool(
    "compras",
    {
      title: "Compras dos cartões",
      description:
        "As compras e os estornos que o banco mostra nas faturas dos cartões, uma a uma, com o total: por loja (termo), cartão, pessoa ou fatura. Use para quanto foi gasto numa loja no cartão, o que tem numa fatura, a maior compra ou o que uma pessoa comprou. Para um tipo de gasto, como mercado, leia a lista sem termo e junte pelo nome das lojas; comida pode estar também em vales. gasto_com procura só nos nomes das saídas da planilha, onde uma fatura é uma linha só.",
      inputSchema: PurchasesInput,
      annotations: READ_ONLY,
    },
    async (input) => purchasesTool(await data(), input),
  );

  server.registerTool(
    "tela",
    {
      title: "Uma tela do Neko",
      description:
        "Uma tela do Neko inteira, com tudo o que o dono vê nela. Use quando a ferramenta do assunto não traz o que foi perguntado, e antes de dizer que não consegue ver algo. Use ajuda para explicar como o Neko funciona ou onde se faz algo. Número é valor em reais; contagem e porcentagem vêm em texto. Um campo que não veio é algo que o Neko não tem.",
      inputSchema: ScreenInput,
      annotations: READ_ONLY,
    },
    async (input) => screenTool({ ...sources, load: data }, input),
  );

  if (propose)
    server.registerTool(
      "propor_lancamento",
      {
        title: "Propor um lançamento",
        description:
          "Deixa um lançamento em Para lançar, quando o dono pede para lançar algo que contou: um gasto no Pix, uma entrada, uma conta paga ou uma compra no cartão. A planilha não muda: o dono confere e toca em Lançar, ou ignora. Um lançamento por chamada.",
        inputSchema: ProposeInput,
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      async (input) => proposeTool(await data(), input, propose),
    );

  return server;
};

/**
 * The sources, with a failure told in plain words: the protocol hands an error's text to the agent,
 * and Google's has the sheet's address in it. The log keeps the real one.
 */
const quiet = (sources: McpSources): McpSources =>
  Object.fromEntries(
    Object.entries(sources)
      .filter(([, source]) => source !== undefined)
      .map(([name, source]) => [
        name,
        async (...args: unknown[]) => {
          try {
            return await (source as (...a: unknown[]) => unknown)(...args);
          } catch (e) {
            console.error("mcp", name, e);
            throw new Error("O Neko não conseguiu fazer isso agora. Diga que não deu: não é zero.");
          }
        },
      ]),
  ) as unknown as McpSources;

/** One MCP request, answered by a fresh server (the transport keeps nothing between requests). */
export const serveMcp = (request: Request, sources: McpSources): Promise<Response> =>
  createMcpHandler(() => nekoServer(quiet(sources)), {
    onerror: (e) => console.error("mcp", e),
  }).fetch(request);
