import { describe, expect, it } from "vitest";
import {
  type BankMovement,
  buildQueue,
  cents,
  launchingMoves,
  localDate,
  saldoCheck,
  unlistedYield,
} from "../src/index.ts";
import { cell, type DaySpec, item, ledger } from "./builders.ts";

const d = localDate;
// A Tuesday.
const today = d("2026-10-20");

const mov = (
  date: string,
  amount: number,
  description: string,
  over: Partial<BankMovement> = {},
): BankMovement => ({
  date: d(date),
  amount: cents(amount),
  description,
  account: "azul",
  id: `${date}-${amount}`,
  ...over,
});
/** What tells Neko this account pays yields: a line of theirs, before the bank stopped listing. */
const paid = mov("2026-10-02", 31, "RENDIMENTOS");
const yieldOn = (amount: number) => ({
  entrada: cell(amount, [item(amount, "Rendimentos Azul", null)]),
});

/** The check as the Worker does it: the sheet's Saldo of yesterday against one bank's balance. */
const find = (
  balance: number,
  {
    days = {},
    movements = [paid],
    readOn = today,
    now = today,
    more = [],
  }: {
    days?: Record<string, DaySpec>;
    movements?: readonly BankMovement[];
    readOn?: ReturnType<typeof d>;
    now?: ReturnType<typeof d>;
    more?: readonly { id: string; label: string; balance: ReturnType<typeof cents> }[];
  } = {},
) => {
  const sheet = ledger("2026-10-01", 40, 200000, { "2026-10-02": yieldOn(31), ...days });
  const accounts = [{ id: "azul", label: "Banco Azul", balance: cents(balance) }, ...more];
  const check = saldoCheck(
    sheet,
    now,
    accounts.map((a) => ({ ...a, readOn })),
    movements,
  );
  if (!check) throw new Error("no check");
  return unlistedYield(sheet, now, movements, check, accounts);
};

describe("a yield the bank does not list", () => {
  it("is what the balance has over the sheet, on the day it was read", () => {
    expect(find(200031 + 90)).toEqual({
      account: "azul",
      launched: 0,
      missing: {
        date: today,
        amount: 90,
        description: "Rendimentos",
        account: "azul",
        id: "azul:2026-10-20:0:90",
      },
    });
  });

  it("is known by a Cofrinho too, though no yield was ever listed", () => {
    const kept = mov("2026-10-05", -5000, "Dinheiro reservado Cofrinho Viagem");
    expect(find(200031 + 90, { movements: [kept] })?.missing?.amount).toBe(90);
  });

  it("goes on Friday over the weekend: banks pay on working days", () => {
    const sunday = d("2026-10-18");
    expect(find(200031 + 90, { now: sunday, readOn: sunday })?.missing?.date).toBe("2026-10-16");
  });

  it("is not asked again once the sheet has it, today or before", () => {
    expect(find(200031 + 90, { days: { "2026-10-20": yieldOn(90) } })).toMatchObject({
      launched: 90,
      missing: null,
    });
    expect(find(200031 + 90, { days: { "2026-10-19": yieldOn(90) } })).toBeNull();
  });

  it("is only the rest when the day had more, as another item", () => {
    expect(find(200031 + 180, { days: { "2026-10-20": yieldOn(90) } })).toMatchObject({
      launched: 90,
      missing: { amount: 90, id: "azul:2026-10-20:90:90" },
    });
  });

  it("asks nothing with the sheet above the bank or equal to it", () => {
    expect(find(200031)).toBeNull();
    expect(find(200031 - 90)).toBeNull();
  });

  it("leaves to the Saldo a gap too big for the days since the last one", () => {
    // R$ 0,70 on each R$ 1.000,00: R$ 1,40 a day here.
    const since = { "2026-10-19": yieldOn(90) };
    expect(find(200121 + 140, { days: since })?.missing?.amount).toBe(140);
    expect(find(200121 + 141, { days: since })?.missing).toBeNull();
    // From Thursday on there were three working days: Friday, Monday and today.
    const thursday = { "2026-10-15": yieldOn(90) };
    expect(find(200121 + 421, { days: thursday })?.missing?.amount).toBe(421);
    expect(find(200121 + 422, { days: thursday })?.missing).toBeNull();
    // And never more than a working week.
    expect(find(200031 + 702)?.missing?.amount).toBe(702);
    expect(find(200031 + 703)?.missing).toBeNull();
  });

  it("does not guess which of two accounts paid, nor an account never seen paying", () => {
    const other = { id: "verde", label: "Banco Verde", balance: cents(0) };
    const listed = mov("2026-10-06", 12, "Rendimento", { account: "verde" });
    expect(find(200031 + 90, { more: [other] })?.account).toBe("azul");
    expect(find(200031 + 90, { more: [other], movements: [paid, listed] })).toBeNull();
    // A savings account that paid once, months ago, no longer does.
    const old = mov("2026-07-27", 12, "Rendimentos POUP", { account: "verde" });
    expect(find(200031 + 90, { more: [other], movements: [old, paid] })?.account).toBe("azul");
    expect(find(200031 + 90, { movements: [] })).toBeNull();
    // The checking account's automatic investment is counted by the sheet already.
    const swept = mov("2026-10-06", 12, "RENDIMENTOS APLIC AUT");
    expect(find(200031 + 90, { movements: [swept] })).toBeNull();
  });

  it("waits until every bank was read today", () => {
    expect(find(200031 + 90, { readOn: d("2026-10-19") })).toBeNull();
  });

  it("says nothing when the bank listed the day's yield", () => {
    const listed = mov("2026-10-20", 55, "RENDIMENTOS");
    expect(find(200031 + 90, { movements: [paid, listed] })).toBeNull();
  });

  it("is not a planned line the bank is late with, nor spending typed by hand", () => {
    const planned = { saida: cell(90, [item(90, "Taxa do clube", "contas")]) };
    expect(find(200031, { days: { "2026-10-19": planned } })).toBeNull();
    const typed = { diario: cell(90, [item(90, "Bala", null)]) };
    expect(find(200031, { days: { "2026-10-19": typed } })).toBeNull();
  });

  it("is not hidden by an income planned for today", () => {
    const salary = { entrada: cell(300000, [item(300000, "Salario", null)]) };
    expect(find(200031 + 90, { days: { "2026-10-20": salary } })?.missing?.amount).toBe(90);
  });
});

describe("that yield in Para lançar", () => {
  const sheet = ledger("2026-10-01", 40, 200000, {
    "2026-10-02": yieldOn(31),
    // The same value, days ago: the bank listed none, so no movement pairs with it.
    "2026-10-16": yieldOn(90),
  });
  const build = (decided: readonly string[] = [], date = "2026-10-20") =>
    buildQueue({
      ledger: sheet,
      cards: [],
      today,
      since: d("2026-09-10"),
      movements: [paid],
      yields: [mov(date, 90, "Rendimentos", { id: `azul:${date}:0:90` })],
      lines: [],
      closed: [],
      othersCards: [],
      accounts: [{ id: "azul", label: "Banco Azul", use: "corrente" }],
      savedOrigins: new Set(),
      decided: new Set(decided),
    });

  it("is one new Entrada, by the name the sheet gives the bank's yields", () => {
    expect(build()).toEqual([
      {
        key: "rend:azul:2026-10-20:0:90",
        kind: "entrada",
        date: "2026-10-20",
        bank: [{ date: "2026-10-20", amount: 90, description: "Rendimentos", label: "Banco Azul" }],
        options: [
          {
            label: "",
            draft: {
              type: "new",
              kind: "entrada",
              amount: 90,
              date: "2026-10-20",
              description: "Rendimentos Azul",
            },
          },
        ],
      },
    ]);
  });

  it("leaves once decided, and counts in the Saldo of its day", () => {
    expect(build(["rend:azul:2026-10-20:0:90"])).toEqual([]);
    expect(launchingMoves(build([], "2026-10-16"), sheet, [], d("2026-10-19"))).toBe(90);
    expect(launchingMoves(build(), sheet, [], d("2026-10-19"))).toBe(0);
  });
});

describe("saldo bate with yields in the sheet", () => {
  it("does not explain a gap with them: the bank never lists their movement", () => {
    const sheet = ledger("2026-10-01", 40, 200000, {
      "2026-10-16": yieldOn(90),
      "2026-10-19": yieldOn(90),
    });
    const short = saldoCheck(sheet, today, [
      { label: "Banco Azul", balance: cents(200180 - 90), readOn: today },
    ]);
    expect(short).toMatchObject({ diff: -90, waiting: [] });
  });
});
