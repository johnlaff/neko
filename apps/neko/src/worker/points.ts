import { type LocalDate, localDate, type PointsEvent, pointsLedger, todayIn } from "@neko/engine";
import { z } from "zod";
import { type PointsView, pointsView } from "../shared/points.ts";

/** The page as its screens show it, and the instant (ISO) of the last thing its balance counts. */
export interface PointsRead {
  readonly at: string;
  readonly view: PointsView;
}

/** Livelo's points from what is kept so far (inbox.ts, saveReading); null before its first balance. */
export const readPoints = async (db: D1Database, today: LocalDate): Promise<PointsRead | null> => {
  const { results } = await db
    .prepare("SELECT kind, at, date, who, points, balance FROM livelo_event")
    .all<PointsEvent>();
  const ledger = pointsLedger(results, today);
  return ledger && { at: ledger.at, view: pointsView(ledger, today) };
};
export const loadPoints = async (db: D1Database, today: LocalDate): Promise<PointsView | null> =>
  (await readPoints(db, today))?.view ?? null;

const Points = z.number().int().positive().max(1_000_000_000);
// Only days that exist, so localDate has nothing to refuse.
const Day = z.iso.date().transform((s) => localDate(s));

/** Whether a list says what the page's top does: the same first day, each day once, the same sum. */
const sameAs = (
  dates: readonly { date: LocalDate; points: number }[],
  points: number,
  first: LocalDate,
) =>
  dates[0]?.date === first &&
  dates.every((d, i) => i === 0 || d.date > (dates[i - 1]?.date ?? d.date)) &&
  dates.reduce((sum, d) => sum + d.points, 0) === points;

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
        /** The first day some do. */
        date: Day,
        /** Each day, when the phone read Livelo's list too; it looks a year ahead. */
        dates: z
          .array(z.object({ date: Day, points: Points }))
          .max(400)
          .optional(),
      })
      .refine(({ points, date, dates }) => !dates || sameAs(dates, points, date))
      .nullable(),
  })
  .refine((r) => (r.expiring?.points ?? 0) <= r.balance);
export type PointsReading = z.infer<typeof PointsReading>;

/**
 * Keeps a reading as events of the instant it was made, the balance and what expires, which is one
 * event a day when the days were read (points.ts, in the engine); false when what expires was already over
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
  const expires = (key: string, date: LocalDate, points: number, all: number | null) =>
    insert.bind(`leitura:${id}:vencimento${key}`, "vencimento", at, date, points, all);
  await db.batch([
    insert.bind(`leitura:${id}:saldo`, "saldo", at, today, 0, balance),
    ...(expiring?.dates?.map((d) => expires(`:${d.date}`, d.date, d.points, expiring.points)) ?? [
      expires("", expiring?.date ?? today, expiring?.points ?? 0, null),
    ]),
  ]);
  return true;
};
