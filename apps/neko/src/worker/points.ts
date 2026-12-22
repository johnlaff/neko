import { type LocalDate, type PointsEvent, pointsLedger } from "@neko/engine";
import { type PointsView, pointsView } from "../shared/points.ts";

/** Livelo's points from the e-mails kept so far (inbox.ts); null before its first balance. */
export const loadPoints = async (db: D1Database, today: LocalDate): Promise<PointsView | null> => {
  const { results } = await db
    .prepare("SELECT kind, at, date, who, points, balance FROM livelo_event")
    .all<PointsEvent>();
  const ledger = pointsLedger(results, today);
  return ledger && pointsView(ledger, today);
};
