import pixelmatch from "pixelmatch";

/** Pixels as RGBA bytes, 4 per pixel, row after row. */
export interface Raw {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PixelDiff {
  /** Pixels that look different to a person (anti-aliasing ignored). */
  pixels: number;
  /** Share of the picture that changed, from 0 to 1. */
  share: number;
  /** Smallest rectangle holding every changed pixel; null when nothing changed. */
  box: Box | null;
  /** The "after" picture faded, with the changed pixels in DIFF_COLOR. */
  image: Raw;
}

export const DIFF_COLOR: [number, number, number] = [230, 0, 60];

/** Places a picture on a transparent canvas of the given size, at the top left. */
const pad = (img: Raw, width: number, height: number): Uint8Array => {
  if (img.width === width && img.height === height) return img.data;
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < img.height; y++)
    out.set(img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4), y * width * 4);
  return out;
};

/**
 * Compares two screenshots the way a reviewer would: a page that grew or shrank counts the
 * strip only one side has as changed, and anti-aliasing noise does not count.
 */
export const diffImages = (before: Raw, after: Raw): PixelDiff => {
  const width = Math.max(before.width, after.width);
  const height = Math.max(before.height, after.height);
  const out = new Uint8Array(width * height * 4);
  const pixels = pixelmatch(
    pad(before, width, height),
    pad(after, width, height),
    out,
    width,
    height,
    {
      // Both sides are drawn in the same run, so any color change is real: a slightly darker
      // text color must show up too.
      threshold: 0,
      alpha: 0.15,
      diffColor: DIFF_COLOR,
      // Anti-aliasing differences stay as faint as the unchanged pixels around them.
      aaColor: [235, 235, 235],
    },
  );
  let box: Box | null = null;
  if (pixels > 0) {
    let x0 = width;
    let y0 = height;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (
          out[i] !== DIFF_COLOR[0] ||
          out[i + 1] !== DIFF_COLOR[1] ||
          out[i + 2] !== DIFF_COLOR[2]
        )
          continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    if (x1 >= 0) box = { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  }
  return { pixels, share: pixels / (width * height), box, image: { data: out, width, height } };
};

/**
 * The rows worth showing of a tall page: the changed region with some page around it, so a
 * change near the bottom of a long screen is seen without scrolling the whole page.
 */
export const focusRows = (box: Box | null, width: number, height: number) => {
  if (!box || height <= width * 1.6) return { top: 0, height };
  const margin = Math.round(width * 0.5);
  const top = Math.max(0, box.y - margin);
  const bottom = Math.min(height, box.y + box.height + margin);
  return { top, height: bottom - top };
};
