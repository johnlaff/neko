import { describe, expect, it } from "vitest";
import {
  adjustCardDraft,
  adjustKey,
  type BankCardLine,
  type BankMovement,
  buildQueue,
  type CardConfig,
  cents,
  type EntryInput,
  ignoredGaps,
  type LocalDate,
  launchingMoves,
  localDate,
  originKey,
  ownerKey,
  paidAhead,
  placeDraft,
  type QueueInput,
  saldoCheck,
} from "../src/index.ts";
import { cell, type DaySpec, item, ledger } from "./builders.ts";

const d = localDate;
const visa: CardConfig = { name: "Visa", closingDay: 3, dueDay: 10, closingEstimated: false };
const lia: CardConfig = { name: "Banco Lia", closingDay: 3, dueDay: 12, closingEstimated: false };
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
  account: "cc",
  id: `${date}-${amount}`,
  ...over,
});

const queue = (over: Partial<QueueInput>) =>
  buildQueue({
    ledger: ledger("2026-10-01", 92, 0),
    cards: [visa, lia],
    today,
    since: d("2026-09-10"),
    movements: [],
    lines: [],
    closed: [],
    othersCards: ["Banco Lia"],
    accounts: [{ id: "cc", label: "Banco A", use: "corrente" }],
    savedOrigins: new Set(),
    decided: new Set(),
    ...over,
  });

describe("Para lançar: account movements", () => {
  it("proposes a Pix nobody planned as Diário on its day, with the name the sheet already uses", () => {
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-02": { diario: cell(1200, [item(1200, "Padaria do Zé", null)]) },
    });
    const items = queue({
      ledger: days,
      movements: [
        mov("2026-10-02", -1200, "PIX ENVIADO 0210 PADARIA"),
        mov("2026-10-15", -1890, "PIX ENVIADO 1510 PADARIA"),
      ],
    });
    expect(items).toEqual([
      {
        key: "mov:2026-10-15--1890",
        kind: "diario",
        date: "2026-10-15",
        bank: [
          {
            date: "2026-10-15",
            amount: -1890,
            description: "PIX ENVIADO 1510 PADARIA",
            label: "Banco A",
          },
        ],
        options: [
          {
            label: "",
            draft: {
              type: "new",
              kind: "diario",
              amount: 1890,
              date: "2026-10-15",
              description: "Padaria do Zé",
            },
          },
        ],
      },
    ]);
  });

  it("proposes money in as a new Entrada named after the bank's text", () => {
    const [i] = queue({ movements: [mov("2026-10-05", 588, "Rendimento")] });
    expect(i?.options[0]?.draft).toEqual({
      type: "new",
      kind: "entrada",
      amount: 588,
      date: "2026-10-05",
      description: "Rendimento",
    });
  });

  it("matches the salary net of the deductions planned on its day, and says nothing", () => {
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-29": {
        entrada: cell(600000, [item(600000, "Salário", null)]),
        saida: cell(30000, [item(30000, "Previdência", "investimento")]),
      },
    });
    expect(
      queue({
        ledger: days,
        today: d("2026-10-30"),
        movements: [mov("2026-10-29", 570000, "SALARIO")],
      }),
    ).toEqual([]);
  });

  it("corrects a raise on the salary alone when the bank debits the deductions apart", () => {
    // The class paid on salary day is no deduction: the raise is 1.200, not 1.200 plus the class.
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-29": {
        entrada: cell(600000, [item(600000, "Salário", null)]),
        saida: cell(53200, [
          item(30000, "Previdência", "investimento"),
          item(19900, "Aulas", "contas"),
        ]),
      },
    });
    // The pension as planned, then grown with the salary.
    for (const pension of [-30000, -36000]) {
      const items = queue({
        ledger: days,
        today: d("2026-10-30"),
        movements: [mov("2026-10-29", 720000, "SALARIO"), mov("2026-10-29", pension, "PREV")],
      });
      const salary = items.find((i) => i.kind === "entrada");
      expect(salary?.options.map((o) => o.draft)).toEqual([
        {
          type: "fix",
          line: {
            date: "2026-10-29",
            column: "entrada",
            section: null,
            description: "Salário",
            amount: 600000,
          },
          amount: 720000,
          date: "2026-10-29",
          description: "Salário",
        },
      ]);
    }
  });

  it("corrects a planned salary that came different, offering the deduction instead", () => {
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-29": {
        entrada: cell(600000, [item(600000, "Salário", null)]),
        saida: cell(30000, [item(30000, "Plano de saúde", "contas")]),
      },
    });
    const [i] = queue({
      ledger: days,
      today: d("2026-10-30"),
      movements: [mov("2026-10-30", 575000, "SALARIO")],
    });
    expect(i?.kind).toBe("entrada");
    expect(i?.date).toBe("2026-10-30");
    expect(i?.options.map((o) => [o.label, o.draft])).toEqual([
      [
        "Salário",
        {
          type: "fix",
          line: {
            date: "2026-10-29",
            column: "entrada",
            section: null,
            description: "Salário",
            amount: 600000,
          },
          amount: 605000,
          date: "2026-10-30",
          description: "Salário",
        },
      ],
      [
        "Plano de saúde",
        {
          type: "fix",
          line: {
            date: "2026-10-29",
            column: "saida",
            section: "contas",
            description: "Plano de saúde",
            amount: 30000,
          },
          amount: 25000,
          date: "2026-10-29",
          description: "Plano de saúde",
        },
      ],
    ]);
  });

  it("corrects a planned bill paid with a different value on another day", () => {
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-10": { saida: cell(15050, [item(15050, "Luz", "contas")]) },
    });
    const [i] = queue({ ledger: days, movements: [mov("2026-10-12", -16230, "DEBITO CONTA LUZ")] });
    expect(i).toMatchObject({ kind: "conta", date: "2026-10-12" });
    expect(i?.options).toEqual([
      {
        label: "",
        draft: {
          type: "fix",
          line: {
            date: "2026-10-10",
            column: "saida",
            section: "contas",
            description: "Luz",
            amount: 15050,
          },
          amount: 16230,
          date: "2026-10-12",
          description: "Luz",
        },
      },
    ]);
  });

  it("moves a planned line the bank moved days before, with the same value, while its day is ahead", () => {
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-24": { entrada: cell(30000, [item(30000, "Casa", null)]) },
      "2026-10-25": { saida: cell(15050, [item(15050, "Luz", "contas")]) },
    });
    const items = queue({
      ledger: days,
      movements: [
        mov("2026-10-18", 30000, "PIX RECEBIDO MARIA EXEMPLO"),
        mov("2026-10-19", -15050, "DEBITO CONTA LUZ"),
      ],
    });
    expect(items.map((i) => [i.kind, i.date, i.options])).toEqual([
      [
        "entrada",
        "2026-10-18",
        [
          {
            label: "",
            draft: {
              type: "fix",
              line: {
                date: "2026-10-24",
                column: "entrada",
                section: null,
                description: "Casa",
                amount: 30000,
              },
              amount: 30000,
              date: "2026-10-18",
              description: "Casa",
            },
          },
        ],
      ],
      [
        "conta",
        "2026-10-19",
        [
          {
            label: "",
            draft: {
              type: "fix",
              line: {
                date: "2026-10-25",
                column: "saida",
                section: "contas",
                description: "Luz",
                amount: 15050,
              },
              amount: 15050,
              date: "2026-10-19",
              description: "Luz",
            },
          },
        ],
      ],
    ]);
  });

  it("leaves a same-value line alone when paid on its day, late, once its day passed, or a card's", () => {
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-12": { entrada: cell(30000, [item(30000, "Casa", null)]) },
      "2026-10-16": { saida: cell(15050, [item(15050, "Luz", "contas")]) },
      "2026-10-19": { saida: cell(7000, [item(7000, "Fone", "contas")]) },
      "2026-10-22": {
        entrada: cell(40000, [item(40000, "Banco Lia", null)]),
        saida: cell(40000, [item(40000, "Banco Lia", "cartoes")]),
      },
    });
    expect(
      queue({
        ledger: days,
        movements: [
          mov("2026-10-10", 30000, "PIX RECEBIDO MARIA EXEMPLO"),
          mov("2026-10-17", -15050, "DEBITO CONTA LUZ"),
          mov("2026-10-19", -7000, "DEBITO FONE"),
          mov("2026-10-18", 40000, "PIX RECEBIDO LIA EXEMPLO"),
          mov("2026-10-18", -40000, "PIX QR CODE BANCO LIA"),
        ],
      }),
    ).toEqual([]);
  });

  it("does not take a planned bill someone else always gets for a payment to another origin", () => {
    // The class is a Pix to the teacher every month; a purchase of near value is no class.
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-01": { saida: cell(19900, [item(19900, "Aulas", "contas")]) },
      "2026-10-15": { saida: cell(19900, [item(19900, "Aulas", "contas")]) },
    });
    const items = queue({
      ledger: days,
      movements: [
        mov("2026-10-01", -19900, "PIX ENVIADO - DES  Ana Exemplo Souza  01/10 - DOCTO: 1"),
        mov("2026-10-17", -20091, "PIX QR CODE ESTATICO - DES: PIX Marketplace  17/10"),
      ],
    });
    expect(items.map((i) => [i.kind, i.options[0]?.draft?.type])).toEqual([["diario", "new"]]);
    // The teacher paid from another bank, whose text is different, still is the class.
    const [same] = queue({
      ledger: days,
      movements: [
        mov("2026-10-01", -19900, "PIX ENVIADO - DES  Ana Exemplo Souza  01/10 - DOCTO: 1"),
        mov("2026-10-17", -20091, "Pix enviado Ana Exemplo Souza"),
      ],
    });
    expect(same).toMatchObject({ kind: "conta", date: "2026-10-17" });
  });

  it("corrects a planned bill far below the real one when the sheet already names this payee so", () => {
    // Last month's tuition was launched as paid; this month's is planned at an old, lower value.
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-10": { saida: cell(39890, [item(39890, "Faculdade", "contas")]) },
      "2026-11-10": { saida: cell(28990, [item(28990, "Faculdade", "contas")]) },
    });
    const items = queue({
      ledger: days,
      today: d("2026-11-10"),
      movements: [
        mov("2026-10-10", -39890, "PIX QR CODE DINAMICO - DES: FACULDADE X 10/10"),
        mov("2026-11-10", -39890, "PIX QR CODE DINAMICO - DES: FACULDADE X 10/11"),
      ],
    });
    expect(items.map((i) => [i.date, i.kind, i.options[0]?.draft])).toMatchObject([
      ["2026-11-10", "conta", { type: "fix", amount: 39890, description: "Faculdade" }],
    ]);
  });

  it("does not take a planned bill for a payment the sheet already names as something else", () => {
    // The same person gets a ride paid each month; a bill of near value is planned that week.
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-02": { saida: cell(8000, [item(8000, "Carona", null)]) },
      "2026-11-02": { saida: cell(6230, [item(6230, "Fatura Telefone", "contas")]) },
      "2026-10-04": { saida: cell(7140, [item(7140, "Telefone", "contas")]) },
    });
    const items = queue({
      ledger: days,
      today: d("2026-10-28"),
      movements: [
        mov("2026-10-02", -8000, "Pix enviado Fulano de Tal"),
        mov("2026-10-04", -7140, "Pagamento com Pix OPERADORA TELEFONE S.A."),
        mov("2026-10-27", -8000, "Pix enviado Fulano de Tal"),
        mov("2026-10-28", -7110, "Pagamento com Pix OPERADORA TELEFONE S.A."),
      ],
    });
    expect(items.map((i) => [i.date, i.kind, i.options[0]?.draft])).toMatchObject([
      ["2026-10-27", "diario", { type: "new", description: "Carona" }],
      ["2026-10-28", "conta", { type: "fix", description: "Fatura Telefone" }],
    ]);
  });

  it("takes a payment up to two weeks late for the line planned under the payee's name", () => {
    // The class is planned on payday and paid by Pix the next week, this time 8 days after.
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-01": { saida: cell(19900, [item(19900, "Aulas", "contas")]) },
      "2026-10-30": { saida: cell(19900, [item(19900, "Aulas", "contas")]) },
      "2026-11-28": { saida: cell(19900, [item(19900, "Aulas", "contas")]) },
    });
    const paid = (...movements: BankMovement[]) =>
      queue({ ledger: days, today: d("2026-11-20"), movements }).map((i) => [
        i.kind,
        i.date,
        i.options[0]?.draft,
      ]);
    const before = mov("2026-10-01", -19900, "Pix enviado Ana Exemplo Souza");
    expect(paid(before, mov("2026-11-07", -19900, "Pix enviado Ana Exemplo Souza"))).toMatchObject([
      [
        "conta",
        "2026-11-07",
        {
          type: "fix",
          line: { date: "2026-10-30", description: "Aulas" },
          amount: 19900,
          date: "2026-11-07",
          description: "Aulas",
        },
      ],
    ]);
    // Over two weeks late it is no longer that month's class; nor is a payee the sheet never named.
    expect(paid(before, mov("2026-11-16", -19900, "Pix enviado Ana Exemplo Souza"))).toMatchObject([
      ["diario", "2026-11-16", { type: "new", description: "Aulas" }],
    ]);
    expect(paid(mov("2026-11-07", -19900, "Pix enviado Ana Exemplo Souza"))).toMatchObject([
      ["diario", "2026-11-07", { type: "new" }],
    ]);
  });

  it("asks which line when two planned ones fit the same", () => {
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-10": {
        saida: cell(20000, [item(10000, "Água", "contas"), item(10000, "Gás", "contas")]),
      },
    });
    const [i] = queue({ ledger: days, movements: [mov("2026-10-10", -10500, "DEBITO")] });
    expect(i?.options.map((o) => o.label)).toEqual(["Água de 2026-10-10", "Gás de 2026-10-10"]);
  });

  it("a tie still leaves the other planned line for a second payment", () => {
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-10": {
        saida: cell(20000, [item(10000, "Água", "contas"), item(10000, "Gás", "contas")]),
      },
    });
    const items = queue({
      ledger: days,
      movements: [mov("2026-10-10", -10500, "DEBITO"), mov("2026-10-11", -10300, "DEBITO")],
    });
    expect(items.map((i) => i.kind)).toEqual(["conta", "conta"]);
  });

  it("leaves out what was launched or ignored, and what is older than the window", () => {
    const movements = [mov("2026-10-15", -1890, "PIX"), mov("2026-09-01", -500, "PIX")];
    expect(queue({ movements, decided: new Set(["mov:2026-10-15--1890"]) })).toEqual([]);
  });

  it("keeps the first of two equal Pix waiting when the second is launched before it", () => {
    const movements = [
      mov("2026-10-15", -1890, "PIX", { id: "a" }),
      mov("2026-10-15", -1890, "PIX", { id: "b" }),
    ];
    // The one line in the sheet is the launched one's, whatever order the bank lists them in.
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-15": { diario: cell(1890, [item(1890, "Padaria", null)]) },
    });
    const left = (launched: string) =>
      queue({ ledger: days, movements, decided: new Set([launched]) }).map((i) => i.key);
    expect(left("mov:b")).toEqual(["mov:a"]);
    expect(left("mov:a")).toEqual(["mov:b"]);
  });

  it("proposes savings for an origin launched as savings before", () => {
    const [i] = queue({
      movements: [mov("2026-10-15", -50000, "PIX ENVIADO CORRETORA")],
      savedOrigins: new Set([originKey("PIX ENVIADO CORRETORA")]),
    });
    expect(i).toMatchObject({
      kind: "guardar",
      options: [{ draft: { kind: "reserva", amount: 50000 } }],
    });
  });
});

describe("Para lançar: a bill that came by e-mail", () => {
  const light = {
    biller: "Lumina",
    due: d("2026-11-15"),
    total: cents(18760),
    arrived: d("2026-10-17"),
  };
  // The sheet calls the light "Luz"; the bank paid last month's to Lumina.
  const days = ledger("2026-10-01", 92, 0, {
    "2026-10-15": { saida: cell(16420, [item(16420, "Luz", "contas")]) },
    "2026-11-15": { saida: cell(15000, [item(15000, "Luz", "contas")]) },
  });
  const lastMonth = mov("2026-10-16", -16420, "PIX QR LUMINA DISTRIBUIDORA");

  it("sets the line the sheet plans for it to the bill's value, before it is paid", () => {
    const items = queue({ ledger: days, movements: [lastMonth], mailed: [light] });
    expect(items).toEqual([
      {
        key: "mail:lumina:2026-11-15:18760",
        kind: "conta",
        date: "2026-11-15",
        bank: [{ date: "2026-11-15", amount: -18760, description: "Conta Lumina por e-mail" }],
        options: [
          {
            label: "",
            draft: {
              type: "fix",
              line: {
                date: "2026-11-15",
                column: "saida",
                section: "contas",
                description: "Luz",
                amount: 15000,
              },
              amount: 18760,
              date: "2026-11-15",
              description: "Luz",
            },
          },
        ],
      },
    ]);
  });

  it("finds the line by the biller's name too, on a day near the due day", () => {
    const phone = { biller: "Fonix", due: d("2026-12-01"), arrived: d("2026-10-19") };
    const planned = ledger("2026-10-01", 92, 0, {
      "2026-12-03": { saida: cell(5990, [item(5990, "Conta Fonix", "contas")]) },
    });
    const [i] = queue({ ledger: planned, mailed: [{ ...phone, total: cents(6250) }] });
    expect(i).toMatchObject({
      date: "2026-12-03",
      options: [{ draft: { type: "fix", amount: 6250, date: "2026-12-03" } }],
    });
    // Already the bill's value: nothing to do.
    expect(queue({ ledger: planned, mailed: [{ ...phone, total: cents(5990) }] })).toEqual([]);
  });

  it("adds the bill on its due day, under the sheet's name for it, when nothing is planned", () => {
    const unplanned = ledger("2026-10-01", 92, 0, {
      "2026-10-15": { saida: cell(16420, [item(16420, "Luz", "contas")]) },
    });
    const [i] = queue({ ledger: unplanned, movements: [lastMonth], mailed: [light] });
    expect(i).toMatchObject({ kind: "conta", date: "2026-11-15" });
    expect(i?.options[0]?.draft).toEqual({
      type: "new",
      kind: "conta",
      amount: 18760,
      date: "2026-11-15",
      description: "Luz",
    });
  });

  it("leaves it to the bank once the bill is paid or its due day passed", () => {
    // Paid early: the payment corrects the line, the e-mail adds nothing.
    const paid = queue({
      ledger: days,
      movements: [lastMonth, mov("2026-10-18", -18760, "PIX QR LUMINA DISTRIBUIDORA")],
      mailed: [light],
    });
    expect(paid.map((i) => i.key)).toEqual(["mov:2026-10-18--18760"]);
    expect(
      queue({ ledger: days, today: d("2026-11-16"), movements: [lastMonth], mailed: [light] }),
    ).toEqual([]);
  });

  it("knows the bill paid when the bank calls the biller something else", () => {
    const phone = {
      biller: "Fonix",
      due: d("2026-10-25"),
      total: cents(6250),
      arrived: d("2026-10-15"),
    };
    const planned = (value: number) =>
      ledger("2026-10-01", 92, 0, {
        "2026-10-25": { saida: cell(value, [item(value, "Conta Fonix", "contas")]) },
      });
    const at = { today: d("2026-10-26"), mailed: [{ ...phone, due: d("2026-10-27") }] };
    // Launched from the e-mail, then paid to the carrier's company name: the line matches.
    const launched = queue({
      ...at,
      ledger: planned(6250),
      movements: [mov("2026-10-25", -6250, "PIX TELECOM BRASIL SA")],
    });
    expect(launched).toEqual([]);
    // Not launched: the payment of the bill's exact value corrects the line, alone.
    const exact = queue({
      ...at,
      ledger: planned(5990),
      movements: [mov("2026-10-25", -6250, "PIX TELECOM BRASIL SA")],
    });
    expect(exact.map((i) => i.key)).toEqual(["mov:2026-10-25--6250"]);
    // Paid with a fine: still one item for the line, the bank's.
    const late = queue({
      ...at,
      ledger: planned(5990),
      movements: [mov("2026-10-26", -6400, "PIX TELECOM BRASIL SA")],
    });
    expect(late.map((i) => i.key)).toEqual(["mov:2026-10-26--6400"]);
  });
});

describe("Para lançar: the owner's own accounts", () => {
  const accounts: QueueInput["accounts"] = [
    { id: "cc", label: "Banco A", use: "corrente" },
    { id: "poup", label: "Caixinha", use: "guardado" },
    { id: "novo", label: "Banco C", use: null },
  ];
  it("money into a savings account is a Reserva Saída; back out is a Reserva Entrada", () => {
    const items = queue({
      accounts,
      movements: [
        mov("2026-10-05", -50000, "TED", { account: "cc", id: "a" }),
        mov("2026-10-05", 50000, "TED", { account: "poup", id: "b" }),
        mov("2026-10-15", -20000, "RESGATE", { account: "poup", id: "c" }),
        mov("2026-10-15", 20000, "RESGATE", { account: "cc", id: "d" }),
        mov("2026-10-16", 31, "RENDIMENTO", { account: "poup", id: "e" }),
      ],
    });
    expect(items.map((i) => [i.kind, i.date, i.options[0]?.draft])).toEqual([
      [
        "guardar",
        "2026-10-05",
        {
          type: "new",
          kind: "reserva",
          amount: 50000,
          date: "2026-10-05",
          description: "Caixinha",
        },
      ],
      [
        "resgate",
        "2026-10-15",
        {
          type: "new",
          kind: "resgate",
          amount: 20000,
          date: "2026-10-15",
          description: "Caixinha",
        },
      ],
    ]);
  });

  it("asks once what a new account is for", () => {
    const items = queue({
      accounts,
      movements: [
        mov("2026-10-05", -1000, "TED", { account: "cc", id: "a" }),
        mov("2026-10-05", 1000, "TED", { account: "novo", id: "b" }),
        mov("2026-10-06", -2000, "TED", { account: "cc", id: "c" }),
        mov("2026-10-06", 2000, "TED", { account: "novo", id: "d" }),
      ],
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ key: "conta:novo", kind: "conta-propria" });
    expect(items[0]?.options.map((o) => o.answer)).toEqual(["guardado", "corrente"]);
  });

  it("two Pix sent to oneself and one back for the sum are a move, not an Entrada and a Diário", () => {
    // The bank showed both bills paid, plus the owner moving the same money out in two Pix and
    // back in one: the bills are already in the sheet and the three Pix add up to nothing.
    const days = ledger("2026-10-01", 92, 0, {
      "2026-10-10": {
        saida: cell(174040, [item(135050, "Aluguel"), item(38990, "Faculdade")]),
      },
    });
    const items = queue({
      ledger: days,
      movements: [
        mov("2026-10-10", -135050, "Pagamento de conta IMOBILIARIA EXEMPLO LTDA", { id: "a" }),
        mov("2026-10-10", -135050, "Pix enviado Maria Exemplo Silva", { id: "b" }),
        mov("2026-10-10", -38990, "Pagamento com Pix FACULDADE EXEMPLO", { id: "c" }),
        mov("2026-10-10", -38990, "Pix enviado Maria Exemplo Silva", { id: "d" }),
        mov("2026-10-10", 174040, "Pix recebido MARIA EXEMPLO SILVA", { id: "e" }),
      ],
    });
    expect(items).toEqual([]);
  });

  it("money put in a Reserva inside the account is a move, not an Entrada and a Diário", () => {
    // The bank lists each move into a Reserva twice in the same account: "Dinheiro reservado" in,
    // and the same text with the Reserva's name out. A Pix to someone else that day still counts.
    const items = queue({
      movements: [
        mov("2026-10-05", 150000, "Dinheiro reservado", { id: "a" }),
        mov("2026-10-05", -150000, "Dinheiro reservado Viagem", { id: "b" }),
        mov("2026-10-05", 30000, "Dinheiro reservado", { id: "c" }),
        mov("2026-10-05", -30000, "Dinheiro reservado Cofrinho Teste", { id: "d" }),
        mov("2026-10-05", -2500, "Pix enviado Joana Outra Pessoa", { id: "e" }),
      ],
    });
    expect(items.map((i) => [i.kind, i.bank.map((b) => b.description)])).toEqual([
      ["diario", ["Pix enviado Joana Outra Pessoa"]],
    ]);
  });

  it("money taken out of a Cofrinho a little short is a move: only what the bank kept is launched", () => {
    // Mercado Pago lists what left the Cofrinho and, apart, the smaller sum that reached the
    // account; the Pix paid with it that minute is the owner's spending.
    const items = queue({
      movements: [
        mov("2026-10-15", -1500, "Liberação de dinheiro", { id: "a" }),
        mov("2026-10-15", 1492, "Dinheiro retirado Cofrinho Teste", { id: "b" }),
        mov("2026-10-15", -1490, "Pagamento com Pix LOJA EXEMPLO LTDA", { id: "c" }),
      ],
    });
    expect(items.map((i) => [i.key, i.kind, i.options[0]?.draft])).toEqual([
      [
        "mov:a",
        "diario",
        {
          type: "new",
          kind: "diario",
          amount: 8,
          date: "2026-10-15",
          description: "Desconto resgate Cofrinho Teste",
        },
      ],
      [
        "mov:c",
        "diario",
        {
          type: "new",
          kind: "diario",
          amount: 1490,
          date: "2026-10-15",
          description: "Pagamento com Pix LOJA EXEMPLO LTDA",
        },
      ],
    ]);
    // Taken out whole, nothing is launched; a release far bigger than what arrived is no match,
    // and only the money taken out stays a move.
    expect(
      queue({
        movements: [
          mov("2026-10-15", -1500, "Liberação de dinheiro", { id: "a" }),
          mov("2026-10-15", 1500, "Dinheiro retirado Cofrinho Teste", { id: "b" }),
        ],
      }),
    ).toEqual([]);
    expect(
      queue({
        movements: [
          mov("2026-10-15", -10000, "Liberação de dinheiro", { id: "a" }),
          mov("2026-10-15", 1500, "Dinheiro retirado Cofrinho Teste", { id: "b" }),
        ],
      }).map((i) => i.key),
    ).toEqual(["mov:a"]);
  });

  it("a lone line in or out of a Cofrinho is a move too, now that the bank shows only one side", () => {
    // The account's balance counts what is kept in its Cofrinhos, so taking money out to pay a
    // bill or a Pix is no Entrada: only the payment itself reaches the sheet.
    const items = queue({
      movements: [
        mov("2026-10-10", 148424, "Dinheiro retirado Cofrinho da Viagem", { id: "a" }),
        mov("2026-10-10", -148424, "Pagamento de conta IMOBILIARIA EXEMPLO LTDA", { id: "b" }),
        mov("2026-10-10", -13121, "Dinheiro reservado Cofrinho da Viagem", { id: "c" }),
        mov("2026-10-11", 2000, "Dinheiro retirado Cofrinho Teste", { id: "d" }),
        mov("2026-10-11", -2000, "Pix enviado Joana Outra Pessoa", { id: "e" }),
      ],
    });
    expect(items.map((i) => [i.kind, i.bank.map((b) => b.description)])).toEqual([
      ["diario", ["Pagamento de conta IMOBILIARIA EXEMPLO LTDA"]],
      ["diario", ["Pix enviado Joana Outra Pessoa"]],
    ]);
  });

  it("a Pix from oneself whose other side the bank has not shown yet is a move, not an Entrada", () => {
    // Earlier moves show the owner's own name on both sides; today one account shows the money
    // coming in, while the account it left is a few days behind at the bank.
    const accounts: QueueInput["accounts"] = [
      { id: "cc", label: "Banco A", use: "corrente" },
      { id: "mp", label: "Banco B", use: "corrente" },
    ];
    const items = queue({
      accounts,
      movements: [
        mov("2026-10-04", -19900, "PIX ENVIADO - DES: Maria Exemplo S 04/10", { id: "a" }),
        mov("2026-10-04", 19900, "Pix recebido MARIA EXEMPLO SILVA", { account: "mp", id: "b" }),
        mov("2026-10-13", 499035, "PIX RECEBIDO - REM: Maria Exemplo S 13/10", { id: "c" }),
        mov("2026-10-13", 40000, "PIX RECEBIDO - REM: Joana Outra Pessoa", { id: "d" }),
      ],
    });
    expect(items.map((i) => [i.kind, i.bank.map((b) => b.description)])).toEqual([
      ["entrada", ["PIX RECEBIDO - REM: Joana Outra Pessoa"]],
    ]);
  });
});

describe("Para lançar: the checking account's automatic investment", () => {
  it("money going into or out of it, and its yield, is the account's own, not an Entrada", () => {
    // The bank sweeps what is left in the account into an automatic investment and back when a
    // Pix needs it; the account balance the sheet follows already counts all of it.
    const items = queue({
      movements: [
        mov("2026-10-14", 1733, "Resgate RES APLIC AUT MAIS", { id: "a" }),
        mov("2026-10-14", 3, "Rendimentos REND PAGO APLIC AUT MAIS", { id: "b" }),
        mov("2026-10-15", -5000, "APLICACAO AUT MAIS", { id: "c" }),
      ],
    });
    expect(items).toEqual([]);
  });
});

describe("Para lançar: card bills", () => {
  const days = ledger("2026-10-01", 130, 0, {
    "2026-11-10": { saida: cell(41000, [item(41000, "Visa")]) },
    "2026-12-12": {
      saida: cell(20000, [item(20000, "Banco Lia")]),
      entrada: cell(20000, [item(20000, "Banco Lia", null)]),
    },
  });
  const line = (card: string, amount: number, billMonth: string, over = {}) => ({
    card,
    amount: cents(amount),
    billMonth,
    description: "LOJA",
    installment: null,
    installments: null,
    ...over,
  });

  it("raises a bill to the bank's total, and the parcels of a new purchase in one item", () => {
    const [i] = queue({
      ledger: days,
      lines: [
        line("Visa", 45290, "2026-11"),
        line("Visa", 10000, "2026-12", { installment: 1, installments: 2 }),
      ],
    });
    expect(i).toMatchObject({ kind: "cartao", date: "2026-11-10" });
    expect(i?.options[0]?.draft).toEqual({
      type: "card",
      card: "Visa",
      bills: [
        { due: "2026-11-10", was: 41000, amount: 45290 },
        { due: "2026-12-10", was: 0, amount: 10000 },
        { due: "2027-01-10", was: 0, amount: 10000 },
      ],
    });
  });

  it("shows the purchases behind the rise, and a new purchase's parcels once", () => {
    const [i] = queue({
      ledger: days,
      lines: [
        line("Visa", 41000, "2026-11", { date: d("2026-10-05"), description: "MERCADO" }),
        line("Visa", 1317, "2026-11", { date: d("2026-10-19"), description: "PADARIA" }),
        line("Visa", 3000, "2026-11", {
          date: d("2026-10-18"),
          description: "LOJA PARC 01/02",
          installment: 1,
          installments: 2,
        }),
      ],
    });
    expect(i?.purchases).toEqual([
      {
        due: "2026-11-10",
        exact: true,
        bill: 45317,
        change: 4317,
        total: 4317,
        repeated: 0,
        rounding: 0,
        closed: false,
        lines: [
          expect.objectContaining({ description: "PADARIA", amount: 1317 }),
          expect.objectContaining({ description: "LOJA PARC 01/02", installment: 1 }),
        ],
      },
    ]);
  });

  it("counts a parcel shown on an earlier bill in the later bill's change", () => {
    const [i] = queue({
      ledger: days,
      lines: [
        line("Visa", 41000, "2026-11", { date: d("2026-10-05"), description: "MERCADO" }),
        line("Visa", 3000, "2026-11", {
          date: d("2026-10-18"),
          description: "LOJA PARC 01/02",
          installment: 1,
          installments: 2,
        }),
        line("Visa", 3000, "2026-12", {
          date: d("2026-10-18"),
          description: "LOJA PARC 02/02",
          installment: 2,
          installments: 2,
        }),
        line("Visa", 500, "2026-12", { date: d("2026-11-05"), description: "CAFE" }),
      ],
    });
    expect(i?.purchases).toEqual([
      expect.objectContaining({ due: "2026-11-10", change: 3000, total: 3000, repeated: 0 }),
      {
        due: "2026-12-10",
        exact: true,
        bill: 3500,
        change: 3500,
        total: 500,
        repeated: 3000,
        rounding: 0,
        closed: false,
        lines: [expect.objectContaining({ description: "CAFE" })],
      },
    ]);
  });

  it("says what the bank's parcel rounding took off, so the lines add up to the rise", () => {
    // The sheet holds a parcel 4 cents above the bank's: the bill rose 4 cents less than PADARIA.
    const held = ledger("2026-10-01", 130, 0, {
      "2026-11-10": { saida: cell(41004, [item(41004, "Visa")]) },
    });
    const [i] = queue({
      ledger: held,
      lines: [
        line("Visa", 41000, "2026-11", { date: d("2026-10-05"), description: "MERCADO" }),
        line("Visa", 1317, "2026-11", { date: d("2026-10-19"), description: "PADARIA" }),
        line("Visa", 3000, "2026-11", { date: d("2026-10-18"), description: "POSTO" }),
      ],
    });
    expect(i?.purchases).toEqual([
      {
        due: "2026-11-10",
        exact: true,
        bill: 45317,
        change: 4313,
        total: 4317,
        repeated: 0,
        rounding: -4,
        closed: false,
        lines: [
          expect.objectContaining({ description: "PADARIA" }),
          expect.objectContaining({ description: "POSTO" }),
        ],
      },
    ]);
  });

  it("says how much a bill fell even when no line explains it", () => {
    const closed = [{ cards: ["Visa"], billMonth: "2026-11", total: cents(39000) }];
    const [i] = queue({
      ledger: days,
      lines: [line("Visa", 41000, "2026-11", { date: d("2026-10-05"), description: "MERCADO" })],
      closed,
    });
    expect(i?.purchases).toEqual([
      {
        due: "2026-11-10",
        exact: false,
        bill: 39000,
        change: -2000,
        total: 0,
        repeated: 0,
        rounding: 0,
        closed: true,
        lines: [],
      },
    ]);
  });

  it("never calls new the purchases the sheet has, when a closed bill has one the bank left out", () => {
    // The sheet already holds every line; the closed total is 13,17 more, by chance PADARIA's value.
    const held = ledger("2026-10-01", 130, 0, {
      "2026-11-12": {
        saida: cell(74317, [item(54317, "Banco Rui"), item(20000, "Banco Lia")]),
        entrada: cell(20000, [item(20000, "Banco Lia", null)]),
      },
    });
    const lines = [
      line("Banco Rui", 53000, "2026-11", { date: d("2026-10-03"), description: "MERCADO" }),
      line("Banco Rui", 1317, "2026-11", { date: d("2026-10-19"), description: "PADARIA" }),
      line("Banco Lia", 20000, "2026-11", { date: d("2026-10-06"), description: "LOJA" }),
    ];
    const names = ["Banco Lia", "Banco Rui"];
    const closed = [
      { cards: names, billMonth: "2026-11", total: cents(75634), holder: "Banco Rui" },
    ];
    const cards = [{ ...lia, name: "Banco Rui" }, lia];
    const items = queue({ ledger: held, cards, lines, closed });
    expect(items).toHaveLength(1);
    expect(items[0]?.options[0]?.draft).toMatchObject({
      card: "Banco Rui",
      bills: [{ was: 54317, amount: 55634 }],
    });
    expect(items[0]?.purchases).toEqual([
      expect.objectContaining({
        exact: false,
        bill: 55634,
        change: 1317,
        closed: true,
        // The bank's app shows one bill for both cards.
        shared: { cards: names, total: 75634 },
      }),
    ]);
  });

  it("shows the newest on the bill when no lines add up to the rise", () => {
    const [i] = queue({
      ledger: days,
      lines: [
        line("Visa", 40000, "2026-11", { date: d("2026-10-05"), description: "MERCADO" }),
        line("Visa", 2000, "2026-11", { date: d("2026-10-19"), description: "PADARIA" }),
      ],
    });
    expect(i?.purchases).toEqual([
      {
        due: "2026-11-10",
        exact: false,
        bill: 42000,
        change: 1000,
        total: 42000,
        repeated: 0,
        rounding: 0,
        closed: false,
        lines: [
          expect.objectContaining({ description: "PADARIA" }),
          expect.objectContaining({ description: "MERCADO" }),
        ],
      },
    ]);
  });

  it("never counts twice what the sheet already has: it sets the line to the bank's total, once", () => {
    // The sheet holds the parcels and the purchases typed so far; the bank has one more purchase.
    const lines = [
      line("Visa", 30000, "2026-10", { installment: 1, installments: 2 }),
      line("Visa", 11000, "2026-11", { description: "MERCADO" }),
      line("Visa", 4290, "2026-11", { description: "FARMACIA" }),
    ];
    const [i] = queue({ ledger: days, lines });
    expect(i?.options[0]?.draft).toEqual({
      type: "card",
      card: "Visa",
      bills: [{ due: "2026-11-10", was: 41000, amount: 45290 }],
    });
    const launched = ledger("2026-10-01", 130, 0, {
      "2026-11-10": { saida: cell(45290, [item(45290, "Visa")]) },
      "2026-12-12": {
        saida: cell(20000, [item(20000, "Banco Lia")]),
        entrada: cell(20000, [item(20000, "Banco Lia", null)]),
      },
    });
    expect(queue({ ledger: launched, lines })).toEqual([]);
  });

  it("raises an open bill by a real amount only, and sets a closed one to its total", () => {
    expect(queue({ ledger: days, lines: [line("Visa", 30000, "2026-11")] })).toEqual([]);
    // Cents of rounding on the parcels are not worth a change before the bill closes.
    expect(queue({ ledger: days, lines: [line("Visa", 41099, "2026-11")] })).toEqual([]);
    expect(
      queue({ ledger: days, lines: [line("Visa", 41100, "2026-11")] })[0]?.options[0]?.draft,
    ).toMatchObject({ bills: [{ amount: 41100 }] });
    const closed = [{ cards: ["Visa"], billMonth: "2026-11", total: cents(30000) }];
    expect(queue({ ledger: days, closed })[0]?.options[0]?.draft).toMatchObject({
      bills: [{ was: 41000, amount: 30000 }],
    });
  });

  it("pays back the whole bill, and fixes a payback that drifted from a right bill", () => {
    // The sheet's payback (100,00) lags the bill (150,00): raising both by the change keeps it short.
    const drift = ledger("2026-10-01", 130, 0, {
      "2026-12-12": {
        saida: cell(15000, [item(15000, "Banco Lia")]),
        entrada: cell(10000, [item(10000, "Banco Lia", null)]),
      },
    });
    const [raised] = queue({ ledger: drift, lines: [line("Banco Lia", 18000, "2026-12")] });
    expect(raised?.options[0]?.draft).toMatchObject({
      bills: [{ was: 15000, amount: 18000 }],
      also: [{ line: { amount: 10000 }, amount: 18000 }],
    });
    const [fixed] = queue({ ledger: drift, lines: [line("Banco Lia", 15000, "2026-12")] });
    // Launched with "Só a fatura" first: the payback left behind is a new item, not the one decided.
    expect(fixed?.key).not.toBe(raised?.key.replace("18000", "15000"));
    expect(
      queue({
        ledger: drift,
        lines: [line("Banco Lia", 15000, "2026-12")],
        decided: new Set(["card:banco lia:2026-12-12=15000>15000"]),
      }),
    ).toHaveLength(1);
    expect(fixed?.options).toHaveLength(1);
    expect(fixed?.options[0]?.draft).toMatchObject({
      bills: [{ was: 15000, amount: 15000 }],
      also: [{ line: { amount: 10000 }, amount: 15000 }],
    });
  });

  it("says each bill that moves with no purchase to explain it, a later or a lower one too", () => {
    const closed = [
      { cards: ["Visa"], billMonth: "2026-11", total: cents(30000) },
      { cards: ["Visa"], billMonth: "2026-12", total: cents(90000) },
    ];
    const [i] = queue({ ledger: days, closed });
    expect(i?.purchases?.map((p) => [p.due, p.exact, p.lines.length, p.bill])).toEqual([
      ["2026-11-10", false, 0, 30000],
      ["2026-12-10", false, 0, 90000],
    ]);
  });

  it("asks whether the reimbursement of someone else's card follows its bill", () => {
    const [i] = queue({ ledger: days, lines: [line("Banco Lia", 25000, "2026-12")] });
    // She pays it back: that is what Lançar does unless the owner picks "Só a fatura".
    expect(i?.options.map((o) => o.label)).toEqual(["Fatura e reembolso", "Só a fatura"]);
    expect(i?.options[0]?.draft).toMatchObject({
      also: [
        {
          line: { date: "2026-12-12", column: "entrada", description: "Banco Lia", amount: 20000 },
          amount: 25000,
        },
      ],
    });
  });

  describe("a bill of someone else's card with no payback planned", () => {
    const bill = (amount: number) => cell(amount, [item(amount, "Banco Lia")]);
    const back = (amount: number, name = "Banco Lia") => cell(amount, [item(amount, name, null)]);
    const parcels = [1, 2, 3].map((n) =>
      line("Banco Lia", 1000, `2026-${String(9 + n).padStart(2, "0")}`, {
        description: "LOJA",
        installment: n,
        installments: 3,
      }),
    );
    const today = d("2026-10-05");
    const october = { "2026-10-12": { saida: bill(1000), entrada: back(1000) } };
    const missing = {
      ...october,
      "2026-11-12": { saida: bill(1000) },
      "2026-12-12": { saida: bill(1000) },
    };
    // A line worth 0 is one the sheet does not have yet.
    const added = (due: string, amount: number) => ({
      line: { date: due, column: "entrada", section: null, description: "Banco Lia", amount: 0 },
      amount,
    });
    const dues = (over: Record<string, DaySpec>, input: Partial<QueueInput> = {}) =>
      queue({
        ledger: ledger("2026-08-01", 190, 0, { ...missing, ...over }),
        lines: parcels,
        today,
        ...input,
      }).flatMap((i) => {
        const draft = i.options[0]?.draft;
        const added = draft?.type === "card" ? (draft.also ?? []) : [];
        return added.filter((a) => a.line.amount === 0).map((a) => a.line.date);
      });

    it("asks for the ones the sheet is missing, once", () => {
      const plan = ledger("2026-10-01", 130, 0, missing);
      const [i, ...rest] = queue({ ledger: plan, lines: parcels, today });
      expect(rest).toEqual([]);
      expect(i).toMatchObject({
        key: "card:banco lia:2026-11-12=1000>1000,2026-12-12=1000>1000:reembolso",
        date: "2026-11-12",
        options: [
          { label: "", draft: { also: [added("2026-11-12", 1000), added("2026-12-12", 1000)] } },
        ],
      });
      const draft = i?.options[0]?.draft;
      if (draft?.type !== "card") throw new Error("no card draft");
      expect(placeDraft(draft, [])).toEqual(
        ["2026-11-12", "2026-12-12"].map((date) => ({
          date,
          column: "entrada",
          section: null,
          description: "Banco Lia",
          target: "line",
          was: 0,
          amount: 1000,
        })),
      );
      const launched = ledger("2026-10-01", 130, 0, {
        ...october,
        "2026-11-12": { saida: bill(1000), entrada: back(1000) },
        "2026-12-12": { saida: bill(1000), entrada: back(1000) },
      });
      expect(queue({ ledger: launched, lines: parcels, today })).toEqual([]);
      expect(
        queue({ ledger: plan, lines: parcels, today, decided: new Set([i?.key ?? ""]) }),
      ).toEqual([]);
    });

    it("waits for the card's bills to be right, so it never goes in with one", () => {
      const lines = [...parcels, line("Banco Lia", 500, "2026-10", { description: "MERCADO" })];
      const [i, ...rest] = queue({ ledger: ledger("2026-10-01", 130, 0, missing), lines, today });
      expect(rest).toEqual([]);
      expect(i?.options).toMatchObject([
        {
          draft: {
            bills: [{ due: "2026-10-12" }],
            also: [{ line: { amount: 1000 }, amount: 1500 }],
          },
        },
        { label: "Só a fatura" },
      ]);
    });

    it("asks only while the bill before is still to come: its money cannot be here yet", () => {
      expect(dues({})).toEqual(["2026-11-12", "2026-12-12"]);
      expect(dues({}, { today: d("2026-10-12") })).toEqual(["2026-12-12"]);
      expect(dues({}, { today: d("2026-11-12") })).toEqual([]);
      // No bill before it, so no way to tell whose money came.
      expect(dues({ "2026-10-12": {} }, { lines: parcels.slice(1) })).toEqual(["2026-12-12"]);
    });

    it("stays out when an Entrada could already be it, so nothing is paid back twice", () => {
      // Sent ahead, whole or in part, or planned for another day.
      expect(dues({ "2026-10-02": { entrada: back(1000) } })).toEqual([]);
      expect(dues({ "2026-10-02": { entrada: back(400) } })).toEqual([]);
      expect(dues({ "2026-10-18": { entrada: back(1000) } })).toEqual([]);
      expect(dues({ "2026-11-20": { entrada: back(1000) } })).toEqual([]);
      // More than October's bill on its own day, in two lines or with one under a longer name.
      const over = (name: string) =>
        cell(1400, [item(1000, "Banco Lia", null), item(400, name, null)]);
      for (const name of ["Banco Lia", "Reembolso Banco Lia", "BÁNCO Lia #pix"])
        expect(dues({ "2026-10-12": { saida: bill(1000), entrada: over(name) } })).toEqual([]);
      // Under another name, with the bill's value: Faturas already takes it as the payback.
      const named = { saida: bill(1000), entrada: back(1000, "Reembolso Lia") };
      expect(dues({ "2026-11-12": named })).toEqual(["2026-12-12"]);
      // What came before the last bill due is settled.
      const september = {
        "2026-09-05": { entrada: back(900) },
        "2026-09-12": { saida: bill(300) },
      };
      expect(dues(september)).toEqual(["2026-11-12", "2026-12-12"]);
      // Someone who pays when the Pix comes, and the owner's own card.
      expect(dues({}, { onArrival: ["Lia", "Banco Lia"] })).toEqual([]);
      expect(dues({}, { othersCards: [] })).toEqual([]);
    });
  });
});

describe("Para lançar: a card bill the owner ignored", () => {
  // Sheet: Visa 410,00 on Nov 10. The bank shows 450,00: 40,00 of it the owner says is not real
  // (a credit the feed left out), so he ignores the item.
  const days = ledger("2026-10-01", 130, 0, {
    "2026-11-10": { saida: cell(41000, [item(41000, "Visa")]) },
  });
  const line = (amount: number, over = {}) => ({
    card: "Visa",
    amount: cents(amount),
    billMonth: "2026-11",
    description: "LOJA",
    installment: null,
    installments: null,
    ...over,
  });
  const before = [line(45000, { date: d("2026-10-05") })];
  const [first] = queue({ ledger: days, lines: before });
  const ignored = new Set([first?.key ?? ""]);

  it("keeps the sheet's number while the bank has nothing new", () => {
    expect(first?.key).toBe("card:visa:2026-11-10=41000>45000");
    expect(queue({ ledger: days, lines: before, ignored })).toEqual([]);
    expect(ignoredGaps(ignored)).toEqual(new Map([["visa|2026-11-10", 4000]]));
  });

  it("adds only what the bank got since, and shows just those purchases", () => {
    const now = [...before, line(1500, { date: d("2026-10-18"), description: "PADARIA" })];
    const [i] = queue({ ledger: days, lines: now, ignored });
    expect(i?.options[0]?.draft).toMatchObject({ bills: [{ was: 41000, amount: 42500 }] });
    expect(i?.purchases).toEqual([
      {
        due: "2026-11-10",
        exact: true,
        bill: 42500,
        change: 1500,
        total: 1500,
        repeated: 0,
        rounding: 0,
        closed: false,
        lines: [expect.objectContaining({ description: "PADARIA" })],
      },
    ]);
    // Launched, the sheet has it: nothing left. Ignored again, the 15,00 stays out too.
    const launched = ledger("2026-10-01", 130, 0, {
      "2026-11-10": { saida: cell(42500, [item(42500, "Visa")]) },
    });
    expect(queue({ ledger: launched, lines: now, ignored })).toEqual([]);
    const twice = new Set([...ignored, i?.key ?? ""]);
    expect(queue({ ledger: days, lines: now, ignored: twice })).toEqual([]);
  });

  it("follows the bank's total once the bill closes", () => {
    const closed = [{ cards: ["Visa"], billMonth: "2026-11", total: cents(41500) }];
    const [i] = queue({ ledger: days, lines: before, closed, ignored });
    expect(i?.options[0]?.draft).toMatchObject({ bills: [{ was: 41000, amount: 41500 }] });
  });
});

describe("Para lançar: someone paying a card back bit by bit", () => {
  // Her card's November bill is paid back on its due day; she sends money as she gets paid.
  const plan = (over = {}) =>
    ledger("2026-10-01", 130, 0, {
      "2026-11-12": {
        saida: cell(200000, [item(200000, "Banco Lia")]),
        entrada: cell(200000, [item(200000, "Banco Lia", null)]),
      },
      ...over,
    });
  const payback = {
    date: "2026-11-12",
    column: "entrada",
    section: null,
    description: "Banco Lia",
    amount: 200000,
  };
  const fromGio = (date: string, amount: number) =>
    mov(date, amount, `PIX RECEBIDO - REM: Lia Exemplo Souza ${date.slice(8)}/10 - DOCTO: 1`);
  const cardLine = (amount: number) => ({
    card: "Banco Lia",
    amount: cents(amount),
    billMonth: "2026-11",
    description: "LOJA",
    installment: null,
    installments: null,
  });

  it("takes her Pix as part of the next payback: an Entrada named after the card, and the payback goes down", () => {
    const [i] = queue({ ledger: plan(), movements: [fromGio("2026-10-18", 60000)] });
    expect(i).toMatchObject({ kind: "entrada", date: "2026-10-18" });
    expect(i?.options).toEqual([
      {
        label: "Reembolso adiantado",
        draft: {
          type: "advance",
          amount: 60000,
          date: "2026-10-18",
          description: "Banco Lia",
          payback,
        },
      },
      {
        label: "Entrada nova",
        draft: {
          type: "new",
          kind: "entrada",
          amount: 60000,
          date: "2026-10-18",
          description: "PIX RECEBIDO - REM: Lia Exemplo Souza 18",
        },
      },
    ]);
  });

  it("offers it first to whoever paid that card back before, whatever the name", () => {
    const days = plan({ "2026-10-05": { entrada: cell(10000, [item(10000, "Banco Lia", null)]) } });
    const ana = (date: string, amount: number) =>
      mov(date, amount, `PIX RECEBIDO - REM: Ana Exemplo Souza ${date.slice(8)}/10 - DOCTO: 1`);
    const [i] = queue({
      ledger: days,
      movements: [ana("2026-10-05", 10000), ana("2026-10-18", 20000)],
    });
    expect(i?.options.map((o) => [o.label, o.draft?.type])).toEqual([
      ["Reembolso adiantado", "advance"],
      ["Entrada nova", "new"],
    ]);
  });

  it("takes her late Pix as the payback she still owes, not as next month's", () => {
    // October's payback was planned on its due day and never came; she pays it after.
    const days = plan({
      "2026-10-12": {
        saida: cell(50000, [item(50000, "Banco Lia")]),
        entrada: cell(50000, [item(50000, "Banco Lia", null)]),
      },
      "2026-10-05": { entrada: cell(10000, [item(10000, "Banco Lia", null)]) },
    });
    const [i] = queue({
      ledger: days,
      movements: [fromGio("2026-10-05", 10000), fromGio("2026-10-15", 80000)],
    });
    expect(i?.options[0]).toEqual({
      label: "Reembolso atrasado",
      draft: {
        type: "advance",
        amount: 80000,
        date: "2026-10-15",
        description: "Banco Lia atrasado",
        payback: { ...payback, date: "2026-10-12", amount: 50000 },
      },
    });
  });

  it("does not take a late payback as sent ahead: the next payback stays the whole bill", () => {
    // October's payback came late on the 15th and went in under its own name; November's is next.
    const paid = plan({
      "2026-10-12": { saida: cell(50000, [item(50000, "Banco Lia")]) },
      "2026-10-15": { entrada: cell(80000, [item(80000, "Banco Lia atrasado", null)]) },
    });
    expect(queue({ ledger: paid, lines: [cardLine(200000)] })).toEqual([]);
    const [grew] = queue({ ledger: paid, lines: [cardLine(210000)] });
    expect(grew?.options[0]?.draft).toMatchObject({
      bills: [{ was: 200000, amount: 210000 }],
      also: [{ line: { amount: 200000 }, amount: 210000 }],
    });
  });

  it("never takes the owner's own money for her payback", () => {
    const days = plan({
      "2026-10-12": {
        saida: cell(50000, [item(50000, "Banco Lia")]),
        entrada: cell(50000, [item(50000, "Banco Lia", null)]),
      },
    });
    const [i] = queue({
      ledger: days,
      movements: [mov("2026-10-14", 51000, "Dinheiro retirado Cofrinho Mercado Livre")],
    });
    // Money out of the owner's Cofrinho is his own money staying in the account: no payback and
    // no Entrada either.
    expect(i).toBeUndefined();
  });

  it("leaves someone else's Pix, or one bigger than the payback ahead, as a plain Entrada", () => {
    const other = mov("2026-10-18", 60000, "PIX RECEBIDO - REM: Maria Exemplo Silva 18/10");
    for (const m of [other, fromGio("2026-10-18", 250000)]) {
      const [i] = queue({ ledger: plan(), movements: [m] });
      expect(i?.options.map((o) => o.draft?.type)).toEqual(["new"]);
    }
  });

  it("counts what came ahead: the payback is the bill minus it, also when the bill grows", () => {
    const paid = plan({
      "2026-10-18": { entrada: cell(60000, [item(60000, "Banco Lia", null)]) },
      "2026-11-12": {
        saida: cell(200000, [item(200000, "Banco Lia")]),
        entrada: cell(140000, [item(140000, "Banco Lia", null)]),
      },
    });
    expect(queue({ ledger: paid, lines: [cardLine(200000)] })).toEqual([]);
    const [grew] = queue({ ledger: paid, lines: [cardLine(210000)] });
    expect(grew?.options[0]?.draft).toMatchObject({
      bills: [{ was: 200000, amount: 210000 }],
      also: [{ line: { amount: 140000 }, amount: 150000 }],
    });
  });

  it("with another bill value typed in, the payback follows it, less what came ahead", () => {
    const paid = plan({
      "2026-10-18": { entrada: cell(60000, [item(60000, "Banco Lia", null)]) },
      "2026-11-12": {
        saida: cell(200000, [item(200000, "Banco Lia")]),
        entrada: cell(140000, [item(140000, "Banco Lia", null)]),
      },
    });
    const [grew] = queue({ ledger: paid, lines: [cardLine(210000)] });
    const draft = grew?.options[0]?.draft;
    if (draft?.type !== "card") throw new Error("no card draft");
    const due = localDate("2026-11-12");
    const ahead = paidAhead(paid, "Banco Lia", due);
    expect(ahead).toBe(60000);
    // A card due on the 31st: February's bill is due on the 28th, the one before it on Jan 31,
    // so January's own payback on the 31st came for January, not ahead of February.
    const short = plan({
      "2027-01-31": { entrada: cell(70000, [item(70000, "Banco Lia", null)]) },
    });
    expect(paidAhead(short, "Banco Lia", localDate("2027-02-28"), 31)).toBe(0);
    expect(paidAhead(short, "Banco Lia", localDate("2027-02-28"))).toBe(70000);
    expect(adjustCardDraft(draft, due, cents(205000), ahead)).toMatchObject({
      bills: [{ was: 200000, amount: 205000 }],
      also: [{ line: { amount: 140000 }, amount: 145000 }],
    });
    // Below what came ahead, nothing is left to pay back.
    expect(adjustCardDraft(draft, due, cents(50000), ahead)).toMatchObject({
      bills: [{ amount: 50000 }],
      also: [{ amount: 0 }],
    });
    // "Só a fatura": no payback to follow.
    const only = grew?.options[1]?.draft;
    if (only?.type !== "card") throw new Error("no card draft");
    expect(adjustCardDraft(only, due, cents(205000), ahead)).toEqual({
      ...only,
      bills: [{ due: "2026-11-12", was: 200000, amount: 205000 }],
    });
  });

  it("with the payback already at the bank's figure, Lançar leaves it and Outro valor moves it", () => {
    // The owner typed her payback (210.000 less the 60.000 that came ahead) before the bill.
    const right = plan({
      "2026-10-18": { entrada: cell(60000, [item(60000, "Banco Lia", null)]) },
      "2026-11-12": {
        saida: cell(200000, [item(200000, "Banco Lia")]),
        entrada: cell(150000, [item(150000, "Banco Lia", null)]),
      },
    });
    const [grew] = queue({ ledger: right, lines: [cardLine(210000)] });
    // Nothing to choose about the payback: one answer, and it rides along unchanged.
    expect(grew?.options).toHaveLength(1);
    const draft = grew?.options[0]?.draft;
    if (draft?.type !== "card") throw new Error("no card draft");
    expect(draft.also).toEqual([expect.objectContaining({ amount: 150000 })]);
    expect(placeDraft(draft, [])).toEqual([
      expect.objectContaining({ target: "card", amount: 210000 }),
    ]);
    const due = localDate("2026-11-12");
    const typed = adjustCardDraft(draft, due, cents(205000), paidAhead(right, "Banco Lia", due));
    expect(placeDraft(typed, [])).toEqual([
      expect.objectContaining({ target: "card", amount: 205000 }),
      expect.objectContaining({ target: "line", column: "entrada", amount: 145000 }),
    ]);
  });
});

describe("Para lançar: a card bill set to another value than the bank's", () => {
  const line = (card: string, amount: number, billMonth: string, over = {}) => ({
    card,
    amount: cents(amount),
    billMonth,
    description: "LOJA",
    installment: null,
    installments: null,
    ...over,
  });
  const days = ledger("2026-10-01", 130, 0, {
    "2026-11-10": { saida: cell(41000, [item(41000, "Visa")]) },
  });
  const lines = [
    line("Visa", 41000, "2026-11", { date: d("2026-10-05"), description: "MERCADO" }),
    line("Visa", 9000, "2026-11", { date: d("2026-10-19"), description: "LOJA" }),
  ];

  it("stays quiet until the bank's figure changes, as after Ignorar", () => {
    // The owner typed 49.000 where the bank says 50.000: the sheet has his value now.
    const typed = ledger("2026-10-01", 130, 0, {
      "2026-11-10": { saida: cell(49000, [item(49000, "Visa")]) },
    });
    const key = adjustKey("Visa", localDate("2026-11-10"), cents(49000), cents(50000), "e1");
    expect(key).toBe("card:visa:2026-11-10=49000>50000:ajuste:e1");
    expect(queue({ ledger: typed, lines, ignored: new Set([key ?? ""]) })).toEqual([]);
    // A new purchase on the bill comes on top of his value.
    const more = [
      ...lines,
      line("Visa", 1500, "2026-11", { date: d("2026-10-20"), description: "PADARIA" }),
    ];
    const [i] = queue({ ledger: typed, lines: more, ignored: new Set([key ?? ""]) });
    expect(i?.options[0]?.draft).toMatchObject({ bills: [{ was: 49000, amount: 50500 }] });
    expect(queue({ ledger: days, lines })[0]?.key).toBe("card:visa:2026-11-10=41000>50000");
  });

  it("needs no key when the value typed is the bank's", () => {
    expect(adjustKey("Visa", localDate("2026-11-10"), cents(50000), cents(50000), "e1")).toBeNull();
  });
});

describe("placeDraft", () => {
  const line = {
    date: d("2026-10-29"),
    column: "entrada",
    section: null,
    description: "Salário",
    amount: cents(600000),
  } as const;
  it("changes a line in place, with a new name if it has one, or moves it to another day", () => {
    expect(
      placeDraft(
        { type: "fix", line, amount: cents(605000), date: line.date, description: "Salário" },
        [],
      ),
    ).toEqual([
      {
        date: "2026-10-29",
        column: "entrada",
        section: null,
        description: "Salário",
        target: "line",
        was: 600000,
        amount: 605000,
      },
    ]);
    expect(
      placeDraft(
        { type: "fix", line, amount: cents(605000), date: line.date, description: "Bônus" },
        [],
      ),
    ).toEqual([
      {
        date: "2026-10-29",
        column: "entrada",
        section: null,
        description: "Salário",
        rename: "Bônus",
        target: "line",
        was: 600000,
        amount: 605000,
      },
    ]);
    expect(
      placeDraft(
        { type: "fix", line, amount: cents(605000), date: d("2026-10-30"), description: "Salário" },
        [],
      ),
    ).toEqual([
      {
        date: "2026-10-29",
        column: "entrada",
        section: null,
        description: "Salário",
        target: "line",
        was: 600000,
        amount: 0,
      },
      {
        date: "2026-10-30",
        column: "entrada",
        section: null,
        description: "Salário",
        target: "line",
        amount: 605000,
      },
    ]);
  });
  it("moves the Economia with a planned saving: the change in its month, or out of one into another", () => {
    const kept = {
      ...line,
      column: "saida",
      section: "reserva",
      description: "Reserva",
      amount: cents(50000),
    } as const;
    const same = placeDraft(
      { type: "fix", line: kept, amount: cents(60000), date: kept.date, description: "Reserva" },
      [],
    );
    expect(same.filter((p) => p.target === "economia")).toEqual([
      {
        date: "2026-10-01",
        column: "saida",
        section: null,
        amount: 10000,
        description: "Economia",
        target: "economia",
      },
    ]);
    const moved = placeDraft(
      {
        type: "fix",
        line: kept,
        amount: cents(50000),
        date: d("2026-11-02"),
        description: "Reserva",
      },
      [],
    );
    expect(moved.filter((p) => p.target === "economia")).toEqual([
      {
        date: "2026-10-01",
        column: "entrada",
        section: null,
        amount: 50000,
        description: "Economia",
        target: "economia",
      },
      {
        date: "2026-11-01",
        column: "saida",
        section: null,
        amount: 50000,
        description: "Economia",
        target: "economia",
      },
    ]);
  });
  it("puts money that came ahead on its day and takes it off the payback, never below zero", () => {
    const payback = {
      date: d("2026-11-12"),
      column: "entrada" as const,
      section: null,
      description: "Banco Lia",
      amount: cents(200000),
    };
    const ahead = (amount: number) =>
      placeDraft(
        {
          type: "advance",
          amount: cents(amount),
          date: d("2026-10-18"),
          description: "Banco Lia",
          payback,
        },
        [visa, lia],
      );
    expect(ahead(60000)).toEqual([
      {
        date: "2026-10-18",
        column: "entrada",
        section: null,
        description: "Banco Lia",
        target: "line",
        amount: 60000,
      },
      {
        date: "2026-11-12",
        column: "entrada",
        section: null,
        description: "Banco Lia",
        target: "line",
        was: 200000,
        amount: 140000,
      },
    ]);
    expect(ahead(250000)[1]).toMatchObject({ was: 200000, amount: 0 });
  });

  it("sets each card bill and its reimbursement", () => {
    const ps = placeDraft(
      {
        type: "card",
        card: "Banco Lia",
        bills: [{ due: d("2026-12-12"), was: cents(20000), amount: cents(25000) }],
        also: [
          {
            line: {
              ...line,
              date: d("2026-12-12"),
              description: "Banco Lia",
              amount: cents(20000),
            },
            amount: cents(25000),
          },
        ],
      },
      [],
    );
    expect(ps.map((p) => [p.column, p.target, p.was, p.amount])).toEqual([
      ["saida", "card", 20000, 25000],
      ["entrada", "line", 20000, 25000],
    ]);
  });
});

describe("saldo bate", () => {
  const days = ledger("2026-10-01", 30, 100000);
  const at = (readOn: LocalDate | null, balance: number, label = "Banco A") => ({
    label,
    balance: cents(balance),
    readOn,
  });
  it("compares yesterday's Saldo with the accounts and names a bank not read today", () => {
    expect(
      saldoCheck(days, today, [at(today, 60000), at(d("2026-10-18"), 40000, "Banco B")]),
    ).toEqual({
      date: "2026-10-19",
      sheet: 100000,
      bank: 100000,
      diff: 0,
      launching: 0,
      stale: ["Banco B"],
      waiting: [],
    });
    expect(saldoCheck(days, today, [at(today, 101836)])?.diff).toBe(1836);
    expect(saldoCheck(days, today, [])).toBeNull();
  });

  it("leaves out what moved today, which yesterday's Saldo cannot have yet", () => {
    // The account paid its yield this morning: the balance has it, yesterday's Saldo does not.
    expect(saldoCheck(days, today, [{ ...at(today, 100439), today: cents(439) }])?.diff).toBe(0);
  });

  // The class is planned on payday, the 17th, and paid by Pix a few days later.
  const planned = ledger("2026-10-01", 30, 100000, {
    "2026-10-17": { saida: cell(19900, [item(19900, "Aulas Inglês", "contas")]) },
    "2026-10-18": { entrada: cell(30000, [item(30000, "Despesas de Casa", null)]) },
  });

  it("names the planned lines of the last days the bank has not moved yet, when they are the gap", () => {
    // The sheet took the class out on the 17th; the money is still in the account.
    const s = saldoCheck(
      planned,
      today,
      [at(today, 130000)],
      [mov("2026-10-18", 30000, "PIX RECEBIDO LIA")],
    );
    expect(s?.diff).toBe(19900);
    expect(s?.waiting).toEqual([
      { date: "2026-10-17", column: "saida", description: "Aulas Inglês", amount: 19900 },
    ]);
    // Neither came in nor went out yet: both, a Saída and an Entrada.
    expect(
      saldoCheck(planned, today, [at(today, 100000)], [])?.waiting.map((w) => w.description),
    ).toEqual(["Aulas Inglês", "Despesas de Casa"]);
  });

  it("names a planned line the bank only moved today, after the day it checks", () => {
    // The Pix for the class left this morning: at the end of yesterday the money was still there.
    const s = saldoCheck(
      planned,
      today,
      [{ ...at(today, 110100), today: cents(-19900) }],
      [mov("2026-10-18", 30000, "PIX RECEBIDO LIA"), mov(today, -19900, "PIX ENVIADO PROFESSOR")],
    );
    expect(s?.diff).toBe(19900);
    expect(s?.waiting).toEqual([
      { date: "2026-10-17", column: "saida", description: "Aulas Inglês", amount: 19900 },
    ]);
  });

  it("names nothing when the bank already moved the line or the lines do not make the gap", () => {
    const paid = [
      mov("2026-10-18", 30000, "PIX RECEBIDO LIA"),
      mov("2026-10-17", -19900, "PIX ENVIADO PROFESSOR"),
    ];
    // Both moved: a gap of R$ 5 is something else.
    expect(saldoCheck(planned, today, [at(today, 110600)], paid)).toMatchObject({
      diff: 500,
      waiting: [],
    });
    // Nothing moved, and R$ 100 is neither line.
    expect(saldoCheck(planned, today, [at(today, 120100)], [])?.waiting).toEqual([]);
    expect(saldoCheck(days, today, [at(today, 100000)], [])?.waiting).toEqual([]);
  });

  // Neither is listed by the bank: the yields a Cofrinho pays each day and the discount on taking
  // money out of it. They leave the gap some cents off the lines it is late with.
  it("names the late lines when only cents the bank never lists are left over", () => {
    const listed = [mov("2026-10-18", 30000, "PIX RECEBIDO LIA")];
    const waiting = (gap: number) =>
      saldoCheck(planned, today, [at(today, 110100 + gap)], listed)?.waiting.map(
        (w) => w.description,
      );
    // R$ 0,20 kept on a withdrawal, and a week of yields.
    expect(waiting(19900 - 20)).toEqual(["Aulas Inglês"]);
    expect(waiting(19900 + 500)).toEqual(["Aulas Inglês"]);
    // More than that is something else.
    expect(waiting(19900 + 501)).toEqual([]);
    expect(waiting(19900 - 501)).toEqual([]);
  });

  it("takes the lines that come closest, and never a small line for a small gap", () => {
    const two = ledger("2026-10-01", 30, 100000, {
      "2026-10-17": { saida: cell(19900, [item(19900, "Aulas Inglês", "contas")]) },
      "2026-10-19": {
        saida: cell(20800, [item(20100, "Faculdade", "contas"), item(700, "Taxa", "contas")]),
      },
    });
    const sheet = 100000 - 19900 - 20800;
    const waiting = (gap: number) =>
      saldoCheck(two, today, [at(today, sheet + gap)], [])?.waiting.map((w) => w.description);
    expect(waiting(20100 - 20)).toEqual(["Faculdade"]);
    expect(waiting(19900 + 94)).toEqual(["Aulas Inglês"]);
    expect(waiting(40700 + 94)).toEqual(["Aulas Inglês", "Faculdade", "Taxa"]);
    // R$ 4,00 may be a coffee that was not typed: R$ 7,00 not taken yet does not explain it.
    expect(waiting(400)).toEqual([]);
  });

  // The bills are due on a Sunday and Monday is a holiday: the bank only pays them on Tuesday.
  const billsDue = ledger("2026-10-01", 30, 200000, {
    "2026-10-17": { saida: cell(19900, [item(19900, "Aulas Inglês", "contas")]) },
    "2026-10-19": {
      saida: cell(80000, [item(50000, "Visa", "cartoes"), item(30000, "Banco Lia", "cartoes")]),
    },
  });

  it("names a card bill the bank has not paid yet, as that card's bill", () => {
    const s = saldoCheck(billsDue, today, [at(today, 200000)], []);
    expect(s?.diff).toBe(99900);
    expect(s?.waiting).toEqual([
      { date: "2026-10-17", column: "saida", description: "Aulas Inglês", amount: 19900 },
      { date: "2026-10-19", column: "saida", description: "Fatura Visa", amount: 50000 },
      { date: "2026-10-19", column: "saida", description: "Fatura Banco Lia", amount: 30000 },
    ]);
    // One bill paid ahead with its own debit: only the other one is still waiting.
    expect(
      saldoCheck(
        billsDue,
        today,
        [at(today, 150000)],
        [mov("2026-10-16", -50000, "PAGAMENTO FATURA VISA")],
      )?.waiting.map((w) => w.description),
    ).toEqual(["Aulas Inglês", "Fatura Banco Lia"]);
  });

  it("does not take the owner's Pix to himself of the bills' sum as their payment", () => {
    // The bills fall on a weekend: on the due day the owner takes their sum out of a Cofrinho
    // and sends it to the account the bank debits on Monday. The money is all still his.
    const moved = [
      mov("2026-10-19", 80000, "Dinheiro retirado Cofrinho Teste", { account: "mp", id: "a" }),
      mov("2026-10-19", -80000, "Dinheiro retirado", { account: "mp", id: "b" }),
      mov("2026-10-19", -80000, "Pix enviado Maria Exemplo Silva", { account: "mp", id: "c" }),
      mov("2026-10-19", 80000, "PIX RECEBIDO - REM: Maria Exemplo S 19/10", { id: "d" }),
    ];
    const s = saldoCheck(billsDue, today, [at(today, 200000)], moved);
    expect(s?.diff).toBe(99900);
    expect(s?.waiting.map((w) => w.description)).toEqual([
      "Aulas Inglês",
      "Fatura Visa",
      "Fatura Banco Lia",
    ]);
  });

  it("does not take a bill the bank already paid, even in one debit for two cards, as the gap", () => {
    const paid = [
      mov("2026-10-17", -19900, "PIX ENVIADO PROFESSOR"),
      mov("2026-10-19", -80000, "GASTOS CARTAO DE CREDITO"),
    ];
    // R$ 500 more in the bank is the Visa bill's amount, but that bill is paid: something else.
    expect(saldoCheck(billsDue, today, [at(today, 150100)], paid)).toMatchObject({
      diff: 50000,
      waiting: [],
    });
  });

  // Rent, a school Pix and two card bills are due today. The school and one bill are already in
  // the bank's list; the rent (R$ 0,50 more than planned) and the other bill left an account that
  // lists a day late, so the balance lost them while the list does not show them yet.
  const dueToday = ledger("2026-10-01", 30, 300000, {
    "2026-10-20": {
      saida: cell(214990, [
        item(135000, "Aluguel", "contas"),
        item(28990, "Faculdade", "contas"),
        item(42000, "Visa", "cartoes"),
        item(9000, "Banco Lia", "cartoes"),
      ]),
    },
  });
  const listedToday = [
    mov(today, -28990, "PIX QR CODE FACULDADE"),
    mov(today, -9000, "PAGAMENTO FATURA BANCO LIA"),
  ];

  it("waits on today's planned lines the bank has not listed, which may be the gap", () => {
    const s = saldoCheck(
      dueToday,
      today,
      [{ ...at(today, 300000 - 37990 - 135050 - 42000), today: cents(-37990) }],
      listedToday,
    );
    expect(s?.diff).toBe(-177050);
    expect(s?.waiting).toEqual([
      { date: "2026-10-20", column: "saida", description: "Aluguel", amount: 135000 },
      { date: "2026-10-20", column: "saida", description: "Fatura Visa", amount: 42000 },
    ]);
  });

  it("does not wait on today's lines when they cannot be the gap", () => {
    // More money in the bank than the sheet: a Saída of today not listed yet does not explain it.
    expect(
      saldoCheck(dueToday, today, [{ ...at(today, 310000), today: cents(-37990) }], listedToday)
        ?.waiting,
    ).toEqual([]);
    // All of today's lines listed: the gap is something else.
    expect(
      saldoCheck(
        dueToday,
        today,
        [{ ...at(today, 300000 - 214990 - 1000), today: cents(-214990) }],
        [
          ...listedToday,
          mov(today, -135000, "PAGTO BOLETO ALUGUEL"),
          mov(today, -42000, "PAGAMENTO FATURA VISA"),
        ],
      ),
    ).toMatchObject({ diff: -1000, waiting: [] });
    expect(saldoCheck(days, today, [at(today, 90000)], [])?.waiting).toEqual([]);
  });

  // The power bill is paid by automatic debit: the bank lists it as pending in the morning and
  // takes the money only at night, or on the next working day.
  const autoDebit = ledger("2026-10-01", 30, 100000, {
    "2026-10-20": { saida: cell(21304, [item(21304, "Eletricidade", "contas")]) },
  });
  const power = mov(today, -21304, "CONTA DE LUZ - CEMIG", { pending: true });

  it("takes a pending debit the balance still holds as gone, when it is the whole gap", () => {
    // Listed today, so taken off with today's moves, while the balance still has it.
    expect(
      saldoCheck(autoDebit, today, [{ ...at(today, 100000), today: cents(-21304) }], [power]),
    ).toMatchObject({ sheet: 100000, bank: 100000, diff: 0, waiting: [] });
    // Still pending the next day: the sheet took it yesterday, the balance has not yet.
    const next = d("2026-10-21");
    expect(saldoCheck(autoDebit, next, [at(next, 100000)], [power])).toMatchObject({
      sheet: 78696,
      bank: 78696,
      diff: 0,
    });
  });

  it("keeps the gap when the pending debit already left the balance or is not the gap", () => {
    // Already off the balance, as a loan parcel is: the figures agree as they are.
    expect(
      saldoCheck(autoDebit, today, [{ ...at(today, 78696), today: cents(-21304) }], [power]),
    ).toMatchObject({ bank: 100000, diff: 0 });
    // R$ 100 more than the bill: something else.
    expect(
      saldoCheck(autoDebit, today, [{ ...at(today, 110000), today: cents(-21304) }], [power])?.diff,
    ).toBe(31304);
    // Confirmed, it is in today's moves and off the balance: the gap is not it.
    expect(
      saldoCheck(
        autoDebit,
        today,
        [{ ...at(today, 100000), today: cents(-21304) }],
        [{ ...power, pending: false }],
      )?.diff,
    ).toBe(21304);
    // Today's pending card bill stays in the balance already (movedToday): never taken twice.
    const bill = mov(today, -21304, "PAGAMENTO FATURA VISA", { pending: true });
    expect(saldoCheck(days, today, [at(today, 121304)], [bill])?.diff).toBe(21304);
  });

  it("leaves a line older than a week alone: by then the plan did not happen", () => {
    const old = ledger("2026-10-01", 30, 100000, {
      "2026-10-05": { saida: cell(19900, [item(19900, "Aulas Inglês", "contas")]) },
    });
    expect(saldoCheck(old, today, [at(today, 100000)], [])).toMatchObject({
      diff: 19900,
      waiting: [],
    });
  });
});

describe("saldo bate while Para lançar still has items", () => {
  const until = d("2026-10-19");
  const moves = (over: Partial<QueueInput>, days = ledger("2026-10-01", 92, 100000)) =>
    launchingMoves(queue({ ledger: days, ...over }), days, [visa, lia], until);

  it("counts what launching them does to that day's Saldo, not what lands after it", () => {
    expect(
      moves({
        movements: [
          mov("2026-10-15", -4250, "PIX ENVIADO FEIRA"),
          mov("2026-10-18", 15000, "PIX RECEBIDO ANA"),
          mov(today, -1000, "PIX ENVIADO PADARIA"),
        ],
      }),
    ).toBe(10750);
    expect(moves({})).toBe(0);
  });

  it("takes the day's Diário previsto off once, however many Pix that day has", () => {
    const days = ledger("2026-10-01", 92, 100000, {
      "2026-10-15": { diario: cell(10000, [item(10000, "Previsto", null)]) },
      "2026-10-16": { diario: cell(10000, [item(10000, "Previsto", null)]) },
    });
    // The 15th trades its 100,00 for the two Pix; the 16th closes with nothing spent.
    expect(
      moves(
        {
          movements: [
            mov("2026-10-15", -4250, "PIX ENVIADO FEIRA"),
            mov("2026-10-15", -1000, "PIX ENVIADO PADARIA"),
          ],
        },
        days,
      ),
    ).toBe(10000 - 5250 + 10000);
  });

  it("does not know while a question is open", () => {
    expect(
      moves({
        accounts: [
          { id: "cc", label: "Banco A", use: "corrente" },
          { id: "cx", label: "Banco B", use: null },
        ],
        movements: [
          mov("2026-10-15", -5000, "TRANSFERENCIA ENVIADA", { id: "out" }),
          mov("2026-10-15", 5000, "TRANSFERENCIA RECEBIDA", { id: "in", account: "cx" }),
        ],
      }),
    ).toBeNull();
  });

  it("leaves out what Mia proposed: the bank has not shown it", () => {
    expect(
      moves({
        proposals: [
          {
            id: "p1",
            entry: {
              kind: "diario",
              amount: cents(4250),
              description: "Mercado",
              date: d("2026-10-18"),
            },
          },
        ],
      }),
    ).toBe(0);
  });

  it("takes it off the difference, so the same Pix is never counted twice", () => {
    const days = ledger("2026-10-01", 30, 100000);
    const accounts = [{ label: "Banco A", balance: cents(95750), readOn: today }];
    expect(saldoCheck(days, today, accounts, [], cents(-4250))).toMatchObject({
      sheet: 100000,
      bank: 95750,
      launching: -4250,
      diff: 0,
      waiting: [],
    });
    expect(saldoCheck(days, today, accounts)?.diff).toBe(-4250);
  });
});

describe("Para lançar: what Mia proposed", () => {
  const entry = (over: Partial<EntryInput> = {}): EntryInput => ({
    kind: "diario",
    amount: cents(52_30),
    description: "Mercado",
    date: d("2026-10-18"),
    ...over,
  });

  it("waits as a new line, launched as typed by hand, until the owner decides", () => {
    const items = queue({ proposals: [{ id: "p1", entry: entry() }] });
    expect(items).toEqual([
      {
        key: "mia:p1",
        kind: "diario",
        date: d("2026-10-18"),
        bank: [],
        options: [{ label: "", draft: { type: "new", ...entry() } }],
      },
    ]);
    expect(
      queue({ proposals: [{ id: "p1", entry: entry() }], decided: new Set(["mia:p1"]) }),
    ).toEqual([]);
  });

  it("keeps the owner's own sentence beside it, when she passed it on", () => {
    const [i] = queue({
      proposals: [{ id: "p1", entry: entry(), said: "Gastei 52,30 no mercado ontem" }],
    });
    expect(i?.said).toBe("Gastei 52,30 no mercado ontem");
  });

  it("names the item by the line it makes: a card purchase, an Entrada, a bill", () => {
    const kinds = queue({
      proposals: [
        { id: "a", entry: entry({ kind: "cartao", card: "Visa", installments: 3 }) },
        { id: "b", entry: entry({ kind: "entrada", description: "Freela" }) },
        { id: "c", entry: entry({ kind: "conta", description: "Luz" }) },
      ],
    }).map((i) => [i.key, i.kind]);
    expect(kinds).toEqual([
      ["mia:a", "cartao"],
      ["mia:b", "entrada"],
      ["mia:c", "conta"],
    ]);
  });

  it("leaves out a day the sheet does not have", () => {
    expect(queue({ proposals: [{ id: "p1", entry: entry({ date: d("2031-01-05") }) }] })).toEqual(
      [],
    );
  });
});

describe("Para lançar: someone else's part of a purchase", () => {
  const card = (description: string, amount: number, extra: Partial<BankCardLine> = {}) =>
    ({
      card: "Visa",
      amount: cents(amount),
      billMonth: "2026-11",
      description,
      installment: null,
      installments: null,
      date: d("2026-10-14"),
      ...extra,
    }) satisfies BankCardLine;
  const pizza = card("PIZZARIA FORNO", 9800);
  const desk = card("ESTUDIO SOFT 02/03", 30000, { installment: 2, installments: 3 });
  const marks = [
    { key: ownerKey(pizza) ?? "", person: "Rafa", share: cents(4900) },
    { key: ownerKey(desk) ?? "", person: "Rafa" },
  ];
  // The bills themselves move too (the sheet lacks December's): only the parts matter here.
  const parts = (over: Partial<QueueInput>) =>
    queue(over).filter((i) => i.options[0]?.draft?.type === "parte");
  const withBill = (over: Record<string, DaySpec> = {}) =>
    ledger("2026-10-01", 92, 0, {
      "2026-11-10": { saida: cell(39800, [item(39800, "Visa")]) },
      ...over,
    });

  it("plans their part as an Entrada on each due day, one per store, parcels to the last", () => {
    const items = parts({ ledger: withBill(), lines: [pizza, desk], owners: marks });
    expect(items.map((i) => [i.kind, i.date, i.options[0]?.draft])).toEqual([
      [
        "entrada",
        "2026-11-10",
        {
          type: "parte",
          person: "Rafa",
          description: "Estudio Soft Rafa",
          days: [
            { date: "2026-11-10", amount: 30000 },
            { date: "2026-12-10", amount: 30000 },
          ],
        },
      ],
      [
        "entrada",
        "2026-11-10",
        {
          type: "parte",
          person: "Rafa",
          description: "Pizzaria Forno Rafa",
          days: [{ date: "2026-11-10", amount: 4900 }],
        },
      ],
    ]);
    const [first] = items;
    expect(first?.options[0]?.draft && placeDraft(first.options[0].draft as never, [visa])).toEqual(
      [
        expect.objectContaining({
          date: "2026-11-10",
          column: "entrada",
          description: "Estudio Soft Rafa",
          amount: 30000,
          target: "line",
        }),
        expect.objectContaining({ date: "2026-12-10", column: "entrada", amount: 30000 }),
      ],
    );
  });

  it("leaves a part already planned alone, and corrects one planned with another value", () => {
    const planned = withBill({
      "2026-11-10": {
        saida: cell(39800, [item(39800, "Visa")]),
        entrada: cell(34900, [
          item(30000, "Estudio Rafa", null),
          item(4900, "Pizzaria Rafa", null),
        ]),
      },
      "2026-12-10": { entrada: cell(25000, [item(25000, "Estudio Rafa", null)]) },
    });
    const items = parts({ ledger: planned, lines: [pizza, desk], owners: marks });
    expect(items.map((i) => i.options[0]?.draft)).toEqual([
      {
        type: "parte",
        person: "Rafa",
        description: "Estudio Soft Rafa",
        days: [
          {
            date: "2026-12-10",
            amount: 30000,
            line: {
              date: "2026-12-10",
              column: "entrada",
              section: null,
              description: "Estudio Rafa",
              amount: 25000,
            },
          },
        ],
      },
    ]);
  });

  it("finds a part planned on another day of the bill's month, and corrects it there", () => {
    // The owner plans the payback on the day the money comes, not the bill's due day.
    const planned = withBill({
      "2026-11-20": {
        entrada: cell(34900, [
          item(30000, "Estudio Rafa", null),
          item(4900, "Pizzaria Rafa", null),
        ]),
      },
      "2026-12-20": { entrada: cell(25000, [item(25000, "Estudio Rafa", null)]) },
    });
    const items = parts({ ledger: planned, lines: [pizza, desk], owners: marks });
    expect(items.map((i) => [i.date, i.options[0]?.draft])).toEqual([
      [
        "2026-12-20",
        {
          type: "parte",
          person: "Rafa",
          description: "Estudio Soft Rafa",
          days: [
            {
              date: "2026-12-20",
              amount: 30000,
              line: {
                date: "2026-12-20",
                column: "entrada",
                section: null,
                description: "Estudio Rafa",
                amount: 25000,
              },
            },
          ],
        },
      ],
    ]);
  });

  it("takes away a part planned on another day of the month once it is the owner's", () => {
    const planned = withBill({
      "2026-11-20": { entrada: cell(4900, [item(4900, "Pizzaria Rafa", null)]) },
    });
    const items = queue({ ledger: planned, lines: [pizza, desk], owners: [marks[1] as never] });
    expect(
      items.filter(
        (i) =>
          i.options[0]?.draft?.type === "parte" &&
          (i.options[0].draft as { description: string }).description === "Pizzaria Rafa",
      ),
    ).toEqual([
      expect.objectContaining({
        date: "2026-11-20",
        options: [
          expect.objectContaining({
            draft: expect.objectContaining({
              days: [
                {
                  date: "2026-11-20",
                  amount: 0,
                  line: expect.objectContaining({ description: "Pizzaria Rafa", amount: 4900 }),
                },
              ],
            }),
          }),
        ],
      }),
    ]);
  });

  it("takes away a planned part once the purchase is the owner's again", () => {
    const planned = withBill({
      "2026-11-10": {
        saida: cell(39800, [item(39800, "Visa")]),
        entrada: cell(4900, [item(4900, "Pizzaria Rafa", null)]),
      },
    });
    const items = queue({ ledger: planned, lines: [pizza, desk], owners: [marks[1] as never] });
    const gone = items.find(
      (i) =>
        i.options[0]?.draft?.type === "parte" &&
        i.date === "2026-11-10" &&
        (i.options[0].draft as { description: string }).description === "Pizzaria Rafa",
    );
    expect(gone?.options[0]?.draft).toMatchObject({
      days: [
        { date: "2026-11-10", amount: 0, line: { description: "Pizzaria Rafa", amount: 4900 } },
      ],
    });
  });

  it("plans nothing for someone whose part goes in only when their Pix lands", () => {
    expect(
      parts({ ledger: withBill(), lines: [pizza, desk], owners: marks, onArrival: ["rafa"] }),
    ).toEqual([]);
    // What the owner typed for them is theirs to keep: no fix, no removal.
    const planned = withBill({
      "2026-11-10": {
        saida: cell(39800, [item(39800, "Visa")]),
        entrada: cell(4900, [item(4900, "Pizzaria Rafa", null)]),
      },
    });
    expect(
      parts({
        ledger: planned,
        lines: [pizza, desk],
        owners: [marks[1] as never],
        onArrival: ["Rafa"],
      }),
    ).toEqual([]);
  });

  it("plans nothing for a bill already due, nor without marks", () => {
    const old = card("PIZZARIA FORNO", 9800, { billMonth: "2026-10", date: d("2026-09-14") });
    expect(parts({ lines: [old], owners: [{ key: ownerKey(old) ?? "", person: "Rafa" }] })).toEqual(
      [],
    );
    expect(parts({ ledger: withBill(), lines: [pizza, desk] })).toEqual([]);
  });

  it("offers an early Pix to her card's payback or to her purchase, when both are on the next day", () => {
    const days = ledger("2026-10-01", 92, 0, {
      "2026-11-12": {
        saida: cell(200000, [item(200000, "Banco Lia")]),
        entrada: cell(230000, [item(200000, "Banco Lia", null), item(30000, "Estudio Lia", null)]),
      },
    });
    const pix = mov("2026-10-18", 20000, "PIX RECEBIDO - REM: Lia Exemplo Souza 18/10 - DOCTO: 1");
    const [i] = queue({ ledger: days, movements: [pix], owners: [{ key: "x", person: "Lia" }] });
    expect(i?.options.map((o) => [o.label, o.draft?.type])).toEqual([
      ["Banco Lia", "advance"],
      ["Estudio Lia", "advance"],
      ["Entrada nova", "new"],
    ]);
  });
});
