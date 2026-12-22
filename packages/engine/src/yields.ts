import { type BankMovement, isReserveMove, isYield, MATCH_DAYS, matchMovements } from "./bank.ts";
import { addDays, diffDays, type LocalDate, weekday } from "./date.ts";
import type { Ledger } from "./ledger.ts";
import { add, type Cents, cents, sub, ZERO } from "./money.ts";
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
const STILL_PAYS = 30;

const isWorkingDay = (d: LocalDate) => weekday(d) !== 0 && weekday(d) !== 6;

/** Working days after `from` up to `until`, DAYS_MAX at most. */
const workingDays = (from: LocalDate, until: LocalDate): number => {
  let n = 0;
  for (let d = until; d > from && n < DAYS_MAX; d = addDays(d, -1)) if (isWorkingDay(d)) n++;
  return n;
};

export interface UnlistedYield {
  readonly account: string;
  /** Today's yields already in the sheet: in the bank's balance, not in yesterday's Saldo. */
  readonly launched: Cents;
  /** What the sheet still misses; null when that is nothing, or too much to be a yield. */
  readonly missing: (BankMovement & { readonly id: string }) | null;
}

/**
 * The yield a bank adds to the balance and never lists: Mercado Pago stopped listing what its
 * Cofrinhos pay, so the sheet falls some cents behind on each working day. It is measured, never
 * worked out from a rate: it is what the balance has over the sheet (`check`, which already counts
 * Para lançar), when every account was read today, no line of the sheet explains it, and one
 * account alone is known to pay yields or to keep a Cofrinho. The rate only says whether the gap
 * is small enough. It goes on the last working day; what today has of it already is not asked again.
 */
export const unlistedYield = (
  ledger: Ledger,
  today: LocalDate,
  movements: readonly BankMovement[],
  check: Pick<SaldoCheck, "date" | "diff" | "stale" | "waiting">,
  accounts: readonly { readonly id: string; readonly balance: Cents }[],
): UnlistedYield | null => {
  // Planned lines the bank is late with are the whole gap; today's ones only may be.
  if (check.diff <= 0 || check.stale.length > 0 || check.waiting.some((w) => w.date <= check.date))
    return null;
  const paid = movements.filter((m) => m.amount > 0 && isYield(m.description));
  const [account, other] = accounts
    .flatMap((a) => {
      const seen = movements
        .filter((m) => m.account === a.id && (paid.includes(m) || isReserveMove(m.description)))
        .map((m) => m.date)
        .sort()
        .at(-1);
      return seen ? [{ ...a, seen }] : [];
    })
    .sort((a, b) => b.seen.localeCompare(a.seen));
  // With two such accounts the gap does not say which one paid.
  if (!account || (other && diffDays(other.seen, account.seen) < STILL_PAYS)) return null;

  let date = today;
  while (!isWorkingDay(date)) date = addDays(date, -1);
  const listed = paid.filter((m) => m.account === account.id).map((m) => m.date);
  // The bank listed that day's: the gap is not it.
  if (listed.some((d) => d >= date)) return null;

  const { free } = matchMovements(ledger, movements, today);
  const launched = add(
    ZERO,
    ...free
      .filter((l) => l.date === today && l.column === "entrada" && isYield(l.description))
      .map((l) => l.amount),
  );
  const missing = sub(check.diff, launched);
  if (missing < 0) return null;
  // Spending typed by hand that the bank has not taken yet leaves the same gap.
  const typed = free
    .filter(
      (l) =>
        l.column === "diario" &&
        l.date <= check.date &&
        diffDays(l.date, check.date) < MATCH_DAYS &&
        l.amount !== 0,
    )
    .slice(-WAITING_MAX);
  if (fewestMaking(typed, (l) => -l.amount, missing).length > 0) return null;

  const inSheet = ledger
    .filter((r) => r.date <= date && r.entrada.items.some((i) => isYield(i.description)))
    .map((r) => r.date);
  const last = [...listed, ...inSheet].sort().at(-1);
  const days = last === undefined ? 1 : Math.max(1, workingDays(last, date));
  const found = missing > 0 && missing <= Math.floor(account.balance * DAY_MAX * days);
  return {
    account: account.id,
    launched,
    missing: found
      ? {
          date,
          amount: cents(missing),
          description: "Rendimentos",
          account: account.id,
          // A gap that grew is another item, and so is a second yield on one day.
          id: `${account.id}:${date}:${launched}:${missing}`,
        }
      : null,
  };
};
