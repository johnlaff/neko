import { describe, expect, it } from "vitest";
import {
  cents,
  localDate,
  mergeStatement,
  type VoucherCard,
  type VoucherMove,
  vouchersNow,
} from "../src/index.ts";

// Invented cards and stores (public repo).
const move = (date: string, amount: number, who = "PADARIA AURORA"): VoucherMove => ({
  date: localDate(date),
  who,
  amount: cents(amount),
});
const card = (last4: string, more: Partial<VoucherCard> = {}): VoucherCard => ({
  kind: "alimentacao",
  last4,
  at: "2026-10-05T11:20:00.000Z",
  balance: cents(470_55),
  daily: null,
  latest: localDate("2026-09-30"),
  next: null,
  moves: [move("2026-10-04", -47_90)],
  ...more,
});

describe("a card's statement read again", () => {
  it("takes the reading, and keeps what is older than it reaches", () => {
    const kept = [move("2026-09-03", -10_00), move("2026-06-02", -20_00)];
    const read = [move("2026-10-05", -18_50), move("2026-09-03", -10_00)];
    expect(mergeStatement(kept, read)).toEqual([...read, move("2026-06-02", -20_00)]);
  });

  it("counts two equal purchases of a day as two, and once each reading", () => {
    const twice = [move("2026-10-05", -5_00), move("2026-10-05", -5_00)];
    expect(mergeStatement(twice, twice)).toEqual(twice);
  });

  it("keeps the whole day where the reading starts in the middle of it", () => {
    const day = [move("2026-09-03", -1_00), move("2026-09-03", -2_00)];
    const read = [move("2026-10-05", -18_50), move("2026-09-03", -1_00)];
    expect(mergeStatement(day, read)).toEqual([move("2026-10-05", -18_50), ...day]);
  });

  it("takes the reading of a day it says otherwise, not the longer one", () => {
    const kept = [move("2026-10-05", -5_00), move("2026-10-05", -7_00)];
    const read = [move("2026-10-05", -9_00)];
    expect(mergeStatement(kept, read)).toEqual(read);
  });

  it("drops what the site no longer has inside the time it shows", () => {
    const kept = [move("2026-10-04", -9_00), move("2026-09-03", -10_00)];
    const read = [move("2026-10-05", 9_00), move("2026-09-03", -10_00)];
    expect(mergeStatement(kept, read)).toEqual(read);
  });

  it("starts over when months may be missing between them, and keeps all when it brings none", () => {
    const old = [move("2026-02-03", -10_00)];
    const read = [move("2026-10-05", -18_50), move("2026-07-01", -1_00)];
    expect(mergeStatement(old, read)).toEqual(read);
    expect(mergeStatement([], read)).toEqual(read);
    expect(mergeStatement(old, [])).toEqual(old);
  });
});

describe("the cards to show", () => {
  const meal = card("2222", { kind: "refeicao", balance: cents(802_00) });

  it("puts Refeição first, and only what the last reading had", () => {
    const gone = card("9999", { at: "2026-09-01T11:20:00.000Z", balance: cents(1_00) });
    expect(vouchersNow([gone, card("1111"), meal]).map((c) => c.last4)).toEqual(["2222", "1111"]);
    expect(vouchersNow([])).toEqual([]);
  });

  it("counts once a cancelled card that repeats the one in its place, with the longer history", () => {
    const longer = card("1112", { moves: [move("2026-10-04", -47_90), move("2026-05-01", -3_00)] });
    expect(vouchersNow([card("1111"), longer])).toEqual([longer]);
    expect(vouchersNow([longer, card("1111")])).toEqual([longer]);
  });

  it("shows the card in use, not the cancelled one with more kept from before", () => {
    const old = ["2026-09-04", "2026-08-02", "2026-07-01"].map((day) => move(day, -10_00));
    const cancelled = card("1112", { moves: old });
    expect(vouchersNow([cancelled, card("1111")])).toEqual([card("1111")]);
    expect(vouchersNow([card("1111"), cancelled])).toEqual([card("1111")]);
  });

  it("keeps two cards of a kind with money of their own", () => {
    const other = card("3333", { balance: cents(100_00) });
    expect(vouchersNow([card("1111"), other, meal])).toHaveLength(3);
  });

  it("leaves out a card with nothing in it that never moved, unless there is no other", () => {
    const empty = card("4444", { balance: cents(0), moves: [], latest: null });
    expect(vouchersNow([empty, meal])).toEqual([meal]);
    expect(vouchersNow([empty])).toEqual([empty]);
  });
});
