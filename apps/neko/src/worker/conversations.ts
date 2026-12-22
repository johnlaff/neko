import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { clip, firstLineOf } from "../shared/note.ts";
import {
  MIA2_REASONS,
  type Mia2Conversa,
  type Mia2Conversas,
  type Mia2Fonte,
  type Mia2Motivo,
  type Mia2Parte,
  type Mia2Rotina,
  type Mia2Turno,
} from "../shared/types.ts";
import { secondsOf } from "./voice.ts";

/**
 * Conversas (specs/004-mia): each question and answer kept as the phone showed it, the list of the
 * previous conversations, what the owner thought of an answer, and deleting, which goes to
 * Anthropic first and only then here, so nothing is left behind there.
 */

export type RoutineKind = Mia2Rotina["tipo"];
/** How a turn that did not simply end ended. */
export type Ended = Mia2Turno["fim"];

export interface Turn {
  readonly question: string;
  readonly photo: boolean;
  readonly parts: readonly Mia2Parte[];
  readonly sources: readonly Mia2Fonte[];
  readonly ended: Ended;
}

/**
 * Keeps one turn and says its place, or null when the conversation is gone (deleted while she
 * answered). A question asked again after a failure or a stop takes the failed turn's place.
 */
export const saveTurn = async (
  db: D1Database,
  session: string,
  turn: Turn,
  at: string,
): Promise<number | null> => {
  const last = await db
    .prepare("SELECT n, question, ended FROM mia2_turn WHERE session = ? ORDER BY n DESC LIMIT 1")
    .bind(session)
    .first<{ n: number; question: string; ended: string | null }>();
  const again =
    last && (last.ended === "falhou" || last.ended === "parou") && last.question === turn.question;
  const n = !last ? 1 : again ? last.n : last.n + 1;
  const done = await db.batch([
    db
      .prepare(
        `INSERT OR REPLACE INTO mia2_turn (session, n, question, photo, parts, sources, ended, at)
         SELECT id, ?, ?, ?, ?, ?, ?, ? FROM mia2_session WHERE id = ?`,
      )
      .bind(
        n,
        turn.question,
        turn.photo ? 1 : 0,
        JSON.stringify(turn.parts),
        JSON.stringify(turn.sources),
        turn.ended,
        at,
        session,
      ),
    // An answer that took another's place takes neither its rating nor its voice.
    db.prepare("DELETE FROM mia2_rating WHERE session = ? AND n = ?").bind(session, n),
    db.prepare("DELETE FROM mia2_voice WHERE session = ? AND n = ?").bind(session, n),
  ]);
  return (done[0]?.meta.changes ?? 0) > 0 ? n : null;
};

/** The first title a conversation gets stays; a routine's comes with it. */
export const titleSession = (db: D1Database, session: string, title: string) =>
  db
    .prepare("UPDATE mia2_session SET title = ? WHERE id = ? AND title IS NULL")
    .bind(title, session)
    .run();

interface ListRow {
  readonly id: string;
  readonly title: string | null;
  readonly kind: RoutineKind | null;
  readonly tone: "neg" | null;
  readonly last_at: string;
  readonly question: string;
  readonly parts: string;
}

/** What a conversation with no title yet is called: her question, or the picture. */
const called = (title: string | null, question: string) =>
  title ?? (question ? clip(question, 60) : "Foto");

const partsOf = (json: string) => JSON.parse(json) as Mia2Parte[];

/** Enough for years at a few a week; the list has no pages. */
const MAX_LISTED = 300;

export const listConversations = async (db: D1Database): Promise<Mia2Conversas> => {
  const [rows, old] = await Promise.all([
    db
      .prepare(
        `SELECT s.id, s.title, s.kind, s.tone, s.last_at, t.question, t.parts
         FROM mia2_session s JOIN mia2_turn t ON t.session = s.id
         WHERE t.n = (SELECT MIN(n) FROM mia2_turn WHERE session = s.id)
         ORDER BY s.last_at DESC LIMIT ?`,
      )
      .bind(MAX_LISTED)
      .all<ListRow>(),
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM mia2_session WHERE id NOT IN (SELECT session FROM mia2_turn)",
      )
      .first<{ n: number }>(),
  ]);
  return {
    conversas: rows.results.map(
      (r): Mia2Conversa => ({
        id: r.id,
        titulo: called(r.title, r.question),
        linha: clip(firstLineOf(partsOf(r.parts))),
        em: r.last_at,
        tipo: r.kind,
        tom: r.tone,
      }),
    ),
    antigas: old?.n ?? 0,
  };
};

interface TurnRow {
  readonly n: number;
  readonly question: string;
  readonly photo: number;
  readonly parts: string;
  readonly sources: string;
  readonly ended: Ended;
  readonly good: number | null;
  readonly reason: Mia2Motivo | null;
}

/** One conversation whole, or null; `voice`: "Ouvir" is on, so each answer says how long it is. */
export const loadConversation = async (
  db: D1Database,
  id: string,
  voice: boolean,
): Promise<{ conversa: Mia2Conversa; turnos: Mia2Turno[] } | null> => {
  const [session, rows] = await Promise.all([
    db
      .prepare("SELECT id, title, kind, tone, last_at FROM mia2_session WHERE id = ?")
      .bind(id)
      .first<Omit<ListRow, "question" | "parts">>(),
    db
      .prepare(
        `SELECT t.n, t.question, t.photo, t.parts, t.sources, t.ended, r.good, r.reason
         FROM mia2_turn t LEFT JOIN mia2_rating r ON r.session = t.session AND r.n = t.n
         WHERE t.session = ? ORDER BY t.n`,
      )
      .bind(id)
      .all<TurnRow>(),
  ]);
  const first = rows.results[0];
  if (!session || !first) return null;
  return {
    conversa: {
      id,
      titulo: called(session.title, first.question),
      linha: clip(firstLineOf(partsOf(first.parts))),
      em: session.last_at,
      tipo: session.kind,
      tom: session.tone,
    },
    turnos: rows.results.map((r) => {
      const partes = partsOf(r.parts);
      const seconds = voice ? secondsOf(partes, r.n === 1 ? session.kind : null) : 0;
      return {
        n: r.n,
        pergunta: r.question,
        foto: r.photo === 1,
        partes,
        fontes: JSON.parse(r.sources) as Mia2Fonte[],
        fim: r.ended,
        nota: r.good === null ? null : { boa: r.good === 1, motivo: r.reason },
        ...(seconds > 0 ? { segundos: seconds } : {}),
      };
    }),
  };
};

/** The parts of one answer, for her voice; null when it is not kept. */
export const loadParts = async (db: D1Database, session: string, n: number) => {
  const row = await db
    .prepare(
      "SELECT t.parts, s.kind FROM mia2_turn t JOIN mia2_session s ON s.id = t.session WHERE t.session = ? AND t.n = ?",
    )
    .bind(session, n)
    .first<{ parts: string; kind: RoutineKind | null }>();
  return row ? { partes: partsOf(row.parts), tipo: n === 1 ? row.kind : null } : null;
};

/** POST /api/mia2/avaliar: which answer, and why; `boa: null` takes the mark back. */
export const RatingBody = z.object({
  sessao: z.string().max(80),
  n: z.number().int().min(1),
  boa: z.boolean().nullable(),
  motivo: z.enum(MIA2_REASONS).nullish(),
});

/** Whether the answer was there to be rated. */
export const saveRating = async (
  db: D1Database,
  r: z.infer<typeof RatingBody>,
  at: string,
): Promise<boolean> => {
  if (r.boa === null) {
    await db
      .prepare("DELETE FROM mia2_rating WHERE session = ? AND n = ?")
      .bind(r.sessao, r.n)
      .run();
    return true;
  }
  const done = await db
    .prepare(
      `INSERT OR REPLACE INTO mia2_rating (session, n, good, reason, at)
       SELECT session, n, ?, ?, ? FROM mia2_turn WHERE session = ? AND n = ?`,
    )
    .bind(r.boa ? 1 : 0, r.boa ? null : (r.motivo ?? null), at, r.sessao, r.n)
    .run();
  return (done.meta.changes ?? 0) > 0;
};

const statusOf = (e: unknown) => (e as { status?: number }).status;

/** Gone from Anthropic: deleted now, or already not there. A turn under way is interrupted first. */
const deleteRemote = async (client: Anthropic, id: string) => {
  try {
    await client.beta.sessions.delete(id);
  } catch (e) {
    if (statusOf(e) === 404) return;
    if (statusOf(e) !== 400 && statusOf(e) !== 409) throw e;
    await client.beta.sessions.events.send(id, { events: [{ type: "user.interrupt" }] });
    await client.beta.sessions.delete(id);
  }
};

/** Everything kept here about a conversation, her routine card on the Mia screen included. */
const forgetLocal = (db: D1Database, id: string) =>
  db.batch([
    ...["mia2_turn", "mia2_rating", "mia2_voice"].map((t) =>
      db.prepare(`DELETE FROM ${t} WHERE session = ?`).bind(id),
    ),
    db
      .prepare(
        "DELETE FROM setting WHERE key = 'mia_rotina' AND json_extract(value, '$.sessao') = ?",
      )
      .bind(id),
    db.prepare("DELETE FROM mia2_session WHERE id = ?").bind(id),
  ]);

/** Deletes one of her conversations, there and here; false when it is not one of hers. */
export const deleteConversation = async (
  client: Anthropic,
  db: D1Database,
  id: string,
): Promise<boolean> => {
  const row = await db.prepare("SELECT 1 AS ok FROM mia2_session WHERE id = ?").bind(id).first();
  if (!row) return false;
  await deleteRemote(client, id);
  await forgetLocal(db, id);
  return true;
};

/** Conversations deleted in one request: a Worker makes a bounded number of calls out. */
const DELETE_STEP = 20;

/**
 * Deletes every conversation, a step at a time; the app asks again while `restam` goes down. One
 * that Anthropic refuses stays, and the error says it did.
 */
export const deleteAllConversations = async (
  client: Anthropic,
  db: D1Database,
): Promise<{ restam: number }> => {
  const rows = await db
    .prepare("SELECT id FROM mia2_session ORDER BY last_at LIMIT ?")
    .bind(DELETE_STEP)
    .all<{ id: string }>();
  const done = await Promise.allSettled(
    rows.results.map(({ id }) => deleteConversation(client, db, id)),
  );
  const failed = done.find((d) => d.status === "rejected");
  if (failed?.status === "rejected") throw failed.reason;
  const left = await db.prepare("SELECT COUNT(*) AS n FROM mia2_session").first<{ n: number }>();
  return { restam: left?.n ?? 0 };
};
