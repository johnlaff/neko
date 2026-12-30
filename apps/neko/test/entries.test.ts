import { cents, type Draft, localDate } from "@neko/engine";
import { describe, expect, it } from "vitest";
import { type QueueItemView, saldoKey } from "../src/shared/queue.ts";
import {
  adjustedLaunch,
  adjustQuiet,
  Busy,
  DraftSchema,
  refuseLaunched,
  refuseReused,
  stillWaits,
  WritingOff,
  withLock,
  writeTurn,
} from "../src/worker/entries.ts";
import type { Env } from "../src/worker/env.ts";
import worker from "../src/worker/index.ts";
import { loadSettings, updateSettings } from "../src/worker/settings.ts";
import { hashToken } from "../src/worker/token.ts";
import { WriteError } from "../src/worker/writer.ts";
import { sqliteD1 } from "./d1.ts";

const setup = async (extra: Partial<Env> = {}) => {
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
    DB: db,
    ...extra,
  } as unknown as Env;
  const post = (path: string, body: unknown) =>
    worker.fetch(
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
  return { d1, db, post };
};

const draft = {
  type: "new",
  kind: "diario",
  amount: 1890,
  date: "2026-10-15",
  description: "Padaria",
};

describe("launch routes", () => {
  it("need a session", async () => {
    const res = await worker.fetch(
      new Request("https://neko.test/api/queue/ignore", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }) as never,
      { DB: sqliteD1() } as unknown as Env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(401);
  });

  it("write nothing without the writer key, or with writing switched off in Ajustes", async () => {
    const off = await setup();
    expect((await off.post("/entries/preview", { draft })).status).toBe(503);
    const on = await setup({ NEKO_WRITER_SERVICE_ACCOUNT_JSON: "{}" });
    await updateSettings(on.db, (s) => ({ ...s, writing: false }));
    const res = await on.post("/entries/preview", { draft });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "writing-off" });
  });

  it("remember an ignored item and what an account is for", async () => {
    const { d1, db, post } = await setup();
    expect((await post("/queue/ignore", { key: "mov:abc" })).status).toBe(200);
    expect((await post("/queue/ignore", { key: "mov:abc" })).status).toBe(200);
    expect(d1.sqlite.prepare("SELECT key, state FROM queue_decision").all()).toEqual([
      { key: "mov:abc", state: "ignored" },
    ]);
    await post("/queue/account", { account: "acc-1", use: "guardado" });
    expect((await loadSettings(db)).accountUse).toEqual({ "acc-1": "guardado" });
  });
});

describe("an item already launched", () => {
  it("is refused under another id, and goes again only after Desfazer", async () => {
    const { db } = await setup();
    const decide = (key: string, state: string, entry: string | null) =>
      db
        .prepare(
          "INSERT INTO queue_decision (key, state, entry_id, created_at) VALUES (?, ?, ?, ?)",
        )
        .bind(key, state, entry, "2026-10-05T11:00:00.000Z")
        .run();
    await decide("mov:abc", "launched", "one");
    // The same request again reports what it wrote; another one of the same item writes nothing.
    await expect(refuseLaunched(db, "mov:abc", "one")).resolves.toBeUndefined();
    await expect(refuseLaunched(db, "mov:abc", "two")).rejects.toThrow(WriteError);
    await expect(refuseLaunched(db, "mov:other", "two")).resolves.toBeUndefined();
    await db.prepare("DELETE FROM queue_decision WHERE entry_id = ?").bind("one").run();
    await expect(refuseLaunched(db, "mov:abc", "two")).resolves.toBeUndefined();
  });
});

describe("two items that look the same", () => {
  it("never share an id: the second is not reported with the write of the first", async () => {
    const { db } = await setup();
    await db
      .prepare(
        "INSERT INTO queue_decision (key, state, entry_id, created_at) VALUES ('mov:a', 'launched', 'one', '2026-10-05T11:00:00.000Z')",
      )
      .run();
    // The same item again, after a lost answer, is reported.
    await expect(refuseReused(db, "mov:a", "one")).resolves.toBeUndefined();
    await expect(refuseReused(db, "mov:b", "one")).rejects.toThrow(WriteError);
    await expect(refuseReused(db, "mov:b", "two")).resolves.toBeUndefined();
  });
});

describe("what a screen on an old reading asks to launch", () => {
  const item = { key: "mov:a" } as QueueItemView;
  const saldo = {
    date: localDate("2026-10-04"),
    sheet: cents(100_00),
    bank: cents(150_00),
    diff: cents(50_00),
    launching: cents(0),
    stale: [],
    waiting: [],
  };

  it("must still wait: an item typed into the sheet by hand meanwhile does not go twice", () => {
    expect(stillWaits({ queue: [item] }, "mov:a")).toBe(true);
    expect(stillWaits({ queue: [] }, "mov:a")).toBe(false);
    expect(stillWaits(null, "mov:a")).toBe(false);
  });

  it("the Saldo's difference goes once: launched on another tab, it is no longer there", () => {
    const key = saldoKey(saldo.diff);
    expect(stillWaits({ queue: [], saldo }, key)).toBe(true);
    expect(stillWaits({ queue: [], saldo: { ...saldo, diff: cents(0) } }, key)).toBe(false);
    expect(stillWaits({ queue: [], saldo: { ...saldo, diff: cents(20_00) } }, key)).toBe(false);
    expect(stillWaits({ queue: [], saldo: { ...saldo, ignored: true } }, key)).toBe(false);
  });
});

describe("one write at a time", () => {
  it("does not write on its turn if writing was switched off while it waited", async () => {
    const { db } = await setup();
    let release = () => {};
    const first = withLock(db, () => new Promise<void>((r) => (release = r)));
    await new Promise((r) => setTimeout(r, 10));
    let wrote = false;
    const second = writeTurn(db, async () => {
      wrote = true;
    });
    await updateSettings(db, (s) => ({ ...s, writing: false }));
    release();
    await first;
    await expect(second).rejects.toBeInstanceOf(WritingOff);
    expect(wrote).toBe(false);
    // The lock is free again.
    expect(await withLock(db, async () => 1, 0)).toBe(1);
  });

  it("makes a second write wait for the first, then run", async () => {
    const db = sqliteD1() as unknown as D1Database;
    let release = () => {};
    const order: string[] = [];
    const first = withLock(db, async () => {
      await new Promise<void>((r) => (release = r));
      order.push("first");
    });
    await new Promise((r) => setTimeout(r, 10));
    const second = withLock(db, async () => order.push("second"));
    await new Promise((r) => setTimeout(r, 50));
    expect(order).toEqual([]);
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(["first", "second"]);
  });

  it("refuses a write that waited too long, and frees the lock after", async () => {
    const db = sqliteD1() as unknown as D1Database;
    let release = () => {};
    const first = withLock(db, () => new Promise<void>((r) => (release = r)));
    await new Promise((r) => setTimeout(r, 10));
    await expect(withLock(db, async () => 1, 30)).rejects.toBeInstanceOf(Busy);
    release();
    await first;
    expect(await withLock(db, async () => 2, 0)).toBe(2);
  });
});

describe("Outro valor on a card bill", () => {
  const due = localDate("2026-11-12");
  const payback = {
    line: {
      date: due,
      column: "entrada" as const,
      section: null,
      description: "Visa Lia",
      amount: cents(100000),
    },
    amount: cents(150000),
  };
  const bill: Draft = {
    type: "card",
    card: "Visa Lia",
    bills: [{ due, was: cents(100000), amount: cents(150000) }],
    also: [payback],
  };
  // Invented: 300,00 came back ahead of the due day.
  const item = {
    key: "card:visa lia:2026-11-12=100000>150000",
    options: [
      { label: "Fatura e reembolso", draft: bill, lines: [] },
      { label: "Só a fatura", draft: { ...bill, also: undefined }, lines: [] },
    ],
    adjust: { due, bank: cents(150000), ahead: cents(30000) },
  } as unknown as QueueItemView;

  it("writes the value typed and the payback that follows it, from the item as Neko read it", () => {
    // The app's draft came through JSON: its keys in another order.
    const sent = JSON.parse(
      JSON.stringify({ also: [payback], bills: bill.bills, card: "Visa Lia", type: "card" }),
    );
    expect(adjustedLaunch([item], item.key, sent, { due, amount: 140000 }, "e1")).toEqual({
      draft: {
        ...bill,
        bills: [{ due, was: 100000, amount: 140000 }],
        also: [{ ...payback, amount: 110000 }],
      },
      quiet: "card:visa lia:2026-11-12=140000>150000:ajuste:e1",
    });
    // A payback the sheet does not have yet stays one to add, at the value that follows the bill.
    const added = { ...payback, line: { ...payback.line, amount: cents(0) }, add: true as const };
    const draft: Draft = { ...bill, also: [added] };
    const adding = {
      ...item,
      options: [{ label: "", draft, lines: [] }],
    } as unknown as QueueItemView;
    expect(
      adjustedLaunch(
        [adding],
        item.key,
        DraftSchema.parse(JSON.parse(JSON.stringify(draft))),
        { due, amount: 140000 },
        "e3",
      ).draft,
    ).toMatchObject({ also: [{ ...added, amount: 110000 }] });
    // "Só a fatura" writes no payback; the bank's own value leaves no gap to keep.
    expect(
      adjustedLaunch(
        [item],
        item.key,
        { type: "card", card: "Visa Lia", bills: bill.bills },
        { due, amount: 150000 },
        "e2",
      ),
    ).toEqual({ draft: { type: "card", card: "Visa Lia", bills: bill.bills }, quiet: null });
  });

  it("refuses a bill that changed since the app read it, or another bill", () => {
    const stale = { ...bill, bills: [{ due, was: cents(100000), amount: cents(160000) }] };
    for (const [key, sent, at] of [
      ["card:outro", bill, due],
      [item.key, stale, due],
      [item.key, bill, localDate("2026-12-12")],
    ] as const)
      expect(() => adjustedLaunch([item], key, sent, { due: at, amount: 1 }, "e")).toThrow(
        WriteError,
      );
    // Sent again after it was written, the item is gone: the gap to keep comes from the request.
    expect(adjustQuiet(bill, { due, amount: 140000 }, "e1")).toBe(
      "card:visa lia:2026-11-12=140000>150000:ajuste:e1",
    );
    expect(adjustQuiet(bill, { due, amount: 150000 }, "e1")).toBeNull();
    // The sheet already holds the value typed: nothing to write, Ignorar says the bank is wrong.
    expect(() => adjustedLaunch([item], item.key, bill, { due, amount: 100000 }, "e")).toThrow(
      "use Ignorar",
    );
  });
});
