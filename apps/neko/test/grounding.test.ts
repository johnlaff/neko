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

    it("accepts a sum of points she ran, and leaves percentage points alone", () => {
      const seen = livelo();
      seeText(seen, "49450");
      expect(checkText(seen, "Somam 49.450 pontos.")[0]?.conferido).toBe(true);
      expect(checkText(seen, "Subiu 3 pontos percentuais.")).toEqual([]);
      seeToolResult(seen, "pontos", {}, JSON.stringify({ saldo: 12_500 }));
      expect(checkText(seen, "São 12,5 mil pontos.")[0]?.conferido).toBe(true);
    });

    it("keeps a number and its word together, so hiding one hides the other", () => {
      expect(withUnit("Você tem **48.250** pontos na Livelo.")).toBe(
        "Você tem **48.250 pontos** na Livelo.",
      );
    });

    it("holds a number still arriving until the word after it is whole", () => {
      expect(arriving("Você tem **48.250")).toBe("Você tem **");
      expect(arriving("Você tem 48.250 pon")).toBe("Você tem ");
      expect(arriving("Você tem **48.250** ")).toBe("Você tem ");
      expect(arriving("Você tem **48.250** pontos, e")).toBe("Você tem **48.250 pontos**, e");
      // Money says what it is before the number: nothing to wait for.
      expect(arriving("Sobram R$ 1.234,5")).toBe("Sobram R$ 1.234,5");
      expect(arriving("Vence dia 15, e")).toBe("Vence dia 15, e");
    });
  });
});
