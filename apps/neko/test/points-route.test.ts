import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { ProjectionResponse } from "../src/shared/types.ts";
import type { Env } from "../src/worker/env.ts";
import worker from "../src/worker/index.ts";
import { hashToken } from "../src/worker/token.ts";
import { sqliteD1 } from "./d1.ts";

/** Pontos Livelo on the way out: both screens read them fresh, and a failure hides only them. */

const { points: _, ...kept } = JSON.parse(
  readFileSync(join(import.meta.dirname, "../e2e/projection.json"), "utf8"),
) as ProjectionResponse;

vi.mock("../src/worker/pipeline.ts", async (original) => ({
  ...(await original<typeof import("../src/worker/pipeline.ts")>()),
  getProjection: async () => structuredClone(kept),
}));

const signedIn = async () => {
  const db = sqliteD1() as unknown as D1Database;
  const far = new Date(Date.now() + 86_400_000).toISOString();
  await db
    .prepare(
      "INSERT INTO session (id_hash, email, device, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(await hashToken("t"), "dono@example.com", "Teste", far, far, far)
    .run();
  const env = { ALLOWED_EMAILS: "dono@example.com", SESSION_SECRET: "s", DB: db } as Env;
  const read = async (path: string) => {
    const res = await worker.fetch(
      new Request(`https://neko.test${path}`, {
        headers: { cookie: "__Host-neko_session=t" },
      }) as never,
      env,
      { waitUntil: () => undefined } as unknown as ExecutionContext,
    );
    expect(res.status).toBe(200);
    return (await res.json()) as { points?: { balance: number } | null };
  };
  return { db, read };
};

afterEach(() => vi.restoreAllMocks());

it.each(["/api/projection", "/api/invoices"])(
  "%s brings the points of the e-mails",
  async (path) => {
    const { db, read } = await signedIn();
    expect((await read(path)).points).toBeNull();
    await db
      .prepare(
        `INSERT INTO livelo_event (id, kind, at, date, who, points, balance)
       VALUES ('a', 'saldo', '2026-09-15T11:12:00.000Z', '2026-09-15', 'Banco Azul', 200, 1000),
              ('b', 'credito', '2026-10-01T11:12:00.000Z', '2026-10-01', 'Uber', 6, NULL)`,
      )
      .run();
    expect((await read(path)).points?.balance).toBe(1_006);
  },
);

it("still answers the screen when the points cannot be read", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { db, read } = await signedIn();
  await db.prepare("DROP TABLE livelo_event").run();
  expect((await read("/api/projection")).points).toBeUndefined();
  expect((await read("/api/invoices")).points).toBeNull();
});
