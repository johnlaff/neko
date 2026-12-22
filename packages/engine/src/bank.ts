import {
  billOnSheet,
  type CardConfig,
  cycleForDueMonth,
  isCardItem,
  normalizeName,
} from "./cards.ts";
import { diffDays, type LocalDate } from "./date.ts";
import { type Column, isForecastItem, type Ledger, type NoteItem } from "./ledger.ts";
import { add, type Cents, cents, sub, ZERO } from "./money.ts";

/**
 * Open Finance, read-only (specs/003-open-finance). The bank never changes a balance or a bill:
 * these functions only say where the sheet and the bank disagree.
 */

/** A card charge as the bank reports it, already tied to the sheet's card name. */
export interface BankCardLine {
  readonly card: string;
  /** Positive for a charge, negative for a refund or a payment. */
  readonly amount: Cents;
  /** Month of the bill it lands on, `YYYY-MM`. */
  readonly billMonth: string;
  readonly description: string;
  readonly installment: number | null;
  readonly installments: number | null;
  /** The day of the charge, as the bank dates it; absent in data read before it was kept. */
  readonly date?: LocalDate;
  /** Only on the bank's own bill: the feed left it out (statement.ts). */
  readonly fromStatement?: boolean;
  /** Not listed by the bank yet: owed from an earlier parcel (`withFutureParcels`). */
  readonly projected?: boolean;
}

/** One future bill: what the bank already has on it and what the sheet expects. */
export interface BillCheck {
  readonly card: string;
  readonly due: LocalDate;
  /** Charges the bank already put on this bill, refunds subtracted. */
  readonly bank: Cents;
  /** Of those, the parcels of earlier purchases. */
  readonly parcels: Cents;
  readonly sheet: Cents;
  /**
   * bank − sheet: positive means the sheet expects less than is already committed. On an open
   * bill, less what the owner already ignored on it (`ignoredGaps`).
   */
  readonly gap: Cents;
  /** The bank closed this bill: its amount is final. */
  readonly closed: boolean;
  /**
   * The sheet should change: a closed bill differs, or an open one already has `OPEN_BILL_MIN`
   * more than it. An open bill below the sheet is only still growing, and a few cents above it is
   * the bank rounding a parcel its own way.
   */
  readonly disagrees: boolean;
  /** What the bank has on it, purchases first (newest first), then the parcels. */
  readonly lines: readonly BankCardLine[];
}

const isParcel = (l: BankCardLine) => (l.installments ?? 1) > 1;

/** A bill the bank already closed, with its final total. */
export interface ClosedBill {
  /** The sheet's cards on that bank account: one, or the holder's and the additional ones. */
  readonly cards: readonly string[];
  /** Due month, `YYYY-MM`. */
  readonly billMonth: string;
  readonly total: Cents;
  /** The holder's card among `cards`: it answers for what the bank's lines leave out. */
  readonly holder?: string;
}

const isHolder = (b: ClosedBill, card: CardConfig) =>
  b.holder !== undefined && normalizeName(b.holder) === normalizeName(card.name);

/** A card account also shows the payment of the previous bill; that is not a charge. */
const PAYMENT = /\bpagamento|\bpagto|\bpgto/i;

export const isCardPayment = (l: BankCardLine): boolean =>
  l.amount < 0 && PAYMENT.test(l.description);

const nextMonth = (month: string, n: number): string => {
  const [y = 0, m = 1] = month.split("-").map(Number);
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
};

/** The purchase behind a parcel: banks often write "PARC 02/04" in the text, so that goes. */
const purchaseText = (l: BankCardLine): string =>
  l.description
    .replace(/\bparc(ela)?\b|\d{1,2}\s*\/\s*\d{1,2}/gi, "")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toLowerCase();

/**
 * Two parcels of the same purchase: same card, count and number, value within a cent per parcel
 * (the bank puts the rounding on the first one: 25,13 then 25,11), and one text starting the other
 * (it lists future parcels with a shorter text, "MERCADOLIVRE*MERC" for "MERCADOLIVRE*MERCADOLI").
 */
export const samePurchase = (a: BankCardLine, b: BankCardLine): boolean => {
  if (normalizeName(a.card) !== normalizeName(b.card)) return false;
  if (a.installments !== b.installments || a.installment !== b.installment) return false;
  if (Math.abs(a.amount - b.amount) > Math.max(1, a.installments ?? 1)) return false;
  const [x, y] = [purchaseText(a), purchaseText(b)];
  return x.startsWith(y) || y.startsWith(x);
};

/**
 * The bank lists only the parcels already on a bill; the rest of each purchase is already owed.
 * Parcel n of N on month M puts n+1..N on the months after, unless that parcel is already known.
 * A parcel already known on the same bill reads as the same one; on another bill it is another
 * purchase with the same text.
 */
export const withFutureParcels = (lines: readonly BankCardLine[]): BankCardLine[] => {
  const out = [...lines];
  // The latest parcel first: the first one carries the bank's rounding, the later ones don't.
  const latestFirst = [...lines].sort((a, b) => (b.installment ?? 0) - (a.installment ?? 0));
  for (const l of latestFirst) {
    const { installment: n, installments: total } = l;
    if (n === null || total === null || n >= total) continue;
    // The bill already lists the last parcel too: the bank put the whole plan on this bill.
    if (
      lines.some(
        (o) => o.billMonth === l.billMonth && samePurchase(o, { ...l, installment: total }),
      )
    )
      continue;
    for (let k = n + 1; k <= total; k++) {
      const next = {
        ...l,
        installment: k,
        billMonth: nextMonth(l.billMonth, k - n),
        projected: true,
      };
      if (!out.some((o) => o.billMonth === next.billMonth && samePurchase(o, next))) out.push(next);
    }
  }
  return out;
};

/**
 * Before a bill closes, the bank may not list every parcel yet and rounds each one its own way:
 * only a rise of at least this much is worth a change. Once closed, the bill follows the bank.
 */
export const OPEN_BILL_MIN = 100;

/**
 * Each bill still to come, per card the sheet knows: the bank's sum, with the parcels still owed,
 * against the sheet's line on the due day. A bill already due is history and stays out, unless
 * `since` asks for the ones due from that day on (to show what the bank had on them; they never
 * disagree). One past the sheet's last tab stays out too. `ignored`, by `card|due` (normalized
 * card name), is what the owner said an open bill has that is not real: only what the bank adds
 * after it counts. A closed bill's total is final and needs none of it.
 */
export const billChecks = (
  ledger: Ledger,
  cards: readonly CardConfig[],
  lines: readonly BankCardLine[],
  today: LocalDate,
  closed: readonly ClosedBill[] = [],
  since?: LocalDate,
  ignored: ReadonlyMap<string, Cents> = new Map(),
): BillCheck[] => {
  const byCard = new Map(cards.map((c) => [normalizeName(c.name), c]));
  const groups = new Map<string, { card: CardConfig; month: string; lines: BankCardLine[] }>();
  for (const l of withFutureParcels(lines)) {
    const card = byCard.get(normalizeName(l.card));
    if (!card || isCardPayment(l)) continue;
    const key = `${normalizeName(card.name)}|${l.billMonth}`;
    const g = groups.get(key) ?? { card, month: l.billMonth, lines: [] };
    g.lines.push(l);
    groups.set(key, g);
  }
  // A closed bill counts by its total, even when the bank listed only part of it. Shared by a
  // holder and additional cards, the total says nothing of each one's share: the sheet's split
  // stands when its sum is the total, the bank's lines when theirs is, and otherwise each card
  // keeps its lines and the holder's card takes the rest, as a reconciliation adjustment would.
  // Without a known holder, neither. Nor when the feed began midway through the bill's cycle: its
  // few lines are no split, and the holder would take nearly the whole bill.
  const firstSeen = new Map<string, LocalDate>();
  for (const l of lines) {
    const key = normalizeName(l.card);
    if (!l.date || isParcel(l) || isCardPayment(l)) continue;
    const seen = firstSeen.get(key);
    if (seen === undefined || l.date < seen) firstSeen.set(key, l.date);
  }
  const totals = new Map<string, Cents>();
  const unsure = new Set<string>();
  const closedKeys = new Set<string>();
  const sum = (ls: readonly BankCardLine[]) => add(ZERO, ...ls.map((l) => l.amount));
  for (const b of closed) {
    const shared = b.cards.flatMap((name) => {
      const card = byCard.get(normalizeName(name));
      if (!card) return [];
      const key = `${normalizeName(card.name)}|${b.billMonth}`;
      closedKeys.add(key);
      const [y = 0, m = 0] = b.billMonth.split("-").map(Number);
      const { due } = cycleForDueMonth(card, y, m);
      const sheet = billOnSheet(ledger, card, due, due <= today);
      if (!groups.has(key)) groups.set(key, { card, month: b.billMonth, lines: [] });
      const seen = firstSeen.get(normalizeName(card.name));
      // A purchase dated on or before the cycle's start: the feed saw the whole cycle.
      const covered = seen !== undefined && seen <= cycleForDueMonth(card, y, m).start;
      return [
        {
          key,
          sheet,
          lines: sum(groups.get(key)?.lines ?? []),
          holder: isHolder(b, card),
          covered,
        },
      ];
    });
    const [only] = shared;
    const lines = add(ZERO, ...shared.map((c) => c.lines));
    const holder = shared.find((c) => c.holder);
    if (shared.length === 1 && only) totals.set(only.key, b.total);
    else if (add(ZERO, ...shared.map((c) => c.sheet ?? ZERO)) === b.total)
      for (const c of shared) totals.set(c.key, c.sheet ?? ZERO);
    else if (lines === b.total) continue;
    else if (holder && shared.some((c) => c.covered))
      totals.set(holder.key, add(holder.lines, sub(b.total, lines)));
    else for (const c of shared) unsure.add(c.key);
  }
  const out: BillCheck[] = [];
  for (const [key, { card, month, lines: ls }] of groups) {
    if (unsure.has(key)) continue;
    const [y, m] = month.split("-").map(Number);
    if (!y || !m) continue;
    const { due } = cycleForDueMonth(card, y, m);
    const past = diffDays(today, due) <= 0;
    if (past && (since === undefined || due < since)) continue;
    const bank = totals.get(key) ?? sum(ls);
    const parcels = add(ZERO, ...ls.filter(isParcel).map((l) => l.amount));
    const sheet = billOnSheet(ledger, card, due, past);
    if (sheet === null) continue;
    const closed = closedKeys.has(key);
    const off = closed ? ZERO : (ignored.get(`${normalizeName(card.name)}|${due}`) ?? ZERO);
    const gap = sub(sub(bank, off), sheet);
    out.push({
      card: card.name,
      due,
      bank,
      parcels,
      sheet,
      gap,
      closed,
      disagrees: !past && (closed ? gap !== 0 : gap >= OPEN_BILL_MIN),
      lines: ls.toSorted(
        (a, b) =>
          Number(isParcel(a)) - Number(isParcel(b)) || (b.date ?? "").localeCompare(a.date ?? ""),
      ),
    });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due) || a.card.localeCompare(b.card));
};

/** How many of a bill's newest lines are searched for the ones behind a change. */
const NEWEST = 12;

/**
 * How far a bill's change may be from the lines behind it: the bank rounds a plan's parcels its own
 * way (25,13 then 25,11), so a bill can rise a few cents less than its new purchases.
 */
export const PARCEL_ROUNDING = 10;

/**
 * The bank's lines behind a change of `gap` on one bill, newest first: the newest lines whose sum
 * is the change, as when the sheet holds the bank's total of an earlier day; parcels after the
 * first count as oldest. First the newest in a row; else, among the newest `NEWEST`, the fewest
 * (the bank may date a purchase days before it shows it). A sum that is exact wins; failing that,
 * one up to `PARCEL_ROUNDING` off, the nearest. Null when nothing adds up, as when the bank changed
 * or took off a charge.
 */
export const linesBehind = (lines: readonly BankCardLine[], gap: Cents): BankCardLine[] | null => {
  if (gap === 0) return null;
  // A later parcel belongs to an older purchase, though the bank dates it in this cycle (or ahead).
  const later = (l: BankCardLine) => Number((l.installment ?? 1) > 1);
  const newest = lines.toSorted((a, b) => {
    if (later(a) !== later(b)) return later(a) - later(b);
    if (!a.date || !b.date) return Number(!a.date) - Number(!b.date);
    return b.date.localeCompare(a.date);
  });
  const pool = newest.slice(0, NEWEST);
  for (const slack of [0, PARCEL_ROUNDING]) {
    let run = 0;
    for (const [i, l] of newest.entries()) {
      run += l.amount;
      if (Math.abs(run - gap) <= slack) return newest.slice(0, i + 1);
    }
    let best: { mask: number; off: number; count: number; age: number } | null = null;
    for (let mask = 1; mask < 1 << pool.length; mask++) {
      let total = 0;
      let count = 0;
      let age = 0;
      for (const [i, l] of pool.entries())
        if (mask & (1 << i)) {
          total += l.amount;
          count++;
          age += i;
        }
      const off = Math.abs(total - gap);
      if (off > slack) continue;
      if (
        !best ||
        off < best.off ||
        (off === best.off && (count < best.count || (count === best.count && age < best.age)))
      )
        best = { mask, off, count, age };
    }
    const found = best?.mask ?? 0;
    if (found !== 0) return pool.filter((_, i) => found & (1 << i));
  }
  return null;
};

/** A checking-account movement: positive comes in, negative goes out. */
export interface BankMovement {
  readonly date: LocalDate;
  readonly amount: Cents;
  readonly description: string;
  /** The bank account it happened in, so a move between two of the owner's accounts is seen. */
  readonly account?: string;
  /** The bank's id for it, so a decision about it (launched, ignored) sticks. */
  readonly id?: string;
  /** The bank lists it but has not confirmed it yet. */
  readonly pending?: boolean;
}

/** Bank text without numbers and punctuation: "PIX RECEBIDO 0710 FULANO" → "pix recebido fulano". */
export const originKey = (description: string): string =>
  description
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();

/** How far apart the two sides of a move between the owner's accounts may be dated. */
export const TRANSFER_DAYS = 2;

/** Paying a card bill from the account: the bills are checked on their own. */
const BILL_PAYMENT = /gastos? cart(?:[aã]o)?\b|pagamento (de )?fatura|pagto\.? fatura/i;
export const isBillPayment = (description: string): boolean => BILL_PAYMENT.test(description);

/**
 * The bank giving a card bill payment back to the account ("Ressarcimento - pagamento cartão",
 * when an automatic debit took more than the bill): the payment was no sheet line, nor is this.
 * A purchase paid with a debit card and refunded ("pagamento com cartão") is not one.
 */
const BILL_PAYMENT_BACK =
  /(ressarcimento|estorno|devolu[cç][aã]o)\b.*pagamento (de )?(cart[aã]o|fatura)/i;

/**
 * The account's automatic investment: the bank sweeps what is left into it and back when a
 * payment needs it, and its yield stays in it. The account balance the sheet follows already
 * counts it, so none of these moves is an Entrada or a Saída.
 */
const AUTO_INVEST = /aplic(?:a[cç][aã]o)?\.?\s+aut/i;
export const isAutoInvest = (description: string): boolean => AUTO_INVEST.test(description);

/** What an account pays on the money kept in it: "Rendimentos" at the bank and in the sheet. */
export const isYield = (description: string): boolean =>
  /^rendimentos?\b/.test(normalizeName(description)) && !isAutoInvest(description);

/** Money someone sent: never what pays a yield's line, whatever its value (yields.ts). */
const SENT = /(?<![a-z])(pix|ted|doc|transf[a-z]*)(?![a-z])/i;
const mayPay = (m: BankMovement, l: SheetLine): boolean =>
  !(l.amount > 0 && isYield(l.description) && SENT.test(m.description));

/**
 * Money put in or taken out of a Reserva or Cofrinho inside the account ("Dinheiro reservado
 * Viagem", "Dinheiro retirado Cofrinho"): the account's balance counts what it keeps there
 * (`reservedBalances`), so it is the owner's money staying put. The bank used to list each such
 * move twice, both sides in the account; now it often lists only the side with the Cofrinho's
 * name, so a lone line is still a move and never an Entrada or a Diário.
 */
const RESERVE_MOVE = /^dinheiro (reservado|retirado)\b/;
export const isReserveMove = (description: string): boolean =>
  RESERVE_MOVE.test(normalizeName(description));

/** How far apart the bank's date and the sheet's day may be, as in Actual Budget's matching. */
export const MATCH_DAYS = 7;

/**
 * What an account moved today that yesterday's Saldo cannot hold yet, so the balance read now
 * compares with it. The automatic investment is the account's own money. A card bill the bank
 * debits after its due day (a holiday, a slow posting) is not today's: the sheet took it out on
 * the due day, so the money set aside for it is already gone from yesterday's Saldo. Nor is any
 * movement the sheet already holds on an earlier day: the bank sometimes dates again today what
 * left days ago, and if it did leave today, the sheet took it out before yesterday's Saldo too.
 * A card bill the bank lists as pending on its due day is not off the balance yet either: the
 * bank schedules the automatic debit in the morning and takes the money later in the day.
 * `all` is every account's movements, so a sheet line goes to the movement that really took it.
 */
export const movedToday = (
  ledger: Ledger,
  today: LocalDate,
  movements: readonly BankMovement[],
  all: readonly BankMovement[] = movements,
): Cents => {
  const billsPaid = ledger
    .filter((r) => diffDays(r.date, today) >= 1 && diffDays(r.date, today) <= MATCH_DAYS)
    .map((r) => add(ZERO, ...r.saida.items.filter(isCardItem).map((i) => i.amount)));
  const mine = movements.filter((m) => m.date === today);
  const earlier = new Set(
    mine.length === 0
      ? []
      : matchMovements(ledger, all, today)
          .pairs.filter((p) => p.line.date < today)
          .map((p) => p.movement),
  );
  return add(
    ZERO,
    ...mine
      .filter(
        (m) =>
          !earlier.has(m) &&
          !isAutoInvest(m.description) &&
          !isReserveMove(m.description) &&
          !(m.pending && m.amount < 0 && BILL_PAYMENT.test(m.description)) &&
          !(
            m.amount < 0 &&
            BILL_PAYMENT.test(m.description) &&
            billsPaid.some((b) => b === -m.amount)
          ),
      )
      .map((m) => m.amount),
  );
};

/** One line of the sheet a movement can stand for, signed like the movement. */
export interface SheetLine {
  readonly date: LocalDate;
  readonly column: Column;
  readonly section: string | null;
  readonly description: string;
  readonly amount: Cents;
}

/**
 * The sheet's lines of one column; a cell without a note counts as one line of its total. A
 * Diário forecast is not a line: no movement stands for it.
 */
const sheetLines = (
  date: LocalDate,
  column: Column,
  cell: { amount: Cents; items: readonly NoteItem[] },
): SheetLine[] => {
  const sign = column === "entrada" ? 1 : -1;
  const items =
    cell.items.length > 0
      ? cell.items.filter((i) => !isForecastItem(i))
      : cell.amount === 0
        ? []
        : [{ amount: cell.amount, description: "", section: null }];
  return items
    .filter((i) => i.amount !== 0)
    .map((i) => ({
      date,
      column,
      section: i.section,
      description: i.description,
      amount: cents(sign * i.amount),
    }));
};

export interface Matching {
  /** Movements up to today the sheet should have: no transfers, no card bill payments. */
  readonly open: readonly BankMovement[];
  /** Those with no sheet line, oldest first. */
  readonly unmatched: readonly BankMovement[];
  /** Each movement and the one sheet line it was matched to. */
  readonly pairs: readonly { readonly movement: BankMovement; readonly line: SheetLine }[];
  /** Sheet lines no movement took (card bills aside: no movement pays them one by one). */
  readonly free: readonly SheetLine[];
  /** Money moved between two linked accounts: what left one and came into the other. */
  readonly transfers: readonly { readonly out: BankMovement; readonly in: BankMovement }[];
  /** Every movement that only moved the owner's money: between his accounts or inside one. */
  readonly inner: ReadonlySet<BankMovement>;
}

/**
 * Who a Pix or TED went to or came from, as the bank writes it after "Pix enviado" or "Pix
 * recebido"; null for anything else, or for a name too short to tell people apart.
 */
export const party = (description: string): string | null => {
  const m = normalizeName(description).match(
    /^(?:pix|ted|transferencia)\s+(?:enviad[oa]|recebid[oa])\s+(?:-\s*(?:(?:des|rem):?\s+)?)?([a-z ]+)/,
  );
  const words = m?.[1]?.trim().split(/\s+/) ?? [];
  return words.length >= 2 ? words.join(" ") : null;
};

/**
 * `party` cut to two words and the third one's initial: banks cut a long name at different
 * lengths, so "Maria Exemplo S" and "Maria Exemplo Silva" are the same person.
 */
const self = (description: string): string | null => {
  const [first, second, third] = party(description)?.split(" ") ?? [];
  return third ? `${first} ${second} ${third[0]}` : null;
};

const differentPeople = (a: string, b: string): boolean => {
  const [x, y] = [self(a), self(b)];
  return x !== null && y !== null && x !== y;
};

/** Two texts of one inner move: the same, or one is the other plus a name ("... Reserva"). */
const sameMove = (a: string, b: string): boolean => {
  const [x, y] = [normalizeName(a), normalizeName(b)];
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `);
};

/** The Cofrinho money came out of, as Mercado Pago writes it ("Dinheiro retirado Cofrinho X"). */
const withdrawnFrom = (description: string): string | null =>
  /^dinheiro retirado\s+(\S.*)$/i.exec(description.trim())?.[1]?.trim() ?? null;

/** What left the Cofrinho, as Mercado Pago lists it when it keeps part of it at the withdrawal. */
const RELEASE = /^libera[cç][aã]o de dinheiro$/i;

/** Either side of money put in or taken out of a Cofrinho: the bank may list only one, or late. */
export const isPotMove = (description: string): boolean =>
  isReserveMove(description) || RELEASE.test(description.trim());

/**
 * At most what the bank can keep of a Cofrinho withdrawal: income tax is 22,5% at most, and only
 * of the yield, which is part of what left.
 */
const KEPT_MAX = 0.225;

/** Who a movement is with: the person of a Pix however each bank writes it, else its text. */
export const originOf = (description: string): string =>
  self(description) ?? originKey(description);

/**
 * The bank's account movements against the sheet. A movement matches a sheet line of the same
 * amount, same direction, within MATCH_DAYS; each sheet line answers for one movement only, the
 * closest in date first; what is left may still be two lines of one sheet day added up. Money
 * moved between two linked accounts (the same amount out of one and into another within
 * TRANSFER_DAYS, or both sides with the same text in one account), any Pix to or from the name
 * seen on both sides of such a move, the account's automatic investment, card bill payments and
 * the bank giving one back never reach the sheet as such, so they are left out. A Cofrinho
 * withdrawal the bank kept part of is one such move, plus what it kept, which is a movement.
 *
 * Of two equal movements as near to a line, the one `launched` from Para lançar takes it: the line
 * is its own, and the other one still has none.
 */
export const matchMovements = (
  ledger: Ledger,
  movements: readonly BankMovement[],
  today: LocalDate,
  launched: (m: BankMovement) => boolean = () => false,
): Matching => {
  const pool = ledger.flatMap((r) =>
    [
      ...sheetLines(r.date, "entrada", r.entrada),
      ...sheetLines(r.date, "saida", r.saida),
      ...sheetLines(r.date, "diario", r.diario),
    ].map((line) => ({ line, used: false })),
  );
  const transfers: { out: BankMovement; in: BankMovement }[] = [];
  const moved = new Set<BankMovement>(movements.filter((m) => isReserveMove(m.description)));
  const own = new Set<string>();
  const outs = movements.filter((m) => m.amount < 0);
  for (const m of movements) {
    if (m.amount <= 0 || m.account === undefined || moved.has(m)) continue;
    const other = outs.find(
      (o) =>
        !moved.has(o) &&
        o.account !== undefined &&
        o.amount === -m.amount &&
        Math.abs(diffDays(o.date, m.date)) <= TRANSFER_DAYS &&
        // Within one account only when both sides say the same: a bank shows an inner move twice,
        // and money put in a Reserva of the account comes as "Dinheiro reservado" plus the same
        // text with the Reserva's name (its money already counts in the account's balance).
        (o.account !== m.account || sameMove(o.description, m.description)) &&
        // Not a Pix to someone else: both sides of a move name the same person, when they name one.
        !differentPeople(o.description, m.description),
    );
    if (!other) continue;
    moved.add(m);
    moved.add(other);
    transfers.push({ out: other, in: m });
    const who = self(m.description);
    if (who !== null && who === self(other.description)) own.add(who);
  }
  // Money taken out of a Cofrinho can come a little short: Mercado Pago lists what left it
  // ("Liberação de dinheiro") and, apart, the smaller sum that reached the account ("Dinheiro
  // retirado Cofrinho X", a move already). Both are one move inside the account; only what the
  // bank kept is gone.
  const kept: BankMovement[] = [];
  for (const m of movements) {
    const pot = withdrawnFrom(m.description);
    if (m.amount <= 0 || pot === null) continue;
    const out = outs.find(
      (o) =>
        !moved.has(o) &&
        o.account === m.account &&
        RELEASE.test(o.description.trim()) &&
        -o.amount >= m.amount &&
        m.amount >= -o.amount * (1 - KEPT_MAX) &&
        Math.abs(diffDays(o.date, m.date)) <= TRANSFER_DAYS,
    );
    if (!out) continue;
    moved.add(m);
    moved.add(out);
    if (out.amount + m.amount < 0)
      kept.push({
        ...out,
        amount: cents(out.amount + m.amount),
        description: `Desconto resgate ${pot}`,
      });
  }
  // A Pix to oneself in two parts and one back for the sum (or the other way round): the same
  // person on all three sides, within TRANSFER_DAYS, adding up to nothing.
  for (const m of movements) {
    const who = party(m.description);
    if (moved.has(m) || who === null) continue;
    const near = movements.filter(
      (o) =>
        o !== m &&
        !moved.has(o) &&
        Math.sign(o.amount) === -Math.sign(m.amount) &&
        Math.abs(diffDays(o.date, m.date)) <= TRANSFER_DAYS &&
        party(o.description) === who,
    );
    const pair = near.flatMap((a, i) =>
      near
        .slice(i + 1)
        .filter((b) => a.amount + b.amount === -m.amount)
        .map((b) => [a, b] as const),
    )[0];
    if (!pair) continue;
    moved.add(m);
    for (const o of pair) moved.add(o);
    const me = self(m.description);
    if (me !== null) own.add(me);
  }
  // The name on both sides of those moves is the owner's: a Pix to or from it is his own money
  // moving, even while the account on the other side is a few days behind at the bank.
  for (const m of movements) {
    const who = self(m.description);
    if (who !== null && own.has(who)) moved.add(m);
  }
  const open = [...movements, ...kept].filter(
    (m) =>
      diffDays(m.date, today) >= 0 &&
      m.amount !== 0 &&
      !moved.has(m) &&
      !(m.amount < 0 && BILL_PAYMENT.test(m.description)) &&
      !(m.amount > 0 && BILL_PAYMENT_BACK.test(m.description)) &&
      !isAutoInvest(m.description),
  );
  const candidates = open
    .flatMap((m) =>
      pool
        .filter(
          (p) =>
            p.line.amount === m.amount &&
            Math.abs(diffDays(p.line.date, m.date)) <= MATCH_DAYS &&
            mayPay(m, p.line),
        )
        .map((p) => ({ m, p, distance: Math.abs(diffDays(p.line.date, m.date)) })),
    )
    .sort((a, b) => a.distance - b.distance || Number(launched(b.m)) - Number(launched(a.m)));
  const pairs: { movement: BankMovement; line: SheetLine }[] = [];
  const matched = new Set<BankMovement>();
  for (const { m, p } of candidates) {
    if (matched.has(m) || p.used) continue;
    p.used = true;
    matched.add(m);
    pairs.push({ movement: m, line: p.line });
  }
  // One transfer can pay two lines of the same day: R$ 988,87 for "car 890,37" and "pharmacy 98,50".
  for (const m of open) {
    if (matched.has(m)) continue;
    const near = pool.filter(
      (p) =>
        !p.used &&
        Math.sign(p.line.amount) === Math.sign(m.amount) &&
        Math.abs(diffDays(p.line.date, m.date)) <= MATCH_DAYS &&
        mayPay(m, p.line),
    );
    const pair = near.flatMap((a, i) =>
      near
        .slice(i + 1)
        .filter((b) => b.line.date === a.line.date && a.line.amount + b.line.amount === m.amount)
        .map((b) => [a, b] as const),
    )[0];
    if (!pair) continue;
    for (const p of pair) p.used = true;
    matched.add(m);
  }
  return {
    open,
    unmatched: open.filter((m) => !matched.has(m)).sort((a, b) => a.date.localeCompare(b.date)),
    pairs,
    free: pool.filter((p) => !p.used).map((p) => p.line),
    transfers,
    inner: moved,
  };
};

/** Movements up to today with no sheet line; see `matchMovements`. */
export const unmatchedMovements = (
  ledger: Ledger,
  movements: readonly BankMovement[],
  today: LocalDate,
): BankMovement[] => [...matchMovements(ledger, movements, today).unmatched];

/** A whole day went by without a read: what the bank moved since may be missing from Para lançar. */
export const STALLED_DAYS = 2;

export interface StalledBank {
  readonly label: string;
  /** The last day Meu Pluggy read it. */
  readonly since: LocalDate;
}

/**
 * Banks Meu Pluggy has not read for STALLED_DAYS days or more, the one read longest ago first. A
 * bank with more than one connection is said once, by its oldest read; one never read yet is a new
 * link, not a stall.
 */
export const stalledBanks = (
  reads: readonly { readonly label: string; readonly readOn: LocalDate | null }[],
  today: LocalDate,
): StalledBank[] => {
  const oldest = new Map<string, LocalDate>();
  for (const { label, readOn } of reads) {
    if (readOn === null) continue;
    const at = oldest.get(label);
    if (at === undefined || readOn < at) oldest.set(label, readOn);
  }
  return [...oldest]
    .filter(([, since]) => diffDays(since, today) >= STALLED_DAYS)
    .map(([label, since]) => ({ label, since }))
    .sort((a, b) => a.since.localeCompare(b.since) || a.label.localeCompare(b.label));
};
