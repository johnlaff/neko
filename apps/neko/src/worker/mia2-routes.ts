import type Anthropic from "@anthropic-ai/sdk";
import { type LocalDate, todayIn } from "@neko/engine";
import * as Sentry from "@sentry/cloudflare";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { institutionOf } from "../shared/institutions.ts";
import type { Mia2Line, ProjectionResponse } from "../shared/types.ts";
import type { AppEnv, Env } from "./env.ts";
import { CAP_MICRO_USD, ledgerMonth, recordUsage, spentThisMonth } from "./mia.ts";
import type { TurnDeps } from "./mia2.ts";
import { raiseNotice } from "./notices.ts";
import { getProjection } from "./pipeline.ts";
import { loadPrefs, MiaPrefsBody, savePrefs } from "./prefs.ts";
import { loadSettings } from "./settings.ts";
import type { Readings } from "./sources.ts";

/**
 * /api/mia2 (specs/004-mia): asking her, her previous conversations, what she remembers, her voice
 * and the marks on an answer. Behind the session like the rest (index.ts). The Anthropic SDK and
 * the modules that use it load on the first request that needs them, never at start-up.
 */
export const mia2Routes = new Hono<AppEnv>();

/** Mia 2 needs the API key, the token her agent reads the Neko with, and this site's address. */
export const mia2On = (env: Env) =>
  Boolean(env.ANTHROPIC_API_KEY && env.MIA_MCP_TOKEN && env.SITE_URL);

/** First day of the next month, when a paused Mia comes back. */
export const nextMonthStart = (today: string) => {
  const [y = 0, m = 1] = today.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
};

const clientOf = async (key: string): Promise<Anthropic> => {
  const { default: Sdk } = await import("@anthropic-ai/sdk");
  return new Sdk({ apiKey: key });
};

const jsonBody = async <T>(
  c: { req: { json: () => Promise<unknown> } },
  schema: z.ZodType<T>,
): Promise<T> => {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new HTTPException(400);
  return parsed.data;
};

/** What a turn takes from the Worker besides the question. */
const turnDeps = async (
  env: Env,
  client: Anthropic,
  today: LocalDate,
  data: () => Promise<ProjectionResponse>,
): Promise<Omit<TurnDeps, "write">> => {
  const [{ memoria }, { ownName: dono }] = await Promise.all([
    loadPrefs(env.DB),
    loadSettings(env.DB),
  ]);
  // Read once, when first asked for; without it the answer only says less about itself.
  let read: Promise<ProjectionResponse | null> | null = null;
  const once = () => {
    read ??= data().catch((e) => {
      console.error("mia2 readings", e);
      return null;
    });
    return read;
  };
  return {
    client,
    db: env.DB,
    today,
    now: () => new Date(),
    memoria,
    dono,
    voz: Boolean(env.ELEVENLABS_API_KEY),
    readings: async () => {
      const d = await once();
      return d && readingsOf(d);
    },
    mainCard: async () => (await once())?.projection.cards.find((x) => x.usual)?.card.name ?? null,
    record: (model, usage) => recordUsage(env.DB, today, new Date())(model, usage),
  };
};

const readingsOf = ({ sheet, bank }: ProjectionResponse): Readings => ({
  planilha: sheet.readAt,
  bancos: bank?.syncedAt ?? null,
  nomes: [...new Set((bank?.limits ?? []).map((l) => institutionOf(l.card)?.name ?? l.card))],
});

/** Base64 of a picture made small by the app; the API takes up to 5 MB. */
const MAX_PHOTO = 4_000_000;
const SessionId = z.string().regex(/^sesn_[A-Za-z0-9]{8,64}$/);
const AskBody = z
  .object({
    pergunta: z.string().trim().max(1000),
    sessao: SessionId.optional(),
    foto: z
      .object({
        tipo: z.literal("image/jpeg"),
        dados: z
          .string()
          .min(1)
          .max(MAX_PHOTO)
          .regex(/^[A-Za-z0-9+/]+={0,2}$/),
      })
      .optional(),
  })
  .refine((b) => b.pergunta !== "" || b.foto !== undefined);

/**
 * One question, answered as NDJSON lines while her agent works (mia2.ts). The turn runs to its end
 * even when the phone leaves, so her calls are answered, the answer is kept and the cost is booked.
 */
mia2Routes.post("/", async (c) => {
  const { ANTHROPIC_API_KEY: key, MIA_MCP_TOKEN: token, SITE_URL: site } = c.env;
  if (!key || !token || !site) throw new HTTPException(404);
  const ask = await jsonBody(c, AskBody);
  const today = todayIn(new Date());
  const spent = await spentThisMonth(c.env.DB, today);
  if (spent >= CAP_MICRO_USD) return c.json({ pausadaAte: nextMonthStart(today) }, 429);
  const [client, { ensureSetup, runTurn }] = await Promise.all([
    clientOf(key),
    import("./mia2.ts"),
  ]);
  const setup = await ensureSetup(client, c.env.DB, site, token);
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  let open = true;
  const write = (line: Mia2Line) => {
    if (!open) return;
    writer.write(encoder.encode(`${JSON.stringify(line)}\n`)).catch(() => {
      open = false;
    });
  };
  const deps = await turnDeps(c.env, client, today, () => getProjection(c.env, today));
  const turn = runTurn({ ...deps, write }, setup, ask)
    .catch((e) => {
      console.error("mia2", e);
      Sentry.captureException(e);
      write({ t: "erro", motivo: "falha" });
    })
    .finally(() => writer.close().catch(() => undefined));
  c.executionCtx.waitUntil(turn);
  return new Response(readable, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
});

/** Stop: her turn is interrupted; the open answer ends on its own and keeps what she said. */
mia2Routes.post("/parar", async (c) => {
  const { ANTHROPIC_API_KEY: key } = c.env;
  if (!mia2On(c.env) || !key) throw new HTTPException(404);
  const { sessao } = await jsonBody(c, z.object({ sessao: SessionId }));
  const { stopTurn } = await import("./mia2.ts");
  if (!(await stopTurn(await clientOf(key), c.env.DB, sessao))) throw new HTTPException(404);
  return c.body(null, 204);
});

/** Her latest routine while it is news (routines.ts): the app shows each once, then it is a chat. */
mia2Routes.get("/rotina", async (c) => {
  if (!mia2On(c.env)) return c.json({ rotina: null });
  const [{ loadRoutine }, { secondsOf }] = await Promise.all([
    import("./routines.ts"),
    import("./voice.ts"),
  ]);
  const rotina = await loadRoutine(c.env.DB, todayIn(new Date()));
  if (!rotina || !c.env.ELEVENLABS_API_KEY) return c.json({ rotina });
  const segundos = secondsOf(rotina.partes, rotina.tipo);
  return c.json({ rotina: { ...rotina, ...(segundos > 0 ? { segundos } : {}) } });
});

/** The API key, or 404 while Mia 2 is off. */
const keyOf = (env: Env): string => {
  if (!mia2On(env) || !env.ANTHROPIC_API_KEY) throw new HTTPException(404);
  return env.ANTHROPIC_API_KEY;
};

/** Conversas: every conversation, her routines among them, newest first. */
mia2Routes.get("/conversas", async (c) => {
  const { listConversations } = await import("./conversations.ts");
  return c.json(await listConversations(c.env.DB));
});

mia2Routes.get("/conversas/:id", async (c) => {
  const { loadConversation } = await import("./conversations.ts");
  const voice = Boolean(c.env.ELEVENLABS_API_KEY);
  const found = await loadConversation(c.env.DB, c.req.param("id"), voice);
  if (!found) throw new HTTPException(404);
  return c.json(found);
});

/** Deletes one, at Anthropic and here. One already gone is as good as deleted. */
mia2Routes.delete("/conversas/:id", async (c) => {
  const key = keyOf(c.env);
  const { deleteConversation } = await import("./conversations.ts");
  await deleteConversation(await clientOf(key), c.env.DB, c.req.param("id"));
  return c.body(null, 204);
});

/** Deletes them all, a step at a time: `restam` says how many are left to ask for. */
mia2Routes.delete("/conversas", async (c) => {
  const key = keyOf(c.env);
  const { deleteAllConversations } = await import("./conversations.ts");
  return c.json(await deleteAllConversations(await clientOf(key), c.env.DB));
});

/** Gostei / Não gostei on one answer; never its words or amounts. */
mia2Routes.post("/avaliar", async (c) => {
  const { RatingBody, saveRating } = await import("./conversations.ts");
  const body = await jsonBody(c, RatingBody);
  if (!(await saveRating(c.env.DB, body, new Date().toISOString()))) throw new HTTPException(404);
  return c.body(null, 204);
});

/** "Ouvir": the answer in her voice, as MP3; paid once, then kept with the conversation. */
mia2Routes.post("/ouvir", async (c) => {
  const key = c.env.ELEVENLABS_API_KEY;
  if (!key) throw new HTTPException(404);
  const { sessao, n } = await jsonBody(
    c,
    z.object({ sessao: SessionId, n: z.number().int().min(1) }),
  );
  const [{ loadParts }, { speak, spokenText, VoiceCap }] = await Promise.all([
    import("./conversations.ts"),
    import("./voice.ts"),
  ]);
  const answer = await loadParts(c.env.DB, sessao, n);
  const spoken = answer ? spokenText(answer.partes, answer.tipo) : "";
  if (!spoken) throw new HTTPException(404);
  const today = todayIn(new Date());
  try {
    const audio = await speak(
      { db: c.env.DB, key, fetch },
      { session: sessao, n, spoken },
      ledgerMonth(today),
    );
    return c.body(audio, 200, { "content-type": "audio/mpeg" });
  } catch (e) {
    if (e instanceof VoiceCap) return c.json({ pausadaAte: nextMonthStart(today) }, 429);
    throw e;
  }
});

/** "O que a Mia lembra", read from her memory at Anthropic. */
mia2Routes.get("/lembrancas", async (c) => {
  const key = keyOf(c.env);
  const { listMemories } = await import("./memory.ts");
  const [{ memoria }, lembrancas] = await Promise.all([
    loadPrefs(c.env.DB),
    clientOf(key).then((client) => listMemories(client, c.env.DB)),
  ]);
  return c.json({ ligada: memoria, lembrancas });
});

mia2Routes.delete("/lembrancas", async (c) => {
  const key = keyOf(c.env);
  const { deleteAllMemories } = await import("./memory.ts");
  await deleteAllMemories(await clientOf(key), c.env.DB);
  return c.body(null, 204);
});

mia2Routes.delete("/lembrancas/:id", async (c) => {
  const key = keyOf(c.env);
  const { deleteMemory } = await import("./memory.ts");
  await deleteMemory(await clientOf(key), c.env.DB, c.req.param("id"));
  return c.body(null, 204);
});

/** Desfazer under "Anotei"; 409 when the note already changed. */
mia2Routes.post("/lembrancas/desfazer", async (c) => {
  const key = keyOf(c.env);
  const note = await jsonBody(
    c,
    z.object({ texto: z.string().min(1).max(4000), caminho: z.string().startsWith("/").max(400) }),
  );
  const { undoNote } = await import("./memory.ts");
  if (!(await undoNote(await clientOf(key), c.env.DB, note))) throw new HTTPException(409);
  return c.body(null, 204);
});

/** "Antes de conversar com a Mia" read, and "Lembrar entre conversas". */
mia2Routes.put("/preferencias", async (c) => {
  await savePrefs(c.env.DB, await jsonBody(c, MiaPrefsBody));
  return c.json(await loadPrefs(c.env.DB));
});

/**
 * Sunday's week and the 1st's month, by Mia herself (routines.ts), once the banks are fresh: her
 * answer waits on the Mia screen and the phone is told. Any other day, and past the month's cap,
 * nothing happens.
 */
export const miaRoutine = async (env: Env) => {
  const { ANTHROPIC_API_KEY: key, MIA_MCP_TOKEN: token, SITE_URL: site } = env;
  const today = todayIn(new Date());
  if (!key || !token || !site) return;
  const routines = await import("./routines.ts");
  if (!routines.routineFor(today)) return;
  const spent = await spentThisMonth(env.DB, today);
  if (spent >= CAP_MICRO_USD) return;
  const [client, { ensureSetup }] = await Promise.all([clientOf(key), import("./mia2.ts")]);
  const data = await getProjection(env, today);
  const closed = routines.closedKey(today);
  const month = data.projection.months.find(
    (m) => `${m.year}-${String(m.month).padStart(2, "0")}` === closed,
  );
  await routines.runRoutine({
    ...(await turnDeps(env, client, today, async () => data)),
    setup: await ensureSetup(client, env.DB, site, token),
    tom: month && month.result < 0 ? "neg" : null,
    notify: (r) => raiseNotice(env, "mia", today, routines.routineReminder(r)),
  });
};
