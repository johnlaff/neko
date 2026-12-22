import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import type { MonthItem } from "../../shared/screens.ts";
import { used } from "../api.ts";
import { BigMoney, Columns } from "../Figures.tsx";
import { capitalize, money, monthName } from "../format.ts";
import { IconChevron, IconChevronLeft, IconSpark, IconTrendDown, IconTrendUp } from "../icons.tsx";
import { HeadActions, useSheetRead } from "../Masthead.tsx";
import { AHEAD, belowText, resultLabel, toneSaid, topLabel } from "../mesText.ts";
import { type Stage, StateTop } from "../StateTop.tsx";

/** How far a finger goes sideways on the top before the month turns, in CSS pixels. */
const SWIPE = 56;

/**
 * Mês's top with its head, then what follows it: the same element before the first reading and
 * after it, so the head stays in place while the colour and the numbers land.
 */
export const MesFrame = ({
  tone,
  said = "",
  stage,
  strip,
  nav,
  chip,
  answer,
  foot,
  onTurn,
  children,
}: {
  tone: string;
  said?: string;
  stage: Stage;
  strip?: ReactNode;
  /** The month between its two arrows. */
  nav?: ReactNode;
  answer?: ReactNode;
  /** Beside the head's buttons, under the figure. */
  chip?: ReactNode;
  /** Under them: a closed month's year. */
  foot?: ReactNode;
  /** A sideways swipe turns the month, as the arrows do: one ahead, or one back. */
  onTurn?: (by: 1 | -1) => void;
  children?: ReactNode;
}) => {
  const read = useSheetRead();
  const touch = useRef<{ x: number; y: number } | null>(null);
  return (
    <>
      <StateTop tone={tone} said={said} stage={stage} heightKey="neko.mesTopHeight" strip={strip}>
        <section
          className={`month-top${stage === "reading" ? " top-skeleton" : ""}`}
          onTouchStart={(e) => {
            const t = e.touches[0];
            // Two fingers are a zoom, not a swipe.
            touch.current = t && e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchEnd={(e) => {
            const start = touch.current;
            const t = e.changedTouches[0];
            touch.current = null;
            if (!start || !t || !onTurn) return;
            const dx = t.clientX - start.x;
            if (Math.abs(dx) < SWIPE || Math.abs(dx) < 2 * Math.abs(t.clientY - start.y)) return;
            onTurn(dx < 0 ? 1 : -1);
          }}
        >
          <header className="month-head">
            <h1 tabIndex={-1}>Mês</h1>
            {nav}
          </header>
          {answer}
          <div className="masthead month-acts">
            {/* When all is well the line is for screen readers: the time of the reading is also at
            the foot of the month's extrato. It shows while reading, and when something is off. */}
            <p className={read.quiet ? "sr-only" : read.warn ? "read warn" : "read"} role="status">
              {read.warn && !read.reading && <span className="read-dot" aria-hidden="true" />}
              {read.said}
            </p>
            {chip}
            <HeadActions read={read} />
          </div>
          {foot}
        </section>
      </StateTop>
      {children}
    </>
  );
};

/** The month's name between its arrows, in one glass pill. */
export const MonthNav = ({
  month,
  back,
  ahead,
}: {
  month: MonthItem;
  /** Null at the sheet's first month, and at its last. */
  back: (() => void) | null;
  ahead: (() => void) | null;
}) => (
  <div className="month-pill">
    <button
      type="button"
      className="icon"
      onClick={() => back?.()}
      // Not disabled: a disabled button drops the keyboard's focus at the year's edge.
      aria-disabled={back === null || undefined}
      aria-label="Mês anterior"
      aria-keyshortcuts="ArrowLeft"
      title="Mês anterior (←)"
    >
      <IconChevronLeft />
    </button>
    <h2 aria-live="polite">
      {capitalize(monthName(month.month))} {month.year}
    </h2>
    <button
      type="button"
      className="icon"
      onClick={() => ahead?.()}
      aria-disabled={ahead === null || undefined}
      aria-label="Próximo mês"
      aria-keyshortcuts="ArrowRight"
      title="Próximo mês (→)"
    >
      <IconChevron />
    </button>
  </div>
);

/** The question the top answers: with how much the month ends, and whether it holds until then. */
export const MonthAnswer = ({ month: m }: { month: MonthItem }) => (
  <div className="month-answer">
    <p className="month-label">{topLabel(m)}</p>
    <BigMoney cents={m.endSheet} tone="plain" />
    {m.state.below !== null && <p className="month-below">{belowText(m, m.state.below)}</p>}
  </div>
);

/** The what-if, beside the balance it plays with. */
export const SimulateChip = () => (
  <Link
    to="/simular"
    className="chip plain top-chip"
    onClick={() => used("simular")}
    aria-keyshortcuts="S"
    title="Simular uma compra (S)"
  >
    <IconSpark />
    Simular uma compra
  </Link>
);

/** What a closed month did to the balance. */
export const ResultChip = ({ result }: { result: number }) => (
  <p className="chip plain top-chip">
    {result !== 0 && (result > 0 ? <IconTrendUp /> : <IconTrendDown />)}
    {resultLabel(result, false)}
    {result !== 0 && ` ${money(Math.abs(result))}`}
  </p>
);

/** The top in one line, on a phone's edge once it scrolls away. */
export const MonthStrip = ({ month: m }: { month: MonthItem }) => (
  <>
    <p>
      {topLabel(m)}
      <strong>{money(m.endSheet)}</strong>
    </p>
    <span className="chip plain">{capitalize(monthName(m.month))}</span>
  </>
);

export const monthSaid = (m: MonthItem) => {
  const said = toneSaid(m.state.tone, m.past);
  return said && `${capitalize(monthName(m.month))}: ${said}`;
};

/**
 * How each month of the year ends: solid for what came, an outline for the months ahead, which are
 * only what the sheet already has. A press opens the month. On a closed month the bars live in the
 * top, on the others in a card under it: the keys follow the month picked from one to the other.
 */
export const YearBars = ({
  months,
  shown,
  onPick,
}: {
  months: readonly MonthItem[];
  shown: MonthItem;
  onPick: (key: string) => void;
}) => {
  const box = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs as the bars mount
  useEffect(() => {
    if (!pickedByKeys || document.activeElement !== document.body) return;
    box.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
    pickedByKeys = false;
  }, []);
  const items = months.map((m) => ({
    key: m.key,
    label: capitalize(monthName(m.month).charAt(0)),
    value: m.endSheet,
    description: `${capitalize(monthName(m.month))}: ${money(m.endSheet)}${m.future ? ", pela planilha" : ""}`,
    tone:
      m.key === shown.key
        ? m.future
          ? ("outline" as const)
          : ("ink" as const)
        : m.future
          ? ("faint" as const)
          : undefined,
  }));
  return (
    <div ref={box} className="year-bars">
      <Columns
        label={`Saldo no fim de cada mês de ${shown.year}`}
        selected={shown.key}
        onSelect={(k) => {
          pickedByKeys = true;
          onPick(k);
        }}
        items={items}
      />
      {months.some((m) => m.future) && (
        <p className="columns-key">
          <span className="swatch" aria-hidden="true" />
          {AHEAD}
        </p>
      )}
    </div>
  );
};
/** A bar was just pressed: if the bars move, the keys go with them. */
let pickedByKeys = false;
