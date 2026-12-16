import {
  type BillPurchases,
  type CardConfig,
  type Cents,
  cents,
  type Draft,
  dropsForecast,
  FORECAST,
  forecastIn,
  isFreeDiario,
  isOnlyForecast,
  type Ledger,
  type LocalDate,
  normalizeName,
  originKey,
  type Placement,
  paidAhead,
  placeDraft,
  type QueueItem,
  type QueueKind,
  type SaldoCheck,
  todayIn,
} from "@neko/engine";

/**
 * Para lançar, ready to draw (specs/005-lancamentos): each item in the sheet's own words, with
 * what each cell holds before and after. The web and the Android app only show these strings.
 */

export interface QueueOptionView {
  readonly label: string;
  /** Sent back as is to preview and launch; null for a question with no write. */
  readonly draft: Draft | null;
  readonly answer?: "guardado" | "corrente";
  /** One per cell, drawn as "Diário de 15/10: R$ 0,00 → R$ 18,90". Empty for a question. */
  readonly lines: readonly QueueLine[];
}

/**
 * One line of the sheet a launch changes, drawn as "12 nov · Saída · Cartão Azul: R$ 1.210,40 →
 * R$ 1.302,55". `cell` is the whole cell when it holds more than this line, so the day's total
 * shows too.
 */
export interface QueueLine {
  readonly label: string;
  /** A line that changes value, a new line, or the month's Economia (a signed change). */
  readonly change: "edit" | "new" | "economia";
  /** Null for a new line, and for the Economia tab, which Neko does not read: `after` is then the change, signed. */
  readonly before: Cents | null;
  readonly after: Cents;
  /** How much an edited line goes up or down; null for new lines and the Economia. */
  readonly diff: Cents | null;
  readonly cell: {
    readonly label: string;
    readonly before: Cents;
    readonly after: Cents;
    /** The cell's day, so a lone cell's toggle can say "Ver o dia na planilha". */
    readonly date: LocalDate;
  } | null;
  /** Why a card's payback moves, on a line of its own under it: "Reembolso igual ao total da fatura". */
  readonly note?: string;
}

export interface QueueItemView {
  readonly key: string;
  readonly kind: QueueKind;
  readonly date: LocalDate;
  /** What the item is about, in the sheet's words: "Padaria", "Salário", "Inter". */
  readonly title: string;
  readonly options: readonly QueueOptionView[];
  /** What the bank showed, behind a tap. */
  readonly bank: QueueItem["bank"];
  /** Value, day and name can be changed before launching. */
  readonly adjustable: boolean;
  /** The bank text behind a single movement, normalized: launched as savings, it is remembered. */
  readonly origin: string | null;
  /** Why the item is there, in one plain sentence, without amounts. */
  readonly note: string;
  /** For a card bill: how each bill moves and the purchases behind it (engine `BillPurchases`). */
  readonly purchases: readonly PurchasesView[];
  /**
   * The value the item writes, beside its name in the list of items and in "Lançado: …": the bill
   * for a card, the line otherwise. Null for a question and for the Diário previsto.
   */
  readonly amount: Cents | null;
  /**
   * Outro valor, on a card bill the bank's purchases don't explain: `due` takes the value typed
   * in place of the bank's `bank`, and its payback follows, less `ahead` (engine `paidAhead`).
   * The Worker rebuilds the draft from its own read (engine `adjustCardDraft`).
   */
  readonly adjust?: { readonly due: LocalDate; readonly bank: Cents; readonly ahead: Cents };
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
  /** Purchases (above zero) and refunds (below) among the lines. */
  readonly buys: number;
  readonly refunds: number;
  /** The first and the last day among the lines. */
  readonly from: LocalDate | null;
  readonly to: LocalDate | null;
}

/** Purchases in sight on a bill item, across its bills; past them, one row per bill. */
const PURCHASES_SHOWN = 3;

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

/**
 * The Diário previsto of many days, as one line: "17 out · Diário: R$ 45,00 → R$ 0,00", or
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
  const [only] = draft.days;
  return {
    label:
      draft.days.length === 1 && only
        ? `${dayMonth(only)} · Diário`
        : `Diário de ${draft.days.length} dias`,
    change: "edit",
    before: cents(before),
    after: cents(after),
    diff: cents(after - before),
    cell: null,
  };
};

/** Each line a draft changes, with its value now and after, in date order; Economia last. */
export const draftLines = (
  draft: Draft,
  ledger: Ledger,
  cards: readonly CardConfig[],
): QueueLine[] => {
  if (draft.type === "forecast") return [forecastLine(draft, ledger)];
  const placements = placeDraft(draft, cards).sort(
    (a, b) =>
      Number(a.target === "economia") - Number(b.target === "economia") ||
      a.date.localeCompare(b.date),
  );
  // What the whole cell holds before and after, when the line is not all of it.
  const cells = new Map<string, { before: Cents; delta: number }>();
  for (const p of placements) {
    if (p.target === "economia") continue;
    const key = `${p.date}|${p.column}`;
    const row = ledger.find((r) => r.date === p.date);
    const cell = cells.get(key) ?? { before: row?.[p.column].amount ?? (0 as Cents), delta: 0 };
    cell.delta += p.amount - (p.was ?? 0);
    // Real spending on a day with the Diário previsto takes the forecast off (see the writer).
    if (dropsForecast(p) && row) cell.delta -= forecastIn(row.diario);
    cells.set(key, cell);
  }
  const shown = new Set<string>();
  return placements.map((p): QueueLine => {
    if (p.target === "economia")
      return {
        label: `Economia de ${MONTHS[Number(p.date.slice(5, 7)) - 1]}`,
        change: "economia",
        before: null,
        after: cents(p.column === "entrada" ? -p.amount : p.amount),
        diff: null,
        cell: null,
      };
    const key = `${p.date}|${p.column}`;
    const cell = cells.get(key);
    const before = p.was ?? null;
    const own = before ?? 0;
    // The cell once per day and column, and only when something else is in it too.
    const whole =
      cell && !shown.has(key) && (cell.before !== own || cell.before + cell.delta !== p.amount)
        ? {
            // The day's cell is named by its date: two placements on two days read apart.
            label: `Total ${p.column === "diario" ? "do" : "da"} ${COLUMN[p.column]} em ${dayMonth(p.date)}`,
            before: cell.before,
            after: cents(cell.before + cell.delta),
            date: p.date,
          }
        : null;
    shown.add(key);
    // A card's Entrada is the payback, which follows the whole bill less what already came back.
    const bill =
      draft.type === "card" && p.column === "entrada"
        ? draft.bills.find((b) => b.due === p.date)
        : undefined;
    return {
      label: `${dayMonth(p.date)} · ${COLUMN[p.column]} · ${p.description}`,
      change: before === null ? "new" : "edit",
      before,
      after: p.amount,
      diff: before === null ? null : cents(p.amount - before),
      cell: whole,
      ...(bill
        ? {
            note:
              p.amount === bill.amount
                ? "Reembolso igual ao total da fatura"
                : "Reembolso: fatura menos o que já voltou",
          }
        : {}),
    };
  });
};

const titleOf = (item: QueueItem): string => {
  const draft = item.options[0]?.draft;
  if (!draft) return item.account ? `Conta ${item.account}` : "Conta nova sua";
  if (draft.type === "forecast")
    return draft.value > 0
      ? "Diário previsto"
      : draft.days.length === 1
        ? "Fechar o dia"
        : "Fechar os dias";
  if (draft.type === "card") return `Fatura ${draft.card}`;
  if (draft.type === "fix") return draft.line.description;
  return draft.description;
};

/**
 * Why the item is there, in one plain sentence; empty when the line itself says it. No amounts: the lines carry them, and hide them
 * with the rest of the screen when values are hidden.
 */
const noteOf = (item: QueueItem): string => {
  const draft = item.options[0]?.draft;
  // Proposed by Mia from what the owner told her (engine `MiaProposal`), not seen at the bank.
  if (item.key.startsWith("mia:")) return "Veio da sua conversa com a Mia.";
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
        return "O reembolso não bate com a fatura.";
      return draft?.type === "card" && draft.bills.some((b) => b.amount < b.was)
        ? "A fatura fechou com outro valor no banco."
        : "O banco já tem compras que a planilha não tem.";
    case "entrada":
      if (draft?.type === "parte")
        return draft.days.every((d) => d.amount === 0)
          ? `A compra não é mais de ${draft.person}: a Entrada dessa parte sai da planilha.`
          : `Parte de ${draft.person} nas suas faturas: entra como Entrada no dia em que a fatura vence.`;
      if (draft?.type === "advance")
        return "Parte do reembolso da fatura chegou antes do dia: o reembolso planejado baixa junto.";
      return draft?.type === "fix"
        ? "Entrou um valor diferente do previsto."
        : // The box under it says "Linha nova na planilha" and the line says Entrada: nothing to add.
          "";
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
      // A purchase the sheet lacks: the box says "Linha nova na planilha", so no sentence repeats it.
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

/** "3 out · Diário · Padaria" under the title "Padaria" reads "3 out · Diário". */
const untitled = (lines: QueueLine[], title: string): QueueLine[] =>
  lines.map((l) =>
    l.label.endsWith(` · ${title}`) ? { ...l, label: l.label.slice(0, -` · ${title}`.length) } : l,
  );

/** What the item writes, in one value: the first bill of a card, else the first line of the sheet. */
const amountOf = (item: QueueItem, ledger: Ledger, cards: readonly CardConfig[]): Cents | null => {
  const draft = item.options[0]?.draft;
  if (!draft || draft.type === "forecast") return null;
  if (draft.type === "card") return draft.bills[0]?.amount ?? null;
  // The line it writes, not one it empties (a move takes the planned day to zero first).
  const lines = draftLines(draft, ledger, cards).filter((l) => l.change !== "economia");
  return (lines.find((l) => l.after !== 0) ?? lines[0])?.after ?? null;
};

/**
 * Outro valor, for the first bill whose purchases don't add up to what the bank shows, while it is
 * open: a closed bill's total is final (engine `billChecks`), so a value typed over it never holds.
 */
const adjustOf = (
  item: QueueItem,
  ledger: Ledger,
  cards: readonly CardConfig[],
): Pick<QueueItemView, "adjust"> => {
  const draft = item.options[0]?.draft;
  if (draft?.type !== "card") return {};
  // The first open bill the bank's purchases don't explain: a closed one's total is final.
  const unsure = (item.purchases ?? []).find((g) => !g.exact && g.lines.length > 0 && !g.closed);
  const bill = unsure && draft.bills.find((b) => b.due === unsure.due);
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
): QueueItemView[] =>
  items.flatMap((item) => {
    try {
      const purchases = purchasesView(item.purchases ?? []);
      return [
        {
          key: item.key,
          kind: item.kind,
          date: item.date,
          title: titleOf(item),
          options: item.options.map((o) => ({
            label: o.label,
            draft: o.draft,
            ...(o.answer ? { answer: o.answer } : {}),
            lines: o.draft ? untitled(draftLines(o.draft, ledger, cards), titleOf(item)) : [],
          })),
          bank: item.bank,
          adjustable: item.options.some(
            (o) =>
              o.draft !== null &&
              o.draft.type !== "card" &&
              o.draft.type !== "forecast" &&
              o.draft.type !== "parte",
          ),
          origin:
            item.bank.length === 1 && item.bank[0] ? originKey(item.bank[0].description) : null,
          // The purchases say why the bill went up better than a sentence.
          note: purchases.some((p) => p.lines.length > 0)
            ? ""
            : (closesToNothing(item, ledger) ?? noteOf(item)),
          purchases,
          amount: amountOf(item, ledger, cards),
          ...adjustOf(item, ledger, cards),
        },
      ];
    } catch (error) {
      // A draft the engine cannot place is a bug, not a reason to hide the rest of the queue.
      console.error("queue item skipped", item.key, error);
      return [];
    }
  });

/** "Saldo bate", and the entry that would close the difference. */
export interface SaldoView extends SaldoCheck {
  /**
   * Launches the difference on that day, as Entrada or Saída; the owner names it. None when the
   * difference is only planned lines the bank has not moved yet: launching it would count them twice.
   */
  readonly draft: Draft | null;
}

/**
 * Para lançar says "Tudo lançado": nothing left to launch, and the Saldo bate with the bank or
 * only waits on lines the bank has not moved yet. The day it says so counts in the streak.
 */
export const allLaunched = (
  queue: readonly unknown[] | null | undefined,
  saldo: SaldoCheck | null | undefined,
): boolean => queue?.length === 0 && saldoView(saldo)?.draft === null;

export const saldoView = (s: SaldoCheck | null | undefined): SaldoView | null => {
  if (!s) return null;
  // A projection kept from before the bank's late lines were named has none.
  const waiting = s.waiting ?? [];
  return {
    ...s,
    waiting,
    draft:
      s.diff === 0 || waiting.length > 0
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
  /** The cell's whole value right after the write. */
  readonly afterTotal: Cents;
}

/**
 * "3 lançados hoje", under Para lançar: each launch of today that is still in the sheet, so it
 * can be undone after the toast is gone. Drawn as "Cartão Azul  R$ 3.259,11" over "12 nov · Saída".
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
}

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
): LaunchedView[] => {
  const entries = new Map<string, LaunchedOp[]>();
  for (const o of ops) entries.set(o.entryId, [...(entries.get(o.entryId) ?? []), o]);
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
      return [
        {
          entryId: first.entryId,
          title: first.description,
          amount: first.amount,
          where: `${dayMonth(first.date)} · ${COLUMN[first.column]}${more > 0 ? ` e mais ${more} ${more === 1 ? "linha" : "linhas"}` : ""}`,
          // A day the sheet no longer has counts as changed: Desfazer would find nothing to restore.
          changed: lines.some((o) => {
            const row = ledger.find((r) => r.date === o.date);
            return row === undefined || row[o.column].amount !== o.afterTotal;
          }),
        },
      ];
    });
};
