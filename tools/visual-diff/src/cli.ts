/**
 * The PR's visual diff (.github/workflows/visual.yml), from the screenshots drawn on both sides:
 *
 *   cli.ts comparar <antes> <depois> <saída> <commit-antes> <commit-depois> [--nota <texto>]...
 *     writes <saída>/artefato.md (the PR artifact), imagens/ (one Antes | Depois | Diferença
 *     picture per change), resultado.json and status.txt (one line for the commit status),
 *     and prints the run's summary.
 */
import { existsSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { diffImages, focusRows, type Raw } from "./compare.ts";
import { headline, type Item, renderArtifact, renderSummary, type Summary } from "./report.ts";

const pngs = async (dir: string): Promise<string[]> =>
  existsSync(dir)
    ? (await readdir(dir, { recursive: true }))
        .map((f) => f.split("\\").join("/"))
        .filter((f) => f.endsWith(".png"))
    : [];

const read = async (file: string): Promise<Raw> => {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};

const PANEL = 540;
const TITLE = 56;
const GAP = 16;

/** The pictures side by side, each under its title, cut to the given rows, as one PNG. */
const strip = async (panels: [string, Raw][], rows: { top: number; height: number }) => {
  const scaled = await Promise.all(
    panels.map(async ([text, img]) => {
      const top = Math.min(rows.top, img.height - 1);
      const height = Math.max(1, Math.min(rows.height, img.height - top));
      const width = Math.min(PANEL, img.width);
      const { data, info } = await sharp(img.data, {
        raw: { width: img.width, height: img.height, channels: 4 },
      })
        .extract({ left: 0, top, width: img.width, height })
        .resize({ width })
        .png()
        .toBuffer({ resolveWithObject: true });
      return { text, data, width: info.width, height: info.height };
    }),
  );
  const width = scaled.reduce((w, p) => w + p.width + GAP, GAP);
  const height = TITLE + Math.max(...scaled.map((p) => p.height)) + GAP;
  let left = GAP;
  const layers = scaled.flatMap((p) => {
    const at = left;
    left += p.width + GAP;
    const svg = `<svg width="${p.width}" height="${TITLE}" xmlns="http://www.w3.org/2000/svg"><text x="0" y="38" font-family="DejaVu Sans, sans-serif" font-size="26" font-weight="bold" fill="#1f1d1a">${p.text}</text></svg>`;
    return [
      { input: Buffer.from(svg), left: at, top: 0 },
      { input: p.data, left: at, top: TITLE },
    ];
  });
  return sharp({ create: { width, height, channels: 4, background: "#f4f1ec" } })
    .composite(layers)
    .png()
    .toBuffer();
};

const comparar = async (args: string[]) => {
  const notes: string[] = [];
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--nota") notes.push(args[++i] ?? "");
    else positional.push(args[i] ?? "");
  }
  const [antes, depois, saida, commitAntes, commitDepois] = positional;
  if (!antes || !depois || !saida || !commitAntes || !commitDepois)
    throw new Error("Uso: cli.ts comparar <antes> <depois> <saída> <commit-antes> <commit-depois>");

  const before = new Set(await pngs(antes));
  const after = new Set(await pngs(depois));
  const items: Item[] = [];
  let same = 0;
  await mkdir(join(saida, "imagens"), { recursive: true });

  for (const path of [...new Set([...before, ...after])].sort()) {
    const image = `imagens/${path
      .replace(/\.png$/, "")
      .split("/")
      .join("--")}.png`;
    if (!before.has(path) || !after.has(path)) {
      const status = after.has(path) ? "nova" : "saiu";
      const img = await read(join(status === "nova" ? depois : antes, path));
      const rows = { top: 0, height: Math.min(img.height, img.width * 3) };
      const text = status === "nova" ? "Depois (nova)" : "Antes (saiu)";
      await writeFile(join(saida, image), await strip([[text, img]], rows));
      items.push({ path, status, image });
      continue;
    }
    const [a, b] = await Promise.all([read(join(antes, path)), read(join(depois, path))]);
    const diff = diffImages(a, b);
    if (diff.pixels === 0) {
      same++;
      continue;
    }
    const rows = focusRows(diff.box, diff.image.width, diff.image.height);
    const panels: [string, Raw][] = [
      ["Antes", a],
      ["Depois", b],
      ["Diferença", diff.image],
    ];
    await writeFile(join(saida, image), await strip(panels, rows));
    items.push({ path, status: "mudou", share: diff.share, image });
  }

  const summary: Summary = {
    items,
    same,
    commits: { antes: commitAntes, depois: commitDepois },
    notes,
  };
  await writeFile(join(saida, "resultado.json"), `${JSON.stringify(summary, null, 2)}\n`);
  await writeFile(join(saida, "artefato.md"), renderArtifact(summary));
  await writeFile(join(saida, "status.txt"), `${headline(summary).slice(0, 140)}\n`);
  console.log(renderSummary(summary));
};

const [command, ...rest] = process.argv.slice(2);
if (command === "comparar") await comparar(rest);
else {
  console.error("Comando: comparar");
  process.exit(2);
}
