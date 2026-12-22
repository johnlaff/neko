import type { TrendPoint } from "@neko/engine";
import { type CSSProperties, useState } from "react";
import { institutionOf, paintOf } from "../../shared/institutions.ts";
import type { MonthItem } from "../../shared/screens.ts";
import { RowAvatar } from "../CardAvatar.tsx";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { Columns, ItemName, paintStyle } from "../Figures.tsx";
import { capitalize, money, monthName } from "../format.ts";
import { IconCard, IconChevron, IconReceipt, IconRepeat } from "../icons.tsx";
import { changeText, outflowKind } from "../mesText.ts";

type Outflow = MonthItem["outflows"][number];

const keyOf = (p: TrendPoint) => `${p.year}-${String(p.month).padStart(2, "0")}`;

/** Lines shown before "Ver mais". */
const SHOWN = 5;

/** Where one destination went over the last months: tap a column to read it. */
const Trend = ({ points, label }: { points: readonly TrendPoint[]; label: string }) => {
  const last = points.at(-1);
  const [picked, setPicked] = useState(last ? keyOf(last) : "");
  const shown = points.find((p) => keyOf(p) === picked) ?? last;
  return (
    <div className="trend">
      <Columns
        label={`${label} nos últimos meses`}
        selected={picked}
        onSelect={setPicked}
        items={points.map((p) => ({
          key: keyOf(p),
          label: capitalize(monthName(p.month).slice(0, 3)),
          value: p.amount,
          description: `${capitalize(monthName(p.month))}: ${money(p.amount)}`,
          tone: keyOf(p) === picked ? "ink" : undefined,
        }))}
      />
      {shown && (
        <p className="meta">
          {capitalize(monthName(shown.month))} de {shown.year}:{" "}
          {shown.amount > 0 ? money(shown.amount) : "não apareceu"}
        </p>
      )}
    </div>
  );
};

const OutflowRow = ({ o, top }: { o: Outflow; top: number }) => {
  const [open, setOpen] = useState(false);
  const kind = outflowKind(o);
  const change = changeText(o.change);
  // The bar takes its bank's colour, as in Faturas; anything else is neutral.
  const bank = o.kind === "card" && institutionOf(o.label) !== null;
  return (
    <li className={open ? "open" : undefined}>
      {/* The whole line opens its last months; the button sits under the line's content. */}
      <button
        type="button"
        className="row-toggle"
        aria-expanded={open}
        aria-label={`${o.label}: ver os últimos meses`}
        onClick={() => setOpen(!open)}
      />
      <RowAvatar card={o.kind === "card" ? o.label : null}>
        {o.kind === "card" ? (
          <IconCard />
        ) : (
          <CategoryIcon text={o.label} fallback={o.fixed ? <IconRepeat /> : <IconReceipt />} />
        )}
      </RowAvatar>
      <span className="name">
        <ItemName text={o.label} />
        {kind && <small>{kind}</small>}
      </span>
      <span className="value">
        {/* The chevron says the line opens, as every other disclosure does. */}
        <span className="opens">
          {money(o.amount)}
          <IconChevron />
        </span>
        {change && <small>{change}</small>}
      </span>
      {/* Display only: the bar is the line's amount scaled to the month's largest line. */}
      <span
        className={`meter${bank ? " banked" : ""}`}
        aria-hidden="true"
        style={
          {
            ...(bank ? paintStyle(paintOf(o.label), true) : undefined),
            "--share": `${top <= 0 ? 0 : (o.amount / top) * 100}%`,
          } as CSSProperties
        }
      >
        <span />
      </span>
      {open && <Trend points={o.trend} label={o.label} />}
    </li>
  );
};

/** Where the month's Saída went, by description: the engine groups, the screen lists. */
export const Outflows = ({ month: m }: { month: MonthItem }) => {
  const items = m.outflows;
  const top = items[0]?.amount ?? 0;
  const rest = items.slice(SHOWN);
  const compared = items.some((o) => o.change != null);
  const rows = (list: readonly Outflow[]) => (
    <ul className="rows lead outflows">
      {list.map((o) => (
        <OutflowRow key={o.label} o={o} top={top} />
      ))}
    </ul>
  );
  return (
    <section className="panel where" aria-labelledby="h-outflows">
      <div className="panel-head">
        <h2 id="h-outflows">Para onde foi</h2>
        {compared && (
          <span className="meta">Comparado com {monthName(m.month === 1 ? 12 : m.month - 1)}</span>
        )}
      </div>
      {rows(items.slice(0, SHOWN))}
      {rest.length > 0 && (
        <details className="formula">
          <summary>
            <IconChevron />
            Ver mais {rest.length}
          </summary>
          {rows(rest)}
        </details>
      )}
      {m.fixed.length > 0 && (
        <p className="hint fixed-sum">
          <IconRepeat />
          Fixos somam {money(m.fixedTotal)} no mês
        </p>
      )}
    </section>
  );
};
