import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cents, type EntryInput, localDate, type VoucherCard } from "@neko/engine";
import { describe, expect, it } from "vitest";
import { invoicesView, scenarioInput, scenarioView } from "../src/shared/screens.ts";
import type { ProjectionResponse } from "../src/shared/types.ts";
import { vouchersView } from "../src/shared/vouchers.ts";
import type { Env } from "../src/worker/env.ts";
import worker from "../src/worker/index.ts";
import { type McpSources, serveMcp } from "../src/worker/mcp.ts";
import { stepOf } from "../src/worker/sources.ts";
import { screenSources } from "./mcp-sources.ts";

const fixture = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "e2e", "projection.json"), "utf8"),
) as ProjectionResponse;
/** 08:20 of 5 October in São Paulo. */
const at = "2026-10-05T11:20:00.000Z";
const { points: pointsPage } = fixture;
if (!pointsPage) throw new Error("fixture without points");
const moves = (...all: readonly [string, string, number][]) =>
  all.map(([date, who, amount]) => ({ date: localDate(date), who, amount: cents(amount) }));
const meal: VoucherCard = {
  kind: "refeicao",
  last4: "2222",
  at,
  balance: cents(802_00),
  daily: cents(32_08),
  latest: localDate("2026-09-30"),
  next: localDate("2026-10-30"),
  moves: moves(
    ["2026-10-05", "PADARIA AURORA", -18_50],
    ["2026-10-02", "CANTINA DA PRAÇA", -82_90],
    ["2026-09-30", "Seu Benefício Caiu", 880_00],
    ["2026-07-10", "PADARIA AURORA", -12_00],
  ),
};
/** Its history starts later than the other's. */
const food: VoucherCard = {
  ...meal,
  kind: "alimentacao",
  last4: "1111",
  balance: cents(470_55),
  daily: null,
  next: localDate("2026-10-26"),
  moves: moves(
    ["2026-10-03", "MERCADO SOL", -262_20],
    ["2026-09-26", "Seu Benefício Caiu", 620_00],
  ),
};
const vouchersOf = (...cards: readonly VoucherCard[]) => ({
  at,
  pages: cards.map((c) => ({ kind: c.kind, view: vouchersView([c], localDate("2026-10-05")) })),
});
const sources: McpSources = {
  ...screenSources(fixture, { cycleBudget: 3_600_00 }),
  vouchers: async () => vouchersOf(meal, food),
  points: async () => ({ at, view: pointsPage }),
};

let id = 0;
/** A 2026-07-28 request: no handshake, the version and method in headers and `_meta`. */
const modern = (method: string, params: Record<string, unknown> = {}, name?: string) =>
  new Request("https://neko.test/api/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": method,
      ...(name ? { "mcp-name": name } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: ++id,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });

/** A 2025-era request, as clients that still open with `initialize` send it. */
const legacy = (method: string, params: Record<string, unknown> = {}) =>
  new Request("https://neko.test/api/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
  });

/** The JSON-RPC result, whether it came as JSON or as one SSE event. */
const result = async (res: Response) => {
  const text = await res.text();
  const json = res.headers.get("content-type")?.includes("text/event-stream")
    ? JSON.parse(
        text
          .split("\n")
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5))
          .join(""),
      )
    : JSON.parse(text);
  if (json.error) throw new Error(JSON.stringify(json.error));
  return json.result;
};

const call = async (name: string, args: Record<string, unknown> = {}, from = sources) => {
  const r = await result(
    await serveMcp(modern("tools/call", { name, arguments: args }, name), from),
  );
  return {
    error: r.isError === true,
    out: r.isError ? r.content[0].text : JSON.parse(r.content[0].text),
  };
};

describe("mcp", () => {
  it("lists the read-only tools in both protocol eras", async () => {
    const now = await result(await serveMcp(modern("tools/list"), sources));
    const names = now.tools.map((t: { name: string }) => t.name);
    expect(names).toEqual([
      "periodo",
      "hoje",
      "mes",
      "comparar_meses",
      "gasto_com",
      "faturas",
      "reserva",
      "semana",
      "resumo_meses",
      "dias_do_mes",
      "simular",
      "posso_comprar",
      "para_lancar",
      "parcelas",
      "vigia",
      "vales",
      "pontos",
      "compras",
      "tela",
    ]);
    // Each says what it is reading while the owner waits: `tela`, by the screen it is asked for;
    // `periodo` only says which days there are.
    expect(names.filter((n: string) => stepOf(n, {}) === undefined)).toEqual(["periodo", "tela"]);
    expect(
      now.tools.every(
        (t: { annotations?: { readOnlyHint?: boolean } }) => t.annotations?.readOnlyHint,
      ),
    ).toBe(true);

    const init = await result(
      await serveMcp(
        legacy("initialize", {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "old", version: "1" },
        }),
        sources,
      ),
    );
    expect(init.capabilities.tools).toBeDefined();
    const old = await result(await serveMcp(legacy("tools/list"), sources));
    expect(old.tools).toHaveLength(names.length);
  });

  it("answers in reais, from the same engine as Mia 1", async () => {
    const today = await call("hoje");
    expect(today.out.hoje).toBe(fixture.projection.today);
    expect(today.out.saldo_hoje).toBe((fixture.projection.balanceToday ?? 0) / 100);

    const first = fixture.projection.months[0];
    if (!first) throw new Error("fixture without months");
    const key = `${first.year}-${String(first.month).padStart(2, "0")}`;
    const month = await call("mes", { mes: key });
    expect(month.out.entradas).toBe(first.entrada / 100);
    expect(month.out.saldo_final).toBe(first.endSheet / 100);

    const days = await call("dias_do_mes", { mes: key });
    expect(days.out.dias).toHaveLength(first.days.length);
    expect(days.out.dias[0].data).toBe(`${key}-01`);

    const summary = await call("resumo_meses", { de: key, ate: "2099-12" });
    expect(summary.out.meses[0]).toMatchObject({ mes: key, resultado: first.result / 100 });
  });

  it("simulates without saving, purchases in reais", async () => {
    const plain = await call("simular", { ritmo: "planilha" });
    expect(plain.error).toBe(false);
    expect(plain.out.ritmo).toBe("planilha");
    expect(plain.out.efeito_das_mudancas).toBeNull();
    const buy = await call("simular", {
      ritmo: "planilha",
      mudancas: [{ tipo: "compra", valor: 1200, parcelas: 3 }],
    });
    expect(buy.out.efeito_das_mudancas.no_fim).toBe(-1200);
  });

  it("simulates a purchase on another card and on Pix, as Simular does", async () => {
    const cards = scenarioInput(fixture, null).cards ?? [];
    const other = cards.at(-1)?.name ?? "";
    const asked = [
      [{ tipo: "compra", valor: 100, parcelas: 1, cartao: other }, "compra"],
      [{ tipo: "pix", valor: 100 }, "pix"],
    ] as const;
    for (const [mudanca, kind] of asked) {
      const { out } = await call("simular", { ritmo: "planilha", mudancas: [mudanca] });
      const amount = cents(100_00);
      const change = kind === "pix" ? { kind, amount } : { kind, amount, count: 1, card: other };
      const view = scenarioView(fixture, null, { pace: "planilha", changes: [change] });
      expect(out.fim_de_cada_mes.map((m: { simulacao: number }) => m.simulacao)).toEqual(
        view.months.map((m) => m.endSim / 100),
      );
    }
    const unknown = [{ tipo: "compra", valor: 100, parcelas: 1, cartao: "Cartão Roxo" }];
    const { out } = await call("simular", { ritmo: "planilha", mudancas: unknown });
    expect(out.mudancas_recusadas).toHaveLength(1);
    expect(out.efeito_das_mudancas).toBeNull();
  });

  it("checks a purchase against the ceiling and the balance, in reais", async () => {
    const buy = await call("posso_comprar", { valor: 600, parcelas: 3, dura_meses: 60 });
    expect(buy.error).toBe(false);
    expect(["cabe", "aperta", "nao_cabe"]).toContain(buy.out.veredito);
    expect(buy.out.ritmo).toBe("teto");
    expect(buy.out.compra).toMatchObject({
      valor: 600,
      meio: "cartao",
      parcelas: "3",
      dura_meses: "60",
    });
    // Split, how long it lasts is asked for: the method's rule can't be skipped by leaving it out.
    expect((await call("posso_comprar", { valor: 600, parcelas: 3 })).error).toBe(true);
    expect(buy.out.compra.valor_da_parcela).toBe(200);
    const fits = buy.out.ainda_cabem;
    if (fits) expect(fits.depois).toBeCloseTo(fits.antes - 200, 2);
    expect(buy.out.teto_por_mes).toBe(3600);
    expect(buy.out.menor_saldo.com_a_compra.saldo).toBeLessThanOrEqual(
      buy.out.menor_saldo.sem_a_compra.saldo,
    );

    const pix = await call("posso_comprar", { valor: 50, meio: "pix" });
    expect(pix.out.compra).toMatchObject({ meio: "pix", parcelas: "1", primeira: pix.out.hoje });
    expect((await call("posso_comprar", { valor: 50, meio: "pix", parcelas: 2 })).error).toBe(true);
    // A Pix far bigger than the balance never fits.
    const huge = await call("posso_comprar", { valor: 9_000_000, meio: "pix" });
    expect(huge.out.veredito).toBe("nao_cabe");
    // A dinner in 3x: the parcels outlast it, so it never comes back as a plain "cabe".
    const dinner = await call("posso_comprar", { valor: 90, parcelas: 3, dura_meses: 0 });
    expect(dinner.out.veredito).not.toBe("cabe");
    expect(dinner.out.motivos).toContain(
      "as parcelas duram mais que o bem; o método só parcela o que dura, e não além disso",
    );
  });

  it("sends only money as a number: a count or a percentage would vouch for that many reais", async () => {
    const known = screenSources(
      {
        ...fixture,
        week: { from: "2026-11-08", to: "2026-11-14", total: 81_240, previous: 102_000 },
        habit: { ...fixture.habit, lastWeek: 5 },
      } as ProjectionResponse,
      { cycleBudget: 3_600_00 },
    );
    const mes = fixture.projection.today.slice(0, 7);
    const last = `${fixture.projection.today.slice(0, 4)}-01`;
    const args: Record<string, Record<string, unknown>> = {
      periodo: { expressao: "este_mes" },
      mes: { mes },
      comparar_meses: { a: last, b: mes },
      gasto_com: { termo: "aluguel", de: last, ate: mes },
      resumo_meses: { de: last, ate: mes },
      dias_do_mes: { mes },
      simular: {
        ritmo: "teto",
        mudancas: [
          { tipo: "compra", valor: 1200, parcelas: 3 },
          { tipo: "compra", valor: 100, parcelas: 1, cartao: "Cartão Roxo" },
        ],
      },
      posso_comprar: { valor: 600, parcelas: 3, dura_meses: 60 },
      vales: { mes: "2026-10" },
    };
    // `tela` and `compras` have their own check (mcp-screens.test.ts), and pontos counts points.
    const others = ["tela", "compras", "pontos"];
    const { tools } = await result(await serveMcp(modern("tools/list"), sources));
    const names = new Set<string>();
    for (const { name } of tools as { name: string }[]) {
      if (others.includes(name)) continue;
      const { error, out } = await call(name, args[name], { ...sources, ...known });
      expect(error, `${name}: ${out}`).toBe(false);
      const walk = (v: unknown, key: string) => {
        if (typeof v === "number") names.add(key);
        else if (Array.isArray(v)) for (const x of v) walk(x, key);
        else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
      };
      walk(out, name);
    }
    // A new name here is in reais: a count, a day or a percentage goes out as text.
    expect([...names].sort()).toEqual([
      "a",
      "ainda_cabem",
      "antes",
      "assinaturas_por_mes",
      "b",
      "cartoes_e_pix",
      "custo_de_vida",
      "custo_de_vida_medio",
      "depois",
      "diario",
      "diario_medio_por_dia",
      "diario_previsto_por_dia",
      "diferenca",
      "diferenca_para_o_mes_anterior",
      "entradas",
      "entrou",
      "falta_pagar",
      "falta_para_o_proximo",
      "fatura_aberta",
      "faturas_com_a_parcela",
      "gasto",
      "gasto_ate_agora",
      "gasto_no_mes_ate_ontem",
      "gasto_por_mes_na_media",
      "gasto_por_mes_no_teto",
      "guardado",
      "limite",
      "meta_maxima",
      "meta_minima",
      "nas_faturas_do_mes",
      "no_fim",
      "no_menor_saldo",
      "parcelas",
      "planilha",
      "por_mes",
      "previsto_ate_ontem",
      "resultado",
      "saidas",
      "saldo",
      "saldo_final",
      "saldo_hoje",
      "saldo_inicial",
      "saldo_no_fim",
      "semana_anterior",
      "simulacao",
      "teto_por_mes",
      "total",
      "valor",
      "valor_da_parcela",
    ]);
  });

  it("reads the last whole week, as Sunday's summary does", async () => {
    const week = await call("semana");
    if (fixture.week) {
      expect(week.out).toMatchObject({
        de: fixture.week.from,
        cartoes_e_pix: fixture.week.total / 100,
      });
    } else expect(week.error).toBe(true);
    const withWeek = {
      ...fixture,
      week: { from: "2026-11-08", to: "2026-11-14", total: 81_240, previous: 102_000 },
      habit: { ...fixture.habit, lastWeek: 5 },
    } as ProjectionResponse;
    const r = await result(
      await serveMcp(modern("tools/call", { name: "semana", arguments: {} }, "semana"), {
        ...sources,
        ...screenSources(withWeek),
      }),
    );
    expect(JSON.parse(r.content[0].text)).toEqual({
      de: "2026-11-08",
      ate: "2026-11-14",
      cartoes_e_pix: 812.4,
      semana_anterior: 1020,
      diferenca: -207.6,
      dias_lancados: "5",
    });
  });

  it("tells a reading that failed without the error's text, which has the sheet's address", async () => {
    const down = {
      ...sources,
      load: async () => {
        throw new Error("Google /v4/spreadsheets/planilha-secreta: 503");
      },
    };
    const { error, out } = await call("tela", { tela: "faturas" }, down);
    expect(error).toBe(true);
    expect(out).toContain("não é zero");
    expect(out).not.toContain("planilha-secreta");
  });

  it("refuses what it cannot read, as an error the agent can correct", async () => {
    expect((await call("mes", { mes: "1999-01" })).error).toBe(true);
    expect((await call("resumo_meses", { de: "2027-05", ate: "2026-01" })).error).toBe(true);
  });

  it("tells Mia what the daily watch found, in reais, with the subscriptions' month", async () => {
    const watched: ProjectionResponse = {
      ...fixture,
      bank: {
        ...(fixture.bank ?? { syncedAt: null, checks: [], missing: [] }),
        watch: [
          {
            kind: "repetida",
            key: "repetida|petzloja|8990|cartao azul|2026-11-18",
            description: "PETZ LOJA 12",
            card: "Cartão Azul",
            amount: cents(89_90),
            dates: ["2026-11-18", "2026-11-19"],
            date: "2026-11-19",
            dispute: false,
          },
        ],
        subscriptions: { items: [], total: cents(120_00), toCancel: cents(0), news: [] },
      } as unknown as NonNullable<ProjectionResponse["bank"]>,
    };
    const r = await result(
      await serveMcp(modern("tools/call", { name: "vigia", arguments: {} }, "vigia"), {
        ...sources,
        ...screenSources(watched),
      }),
    );
    expect(JSON.parse(r.content[0].text)).toMatchObject({
      banco_ligado: true,
      achados: [
        {
          tipo: "cobranca_repetida",
          descricao: "PETZ LOJA 12",
          cartao: "Cartão Azul",
          valor: 89.9,
          dias: ["2026-11-18", "2026-11-19"],
        },
      ],
      assinaturas_por_mes: 120,
    });
  });

  it("tells the parcels as Faturas does, the owner's apart from each person's", async () => {
    const ask = async (data: ProjectionResponse) => {
      const r = await result(
        await serveMcp(modern("tools/call", { name: "parcelas", arguments: {} }, "parcelas"), {
          ...sources,
          ...screenSources(data),
        }),
      );
      return JSON.parse(r.content[0].text);
    };
    const view = invoicesView(fixture).parcels;
    const told = await ask(fixture);
    expect(told.faturas_de).toBe(view?.month);
    expect(told.resumo.map((s: { de: string }) => s.de)).toEqual(
      view?.sides.map((s) => s.person ?? "dono"),
    );
    expect(told.resumo[0].falta_pagar).toBe((view?.sides[0]?.left ?? 0) / 100);
    expect(told.compras).toHaveLength(
      (view?.sides ?? []).flatMap((s) => s.groups.flatMap((g) => g.plans)).length,
    );
    expect((await ask({ ...fixture, bank: null })).compras).toEqual([]);
  });

  describe("vales", () => {
    it("tells each voucher apart, as Faturas › Alelo does, without reading the sheet", async () => {
      const { out } = await call(
        "vales",
        {},
        {
          ...sources,
          load: async () => {
            throw new Error("the vouchers are not in the sheet");
          },
        },
      );
      expect(out.lido_em).toBe("2026-10-05 08:20");
      expect(out.vales).toEqual([
        {
          vale: "Refeição",
          cartoes: [{ cartao: "Refeição", saldo: 802 }],
          beneficio: expect.stringContaining("em 30 out"),
          gasto_diario_que_a_alelo_sugere: [
            { cartao: "Refeição", valor: 32.08, nota: "Gasto diário que a Alelo sugere" },
          ],
          meses: [
            { mes: "2026-10", entrou: 0, gasto: 101.4 },
            { mes: "2026-09", entrou: 880, gasto: 0 },
            { mes: "2026-07", entrou: 0, gasto: 12 },
          ],
          historico: "O histórico começa em 10 jul.",
        },
        // Its own benefit and history, not the other's: July is not a zero here.
        {
          vale: "Alimentação",
          cartoes: [{ cartao: "Alimentação", saldo: 470.55 }],
          beneficio: expect.stringContaining("em 26 out"),
          gasto_diario_que_a_alelo_sugere: [],
          meses: [
            { mes: "2026-10", entrou: 0, gasto: 262.2 },
            { mes: "2026-09", entrou: 620, gasto: 0 },
          ],
          historico: "O histórico começa em 26 set.",
        },
      ]);
      // VR and VA are never one amount: the sum of the two is nowhere.
      expect(JSON.stringify(out)).not.toMatch(/1272\.55|363\.6/);
    });

    it("lists what a month or a store had, with the total of each voucher", async () => {
      const month = (await call("vales", { mes: "2026-10", vale: "refeicao" })).out;
      expect(month.vales).toMatchObject([
        {
          vale: "Refeição",
          total: { entrou: 0, gasto: 101.4 },
          movimentos: [
            { mes: "2026-10", dia: "5 out", nome: "Padaria Aurora", valor: -18.5 },
            { mes: "2026-10", dia: "2 out", valor: -82.9 },
          ],
        },
      ]);
      // A month's total mixes stores of every kind, and says so where the number is.
      expect(month.o_que_o_total_conta).toContain("qualquer tipo de loja");
      // Without accents or capitals, as one types.
      const store = (await call("vales", { termo: "cantina da praca" })).out;
      expect(store.vales).toMatchObject([
        { total: { entrou: 0, gasto: 82.9 } },
        { total: { entrou: 0, gasto: 0 }, movimentos: [] },
      ]);
      // A mark that is in no name finds nothing, and never everything.
      const odd = (await call("vales", { termo: "#12" })).out;
      expect(odd.vales).toMatchObject([{ movimentos: [] }, { movimentos: [] }]);
      expect(await call("vales", { termo: "´´" })).toMatchObject({ error: true });
    });

    it("says in words that a list was cut, so its count is not taken for reais", async () => {
      const many = moves(
        ...Array.from({ length: 101 }, (): [string, string, number] => [
          "2026-10-01",
          "BAR",
          -1_00,
        ]),
      );
      const { out } = await call(
        "vales",
        { mes: "2026-10" },
        { ...sources, vouchers: async () => vouchersOf({ ...meal, moves: many }) },
      );
      expect(out.vales[0]).toMatchObject({ total: { gasto: 101 }, aviso: expect.any(String) });
      expect(out.vales[0].movimentos).toHaveLength(100);
    });

    it("never says zero of what was not read", async () => {
      const never = await call("vales", {}, { ...sources, vouchers: async () => null });
      expect(never).toMatchObject({ error: true, out: expect.stringContaining("não é zero") });
      for (const mes of ["2026-11", "2026-01"])
        expect(await call("vales", { mes })).toMatchObject({
          error: true,
          out: expect.stringContaining(`de ${mes}`),
        });
      const july = (await call("vales", { mes: "2026-07" })).out;
      expect(july.vales[0].total).toEqual({ entrou: 0, gasto: 12 });
      expect(july.vales[1]).toMatchObject({ nao_se_sabe: expect.stringContaining("não é zero") });
      expect(july.vales[1].total).toBeUndefined();
      expect(await call("vales", { mes: "2026-07", vale: "alimentacao" })).toMatchObject({
        error: true,
      });
    });
  });

  describe("pontos", () => {
    it("tells the balance, what expires and where points came from, as Faturas does", async () => {
      const { out } = await call("pontos");
      expect(out).toMatchObject({
        unidade: "pontos",
        lido_em: "2026-10-05 08:20",
        saldo: pointsPage.balance,
        vencem: { pontos: 1_200, em_12_meses: 14_799 },
      });
      expect(out.vencem.por_mes[0]).toEqual({ mes: "2027-01", pontos: 1_200, quando: "Dia 31" });
      expect(out.meses).toHaveLength(pointsPage.months.length);
      expect(out.meses[0].entraram).toBe(pointsPage.months[0]?.in);
      // A partner's credits come on one line, and each one of them too.
      const each = pointsPage.months.flatMap((m) => m.rows).find((r) => r.detail)?.detail?.each;
      const rows = out.meses.flatMap((m: { movimentos: { um_a_um?: object[] }[] }) => m.movimentos);
      expect(each?.length).toBeGreaterThan(1);
      expect(rows.find((r: { um_a_um?: object[] }) => r.um_a_um)?.um_a_um).toEqual(
        each?.map((e) => ({ dia: e.date, pontos: e.points })),
      );
    });

    it("never says zero of what was not read", async () => {
      const never = await call("pontos", {}, { ...sources, points: async () => null });
      expect(never).toMatchObject({ error: true, out: expect.stringContaining("não é zero") });
      const { out } = await call(
        "pontos",
        {},
        {
          ...sources,
          points: async () => ({ at, view: { ...pointsPage, expiry: null } }),
        },
      );
      expect(out.vencem).toContain("não é zero");
    });
  });

  it("leaves an entry in Para lançar through propor_lancamento, never in the sheet", async () => {
    const kept: EntryInput[] = [];
    const phrases: (string | undefined)[] = [];
    const propose = async (e: EntryInput, said?: string) => {
      kept.push(e);
      phrases.push(said);
      return "p1";
    };
    const listed = await result(await serveMcp(modern("tools/list"), { ...sources, propose }));
    const tool = listed.tools.find((t: { name: string }) => t.name === "propor_lancamento");
    expect(tool.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    const ask = async (args: Record<string, unknown>) => {
      const r = await result(
        await serveMcp(
          modern("tools/call", { name: "propor_lancamento", arguments: args }, "propor_lancamento"),
          { ...sources, propose },
        ),
      );
      return r.isError === true ? null : JSON.parse(r.content[0].text);
    };
    const today = fixture.projection.today;
    expect(await ask({ tipo: "pix", valor: 52.3, nome: "Mercado" })).toMatchObject({
      em_para_lancar: true,
      chave: "mia:p1",
      lancamento: { tipo: "pix", valor: 52.3, dia: today, nome: "Mercado" },
    });
    expect(kept).toEqual([{ kind: "diario", amount: 5230, date: today, description: "Mercado" }]);
    // The owner's own words go beside it, when she passes them on.
    await ask({ tipo: "pix", valor: 12.5, nome: "Padaria", frase: " Gastei 12,50 na padaria " });
    expect(phrases).toEqual([undefined, "Gastei 12,50 na padaria"]);
    // A card it does not know, or a day far from today, is refused and nothing is kept.
    expect(await ask({ tipo: "cartao", valor: 100, nome: "Tênis", cartao: "Outro" })).toBeNull();
    expect(await ask({ tipo: "pix", valor: 10, nome: "Feira", dia: "1999-01-05" })).toBeNull();
    expect(kept).toHaveLength(2);
  });

  it("is off without the secret and closed to a wrong token", async () => {
    const env = { SESSION_SECRET: "s", MIA_MCP_TOKEN: "right-token" } as unknown as Env;
    const ask = (auth?: string) =>
      worker.fetch(
        new Request("https://neko.test/api/mcp", {
          method: "POST",
          headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) },
          body: "{}",
        }) as never,
        env,
        {} as ExecutionContext,
      );
    expect((await ask()).status).toBe(401);
    expect((await ask("Bearer wrong-token")).status).toBe(401);
    const off = await worker.fetch(
      new Request("https://neko.test/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }) as never,
      { SESSION_SECRET: "s" } as unknown as Env,
      {} as ExecutionContext,
    );
    expect(off.status).toBe(404);
  });
});
