import { resolve } from "node:path";
import { defineConfig, devices, type Project } from "@playwright/test";

/**
 * Pictures of each screen for the PR's visual diff (.github/workflows/visual.yml): the same
 * screens, data and clock on the PR's build ("depois") and, when VISUAL_BASE points at a checkout
 * of the base branch already built, on that one too ("antes"). Run alone, it draws only "depois".
 */
const base = process.env.VISUAL_BASE;
const sides = [
  { side: "depois", port: 4173, cwd: import.meta.dirname },
  ...(base ? [{ side: "antes", port: 4174, cwd: resolve(base, "apps/neko") }] : []),
];
const sizes = [
  { size: "celular", use: devices["Pixel 7"] },
  { size: "mesa", use: { viewport: { width: 1440, height: 900 } } },
];
const schemes = [
  { scheme: "claro", colorScheme: "light" },
  { scheme: "escuro", colorScheme: "dark" },
] as const;

const projects: Project[] = sides.flatMap(({ side, port }) =>
  sizes.flatMap(({ size, use }) =>
    schemes.map(({ scheme, colorScheme }) => ({
      name: `${side}-${size}-${scheme}`,
      metadata: { side, variant: `${size}-${scheme}` },
      use: { ...use, baseURL: `http://localhost:${port}`, colorScheme },
    })),
  ),
);

export default defineConfig({
  testDir: "e2e",
  testMatch: "visual.spec.ts",
  fullyParallel: true,
  reporter: process.env.CI ? "github" : "list",
  use: {
    // A tap on something the base branch does not have gives up well before the test does, so the
    // state shows up as new instead of failing (visual.spec.ts).
    actionTimeout: 10_000,
    serviceWorkers: "block",
    reducedMotion: "reduce",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  projects,
  webServer: sides.map(({ port, cwd }) => ({
    command: `pnpm exec vite preview --port ${port} --strictPort`,
    cwd,
    port,
  })),
});
