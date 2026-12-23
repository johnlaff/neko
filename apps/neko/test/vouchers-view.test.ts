import { cents, localDate, type VoucherCard, type VoucherMove } from "@neko/engine";
import { describe, expect, it } from "vitest";
import { vouchersView } from "../src/shared/vouchers.ts";

const TODAY = localDate("2026-10-05");

const move = (date: string, amount: number, who = "PADARIA AURORA"): VoucherMove => ({
  date: localDate(date),
  who,
  amount: cents(amount),
});
/** An invented card, read at 08:20 in São Paulo. */
const card = (kind: VoucherCard["kind"], more: Partial<VoucherCard> = {}): VoucherCard => ({
  kind,
  last4: kind === "refeicao" ? "2222" : "1111",
  at: "2026-10-05T11:20:00.000Z",
  balance: cents(kind === "refeicao" ? 802_00 : 470_55),
  daily: null,
  latest: localDate("2026-09-30"),
  next: localDate("2026-10-30"),
  moves: [],
  ...more,
});
const meal = (more: Partial<VoucherCard> = {}) => card("refeicao", more);
const food = (more: Partial<VoucherCard> = {}) => card("alimentacao", more);
const view = (...cards: VoucherCard[]) => vouchersView(cards, TODAY);

describe("Alelo, ready to draw", () => {
  it("is empty before the first reading", () => {
    expect(view()).toEqual({
      source: "",
      late: "",
      cards: [],
      benefits: [],
      daily: [],
      months: [],
      footnote: "",
    });
  });

  it("shows Refeição and then Alimentação, and when they were read", () => {
    const v = view(food(), meal());
    expect(v.source).toBe("Lido na Alelo hoje, 08:20");
    expect(v.cards).toEqual([
      { kind: "refeicao", name: "Refeição", short: "VR", balance: 802_00 },
      { kind: "alimentacao", name: "Alimentação", short: "VA", balance: 470_55 },
    ]);
    const at = "2026-09-28T22:05:00.000Z";
    expect(view(meal({ at })).source).toBe("Lido na Alelo em 28 set, 19:05");
  });

  it("tells two cards of a kind by their last digits", () => {
    const v = view(food(), food({ last4: "3333", balance: cents(1_00) }), meal());
    expect(v.cards.map((c) => c.name)).toEqual([
      "Refeição",
      "Alimentação 1111",
      "Alimentação 3333",
    ]);
    expect(v.cards.map((c) => c.short)).toEqual(["VR", "VA 1111", "VA 3333"]);
  });

  it.each([
    [
      "2026-10-30",
      "Próximo benefício em 30 out",
      "Data que a Alelo prevê · último em 30 set",
      false,
    ],
    ["2026-10-05", "Próximo benefício hoje", "Data que a Alelo prevê · último em 30 set", false],
    ["2026-10-06", "Próximo benefício amanhã", "Data que a Alelo prevê · último em 30 set", false],
    [
      null,
      "Próximo benefício ainda sem data",
      "Esperando a Alelo informar · último em 30 set",
      false,
    ],
    ["2026-10-04", "O benefício era previsto para 4 out", "Leia de novo para ver se já caiu", true],
  ])("says what Alelo knows of the next benefit: %s", (day, title, note, late) => {
    const next = day === null ? null : localDate(day);
    expect(view(meal({ next }), food({ next })).benefits).toEqual([{ title, note, late }]);
  });

  it("says nothing of a last benefit Alelo does not show, and takes the newest of the cards'", () => {
    expect(view(meal({ latest: null })).benefits[0]?.note).toBe("Data que a Alelo prevê");
    const today = view(meal(), food({ latest: TODAY }));
    expect(today.benefits[0]?.note).toBe("Data que a Alelo prevê · último hoje");
  });

  it("gives each card its line when their days are not the same", () => {
    const v = view(meal({ next: localDate("2026-10-01") }), food({ next: null }));
    expect(v.benefits.map((b) => [b.title, b.late])).toEqual([
      ["Refeição: era previsto para 1 out", true],
      ["Alimentação: próximo ainda sem data", false],
    ]);
    expect(view(meal(), food({ next: TODAY })).benefits.map((b) => b.title)).toEqual([
      "Refeição: próximo em 30 out",
      "Alimentação: próximo hoje",
    ]);
  });

  it("asks for a new reading when a month went by with no day for the next one", () => {
    const old = (at: string) => view(meal({ at, next: null })).benefits[0];
    expect(old("2026-09-06T12:00:00.000Z")?.late).toBe(false);
    expect(old("2026-09-05T12:00:00.000Z")).toEqual({
      title: "Próximo benefício ainda sem data",
      note: "Leia de novo para ver se a Alelo já informou",
      late: true,
    });
  });

  it("repeats what Alelo suggests a day, with when it did, until the benefit is due", () => {
    const daily = cents(32_08);
    expect(view(meal({ daily }), food()).daily).toEqual([
      { name: "Refeição", amount: 32_08, note: "Gasto diário que a Alelo sugere" },
    ]);
    expect(view(meal({ daily, at: "2026-10-02T12:00:00.000Z" })).daily[0]?.note).toBe(
      "Gasto diário que a Alelo sugeriu em 2 out",
    );
    expect(view(meal({ daily, next: localDate("2026-10-04") })).daily).toEqual([]);
  });

  it("joins the statements by month, newest first, with the sums of each thing shown", () => {
    const v = view(
      meal({
        moves: [
          move("2026-10-05", -18_50),
          move("2026-10-02", 3_00, "ESTORNO CANTINA DA PRACA"),
          move("2026-09-30", 880_00, "Seu Benefício Caiu"),
        ],
      }),
      food({ moves: [move("2026-10-03", -214_30, "MERCADO  BELA VISTA")] }),
    );
    expect(v.months.map((m) => m.name)).toEqual(["Outubro", "Setembro"]);
    expect(v.months[0]?.sums).toEqual({
      tudo: { in: 3_00, out: 232_80 },
      refeicao: { in: 3_00, out: 18_50 },
      alimentacao: { in: 0, out: 214_30 },
    });
    expect(v.months[0]?.rows).toEqual([
      { kind: "refeicao", title: "Padaria Aurora", day: "5 out", amount: -18_50 },
      { kind: "alimentacao", title: "Mercado Bela Vista", day: "3 out", amount: -214_30 },
      { kind: "refeicao", title: "Estorno Cantina da Praca", day: "2 out", amount: 3_00 },
    ]);
    expect(v.months[1]?.rows).toEqual([
      { kind: "refeicao", title: "Benefício", day: "30 set", amount: 880_00 },
    ]);
    expect(v.footnote).toBe("O histórico começa em 30 set.");
  });

  it("leaves an amount out of a movement's name: it could not be hidden there", () => {
    const names = [
      "Estorno de 18,50 reais",
      "ESTORNO R$ 1.018,50 CANTINA",
      "Estorno R$ 18",
      "Estorno de 18 reais",
      "R$ 18,50",
      "LOJA 24",
    ];
    const v = view(meal({ moves: names.map((n) => move("2026-10-02", 18_50, n)) }));
    expect(v.months[0]?.rows.map((r) => r.title)).toEqual([
      "Estorno",
      "Estorno Cantina",
      "Estorno",
      "Estorno",
      "Crédito",
      "Loja 24",
    ]);
  });

  it("shows a year, and since when the statement is", () => {
    const moves = Array.from({ length: 13 }, (_, i) => {
      const at = 2026 * 12 + 9 - i;
      return move(`${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}-01`, -1_00);
    });
    const v = view(meal({ moves }));
    expect(v.months).toHaveLength(12);
    expect(v.months.at(-1)?.name).toBe("Novembro de 2025");
    expect(v.footnote).toBe("Um ano de histórico, desde novembro de 2025.");
  });
});
