import { type LocalDate, localDate, type PointsEvent, pointsLedger, todayIn } from "@neko/engine";
import { z } from "zod";
import { type PointsView, pointsView } from "../shared/points.ts";

/** Livelo's points from what is kept so far (inbox.ts, saveReading); null before its first balance. */
export const loadPoints = async (db: D1Database, today: LocalDate): Promise<PointsView | null> => {
  const { results } = await db
    .prepare("SELECT kind, at, date, who, points, balance FROM livelo_event")
    .all<PointsEvent>();
  const ledger = pointsLedger(results, today);
  return ledger && pointsView(ledger, today);
};

const Points = z.number().int().positive().max(1_000_000_000);

/**
 * What the owner's phone read on Livelo's own page, signed in there by the owner: the balance and
 * what expires, nothing else of it. A balance of 0 is how that page looks before it loads.
 */
export const PointsReading = z
  .object({
    /** The phone's name for this reading, so the same one sent again changes nothing. */
    id: z.uuid(),
    /** Seconds since it was read: it is ordered among the e-mails, and the phone's clock may be wrong. */
    ago: z.number().int().nonnegative().max(31_536_000),
    balance: Points,
    /** Null when the page says there is nothing to expire. */
    expiring: z
      .object({
        points: Points,
        // Only days that exist, so localDate has nothing to refuse.
        date: z.iso.date().transform((s) => localDate(s)),
      })
      .nullable(),
  })
  .refine((r) => (r.expiring?.points ?? 0) <= r.balance);
export type PointsReading = z.infer<typeof PointsReading>;

/**
 * Keeps a reading as two events of the instant it was made; false when what expires was already over
 * then. Sent again, as after an answer that got lost, it changes nothing.
 */
export const saveReading = async (
  db: D1Database,
  { id, ago, balance, expiring }: PointsReading,
  now: Date,
): Promise<boolean> => {
  const made = new Date(now.getTime() - ago * 1_000);
  const today = todayIn(made);
  if (expiring && expiring.date < today) return false;
  const at = made.toISOString();
  const insert = db.prepare(
    "INSERT INTO livelo_event (id, kind, at, date, who, points, balance) VALUES (?, ?, ?, ?, NULL, ?, ?) ON CONFLICT (id) DO NOTHING",
  );
  await db.batch([
    insert.bind(`leitura:${id}:saldo`, "saldo", at, today, 0, balance),
    insert.bind(
      `leitura:${id}:vencimento`,
      "vencimento",
      at,
      expiring?.date ?? today,
      expiring?.points ?? 0,
      null,
    ),
  ]);
  return true;
};
