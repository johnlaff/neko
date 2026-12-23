import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PointsView } from "../src/shared/points.ts";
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
    return (await res.json()) as { points?: PointsView | null };
  };
  const post = (body: unknown, cookie = "__Host-neko_session=t") =>
    worker.fetch(
      new Request("https://neko.test/api/points/reading", {
        method: "POST",
        headers: { cookie, "content-type": "application/json", origin: "https://neko.test" },
        body: JSON.stringify(body),
      }) as never,
      env,
      { waitUntil: () => undefined } as unknown as ExecutionContext,
    );
  const kept = async () =>
    (await db.prepare("SELECT kind, at, date, who, points, balance FROM livelo_event").all())
      .results;
  return { db, read, post, kept };
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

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

describe("what the phone read on Livelo's page", () => {
  /** 08:20 of 5 October in São Paulo. */
  const now = () =>
    vi.useFakeTimers({ now: new Date("2026-10-05T11:20:00.000Z"), toFake: ["Date"] });

  /** Read two seconds before it gets to the Worker. */
  const made = { id: "7d9f2a54-3c1e-4b7a-9f51-0a1b2c3d4e5f", ago: 2 };
  const at = "2026-10-05T11:19:58.000Z";

  it("keeps the balance and what expires, at the time it was read, and answers with the page", async () => {
    now();
    const { post, kept } = await signedIn();
    const res = await post({
      ...made,
      balance: 1_010,
      expiring: { points: 300, date: "2027-01-31" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      balance: 1_010,
      source: "Conferido na Livelo hoje, 08:19",
      expiry: { points: 300, title: "Vencem a partir de 31 jan" },
    });
    expect(await kept()).toEqual([
      { kind: "saldo", at, date: "2026-10-05", who: null, points: 0, balance: 1_010 },
      { kind: "vencimento", at, date: "2027-01-31", who: null, points: 300, balance: null },
    ]);
  });

  it("keeps each day some expire, when the phone read the list", async () => {
    now();
    const { post, kept } = await signedIn();
    const reading = {
      ...made,
      balance: 1_010,
      expiring: {
        points: 300,
        date: "2027-01-31",
        dates: [
          { date: "2027-01-31", points: 120 },
          { date: "2027-02-14", points: 180 },
        ],
      },
    };
    const res = await post(reading);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      balance: 1_010,
      expiry: {
        points: 120,
        title: "Vencem em janeiro",
        detail: { points: 300, months: [{ name: "Janeiro" }, { name: "Fevereiro" }] },
      },
    });
    const days = [
      { kind: "vencimento", at, date: "2027-01-31", who: null, points: 120, balance: 300 },
      { kind: "vencimento", at, date: "2027-02-14", who: null, points: 180, balance: 300 },
    ];
    expect((await kept()).slice(1)).toEqual(days);
    // Sent again, it is still one reading.
    expect((await post(reading)).status).toBe(200);
    expect((await kept()).slice(1)).toEqual(days);
  });

  it("shows what the e-mails had not told as an adjustment", async () => {
    now();
    const { db, post } = await signedIn();
    await db
      .prepare(
        `INSERT INTO livelo_event (id, kind, at, date, who, points, balance)
         VALUES ('a', 'saldo', '2026-09-15T11:12:00.000Z', '2026-09-15', 'Banco Azul', 200, 1000)`,
      )
      .run();
    const view = (await (
      await post({ ...made, balance: 1_010, expiring: null })
    ).json()) as PointsView;
    expect(view.months[0]?.rows[0]).toMatchObject({ title: "Ajuste da Livelo", points: 10 });
    expect(view.expiry).toMatchObject({ points: 0, title: "Nenhum ponto a vencer" });
  });

  it("is the same reading when it is sent again: an exchange in between still counts", async () => {
    now();
    const { db, post, kept } = await signedIn();
    const reading = { ...made, balance: 1_000, expiring: { points: 300, date: "2026-10-31" } };
    expect((await post(reading)).status).toBe(200);
    await db
      .prepare(
        `INSERT INTO livelo_event (id, kind, at, date, who, points, balance)
         VALUES ('t', 'troca', '2026-10-05T12:00:00.000Z', '2026-10-05', 'PagStix', 300, NULL)`,
      )
      .run();
    vi.setSystemTime(new Date("2026-10-05T13:00:00.000Z"));
    const later = { ...reading, ago: 6_002 };
    const again = await post(later);
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ balance: 700, expiry: null });
    expect(await kept()).toHaveLength(3);
    // The same when only the second one gets here.
    await db.prepare("DELETE FROM livelo_event WHERE id LIKE 'leitura:%'").run();
    expect(await (await post(later)).json()).toMatchObject({ balance: 700, expiry: null });
  });

  it.each([
    ["a page not loaded yet", { balance: 0, expiring: null }],
    ["a balance that is no whole number", { balance: 10.5, expiring: null }],
    [
      "more to expire than there is",
      { balance: 100, expiring: { points: 101, date: "2027-01-31" } },
    ],
    ["nothing to expire on a day", { balance: 100, expiring: { points: 0, date: "2027-01-31" } }],
    ["a day that is over", { balance: 100, expiring: { points: 10, date: "2026-10-04" } }],
    ["a day that does not exist", { balance: 100, expiring: { points: 10, date: "2027-02-30" } }],
    ...(
      [
        [
          "days that do not add up",
          [
            ["2027-01-31", 5],
            ["2027-02-14", 4],
          ],
        ],
        ["days that start later than it says", [["2027-02-14", 10]]],
        [
          "a day told twice",
          [
            ["2027-01-31", 5],
            ["2027-01-31", 5],
          ],
        ],
        [
          "days out of order",
          [
            ["2027-01-31", 5],
            ["2027-03-14", 2],
            ["2027-02-14", 3],
          ],
        ],
        ["a list of no days", []],
      ] as const
    ).map(
      ([why, days]) =>
        [
          why,
          {
            balance: 100,
            expiring: {
              points: 10,
              date: "2027-01-31",
              dates: days.map(([date, points]) => ({ date, points })),
            },
          },
        ] as const,
    ),
    ["no word on what expires", { balance: 100 }],
    ["no word on when", { ago: null, balance: 100, expiring: null }],
    ["a reading of the future", { ago: -60, balance: 100, expiring: null }],
    ["a reading with no name", { id: null, balance: 100, expiring: null }],
  ])("refuses %s and keeps nothing", async (_, body) => {
    now();
    const { post, kept } = await signedIn();
    expect((await post({ ...made, ...body })).status).toBe(400);
    expect(await kept()).toEqual([]);
  });

  it("is only for who is signed in", async () => {
    const { post, kept } = await signedIn();
    expect((await post({ balance: 100, expiring: null }, "")).status).toBe(401);
    expect(await kept()).toEqual([]);
  });
});
