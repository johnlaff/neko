import {
  daysInMonth,
  type Fixed,
  fixedOf,
  type Insight,
  KEPT_GOAL,
  type MonthView,
  monthWins,
  type Outflow,
  outflowTrend,
  type Reserve,
  reserveSteps,
  type TrendPoint,
  type YearTotals,
} from "@neko/engine";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { inMes, warningMonth } from "../../shared/today.ts";
import { AlertList } from "../Alerts.tsx";
import { api, used } from "../api.ts";
import { Board } from "../Board.tsx";
import { BrandMark } from "../BrandMark.tsx";
import { RowAvatar } from "../CardAvatar.tsx";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { BigMoney, Columns, ItemName } from "../Figures.tsx";
import { capitalize, money, monthName, shortDate, signed } from "../format.ts";
import { IconCard, IconChevron, IconChevronLeft, IconReceipt, IconRepeat } from "../icons.tsx";
import {
  costLabel,
  RESERVE,
  resultNote,
  stepHint,
  stepLine,
  stepsMeta,
  stepsRule,
  TOTALS,
} from "../learn.ts";
import { Thermo } from "../Thermo.tsx";
import { WithProjection } from "../useProjection.tsx";
import { Wins } from "../Wins.tsx";

const key = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;

/** How the current month's end moved since the first reading of the month, under the figure. */
const Evolution = () => {
  const history = useQuery({ queryKey: ["history"], queryFn: api.history });
  const first = history.data?.points[0];
  const delta = history.data?.delta ?? null;
  if (!first || delta === null) return null;
  // Against the month's end as the sheet showed it on the first reading, so it never reads as
  // money the balance gained this month (that is "Saldo subiu" or "desceu" below).
  const day = shortDate(first.today);
  return (
    // Neutral, and naming the forecast: it is a change in the projection, not a result, so it
    // never competes with the colored "Saldo desceu" below.
    <p className="delta muted">
      {delta === 0
        ? `Igual ao previsto em ${day}`
        : `${money(Math.abs(delta))} ${delta > 0 ? "a mais" : "a menos"} que o previsto em ${day}`}
    </p>
  );
};

/** Lines shown before "Ver todas". */
const OUTFLOWS_SHOWN = 5;

/** Where one destination went over the last months: tap a column to read it. */
const Trend = ({ points, label }: { points: readonly TrendPoint[]; label: string }) => {
  const last = points.at(-1);
  const [picked, setPicked] = useState(last ? key(last.year, last.month) : "");
  const shown = points.find((p) => key(p.year, p.month) === picked) ?? last;
  return (
    <div className="trend">
      <Columns
        label={`${label} nos últimos meses`}
        selected={picked}
        onSelect={setPicked}
        items={points.map((p) => ({
          key: key(p.year, p.month),
          label: capitalize(monthName(p.month).slice(0, 3)),
          value: p.amount,
          description: `${capitalize(monthName(p.month))}: ${money(p.amount)}`,
          tone: key(p.year, p.month) === picked ? "ink" : undefined,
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

/** "7 de 48 · Faltam R$ 36.490,00 até mar 2030", under an installment's name. */
const installmentLine = (i: NonNullable<Fixed["installment"]>) =>
  `${i.paid} de ${i.total}` +
  (i.left > 0
    ? ` · Faltam ${money(i.left)} até ${monthName(i.ends.month).slice(0, 3)} ${i.ends.year}`
    : "");

const OutflowRow = ({
  o,
  fixed,
  top,
  trend,
}: {
  o: Outflow;
  /** The line's fixed bill or installment, when it has one. */
  fixed: Fixed | null;
  top: number;
  trend: () => readonly TrendPoint[];
}) => {
  const [open, setOpen] = useState(false);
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
          <CategoryIcon text={o.label} fallback={fixed ? <IconRepeat /> : <IconReceipt />} />
        )}
      </RowAvatar>
      <span className="name">
        <ItemName text={o.label} />
        {fixed && <span className="sr-only">, fixo</span>}
        {o.others && <span className="chip plain">De outra pessoa</span>}
        {fixed?.installment && <small className="meta">{installmentLine(fixed.installment)}</small>}
        {/* Display only: the bar is the line's amount scaled to the month's largest line. */}
        <span className="meter" aria-hidden="true">
          <span style={{ width: `${top <= 0 ? 0 : (o.amount / top) * 100}%` }} />
        </span>
      </span>
      <span className="value">
        {/* The chevron says the line opens, as every other disclosure does. */}
        <span className="opens">
          {money(o.amount)}
          <IconChevron />
        </span>
        {o.change != null && o.change !== 0 && (
          <small className={o.change > 0 ? "neg" : undefined}>
            <span aria-hidden="true">{o.change > 0 ? "▲" : "▼"} </span>
            {money(Math.abs(o.change))}
            <span className="sr-only">
              {o.change > 0 ? " a mais" : " a menos"} que no mês anterior
            </span>
          </small>
        )}
      </span>
      {open && <Trend points={trend()} label={o.label} />}
    </li>
  );
};

const OutflowRows = ({
  items,
  fixed,
  top,
  trend,
}: {
  items: readonly Outflow[];
  fixed: readonly Fixed[];
  top: number;
  trend: (label: string) => readonly TrendPoint[];
}) => (
  <ul className="rows lead outflows">
    {items.map((o) => (
      <OutflowRow
        key={o.label}
        o={o}
        fixed={fixedOf(o, fixed)}
        top={top}
        trend={() => trend(o.label)}
      />
    ))}
  </ul>
);

/** Where Hoje's "Ver para onde foi" lands. */
const OUTFLOWS_ID = "para-onde-foi";

/** Where the month's Saída went, by description: the engine groups, the screen lists. */
const Outflows = ({
  items,
  fixed,
  fixedTotal,
  before,
  trend,
}: {
  items: readonly Outflow[];
  /** Bills that come back every month and installments: marked on their lines, summed below. */
  fixed: readonly Fixed[];
  fixedTotal: number;
  before: string;
  trend: (label: string) => readonly TrendPoint[];
}) => {
  const top = items[0]?.amount ?? 0;
  const shown = items.slice(0, OUTFLOWS_SHOWN);
  const rest = items.slice(OUTFLOWS_SHOWN);
  const compared = items.some((o) => o.change != null && o.change !== 0);
  const panel = useRef<HTMLElement>(null);
  // Hoje's "Ver para onde foi" opens "/mes#para-onde-foi": the panel comes into view and its title
  // takes the focus. The hash stays, as Para lançar's does: the router's own scroll would undo it.
  useEffect(() => {
    const at = panel.current;
    if (window.location.hash !== `#${OUTFLOWS_ID}` || !at) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    at.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
    at.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, []);
  return (
    <section className="panel" id={OUTFLOWS_ID} ref={panel}>
      <div className="panel-head">
        <h2 tabIndex={-1}>Para onde foi</h2>
        <span className="meta">
          {/* The arrows' legend lives here, not in a line of its own under the list. */}
          {compared ? (
            <>
              <span aria-hidden="true">▲▼ </span>
              Comparado a {before}
            </>
          ) : items.length === 1 ? (
            "1 destino"
          ) : (
            `${items.length} destinos`
          )}
        </span>
      </div>
      <OutflowRows items={shown} fixed={fixed} top={top} trend={trend} />
      {rest.length > 0 && (
        <details className="formula">
          <summary>
            <IconChevron />
            Ver mais {rest.length}
          </summary>
          <OutflowRows items={rest} fixed={fixed} top={top} trend={trend} />
        </details>
      )}
      {fixed.length > 0 && (
        <p className="hint fixed-sum">
          <IconRepeat />
          Fixos somam {money(fixedTotal)} no mês
        </p>
      )}
    </section>
  );
};

/**
 * The method's emergency reserve, climbed in steps. At a glance: what the sheet shows as kept and
 * how far the next step is. Behind "Como funciona": how to start, the steps, the cost of living
 * behind them, the year's Economia (the sheet's tab) and the method's rule.
 */
const ReservePanel = ({ r, year }: { r: Reserve; year: YearTotals | undefined }) => {
  const s = reserveSteps(r);
  const hint = stepHint(s, r.kept);
  // Shown only when it adds something: with everything kept this year it repeats the total.
  const yearSaved = year && year.saved > 0 && year.saved !== r.kept ? year : null;
  return (
    <section className="panel reserve" aria-labelledby="h-reserve">
      <div className="panel-head">
        <h2 id="h-reserve">{RESERVE.title}</h2>
        <span className="meta">{stepsMeta(s, r.kept)}</span>
      </div>
      {r.kept > 0 && (
        <>
          <p className="reserve-kept">
            <strong>{money(r.kept)}</strong> guardados na planilha
          </p>
          {/* Display only: kept over the next step, so a step reached is never back at zero. */}
          <span className="meter" aria-hidden="true">
            <span
              style={{ width: `${s.next ? Math.min(100, (r.kept / s.next.amount) * 100) : 100}%` }}
            />
          </span>
        </>
      )}
      <div className="reserve-next">
        <p>{stepLine(s, r.kept)}</p>
        {/* Past 6 months the meter climbs to 12: the line under it says so. */}
        {r.kept > 0 && hint && <p className="muted">{hint}</p>}
      </div>
      <details className="formula">
        <summary>
          <IconChevron />
          {RESERVE.more}
        </summary>
        {r.kept <= 0 && hint && <p>{hint}</p>}
        <p>{stepsRule(s)}</p>
        <dl className="ledger">
          <dt>{costLabel(r.costMonths)}</dt>
          <dd>{money(r.cost)}</dd>
          {yearSaved && (
            <>
              <dt>Guardado em {yearSaved.year}</dt>
              <dd>{money(yearSaved.saved)}</dd>
            </>
          )}
        </dl>
        <p>{RESERVE.rule}</p>
      </details>
    </section>
  );
};

export const Mes = () => {
  // The month on screen lives in the URL: a warning can link to it and reload keeps it.
  const picked = useSearch({ from: "/mes" }).m ?? null;
  const navigate = useNavigate({ from: "/mes" });
  const setPicked = (m: string | null) =>
    navigate({ search: m ? { m } : {}, replace: true, viewTransition: false });
  // A sideways swipe on the month's card turns the month, like the arrows above it.
  const touch = useRef<{ x: number; y: number } | null>(null);
  return (
    <WithProjection>
      {({ projection: p }) => {
        const nowKey = p.today.slice(0, 7);
        const keys = p.months.map((m) => key(m.year, m.month));
        const nowIdx = keys.indexOf(nowKey);
        const at = picked === null ? -1 : keys.indexOf(picked);
        const idx = at >= 0 ? at : Math.max(nowIdx, 0);
        const m = p.months[idx];
        if (!m)
          return (
            <section className="page-head empty-cards">
              <BrandMark width={64} className="quiet-mark" />
              <p className="muted">A planilha não tem meses para mostrar.</p>
            </section>
          );
        const name = monthName(m.month);
        const past = idx < nowIdx;
        // The sheet's own balance on the month's last day: a date, not a guess.
        const endLabel = past
          ? "Terminou com"
          : `Saldo em ${shortDate(`${key(m.year, m.month)}-${daysInMonth(m.year, m.month)}`)}`;
        const year = p.months.filter((x) => x.year === m.year);
        // A projection cached offline by an older version has no outflows yet.
        const outflows = m.outflows ?? [];
        const fixed = m.fixed ?? [];
        // The method's performance: did the month make or lose money. Missing on old caches,
        // and meaningless on months the sheet has no lines for.
        const moved = (x: MonthView) => x.entrada !== 0 || x.saida !== 0 || x.diario !== 0;
        const result = moved(m) ? (m.result ?? null) : null;
        // Saída under a "Reserva:" header; missing on caches from before it existed.
        const saved = m.saved ?? 0;
        // The method's totals: the share kept against its goal on a month that came or has
        // something planned to keep, and what a day really cost on one that came.
        const share =
          (m.savedShare ?? null) !== null && (idx <= nowIdx || saved > 0) ? m.savedShare : null;
        const daily = moved(m) ? (m.dailyAverage ?? null) : null;
        // Reserva lines still ahead of today are to keep, not kept yet.
        const savedLabel = !past && (m.savedToDate ?? saved) < saved ? TOTALS.toSave : TOTALS.saved;
        // A closed month keeps the wins its recap celebrated, for whoever looks back at it.
        const wins = past ? monthWins(p.months, m.year, m.month) : [];
        // The warnings Hoje leaves to Mês: all of them on today's month, each also on its own.
        const shownKey = key(m.year, m.month);
        const about = (i: Insight) => warningMonth(i, p.today) === shownKey;
        const warnings = (p.insights ?? []).filter(inMes).filter((i) => idx === nowIdx || about(i));
        return (
          <>
            <div className="month-nav">
              <button
                type="button"
                className="icon"
                onClick={() => setPicked(keys[idx - 1] ?? null)}
                disabled={idx === 0}
                aria-label="Mês anterior"
                aria-keyshortcuts="ArrowLeft"
              >
                <IconChevronLeft />
              </button>
              <h2 aria-live="polite">
                {capitalize(name)} {m.year}
              </h2>
              <button
                type="button"
                className="icon"
                onClick={() => setPicked(keys[idx + 1] ?? null)}
                disabled={idx === p.months.length - 1}
                aria-label="Próximo mês"
                aria-keyshortcuts="ArrowRight"
              >
                <IconChevron />
              </button>
            </div>

            <Board
              panels={{
                hero: (
                  <section
                    className="panel hero"
                    onTouchStart={(e) => {
                      const t = e.touches[0];
                      touch.current = t ? { x: t.clientX, y: t.clientY } : null;
                    }}
                    onTouchEnd={(e) => {
                      const start = touch.current;
                      const t = e.changedTouches[0];
                      touch.current = null;
                      if (!start || !t) return;
                      const dx = t.clientX - start.x;
                      if (Math.abs(dx) < 56 || Math.abs(dx) < 2 * Math.abs(t.clientY - start.y))
                        return;
                      const to = keys[dx < 0 ? idx + 1 : idx - 1];
                      if (to) setPicked(to);
                    }}
                  >
                    <div className="panel-head">
                      <h2>{endLabel}</h2>
                      {/* The what-if lives beside the balance it plays with (it left Hoje). */}
                      <Link
                        to="/simular"
                        className="text-link"
                        onClick={() => used("simular")}
                        aria-keyshortcuts="S"
                        title="Simular (S)"
                      >
                        Simular{"\u00a0"}
                        <span aria-hidden="true">›</span>
                      </Link>
                    </div>
                    <div className="figure-stack">
                      <BigMoney cents={m.endSheet} tone={m.endSheet < 0 ? "neg" : "plain"} />
                      {idx === nowIdx && <Evolution />}
                    </div>
                    <Columns
                      label={`Saldo no fim de cada mês de ${m.year}`}
                      selected={key(m.year, m.month)}
                      onSelect={setPicked}
                      items={year.map((x) => {
                        const k = key(x.year, x.month);
                        return {
                          key: k,
                          label: capitalize(monthName(x.month).charAt(0)),
                          value: x.endSheet,
                          description: `${capitalize(monthName(x.month))}: ${money(x.endSheet)}${k > nowKey ? ", previsão da planilha" : ""}`,
                          tone:
                            k === key(m.year, m.month)
                              ? k > nowKey
                                ? "outline"
                                : "ink"
                              : k > nowKey
                                ? "faint"
                                : undefined,
                        };
                      })}
                    />
                    {year.some((x) => key(x.year, x.month) > nowKey) && (
                      <p className="columns-key">
                        {/* A sample of the bar itself: "claras" read wrong in the dark theme. */}
                        <span className="swatch" aria-hidden="true" />
                        Previsão da planilha
                      </p>
                    )}
                    {result !== null && (
                      <p className="figure-line performance">
                        <span className="muted">
                          Saldo {result < 0 ? "desceu" : "subiu"} no mês
                        </span>
                        <strong className={result > 0 ? "pos" : result < 0 ? "neg" : undefined}>
                          {money(Math.abs(result))}
                        </strong>
                      </p>
                    )}
                    {share != null && (
                      <p className="figure-line total-line">
                        {/* Read share first, then what it counts. */}
                        <span className="sr-only">
                          {savedLabel}: {share}%. {saved > 0 && `${money(saved)}. `}
                          {TOTALS.goal}.
                        </span>
                        <span className="muted" aria-hidden="true">
                          {savedLabel}{" "}
                          <small>
                            {saved > 0 ? `${money(saved)} · ${TOTALS.goal}` : TOTALS.goal}
                          </small>
                        </span>
                        {/* Jade for a goal met, not for one only planned. */}
                        <strong
                          className={
                            share >= KEPT_GOAL && savedLabel === TOTALS.saved ? "pos" : undefined
                          }
                          aria-hidden="true"
                        >
                          {share}%
                        </strong>
                      </p>
                    )}
                    {daily !== null && (
                      <p className="figure-line total-line">
                        <span className="sr-only">
                          {TOTALS.daily}: {money(daily)}. {TOTALS.dailyCaption}.
                        </span>
                        <span className="muted" aria-hidden="true">
                          {TOTALS.daily} <small>{TOTALS.dailyCaption}</small>
                        </span>
                        <strong aria-hidden="true">{money(daily)}</strong>
                      </p>
                    )}
                    <Wins wins={wins} year={m.year} month={m.month} className="month-wins" />
                    <details className="formula">
                      <summary>
                        <IconChevron />
                        Ver extrato
                      </summary>
                      <dl className="ledger">
                        <dt>Começou com</dt>
                        <dd>{money(m.startBalance)}</dd>
                        <dt>Entradas</dt>
                        <dd className="pos">{signed(m.entrada, "+")}</dd>
                        <dt>Saídas</dt>
                        <dd>{signed(m.saida, "−")}</dd>
                        {/* Zero when the diário goes on the card: it is in the bills, under Saídas. */}
                        {m.diario !== 0 && (
                          <>
                            <dt>Diário</dt>
                            <dd>{signed(m.diario, "−")}</dd>
                          </>
                        )}
                        <dt className="total">{endLabel}</dt>
                        <dd className={`total${m.endSheet < 0 ? " neg" : ""}`}>
                          {money(m.endSheet)}
                        </dd>
                      </dl>
                      {result !== null && <p>{resultNote(result < 0)}</p>}
                      {saved > 0 && (
                        <>
                          <dl className="ledger">
                            <dt className="total">{TOTALS.cost}</dt>
                            <dd className="total">{money(m.livingCost)}</dd>
                          </dl>
                          <p>{TOTALS.costNote}</p>
                        </>
                      )}
                    </details>
                  </section>
                ),
                warnings: warnings.length > 0 && <AlertList items={warnings} here={about} />,
                thermo: (m.days ?? []).length > 0 && (
                  <Thermo
                    key={key(m.year, m.month)}
                    days={m.days}
                    year={m.year}
                    month={m.month}
                    today={p.today}
                    saving={p.saving}
                  />
                ),
                outflows: outflows.length > 0 && (
                  <Outflows
                    items={outflows}
                    fixed={fixed}
                    fixedTotal={m.fixedTotal ?? 0}
                    before={monthName(m.month === 1 ? 12 : m.month - 1)}
                    trend={(label) => outflowTrend(p.months, m.year, m.month, label)}
                  />
                ),
                // Missing on projections cached before it existed.
                reserve: p.reserve && (
                  <ReservePanel r={p.reserve} year={p.years?.find((y) => y.year === m.year)} />
                ),
              }}
              // Wide screens: each column takes the next panels in the phone's order.
              two={[
                ["hero", "warnings", "thermo"],
                ["outflows", "reserve"],
              ]}
              three={[["hero", "warnings"], ["thermo"], ["outflows", "reserve"]]}
            />
          </>
        );
      }}
    </WithProjection>
  );
};
