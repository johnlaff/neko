import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Story as StoryData, StoryPage } from "../../shared/types.ts";
import { barTone } from "../barColour.ts";
import { hideMoneyIn, moneyParts } from "../format.ts";
import { IconClose, IconShare } from "../icons.tsx";
import { useValuesHidden } from "../privacy.ts";
import { useMedia } from "../useMedia.ts";
import { ShareSheet } from "./ShareSheet.tsx";
import { StoryFigure } from "./StoryFigure.tsx";

/**
 * A moment on the whole screen (specs/009-momentos), one fact a page, on the ground of its state.
 * Nothing moves by itself: the button, the screen's sides, a swipe and the arrow keys turn the pages,
 * and only the × and the last button leave. The native dialog keeps the focus inside and Esc closes it.
 */

/** The side of the page that goes back; the opposite one goes on. */
const SIDE = 1 / 3;
/** A finger dragged sideways this far turns the page. */
const SWIPE_PX = 48;
/** Its exit (--t-exit). */
const EXIT_MS = 200;

/** The story with every amount in it hidden: titles, figures, labels and what is only heard. */
const hidden = (story: StoryData): StoryData => JSON.parse(hideMoneyIn(JSON.stringify(story)));

/** A sentence with its amounts in bold. */
const Rich = ({ text }: { text: string }) => (
  <p>
    {moneyParts(text).map((p, i) =>
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed sentence
      p.money ? <strong key={i}>{p.text}</strong> : p.text,
    )}
  </p>
);

const Page = ({ page }: { page: StoryPage }) => (
  <>
    <div className="story-says">
      <p className="story-kicker">{page.kicker}</p>
      <h2 tabIndex={-1}>{page.title}</h2>
      {page.text && <Rich text={page.text} />}
    </div>
    {page.figure && <StoryFigure f={page.figure} />}
    {page.rows.length > 0 && (
      <dl className="story-box story-rows">
        {page.rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
    )}
  </>
);

export const Story = ({ story, onClose }: { story: StoryData; onClose: () => void }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(0);
  // Which way the page came, for its slide; none on the first.
  const [way, setWay] = useState<"on" | "back" | null>(null);
  const [sharing, setSharing] = useState(false);
  const shown = useValuesHidden() ? hidden(story) : story;
  const keys = useMedia("(hover: hover) and (pointer: fine)");
  const last = story.pages.length - 1;
  const page = shown.pages[at];
  // What is shared has its own switch for the amounts (ShareSheet).
  const shared = story.pages[at];
  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  // The keyboard and a screen reader follow the page: its title is read as it comes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: each page takes the focus once
  useLayoutEffect(() => {
    const body = ref.current?.querySelector(".story-body");
    // In a short window the body scrolls, page and buttons together, and stays from page to page.
    body?.scrollTo({ top: 0 });
    body?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [at]);
  useEffect(() => {
    barTone("story", story.tone);
    return () => barTone("story", null);
  }, [story.tone]);
  // Out in 200 ms (--t-exit), the page behind back with it; at once without motion.
  const leaving = useRef(false);
  const leave = () => {
    const d = ref.current;
    if (leaving.current) return;
    leaving.current = true;
    if (!d || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return onClose();
    d.dataset.leaving = "";
    // Whatever the browser does with the transition, the story ends.
    setTimeout(onClose, EXIT_MS);
  };
  const turn = (by: 1 | -1) => {
    const to = at + by;
    if (to < 0 || to > last) return;
    setWay(by > 0 ? "on" : "back");
    setAt(to);
  };
  const finger = useRef<{ x: number; y: number } | null>(null);
  if (!page) return null;
  const many = last > 0;
  return (
    <>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the arrows and the buttons do the same */}
      <dialog
        ref={ref}
        className="story"
        data-tone={story.tone}
        aria-label={story.label}
        onCancel={(e) => {
          e.preventDefault();
          leave();
        }}
        // Closed by the browser itself (a second Esc): nothing left to animate.
        onClose={() => {
          if (!ref.current?.open) onClose();
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") turn(1);
          else if (e.key === "ArrowLeft") turn(-1);
        }}
        // Up and down stay the page's scroll (touch-action): the browser takes those and cancels this.
        onPointerDown={(e) => {
          finger.current = e.pointerType === "touch" ? { x: e.clientX, y: e.clientY } : null;
        }}
        onPointerCancel={() => {
          finger.current = null;
        }}
        onPointerUp={(e) => {
          const from = finger.current;
          finger.current = null;
          const dx = from ? e.clientX - from.x : 0;
          if (!from || Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(e.clientY - from.y))
            return;
          turn(dx < 0 ? 1 : -1);
        }}
        onClick={(e) => {
          if (e.target instanceof Element && e.target.closest("button")) return;
          const box = e.currentTarget.getBoundingClientRect();
          // On a wide window the card's sides go on over the dimmed page, to the screen's edges.
          const x = (e.clientX - box.left) / box.width;
          // A title or an amount being selected is not a turn.
          if (window.getSelection()?.type === "Range") return;
          if (x < SIDE) turn(-1);
          else if (x > 1 - SIDE) turn(1);
        }}
      >
        <div className="story-head">
          {many && (
            <div className="story-progress" aria-hidden="true">
              {shown.pages.map((p, i) => (
                <i key={p.kicker + p.title} className={i <= at ? "on" : undefined} />
              ))}
            </div>
          )}
          <p>
            {story.label}
            {many && <span className="sr-only">{`, página ${at + 1} de ${last + 1}`}</span>}
          </p>
          <button type="button" className="icon" aria-label="Fechar" onClick={leave}>
            <IconClose />
          </button>
        </div>
        <div className="story-body">
          <div key={at} className="story-page" data-way={way ?? undefined}>
            <Page page={page} />
          </div>
          <div className="story-foot">
            {at > 0 && (
              <button type="button" className="story-back" onClick={() => turn(-1)}>
                Voltar
              </button>
            )}
            <div className="story-actions">
              <button type="button" onClick={() => (at < last ? turn(1) : leave())}>
                {at < last ? "Seguir" : "Continuar"}
              </button>
              {page.share && (
                <button
                  type="button"
                  className="icon"
                  aria-label="Compartilhar"
                  onClick={() => setSharing(true)}
                >
                  <IconShare />
                </button>
              )}
            </div>
            {many && (
              <p className="story-hint">
                {keys
                  ? "As setas do teclado também voltam e seguem"
                  : "Os lados da tela também voltam e seguem"}
              </p>
            )}
          </div>
        </div>
      </dialog>
      {shared?.share && (
        <ShareSheet
          open={sharing}
          page={shared}
          label={story.label}
          onClose={() => setSharing(false)}
        />
      )}
    </>
  );
};
