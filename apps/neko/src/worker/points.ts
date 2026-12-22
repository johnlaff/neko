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

/** Keeps a reading as two events of this instant; false when what expires is already over. */
export const saveReading = async (
  db: D1Database,
  { balance, expiring }: PointsReading,
  now: Date,
): Promise<boolean> => {
  const today = todayIn(now);
  if (expiring && expiring.date < today) return false;
  const at = now.toISOString();
  const insert = db.prepare(
    "INSERT INTO livelo_event (id, kind, at, date, who, points, balance) VALUES (?, ?, ?, ?, NULL, ?, ?) ON CONFLICT (id) DO NOTHING",
  );
  await db.batch([
    insert.bind(`leitura:${at}:saldo`, "saldo", at, today, 0, balance),
    insert.bind(
      `leitura:${at}:vencimento`,
      "vencimento",
      at,
      expiring?.date ?? today,
      expiring?.points ?? 0,
      null,
    ),
  ]);
  return true;
};
