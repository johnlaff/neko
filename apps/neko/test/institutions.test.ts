import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  INSTITUTIONS,
  institutionOf,
  NEUTRAL_PAINT,
  needsName,
} from "../src/shared/institutions.ts";
import { BANK_MARKS } from "../src/web/bankMarks.ts";

/** Card names as people write them in the sheet, and the bank each one is. */
const CASES: Record<string, string | null> = {
  Itaú: "itau",
  "Itaucard Platinum": "itau",
  "Mercado Pago": "mercadopago",
  Nubank: "nubank",
  "Nu Ultravioleta": "nubank",
  Inter: "inter",
  "Banco Inter": "inter",
  Bradesco: "bradesco",
  "Bradesco Elo": "bradesco",
  // Issued by Bradescard, and still Amazon's card.
  "Amazon Bradescard": "amazon",
  Amazon: "amazon",
  "BB Ourocard": "bancodobrasil",
  "C6 Carbon": "c6bank",
  XP: "xp",
  // Whole words only: these merely contain a bank's short name.
  Internet: null,
  Nuvem: null,
  "Cartão Azul": null,
  "": null,
};

describe("institutionOf", () => {
  it.each(Object.entries(CASES))("%s → %s", (name, slug) => {
    expect(institutionOf(name)?.slug ?? null).toBe(slug);
  });

  it("has a mark for every bank", () => {
    for (const i of INSTITUTIONS) expect(BANK_MARKS[i.slug]?.d).toMatch(/^M/);
  });
});

/** WCAG contrast between two hex colours. */
const contrast = (a: string, b: string) => {
  const luminance = (hex: string) => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [x = 0, y = 0] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

describe("each bank's colours", () => {
  const paints = [
    ...INSTITUTIONS.map((i) => [i.slug, i.paint] as const),
    ["neutra", NEUTRAL_PAINT] as const,
  ];

  it.each(paints)("%s: white words on its card hold 4.5:1", (_, paint) => {
    for (const stop of paint.card) expect(contrast("#ffffff", stop)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(paints)("%s: its bars hold 3:1 on a panel, the picked one more", (_, paint) => {
    for (const [mode, panel] of [
      ["dark", "#171513"],
      ["light", "#ffffff"],
    ] as const) {
      const [past, picked] = paint.bar[mode].map((c) => contrast(c, panel)) as [number, number];
      expect(past).toBeGreaterThanOrEqual(3);
      expect(picked).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("needsName", () => {
  it("leaves the name out where the bank's mark already says it", () => {
    expect(["Nubank", "Itaú", "BB"].map(needsName)).toEqual([false, false, false]);
    expect(["Nubank Ana", "Itaucard Platinum", "Cartão Azul"].map(needsName)).toEqual([
      true,
      true,
      true,
    ]);
  });
});

/**
 * The Android app matches card names on its own (ui/Institutions.kt); it reads these cases in its
 * unit tests so both sides pick the same bank. UPDATE_CONTRACT=1 rewrites the file.
 */
describe("android contract", () => {
  it("matches the bank table and the cases", () => {
    const path = join(
      import.meta.dirname,
      "../../android/app/src/test/resources/institutions.json",
    );
    const contract = {
      institutions: INSTITUTIONS.map(({ slug, words, bg, fg, paint }) => ({
        slug,
        words,
        bg,
        fg,
        paint,
      })),
      neutral: NEUTRAL_PAINT,
      cases: CASES,
      named: Object.fromEntries(Object.keys(CASES).map((name) => [name, needsName(name)])),
    };
    if (process.env.UPDATE_CONTRACT) writeFileSync(path, `${JSON.stringify(contract, null, 2)}\n`);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(contract);
  });
});
