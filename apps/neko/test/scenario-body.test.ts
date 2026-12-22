import { describe, expect, it } from "vitest";
import { ScenarioBody } from "../src/worker/scenario.ts";

describe("Simular's request", () => {
  it("takes what the Android app sends when nothing is changed yet", () => {
    // kotlinx.serialization leaves out fields at their default: ScenarioBody() is `{}`.
    expect(ScenarioBody.parse({})).toEqual({ changes: [] });
    expect(ScenarioBody.parse({ pace: "teto" })).toEqual({ pace: "teto", changes: [] });
  });

  it("takes a purchase with or without its card, and one on Pix", () => {
    const changes = [
      { kind: "compra", amount: 600_00, count: 3 },
      { kind: "compra", amount: 600_00, count: 3, card: "Cartão Azul" },
      { kind: "pix", amount: 600_00 },
    ];
    expect(ScenarioBody.parse({ changes })).toEqual({ changes });
  });

  it("still refuses what it cannot read", () => {
    expect(ScenarioBody.safeParse({ pace: "rapido" }).success).toBe(false);
    expect(
      ScenarioBody.safeParse({ changes: [{ kind: "compra", amount: 0, count: 1 }] }).success,
    ).toBe(false);
  });
});
