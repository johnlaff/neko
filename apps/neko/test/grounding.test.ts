import { describe, expect, it } from "vitest";
import {
  arriving,
  checkText,
  newSeen,
  seenValue,
  seeText,
  seeToolResult,
  withUnit,
} from "../src/worker/grounding.ts";

const fresh = newSeen;

describe("grounding", () => {
  it("accepts values a tool gave, with the screen and month they came from", () => {
    const seen = fresh();
    seeToolResult(
      seen,
      "resumo_meses",
      { de: "2026-09", ate: "2026-10" },
      JSON.stringify({
        meses: [
          { mes: "2026-09", saidas: 4321.5, resultado: -812.07 },
          { mes: "2026-10", saidas: 3900 },
        ],
      }),
    );
    const out = checkText(seen, "Em setembro saíram R$ 4.321,50 e o mês fechou em −R$ 812,07.");
    expect(out).toEqual([
      { texto: "R$ 4.321,50", conferido: true, tela: "mes", mes: "2026-09" },
      { texto: "−R$ 812,07", conferido: true, tela: "mes", mes: "2026-09" },
    ]);
  });

  it("takes the asked month when the answer does not name one", () => {
    const seen = fresh();
    seeToolResult(seen, "mes", { mes: "2026-08" }, JSON.stringify({ entradas: 6250.37 }));
    expect(checkText(seen, "Entraram R$ 6.250,37.")[0]).toMatchObject({
      conferido: true,
      tela: "mes",
      mes: "2026-08",
    });
  });

  it("allows whole reais rounded or cut from a checked value, never other cents", () => {
    const seen = fresh();
    seeToolResult(seen, "faturas", {}, JSON.stringify({ total: 4718.62 }));
    expect(checkText(seen, "Cerca de R$ 4.719 nas faturas.")[0]?.conferido).toBe(true);
    expect(checkText(seen, "Cerca de R$ 4.718 nas faturas.")[0]?.conferido).toBe(true);
    expect(checkText(seen, "Exatos R$ 4.718,60.")[0]?.conferido).toBe(false);
    expect(checkText(seen, "Uns R$ 5.000.")[0]?.conferido).toBe(false);
  });

  it("accepts code output in plain or Brazilian form, and the owner's own numbers", () => {
    const seen = fresh();
    seeText(seen, "media 1234.5\ntotal 10,234.75");
    seeText(seen, "Posso comprar uma TV de R$ 2.000 em 10x?");
    const out = checkText(seen, "A média foi R$ 1.234,50, o total R$ 10.234,75 e a TV R$ 2.000.");
    expect(out.every((v) => v.conferido)).toBe(true);
    expect(out[0]).not.toHaveProperty("tela");
  });

  it("marks a value no tool gave", () => {
    const seen = fresh();
    seeToolResult(seen, "hoje", {}, JSON.stringify({ saldo_hoje: 1500 }));
    expect(checkText(seen, "Você tem R$ 1.500 hoje e deve gastar R$ 320,00 por semana.")).toEqual([
      { texto: "R$ 1.500", conferido: true, tela: "hoje" },
      { texto: "R$ 320,00", conferido: false },
    ]);
  });

  it("reads every way she may write money, once each", () => {
    const seen = fresh();
    const out = checkText(seen, "R$1.234, R$ -300, −R$ 12345,6 e de novo R$1.234.");
    expect(out.map((v) => v.texto)).toEqual(["R$1.234", "R$ -300", "−R$ 12345,6"]);
  });

  it("checks chart values with the same allowance", () => {
    const seen = fresh();
    seeToolResult(seen, "mes", {}, JSON.stringify({ saidas: 3999.9 }));
    expect(seenValue(seen, 3999.9)).toBe(true);
    expect(seenValue(seen, 4000)).toBe(true);
    expect(seenValue(seen, 3999.5)).toBe(false);
  });

  it("leads a voucher's value to Faturas, whatever its month", () => {
    const seen = fresh();
    seeToolResult(
      seen,
      "vales",
      { mes: "2026-10" },
      JSON.stringify({ meses: [{ mes: "2026-10", refeicao: { gasto: 101.4 } }] }),
    );
    expect(checkText(seen, "Foram R$ 101,40 no VR.")).toEqual([
      { texto: "R$ 101,40", conferido: true, tela: "faturas" },
    ]);
  });

  describe("points", () => {
    const livelo = () => {
      const seen = fresh();
      seeToolResult(seen, "pontos", {}, JSON.stringify({ saldo: 48250, vencem: { pontos: 1200 } }));
      return seen;
    };

    it("checks each count of points as it checks money", () => {
      expect(checkText(livelo(), "Você tem 48.250 pontos, e 1.300 pontos vencem.")).toEqual([
        { texto: "48.250 pontos", conferido: true, tela: "faturas" },
        { texto: "1.300 pontos", conferido: false },
      ]);
    });

    it("never takes points for money, nor money for points", () => {
      const seen = livelo();
      expect(checkText(seen, "Eles valem R$ 1.200.")[0]?.conferido).toBe(false);
      expect(seenValue(seen, 48250)).toBe(false);
      seeToolResult(seen, "hoje", {}, JSON.stringify({ saldo_hoje: 1500 }));
      expect(checkText(seen, "Você tem 1.500 pontos.")[0]?.conferido).toBe(false);
    });

    it("does not take a number written wrong for the right one", () => {
      const wrong = "48.250,4 pontos, 48..250 pontos, 48,25 pontos e 48,2500001 mil pontos";
      const loose = checkText(livelo(), wrong);
      expect(loose.map((c) => c.conferido)).toEqual([false, false, false, false]);
      expect(checkText(livelo(), "48,25 mil pontos")[0]?.conferido).toBe(true);
    });

    it("takes what the question counts for what it says", () => {
      const seen = fresh();
      seeText(seen, "Gastei R$ 1.200, tenho 900 pontos e quero 700");
      const of = (text: string) => checkText(seen, text)[0]?.conferido;
      expect(of("São 1.200 pontos.")).toBe(false);
      expect(of("São R$ 900.")).toBe(false);
      expect(of("São 900 pontos.")).toBe(true);
      expect(of("São R$ 700.") && of("São 700 pontos.")).toBe(true);
      const units = fresh();
      seeText(units, "**12** mil pontos, R$ **1.300**, 500 reais e 3 pontos percentuais");
      const wrong = "R$ 12, R$ 12.000, 1.300 pontos, 500 pontos e 3 pontos";
      expect(checkText(units, wrong).filter((c) => c.conferido)).toEqual([]);
      const right = "12.000 pontos, R$ 1.300 e R$ 500";
      expect(checkText(units, right).every((c) => c.conferido)).toBe(true);
    });

    it("accepts a sum of points she ran, and leaves percentage points alone", () => {
      const seen = livelo();
      seeText(seen, "49450");
      expect(checkText(seen, "Somam 49.450 pontos.")[0]?.conferido).toBe(true);
      expect(checkText(seen, "Subiu 3 pontos percentuais.")).toEqual([]);
      const percent = "Subiu **3** pontos **percentuais**.";
      expect(checkText(seen, withUnit(seen, percent))).toEqual([]);
      expect(checkText(fresh(), "Só 2 pontos de atenção.")).toEqual([]);
      for (const said of ["Você tem 900 pontos.", "São 8 pontos na Livelo.", "Tem 0 pontos."])
        expect(checkText(fresh(), said)[0]?.conferido).toBe(false);
      seeToolResult(seen, "pontos", {}, JSON.stringify({ saldo: 12_500 }));
      expect(checkText(seen, "São 12,5 mil pontos.")[0]?.conferido).toBe(true);
    });

    it("keeps a number and its word together, so hiding one hides the other", () => {
      expect(withUnit(livelo(), "Você tem **48.250** pontos na Livelo.")).toBe(
        "Você tem **48.250 pontos** na Livelo.",
      );
      expect(withUnit(livelo(), "Dos **48.250**, 1.200 vencem.")).toBe(
        "Dos **48.250 pontos**, 1.200 pontos vencem.",
      );
      // Wherever her bold starts or ends.
      for (const said of ["48.250 **pontos**", "**48.250** **pontos**", "**48.250 pontos**"])
        expect(withUnit(livelo(), `São ${said}, no total.`)).toBe(
          "São **48.250 pontos**, no total.",
        );
      expect(withUnit(livelo(), "**Saldo: 48.250** pontos")).toBe("**Saldo: 48.250 pontos**");
      expect(withUnit(livelo(), "Até **12** mil pontos.")).toBe("Até **12 mil pontos**.");
      // A year at the end of a line or a sentence is not a count of what comes next.
      const year = "Vencem em 2026.\n**Pontos** da Uber, de 2026. Pontos do cartão.";
      expect(withUnit(livelo(), year)).toBe(year);
      expect(checkText(livelo(), year)).toEqual([]);
      // A question that already said the number does not make it any less Livelo's.
      const asked = fresh();
      seeText(asked, "Tenho 48.250 pontos? E um sofá de 2.000?");
      const read = JSON.stringify({
        saldo: 48250,
        meses: [{ entraram: 800, sairam: 1200, x: 2026 }],
      });
      seeToolResult(asked, "pontos", {}, read);
      expect(withUnit(asked, "Sim, são 48250. Entraram 800 e saíram 1.200 pontos.")).toBe(
        "Sim, são 48250 pontos. Entraram 800 pontos e saíram 1.200 pontos.",
      );
      expect(withUnit(asked, "Tem 800\npontos e 1,2 mil\npontos.")).toBe(
        "Tem 800 pontos e 1,2 mil pontos.",
      );
      expect(withUnit(asked, "Dos 48,25 mil, 1,2 mil vencem.")).toBe(
        "Dos 48,25 mil pontos, 1,2 mil pontos vencem.",
      );
      // Money, a year and what says what it counts stay as she wrote them.
      const other =
        "R$ 1.200 e R$ **1.200** no sofá de 2.000, 1.200 reais em 800 dias de 2026, 800%, 1.200,50, 1,2 mil reais, R$ 1,2 mil.";
      expect(withUnit(asked, other)).toBe(other);
    });

    it("holds a number still arriving until the word after it is whole", () => {
      expect(arriving(livelo(), "Você tem **48.250")).toBe("Você tem ");
      expect(arriving(livelo(), "Você tem 48.250 pon")).toBe("Você tem ");
      expect(arriving(livelo(), "Você tem **48.250** ")).toBe("Você tem ");
      expect(arriving(livelo(), "Você tem **48.250*")).toBe("Você tem ");
      expect(arriving(livelo(), "Dos 48.250, 1.200 ven")).toBe("Dos 48.250 pontos, ");
      expect(arriving(livelo(), "Você tem **48.250** pontos, e")).toBe(
        "Você tem **48.250 pontos**, e",
      );
      for (const said of ["12,5 mil pon", "12,5 MIL", "12 mil ", "12,"])
        expect(arriving(livelo(), `São ${said}`)).toBe("São ");
      // Money says what it is before the number: nothing to wait for.
      expect(arriving(livelo(), "Sobram R$ 1.234,5")).toBe("Sobram R$ 1.234,5");
      expect(arriving(livelo(), "Vence dia 15, e")).toBe("Vence dia 15, e");
    });
  });
});
