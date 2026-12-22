import { SheetStructureError } from "@neko/sheet-reader";
import { describe, expect, it, vi } from "vitest";
import type { Env } from "../src/worker/env.ts";
import worker from "../src/worker/index.ts";
import { hashToken } from "../src/worker/token.ts";
import { sqliteD1 } from "./d1.ts";

vi.mock("../src/worker/pipeline.ts", async (original) => ({
  ...(await original<typeof import("../src/worker/pipeline.ts")>()),
  getProjection: async () => {
    throw new SheetStructureError("Falta a coluna Saldo.");
  },
}));

describe("a sheet out of its format", () => {
  it("says what is wrong and where to fix it", async () => {
    const db = sqliteD1() as unknown as D1Database;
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
      SHEET_ID: "planilha-de-teste",
      DB: db,
    } as unknown as Env;
    const res = await worker.fetch(
      new Request("https://neko.test/api/projection", {
        headers: { cookie: "__Host-neko_session=t" },
      }),
      env,
      { waitUntil: () => undefined, passThroughOnException: () => undefined } as never,
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: "sheet-structure",
      message: "Falta a coluna Saldo.",
      url: "https://docs.google.com/spreadsheets/d/planilha-de-teste/edit",
    });
  });
});
