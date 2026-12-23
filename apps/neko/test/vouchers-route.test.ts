import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectionResponse } from "../src/shared/types.ts";
import type { VouchersView } from "../src/shared/vouchers.ts";
import type { Env } from "../src/worker/env.ts";
import worker from "../src/worker/index.ts";
import { hashToken } from "../src/worker/token.ts";
import { sqliteD1 } from "./d1.ts";

/** VR and VA from the phone's reading to the screens; a failure hides only them. */

const { vouchers: _, ...kept } = JSON.parse(
  readFileSync(join(import.meta.dirname, "../e2e/projection.json"), "utf8"),
) as ProjectionResponse;

vi.mock("../src/worker/pipeline.ts", async (original) => ({
  ...(await original<typeof import("../src/worker/pipeline.ts")>()),
  getProjection: async () => structuredClone(kept),
}));

const signedIn = async () => {
  const db = sqliteD1() as unknown as D1Database;
  const far = new Date(Date.now() + 90 * 86_400_000).toISOString();
  await db
    .prepare(
      "INSERT INTO session (id_hash, email, device, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(await hashToken("t"), "dono@example.com", "Teste", far, far, far)
    .run();
  const env = {
    ALLOWED_EMAILS: "dono@example.com",
    SESSION_SECRET: "s",
    MIA_MCP_TOKEN: "m",
    DB: db,
  } as Env;
  const call = (path: string, init: RequestInit = {}, cookie = "__Host-neko_session=t") =>
    worker.fetch(
      new Request(`https://neko.test${path}`, {
        ...init,
        headers: { cookie, "content-type": "application/json", origin: "https://neko.test" },
      }) as never,
      env,
      { waitUntil: () => undefined } as unknown as ExecutionContext,
    );
  const read = async (path: string) => {
    const res = await call(path);
    expect(res.status).toBe(200);
    return (await res.json()) as { vouchers?: VouchersView | null };
  };
  const post = (body: unknown, cookie?: string) =>
    call("/api/vouchers/reading", { method: "POST", body: JSON.stringify(body) }, cookie);
  /** What a tool of Mia's says, through the door her agent uses. */
  const tool = async (name: string) => {
    const res = await worker.fetch(
      new Request("https://neko.test/api/mcp", {
        method: "POST",
        headers: {
          authorization: "Bearer m",
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: {} },
        }),
      }) as never,
      env,
      { waitUntil: () => undefined } as unknown as ExecutionContext,
    );
    expect(res.status).toBe(200);
    return res.text();
  };
  return { db, read, post, tool };
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** 08:20 of 5 October in São Paulo. */
const now = (at = "2026-10-05T11:20:00.000Z") =>
  vi.useFakeTimers({ now: new Date(at), toFake: ["Date"] });

const meal = {
  kind: "refeicao",
  last4: "2222",
  balance: 802_00,
  daily: 32_08,
  latest: "2026-09-30",
  next: null,
  moves: [
    { date: "2026-10-05", who: "PADARIA AURORA", amount: -18_50 },
    { date: "2026-09-30", who: "Seu Benefício Caiu", amount: 880_00 },
  ],
};
const food = {
  ...meal,
  kind: "alimentacao",
  last4: "1111",
  balance: 470_55,
  daily: null,
  moves: [],
};
const reading = { ago: 2, cards: [meal, food] };

it("is on both screens, with no card before the first reading and the cards after it", async () => {
  now();
  const { read, post } = await signedIn();
  for (const path of ["/api/projection", "/api/invoices"])
    expect((await read(path)).vouchers?.cards).toEqual([]);
  const res = await post(reading);
  expect(res.status).toBe(200);
  const answer = (await res.json()) as VouchersView;
  expect(answer.source).toBe("Lido na Alelo hoje, 08:19");
  expect(answer.cards.map((c) => c.balance)).toEqual([802_00, 470_55]);
  for (const path of ["/api/projection", "/api/invoices"])
    expect((await read(path)).vouchers?.months).toEqual(answer.months);
});

it("is what Mia reads too, and before the first reading she is told nothing was read", async () => {
  now();
  const { post, tool } = await signedIn();
  expect(await tool("vales")).toMatch(/isError.{0,3}:true/);
  await post(reading);
  const said = await tool("vales");
  expect(said).toContain("2026-10-05 08:19");
  expect(said).toContain("802");
  expect(said).not.toMatch(/isError.{0,3}:true/);
});

it("still answers the screen when the cards cannot be read", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { db, read } = await signedIn();
  await db.prepare("DROP TABLE alelo_card").run();
  expect((await read("/api/projection")).vouchers).toBeUndefined();
  expect((await read("/api/invoices")).vouchers).toBeNull();
});

describe("what the phone read on Alelo's site", () => {
  const rows = (v: VouchersView) => v.months.flatMap((m) => m.rows.map((r) => [r.day, r.amount]));

  it("changes nothing when it is sent again, and joins the next one to what was kept", async () => {
    now();
    const { read, post } = await signedIn();
    await post(reading);
    const once = (await read("/api/projection")).vouchers;
    now("2026-10-05T12:20:00.000Z");
    await post({ ...reading, ago: 3_602 });
    expect((await read("/api/projection")).vouchers).toEqual(once);
    now("2026-11-05T11:20:00.000Z");
    const moves = [
      { date: "2026-11-04", who: "CANTINA DA PRACA", amount: -44_00 },
      { date: "2026-10-05", who: "PADARIA AURORA", amount: -18_50 },
    ];
    const res = await post({ ago: 0, cards: [{ ...meal, balance: 700_00, moves }] });
    const later = (await res.json()) as VouchersView;
    expect(later.cards.map((c) => c.balance)).toEqual([700_00]);
    expect(rows(later)).toEqual([
      ["4 nov", -44_00],
      ["5 out", -18_50],
      ["30 set", 880_00],
    ]);
  });

  it("does not let an older reading that arrives late undo a newer one", async () => {
    now();
    const { read, post } = await signedIn();
    await post(reading);
    await post({ ago: 600, cards: [{ ...meal, balance: 1_00, moves: [] }] });
    const v = (await read("/api/projection")).vouchers;
    expect(v?.cards.map((c) => c.balance)).toEqual([802_00, 470_55]);
    expect(v && rows(v)).toHaveLength(2);
  });

  it.each([
    ["no card", { cards: [] }],
    ["a card of another kind", { cards: [{ ...meal, kind: "cultura" }] }],
    ["a whole card number", { cards: [{ ...meal, last4: "5067000011112222" }] }],
    ["a balance that is not in cents", { cards: [{ ...meal, balance: 802.5 }] }],
    ["a balance below zero", { cards: [{ ...meal, balance: -1 }] }],
    ["a day that does not exist", { cards: [{ ...meal, next: "2026-02-30" }] }],
    [
      "a movement with no store",
      { cards: [{ ...meal, moves: [{ date: "2026-10-05", who: "", amount: -1 }] }] },
    ],
    ["a reading of the future", { ago: -60 }],
  ])("refuses %s and keeps nothing", async (_, body) => {
    now();
    const { read, post } = await signedIn();
    expect((await post({ ...reading, ...body })).status).toBe(400);
    expect((await read("/api/projection")).vouchers?.cards).toEqual([]);
  });

  it("is only for who is signed in", async () => {
    const { read, post } = await signedIn();
    expect((await post(reading, "")).status).toBe(401);
    expect((await read("/api/projection")).vouchers?.cards).toEqual([]);
  });
});
