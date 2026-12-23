import type { CallToolResult } from "@modelcontextprotocol/server";
import { type Cents, cents, normalizeName, todayIn } from "@neko/engine";
import { z } from "zod";
import { IDEAS } from "../shared/ideas.ts";
import { ajustesView, invoicesView, monthsView } from "../shared/screens.ts";
import { bankLineName, clockText } from "../shared/text.ts";
import { todayView } from "../shared/today.ts";
import type {
  BanksResponse,
  HistoryResponse,
  Mia2Conversas,
  ProjectionResponse,
  UserSettings,
} from "../shared/types.ts";
import type { UsageSummary } from "../shared/usage.ts";
import { HERS } from "./grounding.ts";
import { GUIDE } from "./guide.ts";
import { answer, folded, Month, reais, refuse } from "./mcp-answer.ts";
import type { remindersView } from "./notices.ts";

/**
 * Everything the owner sees in the Neko, within Mia's reach (specs/004-mia, "Tudo o que está no
 * Neko"). `tela` hands her a screen from the very object the site and the app draw, so what a
 * feature adds to a screen reaches her with no code here. What holds that together:
 * - a number goes out only with a unit (`UNITS`): a new one without it does not compile;
 * - what stays out is in `LEFT_OUT`, with the reason;
 * - a new route of the API that no screen here covers fails test/mcp-screens.test.ts.
 */

/** What most tools read: the projection and Ajustes. */
export interface McpData {
  readonly data: ProjectionResponse;
  readonly settings: UserSettings;
}
export const ceilingOf = ({ settings }: McpData): Cents | null =>
  settings.cycleBudget === null ? null : cents(settings.cycleBudget);

/** Where the screens read, each only when one needs it. */
export interface ScreenSources {
  readonly load: () => Promise<McpData>;
  /** The same projection with Mia's line and the moments, as GET /projection attaches them. */
  readonly withNews: (data: ProjectionResponse) => Promise<ProjectionResponse>;
  readonly history: () => Promise<HistoryResponse>;
  readonly banks: () => Promise<BanksResponse>;
  readonly messages: () => Promise<ReturnType<typeof remindersView>>;
  readonly usage: () => Promise<UsageSummary>;
  readonly talks: () => Promise<Mia2Conversas>;
}

/** `o` without some of its fields: a field added to a view later comes along on its own. */
const without = <T extends object, K extends keyof T>(o: T, ...names: K[]): Omit<T, K> => {
  const out = { ...o };
  for (const n of names) delete out[n];
  return out;
};

/** An item she left there herself: her own reading, not one of the Neko's (see grounding.ts). */
const withHers = <T extends { readonly key: string }>(item: T) => ({
  ...item,
  ...(item.key.startsWith("mia:") ? { [HERS]: true } : {}),
});

/** Hoje's fields that are Para lançar's. */
const QUEUE = ["queue", "ignored", "launched", "saldo", "allLaunched", "entryCards"] as const;

const NO_BANK = "Nenhum banco ligado, então não se sabe (não é zero).";

const today = async (s: ScreenSources) => {
  const { data, settings } = await s.load();
  return todayView(await s.withNews(data), settings.reviewed);
};

/** Each screen: what it has, in her tool's words, what its less obvious fields mean, and its data. */
export const SCREENS = {
  hoje: {
    tem: "saldo, quanto ainda cabe, próximos dias, avisos (insights), pontos da planilha a conferir (issues), sequência de dias em dia (habit), dia de guardar, Diário previsto e a linha da Mia",
    campos:
      "canSpend: budget é o limite (o teto quando mode é cards), accumulated o gasto até agora, left o que ainda cabe, overBy quanto passou. issues: ref é a aba e a célula da planilha.",
    read: async (s) => without(await today(s), ...QUEUE),
  },
  para_lancar: {
    tem: "cada item com o motivo, o valor, as opções e as compras por trás, os ignorados, os lançados hoje e o saldo de ontem contra o banco",
    campos:
      "queue: note é o motivo de estar ali; em options, lines diz o que cada célula vale antes (before) e depois (after). saldo: diff é banco menos planilha menos o que falta lançar. allLaunched: dia fechado.",
    read: async (s) => {
      const v = await today(s);
      const { queue, ignored, launched, saldo, allLaunched, entryCards } = v;
      const { writing, stalled, bankSyncedAt } = v;
      return {
        ...{ queue: queue?.map(withHers) ?? null, ignored: ignored.map(withHers) },
        ...{ launched, saldo, allLaunched, entryCards },
        ...{ writing, stalled, bankSyncedAt },
      };
    },
  },
  faturas: {
    tem: "as faturas de um mês (o do vencimento): cada cartão na planilha e no banco, limite e quanto está livre, final do cartão, o que cada pessoa deve e por quê, qual cartão dá mais prazo hoje, o total de cada mês e a média",
    campos:
      "cards: amount é a fatura na planilha; bank.amount, no banco; bank.gap, o que o banco tem a mais que a planilha, menos o que o dono já ignorou; bank.disagrees diz se a planilha deve mudar; limit.available é o limite livre; split separa a parte do dono. owed: o que cada pessoa paga nesse mês (total), com items, e later é o que ainda vem de parcelas. buyToday: compra feita hoje, do maior prazo para o menor.",
    mes: true,
    read: async (s, mes) => {
      const { data } = await s.load();
      const v = invoicesView(data);
      const month = v.months.find((m) => m.key === (mes ?? v.current ?? v.today.slice(0, 7)));
      if (!month) return `Faturas não tem ${mes ?? "nenhum mês"}.`;
      return {
        fatura: month,
        totais: v.months.map(({ key, total }) => ({ key, total })),
        ...without(v, "months", "subscriptions", "parcels", "points", "vouchers"),
      };
    },
  },
  assinaturas: {
    tem: "cada assinatura nos cartões do dono, valor, desde quando, a marca (manter, cancelar), as que subiram, as cortadas, as que ele tirou da lista e o total por mês",
    campos:
      "total é um mês de todas; toCancel, das marcadas para cancelar; rise, quanto subiu; again, o dia em que cobrou depois de marcada; undecided, quantas sem decisão.",
    read: async (s) => {
      const { data } = await s.load();
      if (!data.bank) return NO_BANK;
      const { subscriptions } = invoicesView(data);
      return subscriptions ? { subscriptions } : "O banco não mostrou nenhuma assinatura.";
    },
  },
  parcelas: {
    tem: "cada compra parcelada com o que já foi pago, o que falta e quando acaba, e o que cada fim libera por mês, do dono e de cada pessoa",
    campos:
      "sides: person vazio é o dono; now são as parcelas nas faturas do mês, left tudo o que falta com elas, after só o que vem depois; frees é o que sai das faturas depois da última parcela.",
    read: async (s) => {
      const { data } = await s.load();
      if (!data.bank) return NO_BANK;
      const { parcels } = invoicesView(data);
      return parcels ? { parcels } : "Nenhuma compra parcelada nos cartões que o banco mostrou.";
    },
  },
  mes: {
    tem: "um mês da planilha: para onde foi o dinheiro com os últimos meses de cada nome, contas fixas, saldo de cada dia, maiores quedas, conquistas e resumo do mês fechado; e a reserva em metas, o próximo dia de guardar, o guardado por ano, os avisos dos meses à frente e quanto o fim do mês mudou desde o começo dele",
    campos:
      "outflows: change é a diferença para o mês anterior; fixed são contas que voltam todo mês ou parcelas da planilha. state.below: o primeiro dia que termina abaixo de zero. falls: as maiores quedas do saldo. wins: conquistas. years: aba Economia. coveredTenths: por quantos meses a reserva paga o custo de vida. fimDoMes: delta é quanto a previsão mudou desde today.",
    mes: true,
    read: async (s, mes) => {
      const { data } = await s.load();
      const v = monthsView(await s.withNews(data));
      const month = v.months.find((m) => m.key === (mes ?? v.current));
      if (!month) return "A planilha não tem esse mês.";
      const { points, delta } = !month.past && !month.future ? await s.history() : NO_HISTORY;
      const [first] = points;
      return {
        planilha: month,
        ...(first && delta !== null ? { fimDoMes: { ...first, delta } } : {}),
        ...without(v, "months"),
      };
    },
  },
  bancos: {
    tem: "cada banco ligado, a última leitura, se falhou, as contas com o saldo e para que servem, e que cartão da planilha é cada cartão",
    campos:
      "lastReadFailed: a última leitura falhou, e syncedAt é a última que deu certo. balance é o saldo da conta; num cartão, a fatura que o banco mostra. use: corrente é Diário, guardado é Economia. planilha: o nome do cartão na planilha, por final.",
    read: async (s) => {
      const { cards, items, ...rest } = await s.banks();
      return {
        ...rest,
        // Why it failed is a log line, with the bank's inner codes: the page says only that it did.
        bancos: items.map(({ error, ...i }) => ({
          ...i,
          lastReadFailed: error !== null,
          accounts: i.accounts.map((a) => ({
            ...a,
            planilha: cards
              .filter((c) => c.accountId === a.id)
              .map(({ cardNumber, card }) => ({ final: cardNumber ?? "todos", card })),
          })),
        })),
      };
    },
  },
  ajustes: {
    tem: "como o Neko está configurado: teto, cartão principal, fechamento e dono de cada cartão, Diário previsto, pessoas, Lançar pelo Neko, nome do dono e o acerto dos avisos de compra do celular",
    campos:
      "settings.cycleBudget é o teto do mês; writing, se Lançar pelo Neko está ligado; moments, se a virada do mês e as conquistas aparecem. autoCard: o cartão que o Neko segue sozinho. phone: de quantos avisos de compra de cada banco (judged) quantos bateram (matched). reviewedIssues: quantos pontos da planilha ele já conferiu.",
    read: async (s) => {
      const { data, settings } = await s.load();
      return { ...ajustesView(data, settings), reviewedIssues: settings.reviewed.length };
    },
  },
  notificacoes: {
    tem: "o lembrete da manhã e o da noite de hoje, a hora do lembrete e os avisos dos últimos dias",
    campos:
      "eveningHour é a hora do lembrete da noite. Lembrete ausente não tem nada a dizer hoje.",
    read: async (s) => {
      const { notices, ...rest } = await s.messages();
      // The day is at the end of the code that `shown` leaves out.
      return {
        ...rest,
        notices: notices.map((n) => ({ ...n, date: /\d{4}-\d{2}-\d{2}$/.exec(n.id)?.[0] ?? null })),
      };
    },
  },
  uso: {
    tem: "quantos dos últimos dias o dono abriu o Neko e quantas vezes usou cada tela, botão e notificação",
    campos: "window é o período em dias; days, os dias em que abriu, no total e em cada app.",
    read: (s) => s.usage(),
  },
  conversas: {
    tem: "o título e o dia das conversas anteriores com a Mia",
    campos: "O que foi dito em cada uma não vem: o dono abre em Mia, Conversas.",
    read: (s) => s.talks(),
  },
  ajuda: {
    tem: "o mapa do Neko, com o que há e o que se faz em cada lugar, e como o Neko calcula",
    campos: "lugar é onde fica, tem é o que mostra, faz é o que o dono pode fazer ali.",
    read: async () => ({ lugares: GUIDE, como_o_neko_calcula: IDEAS }),
  },
} as const satisfies Record<
  string,
  {
    readonly tem: string;
    readonly campos: string;
    readonly mes?: true;
    /** The screen's data, or why there is none. */
    readonly read: (s: ScreenSources, mes?: string) => Promise<object | string>;
  }
>;
const NO_HISTORY: HistoryResponse = { points: [], delta: null };

type Screen = keyof typeof SCREENS;
const NAMES = Object.keys(SCREENS) as [Screen, ...Screen[]];

/**
 * What a screen holds and she does not get, by the field's name or, when the name also means
 * something else, by where it is. Anything else reaches her.
 */
const LEFT_OUT = {
  // People's phones never go to an AI; a photo never leaves its device, so it is in no view.
  "people.phone": "o telefone de outra pessoa",
  "profiles.phone": "o telefone de outra pessoa",
  // The plumbing: it says nothing to a person.
  id: "código interno",
  itemId: "código interno",
  accountId: "código interno",
  entryId: "código interno",
  key: "código interno; quando é um mês, sai como `mes`",
  splitKey: "código interno",
  origin: "código interno",
  draft: "o que o app manda de volta ao lançar; `lines` diz o que muda",
  adjust: "o que o app manda de volta ao lançar",
  url: "o endereço da planilha; `ref` diz a aba e a célula",
  todayUrl: "o endereço da planilha",
  // How it is drawn.
  brand: "a marca desenhada",
  color: "a cor da pessoa",
  tag: "o canal da notificação",
  tom: "a cor da conversa",
  figure: "o desenho da página; os números dele estão nas telas de cada mês",
  "pages.share": "a imagem para compartilhar",
  // Said better elsewhere.
  "bank.lines": "a ferramenta `compras` traz cada uma",
  linha: "pode ter um valor de outro dia",
  "settings.bankCards": "a tela `bancos` diz",
  "settings.accountUse": "a tela `bancos` diz",
  "settings.cancel": "a tela `assinaturas` diz",
  "settings.cancelOn": "a tela `assinaturas` diz",
  "settings.kept": "a tela `assinaturas` diz",
  "settings.notSubs": "a tela `assinaturas` diz",
  "settings.owners": "`compras` e a tela `faturas` dizem de quem é cada compra",
  "settings.people": "`people` já tem",
  "settings.reviewed": "a tela `hoje` traz só o que falta conferir",
  "settings.savedOrigins": "textos do banco que o Neko reconhece",
  "settings.previstoUndo": "só serve para o Desfazer",
} as const;

/**
 * `reais`: in cents. `pct`: whole percent. `conta`: a count, a day, a year: never money. `decimos`:
 * a count in tenths, told as "3,5".
 */
type Unit = "reais" | "pct" | "conta" | "decimos";

/** Names that count money in one place and something else in another: they need the place too. */
type Ambiguous = "cards" | "paid" | "share" | "total";

/** The name of every number in `T`, as `shown` meets it. */
type NumbersIn<T, Parent extends string = "", Name extends string = ""> = T extends number
  ? Name extends Ambiguous
    ? `${Parent}.${Name}`
    : Name
  : T extends string | boolean | null | undefined
    ? never
    : T extends readonly (infer U)[]
      ? NumbersIn<U, Parent, Name>
      : {
          [K in keyof T & string]-?: K extends keyof typeof LEFT_OUT
            ? never
            : `${Name}.${K}` extends keyof typeof LEFT_OUT
              ? never
              : NumbersIn<T[K], Name, K>;
        }[keyof T & string];

type Shown =
  | Exclude<Awaited<ReturnType<(typeof SCREENS)[Screen]["read"]>>, string>
  | { readonly compras: readonly Purchase[] };

/** What each number is. A screen that gains one does not compile until it is here. */
const UNITS = {
  accumulated: "reais",
  after: "reais",
  amount: "reais",
  available: "reais",
  average: "reais",
  balance: "reais",
  balanceToday: "reais",
  bank: "reais",
  before: "reais",
  bill: "reais",
  bills: "reais",
  budget: "reais",
  cell: "reais",
  change: "reais",
  computed: "reais",
  cost: "reais",
  cycleBudget: "reais",
  dailyAuto: "reais",
  dailyAverage: "reais",
  dailyForecast: "reais",
  deepest: "reais",
  delta: "reais",
  diario: "reais",
  diff: "reais",
  endSheet: "reais",
  entrada: "reais",
  fixedTotal: "reais",
  forecast: "reais",
  frees: "reais",
  fresh: "reais",
  gap: "reais",
  income: "reais",
  kept: "reais",
  later: "reais",
  launching: "reais",
  left: "reais",
  leftAtLowest: "reais",
  limit: "reais",
  livingCost: "reais",
  lowest: "reais",
  max: "reais",
  min: "reais",
  mine: "reais",
  missing: "reais",
  monthEndProjected: "reais",
  more: "reais",
  net: "reais",
  notes: "reais",
  now: "reais",
  over: "reais",
  overBy: "reais",
  paceExpected: "reais",
  paceGap: "reais",
  parcels: "reais",
  part: "reais",
  perDay: "reais",
  pix: "reais",
  real: "reais",
  repeated: "reais",
  result: "reais",
  rise: "reais",
  rounding: "reais",
  saida: "reais",
  saved: "reais",
  savedToDate: "reais",
  sheet: "reais",
  shortBy: "reais",
  startBalance: "reais",
  toCancel: "reais",
  value: "reais",
  "cut.total": "reais",
  "fatura.total": "reais",
  "owed.total": "reais",
  "plans.paid": "reais",
  "plans.share": "reais",
  "purchases.total": "reais",
  "split.share": "reais",
  "subscriptions.total": "reais",
  "suggestion.cards": "reais",
  "suggestion.total": "reais",
  "totais.total": "reais",
  ofCeiling: "pct",
  ofIncome: "pct",
  savedShare: "pct",
  used: "pct",
  usedPercent: "pct",
  "insights.share": "pct",
  "warnings.share": "pct",
  "wins.share": "pct",
  android: "conta",
  antigas: "conta",
  below: "conta",
  best: "conta",
  buys: "conta",
  charges: "conta",
  closesInDays: "conta",
  closingDay: "conta",
  costMonths: "conta",
  count: "conta",
  countBefore: "conta",
  coveredTenths: "decimos",
  cycleDays: "conta",
  day: "conta",
  days: "conta",
  daysBehind: "conta",
  daysLeft: "conta",
  disagree: "conta",
  dueDay: "conta",
  ended: "conta",
  eveningHour: "conta",
  index: "conta",
  installment: "conta",
  installments: "conta",
  issuesInWindow: "conta",
  judged: "conta",
  lastWeek: "conta",
  lastYear: "conta",
  lines: "conta",
  matched: "conta",
  milestone: "conta",
  month: "conta",
  months: "conta",
  next: "conta",
  payInDays: "conta",
  plans: "conta",
  reached: "conta",
  record: "conta",
  refunds: "conta",
  reviewedIssues: "conta",
  shown: "conta",
  splits: "conta",
  started: "conta",
  streak: "conta",
  undecided: "conta",
  upcomingCount: "conta",
  web: "conta",
  window: "conta",
  year: "conta",
  "falls.cards": "conta",
  "installment.paid": "conta",
  "installment.total": "conta",
} as const satisfies Record<NumbersIn<Shown>, Unit>;

const WRITE: Readonly<Record<Unit, (v: number) => number | string>> = {
  reais,
  pct: (v) => `${v}%`,
  conta: (v) => `${v}`,
  decimos: (v) => `${Math.floor(v / 10)},${v % 10}`,
};

const isTime = (v: string) => /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v);
const isMonth = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}$/.test(v);
const has = (o: object, name: string) => Object.hasOwn(o, name);

/** A card line with the store's name as the screens write it: the bank's text says an old parcel. */
const named = (v: object): object =>
  "description" in v && typeof v.description === "string" && "installment" in v
    ? {
        ...v,
        description: bankLineName({
          description: v.description,
          installment: typeof v.installment === "number" ? v.installment : null,
        }),
      }
    : v;

/**
 * A screen's data as she reads it: money in reais, every other number in words (a bare one would
 * vouch for that many reais, see grounding.ts), times in São Paulo, without what is null or in
 * `LEFT_OUT`.
 */
export const shown = (v: unknown, parent = "", name = ""): unknown => {
  if (typeof v === "number") {
    const units: Readonly<Record<string, Unit>> = UNITS;
    const unit = units[`${parent}.${name}`] ?? units[name];
    // Never a number that does not say what it counts.
    return unit && WRITE[unit](v);
  }
  if (typeof v === "string") return isTime(v) ? `${todayIn(new Date(v))} ${clockText(v)}` : v;
  if (Array.isArray(v)) return v.map((x) => shown(x, parent, name));
  if (typeof v !== "object" || v === null) return v;
  return Object.fromEntries(
    Object.entries(named(v)).flatMap(([k, x]) => {
      if (x === null || x === undefined) return [];
      if (k === "key" && isMonth(x)) return [["mes", x]];
      if (has(LEFT_OUT, k) || has(LEFT_OUT, `${name}.${k}`)) return [];
      return [[k, shown(x, name, k)]];
    }),
  );
};

export const ScreenInput = z.object({
  tela: z.enum(NAMES).describe(NAMES.map((n) => `${n}: ${SCREENS[n].tem}.`).join("\n")),
  mes: Month.optional().describe(
    "Só em faturas (o mês em que elas vencem) e em mes. Sem ele, o mês em que a tela abre.",
  ),
});

/** One screen of the Neko, whole. */
export const screenTool = async (
  s: ScreenSources,
  { tela, mes }: z.infer<typeof ScreenInput>,
): Promise<CallToolResult> => {
  const screen = SCREENS[tela];
  const out = await screen.read(s, mes);
  if (typeof out === "string") return refuse(out);
  return answer({ tela, o_que_e_cada_campo: screen.campos, ...(shown(out) as object) });
};

/** `compras` lists at most this many, the newest. */
const MAX_PURCHASES = 150;
const OWNER = "dono";

export const PurchasesInput = z.object({
  fatura: Month.optional().describe(
    "Só a fatura que vence neste mês, AAAA-MM. Sem ela e sem outro filtro, as faturas do mês em que Faturas abre.",
  ),
  cartao: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .optional()
    .describe("Só as deste cartão, com o nome que Faturas mostra."),
  pessoa: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .optional()
    .describe(`Só as desta pessoa; "${OWNER}" para as do próprio dono.`),
  termo: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .optional()
    .describe("Só as com este nome, como uma loja."),
});

/** One card's bill in a month, and whether all of it, or a part, is paid back to the owner. */
const billsOf = (data: ProjectionResponse) =>
  invoicesView(data).months.flatMap((m) =>
    m.cards.map((c) => {
      const same = (x: { readonly due: string; readonly card: string }) =>
        x.due.slice(0, 7) === m.key && normalizeName(x.card) === normalizeName(c.card);
      const whole = !data.projection.bills.some((b) => same(b) && !b.reimbursed);
      return {
        ...c,
        month: m.key,
        paidBack: c.reimbursed ? (whole ? "toda" : "em parte") : null,
        listed: data.bank?.checks.find(same)?.lines ?? [],
      };
    }),
  );
type Bill = ReturnType<typeof billsOf>[number];

/** The bill's purchases, as its card's page in Faturas lists them. */
const purchasesOf = (b: Bill) =>
  (b.bank?.lines ?? []).map((l, i) => ({
    ...l,
    key: b.month,
    card: b.card,
    // The page lists these with the others: a parcel still to be charged.
    toCome: b.listed[i]?.projected ? true : null,
    // On a card someone else pays the whole bill is theirs, whatever an old mark says.
    person: b.others ? (b.owner ?? "outra pessoa") : l.person,
    part: b.others ? l.amount : l.part,
    mine: b.others || b.paidBack === "toda" ? 0 : l.person === null ? l.amount : (l.mine ?? 0),
  }));
type Purchase = Omit<ReturnType<typeof purchasesOf>[number], "key">;

/**
 * The one of `names` that was asked for: as it is written, else but for accents and case, else by a
 * part only it has.
 */
const oneOf = (names: readonly string[], asked: string): string | CallToolResult => {
  const all = [...new Set(names)];
  const by = [
    (n: string) => n === asked,
    (n: string) => folded(n) === folded(asked),
    (n: string) => folded(n).includes(folded(asked)),
  ];
  const [first, ...others] = by.map((is) => all.filter(is)).find((x) => x.length > 0) ?? [];
  if (first && others.length === 0) return first;
  return refuse(
    first
      ? `Mais de um tem "${asked}" no nome: ${[first, ...others].join(", ")}. Mande o nome inteiro.`
      : `Ninguém e nenhum cartão com o nome "${asked}". Há: ${all.join(", ") || "nenhum"}.`,
  );
};

/** The purchases the bank shows on the cards' bills, with what they add up to. */
export const purchasesTool = (
  { data, settings }: McpData,
  { fatura, cartao, pessoa, termo }: z.infer<typeof PurchasesInput>,
): CallToolResult => {
  if (!data.bank) return refuse("Nenhum banco ligado: a planilha tem só o total de cada fatura.");
  const bills = billsOf(data);
  const card = cartao
    ? oneOf(
        bills.map((b) => b.card),
        cartao,
      )
    : null;
  if (card !== null && typeof card !== "string") return card;
  const people = [
    ...invoicesView(data).people,
    ...bills.flatMap((b) => purchasesOf(b).flatMap((p) => p.person ?? [])),
  ];
  const { ownName } = settings;
  const own = ownName && !people.includes(ownName) ? [ownName] : [];
  const asked = !pessoa
    ? null
    : folded(pessoa) === OWNER
      ? OWNER
      : oneOf([...people, ...own], pessoa);
  if (asked !== null && typeof asked !== "string") return asked;
  const owner = asked === OWNER || own.includes(asked ?? "");
  const who = owner ? OWNER : asked;

  // What no bank showed is not zero: only the bills it did show can answer. A total alone, from the
  // bank or by e-mail, shows no purchase; a linked card's bill closed at nothing is a zero.
  const showed = ({ bank, linked }: Bill) =>
    bank !== null && (bank.lines.length > 0 || (linked && bank.closed && bank.amount === 0));
  const ofCard = bills.filter((b) => card === null || b.card === card);
  const read = ofCard.filter(showed);
  const months = [...new Set(read.map((b) => b.month))].sort();
  const current = data.projection.invoiceMonth ?? data.projection.today.slice(0, 7);
  const month = fatura ?? (card || who || termo ? null : current);
  if (card && !ofCard.some((b) => b.linked))
    return refuse(
      `O ${card} não está ligado a um banco: o Neko não vê as compras dele (não é zero). O Neko tem só o total de cada fatura.`,
    );
  if (months.length === 0 || (month && !months.includes(month)))
    return refuse(
      `O banco não mostrou compras${card ? ` do ${card}` : ""}${month ? ` na fatura de ${month}` : ""} (não é zero). Ele tem as faturas de: ${months.join(", ") || "nenhum mês"}.`,
    );

  const term = folded(termo ?? "");
  const found = read
    .filter((b) => !month || b.month === month)
    .flatMap(purchasesOf)
    .filter((p) => who === null || (owner ? p.person === null || p.mine !== 0 : p.person === who))
    .filter((p) => folded(bankLineName(p)).includes(term) || folded(p.description).includes(term))
    .sort((a, b) => (b.date ?? b.key).localeCompare(a.date ?? a.key));
  const add = (of: readonly Purchase[], value: (p: Purchase) => number) =>
    reais(of.reduce((n, p) => n + value(p), 0));
  const sum = (of: readonly Purchase[]) => ({
    total: add(of, (p) => p.amount),
    ja_cobrado: add(of, (p) => (p.toCome ? 0 : p.amount)),
    parcelas_a_vir: add(of, (p) => (p.toCome ? p.amount : 0)),
    parte_do_dono: add(of, (p) => p.mine),
  });
  const unread = ofCard.filter((b) => (month ? b.month === month && !showed(b) : !b.linked));
  const paidBack = read.filter((b) => b.paidBack && (!month || b.month === month));
  return answer({
    o_que_e_cada_campo:
      "Compras e estornos (valor negativo) que o banco mostra em cada fatura. mes: quando a fatura vence. person: de quem é, vazio é do dono; mine: a parte do dono; endsIn: a última fatura da parcela; toCome: uma parcela que o banco ainda não cobrou. total soma ja_cobrado e parcelas_a_vir, de qualquer tipo de loja: para um tipo só, some as compras dele. Numa fatura reembolsada toda, a parte do dono é zero; na reembolsada em parte, parte_do_dono não desconta o que volta.",
    ...(card ? { cartao: card } : {}),
    ...(who ? { pessoa: who } : {}),
    bancos_lidos_em: shown(data.bank.syncedAt),
    faturas_com_compras: months,
    cartoes_sem_compras: [...new Map(unread.map((b) => [b.card, b.linked]))].map(
      ([cartao, linked]) => ({
        cartao,
        motivo: linked
          ? "o banco ainda não mostrou nenhuma compra nesta fatura (não é zero)"
          : "não está ligado a um banco: o Neko só tem o total de cada fatura, não as compras",
      }),
    ),
    faturas_reembolsadas: paidBack.map((b) => ({
      mes: b.month,
      cartao: b.card,
      quanto: b.paidBack,
    })),
    ...sum(found),
    por_fatura: months
      .filter((m) => found.some((p) => p.key === m))
      .map((m) => ({ mes: m, ...sum(found.filter((p) => p.key === m)) })),
    compras: shown(found.slice(0, MAX_PURCHASES), "", "compras"),
    // In words: a count among the amounts would vouch for that many reais.
    ...(found.length > MAX_PURCHASES
      ? {
          aviso: `A lista tem só as ${MAX_PURCHASES} mais novas de ${found.length}; os totais contam todas.`,
        }
      : {}),
  });
};
