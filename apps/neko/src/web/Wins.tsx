import type { Win } from "@neko/engine";
import { useState } from "react";
import type { StoryBar } from "../shared/types.ts";
import { winShareText, winText } from "../shared/wins.ts";
import { capitalize, monthName } from "./format.ts";

/**
 * A closed month's wins and a share button that turns them into a
 * picture (4:5, the size feeds and chats crop to). The picture carries the wins only, never an
 * amount: what is shared is the achievement, not the finances.
 */
export function Wins({
  wins,
  year,
  month,
  className,
}: {
  wins: readonly Win[];
  year: number;
  month: number;
  className?: string | undefined;
}) {
  if (wins.length === 0) return null;
  const title = `${capitalize(monthName(month))} de ${year}`;
  return (
    <div className={className ? `recap-wins ${className}` : "recap-wins"}>
      <ul aria-label="Conquistas do mês">
        {wins.map((w) => (
          <li key={w.kind}>{winText(w)}</li>
        ))}
      </ul>
      <ShareButton
        title={`${title} fechou`}
        lines={wins.map(winShareText)}
        label={`Compartilhar as conquistas de ${title.toLowerCase()}`}
      />
    </div>
  );
}

/** Shares an achievement's picture; one share at a time, and a label that names what it shares. */
export function ShareButton({
  title,
  lines,
  label,
}: {
  title: string;
  lines: readonly string[];
  label: string;
}) {
  const [busy, setBusy] = useState(false);
  const share = async () => {
    setBusy(true);
    try {
      await shareCard(title, lines);
    } catch (e) {
      // Drawing failed: nothing to share, and the page keeps working.
      console.warn("share card", e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      className="ghost small win-share"
      disabled={busy}
      aria-label={label}
      onClick={share}
    >
      Compartilhar
    </button>
  );
}

const W = 1080;
const H = 1350;

const wrap = (ctx: CanvasRenderingContext2D, text: string, width: number) => {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
};

/** The brand mark (BrandMark.tsx) in its 80×52 box, drawn at `x, y` with the given width. */
const drawMark = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number) => {
  const k = width / 80;
  ctx.save();
  ctx.translate(x - 14 * k, y - 31 * k);
  ctx.scale(k, k);
  ctx.strokeStyle = "#1c1a17";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(new Path2D("M18 78H30L35 37L48 50H58L71 37L76 66H90"));
  ctx.fillStyle = "#2a6b47";
  for (const cx of [46.5, 59.5]) {
    ctx.beginPath();
    ctx.ellipse(cx, 61.5, 2.4, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
};

/** What a picture says: a heading, its lines and, under them, a figure of bars with no values. */
export interface Picture {
  readonly title: string;
  readonly lines: readonly string[];
  /** A sentence under them, smaller. */
  readonly note?: string | undefined;
  readonly bars?: readonly StoryBar[] | undefined;
}

const BARS_H = 300;

/** Twelve bars, the largest in the brand's green; one below zero hangs under the others' line. */
const drawBars = (ctx: CanvasRenderingContext2D, bars: readonly StoryBar[], y: number) => {
  const values = bars.map((b) => b.value ?? 0);
  const top = Math.max(0, ...values);
  const k = BARS_H / (top - Math.min(0, ...values) || 1);
  const step = (W - 240) / bars.length;
  const width = step * 0.62;
  bars.forEach((b, i) => {
    const v = b.value ?? 0;
    const h = Math.max(6, Math.abs(v) * k);
    const x = 120 + i * step + (step - width) / 2;
    ctx.fillStyle = b.lit ? "#2a6b47" : "#8a8478";
    ctx.beginPath();
    ctx.roundRect(x, v < 0 ? y + top * k : y + top * k - h, width, h, 12);
    ctx.fill();
    ctx.fillStyle = b.lit ? "#1c1a17" : "#57534e";
    ctx.fillText(b.label, x + width / 2, y + BARS_H + 48);
  });
};

/** Draws the picture, 4:5, on a canvas. */
export const drawPicture = async (
  canvas: HTMLCanvasElement,
  { title, lines, note = "", bars = [] }: Picture,
) => {
  await document.fonts.ready;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  const font =
    getComputedStyle(document.documentElement).getPropertyValue("--sans") || "sans-serif";
  ctx.fillStyle = "#f6f5f1";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.font = `600 56px ${font}`;
  const rows = lines.flatMap((l, i) => [...(i > 0 ? [""] : []), ...wrap(ctx, l, W - 160)]);
  const rowsH = rows.reduce((h, r) => h + (r ? 68 : 28), 0);
  ctx.font = `400 40px ${font}`;
  const noteRows = note ? wrap(ctx, note, W - 200) : [];
  const noteH = noteRows.length > 0 ? 12 + noteRows.length * 54 : 0;
  const figureH = bars.length > 0 ? 60 + BARS_H + 48 : 0;
  // Mark, title, lines and figure as one block above the footer.
  const markW = 200;
  const markH = (markW * 52) / 80;
  let y = Math.max(60, (H - 140 - (markH + 80 + 44 + 90 + rowsH + noteH + figureH)) / 2);
  drawMark(ctx, (W - markW) / 2, y, markW);
  y += markH + 80 + 44;
  ctx.fillStyle = "#57534e";
  ctx.font = `500 44px ${font}`;
  ctx.fillText(title, W / 2, y);
  y += 90;
  ctx.font = `600 56px ${font}`;
  ctx.fillStyle = "#1c1a17";
  for (const r of rows) {
    if (r) ctx.fillText(r, W / 2, y);
    y += r ? 68 : 28;
  }
  if (noteRows.length > 0) {
    ctx.fillStyle = "#57534e";
    ctx.font = `400 40px ${font}`;
    y += 12;
    for (const r of noteRows) {
      ctx.fillText(r, W / 2, y);
      y += 54;
    }
  }
  if (bars.length > 0) {
    ctx.font = `500 32px ${font}`;
    drawBars(ctx, bars, y);
  }
  ctx.fillStyle = "#57534e";
  ctx.font = `500 36px ${font}`;
  ctx.fillText("Neko · direto da minha planilha", W / 2, H - 80);
};

/** Shares a picture already drawn where the browser can (phones), else downloads it. */
export const sharePicture = async (canvas: HTMLCanvasElement, title: string) => {
  const blob = await new Promise<Blob>((ok, fail) =>
    canvas.toBlob((b) => (b ? ok(b) : fail(new Error("png"))), "image/png"),
  );
  const file = new File([blob], "neko-conquista.png", { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return;
    } catch (e) {
      // Closing the share sheet is not an error; anything else (the tap went stale while the
      // picture was drawn, say) falls back to the download below.
      if (e instanceof DOMException && e.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** The brand mark, a heading and the lines, never an amount. */
export const shareCard = async (title: string, lines: readonly string[]) => {
  const canvas = document.createElement("canvas");
  await drawPicture(canvas, { title, lines });
  await sharePicture(canvas, title);
};
