import { adjustKey, type CardConfig, cents, localDate, todayIn } from "@neko/engine";
import { describe, expect, it } from "vitest";
import { allLaunched } from "../src/shared/queue.ts";
import { UserSettings } from "../src/shared/types.ts";
import {
  type BankRows,
  type BankTxnRow,
  bankInput,
  bankVersion,
  bankView,
  loadBank,
} from "../src/worker/bank.ts";
import { PHONE_RELEASED } from "../src/worker/phone.ts";
import { loadProposals, saveProposal } from "../src/worker/proposals.ts";
import { sqliteD1 } from "./d1.ts";

// Invented bank: ids, names and amounts are made up (public repo).
const txn = (over: Partial<BankRows["txns"][number]>): BankRows["txns"][number] => ({
  account_id: "conta",
  date: "2026-10-05",
  amount: 1000,
  type: "DEBIT",
  description: "LOJA",
  installment: null,
  installments: null,
  bill_id: null,
  card_number: null,
  ...over,
});
const rows: BankRows = {
  items: 1,
  syncedAt: "2026-10-08T09:00:00.000Z",
  accounts: [
    { id: "conta", type: "BANK" },
    { id: "cartao", type: "CREDIT" },
  ],
  txns: [
    txn({ amount: 5000, type: "CREDIT", description: "PIX RECEBIDO" }),
    txn({ amount: -1990, description: "PADARIA" }),
    txn({ account_id: "cartao", amount: 12000, bill_month: "2026-11", card_number: "**** 1111" }),
    txn({ account_id: "cartao", amount: 3000, bill_month: "2026-11", card_number: "2222" }),
    txn({
      account_id: "cartao",
      amount: 500,
      type: "CREDIT",
      bill_id: "b1",
      bill_month: "2026-09",
    }),
    txn({ account_id: "cartao", amount: 700, card_number: "1111" }),
  ],
  bills: [{ id: "b1", account_id: "cartao", due_date: "2026-10-12", total: 98000 }],
};
// Closes on the 29th, due on the 12th: a purchase on Oct 5 lands on the bill due Nov 12.
const cards: CardConfig[] = ["Visa", "Visa Lia"].map((name) => ({
  name,
  closingDay: 29,
  dueDay: 12,
  closingEstimated: false,
}));
const map: UserSettings["bankCards"] = [
  { accountId: "cartao", cardNumber: null, card: "Visa" },
  { accountId: "cartao", cardNumber: "2222", card: "Visa Lia" },
];

describe("bank rows to the engine", () => {
  it("signs by type, names each card line by its number, then by its account, and dates it by the card's cycle", () => {
    const { lines, movements } = bankInput(rows, map, cards);
    expect(movements.map((m) => [m.description, m.amount])).toEqual([
      ["PIX RECEBIDO", 5000],
      ["PADARIA", -1990],
    ]);
    expect(lines.map((l) => [l.card, l.amount, l.billMonth])).toEqual([
      ["Visa", 12000, "2026-11"],
      ["Visa Lia", 3000, "2026-11"],
      ["Visa", -500, "2026-10"],
      ["Visa", 700, "2026-11"],
    ]);
  });

  it("gives each listed bill's total with the cards of its account, the holder's the one for the account as a whole", () => {
    expect(bankInput(rows, map, cards).closed).toEqual([
      { cards: ["Visa", "Visa Lia"], billMonth: "2026-10", total: 98000, holder: "Visa" },
    ]);
    expect(bankInput(rows, map.slice(0, 1), cards).closed).toEqual([
      { cards: ["Visa"], billMonth: "2026-10", total: 98000, holder: "Visa" },
    ]);
    expect(bankInput(rows, map.slice(1), cards).closed).toEqual([
      { cards: ["Visa Lia"], billMonth: "2026-10", total: 98000 },
    ]);
  });

  it("never puts a line the bank left off a listed bill on that bill", () => {
    // Closes on the 29th by the card's cycle, but the bank already closed the bill due Oct 12
    // without it: a purchase made on the closing day goes to the next one.
    const late = txn({ account_id: "cartao", date: "2026-09-29", amount: 900 });
    const { lines } = bankInput({ ...rows, txns: [...rows.txns, late] }, map, cards);
    expect(lines.at(-1)).toMatchObject({ amount: 900, billMonth: "2026-11" });
  });

  it("keeps a closing-day line off that bill after the bank lists the next one", () => {
    // Bill due Oct 12 closed on Sep 29 without it; the bill due Nov 12 is listed now too.
    const late = txn({ account_id: "cartao", date: "2026-09-29", amount: 900 });
    const bills = [
      {
        id: "b1",
        account_id: "cartao",
        due_date: "2026-10-12",
        close_date: "2026-09-29",
        total: 98000,
      },
      {
        id: "b2",
        account_id: "cartao",
        due_date: "2026-11-12",
        close_date: "2026-10-29",
        total: 900,
      },
    ];
    const { lines } = bankInput({ ...rows, txns: [late], bills }, map, cards);
    expect(lines.map((l) => [l.amount, l.billMonth])).toEqual([[900, "2026-11"]]);
  });

  it("keeps a line from before the listed bill closed on that bill, though the bank has not tied it yet", () => {
    // The bank just closed the bill due Nov 12 on Oct 29 and still lists its lines unattached.
    const listed = {
      ...rows,
      txns: [
        txn({ account_id: "cartao", date: "2026-10-20", amount: 870 }),
        txn({ account_id: "cartao", date: "2026-10-29", amount: 400 }),
      ],
      bills: [
        {
          id: "b2",
          account_id: "cartao",
          due_date: "2026-11-12",
          close_date: "2026-10-29",
          total: 870,
        },
      ],
    };
    expect(bankInput(listed, map, cards).lines.map((l) => [l.amount, l.billMonth])).toEqual([
      [870, "2026-11"],
      [400, "2026-12"],
    ]);
  });

  it("drops card lines with no sheet name or no bill to land on", () => {
    expect(bankInput(rows, [], cards).lines).toEqual([]);
    expect(bankInput({ ...rows, txns: rows.txns.slice(2, 4) }, map, []).lines).toEqual([]);
  });
});

describe("a card purchase the phone read from the bank app", () => {
  // The linked bank whose label names the phone's bank; its only card account. Read on the 8th.
  const linked: BankRows = {
    ...rows,
    itemRows: [{ item_id: "i", label: "Banco Inter", synced_at: "2026-10-08T09:00:00.000Z" }],
    accounts: [
      { id: "conta", type: "BANK", item_id: "i" },
      { id: "cartao", type: "CREDIT", item_id: "i" },
    ],
    txns: [],
  };
  const seen = {
    id: "phone-0001",
    bank: "Inter" as const,
    amount: 4590,
    last4: "2222",
    merchant: "LIVRARIA",
    at: "2026-10-06T15:00:00.000Z",
  };
  /** Three reads of the bank's app that the bank brought, the same days: the app is trusted. */
  const proven = (bank: "Inter" | "Bradesco", last4: string) => {
    const days = ["2026-09-20", "2026-09-21", "2026-09-22"];
    return {
      phone: days.map((d, i) => ({
        ...seen,
        id: `phone-${bank}-${i}`,
        bank,
        last4,
        amount: 1000 * (i + 1),
        at: `${d}T15:00:00.000Z`,
      })),
      txns: days.map((d, i) =>
        txn({ account_id: "cartao", date: d, amount: 1000 * (i + 1), card_number: last4 }),
      ),
    };
  };
  const trusted = proven("Inter", "2222");
  const both = new Set(["Inter", "Bradesco"]);
  const read = (phone: (typeof seen)[], txns: BankRows["txns"] = [], released = both) =>
    bankInput(
      { ...linked, txns: [...trusted.txns, ...txns], phone: [...trusted.phone, ...phone] },
      map,
      cards,
      released,
    );

  it("lands on its card's bill by the cycle, by its last digits or else the account's card", () => {
    expect(read([seen]).provisional).toEqual([
      {
        card: "Visa Lia",
        amount: 4590,
        billMonth: "2026-11",
        description: "LIVRARIA",
        installment: null,
        installments: null,
        date: "2026-10-06",
      },
    ]);
    expect(read([{ ...seen, last4: null }]).provisional).toMatchObject([
      { card: "Visa", amount: 4590 },
    ]);
    expect(read([seen]).phoneTrust).toEqual([
      { bank: "Inter", judged: 3, matched: 3, trusted: true },
    ]);
  });

  it("only learns while no bank app is released, as now", () => {
    const learning = read([seen], [], PHONE_RELEASED);
    expect(PHONE_RELEASED.size).toBe(0);
    expect(learning.provisional).toEqual([]);
    expect(learning.phoneTrust).toEqual([{ bank: "Inter", judged: 3, matched: 3, trusted: false }]);
  });

  it("waits for the bank while the bank has not confirmed that app's reads", () => {
    const learning = bankInput({ ...linked, phone: [seen] }, map, cards, both);
    expect(learning.provisional).toEqual([]);
    expect(learning.phoneTrust).toEqual([{ bank: "Inter", judged: 0, matched: 0, trusted: false }]);
  });

  it("steps aside once the bank brings the same charge", () => {
    const brought = txn({
      account_id: "cartao",
      date: "2026-10-07",
      amount: 4590,
      card_number: "2222",
    });
    expect(read([seen], [brought]).provisional).toEqual([]);
    expect(read([seen], [brought]).lines).toHaveLength(4);
  });

  it("stops counting the app when the bank, read days later, never brought one", () => {
    // Read on the 1st; the bank, read on the 8th, has no such charge.
    const wrong = { ...seen, id: "phone-0000", amount: 9990, at: "2026-10-01T15:00:00.000Z" };
    expect(read([wrong, seen]).provisional).toEqual([]);
    expect(read([wrong, seen]).phoneTrust).toEqual([
      { bank: "Inter", judged: 4, matched: 3, trusted: false },
    ]);
  });

  it("counts one purchase both bank apps told once", () => {
    const twin = { ...seen, id: "phone-0002", last4: null, at: "2026-10-06T15:01:00.000Z" };
    expect(read([twin, seen]).provisional).toMatchObject([{ card: "Visa Lia", amount: 4590 }]);
  });

  it("finds its card by digits the bank already brought, whatever the bank's label", () => {
    const bradesco = proven("Bradesco", "7777");
    const other = { ...seen, bank: "Bradesco" as const, last4: "7777" };
    expect(
      bankInput(
        { ...linked, txns: bradesco.txns, phone: [...bradesco.phone, other] },
        map,
        cards,
        both,
      ).provisional,
    ).toMatchObject([{ card: "Visa", amount: 4590 }]);
  });

  it("is left out when no linked bank is the phone's", () => {
    const other = { ...seen, bank: "Bradesco" as const, last4: "9999" };
    expect(bankInput({ ...linked, phone: [other] }, map, cards).phoneTrust).toEqual([]);
  });
});

describe("a card outside Open Finance, by its closing e-mail", () => {
  // Closes on the 25th, due on the 2nd; no bank feed at all.
  const nu: CardConfig = {
    name: "Cartao Roxo",
    closingDay: 25,
    dueDay: 2,
    closingEstimated: false,
  };
  const mailed = {
    ...rows,
    mailedBills: [{ card: "Cartao Roxo", due_date: "2026-11-02", total: 4321 }],
  };

  it("is a closed bill of that card alone", () => {
    expect(bankInput(mailed, map, [...cards, nu]).closed).toContainEqual({
      cards: ["Cartao Roxo"],
      billMonth: "2026-11",
      total: 4321,
      holder: "Cartao Roxo",
    });
  });

  it("proposes the bill in Para lançar while it is still to be paid", async () => {
    const { ledger } = await import("../../../packages/engine/test/builders.ts");
    const view = bankView(
      { ...mailed, txns: [], bills: [] },
      ledger("2026-10-01", 92, 100000),
      [...cards, nu],
      UserSettings.parse({ bankCards: map }),
      localDate("2026-10-28"),
    );
    expect(view?.queue?.map((i) => i.key)).toEqual(["card:cartao roxo:2026-11-02=0>4321"]);
  });

  it("is read from its table", async () => {
    const db = sqliteD1();
    db.sqlite.exec(
      "INSERT INTO bank_item (item_id, label, synced_at) VALUES ('i', 'Banco', '2026-10-08T09:00:00Z'); INSERT INTO mailed_bill (card, due_date, total, read_at) VALUES ('Cartao Roxo', '2026-11-02', 4321, 't')",
    );
    expect((await loadBank(db as never))?.mailedBills).toEqual([
      { card: "Cartao Roxo", due_date: "2026-11-02", total: 4321 },
    ]);
  });
});

describe("a light or phone bill, by the biller's e-mail", () => {
  const mailed = {
    ...rows,
    txns: [],
    bills: [],
    mailedContas: [
      {
        biller: "Luzdovale",
        due_date: "2026-11-15",
        total: 18760,
        read_at: "2026-10-20T12:00:00.000Z",
      },
    ],
  };

  it("proposes the bill on its due day while it is still to be paid, as a Conta", async () => {
    const { ledger } = await import("../../../packages/engine/test/builders.ts");
    const view = bankView(
      mailed,
      ledger("2026-10-01", 92, 100000),
      cards,
      UserSettings.parse({ bankCards: map }),
      localDate("2026-10-28"),
    );
    expect(view?.queue).toMatchObject([
      {
        key: "mail:luzdovale:2026-11-15:18760",
        kind: "conta",
        title: "Luzdovale",
        bank: [{ date: "2026-11-15", amount: -18760, description: "Conta Luzdovale por e-mail" }],
        note: "A conta chegou por e-mail e a planilha ainda não tem.",
      },
    ]);
  });

  it("is read from its table", async () => {
    const db = sqliteD1();
    db.sqlite.exec(
      "INSERT INTO bank_item (item_id, label, synced_at) VALUES ('i', 'Banco', '2026-10-08T09:00:00Z'); INSERT INTO mailed_conta (biller, due_date, total, read_at) VALUES ('Luzdovale', '2026-11-15', 18760, 't')",
    );
    expect((await loadBank(db as never))?.mailedContas).toEqual([
      { biller: "Luzdovale", due_date: "2026-11-15", total: 18760, read_at: "t" },
    ]);
  });
});

describe("what Mia proposed in a conversation", () => {
  it("waits in Para lançar as a new line, saying where it came from and what was said", async () => {
    const { ledger } = await import("../../../packages/engine/test/builders.ts");
    const db = sqliteD1();
    const entry = { kind: "diario", amount: 5230, description: "Mercado", date: "2026-10-27" };
    await saveProposal(
      db as never,
      entry as never,
      new Date("2026-10-27T15:00:00Z"),
      "Gastei 52,30 no mercado",
    );
    // A row that no longer parses is left out, never guessed.
    db.sqlite.exec(
      "INSERT INTO mia_proposal (id, entry, created_at) VALUES ('bad', '{\"kind\":\"diario\"}', 't')",
    );
    const stored = await loadProposals(db as never);
    expect(stored).toHaveLength(2);
    const view = bankView(
      { ...rows, txns: [], bills: [], proposals: stored },
      ledger("2026-10-01", 92, 100000),
      cards,
      UserSettings.parse({ bankCards: map }),
      localDate("2026-10-28"),
    );
    expect(view?.queue).toMatchObject([
      {
        key: `mia:${stored.find((r) => r.id !== "bad")?.id}`,
        kind: "diario",
        title: "Mercado",
        sub: "Da sua conversa com a Mia · 27\u00a0out",
        said: "Gastei 52,30 no mercado",
        brand: null,
        bank: [],
        atBank: null,
        adjustable: true,
        note: "",
        ref: { tab: "t", a1: "A1" },
        options: [
          {
            draft: { type: "new", ...entry },
            name: "Mercado",
            go: { text: "Lançar", amount: 5230 },
          },
        ],
      },
    ]);
  });
});

describe("a card bill launched with another value (Outro valor)", () => {
  const open = {
    ...rows,
    txns: [txn({ account_id: "cartao", amount: 50000, bill_month: "2026-11", date: "2026-10-20" })],
    bills: [],
  };
  const view = async (keys: string[]) => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    // The owner launched 490,00 where the bank says 500,00.
    const days = ledger("2026-10-01", 92, 100000, {
      "2026-11-12": { saida: cell(49000, [item(49000, "Visa")]) },
    });
    return bankView(
      { ...open, ignored: keys, decided: keys },
      days,
      cards,
      UserSettings.parse({ bankCards: map }),
      localDate("2026-10-28"),
    );
  };

  it("stays quiet, and is not listed among the ignored", async () => {
    const quiet = adjustKey("Visa", localDate("2026-11-12"), cents(49000), cents(50000), "e1");
    const after = await view([quiet ?? ""]);
    expect(after?.queue).toEqual([]);
    expect(after?.ignored).toEqual([]);
    // Without it, the bill asks again.
    expect((await view([]))?.queue?.map((i) => i.key)).toEqual([
      "card:visa:2026-11-12=49000>50000",
    ]);
  });
});

describe("a bill of someone else's card with no payback in the sheet", () => {
  it("asks for the payback, unless they pay when the Pix comes", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    const days = ledger("2026-10-01", 92, 100000, {
      "2026-11-12": {
        saida: cell(50000, [item(50000, "Visa Lia")]),
        entrada: cell(50000, [item(50000, "Visa Lia", null)]),
      },
      "2026-12-12": { saida: cell(50000, [item(50000, "Visa Lia")]) },
    });
    const parcels = txn({
      account_id: "cartao",
      amount: 50000,
      installment: 1,
      installments: 2,
      date: "2026-10-20",
    });
    const hints = (cardsOfLia: string[], onArrival: string[]) =>
      bankView(
        { ...rows, txns: [parcels], bills: [] },
        days,
        cards.slice(1),
        UserSettings.parse({
          bankCards: [{ accountId: "cartao", cardNumber: null, card: "Visa Lia" }],
          othersCards: ["Visa Lia"],
          people: [{ name: "Lia", cards: cardsOfLia }],
          onArrival,
        }),
        localDate("2026-10-28"),
      )?.queue?.map((i) => i.hint);
    // Hers by Ajustes, or by the name inside the card's: Faturas reads both the same way.
    for (const cardsOfLia of [["Visa Lia"], []]) {
      expect(hints(cardsOfLia, [])).toEqual(["Fatura sem reembolso"]);
      expect(hints(cardsOfLia, ["Lia"])).toEqual([]);
    }
  });
});

describe("Lançados hoje", () => {
  it("reads today's launches back from the journal", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    const db = sqliteD1();
    const now = new Date().toISOString();
    const old = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const today = todayIn(new Date());
    db.sqlite.exec(
      `INSERT INTO bank_item (item_id, label, synced_at) VALUES ('i', 'Banco', '2026-10-08T09:00:00Z');
       INSERT INTO entry_op (entry_id, part, created_at, updated_at, state, tab, cell, date, column_name,
         section, target, amount, description, before_value, before_note, after_formula, after_note,
         before_total, after_total) VALUES
       ('e1', 0, '${now}', '${now}', 'done', '2026', 'B2', '${today}', 'diario', NULL, 'line', 1890,
         'Padaria', '{}', '', '=SUM(18,9)', 'R$ 18,90 - Padaria', 0, 1890),
       ('e0', 0, '${old}', '${old}', 'done', '2026', 'B2', '${today}', 'diario', NULL, 'line', 500,
         'Banca', '{}', '', '=SUM(5)', 'R$ 5,00 - Banca', 0, 500);
       INSERT INTO queue_decision (key, state, entry_id, created_at) VALUES
       ('mov:m1', 'launched', 'e1', '${now}')`,
    );
    const read = await loadBank(db as never);
    expect(read?.launched?.map((o) => o.entryId)).toEqual(["e1"]);
    const view = (items: ReturnType<typeof item>[]) =>
      bankView(
        {
          ...rows,
          itemRows: [{ item_id: "i", label: "Banco A", synced_at: now }],
          accounts: [{ id: "conta", type: "BANK", item_id: "i", balance: 0 }],
          txns: [txn({ id: "m1", date: today, amount: -1890, description: "PADARIA" })],
          entries: read?.entries ?? [],
          launched: read?.launched ?? [],
        },
        ledger(today, 1, 100000, {
          [today]: { diario: cell(1890 * items.length, items) },
        }),
        cards,
        UserSettings.parse({ bankCards: map }),
        today,
      )?.launched;
    expect(view([item(1890, "Padaria", null)])).toMatchObject([
      { entryId: "e1", title: "Padaria", amount: 1890, brand: "Banco A", changed: false },
    ]);
    // The owner wrote something else in the same day: only the sheet can undo it now.
    expect(view([item(1890, "Padaria", null), item(1890, "Feira", null)])).toMatchObject([
      { entryId: "e1", changed: true },
    ]);
  });
});

describe("bank tables", () => {
  it("are no bank at all until one is linked, and tell syncs apart", async () => {
    const db = sqliteD1();
    expect(await loadBank(db as never)).toBeNull();
    expect(bankVersion(null)).toBe("none");
    db.sqlite.exec(
      "INSERT INTO bank_item (item_id, label, synced_at) VALUES ('i', 'Banco', '2026-10-08T09:00:00Z')",
    );
    const read = await loadBank(db as never);
    expect(read).toMatchObject({ items: 1, syncedAt: "2026-10-08T09:00:00Z", txns: [] });
    expect(bankVersion(read)).not.toBe("none");
  });

  it("are as fresh as the bank Meu Pluggy read longest ago, not as Neko's last read", async () => {
    const db = sqliteD1();
    db.sqlite.exec(`INSERT INTO bank_item (item_id, label, synced_at, bank_updated_at) VALUES
      ('a', 'Banco A', '2026-10-08T09:00:00Z', '2026-10-08T01:25:00Z'),
      ('b', 'Banco B', '2026-10-08T09:00:00Z', '2026-10-08T01:18:00Z')`);
    expect((await loadBank(db as never))?.syncedAt).toBe("2026-10-08T01:18:00Z");
  });

  it("change version with any decision or bank value, not just a count", () => {
    const base: BankRows = { items: 1, syncedAt: "t", accounts: [], txns: [], bills: [] };
    const a = bankVersion({ ...base, decided: ["mov:a", "mov:z"] });
    expect(bankVersion({ ...base, decided: ["mov:b", "mov:z"] })).not.toBe(a);
    const t = { ...rows.txns[0] } as BankTxnRow;
    expect(bankVersion({ ...base, txns: [{ ...t, amount: t.amount + 1 }] })).not.toBe(
      bankVersion({ ...base, txns: [t] }),
    );
  });

  it("missing tables leave the sheet's screens alone", async () => {
    const db = sqliteD1();
    db.sqlite.exec(
      "DROP TABLE bank_txn; DROP TABLE bank_bill; DROP TABLE bank_account; DROP TABLE bank_item",
    );
    expect(await loadBank(db as never)).toBeNull();
  });
});

describe("settings", () => {
  it("keeps bank cards with a four-digit number or none", () => {
    expect(UserSettings.parse({}).bankCards).toEqual([]);
    expect(() =>
      UserSettings.parse({ bankCards: [{ accountId: "a", cardNumber: "12", card: "X" }] }),
    ).toThrow();
  });
});

describe("Para lançar from the bank rows", () => {
  it("keeps an ignored open bill out while the bank adds nothing, and lists it to bring back", async () => {
    const { ledger } = await import("../../../packages/engine/test/builders.ts");
    const days = ledger("2026-10-01", 92, 100000);
    const settings = UserSettings.parse({ bankCards: map });
    const open = {
      ...rows,
      txns: [txn({ account_id: "cartao", amount: 12000, bill_month: "2026-11" })],
      bills: [],
    };
    const view = (keys: string[]) =>
      bankView(
        { ...open, decided: keys, ignored: keys },
        days,
        cards,
        settings,
        localDate("2026-10-08"),
      );
    const key = "card:visa:2026-11-12=0>12000";
    expect(view([])?.queue?.map((i) => i.key)).toEqual([key]);
    const after = view([key]);
    expect(after?.queue).toEqual([]);
    expect(after?.ignored).toEqual([
      {
        key,
        date: "2026-11-12",
        title: "Fatura do Visa",
        where: "Vence 12\u00a0nov",
        brand: "Visa",
      },
    ]);
    expect(after?.checks.find((c) => c.due === "2026-11-12")).toMatchObject({
      bank: 12000,
      gap: 0,
      disagrees: false,
    });
  });

  it("leaves a pending movement waiting and words each item in the sheet's terms", async () => {
    const { ledger } = await import("../../../packages/engine/test/builders.ts");
    const days = ledger("2026-10-01", 92, 100000);
    const settings = UserSettings.parse({ bankCards: map });
    const view = bankView(
      {
        ...rows,
        itemRows: [{ item_id: "i", label: "Banco A", synced_at: "2026-10-08T09:00:00.000Z" }],
        accounts: [
          { id: "conta", type: "BANK", item_id: "i", balance: 103010 },
          { id: "cartao", type: "CREDIT", item_id: "i" },
        ],
        txns: [
          txn({ id: "p1", amount: 5000, type: "CREDIT", description: "PIX RECEBIDO" }),
          txn({ id: "p2", amount: -1990, description: "PADARIA" }),
          txn({ id: "p3", amount: -700, description: "MERCADO", status: "PENDING" }),
          // A purchase from before the Oct 12 bill's cycle began: the feed saw that cycle whole.
          txn({
            id: "c0",
            account_id: "cartao",
            date: "2026-08-20",
            amount: 4000,
            bill_id: "b0",
            bill_month: "2026-09",
            card_number: "1111",
          }),
        ],
        bills: [
          { id: "b0", account_id: "cartao", due_date: "2026-09-12", total: 4000 },
          ...rows.bills,
        ],
      },
      days,
      cards,
      settings,
      localDate("2026-10-08"),
    );
    expect(view?.queue?.map((i) => [i.key, i.title, i.sub, i.options[0]?.lines])).toEqual([
      [
        "mov:p1",
        "Pix Recebido",
        "Pix recebido · 5\u00a0out",
        [
          {
            label: "Entrada de 5\u00a0out",
            what: "Entrada",
            day: "5\u00a0out",
            change: "new",
            before: 0,
            after: 5000,
          },
        ],
      ],
      [
        "mov:p2",
        "Padaria",
        "Débito · 5\u00a0out",
        [
          {
            label: "Diário de 5\u00a0out",
            what: "Diário",
            day: "5\u00a0out",
            change: "new",
            before: 0,
            after: 1990,
          },
        ],
      ],
      // The closed bill shared by both cards lists none of its lines: the holder's card answers.
      [
        "card:visa:2026-10-12=0>98000",
        "Fatura do Visa",
        "Vence 12\u00a0out",
        [
          {
            label: "Saída de 12\u00a0out",
            what: "Saída",
            day: "12\u00a0out",
            change: "edit",
            before: 0,
            after: 98000,
          },
        ],
      ],
    ]);
    expect(view?.queue?.map((i) => i.brand)).toEqual(["Banco A", "Banco A", "Visa"]);
    expect(view?.queue?.[1]?.bank).toEqual([
      { date: "2026-10-05", amount: -1990, description: "PADARIA", label: "Banco A" },
    ]);
    // The bank has 30,10 more than the sheet, and the two items above are exactly that.
    expect(view?.saldo).toEqual({
      date: "2026-10-07",
      sheet: 100000,
      bank: 103010,
      launching: 3010,
      diff: 0,
      stale: [],
      waiting: [],
      banks: ["Banco A"],
      ignored: false,
    });
  });
});

describe("Saldo against the bank", () => {
  it("is set aside with Ignorar like any item, until the difference changes", async () => {
    const { ledger } = await import("../../../packages/engine/test/builders.ts");
    const view = (balance: number) =>
      bankView(
        {
          ...rows,
          itemRows: [{ item_id: "i", label: "Nubank", synced_at: "2026-10-08T09:00:00.000Z" }],
          accounts: [{ id: "conta", type: "BANK", item_id: "i", balance }],
          txns: [],
          bills: [],
          decided: ["saldo:569500"],
          ignored: ["saldo:569500"],
        },
        ledger("2026-10-01", 92, 100000),
        cards,
        UserSettings.parse({ bankCards: map }),
        localDate("2026-10-08"),
      );
    const aside = view(669500);
    expect(aside?.saldo).toMatchObject({ diff: 569500, ignored: true });
    expect(aside?.ignored).toEqual([
      {
        key: "saldo:569500",
        date: "2026-10-07",
        title: "Saldo do Nubank",
        where: "No fim de 7\u00a0out",
        brand: "Nubank",
      },
    ]);
    expect(allLaunched(aside?.queue, aside?.saldo)).toBe(true);
    const other = view(669501);
    expect(other?.ignored).toEqual([]);
    expect(allLaunched(other?.queue, other?.saldo)).toBe(false);
  });

  it("takes out of yesterday's balance a debit the bank made today and still lists as pending", async () => {
    const { ledger } = await import("../../../packages/engine/test/builders.ts");
    const days = ledger("2026-10-01", 92, 100000);
    const view = bankView(
      {
        ...rows,
        itemRows: [{ item_id: "i", label: "Banco A", synced_at: "2026-10-08T09:00:00.000Z" }],
        accounts: [{ id: "conta", type: "BANK", item_id: "i", balance: 99001 }],
        // An insurance debit of this morning: already off the balance, though still pending.
        txns: [txn({ date: "2026-10-08", amount: -999, description: "SEGURO", status: "PENDING" })],
        bills: [],
      },
      days,
      cards,
      UserSettings.parse({ bankCards: map }),
      localDate("2026-10-08"),
    );
    expect(view?.saldo).toMatchObject({ date: "2026-10-07", sheet: 100000, bank: 100000, diff: 0 });
  });
});

describe("a bank Meu Pluggy stopped reading", () => {
  it("is named with the last day it was read, once a whole day went by", async () => {
    const { ledger } = await import("../../../packages/engine/test/builders.ts");
    const view = (today: string) =>
      bankView(
        {
          ...rows,
          itemRows: [
            { item_id: "a", label: "Banco A", synced_at: "2026-10-08T09:00:00.000Z" },
            // Neko asked today, but the bank itself was last read two days ago.
            {
              item_id: "b",
              label: "Banco B",
              synced_at: "2026-10-08T09:00:00.000Z",
              read_at: "2026-10-06T11:00:00.000Z",
            },
          ],
          accounts: [],
          txns: [],
          bills: [],
        },
        ledger("2026-10-01", 92, 100000),
        cards,
        UserSettings.parse({ bankCards: map }),
        localDate(today),
      );
    expect(view("2026-10-08")?.stalled).toEqual([{ label: "Banco B", since: "2026-10-06" }]);
    expect(view("2026-10-07")?.stalled).toEqual([]);
  });
});

describe("money to move before the bank debits a bill", () => {
  // The bank debited last month's bill from its own account, so it debits this one there too.
  const debiting: BankRows = {
    items: 1,
    syncedAt: "2026-11-10T09:00:00.000Z",
    itemRows: [{ item_id: "i", label: "Banco Azul", synced_at: "2026-11-10T09:00:00.000Z" }],
    accounts: [
      { id: "conta", type: "BANK", item_id: "i", balance: 100000 },
      { id: "cartao", type: "CREDIT", item_id: "i" },
    ],
    txns: [txn({ date: "2026-10-14", amount: -140000, description: "GASTOS CARTAO DE CREDITO" })],
    bills: [],
  };

  it("is the bill, holder and additional card together, less what the account has", async () => {
    const { cell, item, ledger } = await import("../../../packages/engine/test/builders.ts");
    const days = ledger("2026-10-01", 92, 500000, {
      "2026-11-12": { saida: cell(150000, [item(120000, "Visa"), item(30000, "Visa Lia")]) },
    });
    const view = bankView(
      debiting,
      days,
      cards,
      UserSettings.parse({ bankCards: map }),
      localDate("2026-11-10"),
    );
    expect(view?.transfers).toEqual([
      {
        to: "Banco Azul",
        amount: 50000,
        balance: 100000,
        bills: [
          { card: "Visa", due: "2026-11-12", amount: 120000 },
          { card: "Visa Lia", due: "2026-11-12", amount: 30000 },
        ],
      },
    ]);
  });
});

describe("each card's last digits", () => {
  const ends = (bankCards: UserSettings["bankCards"], number: string | null = "5678") =>
    bankView(
      { ...rows, accounts: [{ id: "cartao", type: "CREDIT", number }] },
      [],
      cards,
      UserSettings.parse({ bankCards }),
      localDate("2026-10-08"),
    )?.cardEnds;

  it("come from the card's own number, else from its account's", () => {
    expect(ends(map)).toEqual([
      { card: "Visa", last4: "5678" },
      { card: "Visa Lia", last4: "2222" },
    ]);
    expect(ends(map.slice(0, 1), null)).toEqual([]);
  });

  it("are not what makes a card linked: its account is", () => {
    const linked = (accounts: BankRows["accounts"]) =>
      bankView(
        {
          ...rows,
          accounts,
          txns: [],
          mailedBills: [{ card: "Cartao Roxo", due_date: "2026-11-02", total: 4321 }],
        },
        [],
        cards,
        // One card with two numbers, so with no digits; no limit and no purchase either.
        UserSettings.parse({ bankCards: map.map((m) => ({ ...m, card: "Visa" })) }),
        localDate("2026-10-08"),
      )?.linked;
    expect(linked([{ id: "cartao", type: "CREDIT" }])).toEqual(["Visa"]);
    // Its bank was removed in Ajustes, and the card's mapping stayed.
    expect(linked([])).toEqual([]);
    expect(linked([{ id: "cartao", type: "BANK" }])).toEqual([]);
  });

  it("stay out when one sheet card stands for several numbers", () => {
    expect(ends(map.map((m) => ({ ...m, card: "Visa" })))).toEqual([]);
  });
});

describe("a yield the bank does not list", () => {
  const today = localDate("2026-10-20");
  const settings = UserSettings.parse({ bankCards: map });
  const yieldLine = (amount: number) => ({
    entrada: {
      amount: cents(amount),
      items: [{ amount: cents(amount), description: "Rendimentos Azul", section: null }],
      unparsed: [],
      ref: { tab: "t", a1: "A1" },
    },
  });
  const view = async (
    balance: number,
    {
      days = {},
      ignored = [],
      readAt = "2026-10-20T09:02:00Z",
      more = [],
    }: {
      days?: Record<string, ReturnType<typeof yieldLine>>;
      ignored?: string[];
      readAt?: string | null;
      more?: BankTxnRow[];
    } = {},
  ) => {
    const { ledger } = await import("../../../packages/engine/test/builders.ts");
    const syncedAt = "2026-10-20T09:02:00Z";
    const bank: BankRows = {
      items: 1,
      syncedAt,
      itemRows: [{ item_id: "i", label: "Banco Azul", synced_at: syncedAt, read_at: readAt }],
      accounts: [{ id: "azul", type: "BANK", item_id: "i", balance }],
      // Listed once, when the bank still did.
      txns: [
        txn({
          id: "y",
          account_id: "azul",
          date: "2026-10-02",
          amount: 31,
          type: "CREDIT",
          description: "RENDIMENTOS",
        }),
        ...more,
      ],
      bills: [],
      ignored,
      decided: ignored,
    };
    return bankView(
      bank,
      ledger("2026-10-01", 92, 100000, { "2026-10-02": yieldLine(31), ...days }),
      cards,
      settings,
      today,
    );
  };

  it("comes to Para lançar, and the Saldo does not ask for the same money", async () => {
    const v = await view(100031 + 60);
    expect(v?.queue).toMatchObject([
      {
        key: "rend:azul:2026-10-20:60",
        kind: "entrada",
        title: "Rendimentos Azul",
        sub: "Rendimento · 20\u00a0out",
        note: "O banco não listou este rendimento: é o que o saldo tem a mais que a planilha.",
        atBank: null,
        brand: "Banco Azul",
        amount: 60,
      },
    ]);
    expect(v?.saldo).toMatchObject({ diff: 0, sheet: 100031, bank: 100031 });
  });

  it("is quiet once launched today, with the Saldo matching", async () => {
    const v = await view(100031 + 60, { days: { "2026-10-20": yieldLine(60) } });
    expect(v?.queue).toEqual([]);
    expect(v?.saldo).toMatchObject({ diff: 0, waiting: [] });
  });

  it("ignored, stays in the Saldo's gap", async () => {
    const v = await view(100031 + 60, { ignored: ["rend:azul:2026-10-20:60"] });
    expect(v?.queue).toEqual([]);
    expect(v?.ignored?.map((i) => i.key)).toEqual(["rend:azul:2026-10-20:60"]);
    expect(v?.saldo).toMatchObject({ diff: 60 });
  });

  it("is one a day: what the balance gains after it is asked by the Saldo, never hidden", async () => {
    const v = await view(100031 + 90, { days: { "2026-10-20": yieldLine(60) } });
    expect(v?.queue).toEqual([]);
    expect(v?.saldo).toMatchObject({ diff: 30, waiting: [] });
  });

  it("does not bring back a listed credit the owner ignored", async () => {
    const pix = txn({
      id: "a",
      account_id: "azul",
      date: "2026-10-19",
      amount: 60,
      type: "CREDIT",
      description: "PIX RECEBIDO",
    });
    const v = await view(100031 + 60, { more: [pix], ignored: ["mov:a"] });
    expect(v?.queue).toEqual([]);
    expect(v?.saldo).toMatchObject({ diff: 60 });
  });

  it("waits for Meu Pluggy to read the bank, though Neko fetched it today", async () => {
    // Or when it does not say when it did.
    for (const readAt of ["2026-10-18T09:00:00Z", null]) {
      const v = await view(100031 + 60, { readAt });
      expect(v?.queue).toEqual([]);
      expect(v?.saldo).toMatchObject({ diff: 60 });
    }
  });

  it("leaves the day of a Cofrinho withdrawal to the Saldo", async () => {
    const pot = (over: Partial<BankTxnRow>) =>
      txn({ account_id: "azul", date: "2026-10-20", ...over });
    const v = await view(100031 - 8, {
      more: [
        pot({ id: "out", amount: -1500, description: "Liberação de dinheiro" }),
        pot({
          id: "in",
          amount: 1492,
          type: "CREDIT",
          description: "Dinheiro retirado Cofrinho X",
        }),
      ],
    });
    expect(v?.queue?.map((i) => i.title)).toEqual(["Desconto resgate Cofrinho X"]);
  });

  it("leaves a bigger gap to the Saldo", async () => {
    const v = await view(100031 + 6000);
    expect(v?.queue).toEqual([]);
    expect(v?.saldo).toMatchObject({ diff: 6000 });
  });
});
