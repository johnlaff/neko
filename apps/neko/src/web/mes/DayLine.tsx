import type { DayMove, ThermoDay } from "@neko/engine";
import {
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";
import type { MonthItem } from "../../shared/screens.ts";
import { RowAvatar } from "../CardAvatar.tsx";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { ItemName } from "../Figures.tsx";
import { money, monthName, signed } from "../format.ts";
import { Hint } from "../Hint.tsx";
import { IconCard, IconClose, IconIncome, IconReceipt, IconToday } from "../icons.tsx";
import { HINTS } from "../learn.ts";
import { dayLabelIn, fallName, LINE_KEY, startLabel } from "../mesText.ts";

const MOVE_ICON = {
  income: IconIncome,
  bill: IconReceipt,
  card: IconCard,
  diario: IconToday,
} as const;
const moveName = (m: DayMove) => (m.kind === "diario" ? "Diário" : m.description || "Sem detalhe");

/** What moved the picked day's balance, the way the sheet holds it. */
const Moves = ({ moves }: { moves: readonly DayMove[] }) =>
  moves.length === 0 ? (
    <p className="day-quiet">Nada entrou nem saiu neste dia.</p>
  ) : (
    <ul className="rows lead">
      {moves.map((m, i) => {
        const Icon = MOVE_ICON[m.kind];
        const income = m.kind === "income";
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a day can repeat the same line, order is the sheet's
          <li key={`${m.kind}-${m.description}-${i}`}>
            <RowAvatar
              card={m.kind === "card" ? m.description : null}
              className={`avatar${income ? " pos" : ""}`}
            >
              {m.kind === "card" || m.kind === "diario" ? (
                <Icon />
              ) : (
                <CategoryIcon text={m.description} fallback={<Icon />} />
              )}
            </RowAvatar>
            <span className="name">
              <ItemName text={moveName(m)} />
            </span>
            <span className={`value${income ? " pos" : ""}`}>
              {signed(m.amount, income ? "+" : "−")}
            </span>
          </li>
        );
      })}
    </ul>
  );

/** The line on a box of 100 by 100, stretched to the plot: display only, the values are the sheet's. */
const plotOf = (days: readonly ThermoDay[]) => {
  const values = days.map((d) => d.balance);
  // Zero joins the scale only once the balance crosses it.
  const hi = Math.max(...values, Math.min(...values) < 0 ? 0 : -Infinity);
  const lo = Math.min(...values);
  const span = hi - lo;
  return {
    x: (i: number) => (days.length < 2 ? 0 : (i / (days.length - 1)) * 100),
    // A balance that never moves runs through the middle.
    y: (v: number) => (span === 0 ? 50 : ((hi - v) / span) * 100),
    below: lo < 0,
  };
};
const path = (points: readonly (readonly [number, number])[]) =>
  points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`).join("");

/** Past this part of the width, a fall's name fits on its left, where the line has not fallen yet. */
const NAME_LEFT = 36;

/**
 * The balance of every day of the month: a solid line until today, dashed for the days ahead,
 * which are the sheet's, coral below zero. Its largest falls are named. A drag (or the arrows, on
 * the slider under it) reads any day, and once it stops, what moved the balance that day shows
 * under the line.
 */
export const DayLine = ({
  month: m,
  now,
  foot,
}: {
  month: MonthItem;
  /** Today's day in this month; null in any other. */
  now: number | null;
  /** The month's extrato, at the card's foot. */
  foot?: ReactNode;
}) => {
  const id = `line${useId().replace(/[^\w-]/g, "")}`;
  const { days } = m;
  const [picked, setPicked] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const slider = useRef<HTMLInputElement>(null);
  /** The day read before a finger came down: a scroll that starts on the line gives it back. */
  const before = useRef<number | null>(null);
  const { x, y, below } = plotOf(days);
  const last = days.length - 1;
  const at = (day: number) => days.findIndex((d) => d.day === day);
  const todayAt = now === null ? -1 : at(now);
  // Solid up to here: today, the whole of a closed month, nothing of one ahead.
  const until = m.past ? last : todayAt;
  const dots = days.map((d, i) => [x(i), y(d.balance)] as const);
  const shownAt = picked === null ? -1 : at(picked);
  const shown = days[shownAt] ?? null;
  const end = days[last];
  const todays = days[todayAt];
  if (!end) return null;

  const read = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - box.left) / Math.max(1, box.width)) * last);
    setPicked(days[Math.min(last, Math.max(0, i))]?.day ?? null);
  };
  const place = (i: number): CSSProperties => ({
    left: `${dots[i]?.[0] ?? 0}%`,
    top: `${dots[i]?.[1] ?? 0}%`,
  });
  // Under the dot when the line comes down to it, so the word never sits on the fall.
  const fell = todayAt > 0 && (dots[todayAt - 1]?.[1] ?? 0) < (dots[todayAt]?.[1] ?? 0) - 12;
  const left = shown
    ? { label: dayLabelIn(m, shown.day, now, shown.future), value: shown.balance }
    : todays
      ? { label: "Hoje", value: todays.balance }
      : { label: startLabel(m.past), value: m.startBalance };
  return (
    <section className="panel day-line" aria-labelledby="h-days">
      <div className="panel-head">
        <h2 id="h-days">Saldo dia a dia</h2>
        <span className="meta" aria-hidden="true">
          Arraste para ver cada dia
        </span>
      </div>
      <dl className="line-ends">
        <div>
          <dt>{left.label}</dt>
          <dd className={left.value < 0 ? "neg" : undefined}>{money(left.value)}</dd>
        </div>
        <div>
          <dt>{dayLabelIn(m, end.day, null, !m.past)}</dt>
          <dd className={end.balance < 0 ? "neg" : undefined}>{money(end.balance)}</dd>
        </div>
      </dl>
      <div className="line-box">
        {/* The slider is the line's keyboard and its voice; the pointer reads the line itself. */}
        <input
          ref={slider}
          type="range"
          className="sr-only"
          min={0}
          max={last}
          value={shownAt >= 0 ? shownAt : Math.max(0, todayAt)}
          aria-label={`Saldo de cada dia de ${monthName(m.month)}`}
          aria-valuetext={`${dayLabelIn(m, (shown ?? todays ?? days[0] ?? end).day, now, (shown ?? todays ?? days[0] ?? end).future)}: ${money((shown ?? todays ?? days[0] ?? end).balance)}`}
          onChange={(e) => setPicked(days[Number(e.target.value)]?.day ?? null)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setPicked(null);
          }}
        />
        <div
          className={`line-plot${dragging ? " dragging" : ""}`}
          aria-hidden="true"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            before.current = picked;
            // A pointer that ended meanwhile cannot be held; the press still reads its day.
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {}
            setDragging(true);
            read(e);
          }}
          onPointerMove={(e) => dragging && read(e)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => {
            // The page took the finger to scroll.
            setPicked(before.current);
            setDragging(false);
          }}
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            focusable="false"
            aria-hidden="true"
          >
            <defs>
              {(["until", "ahead"] as const).map((part) => (
                <linearGradient
                  key={part}
                  id={`${id}-${part}`}
                  gradientUnits="userSpaceOnUse"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="100"
                >
                  <stop offset={below ? y(0) / 100 : 1} className={part} />
                  <stop offset={below ? y(0) / 100 : 1} className={below ? "below" : part} />
                </linearGradient>
              ))}
            </defs>
            {below && <path className="zero" d={`M0 ${y(0)}L100 ${y(0)}`} />}
            {until < last && (
              <path
                className="ahead"
                d={path(dots.slice(Math.max(0, until)))}
                stroke={`url(#${id}-ahead)`}
              />
            )}
            {until > 0 && (
              <path
                className="until"
                d={path(dots.slice(0, until + 1))}
                stroke={`url(#${id}-until)`}
              />
            )}
          </svg>
          {below && (
            // At the end the line stands farther from it.
            <span
              className={`line-word zero-word${Math.abs(days[0]?.balance ?? 0) < Math.abs(days[last]?.balance ?? 0) ? " at-end" : ""}`}
              style={{ top: `${y(0)}%` }}
            >
              Zero
            </span>
          )}
          {m.falls.map((f) => {
            const i = at(f.day);
            if (i < 0) return null;
            const from = i === 0 ? y(m.startBalance) : (dots[i - 1]?.[1] ?? 0);
            const mid = (Math.max(0, from) + (dots[i]?.[1] ?? 0)) / 2;
            const px = dots[i]?.[0] ?? 0;
            return (
              <span
                key={f.day}
                className="line-word"
                style={
                  px > NAME_LEFT
                    ? { top: `${mid}%`, right: `calc(${100 - px}% + 12px)` }
                    : { top: `${mid}%`, left: `calc(${px}% + 8px)` }
                }
              >
                {fallName(f)}
              </span>
            );
          })}
          <i className={`line-end${m.past ? " closed" : ""}`} style={place(last)} />
          {todayAt >= 0 && (
            <>
              <i className="line-now" style={place(todayAt)} />
              {shownAt < 0 && (
                <span
                  className={`line-word now-word${fell ? " under" : ""}`}
                  style={{
                    ...place(todayAt),
                    // The word stays inside the plot at the month's first and last days.
                    translate: `${-Math.min(100, Math.max(0, x(todayAt) < 6 ? 0 : x(todayAt) > 94 ? 100 : 50))}% 0`,
                  }}
                >
                  Hoje
                </span>
              )}
            </>
          )}
          {shownAt >= 0 && (
            <>
              <i className="line-rule" style={{ left: place(shownAt).left }} />
              <i className="line-pick" style={place(shownAt)} />
            </>
          )}
        </div>
        <p className="line-axis" aria-hidden="true">
          <span>{dayLabelIn(m, 1, null, false)}</span>
          <span>{dayLabelIn(m, end.day, null, false)}</span>
        </p>
      </div>
      {!m.past && (
        <ul className="line-key" aria-hidden="true">
          {until > 0 && <li className="until">{LINE_KEY.until}</li>}
          {until < last && <li className="ahead">{LINE_KEY.ahead}</li>}
        </ul>
      )}
      {shown && !dragging && (
        <div className="day-moves" key={shown.day}>
          <div className="day-moves-head">
            <h3>{dayLabelIn(m, shown.day, now, shown.future)}</h3>
            <button
              type="button"
              className="icon"
              aria-label="Fechar o dia"
              onClick={() => {
                setPicked(null);
                slider.current?.focus({ preventScroll: true });
              }}
            >
              <IconClose />
            </button>
          </div>
          <Moves moves={shown.moves} />
        </div>
      )}
      <Hint id="mes">{HINTS.mes}</Hint>
      {foot}
    </section>
  );
};
