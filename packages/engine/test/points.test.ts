import { describe, expect, it } from "vitest";
import { localDate, type PointsEvent, pointsLedger } from "../src/index.ts";

// Invented points (public repo).
const event = (
  kind: PointsEvent["kind"],
  at: string,
  points: number,
  more: Partial<PointsEvent> = {},
): PointsEvent => ({
  kind,
  at,
  date: localDate(at.slice(0, 10)),
  who: "Uber",
  points,
  balance: null,
  ...more,
});
const official = (at: string, balance: number, points = 0, more: Partial<PointsEvent> = {}) =>
  event("saldo", at, points, { balance, who: "Bradesco", ...more });
/** What expires next, read on the programme's site: how many points, and from which day. */
const read = (at: string, points: number, date: string) =>
  event("vencimento", at, points, { date: localDate(date), who: null });
/** The same, read day by day: each day's points, with what they all add up to. */
const listed = (at: string, days: readonly (readonly [date: string, points: number])[]) =>
  days.map(([date, points]) => ({
    ...read(at, points, date),
    balance: days.reduce((sum, [, p]) => sum + p, 0),
  }));
const today = localDate("2026-10-20");

describe("the balance of a points programme", () => {
  it("is the last official balance plus what came in and minus what went out since", () => {
    const l = pointsLedger(
      [
        official("2026-09-15T04:00:00.000Z", 10_000, 1_500),
        event("credito", "2026-09-16T10:00:00.000Z", 6),
        event("troca", "2026-09-17T10:00:00.000Z", 2_000, { who: "PagStix" }),
        event("credito", "2026-09-18T10:00:00.000Z", 4),
      ],
      today,
    );
    expect(l).toMatchObject({
      balance: 8_010,
      checked: "2026-09-15",
      at: "2026-09-18T10:00:00.000Z",
    });
    expect(l?.moves.map((m) => [m.kind, m.who, m.points])).toEqual([
      ["credito", "Uber", 4],
      ["troca", "PagStix", -2_000],
      ["credito", "Uber", 6],
      ["cartao", "Bradesco", 1_500],
    ]);
  });

  it("counts a credit of the balance's own day by the instant, not the day", () => {
    const morning = event("credito", "2026-09-15T11:00:00.000Z", 5);
    const evening = event("credito", "2026-09-15T23:00:00.000Z", 7);
    const l = pointsLedger([evening, official("2026-09-15T14:00:00.000Z", 10_000), morning], today);
    expect(l?.balance).toBe(10_007);
  });

  it("counts the same whatever order events of one instant come in", () => {
    const at = "2026-09-15T14:00:00.000Z";
    const three = [
      official(at, 10_000, 1_500),
      event("credito", at, 6),
      official(at, 10_010, 10, { who: "Banco do Brasil" }),
    ];
    for (const events of [three, [...three].reverse()]) {
      const l = pointsLedger(events, today);
      expect(l?.balance).toBe(10_010);
      expect(l?.moves.filter((m) => m.kind === "ajuste")).toEqual([]);
    }
  });

  it("starts again from each official balance, and shows what no event explains", () => {
    const l = pointsLedger(
      [
        official("2026-09-15T04:00:00.000Z", 10_000),
        event("credito", "2026-09-20T10:00:00.000Z", 20),
        official("2026-10-15T04:00:00.000Z", 11_530, 1_500),
      ],
      today,
    );
    expect(l?.balance).toBe(11_530);
    expect(l?.moves[0]).toMatchObject({ kind: "cartao", points: 1_500 });
    expect(l?.moves[1]).toEqual({ kind: "ajuste", date: "2026-10-15", who: null, points: 10 });
  });

  it("has no adjustment when the two agree, nor in the first balance ever", () => {
    const l = pointsLedger(
      [
        event("credito", "2026-09-10T10:00:00.000Z", 9),
        official("2026-09-15T04:00:00.000Z", 10_000, 1_500),
        event("credito", "2026-09-20T10:00:00.000Z", 20),
        official("2026-10-15T04:00:00.000Z", 11_520, 1_500),
      ],
      today,
    );
    expect(l?.moves.filter((m) => m.kind === "ajuste")).toEqual([]);
  });

  it("gives back what a cancelled exchange took", () => {
    const l = pointsLedger(
      [
        official("2026-09-15T04:00:00.000Z", 10_000),
        event("troca", "2026-09-17T10:00:00.000Z", 4_000, { who: "Amazon" }),
        event("devolucao", "2026-09-17T15:00:00.000Z", 4_000, { who: "Amazon" }),
      ],
      today,
    );
    expect(l?.balance).toBe(10_000);
  });

  it("stays the same when older history arrives, which only brings its own movements", () => {
    const known = [
      official("2026-10-01T04:00:00.000Z", 10_000, 1_500),
      event("credito", "2026-10-03T10:00:00.000Z", 6),
      ...listed("2026-10-04T10:00:00.000Z", [["2027-02-14", 700]]),
    ];
    const older = [
      official("2026-08-15T04:00:00.000Z", 9_000, 1_000),
      event("troca", "2026-08-20T10:00:00.000Z", 3_000, { who: "Amazon" }),
      event("credito", "2026-09-02T10:00:00.000Z", 2_500),
    ];
    const [before, after] = [known, [...known, ...older]].map((e) => pointsLedger(e, today));
    expect({ ...after, moves: null }).toEqual({ ...before, moves: null });
    expect(after?.moves.map((m) => m.kind)).toEqual([
      "credito",
      "cartao",
      "credito",
      "troca",
      "cartao",
    ]);
  });

  it("is unknown until the programme says a balance", () => {
    expect(pointsLedger([], today)).toBeNull();
    expect(pointsLedger([event("credito", "2026-09-10T10:00:00.000Z", 9)], today)).toBeNull();
  });

  it("knows the next points to expire from the last reading, until their day passes", () => {
    const base = official("2026-10-01T04:00:00.000Z", 10_000);
    const first = read("2026-10-02T10:00:00.000Z", 1_200, "2026-10-20");
    const expiring = { points: 1_200, date: "2026-10-20", at: first.at, dates: null };
    expect(pointsLedger([base, first], today)?.expiring).toEqual(expiring);
    expect(pointsLedger([base, first], localDate("2026-10-21"))?.expiring).toBeNull();
    // A reading of what expires is not a change to the balance, nor its last news.
    expect(pointsLedger([base, first], today)).toMatchObject({ balance: 10_000, at: base.at });
  });

  it("knows each day some expire when the list was read, and drops the days that pass", () => {
    const base = official("2026-10-01T04:00:00.000Z", 10_000);
    const at = "2026-10-02T10:00:00.000Z";
    const list = listed(at, [
      ["2027-02-14", 700],
      ["2026-10-20", 1_200],
      ["2027-02-02", 7],
    ]);
    expect(pointsLedger([...list, base], today)?.expiring).toEqual({
      points: 1_907,
      date: "2026-10-20",
      at,
      dates: [
        { date: "2026-10-20", points: 1_200 },
        { date: "2027-02-02", points: 7 },
        { date: "2027-02-14", points: 700 },
      ],
    });
    // The others still expire when Livelo said.
    expect(pointsLedger([base, ...list], localDate("2026-10-21"))?.expiring).toMatchObject({
      points: 707,
      date: "2027-02-02",
    });
    expect(pointsLedger([base, ...list], localDate("2027-02-15"))?.expiring).toBeNull();
  });

  it("goes by the last reading alone, with the list or only the sum", () => {
    const base = official("2026-10-01T04:00:00.000Z", 10_000);
    const list = listed("2026-10-02T10:00:00.000Z", [["2026-10-31", 1_200]]);
    const sum = read("2026-10-03T10:00:00.000Z", 900, "2026-11-30");
    const again = listed("2026-10-04T10:00:00.000Z", [["2026-11-30", 800]]);
    expect(pointsLedger([base, ...list, sum], today)?.expiring).toEqual({
      points: 900,
      date: "2026-11-30",
      at: sum.at,
      dates: null,
    });
    expect(pointsLedger([base, ...list, sum, ...again], today)?.expiring?.dates).toEqual([
      { date: "2026-11-30", points: 800 },
    ]);
    // An exchange may have spent any of them.
    const exchange = event("troca", "2026-10-05T10:00:00.000Z", 1_200, { who: "PagStix" });
    expect(pointsLedger([base, ...again, exchange], today)?.expiring).toBeNull();
  });

  it("keeps a reading with nothing to expire, which is not the same as never read", () => {
    const base = official("2026-10-01T04:00:00.000Z", 10_000);
    const some = read("2026-10-02T10:00:00.000Z", 1_200, "2026-10-20");
    const none = read("2026-10-03T10:00:00.000Z", 0, "2026-10-03");
    expect(pointsLedger([base], today)?.expiring).toBeNull();
    expect(pointsLedger([base, some, none], today)?.expiring).toMatchObject({
      points: 0,
      at: none.at,
    });
  });

  it("forgets what was to expire once points are exchanged: they may be the ones that went", () => {
    const base = official("2026-10-01T04:00:00.000Z", 10_000);
    const before = read("2026-10-02T10:00:00.000Z", 1_200, "2026-10-20");
    const ride = event("credito", "2026-10-03T10:00:00.000Z", 6);
    const exchange = event("troca", "2026-10-04T10:00:00.000Z", 1_200, { who: "PagStix" });
    const after = read("2026-10-05T10:00:00.000Z", 300, "2026-11-20");
    expect(pointsLedger([base, before, ride], today)?.expiring?.points).toBe(1_200);
    expect(pointsLedger([base, before, exchange], today)?.expiring).toBeNull();
    expect(pointsLedger([base, before, exchange, after], today)?.expiring?.points).toBe(300);
  });

  it("forgets it too when the balance came back lower and nothing says why", () => {
    const base = official("2026-10-01T04:00:00.000Z", 1_000);
    const before = read("2026-10-02T10:00:00.000Z", 900, "2026-10-31");
    const lower = official("2026-10-15T04:00:00.000Z", 500, 20);
    expect(pointsLedger([base, before, lower], today)).toMatchObject({
      balance: 500,
      expiring: null,
    });
    // A balance as expected, or higher, took nothing away.
    const higher = official("2026-10-15T04:00:00.000Z", 1_030, 20);
    expect(pointsLedger([base, before, higher], today)?.expiring?.points).toBe(900);
    // Read together with the lower balance, it is about that one, in whatever order they are kept.
    const site = official("2026-10-16T10:00:00.000Z", 400, 0, { who: null });
    const now = read(site.at, 300, "2026-10-31");
    expect(pointsLedger([base, now, site], today)?.expiring?.points).toBe(300);
    expect(pointsLedger([base, site, now], today)?.expiring?.points).toBe(300);
  });

  it("does not hold a reading of none for ever: the programme only looks a year ahead", () => {
    const base = official("2026-10-01T04:00:00.000Z", 10_000);
    const none = read("2026-10-03T10:00:00.000Z", 0, "2026-10-03");
    expect(pointsLedger([base, none], localDate("2027-09-02"))?.expiring?.points).toBe(0);
    expect(pointsLedger([base, none], localDate("2027-09-03"))?.expiring).toBeNull();
  });

  it("knows when the balance was last read on the programme's own site, not from an e-mail", () => {
    const base = official("2026-10-01T04:00:00.000Z", 10_000);
    const onSite = official("2026-10-05T11:20:00.000Z", 10_000, 0, { who: null });
    const ride = event("credito", "2026-10-06T10:00:00.000Z", 6);
    expect(pointsLedger([base], today)?.read).toBe(false);
    const l = pointsLedger([base, onSite], today);
    expect(l).toMatchObject({ balance: 10_000, read: true, at: onSite.at });
    // The two agree: the reading leaves no line in the month.
    expect(l?.moves).toEqual([]);
    expect(pointsLedger([base, onSite, ride], today)).toMatchObject({
      balance: 10_006,
      read: false,
    });
  });
});
