import { describe, expect, it } from "vitest";
import { ofThe, shownName, theName } from "../src/shared/text.ts";
import { bankLineName, bankText, closesIn, merchantName } from "../src/web/format.ts";

describe("closesIn", () => {
  it("counts today in closesInDays: 1 is today, 2 tomorrow", () => {
    expect(closesIn(1)).toBe("Fecha hoje");
    expect(closesIn(2)).toBe("Fecha amanhã");
    expect(closesIn(4)).toBe("Fecha em 3 dias");
  });
});

describe("names on Para lançar", () => {
  it("drops from a movement's name what the line under it already says", () => {
    expect(
      [
        "PIX FEIRA DO BAIRRO",
        "PIX RECEBIDO ANA",
        "PIX ENVIADO 1510 PADARIA DO ZE",
        "PIX ENVIADO DES: MARIA EXEMPLO 01/10",
        "Pix recebido de Ana Exemplo",
        "PIX QR CODE LANCHONETE",
        "TED RECEBIDA EMPRESA EXEMPLO",
      ].map(shownName),
    ).toEqual([
      "Feira do Bairro",
      "Ana",
      "Padaria do Ze",
      "Maria Exemplo",
      "Ana Exemplo",
      "Lanchonete",
      "Empresa Exemplo",
    ]);
  });
  it("keeps the whole text when nothing else is left, and names that only look like it", () => {
    expect(
      ["PIX ENVIADO", "Pixel Informática", "Teddy Pet Shop", "Salário"].map(shownName),
    ).toEqual(["Pix Enviado", "Pixel Informática", "Teddy Pet Shop", "Salário"]);
  });
  it("calls each bank by its article", () => {
    expect(["Itaú", "Caixa", "XP Investimentos"].map(ofThe)).toEqual([
      "do Itaú",
      "da Caixa",
      "da XP Investimentos",
    ]);
    expect(theName("Nubank")).toBe("O Nubank");
  });
});

describe("bankText", () => {
  it("reads a bank's capitals as a name, keeping small words and codes", () => {
    expect(bankText("PIX FEIRA DO BAIRRO")).toBe("Pix Feira do Bairro");
    expect(bankText("PIX RECEBIDO ANA")).toBe("Pix Recebido Ana");
    expect(bankText("PAG*LOJA 123 SÃO PAULO")).toBe("Pag*loja 123 São Paulo");
  });

  it("leaves text that already has lowercase as sent", () => {
    expect(bankText("Uber *Trip")).toBe("Uber *Trip");
  });
});

describe("merchantName", () => {
  it("drops the payment company and the bank's padding, as a bank app shows the store", () => {
    expect(merchantName("DL      *UberRides")).toBe("UberRides");
    expect(merchantName("MP*MERCADOLIVRE")).toBe("MERCADOLIVRE");
    expect(merchantName("PAYPAL *NETFLIX")).toBe("NETFLIX");
    // A store's own name before the star stays: only payment companies go.
    expect(merchantName("UBER  *TRIP")).toBe("UBER *TRIP");
    expect(merchantName("DL *")).toBe("DL *");
  });

  it("reads a parcel's store the same way", () => {
    expect(bankLineName({ description: "PG *LOJA DO ZE PARC 02/06", installment: 2 })).toBe(
      "Loja do Ze",
    );
  });
});
