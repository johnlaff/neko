import { addDays, type LocalDate } from "@neko/engine";
import { z } from "zod";
import { storiesOf } from "../shared/stories.ts";
import type { MomentsView, ProjectionResponse, Story } from "../shared/types.ts";

/**
 * Which moment shows now (specs/009-momentos): at most one a day and three a month, besides "Virar o
 * mês" and the year. What was opened or dismissed is kept in one settings row, so it does not come
 * back on another device, and stays a week to see again in Mês. Nothing goes to the sheet.
 */

const KEY = "moments";
/** Moments a month, "Virar o mês" and the year apart. */
const A_MONTH = 3;
/** Days an opened moment stays in Mês. */
const AGAIN_DAYS = 7;
/** More than two years of ids: enough for a goal not to come twice in its year. */
const KEEP = 100;

export interface SeenMoment {
  readonly id: string;
  readonly day: string;
  /** As it was shown; dropped once its week in Mês is over. */
  readonly story?: Story | undefined;
}

export const MomentSeenBody = z.object({
  id: z
    .string()
    .regex(/^(mes|ano|reserva|parcela|dias):/)
    .max(200),
});

/** The row as it is written, so a mark can tell whether another one got there first. */
const load = async (db: D1Database): Promise<{ raw: string | null; seen: SeenMoment[] }> => {
  const row = await db
    .prepare("SELECT value FROM setting WHERE key = ?")
    .bind(KEY)
    .first<{ value: string }>();
  return { raw: row?.value ?? null, seen: row ? (JSON.parse(row.value) as SeenMoment[]) : [] };
};

const free = (s: { readonly id: string }) => /^(mes|ano):/.test(s.id);

/** The moment to show and the ones to see again, from every story there is a reason for today. */
export const pickMoments = (
  stories: readonly Story[],
  seen: readonly SeenMoment[],
  today: LocalDate,
  on: boolean,
): MomentsView => {
  const ids = new Set(seen.map((s) => s.id));
  const month = today.slice(0, 7);
  const full = seen.filter((s) => !free(s) && s.day.slice(0, 7) === month).length >= A_MONTH;
  const now =
    !on || seen.some((s) => s.day === today)
      ? null
      : (stories.find((s) => !ids.has(s.id) && (free(s) || !full)) ?? null);
  const since = addDays(today, -AGAIN_DAYS);
  // The month that closed has its own button in Mês, for as long as the sheet has the month.
  const recent = seen
    .flatMap((s) => (s.story && s.day > since && s.story.kind !== "mes" ? [s.story] : []))
    .reverse();
  return { now, recent };
};

export const momentsFor = async (
  db: D1Database,
  data: ProjectionResponse,
  on: boolean,
): Promise<MomentsView> =>
  pickMoments(storiesOf(data), (await load(db)).seen, data.projection.today, on);

/** Tries at writing a mark while other devices write theirs. */
const TRIES = 5;

/** Opened or dismissed, on any device; a second tap, or an id with no story today, changes nothing. */
export const markMoment = async (
  db: D1Database,
  data: ProjectionResponse,
  id: string,
): Promise<void> => {
  const { today } = data.projection;
  const story = storiesOf(data).find((s) => s.id === id);
  if (!story) return;
  const since = addDays(today, -AGAIN_DAYS);
  for (let i = 0; i < TRIES; i++) {
    const { raw, seen } = await load(db);
    if (seen.some((s) => s.id === id)) return;
    const kept = seen.map((s) => (s.day > since ? s : { id: s.id, day: s.day }));
    const next = JSON.stringify([...kept, { id, day: today, story }].slice(-KEEP));
    // Written only over what was read: two devices marking at once keep both marks.
    const put =
      raw === null
        ? db
            .prepare("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING")
            .bind(KEY, next)
        : db
            .prepare(
              "UPDATE setting SET value = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE key = ? AND value = ?",
            )
            .bind(next, KEY, raw);
    if (((await put.run()).meta.changes ?? 0) > 0) return;
  }
  throw new Error("moments: the mark was not written");
};
