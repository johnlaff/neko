import {
  addDays,
  adjustCardDraft,
  adjustKey,
  type CardConfig,
  type CellDraft,
  cents,
  type Draft,
  EntryError,
  type LocalDate,
  localDate,
  MAX_INSTALLMENTS,
  type Placement,
  placeDraft,
  todayIn,
} from "@neko/engine";
import { Hono } from "hono";
import { z } from "zod";
import { type QueueItemView, SALDO_KEY, saldoView, typedLines } from "../shared/queue.ts";
import type { BankView } from "../shared/types.ts";
import { retryD1 } from "./d1.ts";
import type { AppEnv, Env } from "./env.ts";
import { accessToken, WRITE_SCOPES } from "./google.ts";
import { getProjection } from "./pipeline.ts";
import { loadSettings, saveSettings } from "./settings.ts";
import {
  begunEntry,
  commitEntry,
  doneEntry,
  googleSheets,
  healOrphans,
  previewEntry,
  undoEntry,
  WriteError,
  writeForecast,
} from "./writer.ts";

/**
 * Launching into the sheet (specs/005-lancamentos, Fase 2): preview, launch, undo, and the answers
 * to Para lançar. Only on the owner's tap, one write at a time, and never with writing switched
 * off in Ajustes. The app sends drafts, never cells: the cells come from the engine here.
 */

const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .transform((s) => localDate(s));
const Money = z.number().int().nonnegative().max(100_000_000_00);
const Text = z.string().trim().min(1).max(80);
const Line = z.object({
  date: Day,
  column: z.enum(["entrada", "saida", "diario"]),
  section: z.string().max(40).nullable(),
  description: z.string().max(120),
  amount: Money,
});

export const DraftSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("new"),
    kind: z.enum([
      "entrada",
      "diario",
      "conta",
      "investimento",
      "reserva",
      "resgate",
      "saida",
      "cartao",
    ]),
    amount: Money,
    date: Day,
    description: Text,
    card: z.string().max(60).optional(),
    installments: z.number().int().min(1).max(MAX_INSTALLMENTS).optional(),
  }),
  z.object({
    type: z.literal("fix"),
    line: Line,
    amount: Money,
    date: Day,
    description: Text,
  }),
  z.object({
    type: z.literal("card"),
    card: Text,
    bills: z
      .array(z.object({ due: Day, was: Money, amount: Money }))
      .min(1)
      .max(30),
    also: z
      .array(z.object({ line: Line, amount: Money }))
      .max(30)
      .optional(),
  }),
  z.object({
    type: z.literal("forecast"),
    value: Money,
    days: z.array(Day).min(1).max(800),
  }),
  z.object({
    type: z.literal("advance"),
    amount: Money,
    date: Day,
    description: Text,
    payback: Line,
  }),
  z.object({
    type: z.literal("parte"),
    person: z.string().trim().min(1).max(40),
    description: Text,
    days: z
      .array(z.object({ date: Day, amount: Money, line: Line.optional() }))
      .min(1)
      .max(40),
  }),
]);

const Preview = z.object({ draft: DraftSchema });
const Adjust = z.object({ due: Day, amount: Money });
/**
 * A queue key's longest: a card item names each bill it moves, and a purchase in 12 parcels moves
 * 12 bills (`card:<name>:<due>=<was>><amount>,…`).
 */
const KEY_MAX = 2000;

const Commit = z.object({
  id: z.string().uuid(),
  draft: DraftSchema,
  /** From a preview the owner saw; without it, the write checks each line's value as it goes. */
  fingerprints: z.array(z.string().max(64)).max(60).optional(),
  key: z.string().max(KEY_MAX).optional(),
  /** Outro valor on a card bill (`QueueItemView.adjust`): the value typed for the bill due `due`. */
  adjust: Adjust.optional(),
});

/** What is being typed, before Lançar: the same body, with nothing to write yet. */
const Typing = Commit.pick({ draft: true, key: true, adjust: true });

/** The same draft whatever order its keys came in. */
const canonical = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(canonical)
    : v !== null && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x !== undefined)
            .toSorted(([a], [b]) => a.localeCompare(b))
            .map(([k, x]) => [k, canonical(x)]),
        )
      : v;
const same = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/**
 * Outro valor (specs/005-lancamentos): the bill takes the value the owner typed, and its payback
 * follows. Built here from the item as Neko read it, never from figures the app sent: the app's
 * draft must be one of the item's options as they are now. `quiet` is the gap left between the
 * value typed and the bank's (engine `adjustKey`), kept so the item does not come back for it.
 */
export const adjustedLaunch = (
  queue: readonly QueueItemView[],
  key: string | undefined,
  sent: Draft,
  adjust: { readonly due: LocalDate; readonly amount: number },
  entryId: string,
): { draft: Draft; quiet: string | null } => {
  const item = key === undefined ? undefined : queue.find((i) => i.key === key);
  const draft = item?.options.find((o) => o.draft !== null && same(o.draft, sent))?.draft;
  const bill = draft?.type === "card" ? draft.bills.find((b) => b.due === adjust.due) : undefined;
  if (!item?.adjust || item.adjust.due !== adjust.due || draft?.type !== "card" || !bill)
    throw new WriteError("a fatura mudou no banco agora há pouco; confira e lance de novo");
  const amount = cents(adjust.amount);
  if (amount === bill.was)
    throw new WriteError("a planilha já tem esse valor; se o banco está errado, use Ignorar");
  return {
    draft: adjustCardDraft(draft, adjust.due, amount, item.adjust.ahead),
    quiet: adjustQuiet(draft, adjust, entryId),
  };
};

/**
 * The gap Outro valor keeps quiet, from the draft the app sent (the bank's figure is its bill's
 * amount): the same for the first send and a retry, whose item has already left the queue.
 */
export const adjustQuiet = (
  sent: Draft,
  adjust: { readonly due: LocalDate; readonly amount: number },
  entryId: string,
): string | null => {
  const bill = sent.type === "card" ? sent.bills.find((b) => b.due === adjust.due) : undefined;
  return sent.type === "card" && bill
    ? adjustKey(sent.card, adjust.due, cents(adjust.amount), bill.amount, entryId)
    : null;
};

/** How long a write may hold the lock: a crashed one frees it by itself. */
const LOCK_MS = 120_000;

/** How long a write waits for the one before it: a launch takes a few seconds. */
const LOCK_WAIT_MS = 25_000;
const LOCK_POLL_MS = 400;

/**
 * One write at a time across every request: the Saldo check must see only its own change. A
 * second write waits its turn instead of failing: a double tap or a retry after a dropped
 * connection then reports the first write (same id) rather than an error.
 */
export const withLock = async <T>(
  db: D1Database,
  run: () => Promise<T>,
  wait = LOCK_WAIT_MS,
): Promise<T> => {
  const until = Date.now() + wait;
  for (;;) {
    const now = Date.now();
    const got = await db
      .prepare(
        "INSERT INTO setting (key, value) VALUES ('write_lock', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE CAST(setting.value AS INTEGER) < ?",
      )
      .bind(String(now + LOCK_MS), now)
      .run();
    if ((got.meta.changes ?? 0) > 0) break;
    if (now >= until) throw new Busy();
    await new Promise((r) => setTimeout(r, Math.min(LOCK_POLL_MS, Math.max(until - now, 1))));
  }
  try {
    return await run();
  } finally {
    await db.prepare("DELETE FROM setting WHERE key = 'write_lock'").run();
  }
};

export class Busy extends Error {}

/** Writing is switched off in Ajustes. */
export class WritingOff extends Error {}

/**
 * A write to the sheet, on its turn: the switch in Ajustes is read again there, because it may have
 * gone off while the write waited for the one before it.
 */
export const writeTurn = <T>(db: D1Database, run: () => Promise<T>, wait?: number): Promise<T> =>
  withLock(
    db,
    async () => {
      if (!(await loadSettings(db)).writing) throw new WritingOff();
      return run();
    },
    wait,
  );

/**
 * A write keeps going when the phone loses the connection: the request would otherwise be
 * cancelled between the journal and the read back. Sending the same id again then reports it.
 */
const finish = <T>(
  c: { executionCtx: { waitUntil(p: Promise<unknown>): void } },
  work: Promise<T>,
): Promise<T> => {
  try {
    c.executionCtx.waitUntil(work.catch(() => undefined));
  } catch {
    // Tests call the app without an execution context.
  }
  return work;
};

const writerApi = async (env: Env) => {
  const key = env.NEKO_WRITER_SERVICE_ACCOUNT_JSON;
  if (!key) return null;
  return googleSheets(env.SHEET_ID, await accessToken(key, Date.now(), WRITE_SCOPES));
};

const place = (draft: CellDraft, cards: readonly CardConfig[]): Placement[] => {
  try {
    return placeDraft(draft, cards);
  } catch (e) {
    if (e instanceof EntryError) throw new WriteError(e.message);
    throw e;
  }
};

/**
 * An item already launched, asked again under another id: a screen still on an old reading (the one
 * after the launch failed) or a second device. The queue offers no launched item, so it is never a
 * new purchase; Desfazer takes the decision away and the item can go again.
 */
export const refuseLaunched = async (db: D1Database, key: string, id: string): Promise<void> => {
  const taken = await db
    .prepare("SELECT 1 FROM queue_decision WHERE key = ? AND state = 'launched' AND entry_id <> ?")
    .bind(key, id)
    .first();
  if (taken) throw new WriteError("este item já está na planilha. Leia a planilha de novo");
};

/**
 * An id names one write of one item: sent for another item (two equal Pix, the answer to the first
 * lost), it would report the first one's write as if the second were in the sheet.
 */
export const refuseReused = async (db: D1Database, key: string, id: string): Promise<void> => {
  const other = await db
    .prepare("SELECT 1 FROM queue_decision WHERE entry_id = ? AND state = 'launched' AND key <> ?")
    .bind(id, key)
    .first();
  if (other) throw new WriteError("este lançamento é de outro item. Leia a planilha de novo");
};

/**
 * What the screen asked to launch still waits, by the sheet and the banks as they are now: an item
 * typed into the sheet by hand meanwhile, or a Saldo that moved, is not written a second time.
 */
export const stillWaits = (
  bank: Pick<BankView, "queue" | "saldo"> | null | undefined,
  key: string,
): boolean => {
  if (!key.startsWith(SALDO_KEY)) return bank?.queue?.some((i) => i.key === key) ?? false;
  const saldo = saldoView(bank?.saldo);
  return saldo?.key === key && saldo.draft !== null;
};

const WRITING_OFF = { error: "writing-off", message: "lançar está desligado em Ajustes" };

export const entries = new Hono<AppEnv>();

entries.onError((err, c) => {
  if (err instanceof Busy)
    return c.json(
      { error: "busy", message: "outro lançamento está gravando. Espere e tente de novo" },
      409,
    );
  if (err instanceof WriteError) return c.json({ error: "write", message: err.message }, 422);
  if (err instanceof WritingOff) return c.json(WRITING_OFF, 409);
  throw err;
});

/** Writing must be on, and the writer key set, before anything is read for a write. */
entries.use(async (c, next) => {
  if (!c.env.NEKO_WRITER_SERVICE_ACCOUNT_JSON)
    return c.json({ error: "writing-off", message: "o Neko ainda não pode gravar" }, 503);
  if (!(await loadSettings(c.env.DB)).writing) return c.json(WRITING_OFF, 409);
  await next();
});

/** What launching would change, read from the sheet now; nothing is written. */
entries.post("/preview", async (c) => {
  const { draft } = Preview.parse(await c.req.json());
  // The Diário previsto reads and checks each day itself when it writes: nothing to preview.
  if (draft.type === "forecast") return c.json({ parts: [] });
  const { cardsKnown } = await getProjection(c.env, todayIn(new Date()));
  const api = await writerApi(c.env);
  if (!api) throw new WriteError("o Neko ainda não pode gravar");
  const parts = await previewEntry(api, place(draft as CellDraft, cardsKnown));
  return c.json({ parts });
});

/**
 * What the lines of the sheet go from and to while the owner types (Lançar à mão, Ajustar, Outro
 * valor). From the days Neko already read, so a value typed digit by digit never spends Google's
 * reads: the write checks the cells again anyway.
 */
entries.post("/lines", async (c) => {
  const { draft, key, adjust } = Typing.parse(await c.req.json());
  if (draft.type === "forecast") return c.json({ lines: [] });
  const data = await getProjection(c.env, todayIn(new Date()));
  const typed = adjust
    ? adjustedLaunch(data.bank?.queue ?? [], key, draft as Draft, adjust, "").draft
    : (draft as Draft);
  try {
    const lines = typedLines(typed as CellDraft, data.projection, data.cardsKnown);
    if (!lines) throw new WriteError("a planilha ainda não tem esse dia");
    return c.json({ lines });
  } catch (e) {
    if (e instanceof EntryError) throw new WriteError(e.message);
    throw e;
  }
});

/** Launches a draft whose preview the owner saw; the same id sent twice writes once. */
entries.post("/", async (c) => {
  const body = Commit.parse(await c.req.json());
  const env = c.env;
  const sent = body.draft as Draft;
  // Everything is checked on its turn, and the decision kept before the next write starts, so the
  // same item never passes twice.
  const launch = () =>
    writeTurn(env.DB, async () => {
      // Sent again after a dropped connection (the first one may have been writing until now), the
      // item is gone from the queue: the write it already made is reported, and its decisions kept,
      // from what the request says.
      const finished = await doneEntry(env.DB, body.id);
      if (finished) {
        if (body.key) {
          await refuseReused(env.DB, body.key, body.id);
          await remember(body.key, body.adjust ? adjustQuiet(sent, body.adjust, body.id) : null);
        }
        return finished;
      }
      const api = await writerApi(env);
      if (!api) throw new WriteError("o Neko ainda não pode gravar");
      await healOrphans(env.DB, api, new Date(Date.now() - LOCK_MS).toISOString());
      if (body.key) {
        await refuseReused(env.DB, body.key, body.id);
        await refuseLaunched(env.DB, body.key, body.id);
      }
      // Read on its turn, with what the write before it left in the sheet.
      const data = await getProjection(env, todayIn(new Date()));
      // An attempt cut short may have written its cells: it goes on, whatever the queue says now.
      if (body.key && !stillWaits(data.bank, body.key) && !(await begunEntry(env.DB, body.id)))
        throw new WriteError("este item mudou ou já está na planilha. Leia a planilha de novo");
      const { draft, quiet } = body.adjust
        ? adjustedLaunch(data.bank?.queue ?? [], body.key, sent, body.adjust, body.id)
        : { draft: sent, quiet: null };
      const result = await (draft.type === "forecast"
        ? writeForecast(env.DB, api, body.id, draft.days, draft.value)
        : commitEntry(env.DB, api, body.id, place(draft, data.cardsKnown), body.fingerprints));
      if (result.state === "done" && body.key) {
        await remember(body.key, quiet);
        await learnSavings(
          env.DB,
          data.bank?.queue?.find((i) => i.key === body.key),
          draft,
        );
      }
      return result;
    });
  /** The item leaves the queue; Desfazer takes the decision away with the launch (by entry_id). */
  const remember = async (key: string, quiet: string | null) => {
    const at = new Date().toISOString();
    await retryD1(() =>
      env.DB.batch([
        env.DB.prepare(
          "INSERT INTO queue_decision (key, state, entry_id, created_at) VALUES (?, 'launched', ?, ?) ON CONFLICT(key) DO UPDATE SET state = 'launched', entry_id = excluded.entry_id, created_at = excluded.created_at",
        ).bind(key, body.id, at),
        ...(quiet
          ? [
              env.DB.prepare(
                "INSERT INTO queue_decision (key, state, entry_id, created_at) VALUES (?, 'ignored', ?, ?) ON CONFLICT(key) DO NOTHING",
              ).bind(quiet, body.id, at),
            ]
          : []),
      ]),
    );
  };
  return c.json(await finish(c, launch()));
});

/** A Pix launched as savings: the next one from the same origin is proposed as savings. */
const learnSavings = async (db: D1Database, item: QueueItemView | undefined, draft: Draft) => {
  if (item?.kind !== "diario" || draft.type !== "new" || draft.kind !== "reserva") return;
  const origin = item.origin ?? "";
  const settings = await loadSettings(db);
  if (origin !== "" && !settings.savedOrigins.includes(origin))
    await saveSettings(db, {
      ...settings,
      savedOrigins: [...settings.savedOrigins, origin].slice(-100),
    });
};

/**
 * The Diário previsto, from Ajustes: every day from today to the end of the last year tab gets
 * `value` (the days the owner wrote in stay as they are), and 0 takes Neko's forecast away. The
 * value is saved only once the sheet has it.
 */
entries.post("/previsto", async (c) => {
  const { value, id } = z
    .object({ value: Money.max(10_000_00), id: z.string().uuid().optional() })
    .parse(await c.req.json());
  const env = c.env;
  const today = todayIn(new Date());
  const data = await getProjection(env, today);
  const last = Math.max(
    ...Object.keys(data.sheet.tabs)
      .filter((t) => /^\d{4}$/.test(t))
      .map(Number),
  );
  const days: LocalDate[] = [];
  for (let d = today; d.slice(0, 4) <= String(last); d = addDays(d, 1)) days.push(d);
  if (days.length === 0) throw new WriteError("a planilha não tem a aba deste ano");
  const api = await writerApi(env);
  if (!api) throw new WriteError("o Neko ainda não pode gravar");
  // The app's id makes a retry after a dropped connection report the first write, not redo it.
  const entryId = id ?? crypto.randomUUID();
  const fill = () =>
    writeTurn(env.DB, async () => {
      const again = await begunEntry(env.DB, entryId);
      const result = await writeForecast(env.DB, api, entryId, days, cents(value));
      if (result.state === "done" && !again) await keep(result.entryId);
      return result;
    });
  const keep = async (entry: string) => {
    const settings = await loadSettings(env.DB);
    const undo = {
      entry,
      dailyForecast: settings.dailyForecast,
      since: settings.previstoSince,
    };
    await saveSettings(
      env.DB,
      value > 0
        ? { ...settings, dailyForecast: value, previstoSince: today, previstoUndo: undo }
        : { ...settings, previstoSince: null, previstoUndo: undo },
    );
  };
  return c.json(await finish(c, fill()));
});

/** Puts every cell back as it was, if the owner did not change it since; the item comes back. */
entries.post("/:id/undo", async (c) => {
  const id = z.string().uuid().parse(c.req.param("id"));
  const env = c.env;
  const api = await writerApi(env);
  if (!api) throw new WriteError("o Neko ainda não pode gravar");
  const undo = async () => {
    const result = await writeTurn(env.DB, async () => {
      const undone = await undoEntry(env.DB, api, id);
      await env.DB.prepare("DELETE FROM queue_decision WHERE entry_id = ?").bind(id).run();
      return undone;
    });
    // Desfazer after filling or changing the Diário previsto puts its setting back too.
    const settings = await loadSettings(env.DB);
    const before = settings.previstoUndo;
    if (result.state === "undone" && before?.entry === id)
      await saveSettings(env.DB, {
        ...settings,
        dailyForecast: before.dailyForecast,
        previstoSince: before.since,
        previstoUndo: null,
      });
    return result;
  };
  return c.json(await finish(c, undo()));
});

/** Para lançar answers that write nothing to the sheet: ignore an item, or say what an account is. */
export const queue = new Hono<AppEnv>();

queue.post("/ignore", async (c) => {
  const { key } = z.object({ key: z.string().min(1).max(KEY_MAX) }).parse(await c.req.json());
  await c.env.DB.prepare(
    "INSERT INTO queue_decision (key, state, entry_id, created_at) VALUES (?, 'ignored', NULL, ?) ON CONFLICT(key) DO NOTHING",
  )
    .bind(key, new Date().toISOString())
    .run();
  return c.json({ ok: true });
});

/** Desfazer after Ignorar: the item comes back. Only an ignored key; a launched one undoes by its entry. */
queue.post("/unignore", async (c) => {
  const { key } = z.object({ key: z.string().min(1).max(KEY_MAX) }).parse(await c.req.json());
  await c.env.DB.prepare("DELETE FROM queue_decision WHERE key = ? AND state = 'ignored'")
    .bind(key)
    .run();
  return c.json({ ok: true });
});

/** The review every 3 months, answered "keep it": the next one comes 3 months from today. */
queue.post("/previsto/manter", async (c) => {
  const settings = await loadSettings(c.env.DB);
  if (settings.previstoSince !== null)
    await saveSettings(c.env.DB, { ...settings, previstoSince: todayIn(new Date()) });
  return c.json({ ok: true });
});

queue.post("/account", async (c) => {
  const { account, use } = z
    .object({ account: z.string().min(1).max(64), use: z.enum(["guardado", "corrente"]) })
    .parse(await c.req.json());
  const settings = await loadSettings(c.env.DB);
  await saveSettings(c.env.DB, {
    ...settings,
    accountUse: { ...settings.accountUse, [account]: use },
  });
  return c.json({ ok: true });
});
