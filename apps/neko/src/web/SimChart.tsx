import type { ScenarioDay, ScenarioPoint } from "@neko/engine";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { capitalize, dayLabel, monthName, roundMoney } from "./format.ts";
import { valuesHidden } from "./privacy.ts";
import { useMorph } from "./useMorph.ts";

const HEIGHT = 200;
/** The left side is a gutter for the amounts, so no line ever runs through a label. */
const PAD = { top: 12, right: 8, bottom: 26 } as const;
/** About one label character at 11px Geist, to size the gutter to its longest label. */
const CHAR_PX = 6.2;
/** "20 mil", "−5 mil", "0": an axis reads in thousands of reais, never in cents. */
const axisMoney = (cents: number) => {
  if (valuesHidden()) return cents === 0 ? "0" : "";
  if (cents === 0) return "0";
  const k = Math.round(Math.abs(cents) / 100_000);
  return `${cents < 0 ? "−" : ""}${k.toLocaleString("pt-BR")} mil`;
};

/** About four round steps that cover the whole range, so no line runs off the top; zero is one. */
const ticksFor = (lo: number, hi: number): number[] => {
  const span = Math.max(hi - lo, 100_000);
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; ; v += step) {
    out.push(v);
    if (v >= hi) break;
  }
  return out;
};

/**
 * What the chart draws for one answer: the simulation, the scale and what sits on it. A new answer
 * mixes the last one into it, so the line, the scale and the grid move together.
 */
interface Frame {
  readonly sim: readonly number[];
  readonly lo: number;
  readonly hi: number;
  readonly ticks: readonly number[];
  /** The sheet's own line: 1 drawn, 0 while the simulation is the sheet itself. */
  readonly sheet: number;
  readonly markAt: number;
  readonly fromAt: number;
  /** Where the sheet's rosier line leaves the top; -1 when it never does. */
  readonly exitAt: number;
}

const mix = (a: Frame, b: Frame, e: number): Frame => {
  // Another day count (the sheet read again on a new day): nothing to match, it jumps.
  if (a.sim.length !== b.sim.length) return b;
  const by = (x: number, y: number) => x + (y - x) * e;
  const half = e < 0.5 ? a : b;
  return {
    sim: b.sim.map((v, i) => by(a.sim[i] ?? v, v)),
    lo: by(a.lo, b.lo),
    hi: by(a.hi, b.hi),
    sheet: by(a.sheet, b.sheet),
    ticks: half.ticks,
    markAt: half.markAt,
    fromAt: half.fromAt,
    exitAt: half.exitAt,
  };
};

/** One mark in each answer: kept where it stays, else the old one fades out as the new one comes. */
const fades = (a: number, b: number, e: number): [number, number][] =>
  a === b
    ? [[b, 1]]
    : [
        [a, 1 - e],
        [b, e],
      ];

const path = (xs: readonly number[], ys: readonly number[]) =>
  xs.map((x, i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${(ys[i] ?? 0).toFixed(1)}`).join("");

/**
 * Balance from today to the sheet's last day: the sheet as it is (quiet) and the simulation
 * (ink, red where it goes below zero, on the termômetro's red wash). A dot marks the day the
 * answer names, and a dashed rule the day the pace starts to count: left of it the sheet holds the
 * month, right of it the spending is an assumption. A crosshair reads any day by pointer or by the
 * arrow keys; the month table carries every value without it.
 */
export const SimChart = ({
  days,
  label,
  same,
  mark,
  fit = false,
  from = null,
  fromText = "Com o dia a dia →",
  simName = "Simulação",
}: {
  days: readonly ScenarioDay[];
  /** What the chart says, for screen readers. */
  label: string;
  /** The simulation is the sheet itself: one line, no legend. */
  same: boolean;
  /** The day the answer names: the first one below zero, or the lowest. */
  mark: ScenarioPoint | null;
  /**
   * Scale to the simulation alone: with a pace the sheet's rosy months would set the scale and
   * squeeze the answer into a corner, so the sheet runs off the top, an arrow where it leaves.
   */
  fit?: boolean;
  /** The first day the pace counts; null for the sheet as it is. */
  from?: string | null;
  /** Beside the dashed rule, named as the chip picked: from there on, that spending is assumed. */
  fromText?: string;
  /** The simulation's line, named as the pace picked: "Com o teto". */
  simName?: string;
}) => {
  const id = useId();
  // useId's colons are not welcome in a url(#…) reference.
  const clip = `clip${id.replace(/[^\w-]/g, "")}`;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setWidth(Math.max(200, Math.round(el.getBoundingClientRect().width)));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sims = days.map((d) => d.sim);
  const values = fit ? [...sims, 0] : [...days.map((d) => d.sheet), ...sims, 0];
  const goal = ticksFor(Math.min(...values), Math.max(...values));
  const top = goal.at(-1) ?? 1;
  const target: Frame = {
    sim: sims,
    lo: goal[0] ?? 0,
    hi: top,
    ticks: goal,
    sheet: same ? 0 : 1,
    markAt: mark ? days.findIndex((d) => d.date === mark.date) : -1,
    fromAt: from ? days.findIndex((d) => d.date === from) : -1,
    exitAt: same ? -1 : days.findIndex((d) => d.sheet > top),
  };
  const sig = [target.sheet, target.lo, target.hi, target.markAt, target.fromAt, ...sims].join();
  const { from: before, to: after, e } = useMorph(target, sig, mix);
  if (days.length < 2) return null;

  // What is on screen now: the line, the scale and the sheet's line between the two answers.
  const now = mix(before, after, e);
  const { lo, hi } = now;
  const gutter = (ts: readonly number[]) =>
    Math.ceil(Math.max(...ts.map((t) => axisMoney(t).length)) * CHAR_PX) + 10;
  const left = gutter(before.ticks) + (gutter(after.ticks) - gutter(before.ticks)) * e;
  const plotW = width - left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const X = (i: number) => left + (i / (days.length - 1)) * plotW;
  const Y = (v: number) => PAD.top + ((hi - v) / (hi - lo || 1)) * plotH;
  const xs = days.map((_, i) => X(i));
  const today = days[0]?.date ?? "";
  const zero = Y(0);
  const bottom = HEIGHT - PAD.bottom;
  // The grid moves with the scale: a line both answers share stays, the old ones fade out as the
  // new ones fade in, and any of them fades as it leaves the plot.
  const grid = [
    ...after.ticks.map((t) => [t, before.ticks.includes(t) ? 1 : e] as const),
    ...before.ticks.filter((t) => !after.ticks.includes(t)).map((t) => [t, 1 - e] as const),
  ].flatMap(([t, o]) => {
    const y = Y(t);
    const out = Math.max(PAD.top - y, y - bottom, 0);
    const shown = o * Math.max(0, 1 - out / 16);
    return shown > 0.01 ? [{ t, y, o: shown }] : [];
  });
  const exitText = "↑ planilha";
  // A month name at each first day, every second or third month on a narrow screen.
  const firsts = days.flatMap((d, i) => (d.date.endsWith("-01") ? [i] : []));
  const every = Math.ceil(firsts.length / Math.max(2, Math.floor(plotW / 64)));
  const marks = firsts.filter((_, k) => k % every === 0);
  const hover = at === null ? null : days[at];
  const simAt = (i: number) => now.sim[i] ?? 0;

  const pick = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const i = Math.round(((clientX - r.left - left) / plotW) * (days.length - 1));
    setAt(Math.min(days.length - 1, Math.max(0, i)));
  };
  const key = (ev: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, PageDown: 30, PageUp: -30 }[ev.key];
    // Esc first lets go of the crosshair; only a second one leaves the screen.
    if (ev.key === "Escape") {
      if (at === null) return;
      ev.preventDefault();
      return setAt(null);
    }
    if (ev.key === "Home") return setAt(0);
    if (ev.key === "End") return setAt(days.length - 1);
    if (step === undefined) return;
    ev.preventDefault();
    setAt((a) => Math.min(days.length - 1, Math.max(0, (a ?? 0) + step)));
  };

  return (
    <figure className={same ? "sim-chart same" : "sim-chart"}>
      {/* Always in its place, only fading, so the plot never slides while the line moves. */}
      <figcaption className="sim-legend" aria-hidden={same || undefined}>
        <span className="sim-legend-in">
          <span className="sim">{simName}</span>
          <span className="sheet">Só a planilha</span>
        </span>
      </figcaption>
      {/* biome-ignore lint/a11y/useSemanticElements: a chart read by pointer and keys, not a form; the table says it all without it */}
      <div
        ref={box}
        className="sim-plot"
        role="group"
        aria-label={label}
        aria-describedby={`${id}-read`}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys move the crosshair day by day
        tabIndex={0}
        onPointerMove={(ev) => pick(ev.clientX)}
        onPointerDown={(ev) => pick(ev.clientX)}
        onPointerLeave={(ev) => ev.pointerType === "mouse" && setAt(null)}
        onKeyDown={key}
        onBlur={() => setAt(null)}
      >
        <svg width={width} height={HEIGHT} aria-hidden="true">
          <defs>
            <clipPath id={`${clip}-up`}>
              <rect x={0} y={0} width={width} height={Math.max(0, zero)} />
            </clipPath>
            <clipPath id={`${clip}-down`}>
              <rect x={0} y={zero} width={width} height={Math.max(0, HEIGHT - zero)} />
            </clipPath>
            <clipPath id={`${clip}-plot`}>
              <rect x={0} y={PAD.top} width={width} height={plotH} />
            </clipPath>
          </defs>
          {zero > PAD.top && zero < bottom && (
            <rect className="below" x={left} y={zero} width={plotW} height={bottom - zero} />
          )}
          {grid.map(({ t, y, o }) => (
            <g key={t} className={t === 0 ? "zero" : "grid"} opacity={o < 1 ? o : undefined}>
              <line x1={left} x2={width - PAD.right} y1={y} y2={y} />
              <text className="amount" x={left - 8} y={y + 4}>
                {axisMoney(t)}
              </text>
            </g>
          ))}
          {marks.map((i, k) => {
            const d = days[i]?.date ?? "";
            // The year on the first month when the chart spans more than one, and where it turns.
            const spans = today.slice(0, 4) !== (days.at(-1)?.date ?? today).slice(0, 4);
            const was =
              k === 0
                ? spans
                  ? ""
                  : today.slice(0, 4)
                : (days[marks[k - 1] ?? 0]?.date ?? "").slice(0, 4);
            return (
              <text key={d} className="month" x={X(i)} y={HEIGHT - 8}>
                {capitalize(monthName(Number(d.slice(5, 7))).slice(0, 3))}
                {d.slice(0, 4) === was ? "" : ` ${d.slice(0, 4)}`}
              </text>
            );
          })}
          {fades(before.fromAt, after.fromAt, e).map(([i, o]) =>
            i > 0 && o > 0.01 ? (
              <g key={`from${i}`} opacity={o < 1 ? o : undefined}>
                <line className="from" x1={X(i)} x2={X(i)} y1={PAD.top} y2={bottom} />
                {/* Right of the rule the day to day is an assumption: said on the plot, not apart. */}
                <text
                  className="from"
                  x={Math.min(X(i) + 5, width - PAD.right - fromText.length * CHAR_PX)}
                  y={bottom - 6}
                >
                  {fromText}
                </text>
              </g>
            ) : null,
          )}
          {now.sheet > 0.01 && (
            <path
              className="line sheet"
              clipPath={`url(#${clip}-plot)`}
              opacity={now.sheet < 1 ? now.sheet : undefined}
              d={path(
                xs,
                days.map((d) => Y(d.sheet)),
              )}
            />
          )}
          {(["up", "down"] as const).map((side) => (
            <path
              key={side}
              className={`${same ? "line sheet" : "line sim"}${side === "down" ? " below-zero" : ""}`}
              clipPath={`url(#${clip}-${side})`}
              d={path(
                xs,
                now.sim.map((v) => Y(v)),
              )}
            />
          ))}
          {at === null &&
            fades(before.exitAt, after.exitAt, e).map(([i, o]) =>
              i >= 0 && o > 0.01 ? (
                <text
                  key={`exit${i}`}
                  className="peak"
                  opacity={o < 1 ? o : undefined}
                  x={Math.min(
                    Math.max(X(i), left + exitText.length * CHAR_PX * 0.5),
                    width - PAD.right - exitText.length * CHAR_PX * 0.5,
                  )}
                  y={PAD.top - 2}
                >
                  {exitText}
                </text>
              ) : null,
            )}
          {/* The day the answer names rides the moving line, or hands over to the new day. */}
          {fades(before.markAt, after.markAt, e).map(([i, o]) =>
            i >= 0 && o > 0.01 ? (
              <circle
                key={`mark${i}`}
                className={simAt(i) < 0 ? "mark neg" : "mark"}
                opacity={o < 1 ? o : undefined}
                cx={X(i)}
                cy={Y(simAt(i))}
                r={3.5}
              />
            ) : null,
          )}
          {hover && at !== null && (
            <g className="cross">
              <line x1={X(at)} x2={X(at)} y1={PAD.top} y2={bottom} />
              {!same && hover.sheet <= hi && (
                <circle className="sheet" cx={X(at)} cy={Y(hover.sheet)} r={4} />
              )}
              <circle className={same ? "sheet" : "sim"} cx={X(at)} cy={Y(simAt(at))} r={4} />
            </g>
          )}
        </svg>
        {hover && at !== null && (
          <div
            className="sim-tip"
            // Beside the crosshair, on the side with more room, so it never covers the dots.
            style={X(at) > width / 2 ? { right: width - X(at) + 12 } : { left: X(at) + 12 }}
          >
            <span className="date">{dayLabel(hover.date, today)}</span>
            <span className={same ? "sheet" : "sim"}>
              <b>{roundMoney(hover.sim)}</b>
              {same ? "" : " simulação"}
            </span>
            {!same && (
              <span className="sheet">
                <b>{roundMoney(hover.sheet)}</b> planilha
              </span>
            )}
          </div>
        )}
      </div>
      <p id={`${id}-read`} className="sr-only" aria-live="polite">
        {hover
          ? `${dayLabel(hover.date, today)}: simulação ${roundMoney(hover.sim)}${same ? "" : `, planilha ${roundMoney(hover.sheet)}`}`
          : "Setas para ler dia a dia."}
      </p>
    </figure>
  );
};
