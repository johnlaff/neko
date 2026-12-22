import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

/** The first reading, the answer, or the error in the answer's place. */
export type Stage = "reading" | "answer" | "error";

/** The midpoint of two #rrggbb colours (the top's two glows); the first one if either is not hex. */
const edgeColour = (a: string, b: string) => {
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

/** The top's height at the last answer, on a window this wide (see `heightKey`). */
const lastHeight = (key: string) => {
  try {
    const [width, height] = (localStorage.getItem(key) ?? "").split(":").map(Number);
    return width === window.innerWidth && height !== undefined && height > 0 ? height : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The top of a screen, painted in the colour of its state (DESIGN.md, "The top"). While it runs
 * under the browser's own bar (an installed app, Chrome on Android), the bar takes the top's
 * colour, as the Android app's status bar does; it gives the page's back once the top scrolls away,
 * the screen goes, or the window is wide enough for the top to be a block of its own (34rem,
 * styles.css). The colour is read again when the system turns light or dark. With a `strip` the top
 * never leaves the window's edge, so the bar keeps its colour.
 */
export const StateTop = ({
  tone,
  said = "",
  stage = "answer",
  heightKey,
  strip,
  children,
}: {
  /** The state's name in the tokens (`--hero-<tone>-*`): good, attention, negative or neutral. */
  tone: string;
  /** What the colour says, in words, spoken when it changes under the reader's eyes. */
  said?: string;
  stage?: Stage;
  /**
   * Where this device keeps the top's height at the last answer: the next visit's first reading
   * lands in the same room, whatever the state makes the answer say.
   */
  heightKey?: string;
  /**
   * The answer in one line, on a phone: once the top scrolls away it stays on the window's edge, in
   * the same colour. A picture of what the top already says, so a screen reader skips it. A tap
   * anywhere on it goes back up to the top, never through to a button hidden under it.
   */
  strip?: ReactNode;
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const strips = Boolean(strip);
  const [room] = useState(() =>
    stage === "reading" && heightKey ? lastHeight(heightKey) : undefined,
  );
  // Kept while nothing in it is open, so the next first reading takes the answer's own height.
  useEffect(() => {
    const el = ref.current;
    if (!heightKey || stage !== "answer" || !el || el.querySelector("details[open]")) return;
    try {
      localStorage.setItem(heightKey, `${window.innerWidth}:${el.getBoundingClientRect().height}`);
    } catch {
      // Private mode: the first reading keeps the shapes' own height.
    }
  });
  // A change of colour under the reader's eyes (a launch, an undo, a new reading) is said aloud;
  // the first colour, as the reading lands, is not: the head already says the sheet was read. A
  // month with nothing to say (neutral) is a colour like the others, so the one after it is news.
  // Once the words change (another amount, values hidden, a reading that failed) the news is old: it
  // goes, so nobody finds there an amount the screen no longer shows.
  const [news, setNews] = useState("");
  const shown = stage === "answer" ? tone : null;
  const was = useRef(shown);
  useLayoutEffect(() => {
    setNews(shown !== was.current && was.current !== null ? said : "");
    was.current = shown;
  }, [shown, said]);
  // The colour travels only from one already shown: the first lands at once with its numbers.
  // Its style is taken before the top may travel, so the browser never sees the two together.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || tone === "neutral" || "settled" in el.dataset) return;
    getComputedStyle(el).getPropertyValue("--wash-glow");
    el.dataset.settled = "";
  }, [tone]);
  useEffect(() => {
    const el = ref.current;
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    if (!el || metas.length === 0 || !("IntersectionObserver" in window)) return;
    const before = metas.map((m) => m.content);
    const bleeds = window.matchMedia("not all and (min-width: 34rem)");
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    let under = false;
    const apply = () => {
      // The colour along the top's edge: its two glows meet there, the left one in a corner and
      // the right in the other. Only the meta of the scheme in use takes it.
      // Read from the state's own tokens, not the top's colours, which may still be on their way.
      const style = getComputedStyle(el);
      const colour = tone
        ? edgeColour(
            style.getPropertyValue(`--hero-${tone}-glow`),
            style.getPropertyValue(`--hero-${tone}-side`),
          )
        : "";
      metas.forEach((m, i) => {
        const inUse = !m.media || window.matchMedia(m.media).matches;
        m.content =
          (under || strips) && bleeds.matches && inUse && colour
            ? colour
            : (before[i] ?? m.content);
      });
    };
    // A line along the window's top edge: the top is under the bar while it crosses it.
    const watch = new IntersectionObserver(
      (seen) => {
        under = seen.at(-1)?.isIntersecting ?? false;
        apply();
      },
      { rootMargin: "0px 0px -99% 0px" },
    );
    watch.observe(el);
    bleeds.addEventListener("change", apply);
    scheme.addEventListener("change", apply);
    return () => {
      watch.disconnect();
      bleeds.removeEventListener("change", apply);
      scheme.removeEventListener("change", apply);
      under = false;
      apply();
    };
  }, [tone, strips]);
  // What the keyboard reaches going back up, or an address opens (#para-lancar), stops under the
  // strip, however tall its text, never behind it. Its height is 0 where it is not drawn
  // (styles.css). Measured before any effect scrolls the page, and again when it changes.
  useLayoutEffect(() => {
    const line = stripRef.current;
    if (!strips || !line) return;
    const page = document.documentElement;
    const clear = () => {
      page.style.scrollPaddingTop = line.offsetHeight > 0 ? `${line.offsetHeight + 8}px` : "";
    };
    clear();
    const sized = new ResizeObserver(clear);
    sized.observe(line);
    return () => {
      sized.disconnect();
      page.style.scrollPaddingTop = "";
    };
  }, [strips]);
  // The strip takes over where the top's own round edge would pass it, so one becomes the other.
  useEffect(() => {
    const el = ref.current;
    const line = stripRef.current;
    if (!strips || !el || !line || !("IntersectionObserver" in window)) return;
    const up = () => {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
    };
    line.addEventListener("click", up);
    let watch: IntersectionObserver | undefined;
    // Its height follows the text size and the window.
    const sized = new ResizeObserver(() => {
      watch?.disconnect();
      watch = new IntersectionObserver(
        // The last of what it saw: a resize and a scroll in one frame come together.
        (seen) => line.toggleAttribute("data-on", seen.at(-1)?.isIntersecting === false),
        { rootMargin: `${-line.offsetHeight}px 0px 100% 0px` },
      );
      watch.observe(el);
    });
    sized.observe(line);
    return () => {
      line.removeEventListener("click", up);
      sized.disconnect();
      watch?.disconnect();
    };
  }, [strips]);
  return (
    <div
      ref={ref}
      className="state-top"
      data-tone={tone}
      // Shorter answers too (no ceiling yet): its height, the shapes past it cut.
      style={stage === "reading" && room ? { height: room, overflow: "clip" } : undefined}
    >
      {children}
      {strip && (
        <div ref={stripRef} className="top-strip" aria-hidden="true">
          {strip}
        </div>
      )}
      <p className="sr-only" role="status">
        {news}
      </p>
    </div>
  );
};
