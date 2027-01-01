import {
  type BankCardLine,
  type BankMovement,
  billChecks,
  type ClosedBill,
  isAutoInvest,
  isBillPayment,
  isReserveMove,
  isYield,
  linesBehind,
  MATCH_DAYS,
  matchMovements,
  OPEN_BILL_MIN,
  originKey,
  originOf,
  PARCEL_ROUNDING,
  party,
  type SheetLine,
  withFutureParcels,
} from "./bank.ts";
import { type CardConfig, cycleForDueMonth, normalizeName } from "./cards.ts";
import { addDays, clampedDay, diffDays, type LocalDate, parts } from "./date.ts";
import {
  EntryError,
  type EntryInput,
  type EntryKind,
  type Placement,
  placeEntry,
  withEconomia,
} from "./entries.ts";
import { dropsForecast, isFreeDiario } from "./forecast.ts";
import { type Column, forecastIn, type Ledger, type NoteItem } from "./ledger.ts";
import { add, type Cents, cents, sub, ZERO } from "./money.ts";
import { latePaybackName, markOf, type OwnerMark, partOf, paybackPerson } from "./owners.ts";
import { findReimbursed } from "./projection.ts";

/**
 * "Para lançar" (specs/005-lancamentos, Fase 2): what the bank showed and the sheet does not have
 * yet, already as the method writes it. Nothing here writes: each item only proposes, and the
 * owner launches, adjusts or ignores it. What is already planned in the sheet is corrected, not
 * repeated, and when it is not clear which line a movement stands for, the owner chooses.
 */

/** One line already in the sheet, as a change to it names it. */
export interface LineRef {
  readonly date: LocalDate;
  readonly column: Column;
  readonly section: string | null;
  readonly description: string;
  readonly amount: Cents;
}

/**
 * What launching does, in a form the owner can adjust (value, day, name) and the server can turn
 * back into placements, so the app never sends cells.
 * - `new`: a new entry, as typed by hand (`placeEntry`).
 * - `fix`: a line already planned gets the bank's value and day; with `also`, other lines change
 *   with it (the reimbursement of a card someone else pays).
 * - `card`: one card's bills set to the bank's totals; `also`, the payback of each one when someone
 *   else pays the card. A payback line worth 0 is one the sheet does not have yet (`Placement.was`).
 * - `forecast`: the Diário previsto of these days becomes `value` (0 takes it away). Days whose
 *   Diário the owner wrote are left as they are.
 * - `advance`: part of a planned payback came early (see the Draft).
 * - `parte`: someone else's part of purchases on the owner's cards (see the Draft).
 */
export type Draft =
  | ({ readonly type: "new" } & EntryInput)
  | {
      readonly type: "fix";
      readonly line: LineRef;
      readonly amount: Cents;
      readonly date: LocalDate;
      readonly description: string;
    }
  | {
      readonly type: "card";
      readonly card: string;
      readonly bills: readonly {
        readonly due: LocalDate;
        readonly was: Cents;
        readonly amount: Cents;
      }[];
      readonly also?: readonly { readonly line: LineRef; readonly amount: Cents }[];
    }
  | {
      readonly type: "forecast";
      readonly value: Cents;
      readonly days: readonly LocalDate[];
    }
  | {
      /**
       * Money someone sends ahead of the planned payback of the card they use: an Entrada named
       * after the card on its day, and `payback` goes down by as much (never below zero).
       */
      readonly type: "advance";
      readonly amount: Cents;
      readonly date: LocalDate;
      readonly description: string;
      readonly payback: LineRef;
    }
  | {
      /**
       * Someone else's part of a purchase on the owner's card (Faturas › De quem é), planned as the
       * method plans what will be paid back: an Entrada of theirs on each bill's due day, named
       * after the store and the person. A day with `line` changes one already planned (0 takes it
       * away, once the purchase is no longer theirs).
       */
      readonly type: "parte";
      readonly person: string;
      readonly description: string;
      readonly days: readonly {
        readonly date: LocalDate;
        readonly amount: Cents;
        readonly line?: LineRef;
      }[];
    };

/** A draft that becomes a few cell changes; the Diário previsto has its own writer. */
export type CellDraft = Exclude<Draft, { type: "forecast" }>;

export type QueueKind =
  | "entrada"
  | "diario"
  | "conta"
  | "cartao"
  | "guardar"
  | "resgate"
  | "conta-propria"
  | "previsto";

export interface QueueOption {
  /** Empty for the only option; otherwise what this choice means, in the owner's words. */
  readonly label: string;
  readonly draft: Draft | null;
  /** For `conta-propria`: the answer to "where does this money go". */
  readonly answer?: "guardado" | "corrente";
}

export interface QueueItem {
  /** Stable across days, so an item ignored or launched does not come back. */
  readonly key: string;
  readonly kind: QueueKind;
  readonly date: LocalDate;
  /** What the bank showed, behind a tap; `label` is the bank's name, as linked in Ajustes. */
  readonly bank: readonly {
    readonly date: LocalDate;
    readonly amount: Cents;
    readonly description: string;
    readonly label?: string;
  }[];
  /** The first is what Lançar does; more than one means the owner chooses. */
  readonly options: readonly QueueOption[];
  /** For `conta-propria`: the name of the account asked about. */
  readonly account?: string;
  /** For a card: the bank's lines behind each bill that changes (`BillPurchases`). */
  readonly purchases?: readonly BillPurchases[];
  /** For what Mia proposed: the owner's own sentence, when she passed it on. */
  readonly said?: string;
}

/**
 * Why a bill changes, as the bank shows it: the lines that add up to the change (`exact`), newest
 * first, or, when none do, the newest on the bill. A parcel already shown on an earlier bill of
 * the same item is left out, so a new purchase in ten parcels reads once. When `exact`, the lines,
 * the parcels left out and the bank's rounding add up to the change, to the cent.
 */
export interface BillPurchases {
  readonly due: LocalDate;
  readonly exact: boolean;
  /** The bill's new value, as the bank shows it: what to check in the bank's app. */
  readonly bill: Cents;
  /** How much the bill goes up (or down, below zero): its new value less the sheet's. */
  readonly change: Cents;
  /** What the lines add up to. */
  readonly total: Cents;
  /** When `exact`: the parcels behind the change already shown on an earlier bill of the item. */
  readonly repeated: Cents;
  /** When `exact`: what the bank's parcel rounding took off or put on (`PARCEL_ROUNDING` at most). */
  readonly rounding: Cents;
  readonly lines: readonly BankCardLine[];
  /** The bank closed the bill: its total is final, so no other value is offered for it. */
  readonly closed: boolean;
  /** A closed bill of several cards: the bank's app shows one bill, with this total for them all. */
  readonly shared?: { readonly cards: readonly string[]; readonly total: Cents };
}

/** When no lines add up to a rise, this many of the newest stand in for them. */
const NEWEST_SHOWN = 3;

const newestOf = (lines: readonly BankCardLine[]): BankCardLine[] =>
  lines
    .filter((l) => l.date)
    .toSorted((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
    .slice(0, NEWEST_SHOWN);

export interface QueueInput {
  readonly ledger: Ledger;
  readonly cards: readonly CardConfig[];
  readonly today: LocalDate;
  /** Movements older than this are history, not something to launch today. */
  readonly since: LocalDate;
  readonly movements: readonly BankMovement[];
  readonly lines: readonly BankCardLine[];
  readonly closed: readonly ClosedBill[];
  /** Cards someone else pays; their bill may move a planned reimbursement too. */
  readonly othersCards: readonly string[];
  /** Linked accounts and what the owner said each one is; unanswered ones are asked once. */
  readonly accounts: readonly {
    readonly id: string;
    readonly label: string;
    readonly use: "guardado" | "corrente" | null;
  }[];
  /** Origins (normalized bank text) the owner launched as savings before. */
  readonly savedOrigins: ReadonlySet<string>;
  /** Keys already launched or ignored. */
  readonly decided: ReadonlySet<string>;
  /** The ignored ones: on an open card bill, what the bank had above the sheet then stays out. */
  readonly ignored?: ReadonlySet<string>;
  /** The Diário previsto, when the owner turned it on: its value per day. */
  readonly forecast?: Cents | null;
  /** Bills that came by e-mail before they are paid. */
  readonly mailed?: readonly MailedConta[];
  /** What Mia proposed in a conversation, still waiting for Lançar or Ignorar. */
  readonly proposals?: readonly MiaProposal[];
  /** Purchases on the owner's cards marked as someone else's: their part is planned as an Entrada. */
  readonly owners?: readonly OwnerMark[];
  /**
   * People with no certain day to pay (Faturas › a person › "Quando o Pix cair"), and their cards:
   * their part is not planned; it goes in as the Entrada their Pix becomes.
   */
  readonly onArrival?: readonly string[];
  /** Yields the bank paid without listing them (yields.ts): no movement, so none pairs with a line. */
  readonly yields?: readonly BankMovement[];
}

/** The key of a yield the bank did not list: `rend:<account>:<day>:<value>`. */
export const YIELD_KEY = "rend:";

/** The key of a movement the bank listed: `mov:<id>`. */
export const movKey = (m: BankMovement): string =>
  `mov:${m.id ?? `${m.account}|${m.date}|${m.amount}|${m.description}`}`;

/**
 * An entry Mia proposed when the owner told her about it (Mia 2): as typed by hand, so Lançar
 * does what the form would. She never writes; it waits here like what the bank brings.
 */
export interface MiaProposal {
  readonly id: string;
  readonly entry: EntryInput;
  /** What the owner told her, in the owner's words; none on proposals from before it was kept. */
  readonly said?: string;
}

/** A proposal's key in Para lançar. */
const MIA = "mia:";

/** The line a proposal makes, as Para lançar names the kinds of item. */
const PROPOSAL_KIND: Record<EntryInput["kind"], QueueKind> = {
  entrada: "entrada",
  diario: "diario",
  conta: "conta",
  saida: "conta",
  investimento: "conta",
  reserva: "guardar",
  resgate: "resgate",
  cartao: "cartao",
};

/** A bill the biller e-mailed (light, phone): its value and due day, known before it is paid. */
export interface MailedConta {
  /** Who sent it, as its e-mail names it: what the bank or the sheet also call it. */
  readonly biller: string;
  readonly due: LocalDate;
  readonly total: Cents;
  /** The day the e-mail came: a payment to the biller from then on is this bill's. */
  readonly arrived: LocalDate;
}

/** How close a planned line's value must be for a movement to stand for it: a quarter. */
const NEAR_SHARE = 0.25;
/** Looser when the sheet already calls this origin by the planned line's name: half. */
const NAMED_SHARE = 0.5;
/**
 * How late a payment may come for a line planned under the payee's name: a class planned on
 * payday and paid by Pix the next week. Past half a month it is more likely the next one.
 */
const LATE_NAMED_DAYS = 15;
/** How long after its due day a payback someone still owes is what their Pix pays first. */
const LATE_PAYBACK_DAYS = 31;

/** A name fit for a note line: one line, no leading "R$", not too long. */
const lineName = (description: string): string => {
  const name = description
    .replace(/\s+/g, " ")
    .replace(/^r\$\s*/i, "")
    .trim()
    .slice(0, 40)
    .trim();
  return name === "" ? "Banco" : name;
};

/**
 * A store's short name for a payback line, as the owner writes one ("Graphisoft Lia"): the bank's
 * first word, and the second when it says more than a city or a "da" ("Pizzaria Forno").
 */
const shortStore = (description: string): string => {
  const words = description
    .replace(/^\s*[a-z]{2,6}\s*\*\s*/i, "")
    .replace(/\s*(parc(ela)?\.?\s*)?\d{1,2}\s*\/\s*\d{1,2}\s*$/i, "")
    .replace(/[^\p{L}\s]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  const kept = words.length === 2 && (words[1]?.length ?? 0) <= 3 ? words.slice(0, 1) : words;
  const name = kept.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
  return name === "" ? "Compra" : name;
};

const isCardSection = (s: string | null) =>
  s === "cartoes" || s === "cartao" || s === "faturas" || s === "fatura";

const near = (a: number, b: number, share = NEAR_SHARE) =>
  Math.abs(a - b) <= share * Math.max(Math.abs(a), Math.abs(b));

/** Whether two names share a word of three letters or more: "Vivo" and "Fatura Vivo" do. */
const sharesWord = (a: string, b: string) => {
  const words = new Set(
    originKey(a)
      .split(" ")
      .filter((w) => w.length >= 3),
  );
  return originKey(b)
    .split(" ")
    .some((w) => w.length >= 3 && words.has(w));
};

/** An Entrada line of a day's note, as a change to it names it. */
const refOf = (date: LocalDate, i: NoteItem): LineRef => ({
  date,
  column: "entrada",
  section: i.section,
  description: i.description,
  amount: cents(Math.abs(i.amount)),
});

const ref = (l: SheetLine): LineRef => ({
  date: l.date,
  column: l.column,
  section: l.section,
  description: l.description,
  amount: cents(Math.abs(l.amount)),
});

/** Turns what launching does into cell changes; the server calls this, never the app. */
export const placeDraft = (draft: CellDraft, cards: readonly CardConfig[]): Placement[] => {
  if (draft.type === "new") return placeEntry(draft, cards);
  if (draft.type === "card")
    return withEconomia([
      ...draft.bills
        .filter((b) => b.amount !== b.was)
        .map(
          (b): Placement => ({
            date: b.due,
            column: "saida",
            section: "cartoes",
            description: draft.card,
            target: "card",
            was: b.was,
            amount: b.amount,
          }),
        ),
      // A payback already at its value stays as it is (Outro valor may land on it).
      ...(draft.also ?? [])
        .filter((a) => a.amount !== a.line.amount)
        .map((a) => lineChange(a.line, a.amount)),
    ]);
  if (draft.type === "parte")
    return withEconomia(
      draft.days.map(
        (d): Placement =>
          d.line
            ? lineChange(d.line, d.amount)
            : {
                date: d.date,
                column: "entrada",
                section: null,
                description: draft.description.replace(/\s+/g, " ").trim(),
                target: "line",
                amount: d.amount,
              },
      ),
    );
  if (draft.type === "advance")
    return withEconomia([
      {
        date: draft.date,
        column: "entrada",
        section: draft.payback.section,
        description: draft.description.replace(/\s+/g, " ").trim(),
        target: "line",
        amount: draft.amount,
      },
      lineChange(draft.payback, cents(Math.max(0, draft.payback.amount - draft.amount))),
    ]);
  const { line } = draft;
  const description = draft.description.replace(/\s+/g, " ").trim();
  if (draft.date === line.date) {
    const change = lineChange(line, draft.amount);
    const renamed = normalizeName(description) !== normalizeName(line.description);
    return withEconomia([renamed ? { ...change, rename: description } : change]);
  }
  // A new day: the old line goes, the new one comes, in one entry.
  return withEconomia([
    lineChange(line, ZERO),
    {
      date: draft.date,
      column: line.column,
      section: line.section,
      description,
      target: "line",
      amount: draft.amount,
    },
  ]);
};

const lineChange = (line: LineRef, amount: Cents): Placement => ({
  date: line.date,
  column: line.column,
  section: line.section,
  description: line.description,
  target: "line",
  was: line.amount,
  amount,
});

/** What the method does with a movement nobody planned: Entrada, Diário, or savings. */
const newDraft = (m: BankMovement, kind: EntryKind, description: string): Draft => ({
  type: "new",
  kind,
  amount: cents(Math.abs(m.amount)),
  date: m.date,
  description,
});

/** A card item's key: the card (normalized) and each bill it moves, from the sheet's value to its. */
const cardKey = (
  card: string,
  bills: readonly { readonly due: LocalDate; readonly was: Cents; readonly amount: Cents }[],
) => `card:${normalizeName(card)}:${bills.map((b) => `${b.due}=${b.was}>${b.amount}`).join(",")}`;

const CARD_KEY = /^card:(.+?):(\d{4}-\d{2}-\d{2}=-?\d+>-?\d+(?:,\d{4}-\d{2}-\d{2}=-?\d+>-?\d+)*)/;

/**
 * Ignoring a card item says the bank's rise on those bills is not real (a credit the feed left
 * out, a charge the bank will cancel): per `card|due`, how much of the bank's total to leave out.
 * Ignored again later, the new rise adds to it.
 */
export const ignoredGaps = (keys: Iterable<string>): Map<string, Cents> => {
  const out = new Map<string, Cents>();
  for (const key of keys) {
    const [, card, bills] = CARD_KEY.exec(key) ?? [];
    if (!card || !bills) continue;
    for (const bill of bills.split(",")) {
      const [due = "", values = ""] = bill.split("=");
      const [was = 0, amount = 0] = values.split(">").map(Number);
      const at = `${card}|${due}`;
      out.set(at, cents((out.get(at) ?? 0) + amount - was));
    }
  }
  return out;
};

/**
 * What someone sent for a bill before its due day, since the previous one: Entradas named after
 * the card. `dueDay` is the card's own (31 for a card due on the 31st): a short month's due day
 * says 28, and the previous bill was due on the 31st, not the 28th.
 */
export const paidAhead = (
  ledger: Ledger,
  card: string,
  due: LocalDate,
  dueDay: number = parts(due).day,
): Cents => {
  const { year, month } = parts(due);
  const from = clampedDay(year, month - 1, dueDay);
  return add(
    ZERO,
    ...ledger
      .filter((r) => r.date > from && r.date < due)
      .flatMap((r) => r.entrada.items)
      .filter((i) => normalizeName(i.description) === normalizeName(card))
      .map((i) => i.amount),
  );
};

/** The payback a card's bill still needs: the bill less what came back ahead (`paidAhead`), never below zero. */
const paybackRest = (bill: Cents, ahead: Cents): Cents => cents(Math.max(0, bill - ahead));

/**
 * A card item launched with another value for one bill than the bank's (Outro valor, when the
 * bank's purchases explain none of it): that bill takes `amount`, and its payback, when the option
 * writes one, follows it by the same rule as the bank's figure. `ahead` is `paidAhead` for it.
 */
export const adjustCardDraft = (
  draft: Extract<Draft, { type: "card" }>,
  due: LocalDate,
  amount: Cents,
  ahead: Cents,
): Extract<Draft, { type: "card" }> => ({
  ...draft,
  bills: draft.bills.map((b) => (b.due === due ? { ...b, amount } : b)),
  ...(draft.also
    ? {
        also: draft.also.map((a) =>
          a.line.date === due ? { ...a, amount: paybackRest(amount, ahead) } : a,
        ),
      }
    : {}),
});

/**
 * After Outro valor, what keeps the bill quiet: the gap between the value typed (`written`) and
 * the bank's figure, read like an ignored item's (`ignoredGaps`), so the item comes back only when
 * the bank adds something. Its own `entry` makes it unique, and Desfazer takes it away with the
 * entry. Null when the value typed is the bank's: nothing to keep.
 */
export const adjustKey = (
  card: string,
  due: LocalDate,
  written: Cents,
  bank: Cents,
  entry: string,
): string | null =>
  written === bank
    ? null
    : `${cardKey(card, [{ due, was: written, amount: bank }])}${ADJUSTED}${entry}`;

/** What marks an `adjustKey` among the ignored keys: kept quiet, but not listed to bring back. */
export const ADJUSTED = ":ajuste:";

export const buildQueue = (input: QueueInput): QueueItem[] => {
  const { ledger, today } = input;
  const days = new Set(ledger.map((r) => r.date));
  const use = new Map(input.accounts.map((a) => [a.id, a.use]));
  const label = new Map(input.accounts.map((a) => [a.id, a.label]));
  const savings = (account: string | undefined) =>
    account !== undefined && use.get(account) === "guardado";

  const matching = matchMovements(ledger, input.movements, today, (m) =>
    input.decided.has(movKey(m)),
  );
  // The names the owner already gives each origin in the sheet, the latest winning.
  const names = new Map<string, string>();
  for (const { movement, line } of [...matching.pairs].sort((a, b) =>
    a.line.date.localeCompare(b.line.date),
  ))
    if (line.description !== "") names.set(originKey(movement.description), line.description);
  const nameOf = (m: BankMovement) =>
    names.get(originKey(m.description)) ?? lineName(m.description);
  // Who already pays each planned name: a line always paid to the teacher is not taken for a
  // purchase of near value somewhere else.
  const payers = new Map<string, Set<string>>();
  for (const { movement, line } of matching.pairs) {
    const name = normalizeName(line.description);
    payers.set(name, (payers.get(name) ?? new Set()).add(originOf(movement.description)));
  }
  const othersPay = (l: SheetLine, m: BankMovement) =>
    payers.get(normalizeName(l.description))?.has(originOf(m.description)) === false;

  // Someone else's card is paid back by an Entrada of the same name on the due day: one line.
  // Money they send before it is an Entrada of that name too, and the payback is what is left.
  const others = new Set(input.othersCards.map(normalizeName));
  // And a purchase someone else pays part of (Faturas › De quem é): "Graphisoft Lia", planned on
  // the day a bill of the owner's is due.
  const owners = input.owners ?? [];
  const people = [...new Set(owners.map((m) => m.person))];
  const isPayback = (l: SheetLine) =>
    l.column === "entrada" &&
    (others.has(normalizeName(l.description)) ||
      (paybackPerson(l.description, people) !== null && billDue(l.date)));
  const billDue = (date: LocalDate) =>
    ledger.find((r) => r.date === date)?.saida.items.some((i) => isCardSection(i.section)) ?? false;
  // Who already paid a card back: the next Pix from them is a payback first.
  const paysBack = new Set(
    matching.pairs.filter((p) => isPayback(p.line)).map((p) => originOf(p.movement.description)),
  );
  // Or a person whose name starts like a word of the card's: "Lia" in "Banco Lia".
  const looksLike = (card: string, m: BankMovement) => {
    const words = normalizeName(card)
      .split(" ")
      .filter((w) => w.length >= 3);
    return (party(m.description) ?? "").split(" ").some((p) => words.some((w) => p.startsWith(w)));
  };
  // Money from the person who pays that payback: whoever paid that card back before, or a name
  // like the card's. Never the owner's own money (a piggy bank, a salary).
  const fromPayer = (l: SheetLine, m: BankMovement) =>
    paysBack.has(originOf(m.description)) || looksLike(l.description, m);
  // What a Pix of theirs pays: a payback of theirs still open from a past due day comes first (she
  // pays late), else the next ones planned after the money came, on the first day with any (an
  // early Pix pays part of it). Two on that day (her card and a purchase of hers) are the owner's
  // pick.
  const paybacksFor = (m: BankMovement) => {
    const late = matching.free
      .filter(
        (l) =>
          isPayback(l) &&
          l.date <= m.date &&
          diffDays(l.date, m.date) <= LATE_PAYBACK_DAYS &&
          isCardDue(l) &&
          fromPayer(l, m),
      )
      .sort((a, b) => a.date.localeCompare(b.date));
    if (late.length > 0) return { late: true, lines: late.filter((l) => l.date === late[0]?.date) };
    const ahead = matching.free
      .filter(
        (l) =>
          isPayback(l) &&
          l.date > m.date &&
          l.amount >= m.amount &&
          isCardDue(l) &&
          fromPayer(l, m),
      )
      .sort((a, b) => a.date.localeCompare(b.date));
    return { late: false, lines: ahead.filter((l) => l.date === ahead[0]?.date) };
  };
  const isCardDue = (l: SheetLine) =>
    !others.has(normalizeName(l.description)) ||
    (ledger
      .find((r) => r.date === l.date)
      ?.saida.items.some(
        (i) =>
          isCardSection(i.section) && normalizeName(i.description) === normalizeName(l.description),
      ) ??
      false);

  const items: QueueItem[] = [];
  const push = (item: QueueItem) => {
    if (!input.decided.has(item.key) && days.has(item.date)) items.push(item);
  };
  const free = matching.free
    .filter((l) => !isCardSection(l.section))
    .map((l) => ({ l, used: false }));
  const bankOf = (...ms: BankMovement[]) =>
    ms.map((m) => {
      const name = m.account === undefined ? undefined : label.get(m.account);
      return {
        date: m.date,
        amount: m.amount,
        description: m.description,
        ...(name ? { label: name } : {}),
      };
    });
  const inWindow = (m: BankMovement) => m.date >= input.since;

  // Moved by the bank days before the planned day, with the same value: the Saldo is off until
  // that day, so the planned line moves to the bank's day while that day is still ahead. Not a
  // card's bill or its payback, whose lines stay on the due day.
  for (const { movement: m, line } of matching.pairs) {
    if (
      !inWindow(m) ||
      savings(m.account) ||
      m.date >= line.date ||
      line.date < today ||
      !days.has(m.date) ||
      line.column === "diario" ||
      line.section === "reserva" ||
      isCardSection(line.section) ||
      (line.column === "entrada" && others.has(normalizeName(line.description)))
    )
      continue;
    push({
      key: movKey(m),
      kind: line.column === "entrada" ? "entrada" : "conta",
      date: m.date,
      bank: bankOf(m),
      options: [
        {
          label: "",
          draft: {
            type: "fix",
            line: ref(line),
            amount: cents(Math.abs(m.amount)),
            date: m.date,
            description: line.description,
          },
        },
      ],
    });
  }

  for (const m of matching.unmatched) {
    if (!inWindow(m) || savings(m.account)) continue;
    const key = movKey(m);
    const bank = bankOf(m);

    if (m.amount > 0) {
      // A planned income: the salary arrives net of the deductions planned on its day, or whole
      // when the bank debits them apart (a class paid that day is no deduction): the closer one.
      const planned = (f: (typeof free)[number]) => {
        const cuts = free.filter((d) => d.l.date === f.l.date && d.l.column === "saida");
        const net = f.l.amount + cuts.reduce((a, d) => a + d.l.amount, 0);
        return Math.abs(m.amount - net) <= Math.abs(m.amount - f.l.amount)
          ? { cuts, net }
          : { cuts: [], net: f.l.amount };
      };
      const found = free
        .filter(
          (f) =>
            !f.used &&
            f.l.column === "entrada" &&
            !othersPay(f.l, m) &&
            (!isPayback(f.l) || fromPayer(f.l, m)) &&
            Math.abs(diffDays(f.l.date, m.date)) <= 7 &&
            near(planned(f).net, m.amount),
        )
        .sort(
          (a, b) => Math.abs(diffDays(a.l.date, m.date)) - Math.abs(diffDays(b.l.date, m.date)),
        );
      const pick = found[0];
      if (pick) {
        pick.used = true;
        const { cuts, net } = planned(pick);
        for (const c of cuts) c.used = true;
        const diff = m.amount - net;
        // Exactly the salary minus its deductions: nothing to launch.
        if (diff === 0 && pick.l.date === m.date) continue;
        const date = days.has(m.date) ? m.date : pick.l.date;
        push({
          key,
          kind: "entrada",
          date,
          bank,
          options: [
            {
              label: cuts.length > 0 && diff !== 0 ? pick.l.description : "",
              draft: {
                type: "fix",
                line: ref(pick.l),
                amount: cents(pick.l.amount + diff),
                date,
                description: pick.l.description,
              },
            },
            // Or a deduction changed: the salary stays, the deduction moves the other way.
            ...(diff === 0
              ? []
              : cuts
                  .filter((c) => -c.l.amount - diff > 0)
                  .map((c) => ({
                    label: c.l.description,
                    draft: {
                      type: "fix" as const,
                      line: ref(c.l),
                      amount: cents(-c.l.amount - diff),
                      date: c.l.date,
                      description: c.l.description,
                    },
                  }))),
          ],
        });
        continue;
      }
      const plain = newDraft(m, "entrada", nameOf(m));
      const { late, lines: backs } =
        party(m.description) === null ? { late: false, lines: [] } : paybacksFor(m);
      push({
        key,
        kind: "entrada",
        date: m.date,
        bank,
        options:
          backs.length > 0
            ? [
                ...backs.map((back) => ({
                  label:
                    backs.length > 1
                      ? back.description
                      : late
                        ? "Reembolso atrasado"
                        : "Reembolso adiantado",
                  draft: {
                    type: "advance" as const,
                    amount: cents(m.amount),
                    date: m.date,
                    // Late, it pays the bill behind: its own name keeps it out of what the next
                    // bill counts as sent ahead.
                    description: late ? latePaybackName(back.description) : back.description,
                    payback: ref(back),
                  },
                })),
                { label: "Entrada nova", draft: plain },
              ]
            : [{ label: "", draft: plain }],
      });
      continue;
    }

    if (input.savedOrigins.has(originKey(m.description))) {
      push({
        key,
        kind: "guardar",
        date: m.date,
        bank,
        options: [{ label: "", draft: newDraft(m, "reserva", nameOf(m)) }],
      });
      continue;
    }
    // A planned bill or payment, near in value and day: the planned line is corrected. Not one
    // whose name has nothing in common with what the sheet already calls this origin; one that
    // shares it may be further off in value (a tuition planned below the real boleto), and may
    // be paid up to LATE_NAMED_DAYS after its day.
    const known = names.get(originKey(m.description));
    const window = (l: SheetLine) =>
      known !== undefined && diffDays(l.date, m.date) > 0 ? LATE_NAMED_DAYS : 7;
    const found = free
      .filter(
        (f) =>
          !f.used &&
          f.l.column === "saida" &&
          f.l.section !== "reserva" &&
          (known === undefined || sharesWord(known, f.l.description)) &&
          !othersPay(f.l, m) &&
          Math.abs(diffDays(f.l.date, m.date)) <= window(f.l) &&
          near(f.l.amount, m.amount, known === undefined ? NEAR_SHARE : NAMED_SHARE),
      )
      .sort(
        (a, b) =>
          Math.abs(a.l.amount - m.amount) - Math.abs(b.l.amount - m.amount) ||
          Math.abs(diffDays(a.l.date, m.date)) - Math.abs(diffDays(b.l.date, m.date)),
      );
    const best = found[0];
    if (best) {
      const tied = found.filter(
        (f) => Math.abs(f.l.amount - m.amount) === Math.abs(best.l.amount - m.amount),
      );
      // Only the line taken: the other tied one stays free for a second payment.
      best.used = true;
      const date = days.has(m.date) ? m.date : best.l.date;
      push({
        key,
        kind: "conta",
        date,
        bank,
        options: tied.map((t) => ({
          label: tied.length > 1 ? `${t.l.description} de ${t.l.date}` : "",
          draft: {
            type: "fix",
            line: ref(t.l),
            amount: cents(Math.abs(m.amount)),
            date,
            description: t.l.description,
          },
        })),
      });
      continue;
    }
    push({
      key,
      kind: "diario",
      date: m.date,
      bank,
      options: [{ label: "", draft: newDraft(m, "diario", nameOf(m)) }],
    });
  }

  for (const m of input.yields ?? []) {
    // A name the next reads know a yield by: its line pairs with no movement (`isYield`).
    const called = nameOf(m);
    push({
      key: `${YIELD_KEY}${m.id}`,
      kind: "entrada",
      date: m.date,
      bank: bankOf(m),
      options: [
        { label: "", draft: newDraft(m, "entrada", isYield(called) ? called : "Rendimentos") },
      ],
    });
  }

  // A bill that came by e-mail and is not paid yet: the line the sheet plans for it takes its
  // value, so the Saldo ahead is right before the money moves; with none planned, it goes on its
  // due day. Once the bank shows the payment, or the day passes, the bank says what happened.
  for (const b of input.mailed ?? []) {
    const words = new Set(
      originKey(b.biller)
        .split(" ")
        .filter((w) => w.length >= 3),
    );
    const named = (text: string) =>
      originKey(text)
        .split(" ")
        .some((w) => words.has(w));
    // What the sheet calls the bills paid to this biller before, the latest last.
    const called = matching.pairs
      .filter((p) => p.line.column === "saida" && p.line.description !== "")
      .filter((p) => named(p.movement.description))
      .map((p) => p.line)
      .sort((x, y) => x.date.localeCompare(y.date))
      .map((l) => l.description);
    const theirs = new Set(called.map(normalizeName));
    const planned = (l: SheetLine) =>
      l.column === "saida" &&
      !isCardSection(l.section) &&
      l.section !== "reserva" &&
      (named(l.description) || theirs.has(normalizeName(l.description))) &&
      Math.abs(diffDays(l.date, b.due)) <= MATCH_DAYS;
    // Paid since the e-mail came: to the biller by name, of the bill's exact value, or matched to
    // the line planned for it (the bank may call the biller something else).
    const paid =
      input.movements.some(
        (m) =>
          m.amount < 0 && m.date >= b.arrived && (named(m.description) || m.amount === -b.total),
      ) || matching.pairs.some((p) => p.movement.date >= b.arrived && planned(p.line));
    if (b.due < today || paid) continue;
    const line = matching.free
      .filter(planned)
      .sort((x, y) => Math.abs(diffDays(x.date, b.due)) - Math.abs(diffDays(y.date, b.due)))[0];
    if (line && -line.amount === b.total) continue;
    // A payment already corrects that line: one item for it, the bank's.
    const fixed = (d: Draft | null) =>
      d?.type === "fix" &&
      line !== undefined &&
      d.line.date === line.date &&
      d.line.column === line.column &&
      d.line.description === line.description;
    if (items.some((i) => i.options.some((o) => fixed(o.draft)))) continue;
    const description = line?.description ?? called.at(-1) ?? b.biller;
    const date = line?.date ?? b.due;
    push({
      key: `mail:${normalizeName(b.biller)}:${b.due}:${b.total}`,
      kind: "conta",
      date,
      bank: [{ date: b.due, amount: cents(-b.total), description: `Conta ${b.biller} por e-mail` }],
      options: [
        {
          label: "",
          draft: line
            ? { type: "fix", line: ref(line), amount: b.total, date, description }
            : { type: "new", kind: "conta", amount: b.total, date, description },
        },
      ],
    });
  }

  // Money between the owner's accounts: nothing, unless one side is where he keeps savings.
  const sheetHas = (column: Column, amount: Cents, date: LocalDate) =>
    matching.free.some(
      (l) =>
        l.column === column &&
        l.section?.startsWith("reserva") &&
        Math.abs(l.amount) === amount &&
        Math.abs(diffDays(l.date, date)) <= 7,
    );
  const asked = new Set<string>();
  for (const t of matching.transfers) {
    if (!inWindow(t.in) || diffDays(t.in.date, today) < 0 || t.in.account === t.out.account)
      continue;
    const amount = cents(t.in.amount);
    const bank = bankOf(t.out, t.in);
    const into = t.in.account ?? "";
    if (savings(t.in.account) && !savings(t.out.account)) {
      if (sheetHas("saida", amount, t.out.date)) continue;
      push({
        key: `tr:${t.out.id ?? `${t.out.date}|${amount}`}`,
        kind: "guardar",
        date: t.out.date,
        bank,
        options: [
          {
            label: "",
            draft: {
              type: "new",
              kind: "reserva",
              amount,
              date: t.out.date,
              description: label.get(into) ?? "Reserva",
            },
          },
        ],
      });
    } else if (savings(t.out.account) && !savings(t.in.account)) {
      if (sheetHas("entrada", amount, t.in.date)) continue;
      push({
        key: `tr:${t.out.id ?? `${t.out.date}|${amount}`}`,
        kind: "resgate",
        date: t.in.date,
        bank,
        options: [
          {
            label: "",
            draft: {
              type: "new",
              kind: "resgate",
              amount,
              date: t.in.date,
              description: label.get(t.out.account ?? "") ?? "Reserva",
            },
          },
        ],
      });
    } else if (use.get(into) === null && !asked.has(into)) {
      asked.add(into);
      push({
        key: `conta:${into}`,
        kind: "conta-propria",
        date: t.in.date,
        bank,
        account: label.get(into) ?? "Banco",
        options: [
          { label: "Guarda", draft: null, answer: "guardado" },
          { label: "Dia a dia", draft: null, answer: "corrente" },
        ],
      });
    }
  }

  // Card bills: the line follows the bank's total, up always, down once the bill closed.
  const dueDayOf = (card: string) =>
    input.cards.find((c) => normalizeName(c.name) === normalizeName(card))?.dueDay;
  const rest = (card: string, due: LocalDate, bill: Cents) =>
    paybackRest(bill, paidAhead(ledger, card, due, dueDayOf(card)));
  const waits = new Set((input.onArrival ?? []).map(normalizeName));
  const gaps = ignoredGaps(input.ignored ?? []);
  const checks = billChecks(ledger, input.cards, input.lines, today, input.closed, undefined, gaps);
  const paidBack = findReimbursed(ledger);
  const moving = new Set(checks.filter((c) => c.disagrees).map((c) => c.card));
  // Bills of someone else's card the owner never planned the payback of (a new parcel reaches
  // months ahead). Asked only when no Entrada could already be it:
  // - the bill before is still to come, so the money for this one cannot have arrived yet;
  // - since the last bill due, what came or is planned under the card's name sits on the bills' own
  //   days and fits in them: anything else may be money for one of these;
  // - no Entrada under another name already reads as this bill's payback;
  // - none of the card's bills is changing, so the item is these paybacks alone, and its key goes
  //   away as soon as one of them stops being missing.
  const missingPaybacks = (card: string): ReadonlySet<LocalDate> => {
    const name = normalizeName(card);
    if (!others.has(name) || waits.has(name) || moving.has(card)) return new Set();
    const total = (items: readonly NoteItem[]) => add(ZERO, ...items.map((i) => i.amount));
    const days = ledger.map((r) => ({
      date: r.date,
      bill: r.saida.items.filter((i) => normalizeName(i.description) === name),
      back: r.entrada.items.filter((i) => normalizeName(i.description).includes(name)),
    }));
    const last = days.findLast((r) => r.date <= today && r.bill.length > 0);
    const open = days.filter((r) => !last || r.date >= last.date);
    if (open.some((r) => total(r.back) > total(r.bill))) return new Set();
    const bills = open.filter((r) => r.bill.length > 0);
    return new Set(
      bills
        .filter((r, i) => {
          const before = bills[i - 1];
          return (
            before !== undefined &&
            before.date > today &&
            r.back.length === 0 &&
            !r.bill.some((b) => paidBack.has(b))
          );
        })
        .map((r) => r.date),
    );
  };
  const missing = new Map(
    [...new Set(checks.map((c) => c.card))].map((c) => [c, missingPaybacks(c)]),
  );
  const payback = (card: string, due: LocalDate): LineRef | undefined => {
    if (!others.has(normalizeName(card))) return undefined;
    if (missing.get(card)?.has(due))
      return { date: due, column: "entrada", section: null, description: card, amount: ZERO };
    const lines = ledger
      .find((r) => r.date === due)
      ?.entrada.items.filter((i) => normalizeName(i.description) === normalizeName(card));
    const [line] = lines ?? [];
    return line && lines?.length === 1 ? refOf(due, line) : undefined;
  };
  const byCard = new Map<string, { due: LocalDate; was: Cents; amount: Cents }[]>();
  const onBill = new Map<string, readonly BankCardLine[]>();
  // A closed total may have more than the bank listed. Then no lines add up to the change but by
  // chance: the sheet may have them all already.
  const partly = new Set<string>();
  const closedBills = new Set<string>();
  const sharedBill = (card: string, due: LocalDate) => {
    const bill = input.closed.find(
      (b) =>
        b.billMonth === due.slice(0, 7) &&
        b.cards.some((name) => normalizeName(name) === normalizeName(card)),
    );
    return bill && bill.cards.length > 1
      ? { shared: { cards: bill.cards, total: bill.total } }
      : undefined;
  };
  for (const c of checks) {
    // The same rule that marks the bill on Faturas, so every warning there has its item here.
    const moves = c.disagrees;
    // The bank's total, less what the owner ignored on this open bill.
    const amount = moves ? add(c.sheet, c.gap) : c.sheet;
    // A payback that differs from its bill is worth fixing even when the bill itself is right.
    const back = payback(c.card, c.due);
    if (!moves && (!back || back.amount === rest(c.card, c.due, amount))) continue;
    const bills = byCard.get(c.card) ?? [];
    bills.push({ due: c.due, was: c.sheet, amount });
    byCard.set(c.card, bills);
    onBill.set(`${c.card}|${c.due}`, c.lines);
    const listed = add(ZERO, ...c.lines.map((l) => l.amount));
    if (Math.abs(c.bank - listed) > PARCEL_ROUNDING) partly.add(`${c.card}|${c.due}`);
    if (c.closed) closedBills.add(`${c.card}|${c.due}`);
  }
  for (const [card, bills] of byCard) {
    const first = bills[0];
    if (!first) continue;
    const draft: Draft = { type: "card", card, bills };
    // The payback follows the whole bill, not just the change: Lia pays back what her card spent.
    // One already right rides along unchanged, so Outro valor still moves it with the bill.
    const also = bills.flatMap((b) => {
      const line = payback(card, b.due);
      return line ? [{ line, amount: rest(card, b.due, b.amount) }] : [];
    });
    const billChanges = bills.some((b) => b.amount !== b.was);
    const paybackChanges = also.some((a) => a.amount !== a.line.amount);
    // A parcel reads once: the same purchase on a later bill is the same news.
    const shown = new Set<string>();
    const purchases = bills.flatMap((b, i): BillPurchases[] => {
      const gap = sub(b.amount, b.was);
      const all = onBill.get(`${card}|${b.due}`) ?? [];
      const behind = partly.has(`${card}|${b.due}`) ? null : linesBehind(all, gap);
      const lines = (behind ?? (gap > 0 ? newestOf(all) : [])).filter((l) => {
        if ((l.installments ?? 1) <= 1) return true;
        const key = `${originKey(l.description)}|${l.installments}|${l.amount}`;
        if (shown.has(key)) return false;
        shown.add(key);
        return true;
      });
      const total = add(ZERO, ...lines.map((l) => l.amount));
      const found = add(ZERO, ...(behind ?? []).map((l) => l.amount));
      // A bill that moves with no line to explain it says so; one whose parcels were all shown on
      // an earlier bill is the same news.
      if (lines.length === 0 && (gap === 0 || (i > 0 && behind !== null))) return [];
      return [
        {
          due: b.due,
          exact: behind !== null,
          bill: b.amount,
          change: gap,
          total,
          repeated: behind ? sub(found, total) : ZERO,
          rounding: behind ? sub(gap, found) : ZERO,
          lines,
          closed: closedBills.has(`${card}|${b.due}`),
          ...sharedBill(card, b.due),
        },
      ];
    });
    push({
      // A payback left behind after "Só a fatura" is a new item, not the bill already decided.
      key: `${cardKey(card, bills)}${billChanges ? "" : ":reembolso"}`,
      kind: "cartao",
      date: first.due,
      bank: [],
      ...(purchases.length > 0 ? { purchases } : {}),
      // Someone else's card is paid back: that is what Lançar does, "Só a fatura" is the choice.
      options:
        !billChanges || !paybackChanges
          ? [{ label: "", draft: also.length > 0 ? { ...draft, also } : draft }]
          : [
              { label: "Fatura e reembolso", draft: { ...draft, also } },
              { label: "Só a fatura", draft },
            ],
    });
  }
  // Someone else's part of a purchase on the owner's cards, planned on each bill's due day from
  // today on, like the method plans a payback ("no dia previsto que você deve receber"): one line
  // per store and person, and one per due day for parcels, to the last. A line already planned
  // under that name in the due day's month is kept (or corrected) on its own day, and one left
  // behind by a mark taken off goes away.
  const dueOf = (l: BankCardLine) => {
    const card = input.cards.find((c) => normalizeName(c.name) === normalizeName(l.card));
    const [y = 0, m = 0] = l.billMonth.split("-").map(Number);
    return card ? cycleForDueMonth(card, y, m).due : null;
  };
  // The paybacks planned for a bill: on its due day or on another day of that month, the day the
  // owner expects the money ("no dia previsto que você deve receber"). The due day comes first.
  const planned = (due: LocalDate) =>
    ledger
      .filter((r) => r.date.slice(0, 7) === due.slice(0, 7))
      .toSorted((a, b) => Number(b.date === due) - Number(a.date === due))
      .flatMap((r) =>
        r.entrada.items
          .filter((i) => !others.has(normalizeName(i.description)) && !isCardSection(i.section))
          .map((item) => ({ date: r.date, item })),
      );
  type Part = {
    person: string;
    name: string;
    days: Map<LocalDate, { amount: number; text: string }>;
  };
  const shares = new Map<string, Part>();
  const billLines = new Map<LocalDate, BankCardLine[]>();
  for (const l of people.length === 0 ? [] : withFutureParcels(input.lines)) {
    if (others.has(normalizeName(l.card))) continue;
    const due = dueOf(l);
    if (!due || due < today) continue;
    billLines.set(due, [...(billLines.get(due) ?? []), l]);
    const mark = markOf(l, owners);
    if (!mark || waits.has(normalizeName(mark.person))) continue;
    const name = `${shortStore(l.description)} ${mark.person}`;
    const key = `${normalizeName(mark.person)}|${normalizeName(name)}`;
    const part = shares.get(key) ?? { person: mark.person, name, days: new Map() };
    const day = part.days.get(due) ?? { amount: 0, text: l.description };
    part.days.set(due, { amount: day.amount + partOf(l, mark), text: day.text });
    shares.set(key, part);
  }
  const claimed = new Set<NoteItem>();
  // Which planned line stands for a part: its person's name, and a word of the store's.
  const lineFor = (due: LocalDate, person: string, text: string) =>
    planned(due).find(
      ({ item: i }) =>
        !claimed.has(i) &&
        paybackPerson(i.description, [person]) !== null &&
        sharesWord(i.description, text),
    );
  type PartDay = { date: LocalDate; amount: Cents; line?: LineRef };
  const changes = [...shares.values()].map((part) => ({
    part,
    days: [...part.days]
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([date, d]): PartDay[] => {
        const found = lineFor(date, part.person, d.text);
        if (!found) return [{ date, amount: cents(d.amount) }];
        claimed.add(found.item);
        // An open bill's parcels round their own way: a few cents are not worth a change.
        if (Math.abs(found.item.amount - d.amount) < OPEN_BILL_MIN) return [];
        return [{ date: found.date, amount: cents(d.amount), line: refOf(found.date, found.item) }];
      }),
  }));
  // A planned payback on a due day whose purchase is still on the bill, no longer marked theirs.
  for (const [due, onBill] of billLines) {
    for (const { date, item: i } of planned(due)) {
      const person = paybackPerson(i.description, people);
      if (!person || claimed.has(i) || waits.has(normalizeName(person))) continue;
      const left = onBill.some(
        (l) => sharesWord(i.description, l.description) && markOf(l, owners)?.person !== person,
      );
      if (!left) continue;
      claimed.add(i);
      const key = `${normalizeName(person)}|${normalizeName(i.description)}`;
      const at = changes.find(
        (c) => `${normalizeName(c.part.person)}|${normalizeName(c.part.name)}` === key,
      );
      const day = { date, amount: ZERO, line: refOf(date, i) };
      if (at) at.days.push(day);
      else
        changes.push({
          part: { person, name: i.description, days: new Map() },
          days: [day],
        });
    }
  }
  for (const { part, days: list } of changes) {
    const first = list.toSorted((a, b) => a.date.localeCompare(b.date))[0];
    if (!first) continue;
    push({
      key: `parte:${normalizeName(part.person)}|${normalizeName(part.name)}:${list
        .map((d) => `${d.date}=${d.line?.amount ?? "-"}>${d.amount}`)
        .join(",")}`,
      kind: "entrada",
      date: first.date,
      bank: [],
      options: [
        {
          label: "",
          draft: {
            type: "parte",
            person: part.person,
            description: part.name,
            days: list.toSorted((a, b) => a.date.localeCompare(b.date)),
          },
        },
      ],
    });
  }
  // The Diário previsto: a day that passed loses its forecast, keeping only what was really
  // spent (0 when everything went on a card). A day with a Pix still to launch waits for it,
  // since launching the Pix takes the forecast off too.
  const pixDays = new Set(items.filter((i) => i.kind === "diario").map((i) => i.date));
  const passed = ledger
    .filter((r) => r.date < today && forecastIn(r.diario) > 0 && !pixDays.has(r.date))
    .map((r) => r.date);
  const firstPassed = passed[0];
  if (firstPassed)
    push({
      key: `previsto:fechar:${passed.join(",")}`,
      kind: "previsto",
      date: firstPassed,
      bank: [],
      options: [{ label: "", draft: { type: "forecast", value: ZERO, days: passed } }],
    });
  // Days ahead with nothing in the Diário, like a new year tab: they get the forecast too.
  const value = input.forecast ?? 0;
  const empty = value > 0 ? ledger.filter((r) => r.date >= today && isFreeDiario(r.diario)) : [];
  const firstEmpty = empty[0];
  const lastEmpty = empty.at(-1);
  if (firstEmpty && lastEmpty)
    push({
      key: `previsto:preencher:${value}:${firstEmpty.date}:${lastEmpty.date}:${empty.length}`,
      kind: "previsto",
      date: firstEmpty.date,
      bank: [],
      options: [
        {
          label: "",
          draft: { type: "forecast", value: cents(value), days: empty.map((r) => r.date) },
        },
      ],
    });
  for (const p of input.proposals ?? [])
    push({
      key: `${MIA}${p.id}`,
      kind: PROPOSAL_KIND[p.entry.kind],
      date: p.entry.date,
      bank: [],
      ...(p.said ? { said: p.said } : {}),
      options: [{ label: "", draft: { type: "new", ...p.entry } }],
    });
  // What changes the sheet first, by date; questions about an account last.
  const question = (i: QueueItem) => Number(i.kind === "conta-propria");
  return items.sort(
    (a, b) =>
      question(a) - question(b) || a.date.localeCompare(b.date) || a.key.localeCompare(b.key),
  );
};

/** What one draft does to the Saldo of `until`: the money its lines up to that day bring or take. */
const draftMoves = (
  draft: Draft,
  cards: readonly CardConfig[],
  until: LocalDate,
): { readonly moves: number; readonly drops: readonly LocalDate[] } => {
  // The Diário previsto taken away from a day gives its money back; put on one ahead, it is not
  // on `until` yet.
  if (draft.type === "forecast")
    return { moves: 0, drops: draft.value === 0 ? draft.days.filter((day) => day <= until) : [] };
  const placed = placeDraft(draft, cards).filter((p) => p.target !== "economia" && p.date <= until);
  return {
    moves: placed.reduce(
      (n, p) => n + (p.amount - (p.was ?? 0)) * (p.column === "entrada" ? 1 : -1),
      0,
    ),
    drops: placed.filter(dropsForecast).map((p) => p.date),
  };
};

/**
 * How much launching everything in Para lançar moves the Saldo of `until`, so the check against
 * the bank (`saldoCheck`) does not count the same Pix twice. What Mia proposed is left out: the
 * bank has not shown it. Null when it cannot be known yet: a question is open, or an item's
 * options move that day differently.
 */
export const launchingMoves = (
  items: readonly QueueItem[],
  ledger: Ledger,
  cards: readonly CardConfig[],
  until: LocalDate,
): Cents | null => {
  let moves = 0;
  // Two Pix on one day take its Diário previsto off once.
  const drops = new Set<LocalDate>();
  for (const item of items) {
    if (item.key.startsWith(MIA)) continue;
    try {
      const effects = item.options.map((o) => o.draft && draftMoves(o.draft, cards, until));
      const [first] = effects;
      if (!first || effects.some((e) => e?.moves !== first.moves)) return null;
      moves += first.moves;
      for (const day of first.drops) drops.add(day);
    } catch (error) {
      // A draft the engine cannot place never reaches the screen, so it launches nothing.
      if (!(error instanceof EntryError)) throw error;
    }
  }
  for (const row of ledger) if (drops.has(row.date)) moves += forecastIn(row.diario);
  return cents(moves);
};

/** A planned Entrada or Saída the sheet already counts and the bank has not moved yet. */
export interface SaldoWaiting {
  readonly date: LocalDate;
  readonly column: "entrada" | "saida";
  /** As in the sheet; a card's bill reads "Fatura" and the card. */
  readonly description: string;
  /** As in the sheet, positive. */
  readonly amount: Cents;
}

/** Yesterday's Saldo in the sheet against the money in the owner's accounts at the bank. */
export interface SaldoCheck {
  readonly date: LocalDate;
  readonly sheet: Cents;
  readonly bank: Cents;
  /** What the items still in Para lançar put on or take off that Saldo (`launchingMoves`). */
  readonly launching: Cents;
  /** bank − sheet − launching: positive means the sheet is missing money that is in the bank. */
  readonly diff: Cents;
  /** Banks not read today, whose balance may be old. */
  readonly stale: readonly string[];
  /**
   * The lines that are the whole difference, but for cents the bank never lists, when it is only
   * the bank being late; or today's lines the bank has not listed yet, which may be it; else none.
   * Nothing to launch while any.
   */
  readonly waiting: readonly SaldoWaiting[];
}

/** How many planned lines are tried together to make up the difference. */
export const WAITING_MAX = 10;

/**
 * The fewest of `xs` whose values add up to `target`, else none. With `slack`, the ones that come
 * closest to it, at most that far.
 */
export const fewestMaking = <T>(
  xs: readonly T[],
  value: (x: T) => number,
  target: number,
  slack = 0,
): T[] => {
  const bits = (n: number) => n.toString(2).replaceAll("0", "").length;
  const masks = Array.from({ length: 2 ** xs.length - 1 }, (_, i) => i + 1).sort(
    (a, b) => bits(a) - bits(b) || a - b,
  );
  let best: T[] = [];
  let off = slack + 1;
  for (const mask of masks) {
    const pick = xs.filter((_, i) => mask & (1 << i));
    const far = Math.abs(pick.reduce((s, x) => s + value(x), 0) - target);
    if (far >= off) continue;
    best = pick;
    off = far;
    if (off === 0) break;
  }
  return best;
};

/**
 * What the lines the bank is late with may leave of the difference: cents it never lists, a week
 * of yields (yields.ts) or the discount on money taken out of a Cofrinho. Never more than a tenth
 * of the difference, so that a small line does not explain another small gap.
 */
const UNLISTED_MAX = 500;
const unlistedSlack = (diff: Cents) => Math.min(UNLISTED_MAX, Math.floor(Math.abs(diff) / 10));

/**
 * Debits the bank lists as pending that the bank figure takes as gone (today's ones are in the
 * day's moves) while the balance may still hold them: an automatic debit, such as the power bill
 * or an insurance, is listed in the morning and taken at night or on the next working day. When
 * some of them make up the whole gap, the balance still has them: their sum, to count them gone.
 * Today's card bill is not one, since the day's moves already leave it in the account.
 */
const heldPending = (movements: readonly BankMovement[], today: LocalDate, diff: Cents): Cents => {
  if (diff === 0) return ZERO;
  const pending = movements
    .filter(
      (m) =>
        m.pending &&
        m.amount < 0 &&
        diffDays(m.date, today) >= 0 &&
        diffDays(m.date, today) < MATCH_DAYS &&
        !isAutoInvest(m.description) &&
        !isReserveMove(m.description) &&
        !(m.date === today && isBillPayment(m.description)),
    )
    .slice(-WAITING_MAX);
  return add(ZERO, ...fewestMaking(pending, (m) => m.amount, -diff).map((m) => m.amount));
};

/**
 * Whether a card's bill the sheet plans is paid: bill payments never pair with a sheet line, so it
 * is paid when a debit within MATCH_DAYS is its amount, or all that day's bills in one go. Money
 * the owner moves between his own accounts pays nothing: a Pix to himself of the bills' sum on the
 * due day only takes the money to the account the bank will debit.
 */
const billPaidBy =
  (ledger: Ledger, moved: readonly BankMovement[], inner: ReadonlySet<BankMovement>) =>
  (l: SheetLine): boolean => {
    const day = ledger.find((r) => r.date === l.date)?.saida.items ?? [];
    const allBills = cents(
      -add(ZERO, ...day.filter((i) => isCardSection(i.section)).map((i) => i.amount)),
    );
    return moved.some(
      (m) =>
        m.amount < 0 &&
        !inner.has(m) &&
        Math.abs(diffDays(l.date, m.date)) <= MATCH_DAYS &&
        (m.amount === l.amount || m.amount === allBills),
    );
  };

const isYieldLine = (l: SheetLine) => l.column === "entrada" && isYield(l.description);

const asWaiting = (l: SheetLine): SaldoWaiting => ({
  date: l.date,
  column: l.column === "entrada" ? "entrada" : "saida",
  description:
    isCardSection(l.section) && !/^fatura\b/i.test(l.description)
      ? `Fatura ${l.description}`
      : l.description,
  amount: cents(Math.abs(l.amount)),
});

/**
 * Planned lines of the last MATCH_DAYS days up to `date` that no movement stands for yet, whose
 * sum is the difference: a class planned on payday and paid by Pix days later leaves the money
 * in the bank meanwhile, and so does a card bill due on a weekend or holiday. The fewest lines
 * that make it up win, and else the ones only some cents off (`unlistedSlack`): offering the whole
 * difference would count them twice, and once the bank moves them the cents are asked alone. A
 * yield is not planned: the bank may never list it (yields.ts), so its line stays unpaired and
 * explains nothing.
 */
const waitingLines = (
  ledger: Ledger,
  movements: readonly BankMovement[],
  today: LocalDate,
  date: LocalDate,
  diff: Cents,
): SaldoWaiting[] => {
  if (diff === 0) return [];
  // What the bank moved after `date` was still in the account then: a class paid today was
  // waiting yesterday.
  const moved = movements.filter((m) => diffDays(m.date, date) >= 0);
  const matching = matchMovements(ledger, moved, today);
  // A card's bill stays free once paid too.
  const billPaid = billPaidBy(ledger, moved, matching.inner);
  const lines = matching.free
    .filter(
      (l) =>
        l.column !== "diario" &&
        !(isCardSection(l.section) && billPaid(l)) &&
        l.section !== "reserva" &&
        !isYieldLine(l) &&
        diffDays(l.date, date) >= 0 &&
        diffDays(l.date, date) < MATCH_DAYS,
    )
    .slice(-WAITING_MAX);
  // A Saída the bank has not paid yet leaves more in the bank than the sheet says.
  return fewestMaking(lines, (l) => -l.amount, diff, unlistedSlack(diff)).map(asWaiting);
};

/**
 * Today's planned lines that no movement stands for yet, on the side of the difference (Saídas
 * when the bank has less, Entradas when it has more). A bank can take a payment off the balance
 * hours or days before it lists it (Mercado Pago lists late), and then yesterday's Saldo cannot be
 * told apart from today's payments: the gap waits for tomorrow's check instead of being launched.
 * Not today's yields once the balance has them (`arrived`).
 */
const todayLines = (
  ledger: Ledger,
  movements: readonly BankMovement[],
  today: LocalDate,
  diff: Cents,
  arrived: boolean,
): SaldoWaiting[] => {
  if (diff === 0) return [];
  const matching = matchMovements(ledger, movements, today);
  const billPaid = billPaidBy(ledger, movements, matching.inner);
  return matching.free
    .filter(
      (l) =>
        l.date === today &&
        l.column === (diff < 0 ? "saida" : "entrada") &&
        !(arrived && isYieldLine(l)) &&
        l.section !== "reserva" &&
        !(isCardSection(l.section) && billPaid(l)),
    )
    .slice(-WAITING_MAX)
    .map(asWaiting);
};

export const saldoCheck = (
  ledger: Ledger,
  today: LocalDate,
  balances: readonly {
    readonly label: string;
    readonly balance: Cents;
    readonly readOn: LocalDate | null;
    /** What the account moved today: in the balance, not yet in yesterday's Saldo. */
    readonly today?: Cents;
  }[],
  movements: readonly BankMovement[] = [],
  launching: Cents = ZERO,
): SaldoCheck | null => {
  const date = addDays(today, -1);
  const sheet = ledger.find((r) => r.date === date)?.saldo;
  if (sheet === null || sheet === undefined || balances.length === 0) return null;
  const listed = add(ZERO, ...balances.map((b) => sub(b.balance, b.today ?? ZERO)));
  const expected = add(sheet, launching);
  const without = (arrived: Cents) => {
    const have = sub(listed, arrived);
    return add(have, heldPending(movements, today, sub(have, expected)));
  };
  // Today's yields in the sheet that the bank did not list: when the balance is over by as much,
  // they are in it, like the day's movements.
  const yields = add(
    ZERO,
    ...matchMovements(ledger, movements, today)
      .free.filter((l) => l.date === today && isYieldLine(l))
      .map((l) => l.amount),
  );
  const arrived = yields > 0 && sub(without(ZERO), expected) >= yields;
  const bank = without(arrived ? yields : ZERO);
  const diff = sub(bank, expected);
  const late = waitingLines(ledger, movements, today, date, diff);
  return {
    date,
    sheet,
    bank,
    launching,
    diff,
    stale: [...new Set(balances.filter((b) => b.readOn !== today).map((b) => b.label))],
    waiting: late.length > 0 ? late : todayLines(ledger, movements, today, diff, arrived),
  };
};
