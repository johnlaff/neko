import type { CSSProperties } from "react";
import type { StoryFigure as Figure } from "../../shared/types.ts";
import { PaintedCard } from "../faturas/BankCard.tsx";
import { maskMoney } from "../format.ts";

/**
 * The figure of a story's page, white on the page's ground. A picture for the eye: what it says is
 * in the page's words, or in the list a screen reader hears in its place.
 */

const vars = (v: Record<string, string | number>) => v as CSSProperties;

type Of<K extends Figure["kind"]> = Extract<Figure, { kind: K }>;

/** Said in the picture's place: each part and its value. */
const Said = ({
  title,
  items,
}: {
  title: string;
  items: readonly { readonly name: string; readonly text: string }[];
}) => (
  <ul className="sr-only" aria-label={title}>
    {items.map((i) => (
      <li key={i.name}>{maskMoney(`${i.name}: ${i.text}`)}</li>
    ))}
  </ul>
);

const Bars = ({ f }: { f: Of<"bars"> }) => {
  const values = f.bars.map((b) => b.value ?? 0);
  const top = Math.max(0, ...values);
  const span = top - Math.min(0, ...values) || 1;
  return (
    <div className="story-box">
      <p className="story-box-title">{f.title}</p>
      <div
        className="story-bars"
        aria-hidden="true"
        // Months that ended below zero hang under the line the others stand on.
        style={vars({ "--zero": top / span })}
      >
        {f.bars.map((b) => (
          <span key={b.name} className={b.lit ? "lit" : b.value === null ? "none" : undefined}>
            <i
              className={(b.value ?? 0) < 0 ? "below" : undefined}
              style={vars({ "--h": Math.abs(b.value ?? 0) / span })}
            />
            <small>{b.label}</small>
          </span>
        ))}
      </div>
      <Said title={f.title} items={f.bars} />
    </div>
  );
};

const Meter = ({ f }: { f: Of<"meter"> }) => (
  <div className="story-box">
    <p className="story-box-title">
      {f.title} <strong>{f.used}%</strong>
    </p>
    <span className="story-track" aria-hidden="true">
      <i style={vars({ "--w": Math.min(1, f.used / 100) })} />
    </span>
  </div>
);

const Range = ({ f }: { f: Of<"range"> }) => {
  const at = (n: number) => Math.min(1, n / f.max);
  return (
    <div className="story-box">
      <p className="story-box-title">{f.title}</p>
      <div className="story-range" aria-hidden="true">
        <b style={vars({ "--x": at(f.value) })}>{f.value}%</b>
        <span className="story-track">
          <i style={vars({ "--w": at(f.value) })} />
        </span>
        {/* The method's range, held under the bar from one of its numbers to the other. */}
        <i className="band" style={vars({ "--x": at(f.from), "--w": at(f.to) - at(f.from) })} />
        {[0, f.from, f.to, f.max].map((n) => (
          <small key={n} style={vars({ "--x": at(n) })}>
            {n}%
          </small>
        ))}
      </div>
    </div>
  );
};

const Steps = ({ f }: { f: Of<"steps"> }) => (
  <>
    <ol className="story-steps" aria-hidden="true">
      {f.steps.map((s, i) => (
        <li
          key={s.label}
          className={s.on ? "on" : undefined}
          style={vars({ "--h": (i + 1) / f.steps.length })}
        >
          <span>{maskMoney(s.label)}</span>
        </li>
      ))}
    </ol>
    <Said
      title={f.title}
      items={f.steps.map((s) => ({ name: s.label, text: s.on ? "Alcançada" : "Falta" }))}
    />
  </>
);

const Months = ({ f }: { f: Of<"months"> }) => (
  <div className="story-box">
    <p className="story-box-title">{f.title}</p>
    <div className="story-months" aria-hidden="true">
      {f.months.map((m) => (
        <span key={m.name} className={m.on ? "on" : undefined}>
          {m.label}
        </span>
      ))}
    </div>
    <p className="sr-only">
      {f.months
        .filter((m) => m.on)
        .map((m) => m.name)
        .join(", ")}
    </p>
  </div>
);

/** Dots round the number, one a day up to a hundred. */
const RING_DOTS = 100;
const Ring = ({ f }: { f: Of<"ring"> }) => {
  const dots = Math.min(RING_DOTS, f.count);
  const r = dots > 40 ? 1.5 : dots > 12 ? 3 : 5;
  return (
    <svg className="story-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      {Array.from({ length: dots }, (_, i) => {
        const a = (i / dots) * 2 * Math.PI - Math.PI / 2;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: the dots are all the same, in a fixed order
          <circle key={i} cx={50 + 45 * Math.cos(a)} cy={50 + 45 * Math.sin(a)} r={r} />
        );
      })}
      <text x="50" y="50" textAnchor="middle" dominantBaseline="central">
        {f.count}
      </text>
    </svg>
  );
};

const LINE = { w: 300, h: 110, pad: 8 };
const Line = ({ f }: { f: Of<"line"> }) => {
  const values = f.points.map((p) => p.value);
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const x = (i: number) =>
    LINE.pad + (i / Math.max(1, values.length - 1)) * (LINE.w - 2 * LINE.pad);
  const y = (v: number) => LINE.h - LINE.pad - ((v - low) / span) * (LINE.h - 2 * LINE.pad);
  const last = values.length - 1;
  return (
    <div className="story-box">
      <p className="story-box-title">{f.title}</p>
      <svg
        className="story-line"
        viewBox={`0 0 ${LINE.w} ${LINE.h}`}
        aria-hidden="true"
        focusable="false"
      >
        <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
        <circle cx={x(last)} cy={y(values[last] ?? 0)} r="5" />
      </svg>
      <p className="story-ends" aria-hidden="true">
        <span>{f.points[0]?.label}</span>
        <span>{f.points[last]?.label}</span>
      </p>
      <Said title={f.title} items={f.points} />
    </div>
  );
};

export const StoryFigure = ({ f }: { f: Figure }) => {
  switch (f.kind) {
    case "bars":
      return <Bars f={f} />;
    case "meter":
      return <Meter f={f} />;
    case "range":
      return <Range f={f} />;
    case "steps":
      return <Steps f={f} />;
    case "months":
      return <Months f={f} />;
    case "ring":
      return <Ring f={f} />;
    case "line":
      return <Line f={f} />;
    case "card":
      return (
        <PaintedCard name={f.card} line={f.title} amount={maskMoney(f.amount)} pill={f.chip} page />
      );
  }
};
