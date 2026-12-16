import { describe, expect, it } from "vitest";
import {
  type BankCardLine,
  type BankMovement,
  billChecks,
  type CardConfig,
  cents,
  linesBehind,
  localDate,
  movedToday,
  stalledBanks,
  unmatchedMovements,
} from "../src/index.ts";
import { cell, item, ledger } from "./builders.ts";

const visa: CardConfig = { name: "Visa", closingDay: 3, dueDay: 10, closingEstimated: false };
const line = (
  amount: number,
  billMonth: string,
  over: Partial<BankCardLine> = {},
): BankCardLine => ({
  card: "Visa",
  amount: cents(amount),
  billMonth,
  description: "LOJA",
  installment: null,
  installments: null,
  ...over,
});

describe("bills: what the bank already knows against what the sheet expects", () => {
  // Sheet: Visa 300,00 on Nov 10 and nothing yet on Dec 10.
  const days = ledger("2026-10-01", 92, 0, {
    "2026-11-10": { saida: cell(30000, [item(30000, "Visa")]) },
  });
  const today = localDate("2026-10-20");

  it("sums each future bill and its parcels, and the gap to the sheet", () => {
    const checks = billChecks(
      days,
      [visa],
      [
        line(12000, "2026-11", { installment: 2, installments: 5 }),
        line(5050, "2026-11"),
        line(12000, "2026-12", { installment: 3, installments: 5 }),
      ],
      today,
    );
    expect(checks).toMatchObject([
      { card: "Visa", due: "2026-11-10", bank: 17050, parcels: 12000, sheet: 30000, gap: -12950 },
      { card: "Visa", due: "2026-12-10", bank: 12000, parcels: 12000, sheet: 0, gap: 12000 },
    ]);
    // An open bill below the sheet is only still growing.
    expect(checks[0]?.disagrees).toBe(false);
  });

  it("keeps each bill's lines, purchases first, and flags only a real disagreement", () => {
    const checks = billChecks(
      days,
      [visa],
      [
        line(12000, "2026-11", { installment: 2, installments: 5, date: localDate("2026-10-04") }),
        line(5050, "2026-11", { description: "MERCADO", date: localDate("2026-10-08") }),
        line(1000, "2026-11", { description: "PADARIA", date: localDate("2026-10-12") }),
        line(31000, "2026-12"),
      ],
      today,
      [{ cards: ["Visa"], billMonth: "2026-11", total: cents(18050) }],
    );
    expect(checks[0]?.lines.map((l) => l.description)).toEqual(["PADARIA", "MERCADO", "LOJA"]);
    // Closed below the sheet, and open above it: both mean the sheet should change.
    expect(checks.map((c) => [c.due, c.closed, c.disagrees])).toEqual([
      ["2026-11-10", true, true],
      ["2026-12-10", false, true],
    ]);
  });

  it("takes a few cents over the sheet on an open bill for the bank's rounding, not a change", () => {
    const checks = billChecks(
      days,
      [visa],
      [line(30011, "2026-11"), line(30100, "2026-12")],
      today,
    );
    expect(checks.map((c) => [c.due, c.gap, c.disagrees])).toEqual([
      ["2026-11-10", 11, false],
      ["2026-12-10", 30100, true],
    ]);
  });

  it("carries the parcels still to come onto the next bills, once per purchase", () => {
    const checks = billChecks(
      days,
      [visa],
      [
        line(12000, "2026-11", { description: "LOJA PARC 02/04", installment: 2, installments: 4 }),
        line(12000, "2026-12", { description: "LOJA PARC 03/04", installment: 3, installments: 4 }),
        line(5000, "2026-11", { description: "SAPATO", installment: 1, installments: 2 }),
      ],
      today,
    );
    expect(checks.map((c) => [c.due, c.parcels])).toEqual([
      ["2026-11-10", 17000],
      ["2026-12-10", 17000],
    ]);
  });

  it("carries the later parcel's value ahead, not the first one's rounding", () => {
    // The bank puts the rounding on parcel 1 (41,80); parcels 2 on are 41,70.
    const checks = billChecks(
      days,
      [visa],
      [
        line(4180, "2026-10", { installment: 1, installments: 12 }),
        line(4170, "2026-11", { installment: 2, installments: 12 }),
      ],
      today,
    );
    expect(checks.map((c) => [c.due, c.parcels])).toEqual([
      ["2026-11-10", 4170],
      ["2026-12-10", 4170],
    ]);
  });

  it("counts a closed bill by its total, even when the bank listed only part of it", () => {
    const checks = billChecks(
      days,
      [visa],
      [line(25000, "2026-11"), line(12000, "2026-12", { installment: 1, installments: 2 })],
      today,
      [{ cards: ["Visa"], billMonth: "2026-11", total: cents(30000) }],
    );
    expect(checks.map((c) => [c.due, c.bank, c.gap])).toEqual([
      ["2026-11-10", 30000, 0],
      ["2026-12-10", 12000, 12000],
    ]);
  });

  describe("a closed bill shared by holder and additional cards", () => {
    const lia: CardConfig = { ...visa, name: "Visa Lia" };
    // Sheet: Visa 300,00 and Visa Lia 100,00 on Nov 10; the bank's bill is 400,00.
    const shared = ledger("2026-10-01", 92, 0, {
      "2026-11-10": { saida: cell(40000, [item(30000, "Visa"), item(10000, "Visa Lia")]) },
    });
    const closed = [{ cards: ["Visa", "Visa Lia"], billMonth: "2026-11", total: cents(40000) }];
    const gaps = (lines: BankCardLine[], total = 40000) =>
      billChecks(shared, [visa, lia], lines, today, [{ ...closed[0]!, total: cents(total) }]).map(
        (c) => [c.card, c.gap],
      );

    it("keeps the sheet's split when its sum is the bill", () => {
      // The bank left a line out and put a later purchase on Lia: the sheet already adds up.
      expect(gaps([line(29000, "2026-11"), line(12000, "2026-11", { card: "Visa Lia" })])).toEqual([
        ["Visa", 0],
        ["Visa Lia", 0],
      ]);
    });

    it("follows the bank's lines when theirs add up to the bill", () => {
      expect(
        gaps([line(32000, "2026-11"), line(10000, "2026-11", { card: "Visa Lia" })], 42000),
      ).toEqual([
        ["Visa", 2000],
        ["Visa Lia", 0],
      ]);
    });

    const holder = (lines: BankCardLine[], total: number) =>
      billChecks(shared, [visa, lia], lines, today, [
        { ...closed[0]!, total: cents(total), holder: "Visa" },
      ]).map((c) => [c.card, c.bank, c.gap]);
    // A purchase on the bill before, so the feed already ran when this bill's cycle began (Oct 3).
    const before = line(5000, "2026-10", { date: localDate("2026-09-20") });

    it("puts what the bank's lines miss on the holder's card when neither adds up", () => {
      // The feed left out 10,00 the bill has: the holder answers for the bill, so it goes there.
      expect(
        holder(
          [before, line(31000, "2026-11"), line(10000, "2026-11", { card: "Visa Lia" })],
          42000,
        ),
      ).toEqual([
        ["Visa", 32000, 2000],
        ["Visa Lia", 10000, 0],
      ]);
      // A credit the feed left out lowers the holder's part the same way.
      expect(
        holder(
          [before, line(31000, "2026-11"), line(10000, "2026-11", { card: "Visa Lia" })],
          39000,
        ),
      ).toEqual([
        ["Visa", 29000, -1000],
        ["Visa Lia", 10000, 0],
      ]);
    });

    it("says nothing when the feed began midway through the bill's cycle", () => {
      // Linked on Oct 25: the few lines it has are no split, the holder would take nearly all.
      expect(
        holder(
          [
            line(31000, "2026-11", { date: localDate("2026-10-26") }),
            line(10000, "2026-11", { card: "Visa Lia", date: localDate("2026-10-27") }),
          ],
          42000,
        ),
      ).toEqual([]);
    });

    it("says nothing when neither adds up and no card is the holder's", () => {
      expect(
        gaps([line(31000, "2026-11"), line(10000, "2026-11", { card: "Visa Lia" })], 42000),
      ).toEqual([]);
    });
  });

  it("keeps apart two equal purchases a month apart", () => {
    const checks = billChecks(
      days,
      [visa],
      [
        line(10000, "2026-11", { installment: 1, installments: 3 }),
        line(10000, "2026-11", { installment: 2, installments: 3 }),
      ],
      today,
    );
    expect(checks.map((c) => [c.due, c.parcels])).toEqual([
      ["2026-11-10", 20000],
      ["2026-12-10", 20000],
    ]);
  });

  it("adds no parcels ahead when the bank put the whole plan on one bill", () => {
    const checks = billChecks(
      days,
      [visa],
      [1, 2, 3, 4].map((k) =>
        line(k === 1 ? 2397 : 2396, "2026-11", { installment: k, installments: 4 }),
      ),
      today,
    );
    expect(checks.map((c) => [c.due, c.parcels])).toEqual([["2026-11-10", 9585]]);
  });

  it("knows a parcel the bank lists ahead with a shorter text or a rounded value", () => {
    const checks = billChecks(
      days,
      [visa],
      [
        line(1820, "2026-11", {
          description: "MERCADOLIVRE*MERCADOLI",
          installment: 3,
          installments: 4,
        }),
        line(1820, "2026-12", {
          description: "MERCADOLIVRE*MERC",
          installment: 4,
          installments: 4,
        }),
        line(2875, "2026-11", { description: "LOJA X", installment: 1, installments: 2 }),
        line(2873, "2026-12", { description: "LOJA X", installment: 2, installments: 2 }),
      ],
      today,
    );
    expect(checks.map((c) => [c.due, c.bank])).toEqual([
      ["2026-11-10", 4695],
      ["2026-12-10", 4693],
    ]);
  });

  it("leaves out bills the sheet does not reach yet", () => {
    const checks = billChecks(
      days,
      [visa],
      [line(12000, "2026-12", { installment: 1, installments: 3 })],
      today,
    );
    // Dec is in the sheet; Jan and Feb are past the ledger's last day.
    expect(checks.map((c) => c.due)).toEqual(["2026-12-10"]);
  });

  it("keeps a bill already due when asked, with its lines, never as a disagreement", () => {
    const checks = billChecks(
      days,
      [visa],
      [line(1000, "2026-10", { description: "PADARIA" })],
      today,
      [],
      localDate("2026-06-01"),
    );
    expect(checks).toMatchObject([{ due: "2026-10-10", bank: 1000, disagrees: false }]);
    expect(checks[0]?.lines.map((l) => l.description)).toEqual(["PADARIA"]);
  });

  it("reads a bill already due where the sheet wrote it, off the due day", () => {
    // Paid late: the sheet carries Oct's 10,00 on Oct 13. Nov is still to pay: its due day only.
    const late = ledger("2026-10-01", 92, 0, {
      "2026-10-13": { saida: cell(1000, [item(1000, "Visa")]) },
      "2026-11-17": { saida: cell(2000, [item(2000, "Visa")]) },
    });
    const checks = billChecks(
      late,
      [visa],
      [line(1000, "2026-10"), line(2000, "2026-11")],
      localDate("2026-10-20"),
      [{ cards: ["Visa"], billMonth: "2026-10", total: cents(1000) }],
      localDate("2026-06-01"),
    );
    expect(checks.map((c) => [c.due, c.sheet, c.gap])).toEqual([
      ["2026-10-10", 1000, 0],
      ["2026-11-10", 0, 2000],
    ]);
  });

  it("leaves out bills already due and cards the sheet does not know", () => {
    const checks = billChecks(
      days,
      [visa],
      [line(1000, "2026-10"), line(1000, "2026-11", { card: "Outro" })],
      today,
    );
    expect(checks).toEqual([]);
  });

  it("a refund lowers the bill; a payment of the previous bill is not part of it", () => {
    const checks = billChecks(
      days,
      [visa],
      [
        line(10000, "2026-11"),
        line(-2500, "2026-11", { description: "ESTORNO LOJA" }),
        line(-30000, "2026-11", { description: "PAGAMENTO RECEBIDO" }),
      ],
      today,
    );
    expect(checks[0]).toMatchObject({ bank: 7500 });
  });
});

describe("account movements the sheet does not have", () => {
  const days = ledger("2026-10-01", 20, 0, {
    "2026-10-03": { entrada: cell(500025, [item(500025, "Salário", null)]) },
    "2026-10-05": { saida: cell(135000, [item(135000, "Aluguel", "contas")]) },
    "2026-10-07": { saida: cell(4990) },
  });
  const today = localDate("2026-10-15");
  const mov = (date: string, amount: number, description = "x", account = "a"): BankMovement => ({
    date: localDate(date),
    amount: cents(amount),
    description,
    account,
  });

  it("matches by exact amount within 7 days, each sheet line used once", () => {
    const missing = unmatchedMovements(
      days,
      [
        mov("2026-10-02", 500025, "SALARIO"),
        mov("2026-10-09", -135000, "PIX ALUGUEL"),
        mov("2026-10-07", -4990, "LOJA"),
        mov("2026-10-08", -4990, "LOJA DE NOVO"),
        mov("2026-10-14", -1000, "PADARIA"),
      ],
      today,
    );
    expect(missing.map((m) => m.description)).toEqual(["LOJA DE NOVO", "PADARIA"]);
  });

  it("does not look past 7 days, nor at movements after today", () => {
    const missing = unmatchedMovements(
      days,
      [mov("2026-10-13", -135000, "LONGE DEMAIS"), mov("2026-10-16", -500, "AMANHÃ")],
      today,
    );
    expect(missing.map((m) => m.description)).toEqual(["LONGE DEMAIS"]);
  });

  it("an entrada never pays for a saída of the same amount", () => {
    const missing = unmatchedMovements(days, [mov("2026-10-05", 135000, "DEVOLUÇÃO")], today);
    expect(missing).toHaveLength(1);
  });

  it("leaves out money moved between the owner's own accounts", () => {
    const missing = unmatchedMovements(
      days,
      [
        mov("2026-10-04", -1392874, "PIX ENVIADO", "banco"),
        mov("2026-10-04", 1392874, "PIX RECEBIDO", "carteira"),
        mov("2026-10-05", -2000, "PIX ENVIADO", "banco"),
        mov("2026-10-05", 2000, "DEVOLUÇÃO", "banco"),
        mov("2026-10-06", -3000, "TRANSF POUP PARA C/C", "banco"),
        mov("2026-10-06", 3000, "TRANSF POUP PARA C/C", "banco"),
      ],
      today,
    );
    expect(missing.map((m) => m.description)).toEqual(["PIX ENVIADO", "DEVOLUÇÃO"]);
  });

  it("does not take a Pix to someone else as the other half of a move to oneself", () => {
    const missing = unmatchedMovements(
      days,
      [
        mov("2026-10-10", -7000, "Pix enviado Bia Exemplo Souza", "carteira"),
        mov("2026-10-10", 7000, "Pix recebido - Ana Teste Lima", "banco"),
        mov("2026-10-10", -7000, "Pix enviado - Ana Teste Lima", "banco"),
        mov("2026-10-10", 7000, "Pix recebido ANA TESTE LIMA", "carteira"),
        mov("2026-10-10", -7000, "Pix enviado Ana Teste Lima", "carteira"),
        mov("2026-10-10", -7000, "Pix enviado Bia Exemplo Souza", "carteira"),
      ],
      today,
    );
    expect(missing.map((m) => m.description)).toEqual([
      "Pix enviado Bia Exemplo Souza",
      "Pix enviado Bia Exemplo Souza",
    ]);
  });

  it("leaves out the payment of a card bill, which the bills already check", () => {
    const missing = unmatchedMovements(
      days,
      [
        mov("2026-10-12", -512340, "GASTOS CARTAO DE CREDITO - DOCTO: 1"),
        mov("2026-10-02", -18740, "Pagamento efetuado - Pagamento Fatura"),
      ],
      today,
    );
    expect(missing).toEqual([]);
  });

  it("leaves out a card bill payment the bank gives back, as it left out the payment", () => {
    const missing = unmatchedMovements(
      days,
      [
        mov("2026-10-01", -214, "Pagamento efetuado - Pagamento Fatura"),
        mov("2026-10-03", 214, "Ressarcimento - pagamento cartão - Débito Automático Parcial"),
        mov("2026-10-05", 18740, "Estorno pagamento de fatura"),
        mov("2026-10-06", 5000, "Estorno de pagamento com cartão - Loja"),
      ],
      today,
    );
    expect(missing.map((m) => m.description)).toEqual(["Estorno de pagamento com cartão - Loja"]);
  });

  it("takes one movement for two lines of the same sheet day", () => {
    const two = ledger("2026-10-01", 20, 0, {
      "2026-10-07": {
        entrada: cell(243887, [item(89037, "Carro"), item(9850, "Remédio"), item(145000, "Lia")]),
      },
    });
    expect(unmatchedMovements(two, [mov("2026-10-07", 98887, "PIX RECEBIDO")], today)).toEqual([]);
  });
});

describe("the purchases behind a bill's change", () => {
  const on = (
    amount: number,
    date: string,
    description: string,
    over: Partial<BankCardLine> = {},
  ) => line(amount, "2026-11", { date: localDate(date), description, ...over });
  const bill = [
    on(1317, "2026-10-15", "PADARIA"),
    on(5000, "2026-10-14", "POSTO"),
    on(231780, "2026-10-01", "MERCADO"),
  ];

  it("takes the newest lines that add up to the change", () => {
    expect(linesBehind(bill, cents(1317))?.map((l) => l.description)).toEqual(["PADARIA"]);
    expect(linesBehind(bill, cents(6317))?.map((l) => l.description)).toEqual(["PADARIA", "POSTO"]);
  });

  it("finds them among the newest when the bank dated one earlier than it showed it", () => {
    expect(linesBehind(bill, cents(5000))?.map((l) => l.description)).toEqual(["POSTO"]);
  });

  it("counts a refund as part of the change", () => {
    const refund = [on(-2000, "2026-10-16", "ESTORNO LOJA"), ...bill];
    expect(linesBehind(refund, cents(-683))?.map((l) => l.description)).toEqual([
      "ESTORNO LOJA",
      "PADARIA",
    ]);
  });

  it("takes them when the bank's parcel rounding leaves a few cents over", () => {
    // 13,17 + 50,00 = 63,17, but the bill rose 63,13: a plan's parcel came 4 cents lower.
    expect(linesBehind(bill, cents(6313))?.map((l) => l.description)).toEqual(["PADARIA", "POSTO"]);
    expect(linesBehind(bill, cents(6327))?.map((l) => l.description)).toEqual(["PADARIA", "POSTO"]);
    // Past the rounding it is no longer those lines.
    expect(linesBehind(bill, cents(6340))).toBeNull();
  });

  it("prefers lines that add up exactly over newer ones a few cents off", () => {
    const close = [on(995, "2026-10-16", "BANCA"), on(5, "2026-10-15", "TAXA"), ...bill];
    expect(linesBehind(close, cents(1000))?.map((l) => l.description)).toEqual(["BANCA", "TAXA"]);
    const among = [on(1312, "2026-10-16", "CAFE"), ...bill];
    expect(linesBehind(among, cents(1317))?.map((l) => l.description)).toEqual(["PADARIA"]);
  });

  it("says nothing when no lines add up to it", () => {
    expect(linesBehind(bill, cents(1000))).toBeNull();
    expect(linesBehind(bill, cents(0))).toBeNull();
    expect(linesBehind([], cents(1317))).toBeNull();
  });

  it("counts a later parcel as old, though the bank dates it in this cycle", () => {
    const parcel = on(1317, "2026-10-20", "LOJA 07/12", { installment: 7, installments: 12 });
    expect(linesBehind([parcel, ...bill], cents(1317))?.map((l) => l.description)).toEqual([
      "PADARIA",
    ]);
  });

  it("puts undated lines, read before the day was kept, last", () => {
    const old = [line(1317, "2026-11", { description: "SEM DATA" }), ...bill];
    expect(linesBehind(old, cents(1317))?.map((l) => l.description)).toEqual(["PADARIA"]);
  });
});

describe("what moved today, before comparing with yesterday's Saldo", () => {
  const today = localDate("2026-10-15");
  // The sheet paid the 4.990,35 bill (two card lines) on its due day, the 12th.
  const days = ledger("2026-10-01", 20, 0, {
    "2026-10-12": {
      saida: cell(499035, [item(312000, "Cartão Azul"), item(187035, "Cartão Lia")]),
    },
  });
  const m = (date: string, amount: number, description: string) => ({
    date: localDate(date),
    amount: cents(amount),
    description,
  });

  it("counts today's movements and leaves out the automatic investment", () => {
    expect(
      movedToday(days, today, [
        m("2026-10-15", 191, "Rendimentos"),
        m("2026-10-15", -1733, "RES APLIC AUT MAIS"),
        m("2026-10-14", 439, "Rendimentos"),
      ]),
    ).toBe(191);
  });

  it("leaves out a card bill the bank debits after the sheet already paid it", () => {
    // Without this, the money set aside for the bill shows as missing from the sheet.
    expect(
      movedToday(days, today, [m("2026-10-15", -499035, "GASTOS CARTAO DE CREDITO - DOCTO: 1")]),
    ).toBe(0);
  });

  it("leaves out the bill the bank sets aside on the next working day", () => {
    // Bill due on a Saturday: on Monday the bank lists the automatic debit as a pending provision.
    const provision = {
      ...m("2026-10-15", -499035, "PROVISAO GASTO CART CRED - DOCTO: 1"),
      pending: true,
    };
    expect(movedToday(days, today, [provision])).toBe(0);
  });

  it("leaves out a card bill the bank only scheduled for today", () => {
    // Due today: the bank lists the automatic debit as pending before it takes the money.
    const due = ledger("2026-10-01", 20, 0, {
      "2026-10-15": { saida: cell(499035, [item(499035, "Cartão Azul")]) },
    });
    const bill = {
      ...m("2026-10-15", -499035, "GASTOS CARTAO DE CREDITO - DOCTO: 1"),
      pending: true,
    };
    expect(movedToday(due, today, [bill])).toBe(0);
    expect(movedToday(due, today, [{ ...bill, pending: false }])).toBe(-499035);
  });

  it("keeps a bill paid today that the sheet takes out today", () => {
    expect(
      movedToday(days, today, [m("2026-10-15", -11930, "Pagamento de fatura Cartão de crédito")]),
    ).toBe(-11930);
  });

  // A loan parcel the sheet took out on the 11th, with the Pix that covered it.
  const loan = ledger("2026-10-01", 20, 0, {
    "2026-10-11": {
      entrada: cell(40000, [item(40000, "Parcela da moto", null)]),
      saida: cell(40000, [item(40000, "Parcela da moto", "contas")]),
    },
  });

  it("leaves out a movement the sheet already took out on an earlier day", () => {
    // The bank listed the parcel on the 11th, then dated it today: the balance already lacks it.
    expect(
      movedToday(loan, today, [
        m("2026-10-11", 40000, "PIX RECEBIDO - REM: FULANO"),
        m("2026-10-15", -40000, "PARCELA OPER CREDITO - CONTR 1"),
      ]),
    ).toBe(0);
  });

  it("counts it when an older movement already answers for that sheet line", () => {
    expect(
      movedToday(loan, today, [
        m("2026-10-11", -40000, "PARCELA OPER CREDITO - CONTR 1"),
        m("2026-10-15", -40000, "PARCELA OPER CREDITO - CONTR 1"),
      ]),
    ).toBe(-40000);
  });

  it("matches against every account's movements, counting only this account's", () => {
    const parcel = { ...m("2026-10-15", -40000, "PARCELA OPER CREDITO"), account: "a" };
    const other = { ...m("2026-10-11", -40000, "Pagamento de conta"), account: "b" };
    // In account b, the older payment took the sheet line: today's parcel is new money moving.
    expect(movedToday(loan, today, [parcel], [parcel, other])).toBe(-40000);
  });
});

describe("stalledBanks", () => {
  const today = localDate("2026-11-14");
  const read = (label: string, on: string) => ({ label, readOn: localDate(on) });

  it("names a bank Meu Pluggy has not read for two days or more, the oldest first", () => {
    expect(
      stalledBanks(
        [
          read("Inter", "2026-11-12"),
          read("Itaú", "2026-11-13"),
          read("Nubank", "2026-11-14"),
          read("Bradesco", "2026-11-09"),
        ],
        today,
      ),
    ).toEqual([
      { label: "Bradesco", since: "2026-11-09" },
      { label: "Inter", since: "2026-11-12" },
    ]);
  });

  it("says a bank once, by its oldest read, when it has more than one connection", () => {
    expect(stalledBanks([read("Inter", "2026-11-14"), read("Inter", "2026-11-11")], today)).toEqual(
      [{ label: "Inter", since: "2026-11-11" }],
    );
  });

  it("leaves out a bank never read yet: that is a new link, not a stall", () => {
    expect(stalledBanks([{ label: "Inter", readOn: null }], today)).toEqual([]);
  });
});
