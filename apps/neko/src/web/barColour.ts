/**
 * The browser's own bar over the page (an installed app, Chrome on Android) in the colour of what
 * runs under it: a screen's top (StateTop.tsx) or a story over the whole screen (moments/Story.tsx).
 * The story comes first while it is open; the page's own colour is back when neither asks.
 */

type Layer = "top" | "story";

/** The midpoint of two #rrggbb colours (the ground's two glows); the first one if either is not hex. */
const between = (a: string, b: string) => {
  const x = /^#([0-9a-f]{6})$/i.exec(a.trim())?.[1];
  const y = /^#([0-9a-f]{6})$/i.exec(b.trim())?.[1];
  if (!x || !y) return a.trim();
  const at = (i: number) =>
    Math.round(
      (Number.parseInt(x.slice(i, i + 2), 16) + Number.parseInt(y.slice(i, i + 2), 16)) / 2,
    )
      .toString(16)
      .padStart(2, "0");
  return `#${at(0)}${at(2)}${at(4)}`;
};

/**
 * The colour along the top edge of a ground in this tone: its two glows meet there, the left one in
 * a corner and the right in the other. Read from the state's own tokens, not the ground's colours,
 * which may still be on their way.
 */
const edgeOf = (tone: string) => {
  const style = getComputedStyle(document.documentElement);
  return between(
    style.getPropertyValue(`--hero-${tone}-glow`),
    style.getPropertyValue(`--hero-${tone}-side`),
  );
};

const metas = () => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
let page: string[] | null = null;
const tones: Partial<Record<Layer, string>> = {};
/** From here the ground is a block of its own, away from the window's edge (34rem, styles.css). */
const bleeds = () => window.matchMedia("not all and (min-width: 34rem)").matches;

const paint = () => {
  const all = metas();
  page ??= all.map((m) => m.content);
  const tone = tones.story ?? tones.top;
  const colour = tone && bleeds() ? edgeOf(tone) : "";
  all.forEach((m, i) => {
    // Only the meta of the scheme in use takes it.
    const inUse = !m.media || window.matchMedia(m.media).matches;
    m.content = inUse && colour ? colour : (page?.[i] ?? m.content);
  });
};

/** Sets what a layer asks, or takes it back (null). */
export const barTone = (layer: Layer, tone: string | null) => {
  if (tone) tones[layer] = tone;
  else delete tones[layer];
  paint();
};

/** Painted again when the window passes that width or the system turns light or dark. */
if (typeof window !== "undefined")
  for (const q of ["not all and (min-width: 34rem)", "(prefers-color-scheme: dark)"])
    window.matchMedia(q).addEventListener("change", paint);
