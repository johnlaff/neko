import { cents, type Draft, localDate } from "@neko/engine";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QueueItemView } from "../src/shared/queue.ts";
import type { Env } from "../src/worker/env.ts";
import worker from "../src/worker/index.ts";
import { hashToken } from "../src/worker/token.ts";
import { sqliteD1 } from "./d1.ts";
import { fakeSheet } from "./fake-sheet.ts";

/**
 * POST /api/entries whole, with the sheet in memory: what a request does when another one, or a
 * retry of itself, is writing at the same time.
 */

const due = localDate("2026-11-12");
// Invented: a bill the sheet does not have yet, 1.500,00 at the bank.
const bill: Draft = {
  type: "card",
  card: "Visa",
  bills: [{ due, was: cents(0), amount: cents(1500_00) }],
};
const item = {
  key: "card:visa:2026-11-12=0>150000",
  options: [{ label: "", draft: bill, lines: [] }],
  adjust: { due, bank: cents(1500_00), ahead: cents(0) },
} as unknown as QueueItemView;

const world = vi.hoisted(() => ({ sheet: null as unknown }));
const sheet = () => world.sheet as ReturnType<typeof fakeSheet>;

vi.mock("../src/worker/google.ts", async (original) => ({
  ...(await original<typeof import("../src/worker/google.ts")>()),
  accessToken: async () => "token",
}));
vi.mock("../src/worker/writer.ts", async (original) => ({
  ...(await original<typeof import("../src/worker/writer.ts")>()),
  googleSheets: () => sheet().api,
}));
vi.mock("../src/worker/pipeline.ts", async (original) => ({
  ...(await original<typeof import("../src/worker/pipeline.ts")>()),
  // The item waits until the sheet has something on its line, as the real queue does.
  getProjection: async () => ({
    cardsKnown: [{ name: "Visa", closingDay: 3, dueDay: 12, closingEstimated: false }],
    bank: { queue: sheet().writes.length === 0 ? [item] : [] },
  }),
}));

const setup = async () => {
  const d1 = sqliteD1();
  const db = d1 as unknown as D1Database;
  const far = new Date(Date.now() + 86_400_000).toISOString();
  await db
    .prepare(
      "INSERT INTO session (id_hash, email, device, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(await hashToken("t"), "dono@example.com", "Teste", far, far, far)
    .run();
  const env = {
    ALLOWED_EMAILS: "dono@example.com",
    SESSION_SECRET: "s",
    NEKO_WRITER_SERVICE_ACCOUNT_JSON: "{}",
    DB: db,
  } as unknown as Env;
  const post = async (path: string, body: unknown) => {
    const res = await worker.fetch(
      new Request(`https://neko.test/api${path}`, {
        method: "POST",
        headers: {
          cookie: "__Host-neko_session=t",
          "content-type": "application/json",
          origin: "https://neko.test",
        },
        body: JSON.stringify(body),
      }) as never,
      env,
      {} as ExecutionContext,
    );
    return { status: res.status, body: await res.json() };
  };
  const decisions = () =>
    d1.sqlite.prepare("SELECT key, state, entry_id FROM queue_decision ORDER BY key").all();
  return { post, decisions };
};

const ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const launch = (id: string) => ({
  id,
  key: item.key,
  draft: bill,
  adjust: { due, amount: 1400_00 },
});

/** Holds the next write to the sheet; `writing` resolves once it has started. */
const hold = () => {
  const { api } = sheet();
  const write = api.writeCells;
  let release = () => {};
  const writing = new Promise<void>((started) => {
    api.writeCells = async (cells) => {
      api.writeCells = write;
      started();
      await new Promise<void>((r) => (release = r));
      return write(cells);
    };
  });
  return { writing, release: () => release() };
};

/** Time for a request to reach the write lock and wait there. */
const reach = () => new Promise((r) => setTimeout(r, 50));

describe("launching while another request writes", () => {
  beforeEach(() => {
    world.sheet = fakeSheet();
  });

  const together = async <T>(first: () => Promise<T>, second: () => Promise<T>) => {
    const { writing, release } = hold();
    const a = first();
    await writing;
    const b = second();
    await reach();
    release();
    return [await a, await b] as const;
  };

  it("reports the first write to a retry that waited for it, Outro valor too", async () => {
    const { post, decisions } = await setup();
    const both = await together(
      () => post("/entries", launch(ID)),
      () => post("/entries", launch(ID)),
    );
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(both[1].body).toEqual(both[0].body);
    expect(sheet().batches).toHaveLength(1);
    expect(sheet().get({ date: due, column: "saida" }).effectiveValue?.numberValue).toBe(1400);
    expect(decisions()).toEqual([
      { key: "card:visa:2026-11-12=0>150000", state: "launched", entry_id: ID },
      { key: `card:visa:2026-11-12=140000>150000:ajuste:${ID}`, state: "ignored", entry_id: ID },
    ]);
  });

  it("writes the item once when two tabs launch it together", async () => {
    const { post } = await setup();
    const both = await together(
      () => post("/entries", launch(ID)),
      () => post("/entries", launch(OTHER)),
    );
    expect(both.map((r) => r.status)).toEqual([200, 422]);
    expect(sheet().batches).toHaveLength(1);
  });

  it("gives the item back after Desfazer, even with a retry of the launch behind it", async () => {
    const { post, decisions } = await setup();
    expect((await post("/entries", launch(ID))).status).toBe(200);
    await together(
      () => post(`/entries/${ID}/undo`, {}),
      () => post("/entries", launch(ID)),
    );
    expect(decisions()).toEqual([]);
    expect(sheet().get({ date: due, column: "saida" })).toEqual({});
  });
});
