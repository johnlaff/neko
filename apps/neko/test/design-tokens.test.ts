import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// DESIGN.md's tokens are the normative values; the web and Android each keep their own copy
// (styles.css, Theme.kt, Motion.kt). This keeps the three from drifting apart.
const root = join(__dirname, "../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const design = read("DESIGN.md");
const css = read("apps/neko/src/web/styles.css");
const kotlin = read("apps/android/app/src/main/kotlin/dev/johnlaff/neko/ui/Theme.kt");
const motionKt = read("apps/android/app/src/main/kotlin/dev/johnlaff/neko/ui/Motion.kt");

/** The `key: "value"` lines of one two-space-indented group under `colors:` in the front matter. */
const colorGroup = (mode: "dark" | "light") => {
  const front = design.split("\n---\n")[0] ?? "";
  const block = front.split(`\n  ${mode}:\n`)[1]?.split(/\n {0,2}\S/)[0] ?? "";
  return Object.fromEntries(
    [...block.matchAll(/^ {4}([\w-]+): "(#[0-9a-f]{6})"$/gm)].map((m) => [m[1], m[2]]),
  );
};

/** Token name → the site's custom property. */
const CSS_VAR: Record<string, string> = {
  primary: "--text",
  page: "--bg",
  surface: "--surface",
  "surface-2": "--surface-2",
  border: "--border",
  "border-input": "--border-input",
  muted: "--muted",
  faint: "--faint",
  good: "--accent",
  attention: "--warn",
  negative: "--neg",
  "mia-eyes": "--mia",
  "series-1": "--series-1",
  "series-2": "--series-2",
  "series-3": "--series-3",
};

/** Token name → the Android Ledger field (series are one list, in order). */
const LEDGER: Record<string, string> = {
  primary: "text",
  page: "bg",
  surface: "surface",
  "surface-2": "surface2",
  border: "border",
  "border-input": "borderInput",
  muted: "muted",
  faint: "faint",
  good: "accent",
  attention: "warn",
  negative: "neg",
  "mia-eyes": "mia",
};

const cssBlock = (mode: "dark" | "light") =>
  mode === "dark"
    ? (css.split(":root {")[1]?.split("\n}")[0] ?? "")
    : (css.split("@media (prefers-color-scheme: light) {\n  :root {")[1]?.split("\n  }")[0] ?? "");

const ledgerBlock = (mode: "dark" | "light") =>
  kotlin
    .split(mode === "dark" ? "DarkLedger = Ledger(" : "LightLedger = Ledger(")[1]
    ?.split("\n)")[0] ?? "";

describe("DESIGN.md tokens", () => {
  for (const mode of ["dark", "light"] as const) {
    const tokens = colorGroup(mode);

    it(`lists every ${mode} colour`, () => {
      expect(Object.keys(tokens).sort()).toEqual(Object.keys(CSS_VAR).sort());
    });

    it(`match the site's ${mode} theme`, () => {
      const block = cssBlock(mode);
      for (const [name, hex] of Object.entries(tokens)) {
        const v = block.match(new RegExp(`\\n\\s*${CSS_VAR[name]}: (#[0-9a-f]{6});`))?.[1];
        expect(v, `${name} (${CSS_VAR[name]})`).toBe(hex);
      }
    });

    it(`match Android's ${mode} Ledger`, () => {
      const block = ledgerBlock(mode);
      const argb = (hex: string) => `Color(0xFF${hex.slice(1).toUpperCase()})`;
      for (const [name, field] of Object.entries(LEDGER)) {
        expect(block, `${name} (${field})`).toContain(`${field} = ${argb(tokens[name] ?? "")}`);
      }
      const series = [1, 2, 3].map((n) => argb(tokens[`series-${n}`] ?? "")).join(", ");
      expect(block).toContain(`series = listOf(${series})`);
    });
  }

  it("motion matches styles.css and Motion.kt", () => {
    const motion = (name: string) =>
      design.match(
        new RegExp(
          `\\n  ${name}:\\n    duration: (\\d+)ms\\n    timingFunction: (cubic-bezier\\([^)]+\\))`,
        ),
      );
    for (const [name, ms, kt] of [
      ["change", "--t-change", "CHANGE_MS"],
      ["enter", "--t-enter", "ENTER_MS"],
      ["exit", "--t-exit", "EXIT_MS"],
    ] as const) {
      const m = motion(name);
      expect(m, name).not.toBeNull();
      expect(css).toContain(`${ms}: ${m?.[1]}ms;`);
      expect(css).toContain(`--ease-${name}: ${m?.[2]};`);
      expect(motionKt).toContain(`const val ${kt} = ${m?.[1]}`);
    }
    expect(motionKt).toContain(`const val MORPH_MS = ${motion("replot")?.[1]}`);
  });
});
