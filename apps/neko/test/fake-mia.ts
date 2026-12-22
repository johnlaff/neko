import Anthropic from "@anthropic-ai/sdk";
import { localDate } from "@neko/engine";
import type { Mia2Line } from "../src/shared/types.ts";
import { type Ask, type Mia2Setup, runTurn } from "../src/worker/mia2.ts";
import type { sqliteD1 } from "./d1.ts";

export const SITE = "https://neko.test";
export const TODAY = localDate("2026-11-12");
export type Ev = Record<string, unknown> & { type: string };

/**
 * A fake of the Managed Agents API: hands out ids, plays one scripted event stream per question and
 * keeps every request, so a test reads what the Worker sent.
 */
export const fakeApi = (
  opts: {
    streams?: Ev[][];
    history?: Ev[];
    cost?: string[];
    title?: string;
    /** The conversation it opens. */
    session?: string;
    /** The model that conversation runs on. */
    model?: string;
    /** Answers what the fake does not know, by method and path. */
    answer?: (method: string, path: string, body: unknown, url: URL) => unknown;
  } = {},
) => {
  const sent: { method: string; path: string; body: unknown }[] = [];
  const streams = [...(opts.streams ?? [])];
  const costs = [...(opts.cost ?? ["0"])];
  let agentVersion = 0;
  let credentials = 0;
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const method = init?.method ?? "GET";
    const path = url.pathname;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    sent.push({ method, path, body });
    const json = (data: unknown) => Response.json(data);
    if (method === "POST" && path === "/v1/environments") return json({ id: "env_1" });
    if (method === "POST" && path === "/v1/memory_stores") return json({ id: "memstore_1" });
    if (method === "POST" && path === "/v1/vaults") return json({ id: "vlt_1" });
    if (method === "POST" && path === "/v1/vaults/vlt_1/credentials")
      return json({ id: `vcrd_${++credentials}` });
    if (method === "POST" && path.startsWith("/v1/vaults/vlt_1/credentials/"))
      return json({ id: path.split("/")[5] });
    if (method === "DELETE" && path.startsWith("/v1/vaults/vlt_1/credentials/"))
      return json({ id: path.split("/")[5], type: "vault_credential_deleted" });
    if (method === "POST" && path === "/v1/agents") return json({ id: "agent_1", version: 1 });
    if (method === "POST" && path === "/v1/agents/agent_1")
      return json({ id: "agent_1", version: ++agentVersion + 1 });
    if (method === "POST" && path === "/v1/sessions")
      return json({ id: opts.session ?? "sesn_0000000001" });
    if (method === "POST" && path === "/v1/messages")
      return json({
        content: [{ type: "text", text: opts.title ?? "Um título" }],
        stop_reason: "end_turn",
        usage: { input_tokens: 100, output_tokens: 10 },
      });
    if (method === "GET" && path.endsWith("/events/stream")) {
      const events = streams.shift() ?? [];
      const sse = events.map((e) => `event: message\ndata: ${JSON.stringify(e)}\n\n`).join("");
      return new Response(sse, { headers: { "content-type": "text/event-stream" } });
    }
    if (method === "POST" && path.endsWith("/events")) return json({ data: [] });
    if (method === "GET" && path.endsWith("/events")) return json({ data: opts.history ?? [] });
    if (method === "GET" && path.startsWith("/v1/sessions/")) {
      const amount = costs.length > 1 ? costs.shift() : costs[0];
      return json({
        id: path.split("/")[3],
        agent: { model: { id: opts.model ?? "claude-teste" } },
        usage: { list_cost: { amount, currency: "USD" } },
      });
    }
    const own = opts.answer?.(method, path, body, url);
    if (own !== undefined) return own instanceof Response ? own : json(own);
    return new Response(`{"type":"error","error":{"type":"not_found_error"}}`, { status: 404 });
  }) as typeof fetch;
  const client = new Anthropic({ apiKey: "test", fetch: f, maxRetries: 0 });
  return {
    client,
    sent,
    posted: (suffix: string) => sent.filter((s) => s.method === "POST" && s.path.endsWith(suffix)),
  };
};

export const SETUP: Mia2Setup = {
  environment: "env_1",
  memoryStore: "memstore_1",
  vault: "vlt_1",
  agent: "agent_1",
  version: 1,
};

/** What the Worker knows besides her: the readings, the main card and the owner's switches. */
export const KNOWN = {
  memoria: true,
  voz: false,
  dono: "",
  readings: async () => ({
    planilha: "2026-11-12T09:00:00Z",
    bancos: "2026-11-12T09:01:00Z",
    nomes: ["Azul", "Verde"],
  }),
  mainCard: async () => "Azul",
  record: async () => undefined,
};

/** What Mia already cost this month. */
export const spend = (db: ReturnType<typeof sqliteD1>, microUsd: number) =>
  db.sqlite
    .prepare(
      `INSERT INTO mia_usage (at, month, model, input_tokens, output_tokens, cache_write_tokens,
       cache_read_tokens, micro_usd) VALUES (?, ?, 'x', 0, 0, 0, 0, ?)`,
    )
    .run(`${TODAY}T10:00:00Z`, TODAY.slice(0, 7), microUsd);

export const turn = async (
  api: ReturnType<typeof fakeApi>,
  db: ReturnType<typeof sqliteD1>,
  ask: Ask,
  spentMicroUsd = 0,
  known: Partial<typeof KNOWN> = {},
  setup: Mia2Setup = SETUP,
) => {
  const lines: Mia2Line[] = [];
  if (spentMicroUsd > 0) spend(db, spentMicroUsd);
  await runTurn(
    {
      ...KNOWN,
      ...known,
      client: api.client,
      db: db as unknown as D1Database,
      today: TODAY,
      now: () => new Date("2026-11-12T15:00:00Z"),
      write: (l) => lines.push(l),
    },
    setup,
    ask,
  );
  return lines;
};

export const toolUse = (id: string, name: string, input: unknown): Ev => ({
  type: "agent.mcp_tool_use",
  id,
  name,
  input,
  mcp_server_name: "neko",
});
export const toolResult = (useId: string, data: unknown): Ev => ({
  type: "agent.mcp_tool_result",
  id: `r-${useId}`,
  mcp_tool_use_id: useId,
  content: [{ type: "text", text: JSON.stringify(data) }],
});
export const message = (id: string, text: string): Ev => ({
  type: "agent.message",
  id,
  content: [{ type: "text", text }],
});
export const idle = (type: string): Ev => ({
  type: "session.status_idle",
  id: `idle-${type}`,
  stop_reason: { type },
});
