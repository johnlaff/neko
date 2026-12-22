import { splitInstallment } from "@neko/engine";
import type { CSSProperties } from "react";
import type { BankPaint } from "../shared/institutions.ts";
import { HIDDEN_MONEY, money } from "./format.ts";

const DIGITS = [..."0123456789"];

/**
 * The integer part as odometer wheels: each digit column scrolls to its new value when the
 * figure changes (and from zero when it first appears). Columns are keyed from the right, so
 * 999 → 1.000 adds a wheel instead of shuffling them. Separators and masked values stay still.
 */
const Rolling = ({ text }: { text: string }) => (
  <span className="int" aria-hidden="true">
    {[...text].map((ch, i, all) => {
      const place = all.length - i;
      return /\d/.test(ch) ? (
        <span key={`d${place}`} className="wheel">
          <span className="wheel-face">{ch}</span>
          <span className="wheel-strip" style={{ translate: `0 ${-Number(ch)}em` }}>
            {DIGITS.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </span>
        </span>
      ) : (
        <span key={`s${place}`}>{ch}</span>
      );
    })}
  </span>
);

/** `R$ 847,00` drawn as a figure: small currency, big integer, small cents. */
export const BigMoney = ({
  cents,
  tone,
}: {
  cents: number;
  tone?: "neg" | "plain" | undefined;
}) => {
  const text = money(cents);
  const m = /^(−?)R\$\s?([\d.]+|•+)(,\d{2})?$/.exec(text);
  return (
    <span className={`big-money${tone ? ` ${tone}` : ""}`}>
      {/* Hidden, a screen reader says so instead of reading the dots. */}
      <span className="sr-only">{text === HIDDEN_MONEY ? "valor escondido" : text}</span>
      {m ? (
        <>
          <span className="cur" aria-hidden="true">
            {m[1]}R$
          </span>
          <Rolling text={m[2] ?? ""} />
          <span className="dec" aria-hidden="true">
            {m[3]}
          </span>
        </>
      ) : (
        <span aria-hidden="true">{text}</span>
      )}
    </span>
  );
};

/**
 * What was spent against the plan, on one line: length reads truer than an arc's angle. Ink up to
 * what was spent, amber where it ran ahead of the pace, coral past the ceiling; a tick marks the
 * pace, or the ceiling where there is no pace or once over. The scale grows past the ceiling, so the
 * overflow keeps its true size instead of stopping at 100%; a tiny overflow still shows a sliver.
 * Over, there is no amber: only the part past the ceiling counts, and the legend names it. `pace`
 * only where the method has an even pace (Diário, the card cycle): with the month's ceiling, parcels
 * and subscriptions sit on the bill from the first day. The legend under it says the same in words,
 * so the ruler is hidden from screen readers.
 */
export const Ruler = ({
  spent,
  budget,
  pace,
}: {
  spent: number;
  budget: number;
  pace?: number | undefined;
}) => {
  const over = spent > budget;
  const scale = Math.max(budget, spent, 1);
  const pct = (n: number) => (Math.max(0, Math.min(n, scale)) / scale) * 100;
  // Past the ceiling, its mark stops 8px short of the end, so the overflow never hides under it.
  const cap = over ? `min(${pct(budget)}%, calc(100% - 8px))` : `${pct(budget)}%`;
  const kept = pace === undefined || over ? Math.min(spent, budget) : Math.min(spent, pace);
  const ahead = pace !== undefined && !over && spent > pace;
  const mark = over || pace === undefined ? null : pct(pace);
  return (
    <div className="ruler" aria-hidden="true">
      <span className="ruler-fill" style={{ width: over ? cap : `${pct(kept)}%` }} />
      {ahead && (
        <span
          className="ruler-ahead"
          style={{ left: `${pct(pace)}%`, width: `${pct(spent) - pct(pace)}%` }}
        />
      )}
      {over && <span className="ruler-over" style={{ left: cap, right: 0 }} />}
      <span className="ruler-tick" style={{ left: mark === null ? cap : `${mark}%` }} />
    </div>
  );
};

export interface Column {
  key: string;
  label: string;
  value: number;
  /** Read by screen readers and shown when the column is picked. */
  description: string;
  /** `outline` is a picked forecast month: ink, but still an outline. */
  tone?: "accent" | "ink" | "faint" | "outline" | undefined;
  /** The bar split by whose it is, bottom first, each in its bank's colours (Faturas). */
  parts?: readonly { key: string; value: number; paint: BankPaint }[] | undefined;
  /** Nothing to open for this one: it stays a plain bar among buttons. */
  disabled?: boolean;
}

/** A bank's colour in a bar, on either theme: `on` is the month picked, the others are quieter. */
export const paintStyle = (paint: BankPaint, on: boolean) =>
  ({
    "--paint-dark": paint.bar.dark[on ? 1 : 0],
    "--paint-light": paint.bar.light[on ? 1 : 0],
  }) as CSSProperties;

/**
 * Columns from a zero line, scaled to the largest absolute value. Display only: the values
 * come from the engine, this just turns them into heights.
 */
export const Columns = ({
  items,
  selected,
  onSelect,
  guide,
  label,
  className = "",
}: {
  items: readonly Column[];
  className?: string;
  selected?: string;
  onSelect?: (key: string) => void;
  guide?: number | null;
  label: string;
}) => {
  const top = Math.max(0, ...items.map((i) => i.value), guide ?? 0);
  const bottom = Math.min(0, ...items.map((i) => i.value));
  const span = top - bottom || 1;
  const zero = (-bottom / span) * 100;
  return (
    <fieldset className={`columns ${className}`.trim()}>
      <legend className="sr-only">{label}</legend>
      {guide != null && (
        <span
          className="guide"
          style={{ bottom: `calc(var(--label) + ${(guide - bottom) / span} * var(--plot))` }}
        />
      )}
      {items.map((i) => {
        const h = (Math.abs(i.value) / span) * 100;
        const style = {
          height: `${h}%`,
          bottom: `${i.value >= 0 ? zero : zero - h}%`,
        } as CSSProperties;
        const bar = (
          <>
            <span className="plot">
              <span
                className={`bar${i.tone ? ` ${i.tone}` : ""}${i.parts ? " parts" : ""}${i.value < 0 ? " below" : ""}`}
                style={style}
              >
                {i.parts?.map((p) => (
                  <i
                    key={p.key}
                    className="paint"
                    style={{ ...paintStyle(p.paint, i.key === selected), flexGrow: p.value }}
                  />
                ))}
              </span>
            </span>
            <span className="tick-label">{i.label}</span>
          </>
        );
        return onSelect ? (
          <button
            key={i.key}
            type="button"
            className="col"
            aria-pressed={i.key === selected}
            disabled={i.disabled}
            aria-label={i.description}
            onClick={() => onSelect(i.key)}
          >
            {bar}
          </button>
        ) : (
          <span
            key={i.key}
            className={`col${i.key === selected ? " picked" : ""}`}
            role="img"
            aria-label={i.description}
          >
            {bar}
          </span>
        );
      })}
    </fieldset>
  );
};

/** A line's name that truncates on its own, keeping an "n/N" installment count in view. */
export const ItemName = ({ text }: { text: string }) => {
  const { name, part } = splitInstallment(text);
  return (
    <span className="item-name">
      <span className="text">{name}</span>
      {part && <small className="part">{part}</small>}
    </span>
  );
};
