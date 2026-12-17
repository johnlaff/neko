import { describe, expect, it } from "vitest";
import { DIFF_COLOR, diffImages, focusRows, type Raw } from "../src/compare.ts";

const blank = (width: number, height: number, gray = 250): Raw => ({
  data: new Uint8Array(width * height * 4).map((_, i) => (i % 4 === 3 ? 255 : gray)),
  width,
  height,
});

const paint = (img: Raw, x: number, y: number, rgb: [number, number, number]) => {
  img.data.set([...rgb, 255], (y * img.width + x) * 4);
  return img;
};

describe("diffImages", () => {
  it("finds nothing in equal pictures", () => {
    const d = diffImages(blank(20, 10), blank(20, 10));
    expect(d.pixels).toBe(0);
    expect(d.box).toBeNull();
  });

  it("boxes the pixels that changed and paints them in the diff color", () => {
    const after = paint(paint(blank(20, 10), 3, 2, [0, 0, 0]), 12, 7, [0, 0, 0]);
    const d = diffImages(blank(20, 10), after);
    expect(d.pixels).toBe(2);
    expect(d.box).toEqual({ x: 3, y: 2, width: 10, height: 6 });
    const i = (2 * 20 + 3) * 4;
    expect([...d.image.data.subarray(i, i + 3)]).toEqual(DIFF_COLOR);
  });

  it("counts a subtle color change, such as a slightly darker gray", () => {
    const d = diffImages(blank(8, 8, 120), blank(8, 8, 116));
    expect(d.pixels).toBe(64);
  });

  it("counts the strip a page grew by", () => {
    const d = diffImages(blank(10, 10), blank(10, 14));
    expect(d.image.height).toBe(14);
    expect(d.box).toEqual({ x: 0, y: 10, width: 10, height: 4 });
    expect(d.share).toBeCloseTo(40 / 140);
  });
});

describe("focusRows", () => {
  it("keeps a screen that is not tall whole", () => {
    expect(focusRows({ x: 0, y: 900, width: 10, height: 10 }, 1000, 1500)).toEqual({
      top: 0,
      height: 1500,
    });
  });

  it("cuts a tall page around the change, half a width above and below", () => {
    expect(focusRows({ x: 0, y: 3000, width: 10, height: 100 }, 1000, 6000)).toEqual({
      top: 2500,
      height: 1100,
    });
  });

  it("stops at the page's edges", () => {
    expect(focusRows({ x: 0, y: 5900, width: 10, height: 100 }, 1000, 6000)).toEqual({
      top: 5400,
      height: 600,
    });
  });
});
