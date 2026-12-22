// Frames the app's own screens into the Play listing pictures, in this folder, and the ones the
// site's install card and the repository's README share with it:
//   cd apps/android && ./gradlew testDebugUnitTest --rerun -Proborazzi.test.record=true
//   node apps/android/store/montar.mjs
// The screens come from StoreShotsTest, ScreenshotTest and WidgetShotTest (app/screenshots).
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const { chromium } = createRequire(here("../../neko/package.json"))("@playwright/test");
const data = (path, type) => `data:${type};base64,${readFileSync(here(path)).toString("base64")}`;
const screen = (name) => data(`../app/screenshots/${name}.png`, "image/png");

/** Pictures are laid out at 405 by 720 and drawn at 1080 by 1920. */
const PHONE = { width: 405, height: 720, scale: 1080 / 405 };
const WIDE = { width: 1024, height: 500, scale: 1 };
/** The app's screens are 412 wide; in a picture they are 312. */
const SCREEN = 312;
const APP = 412;

const TONES = {
  good: { glow: "rgba(42,150,98,.55)", word: "#7fe0a8" },
  attention: { glow: "rgba(176,118,34,.5)", word: "#f0c47a" },
  bill: { glow: "rgba(47,107,216,.45)", word: "#9cc2ff" },
};

/** The app's screen with no phone around it, cut `height` down (in the app's own dp). */
const framed = (inner, height, width = SCREEN) => {
  const k = width / APP;
  return `<div class="screen" style="width:${width}px;height:${Math.round(height * k)}px">
    <div style="width:${APP}px;transform:scale(${k});transform-origin:0 0">${inner}</div></div>`;
};
const app = (name) => `<img src="${screen(name)}" style="width:${APP}px">`;

/** The launcher rounds a widget's corners itself. */
const widget = (name, x, y, w) =>
  `<img src="${screen(`widget/${name}`)}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;border-radius:24px">`;
const home = `<div class="home">${widget("grande-verde-dark", 31, 60, 350)}${widget("pequeno-verde-dark", 31, 243, 163)}${widget("pequeno-coral-dark", 218, 243, 163)}</div>`;

const picture = ({ title, line, tone, inner, height = 915 }) => `
  <main style="background:radial-gradient(95% 60% at 50% 105%,${TONES[tone].glow} 0%,transparent 70%),#100e0c">
    <header>
      <h1>${title.replace("[", `<em style="color:${TONES[tone].word}">`).replace("]", "</em>")}</h1>
      <p>${line}</p>
    </header>
    <div style="position:absolute;left:${(PHONE.width - SCREEN) / 2}px;top:176px">${framed(inner, height)}</div>
  </main>`;

/** Where the coloured top of Hoje ends. */
const TOP = 313;
const wide = `
  <main style="background:radial-gradient(70% 95% at 8% 0%,#2f9564 0%,transparent 62%),radial-gradient(55% 80% at 100% 100%,#1b7a68 0%,transparent 60%),linear-gradient(135deg,#185c3d 0%,#10402c 100%)">
    <div class="words">
      <h1>Quanto ainda cabe no mês</h1>
      <p>Sua planilha, lida todo dia.</p>
    </div>
    <div style="position:absolute;left:546px;top:${(WIDE.height - (TOP * 340) / APP) / 2}px;transform:rotate(-4deg)">${framed(app("store/hoje-topo"), TOP, 340)}</div>
  </main>`;

const PICTURES = {
  "phone-1-hoje": picture({
    title: "Quanto ainda [cabe] no mês",
    line: "O Neko lê sua planilha do Google todo dia.",
    tone: "good",
    inner: app("store/hoje"),
    height: 714,
  }),
  "phone-2-dia-fechado": picture({
    title: "Planilha em [dia] com um toque",
    line: "O banco mostra o que falta.<br>Nada entra sem você.",
    tone: "good",
    inner: app("store/dia-fechado"),
  }),
  "phone-3-mia": picture({
    title: "Pergunte se a compra [cabe]",
    line: "A Mia responde só com os números da sua planilha.",
    tone: "attention",
    inner: app("mia2-aperta-dark"),
  }),
  "phone-4-faturas": picture({
    title: "Cada fatura antes de [fechar]",
    line: "Todas juntas, com o total que sai da conta.",
    tone: "bill",
    inner: app("store/faturas"),
    height: 647,
  }),
  "phone-5-virar-o-mes": picture({
    title: "O mês fechado, sem fazer [conta]",
    line: "O que entrou, saiu, sobrou e foi guardado.",
    tone: "good",
    inner: app("store/virar-o-mes"),
  }),
  "phone-6-widgets": picture({
    title: "Quanto cabe<br>na tela [inicial]",
    line: "Verde quando cabe, coral quando passou.",
    tone: "good",
    inner: home,
  }),
  "feature-graphic": wide,
};

const STYLE = `
  @font-face { font-family: Geist; font-weight: 100 900; src: url(${data("../app/src/main/res/font/geist.ttf", "font/ttf")}) }
  * { box-sizing: border-box; margin: 0 }
  body { font-family: Geist; color: #f7f5f0; -webkit-font-smoothing: antialiased }
  main { position: relative; width: 100vw; height: 100vh; overflow: hidden }
  img { display: block }
  header { padding: 46px 30px 0; text-align: center }
  h1 { font-size: 32px; line-height: 1.08; font-weight: 600; letter-spacing: -.03em; text-wrap: balance }
  em { font-style: normal }
  header p { margin-top: 12px; font-size: 15.5px; line-height: 1.35; color: #c4bdb2; text-wrap: balance }
  .screen { border-radius: 34px; overflow: hidden; box-shadow: 0 0 0 1px rgba(255,255,255,.16), 0 34px 70px rgba(0,0,0,.55) }
  .home { position: relative; height: 915px; background: linear-gradient(180deg, #4b5568 0%, #2b3040 55%, #1a1f29 100%) }
  .words { position: absolute; left: 124px; top: 0; bottom: 0; width: 370px; display: flex; flex-direction: column; justify-content: center }
  .words h1 { color: #fff; font-size: 56px; line-height: 1.02; letter-spacing: -.04em }
  .words p { margin-top: 18px; font-size: 21px; line-height: 1.35; color: rgba(255,255,255,.88) }`;

const browser = await chromium.launch();
for (const [name, body] of Object.entries(PICTURES)) {
  const { width, height, scale } = name.startsWith("phone") ? PHONE : WIDE;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.setContent(`<!doctype html><html lang="pt-BR"><style>${STYLE}</style>${body}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: here(`${name}.png`) });
  await page.close();
}

/** Three of them again: the site's install card (manifest.webmanifest) and the README's strip. */
const SHARED = { "1-hoje": "1-hoje", "4-faturas": "2-faturas", "5-virar-o-mes": "3-virar-o-mes" };
for (const [from, to] of Object.entries(SHARED))
  copyFileSync(here(`phone-${from}.png`), here(`../../neko/public/screenshots/phone-${to}.png`));

const page = await browser.newPage();
const strip = await page.evaluate(async (sources) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 1902, height: 1127 });
  const pen = canvas.getContext("2d");
  pen.imageSmoothingQuality = "high";
  for (const [i, src] of sources.entries()) {
    const img = Object.assign(new Image(), { src });
    await img.decode();
    pen.drawImage(img, i * 634, 0, 634, 1127);
  }
  return canvas.toDataURL("image/webp", 0.9).split(",")[1];
}, Object.keys(SHARED).map((n) => data(`phone-${n}.png`, "image/png")));
writeFileSync(here("../../../docs/img/screens.webp"), Buffer.from(strip, "base64"));
await browser.close();
