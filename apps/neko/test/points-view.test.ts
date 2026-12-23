import { localDate, type PointsEvent, pointsLedger } from "@neko/engine";
import { describe, expect, it } from "vitest";
import { pointsView } from "../src/shared/points.ts";
import { loadPoints } from "../src/worker/points.ts";
import { sqliteD1 } from "./d1.ts";

const TODAY = localDate("2026-10-05");

/** An event of an invented account; the e-mail was written at 11:12 UTC (08:12 in São Paulo). */
const event = (
  kind: PointsEvent["kind"],
  date: string,
  points: number,
  more: Partial<PointsEvent> = {},
): PointsEvent => ({
  kind,
  at: `${date}T11:12:00.000Z`,
  date: localDate(date),
  who: null,
  points,
  balance: null,
  ...more,
});
const saldo = (date: string, balance: number, points: number, who = "Banco Azul") =>
  event("saldo", date, points, { balance, who });
const ride = (date: string, points: number, more: Partial<PointsEvent> = {}) =>
  event("credito", date, points, { who: "Uber", ...more });

const view = (...events: PointsEvent[]) => {
  const ledger = pointsLedger(events, TODAY);
  if (!ledger) throw new Error("no balance");
  return pointsView(ledger, TODAY);
};

describe("Pontos Livelo, ready to draw", () => {
  it("says how many points there are and when Livelo last wrote", () => {
    const v = view(saldo("2026-09-15", 1_000, 200), ride("2026-10-05", 6));
    expect(v.balance).toBe(1_006);
    expect(v.source).toBe("Pelos e-mails da Livelo · último hoje, 08:12");
    expect(view(saldo("2026-09-15", 1_000, 200)).source).toBe(
      "Pelos e-mails da Livelo · último 15 set, 08:12",
    );
  });

  it("reads the last e-mail's day and time in São Paulo", () => {
    const late = saldo("2026-10-05", 1_000, 0, "Banco Azul");
    expect(view({ ...late, at: "2026-10-05T01:30:00.000Z" }).source).toBe(
      "Pelos e-mails da Livelo · último 4 out, 22:30",
    );
  });

  it("groups by month, newest first, with what came in and what went out", () => {
    const v = view(
      saldo("2026-08-14", 5_000, 1_712),
      event("troca", "2026-09-09", 2_000, { who: "PagStix" }),
      saldo("2026-09-15", 4_640, 1_640),
      ride("2026-10-01", 4),
    );
    expect(v.months.map((m) => [m.name, m.in, m.out])).toEqual([
      ["Outubro", 4, 0],
      ["Setembro", 1_640, 2_000],
      ["Agosto", 1_712, 0],
    ]);
  });

  it("keeps a partner's credits of a month in one line, after the others, and each one inside", () => {
    const v = view(
      saldo("2026-09-15", 1_000, 200),
      ride("2026-10-01", 4),
      ride("2026-10-03", 7),
      ride("2026-10-05", 6),
      event("troca", "2026-10-02", 500, { who: "Loja Azul" }),
    );
    expect(v.months[0]?.rows).toEqual([
      { icon: "troca", title: "Troca em Loja Azul", note: "2 out", points: -500, detail: null },
      {
        icon: "viagem",
        title: "Uber",
        note: "3 viagens, até 5 out",
        points: 17,
        detail: {
          note: "3 viagens em outubro",
          each: [
            { date: "2026-10-05", points: 6 },
            { date: "2026-10-03", points: 7 },
            { date: "2026-10-01", points: 4 },
          ],
        },
      },
    ]);
  });

  it("follows the day of each credit, not the one its e-mail arrived", () => {
    const late = ride("2026-10-02", 7, { at: "2026-10-05T09:00:00.000Z" });
    const v = view(saldo("2026-09-15", 1_000, 200), ride("2026-10-04", 5), late);
    const row = v.months[0]?.rows[0];
    expect(row?.note).toBe("2 viagens, até 4 out");
    expect(row?.detail?.each.map((c) => c.date)).toEqual(["2026-10-04", "2026-10-02"]);
  });

  it("counts a credit with no partner under the name it reads as, so no two lines share one", () => {
    const v = view(
      saldo("2026-09-15", 1_000, 200),
      event("credito", "2026-10-01", 40),
      event("credito", "2026-10-02", 2, { who: "Livelo" }),
      event("credito", "2026-10-03", 50),
    );
    expect(v.months[0]?.rows.map((r) => [r.title, r.points])).toEqual([["Livelo", 92]]);
    expect(v.months[0]?.rows[0]?.detail?.each.map((c) => c.points)).toEqual([50, 2, 40]);
  });

  it("says only how many in a month that is over, and the day when it is one", () => {
    const v = view(
      saldo("2026-08-14", 1_000, 200),
      ride("2026-09-02", 4),
      ride("2026-09-20", 5),
      event("credito", "2026-09-10", 30, { who: "Loja Azul" }),
    );
    expect(v.months[0]?.rows.map((r) => [r.icon, r.title, r.note, r.detail !== null])).toEqual([
      ["viagem", "Uber", "2 viagens", true],
      ["compra", "Loja Azul", "10 set", false],
    ]);
  });

  it("names a card's points, an exchange, points given back and a balance nobody explained", () => {
    const v = view(
      saldo("2026-09-01", 1_000, 200),
      event("troca", "2026-09-05", 500, { who: "PagStix" }),
      event("devolucao", "2026-09-06", 500, { who: "Loja Azul" }),
      event("troca", "2026-09-07", 0, { who: "Amazon" }),
      saldo("2026-09-15", 1_310, 300),
      saldo("2026-09-20", 1_300, 0),
    );
    expect(v.months[0]?.rows.map((r) => [r.icon, r.title, r.note, r.points])).toEqual([
      ["ajuste", "Ajuste da Livelo", "20 set · saiu sem e-mail", -10],
      ["cartao", "Cartão Banco Azul", "15 set · saldo conferido", 300],
      ["ajuste", "Ajuste da Livelo", "15 set · veio sem e-mail", 10],
      ["troca", "Troca na Amazon", "7 set", -0],
      ["troca", "Pontos devolvidos", "6 set · Loja Azul", 500],
      ["troca", "Troca no PagStix", "5 set", -500],
      ["cartao", "Cartão Banco Azul", "1 set · saldo conferido", 200],
    ]);
  });

  it("shows a year of movements, and says where a shorter history begins", () => {
    const short = view(saldo("2026-09-15", 1_000, 200), ride("2026-10-05", 6));
    expect(short.footnote).toBe("O histórico começa em 15 set.");
    const winter = view(saldo("2025-12-15", 1_000, 200), ride("2026-10-05", 6));
    expect(winter.footnote).toBe("O histórico começa em 15 dez de 2025.");
    const long = view(
      saldo("2025-09-15", 1_000, 200),
      ...Array.from({ length: 13 }, (_, i) =>
        ride(
          `${2025 + Math.floor((i + 9) / 12)}-${String(((i + 9) % 12) + 1).padStart(2, "0")}-01`,
          5,
        ),
      ),
    );
    expect(long.balance).toBe(1_065);
    expect(long.months).toHaveLength(12);
    expect(long.months.at(-1)?.name).toBe("Novembro de 2025");
    expect(long.footnote).toBe("Um ano de histórico, desde novembro de 2025.");
    // A year by the calendar, not twelve months that had something.
    const sparse = view(saldo("2025-02-15", 1_000, 200), ride("2025-12-05", 6));
    expect(sparse.months.map((m) => m.name)).toEqual(["Dezembro de 2025"]);
    expect(sparse.footnote).toBe("Um ano de histórico, desde novembro de 2025.");
  });
});

describe("what expires, as read on Livelo", () => {
  const base = saldo("2026-09-15", 10_000, 200);
  /** Read at 08:20 in São Paulo. */
  const read = (points: number, from: string, on = "2026-10-05") =>
    event("vencimento", from, points, { at: `${on}T11:20:00.000Z` });
  const expiry = (...events: PointsEvent[]) => view(base, ...events).expiry;

  it("says how many points, from which day, and when that was read", () => {
    expect(expiry(read(1_200, "2027-01-31"))).toEqual({
      points: 1_200,
      title: "Vencem a partir de 31 jan",
      note: "Soma de 12 meses · lido na Livelo hoje",
      soon: false,
      when: "a partir de 31 jan",
      detail: null,
    });
  });

  it("counts the days in the last thirty, and names today and tomorrow", () => {
    const said = (from: string) => {
      const e = expiry(read(1_200, from, "2026-10-04"));
      return [e?.soon, e?.title, e?.note];
    };
    expect(said("2026-11-05")).toEqual([
      false,
      "Vencem a partir de 5 nov",
      "Soma de 12 meses · lido na Livelo em 4 out",
    ]);
    expect(said("2026-11-04")).toEqual([
      true,
      "Vencem a partir de 4 nov",
      "Faltam 30 dias · soma de 12 meses · lido na Livelo em 4 out",
    ]);
    expect(said("2026-10-06")).toEqual([
      true,
      "Vencem a partir de amanhã",
      "Soma de 12 meses · lido na Livelo em 4 out",
    ]);
    expect(said("2026-10-05")).toEqual([
      true,
      "Vencem a partir de hoje",
      "Soma de 12 meses · lido na Livelo em 4 out",
    ]);
  });

  it("says the year when the next day of that name is another one", () => {
    expect(expiry(read(1_200, "2027-10-20"))?.title).toBe("Vencem a partir de 20 out de 2027");
    expect(expiry(read(1_200, "2027-09-20"))?.title).toBe("Vencem a partir de 20 set");
    // And of the day it was read.
    expect(expiry(read(1, "2026-12-20", "2025-12-30"))).toMatchObject({
      title: "Vencem a partir de 20 dez",
      note: "Soma de 12 meses · lido na Livelo em 30 dez de 2025",
    });
  });

  it("tells a reading with nothing to expire from none at all", () => {
    expect(expiry()).toBeNull();
    expect(expiry(read(0, "2026-10-05"))).toEqual({
      points: 0,
      title: "Nenhum ponto a vencer",
      note: "Em 12 meses · lido na Livelo hoje",
      soon: false,
      when: "",
      detail: null,
    });
  });

  /** The same reading day by day: `["2027-01-31", 1_200]`. */
  const listed = (days: readonly (readonly [day: string, points: number])[], on = "2026-10-05") => {
    const all = days.reduce((sum, [, points]) => sum + points, 0);
    return days.map(([day, points]) => ({ ...read(points, day, on), balance: all }));
  };

  it("says first what expires first, a month, and keeps the year one tap away", () => {
    const e = expiry(
      ...listed([
        ["2027-01-31", 1_200],
        ["2027-02-02", 7],
        ["2027-02-09", 8],
        ["2027-02-14", 1_640],
        ["2027-04-06", 88],
        ["2027-04-14", 1_500],
      ]),
    );
    expect(e).toEqual({
      points: 1_200,
      title: "Vencem em janeiro",
      note: "Dia 31 · lido hoje",
      soon: false,
      when: "em janeiro",
      detail: {
        points: 4_443,
        note: "Próximos 12 meses · lido na Livelo hoje",
        months: [
          { key: "2027-01", name: "Janeiro", note: "Dia 31", points: 1_200, days: [] },
          {
            key: "2027-02",
            name: "Fevereiro",
            note: "3 datas, de 2 a 14",
            points: 1_655,
            days: [
              { name: "2 fev", points: 7 },
              { name: "9 fev", points: 8 },
              { name: "14 fev", points: 1_640 },
            ],
          },
          {
            key: "2027-04",
            name: "Abril",
            note: "2 datas, 6 e 14",
            points: 1_588,
            days: [
              { name: "6 abr", points: 88 },
              { name: "14 abr", points: 1_500 },
            ],
          },
        ],
      },
    });
  });

  it("counts the days to a date near, and says when others follow it in the month", () => {
    const said = (...days: string[]) => {
      const e = expiry(
        ...listed(
          days.map((d) => [d, 600] as const),
          "2026-10-04",
        ),
      );
      return [e?.soon, e?.title, e?.note, e?.when, e?.points];
    };
    expect(said("2026-11-05", "2026-11-20")).toEqual([
      false,
      "Vencem em novembro",
      "2 datas, 5 e 20 · lido em 4 out",
      "em novembro",
      1_200,
    ]);
    expect(said("2026-10-31", "2026-11-20")).toEqual([
      true,
      "Vencem em 31 out",
      "Faltam 26 dias · lido em 4 out",
      "em 31 out",
      600,
    ]);
    expect(said("2026-10-20", "2026-10-31")).toEqual([
      true,
      "Vencem a partir de 20 out",
      "Faltam 15 dias · lido em 4 out",
      "a partir de 20 out",
      1_200,
    ]);
    expect(said("2026-10-06")).toEqual([true, "Vencem amanhã", "Lido em 4 out", "amanhã", 600]);
    expect(said("2026-10-05", "2026-10-31")).toEqual([
      true,
      "Vencem a partir de hoje",
      "2 datas, 5 e 31 · lido em 4 out",
      "a partir de hoje",
      1_200,
    ]);
  });

  it("says the year of a month that comes twice, today's and the next one", () => {
    const e = expiry(
      ...listed([
        ["2026-10-31", 600],
        ["2027-10-02", 50],
      ]),
    );
    expect(e?.detail?.months.map((m) => m.name)).toEqual(["Outubro", "Outubro de 2027"]);
    expect(expiry(...listed([["2027-10-02", 50]]))).toMatchObject({
      title: "Vencem em outubro de 2027",
      when: "em outubro de 2027",
    });
  });

  it("drops a day once it passes, and keeps the others", () => {
    const e = expiry(
      ...listed(
        [
          ["2026-10-04", 600],
          ["2026-12-20", 50],
        ],
        "2026-09-30",
      ),
    );
    expect(e).toMatchObject({
      points: 50,
      title: "Vencem em dezembro",
      note: "Dia 20 · lido em 30 set",
    });
    expect(e?.detail).toMatchObject({
      points: 50,
      note: "Próximos 12 meses · lido na Livelo em 30 set",
    });
  });

  it("says the balance was checked on Livelo until an e-mail moves it", () => {
    const checked = event("saldo", "2026-10-05", 0, {
      at: "2026-10-05T11:20:00.000Z",
      balance: 10_000,
    });
    expect(view(base, checked).source).toBe("Conferido na Livelo hoje, 08:20");
    const late = ride("2026-10-05", 6, { at: "2026-10-05T12:00:00.000Z" });
    expect(view(base, checked, late).source).toBe("Pelos e-mails da Livelo · último hoje, 09:00");
  });
});

describe("the points read from D1", () => {
  it("comes from the kept e-mails, and is nothing before the first official balance", async () => {
    const db = sqliteD1() as unknown as D1Database;
    const insert = (id: string, e: PointsEvent) =>
      db
        .prepare(
          "INSERT INTO livelo_event (id, kind, at, date, who, points, balance) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(id, e.kind, e.at, e.date, e.who, e.points, e.balance)
        .run();
    expect(await loadPoints(db, TODAY)).toBeNull();
    await insert("b", ride("2026-10-05", 6));
    expect(await loadPoints(db, TODAY)).toBeNull();
    await insert("a", saldo("2026-09-15", 1_000, 200));
    expect((await loadPoints(db, TODAY))?.balance).toBe(1_006);
  });
});
