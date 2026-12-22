import { describe, expect, it } from "vitest";
import {
  type BankMovement,
  buildQueue,
  cents,
  isBankDay,
  launchingMoves,
  localDate,
  matchMovements,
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
    open = [],
  }: {
    days?: Record<string, DaySpec>;
    movements?: readonly BankMovement[];
    readOn?: ReturnType<typeof d>;
    now?: ReturnType<typeof d>;
    more?: readonly { id: string; label: string; balance: ReturnType<typeof cents> }[];
    open?: readonly BankMovement[];
  } = {},
) => {
  const sheet = ledger("2026-10-01", 40, 200000, { "2026-10-02": yieldOn(31), ...days });
  const accounts = [{ id: "azul", label: "Banco Azul", balance: cents(balance) }, ...more];
  const check = saldoCheck(
    sheet,
    now,
    accounts.map((a) => ({ ...a, readOn })),
    [...movements, ...open],
  );
  if (!check) throw new Error("no check");
  return unlistedYield(sheet, now, movements, check, accounts, open);
};

describe("a yield the bank does not list", () => {
  it("is what the balance has over the sheet, on the day it was read", () => {
    expect(find(200031 + 90)).toEqual({
      date: today,
      amount: 90,
      description: "Rendimentos",
      account: "azul",
      id: "azul:2026-10-20:90",
    });
  });

  it("is known by a Cofrinho too, though no yield was ever listed", () => {
    const kept = mov("2026-10-05", -5000, "Dinheiro reservado Cofrinho Viagem");
    expect(find(200031 + 90, { movements: [kept] })?.amount).toBe(90);
  });

  it("goes on the last working day: banks pay none on weekends and holidays", () => {
    const on = (now: string) => find(200031 + 90, { now: d(now), readOn: d(now) })?.date;
    expect(on("2026-10-18")).toBe("2026-10-16");
    // Our Lady of Aparecida, a Monday.
    expect(on("2026-10-12")).toBe("2026-10-09");
  });

  it("is one per day: once the sheet or the bank has that day's, the Saldo asks about the rest", () => {
    expect(find(200031 + 90, { days: { "2026-10-20": yieldOn(90) } })).toBeNull();
    expect(find(200031 + 120, { days: { "2026-10-20": yieldOn(90) } })).toBeNull();
    expect(find(200031 + 90, { days: { "2026-10-19": yieldOn(90) } })).toBeNull();
    // Friday's, launched over the weekend.
    const sunday = { now: d("2026-10-18"), readOn: d("2026-10-18") };
    expect(find(200031 + 180, { ...sunday, days: { "2026-10-16": yieldOn(90) } })).toBeNull();
    const listed = mov("2026-10-20", 55, "RENDIMENTOS");
    expect(find(200031 + 90, { movements: [paid, listed] })).toBeNull();
  });

  it("asks nothing with the sheet above the bank or equal to it", () => {
    expect(find(200031)).toBeNull();
    expect(find(200031 - 90)).toBeNull();
  });

  it("leaves to the Saldo a gap too big for the days since the last one", () => {
    // R$ 0,70 on each R$ 1.000,00: R$ 1,40 a day here.
    const since = { "2026-10-19": yieldOn(90) };
    expect(find(200121 + 140, { days: since })?.amount).toBe(140);
    expect(find(200121 + 141, { days: since })).toBeNull();
    // From Thursday on there were three working days: Friday, Monday and today.
    const thursday = { "2026-10-15": yieldOn(90) };
    expect(find(200121 + 421, { days: thursday })?.amount).toBe(421);
    expect(find(200121 + 422, { days: thursday })).toBeNull();
    // From Friday the 9th to Tuesday the 13th there was one: the Monday was a holiday.
    const friday = { days: { "2026-10-09": yieldOn(90) }, now: d("2026-10-13") };
    expect(find(200121 + 140, { ...friday, readOn: friday.now })?.amount).toBe(140);
    expect(find(200121 + 141, { ...friday, readOn: friday.now })).toBeNull();
    // And never more than a working week.
    expect(find(200031 + 702)?.amount).toBe(702);
    expect(find(200031 + 703)).toBeNull();
  });

  it("does not guess which of two accounts paid, nor an account never seen paying", () => {
    const other = { id: "verde", label: "Banco Verde", balance: cents(0) };
    const on = (date: string) => mov(date, 12, "Rendimento", { account: "verde" });
    expect(find(200031 + 90, { more: [other] })?.account).toBe("azul");
    expect(find(200031 + 90, { more: [other], movements: [paid, on("2026-10-06")] })).toBeNull();
    expect(find(200031 + 90, { more: [other], movements: [on("2026-08-04"), paid] })).toBeNull();
    // A savings account that paid once, more than two months before, no longer does.
    expect(find(200031 + 90, { more: [other], movements: [on("2026-08-03"), paid] })?.account).toBe(
      "azul",
    );
    expect(find(200031 + 90, { movements: [] })).toBeNull();
    // The checking account's automatic investment is counted by the sheet already.
    const swept = mov("2026-10-06", 12, "RENDIMENTOS APLIC AUT");
    expect(find(200031 + 90, { movements: [swept] })).toBeNull();
  });

  it("waits until every bank was read today", () => {
    expect(find(200031 + 90, { readOn: d("2026-10-19") })).toBeNull();
  });

  it("is not told apart from a Cofrinho moved today", () => {
    const back = mov("2026-10-20", 1492, "Dinheiro retirado Cofrinho X");
    expect(find(200031 + 90, { movements: [paid, back] })).toBeNull();
    // Only one side of it, or still pending.
    expect(find(200031 + 90, { open: [back] })).toBeNull();
    const out = mov("2026-10-20", -68, "Liberação de dinheiro");
    expect(find(200031 + 90 - 68, { movements: [paid, out] })).toBeNull();
    const both = find(200031 + 90, { movements: [paid, { ...out, date: d("2026-10-05") }] });
    expect(both?.amount).toBe(90);
  });

  it("is not a planned line the bank is late with, nor spending typed by hand", () => {
    const planned = { saida: cell(90, [item(90, "Taxa do clube", "contas")]) };
    expect(find(200031, { days: { "2026-10-19": planned } })).toBeNull();
    const typed = { diario: cell(90, [item(90, "Bala", null)]) };
    expect(find(200031, { days: { "2026-10-19": typed } })).toBeNull();
    // However many the bank took on the same day.
    const many = Array.from({ length: 10 }, (_, i) => mov("2026-10-19", -100 - i, `LOJA ${i}`));
    const all = {
      diario: cell(90 + 1045, [
        item(90, "Bala", null),
        ...many.map((m) => item(-m.amount, m.description, null)),
      ]),
    };
    expect(
      find(200031 - 1045, { days: { "2026-10-19": all }, movements: [paid, ...many] }),
    ).toBeNull();
  });

  it("is not money the sheet has today and the bank did not list", () => {
    const pix = (amount: number) => ({
      "2026-10-20": { entrada: cell(amount, [item(amount, "Pix da feira", null)]) },
    });
    expect(find(200031 + 90, { days: pix(90) })).toBeNull();
    expect(find(200031 + 90, { days: pix(60) })).toBeNull();
    // An income planned for today is not in a gap smaller than it.
    expect(find(200031 + 90, { days: pix(300000) })?.amount).toBe(90);
  });

  it("is not a credit still pending, nor one the owner ignored", () => {
    const credit = mov("2026-10-19", 90, "PIX RECEBIDO");
    expect(find(200031 + 90, { open: [credit] })).toBeNull();
    expect(find(200031 + 90, { open: [{ ...credit, amount: cents(300000) }] })?.amount).toBe(90);
  });
});

describe("that yield in Para lançar", () => {
  const sheet = ledger("2026-10-01", 40, 200000, {
    "2026-10-02": yieldOn(31),
    // The same value, days ago: the bank listed none, so no movement pairs with it.
    "2026-10-16": yieldOn(90),
  });
  const build = (decided: readonly string[] = [], date = "2026-10-20", days = sheet) =>
    buildQueue({
      ledger: days,
      cards: [],
      today,
      since: d("2026-09-10"),
      movements: [paid],
      yields: [mov(date, 90, "Rendimentos", { id: `azul:${date}:90` })],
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
        key: "rend:azul:2026-10-20:90",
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

  it("keeps a name the next read knows it by, whatever the sheet called the bank's", () => {
    const juros = ledger("2026-10-01", 40, 200000, {
      "2026-10-02": { entrada: cell(31, [item(31, "Juros Azul", null)]) },
    });
    expect(build([], "2026-10-20", juros)[0]?.options[0]?.draft).toMatchObject({
      description: "Rendimentos",
    });
  });

  it("leaves once decided, and counts in the Saldo of its day", () => {
    expect(build(["rend:azul:2026-10-20:90"])).toEqual([]);
    expect(launchingMoves(build([], "2026-10-16"), sheet, [], d("2026-10-19"))).toBe(90);
    expect(launchingMoves(build(), sheet, [], d("2026-10-19"))).toBe(0);
  });
});

describe("a yield's line in the sheet", () => {
  const days = (launched: Record<string, DaySpec>) => ledger("2026-10-01", 40, 200000, launched);
  const check = (
    balance: number,
    launched: Record<string, DaySpec>,
    movements: readonly BankMovement[] = [],
  ) =>
    saldoCheck(
      days(launched),
      today,
      [{ label: "Banco Azul", balance: cents(balance), readOn: today }],
      movements,
    );

  it("explains no gap: the bank never lists its movement", () => {
    const short = check(200180 - 90, { "2026-10-16": yieldOn(90), "2026-10-19": yieldOn(90) });
    expect(short).toMatchObject({ diff: -90, waiting: [] });
  });

  it("of today is in the balance already, once the balance is over by as much", () => {
    const launched = { "2026-10-20": yieldOn(90) };
    expect(check(200090, launched)).toMatchObject({ diff: 0, waiting: [] });
    // The rest is asked, not hidden behind the line.
    expect(check(200120, launched)).toMatchObject({ diff: 30, waiting: [] });
    expect(check(201090, launched)).toMatchObject({ diff: 1000, waiting: [] });
    // Typed before the bank paid it: it still waits.
    expect(check(200000, launched)).toMatchObject({ diff: 0 });
    expect(check(200040, launched)?.waiting).toMatchObject([{ description: "Rendimentos Azul" }]);
  });

  it("leaves the rest to a pending debit the balance still has, or a line the bank is late with", () => {
    const launched = { "2026-10-20": yieldOn(90) };
    const light = mov("2026-10-19", -30, "CONTA DE LUZ", { pending: true });
    const paid = { "2026-10-19": { saida: cell(30, [item(30, "Luz", "contas")]) } };
    expect(check(200090, { ...launched, ...paid }, [light])).toMatchObject({ diff: 0 });
    expect(check(200090, { ...launched, ...paid })).toMatchObject({
      diff: 30,
      waiting: [{ description: "Luz" }],
    });
  });

  it("pairs with a yield the bank lists, never with money someone sent", () => {
    const sheet = days({ "2026-10-19": yieldOn(90) });
    for (const text of ["PIX RECEBIDO DE BIA", "PIX_RECEBIDO", "Transferência recebida"]) {
      const pix = mov("2026-10-20", 90, text);
      expect(matchMovements(sheet, [pix], today).unmatched).toEqual([pix]);
      // Nor two lines of one day that add up to it.
      const two = days({
        "2026-10-19": {
          entrada: cell(90, [item(60, "Rendimentos Azul", null), item(30, "Feira", null)]),
        },
      });
      expect(matchMovements(two, [pix], today).unmatched).toEqual([pix]);
    }
    const listed = mov("2026-10-20", 90, "RENDIMENTOS");
    expect(matchMovements(sheet, [listed], today).unmatched).toEqual([]);
  });
});

describe("bank days", () => {
  it("leaves out weekends and national banking holidays, the ones by Easter included", () => {
    const off = [
      "2026-12-25",
      "2027-01-01",
      "2026-02-16",
      "2026-02-17",
      "2026-04-03",
      "2026-06-04",
    ];
    for (const day of [...off, "2026-10-17", "2026-11-20"]) expect(isBankDay(d(day))).toBe(false);
    for (const day of ["2026-12-24", "2026-12-31", "2026-02-18", "2027-03-25"])
      expect(isBankDay(d(day))).toBe(true);
    expect(isBankDay(d("2027-03-26"))).toBe(false);
  });
});
