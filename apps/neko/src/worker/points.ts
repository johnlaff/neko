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
    /** When the phone read it: what orders it among the e-mails, and tells the same one sent again. */
    at: z.iso.datetime().transform((s) => new Date(s)),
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
  { at: read, balance, expiring }: PointsReading,
  now: Date,
): Promise<boolean> => {
  // A phone's clock may run ahead, and nothing is read in the future.
  const made = read < now ? read : now;
  const today = todayIn(made);
  if (expiring && expiring.date < today) return false;
  const at = made.toISOString();
  const id = `leitura:${read.toISOString()}`;
  const insert = db.prepare(
    "INSERT INTO livelo_event (id, kind, at, date, who, points, balance) VALUES (?, ?, ?, ?, NULL, ?, ?) ON CONFLICT (id) DO NOTHING",
  );
  await db.batch([
    insert.bind(`${id}:saldo`, "saldo", at, today, 0, balance),
    insert.bind(
      `${id}:vencimento`,
      "vencimento",
      at,
      expiring?.date ?? today,
      expiring?.points ?? 0,
      null,
    ),
  ]);
  return true;
};
