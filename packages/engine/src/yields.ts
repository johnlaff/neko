import {
  type BankMovement,
  isPotMove,
  isReserveMove,
  isYield,
  MATCH_DAYS,
  matchMovements,
  type SheetLine,
} from "./bank.ts";
import { addDays, diffDays, isBankDay, type LocalDate } from "./date.ts";
import type { Ledger } from "./ledger.ts";
import type { Cents } from "./money.ts";
import { fewestMaking, type SaldoCheck, WAITING_MAX } from "./queue.ts";

/**
 * The most an account pays in one working day, as a share of its balance: R$ 0,70 on each
 * R$ 1.000,00, above what a CDB of 120% of the CDI pays. A bigger gap is something else, and the
 * Saldo asks about it.
 */
const DAY_MAX = 0.0007;
/** After a working week with no yield in the sheet the gap may hold anything: the Saldo asks. */
const DAYS_MAX = 5;
/** An account that last paid this many days before another one did no longer pays. */
const STILL_PAYS = 60;

/** Working days after `from` up to `until`, DAYS_MAX at most. */
const bankDays = (from: LocalDate, until: LocalDate): number => {
  let n = 0;
  for (let d = until; d > from && n < DAYS_MAX; d = addDays(d, -1)) if (isBankDay(d)) n++;
  return n;
};

/**
 * The yield a bank adds to the balance and never lists: Mercado Pago stopped listing what its
 * Cofrinhos pay, so the sheet falls some cents behind on each working day. It is measured, never
 * worked out from a rate: it is what the balance has over the sheet (`check`, which already counts
 * Para lançar), on the last working day, one per day. The rate only says whether the gap is small
 * enough. Anything else that could be in the gap leaves it to the Saldo: a bank not read today, a
 * line of the sheet or a movement (`open`: pending or ignored) it may come from, a Cofrinho moved
 * today, two accounts that pay.
 */
export const unlistedYield = (
  ledger: Ledger,
  today: LocalDate,
  movements: readonly BankMovement[],
  check: Pick<SaldoCheck, "date" | "diff" | "stale" | "waiting">,
  accounts: readonly { readonly id: string; readonly balance: Cents }[],
  open: readonly BankMovement[] = [],
): (BankMovement & { readonly id: string }) | null => {
  const gap = check.diff;
  // Planned lines the bank is late with are the whole gap; today's ones only may be.
  if (gap <= 0 || check.stale.length > 0 || check.waiting.some((w) => w.date <= check.date))
    return null;

  const listed = movements.filter((m) => m.amount > 0 && isYield(m.description));
  const [account, other] = accounts
    .flatMap((a) => {
      const seen = movements
        .filter((m) => m.account === a.id && (listed.includes(m) || isReserveMove(m.description)))
        .map((m) => m.date)
        .sort()
        .at(-1);
      return seen ? [{ ...a, seen }] : [];
    })
    .sort((a, b) => b.seen.localeCompare(a.seen));
  // With two such accounts the gap does not say which one paid.
  if (!account || (other && diffDays(other.seen, account.seen) < STILL_PAYS)) return null;
  // Money taken out of a Cofrinho today: the bank may keep part of it, or list it in halves.
  const moved = [...movements, ...open].filter((m) => m.account === account.id && m.date === today);
  if (moved.some((m) => isPotMove(m.description))) return null;

  let date = today;
  while (!isBankDay(date)) date = addDays(date, -1);
  // The days the bank listed one or the sheet has one. That day's is there: the gap is not it.
  const days = [
    ...listed.filter((m) => m.account === account.id).map((m) => m.date),
    ...ledger
      .filter((r) => r.date <= today && r.entrada.items.some((i) => isYield(i.description)))
      .map((r) => r.date),
  ].sort();
  const last = days.at(-1);
  if (last !== undefined && last >= date) return null;

  // Money that may be in the gap: what the bank showed and is not in the sheet, and what the sheet
  // has today and the bank did not show.
  if (open.some((m) => m.amount > 0 && m.amount <= gap)) return null;
  const { free } = matchMovements(ledger, movements, today);
  const small = free.filter((l) => l.amount !== 0 && Math.abs(l.amount) <= gap);
  if (small.some((l) => l.date === today && l.column === "entrada")) return null;
  // Spending in the sheet that the bank has not taken yet leaves the same gap.
  const spent = small.filter(
    (l: SheetLine) =>
      l.amount < 0 && l.date <= check.date && diffDays(l.date, check.date) < MATCH_DAYS,
  );
  if (spent.length > WAITING_MAX || fewestMaking(spent, (l) => -l.amount, gap).length > 0)
    return null;

  const worth = last === undefined ? 1 : bankDays(last, date);
  if (gap > Math.floor(account.balance * DAY_MAX * worth)) return null;
  return {
    date,
    amount: gap,
    description: "Rendimentos",
    account: account.id,
    // A gap that grew is another item: the value the owner saw is not the one to launch.
    id: `${account.id}:${date}:${gap}`,
  };
};
