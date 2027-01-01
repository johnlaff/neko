import {
  type BillPurchases,
  type CardConfig,
  type CellDraft,
  type CellRef,
  type CellValue,
  type Cents,
  cents,
  type Draft,
  dropsForecast,
  FORECAST,
  forecastIn,
  isCardItem,
  isFreeDiario,
  isOnlyForecast,
  type Ledger,
  type LocalDate,
  type NoteItem,
  normalizeName,
  originKey,
  type Placement,
  type Projection,
  paidAhead,
  placeDraft,
  type QueueItem,
  type QueueKind,
  type SaldoCheck,
  todayIn,
  YIELD_KEY,
} from "@neko/engine";
import { institutionOf } from "./institutions.ts";
import { bankText, ofThe, shownName, theName } from "./text.ts";

/**
 * Para lançar, ready to draw (specs/005-lancamentos): each item in the sheet's own words, with
 * what each cell holds before and after. The web and the Android app only show these strings.
 */

export interface QueueOptionView {
  readonly label: string;
  /** Sent back as is to preview and launch; null for a question with no write. */
  readonly draft: Draft | null;
  readonly answer?: "guardado" | "corrente";
  /** One per cell, drawn as "Diário de 15 out: R$ 0,00 → R$ 18,90". Empty for a question. */
  readonly lines: readonly QueueLine[];
  /** What this option launches, as "Lançado: Salário, R$ 6.050,00" says it. */
  readonly name: string;
  /** Its value; null when no single one sums it up. */
  readonly amount: Cents | null;
  /** What Lançar says for it: "Lançar" and, when one value sums it up, that value. */
  readonly go: { readonly text: string; readonly amount: Cents | null };
}

/** What a launch does to one place of the sheet: "Saída de 12 nov  R$ 1.210,40 → R$ 1.302,55". */
export interface QueueLine {
  /** "Saída de 12 nov": the whole name, for a line on its own. */
  readonly label: string;
  /** "Saída", under a heading that already gives the day; "Reembolso" for a card's payback. */
  readonly what: string;
  /** "12 nov"; null for the Economia and for many days in one line. */
  readonly day: string | null;
  /** A line that changes value, one more line in the day's cell, or the month's Economia. */
  readonly change: "edit" | "new" | "economia";
  /**
   * What is there now: the line itself when it changes, the whole cell when a line is added to it.
   * Null for the Economia tab, which Neko does not read: `after` is then the change, signed.
   */
  readonly before: Cents | null;
  readonly after: Cents;
}

export interface QueueItemView {
  readonly key: string;
  readonly kind: QueueKind;
  readonly date: LocalDate;
  /** What the item is about, as people say it: "Padaria", "Salário", "Fatura do Inter". */
  readonly title: string;
  /** Under the title: "Pix · 3 out", "De outra pessoa · vence 12 nov". No amounts. */
  readonly sub: string;
  /** The same in the list of items, when it says more: "6 compras novas · vence 12 nov". */
  readonly hint: string;
  /** The bank or the card whose mark the item wears; null for Mia's and the Diário previsto. */
  readonly brand: string | null;
  /** What the owner told Mia, in the owner's words; null for the rest. */
  readonly said: string | null;
  readonly options: readonly QueueOptionView[];
  /** What the bank showed. */
  readonly bank: QueueItem["bank"];
  /** The bank's own text and value, only when the title and the amount do not already say them. */
  readonly atBank: { readonly text: string; readonly amount: Cents } | null;
  /** Value, day and name can be changed before launching. */
  readonly adjustable: boolean;
  /** The bank text behind a single movement, normalized: launched as savings, it is remembered. */
  readonly origin: string | null;
  /** Why the item is there, in one plain sentence, without amounts. */
  readonly note: string;
  /** For a card bill: how each bill moves and the purchases behind it (engine `BillPurchases`). */
  readonly purchases: readonly PurchasesView[];
  /** The value over the card and in the list of items; null for a question and the Diário previsto. */
  readonly amount: Cents | null;
  /** A bill the bank sent without the purchases behind it: the question to answer first. */
  readonly ask: BillAsk | null;
  /** The day in the sheet, behind "Ver o dia na planilha". */
  readonly ref: CellRef | null;
  /**
   * Outro valor, for the bill `ask` asks about: `due` takes the value typed in place of the bank's
   * `bank`, and its payback follows, less `ahead` (engine `paidAhead`).
   * The Worker rebuilds the draft from its own read (engine `adjustCardDraft`).
   */
  readonly adjust?: { readonly due: LocalDate; readonly bank: Cents; readonly ahead: Cents };
}

/** "No app do Itaú, a fatura é R$ 2.000,00?", and why it is asked. */
export interface BillAsk {
  /** Where to look: "app do Itaú". */
  readonly app: string;
  /** "fatura", or "fatura de 12 dez" when it is not the item's first. */
  readonly bill: string;
  readonly amount: Cents;
  /**
   * "O Itaú mandou esse total sem as compras que explicam a diferença.", and, when the account's
   * cards share one bill, whose total it is and which line takes the difference.
   */
  readonly why: string;
}

/**
 * Why one bill changes, drawn like a receipt: when `exact`, the lines in sight, the rest in one
 * row (`more`), the parcels shown on an earlier bill (`repeated`) and the bank's rounding add up to
 * `change`, so the sum shows even with the list closed. Otherwise the lines are only the newest on
 * the bill and add up to nothing in particular.
 */
export interface PurchasesView {
  readonly due: LocalDate;
  readonly exact: boolean;
  /** The bill's new value, as the bank shows it. */
  readonly bill: Cents;
  /** What the lines add up to. */
  readonly total: Cents;
  /** How much the bill goes up, or down below zero. */
  readonly change: Cents;
  readonly repeated: Cents;
  readonly rounding: Cents;
  /** When `exact`, the biggest first; otherwise the newest first. */
  readonly lines: readonly {
    readonly description: string;
    readonly amount: Cents;
    readonly date: LocalDate | null;
    readonly installment: number | null;
    readonly installments: number | null;
  }[];
  /** How many lines are in sight: the rest open with a tap, under one row worth `more`. */
  readonly shown: number;
  readonly more: Cents;
  /** Over the figure: "6 compras novas na fatura"; null when no purchase explains it. */
  readonly head: string | null;
  /** The row that opens the rest, with all it is worth: "Mais 3 compras e um ajuste". */
  readonly rest: { readonly text: string; readonly amount: Cents } | null;
  /** Purchases (above zero) and refunds (below) among the lines. */
  readonly buys: number;
  readonly refunds: number;
  /** The first and the last day among the lines. */
  readonly from: LocalDate | null;
  readonly to: LocalDate | null;
}

/** Purchases in sight on a bill item, across its bills; past them, one row per bill. */
const PURCHASES_SHOWN = 3;

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "a", "a e b", "a, b e c". */
const listed = (xs: readonly string[]) =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}` : (xs[0] ?? "");

/** "6 compras novas", "2 compras novas e 1 estorno": what moved a bill. */
const newOnBill = (lines: readonly { readonly amount: Cents }[]) => {
  const buys = lines.filter((l) => l.amount > 0).length;
  const refunds = lines.length - buys;
  return listed([
    ...(buys > 0 ? [count(buys, "compra nova", "compras novas")] : []),
    ...(refunds > 0 ? [count(refunds, "estorno", "estornos")] : []),
  ]);
};

/**
 * The bill's rows past the ones in sight, in one: more purchases, the parcels already shown on an
 * earlier bill and the bank's rounding, so what is in sight always adds up to the change.
 */
const restOf = (
  p: BillPurchases,
  hidden: readonly { readonly amount: Cents }[],
): PurchasesView["rest"] => {
  if (!p.exact) return null;
  const buys = hidden.filter((l) => l.amount > 0).length;
  const refunds = hidden.length - buys;
  const fixes = Number(p.repeated !== 0) + Number(p.rounding !== 0);
  if (hidden.length + fixes === 0) return null;
  const parts = [
    ...(buys > 0 ? [count(buys, "compra", "compras")] : []),
    ...(refunds > 0 ? [count(refunds, "estorno", "estornos")] : []),
    ...(fixes > 0 ? [fixes === 1 ? "um ajuste" : "2 ajustes"] : []),
  ];
  return {
    text: `Mais ${listed(parts)}`,
    amount: cents(hidden.reduce((n, l) => n + l.amount, 0) + p.repeated + p.rounding),
  };
};

const purchasesView = (groups: readonly BillPurchases[]): PurchasesView[] => {
  let left = PURCHASES_SHOWN;
  return groups.map((p) => {
    const lines = (
      p.exact
        ? p.lines.toSorted(
            (a, b) =>
              Math.abs(b.amount) - Math.abs(a.amount) || (b.date ?? "").localeCompare(a.date ?? ""),
          )
        : p.lines
    ).map((l) => ({
      description: l.description,
      amount: l.amount,
      date: l.date ?? null,
      installment: l.installment,
      installments: l.installments,
    }));
    // A row that says "Mais 1 compra" takes the room of that purchase: show it instead.
    const shown = !p.exact ? 0 : lines.length <= left + 1 ? lines.length : left;
    left = Math.max(0, left - shown);
    const days = lines.flatMap((l) => (l.date ? [l.date] : [])).sort();
    return {
      due: p.due,
      exact: p.exact,
      bill: p.bill,
      total: p.total,
      change: p.change,
      repeated: p.repeated,
      rounding: p.rounding,
      lines,
      shown,
      more: cents(p.exact ? lines.slice(shown).reduce((n, l) => n + l.amount, 0) : 0),
      head: p.exact && lines.length > 0 ? `${newOnBill(lines)} na fatura` : null,
      rest: restOf(p, lines.slice(shown)),
      buys: lines.filter((l) => l.amount > 0).length,
      refunds: lines.filter((l) => l.amount < 0).length,
      from: days[0] ?? null,
      to: days.at(-1) ?? null,
    };
  });
};

const COLUMN: Record<Placement["column"], string> = {
  entrada: "Entrada",
  saida: "Saída",
  diario: "Diário",
};

const MONTHS = "jan fev mar abr mai jun jul ago set out nov dez".split(" ");

/** `2026-11-12` → "12 nov", never broken across two lines. */
export const dayMonth = (d: string): string =>
  `${Number(d.slice(8, 10))}\u00a0${MONTHS[Number(d.slice(5, 7)) - 1] ?? ""}`;

/** The days of the sheet a launch can touch: what each cell holds, and the card lines in it. */
interface DayCells {
  readonly date: LocalDate;
  readonly entrada: Pick<CellValue, "amount" | "items">;
  readonly saida: Pick<CellValue, "amount" | "items">;
  readonly diario: Pick<CellValue, "amount" | "items">;
}

/**
 * The Diário previsto of many days, as one line: "Diário de 17 out: R$ 45,00 → R$ 0,00", or
 * "Diário de 365 dias: R$ 0,00 → R$ 16.425,00". Days the owner wrote in stay as they are.
 */
const forecastLine = (draft: Extract<Draft, { type: "forecast" }>, ledger: Ledger): QueueLine => {
  const wanted = new Set(draft.days);
  const rows = ledger.filter((r) => wanted.has(r.date));
  let before = 0;
  let after = 0;
  for (const { diario } of rows) {
    before += diario.amount;
    if (draft.value === 0) after += diario.amount - forecastIn(diario);
    else if (isFreeDiario(diario) || isOnlyForecast(diario)) after += draft.value;
    else after += diario.amount;
  }
  const only = draft.days.length === 1 ? draft.days[0] : undefined;
  return {
    label: `Diário de ${only ? dayMonth(only) : `${draft.days.length} dias`}`,
    what: "Diário",
    day: only ? dayMonth(only) : null,
    change: "edit",
    before: cents(before),
    after: cents(after),
  };
};

/** What a card's bill holds on a day, in its own line (one line per card, specs/005). */
const cardLine = (cell: DayCells["saida"], card: string) =>
  cell.items.reduce(
    (n, i) =>
      isCardItem(i) && normalizeName(i.description) === normalizeName(card) ? n + i.amount : n,
    0,
  );

/** One placement as a line of the item. */
const placedLine = (p: Placement, draft: CellDraft, days: readonly DayCells[]): QueueLine => {
  if (p.target === "economia")
    return {
      label: `Economia de ${MONTHS[Number(p.date.slice(5, 7)) - 1]}`,
      what: "Economia",
      day: null,
      change: "economia",
      before: null,
      after: cents(p.column === "entrada" ? -p.amount : p.amount),
    };
  const row = days.find((r) => r.date === p.date);
  // The payback of a card someone else pays, whether it follows the bill or came early.
  const payback =
    p.column === "entrada" &&
    p.was !== undefined &&
    (draft.type === "card" || draft.type === "advance");
  // A purchase on a card lands on the card's own line of its bill, like the bills themselves.
  const bought = p.target === "card" && p.was === undefined;
  const what = payback ? "Reembolso" : bought ? "Fatura" : COLUMN[p.column];
  const day = dayMonth(p.date);
  const place = { label: `${what} de ${day}`, what, day };
  if (p.was !== undefined) return { ...place, change: "edit", before: p.was, after: p.amount };
  const before = !row ? 0 : bought ? cardLine(row.saida, p.description) : row[p.column].amount;
  // Real spending on a day with the Diário previsto takes the forecast off (see the writer).
  const drop = dropsForecast(p) && row ? forecastIn(row.diario) : 0;
  return {
    ...place,
    change: "new",
    before: cents(before),
    after: cents(before - drop + p.amount),
  };
};

const placedLines = (
  draft: CellDraft,
  days: readonly DayCells[],
  cards: readonly CardConfig[],
): QueueLine[] =>
  placeDraft(draft, cards)
    .sort(
      (a, b) =>
        Number(a.target === "economia") - Number(b.target === "economia") ||
        a.date.localeCompare(b.date),
    )
    .map((p) => placedLine(p, draft, days));

/** Each line a draft changes, with its value now and after, in date order; Economia last. */
export const draftLines = (
  draft: Draft,
  ledger: Ledger,
  cards: readonly CardConfig[],
): QueueLine[] =>
  draft.type === "forecast" ? [forecastLine(draft, ledger)] : placedLines(draft, ledger, cards);

/**
 * The same lines while the owner is still typing (Lançar à mão, Ajustar, Outro valor), from the
 * days Neko last read, without going back to the sheet. Null when the sheet has no such day.
 */
export const typedLines = (
  draft: CellDraft,
  projection: Pick<Projection, "months">,
  cards: readonly CardConfig[],
): QueueLine[] | null => {
  // The Economia of a month hangs on its first day, but is no line of that day.
  const wanted = new Set(
    placeDraft(draft, cards)
      .filter((p) => p.target !== "economia")
      .map((p) => p.date),
  );
  const days = projection.months.flatMap((m) =>
    m.days.flatMap((d): DayCells[] => {
      const date =
        `${m.year}-${String(m.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}` as LocalDate;
      if (!wanted.has(date)) return [];
      const cell = (kinds: readonly string[]) => {
        const moves = d.moves.filter((v) => kinds.includes(v.kind));
        return {
          amount: cents(moves.reduce((n, v) => n + v.amount, 0)),
          items: moves.map(
            (v): NoteItem => ({
              amount: v.amount,
              description: v.description,
              section: v.kind === "card" ? "cartoes" : null,
            }),
          ),
        };
      };
      const diario = cell(["diario"]);
      return [
        {
          date,
          entrada: cell(["income"]),
          saida: cell(["bill", "card"]),
          diario: {
            amount: diario.amount,
            items: d.forecast ? [{ amount: d.forecast, description: FORECAST, section: null }] : [],
          },
        },
      ];
    }),
  );
  return days.length < wanted.size ? null : placedLines(draft, days, cards);
};

const titleOf = (item: QueueItem, draft = item.options[0]?.draft): string => {
  if (!draft) return item.account ? `Conta ${item.account}` : "Conta nova sua";
  if (draft.type === "forecast")
    return draft.value > 0
      ? "Diário previsto"
      : draft.days.length === 1
        ? `Diário de ${dayMonth(draft.days[0] ?? item.date)}`
        : `Diário de ${draft.days.length} dias`;
  if (draft.type === "card") return billTitle(draft.card);
  return shownName(draft.type === "fix" ? draft.line.description : draft.description);
};

/** "Fatura do Itaú". */
export const billTitle = (card: string): string => `Fatura ${ofThe(card)}`;

/** How the money moved, as the bank's text tells it: "Pix", "Pix recebido", "Pagamento". */
const wayOf = (text: string, amount: Cents): string => {
  const into = amount > 0;
  if (/\bpix\b/i.test(text)) return into ? "Pix recebido" : "Pix";
  if (/\b(ted|doc|transf\w*)\b/i.test(text))
    return into ? "Transferência recebida" : "Transferência";
  if (into) return "Entrada";
  return /\b(boleto|pagamento|pagto|pag)\b/i.test(text) ? "Pagamento" : "Débito";
};

/** What the item is and when, apart, so a line can put either first: "Pix", "3 out". */
const kindAndDay = (item: QueueItem): { readonly what: string; readonly when: string } => {
  const draft = item.options[0]?.draft;
  const when = dayMonth(item.date);
  if (item.key.startsWith("mia:")) return { what: "Da sua conversa com a Mia", when };
  if (item.kind === "conta-propria") return { what: "Entre suas contas", when };
  if (item.key.startsWith("tr:"))
    return { what: item.kind === "resgate" ? "Tirado da reserva" : "Guardado", when };
  if (item.key.startsWith("mail:")) return { what: "Conta por e-mail", when: `vence ${when}` };
  if (item.key.startsWith(YIELD_KEY)) return { what: "Rendimento", when };
  if (draft?.type === "parte") return { what: `Parte de ${draft.person}`, when };
  const [seen] = item.bank;
  return { what: seen ? wayOf(seen.description, seen.amount) : "", when };
};

const subOf = (item: QueueItem, others: ReadonlySet<string>): string => {
  const draft = item.options[0]?.draft;
  if (draft?.type === "forecast") return draft.value > 0 ? "Os dias que vêm" : "Previsto";
  if (draft?.type === "card")
    return others.has(normalizeName(draft.card))
      ? `De outra pessoa · vence ${dayMonth(item.date)}`
      : `Vence ${dayMonth(item.date)}`;
  const { what, when } = kindAndDay(item);
  return `${what} · ${when}`;
};

/** In the list of items: what is new on a bill; the rest reads as under its title. */
const hintOf = (item: QueueItem, purchases: readonly PurchasesView[], sub: string): string => {
  const draft = item.options[0]?.draft;
  if (draft?.type !== "card") return sub;
  if (draft.bills.every((b) => b.amount === b.was))
    return onlyAdds(draft) ? "Fatura sem reembolso" : "Reembolso diferente da fatura";
  const lines = purchases.flatMap((p) => p.lines);
  return purchases.every((p) => p.exact) && lines.length > 0
    ? `${newOnBill(lines)} · vence ${dayMonth(item.date)}`
    : "Diferente da planilha";
};

/** The bank's name as people say it: "Itaú" for "Itaú Personnalité". */
const bankCalled = (name: string) => institutionOf(name)?.name ?? name;

/**
 * The bill to check before Lançar: one that changes with no purchases to say why. An open one comes
 * first, since only there another value can be typed: a closed bill's total is final (engine
 * `billChecks`). The question and Outro valor are always about this same bill.
 */
const unsureOf = (item: QueueItem): BillPurchases | undefined => {
  const unsure = (item.purchases ?? []).filter((g) => !g.exact && g.change !== 0);
  return unsure.find((g) => !g.closed) ?? unsure[0];
};

const askOf = (item: QueueItem): BillAsk | null => {
  const draft = item.options[0]?.draft;
  const unsure = unsureOf(item);
  if (draft?.type !== "card" || !unsure) return null;
  const bank = bankCalled(draft.card);
  const { shared } = unsure;
  return {
    app: `app ${ofThe(bank)}`,
    bill: unsure.due === item.date ? "fatura" : `fatura de ${dayMonth(unsure.due)}`,
    // The app shows the cards of one account on one bill: that is the total to look for.
    amount: shared?.total ?? unsure.bill,
    why: shared
      ? `É o total de ${listed(shared.cards)}. ${theName(bank)} não mandou as compras que explicam a diferença: ela entra na linha ${draft.card}.`
      : `${theName(bank)} mandou esse total sem as compras que explicam a diferença.`,
  };
};

/** How many bills an option moves: with more than one, no single value sums it up. */
const billsMoved = (draft: Draft | null): number =>
  draft?.type === "card" ? draft.bills.filter((b) => b.amount !== b.was).length : 0;

/** The paybacks an option writes. */
const paybacksOf = (draft: Draft | null) =>
  draft?.type === "card" ? (draft.also ?? []).filter((a) => a.amount !== a.line.amount) : [];

/** Every payback the draft writes is one the sheet does not have yet. */
const onlyAdds = (draft: Draft): boolean => paybacksOf(draft).every((a) => a.line.amount === 0);

/** Many values in one option: bills, or paybacks when no bill moves. */
const isMany = (draft: Draft | null): boolean =>
  (billsMoved(draft) || paybacksOf(draft).length) > 1;

/** Lançar's words: the change of one bill, the value of one line, or how many bills it takes. */
const goOf = (draft: Draft | null, amount: Cents | null): QueueOptionView["go"] => {
  const moved = billsMoved(draft);
  if (moved > 1) return { text: `Lançar nas ${moved} faturas`, amount: null };
  if (isMany(draft))
    return { text: `Lançar os ${paybacksOf(draft).length} reembolsos`, amount: null };
  const empties = draft?.type === "parte" && draft.days.every((d) => d.amount === 0);
  // A bill that goes down adds nothing: "Lançar", and the lines say from what to what.
  const falls = amount !== null && amount < 0;
  return { text: "Lançar", amount: empties || falls ? null : amount };
};

/** The bank's own words, when the title or the amount do not already say them. */
const atBankOf = (
  item: QueueItem,
  title: string,
  amount: Cents | null,
): QueueItemView["atBank"] => {
  const [seen, other] = item.bank;
  // A yield is there because the bank did not list it: it has no words of the bank's.
  if (!seen || other || item.key.startsWith("mail:") || item.key.startsWith(YIELD_KEY)) return null;
  return originKey(shownName(seen.description)) === originKey(title) &&
    Math.abs(seen.amount) === amount
    ? null
    : { text: bankText(seen.description), amount: seen.amount };
};

/** The cell the item is about: the first day it writes. */
const refOf = (item: QueueItem, ledger: Ledger, cards: readonly CardConfig[]): CellRef | null => {
  const draft = item.options[0]?.draft;
  if (!draft) return null;
  const at =
    draft.type === "forecast"
      ? { date: draft.days[0], column: "diario" as const }
      : placeDraft(draft, cards).find((p) => p.target !== "economia" && p.amount !== 0);
  return (at && ledger.find((r) => r.date === at.date)?.[at.column].ref) ?? null;
};

/**
 * Why the item is there, in one plain sentence; empty when the line itself says it. No amounts: the lines carry them, and hide them
 * with the rest of the screen when values are hidden.
 */
const noteOf = (item: QueueItem): string => {
  const draft = item.options[0]?.draft;
  // Its line under the title says where it came from, and the owner's own sentence the rest.
  if (item.key.startsWith("mia:")) return "";
  switch (item.kind) {
    case "conta-propria":
      return `Dinheiro passou entre suas contas. A conta ${item.account ?? "nova"} guarda dinheiro ou é do dia a dia?`;
    case "previsto":
      if (draft?.type === "forecast" && draft.value > 0)
        return "Os dias que vêm recebem o Diário previsto.";
      return draft?.type === "forecast" && draft.days.length === 1
        ? "O dia passou: no Diário dele fica o que você gastou, não o previsto."
        : "Os dias passaram: no Diário deles fica o que você gastou, não o previsto.";
    case "cartao":
      if (draft?.type === "card" && draft.bills.every((b) => b.amount === b.was))
        return onlyAdds(draft)
          ? "A planilha tem a fatura, mas não tem o reembolso dela."
          : "O reembolso não bate com a fatura.";
      return draft?.type === "card" && draft.bills.some((b) => b.amount < b.was)
        ? "A fatura fechou com outro valor no banco."
        : "O banco já tem compras que a planilha não tem.";
    case "entrada":
      if (item.key.startsWith(YIELD_KEY))
        return "O banco não listou este rendimento: é o que o saldo tem a mais que a planilha.";
      if (draft?.type === "parte")
        return draft.days.every((d) => d.amount === 0)
          ? `A compra não é mais de ${draft.person}: a Entrada dessa parte sai da planilha.`
          : `Parte de ${draft.person} nas suas faturas: entra como Entrada no dia em que a fatura vence.`;
      if (draft?.type === "advance")
        return "Parte do reembolso da fatura chegou antes do dia: o reembolso planejado baixa junto.";
      return draft?.type === "fix" ? "Entrou um valor diferente do previsto." : "";
    case "conta":
      // A biller's e-mail (engine `MailedConta`), before any money moved.
      if (item.key.startsWith("mail:"))
        return draft?.type === "fix"
          ? "A conta chegou por e-mail com outro valor."
          : "A conta chegou por e-mail e a planilha ainda não tem.";
      return "Paga com outro valor ou em outro dia.";
    case "guardar":
      return "Você guardou dinheiro e a planilha não tem.";
    case "resgate":
      return "Você tirou da reserva e a planilha não tem.";
    default:
      return "";
  }
};

/** A day that passed with nothing spent says so, instead of "fica o que você gastou". */
const closesToNothing = (item: QueueItem, ledger: Ledger): string | null => {
  const draft = item.options[0]?.draft;
  if (draft?.type !== "forecast" || draft.value !== 0) return null;
  if (forecastLine(draft, ledger).after !== 0) return null;
  return draft.days.length === 1
    ? "Você não gastou nada nesse dia: o Diário dele fica zerado."
    : "Você não gastou nada nesses dias: o Diário deles fica zerado.";
};

/**
 * A draft in one value: how much its first bill moves, down as a minus, when the purchases say why,
 * else its new total; the payback when no bill moves; the line it writes otherwise, not one it
 * empties (a move takes the planned day to zero first).
 */
const amountOf = (
  item: QueueItem,
  cards: readonly CardConfig[],
  draft = item.options[0]?.draft,
): Cents | null => {
  if (!draft || draft.type === "forecast") return null;
  if (draft.type === "card") {
    const bill = draft.bills.find((b) => b.amount !== b.was);
    if (!bill) return paybacksOf(draft)[0]?.amount ?? null;
    const own = item.purchases?.find((p) => p.due === bill.due);
    return own?.exact ? cents(bill.amount - bill.was) : bill.amount;
  }
  const placed = placeDraft(draft, cards).filter((p) => p.target !== "economia");
  // A card purchase is worth all its parcels.
  if (draft.type === "new") return draft.amount;
  return (placed.find((p) => p.amount !== 0) ?? placed[0])?.amount ?? null;
};

/** Outro valor, for the bill the item asks about while it is open (`unsureOf`). */
const adjustOf = (
  item: QueueItem,
  ledger: Ledger,
  cards: readonly CardConfig[],
): Pick<QueueItemView, "adjust"> => {
  const draft = item.options[0]?.draft;
  if (draft?.type !== "card") return {};
  const unsure = unsureOf(item);
  const bill = unsure && !unsure.closed && draft.bills.find((b) => b.due === unsure.due);
  if (!bill) return {};
  const dueDay = cards.find((c) => normalizeName(c.name) === normalizeName(draft.card))?.dueDay;
  return {
    adjust: {
      due: bill.due,
      bank: bill.amount,
      ahead: paidAhead(ledger, draft.card, bill.due, dueDay),
    },
  };
};

export const queueView = (
  items: readonly QueueItem[],
  ledger: Ledger,
  cards: readonly CardConfig[],
  othersCards: readonly string[] = [],
): QueueItemView[] => {
  const others = new Set(othersCards.map(normalizeName));
  return items.flatMap((item) => {
    try {
      const purchases = purchasesView(item.purchases ?? []);
      const title = titleOf(item);
      const sub = subOf(item, others);
      const amount = amountOf(item, cards);
      const draft = item.options[0]?.draft;
      const ask = askOf(item);
      return [
        {
          key: item.key,
          kind: item.kind,
          date: item.date,
          title,
          sub,
          hint: hintOf(item, purchases, sub),
          brand: draft?.type === "card" ? draft.card : (item.bank[0]?.label ?? null),
          said: item.said ?? null,
          options: item.options.map((o): QueueOptionView => {
            const value = o.draft && amountOf(item, cards, o.draft);
            return {
              label: o.label,
              draft: o.draft,
              ...(o.answer ? { answer: o.answer } : {}),
              lines: o.draft ? draftLines(o.draft, ledger, cards) : [],
              name: titleOf(item, o.draft),
              amount: isMany(o.draft) ? null : value,
              go: goOf(o.draft, value),
            };
          }),
          bank: item.bank,
          atBank: atBankOf(item, title, amount),
          adjustable: item.options.some(
            (o) =>
              o.draft !== null &&
              o.draft.type !== "card" &&
              o.draft.type !== "forecast" &&
              o.draft.type !== "parte",
          ),
          origin:
            item.bank.length === 1 && item.bank[0] ? originKey(item.bank[0].description) : null,
          // The purchases, or the question, say why the bill went up better than a sentence.
          note:
            ask || purchases.some((p) => p.lines.length > 0)
              ? ""
              : (closesToNothing(item, ledger) ?? noteOf(item)),
          purchases,
          amount,
          ask,
          ref: refOf(item, ledger, cards),
          ...adjustOf(item, ledger, cards),
        },
      ];
    } catch (error) {
      // A draft the engine cannot place is a bug, not a reason to hide the rest of the queue.
      console.error("queue item skipped", item.key, error);
      return [];
    }
  });
};

/** An item set aside with Ignorar, to bring back: "Lanchonete da Esquina" over "2 out · Pix". */
export interface IgnoredItem {
  readonly key: string;
  readonly date: string;
  readonly title: string;
  readonly where: string;
  readonly brand: string | null;
}

/** The ignored items the bank still shows, as the list under a closed day draws them. */
export const ignoredView = (
  items: readonly QueueItem[],
  ledger: Ledger,
  cards: readonly CardConfig[],
  othersCards: readonly string[] = [],
): IgnoredItem[] =>
  items.flatMap((item) => {
    const view = queueView([item], ledger, cards, othersCards)[0];
    if (!view) return [];
    const type = item.options[0]?.draft?.type;
    const { what, when } = kindAndDay(item);
    return [
      {
        key: view.key,
        date: view.date,
        title: view.title,
        where: type === "card" || type === "forecast" ? view.sub : `${capital(when)} · ${what}`,
        brand: view.brand,
      },
    ];
  });

const capital = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

/** Yesterday's Saldo against the bank, as the Worker sends it. */
export interface SaldoRead extends SaldoCheck {
  /** The banks compared, as linked in Ajustes; absent from a copy that predates it. */
  readonly banks?: readonly string[];
  /** The owner set this very difference aside with Ignorar. */
  readonly ignored?: boolean;
}

/** "Saldo do Nubank", the last thing Para lançar asks, and the entry that would close it. */
export interface SaldoView extends SaldoRead {
  /** What Ignorar keeps: this difference, until it changes. */
  readonly key: string;
  readonly title: string;
  /** "No fim de 4 out". */
  readonly sub: string;
  /** The bank whose mark it wears; null when it sums up more than one. */
  readonly brand: string | null;
  /**
   * Launches the difference on that day, as Entrada or Saída; the owner names it. None when the
   * difference is only planned lines the bank has not moved yet (launching it would count them
   * twice), and when the owner set it aside.
   */
  readonly draft: Draft | null;
}

/** An ignored Saldo's key: the difference itself, so a new one asks again. */
export const SALDO_KEY = "saldo:";
export const saldoKey = (diff: Cents): string => `${SALDO_KEY}${diff}`;

const saldoTitle = (banks: readonly string[]) =>
  banks.length === 1 && banks[0] ? `Saldo ${ofThe(bankCalled(banks[0]))}` : "Saldo no banco";

/**
 * Para lançar says "Dia fechado": nothing left to launch, and the Saldo bate with the bank, only
 * waits on lines the bank has not moved yet, or was set aside. The day it says so counts in the
 * streak.
 */
export const allLaunched = (
  queue: readonly unknown[] | null | undefined,
  saldo: SaldoRead | null | undefined,
): boolean => queue?.length === 0 && saldoView(saldo)?.draft === null;

export const saldoView = (s: SaldoRead | null | undefined): SaldoView | null => {
  if (!s) return null;
  // A projection kept from before the bank's late lines were named has none.
  const waiting = s.waiting ?? [];
  const banks = s.banks ?? [];
  return {
    ...s,
    waiting,
    launching: s.launching ?? cents(0),
    key: saldoKey(s.diff),
    title: saldoTitle(banks),
    sub: `No fim de ${dayMonth(s.date)}`,
    brand: banks.length === 1 ? (banks[0] ?? null) : null,
    draft:
      s.diff === 0 || waiting.length > 0 || s.ignored
        ? null
        : {
            type: "new",
            kind: s.diff > 0 ? "entrada" : "saida",
            amount: cents(Math.abs(s.diff)),
            date: s.date,
            description: "Diferença do banco",
          },
  };
};

/** An ignored difference, in the same list as the ignored items. */
export const ignoredSaldo = (s: SaldoRead | null): IgnoredItem[] => {
  const view = s?.ignored ? saldoView(s) : null;
  return view
    ? [{ key: view.key, date: view.date, title: view.title, where: view.sub, brand: view.brand }]
    : [];
};

/** One cell a launch wrote, as the journal (`entry_op`) keeps it. */
export interface LaunchedOp {
  readonly entryId: string;
  readonly part: number;
  /** When it was written, ISO. */
  readonly createdAt: string;
  readonly state: "writing" | "done" | "failed" | "undone";
  readonly date: LocalDate;
  readonly column: Placement["column"];
  readonly target: string;
  readonly amount: Cents;
  readonly description: string;
  /** What the write left in the cell: Desfazer puts back the cell from before only while it is so. */
  readonly after: { readonly total: Cents; readonly items: readonly NoteItem[] };
}

/**
 * "Lançados hoje": each launch of today that is still in the sheet, so it can be undone after the
 * toast is gone. Drawn as "Cartão Azul · R$ 3.259,11" over "12 nov · Saída".
 */
export interface LaunchedView {
  readonly entryId: string;
  /** The first line written, in the sheet's words. */
  readonly title: string;
  readonly amount: Cents;
  /** Where it went: "12 nov · Saída", and "e mais 1 linha" when the launch wrote more. */
  readonly where: string;
  /** A cell no longer holds what Neko wrote (the owner or another launch changed it): no Desfazer. */
  readonly changed: boolean;
  /**
   * The launch that came last in a cell of this one, which Desfazer has to take first; null when
   * nothing did, or when the owner changed the cell and only the sheet can undo it.
   */
  readonly undoFirst: { readonly title: string; readonly amount: Cents } | null;
  /** The bank it came from, or the card it went to; null by hand and from Mia. */
  readonly brand: string | null;
  readonly ref: CellRef | null;
}

/** Whether a cell still is what a write left in it, line by line. */
const isAsLeft = (cell: CellValue | undefined, { total, items }: LaunchedOp["after"]) =>
  cell !== undefined &&
  cell.amount === total &&
  cell.unparsed.length === 0 &&
  cell.items.length === items.length &&
  cell.items.every((i, n) => {
    const left = items[n];
    return (
      i.amount === left?.amount && i.section === left.section && i.description === left.description
    );
  });

/** The cell an op wrote: a column of a day, or its month in the Economia tab. */
const cellOf = (o: LaunchedOp) =>
  o.target === "economia" ? `economia ${o.date.slice(0, 7)}` : `${o.date} ${o.column}`;

const isForecastOp = (o: LaunchedOp) =>
  o.column === "diario" && o.target === "line" && o.description === FORECAST;

/**
 * Today's launches, the newest first. The Diário previsto stays out: it has its own Desfazer in
 * Ajustes, and its days are no line to name.
 */
export const launchedView = (
  ops: readonly LaunchedOp[],
  ledger: Ledger,
  today: LocalDate,
  /** The bank behind each launch, by entry. */
  brands: ReadonlyMap<string, string> = new Map(),
): LaunchedView[] => {
  const entries = new Map<string, LaunchedOp[]>();
  for (const o of ops) entries.set(o.entryId, [...(entries.get(o.entryId) ?? []), o]);
  // The last launch in each cell: the ones before it wait for its Desfazer.
  const last = new Map<string, LaunchedOp>();
  for (const o of ops)
    if (o.state === "done" && (last.get(cellOf(o))?.createdAt ?? "") <= o.createdAt)
      last.set(cellOf(o), o);
  const views = new Map<string, LaunchedView>();
  return [...entries.values()]
    .filter(
      (parts) =>
        parts.every((o) => o.state === "done") &&
        !parts.every(isForecastOp) &&
        parts.some((o) => todayIn(new Date(o.createdAt)) === today),
    )
    .toSorted((a, b) => (b[0]?.createdAt ?? "").localeCompare(a[0]?.createdAt ?? ""))
    .flatMap((parts) => {
      const lines = parts
        .filter((o) => o.target !== "economia")
        .toSorted((a, b) => a.part - b.part);
      // The line it wrote, not one it took away (a move empties the old day first).
      const first = lines.find((o) => o.amount !== 0) ?? lines[0];
      if (!first) return [];
      const more = lines.length - 1;
      const later = parts
        .map((o) => last.get(cellOf(o)) ?? o)
        .filter((o) => o.entryId !== first.entryId)
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((o) => views.get(o.entryId));
      // Newest first, so what came later is already told; what is not in the list (the Diário
      // previsto) or was changed itself leaves only the sheet.
      const owner =
        later.some((v) => v === undefined || (v.changed && v.undoFirst === null)) ||
        // A day the sheet no longer has counts as changed: Desfazer would find nothing to restore.
        lines.some((o) => {
          const row = ledger.find((r) => r.date === o.date);
          return !isAsLeft(row?.[o.column], (last.get(cellOf(o)) ?? o).after);
        });
      const [before] = owner ? [] : later;
      const view: LaunchedView = {
        entryId: first.entryId,
        title:
          first.target === "card" ? billTitle(first.description) : shownName(first.description),
        amount: first.amount,
        where: `${dayMonth(first.date)} · ${COLUMN[first.column]}${more > 0 ? ` e mais ${more} ${more === 1 ? "linha" : "linhas"}` : ""}`,
        changed: owner || before !== undefined,
        undoFirst: before ? { title: before.title, amount: before.amount } : null,
        brand: first.target === "card" ? first.description : (brands.get(first.entryId) ?? null),
        ref: ledger.find((r) => r.date === first.date)?.[first.column].ref ?? null,
      };
      views.set(view.entryId, view);
      return [view];
    });
};
