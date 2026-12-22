import { KEPT_GOAL } from "@neko/engine";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { type ReactNode, useMemo, useState } from "react";
import { type MonthItem, type MonthsView, monthsView } from "../../shared/screens.ts";
import { warningMonth } from "../../shared/today.ts";
import type { Story as StoryData } from "../../shared/types.ts";
import { api, type ProjectionResponse } from "../api.ts";
import { Board } from "../Board.tsx";
import { BrandMark } from "../BrandMark.tsx";
import { maskMoney, money, monthName, readAtLabel, shortDate, signed } from "../format.ts";
import { IconChevron, IconPiggy, IconPlay } from "../icons.tsx";
import { resultNote, TOTALS } from "../learn.ts";
import { DayLine } from "../mes/DayLine.tsx";
import {
  MesFrame,
  MonthAnswer,
  MonthNav,
  MonthStrip,
  monthSaid,
  ResultChip,
  SimulateChip,
  YearBars,
} from "../mes/MonthTop.tsx";
import { News } from "../mes/News.tsx";
import { Outflows } from "../mes/Outflows.tsx";
import { ReservePanel } from "../mes/ReservePanel.tsx";
import { blueRun, keptNote, reserveReached, resultLabel, topLabel } from "../mesText.ts";
import { Story } from "../moments/Story.tsx";
import { useValuesHidden } from "../privacy.ts";
import { WithProjection } from "../useProjection.tsx";

/** How the current month's end moved since the first reading of the month. */
const Evolution = () => {
  const history = useQuery({ queryKey: ["history"], queryFn: api.history });
  const first = history.data?.points[0];
  const delta = history.data?.delta ?? null;
  if (!first || delta === null) return null;
  // Against the month's end as the sheet showed it on the first reading, and saying so: it never
  // reads as money the balance gained this month (that is "Saldo subiu" or "caiu").
  const day = shortDate(first.today);
  return (
    <p>
      {delta === 0
        ? `O fim do mês é igual ao previsto em ${day}.`
        : `O fim do mês está ${money(Math.abs(delta))} ${delta > 0 ? "acima" : "abaixo"} do previsto em ${day}.`}
    </p>
  );
};

const Stat = ({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string | undefined;
  tone?: "pos" | "neg" | undefined;
}) => (
  <div>
    <dt>{label}</dt>
    <dd className={tone}>{value}</dd>
    {note && <dd className="note">{note}</dd>}
  </div>
);

/** The method's totals, one card each: what the balance did, what was kept, what a day cost. */
const Stats = ({ m }: { m: MonthItem }) => {
  // Reserva lines still ahead of today are to keep, not kept yet.
  const toSave = !m.past && m.savedToDate < m.saved;
  // On a month that came, or one with something planned to keep.
  const kept = m.savedShare !== null && (!m.future || m.saved > 0);
  const blue = m.wins.find((w) => w.kind === "blue");
  const run = blue && blueRun(blue.months);
  const items = [
    // A closed month's top already says it.
    !m.past && m.result !== null && (
      <Stat
        key="result"
        label={resultLabel(m.result, m.future)}
        value={money(Math.abs(m.result))}
        tone={m.result < 0 ? "neg" : m.result > 0 ? "pos" : undefined}
      />
    ),
    kept && (
      <Stat
        key="kept"
        label={toSave ? TOTALS.toSave : TOTALS.saved}
        value={money(m.saved)}
        note={keptNote(m.savedShare)}
        // Jade for a goal met, not for one only planned.
        tone={!toSave && (m.savedShare ?? 0) >= KEPT_GOAL ? "pos" : undefined}
      />
    ),
    m.result !== null && m.dailyAverage !== null && (
      <Stat
        key="daily"
        label={TOTALS.daily}
        value={money(m.dailyAverage)}
        note={m.past ? TOTALS.dailyCaption : undefined}
      />
    ),
    run && <Stat key="blue" label="No azul" value={run.value} note={run.note} />,
  ].filter(Boolean);
  return items.length > 0 ? <dl className="stat-cards">{items}</dl> : null;
};

/** The month line by line, closing on the same number as the top. */
const Extrato = ({ m, now, readAt }: { m: MonthItem; now: boolean; readAt: string }) => (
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
      <dt className="total">{topLabel(m)}</dt>
      <dd className={`total${m.endSheet < 0 ? " neg" : ""}`}>{money(m.endSheet)}</dd>
    </dl>
    {now && <Evolution />}
    {m.result !== null && m.result !== 0 && <p>{resultNote(m.result < 0)}</p>}
    {m.saved > 0 && (
      <>
        <dl className="ledger">
          <dt className="total">{TOTALS.cost}</dt>
          <dd className="total">{money(m.livingCost)}</dd>
        </dl>
        <p>{TOTALS.costNote}</p>
      </>
    )}
    <p className="read-foot">Planilha lida {readAtLabel(readAt)}</p>
  </details>
);

/** Down to the reserve's card, keys and all. */
const toReserve = () => {
  const card = document.getElementById("h-reserve");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  card?.closest(".panel")?.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  card?.focus({ preventScroll: true });
};

/** The way back into a story: a closed month's own, or a moment told in the last days. */
const StoryButton = ({ story, children }: { story: StoryData; children: ReactNode }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="soft wide" onClick={() => setOpen(true)}>
        <IconPlay />
        {children}
      </button>
      {open && <Story story={story} onClose={() => setOpen(false)} />}
    </>
  );
};

/** The moments told in the last week, to see again on today's month. */
const Again = ({ stories }: { stories: readonly StoryData[] }) => {
  useValuesHidden();
  return (
    <div className="closed-month">
      {stories.map((s) => (
        <StoryButton key={s.id} story={s}>
          {maskMoney(s.name)}
        </StoryButton>
      ))}
    </div>
  );
};

/** What a closed month leaves to celebrate: the reserve's new goal, and its story. */
const Closed = ({ m, reserve }: { m: MonthItem; reserve: boolean }) => {
  const goal = m.wins.find((w) => w.kind === "reserve");
  const reached = goal && reserveReached(goal.months, m);
  const words = reached && (
    <>
      <span className="row-icon" aria-hidden="true">
        <IconPiggy />
      </span>
      <span className="alert-text">
        <strong>{reached.title}</strong>
        <span>{reached.detail}</span>
      </span>
    </>
  );
  return (
    <div className="closed-month">
      {words &&
        (reserve ? (
          <button type="button" className="panel reached" onClick={toReserve}>
            {words}
            <IconChevron />
          </button>
        ) : (
          <div className="panel reached">{words}</div>
        ))}
      {m.story && <StoryButton story={m.story}>Ver o resumo de {monthName(m.month)}</StoryButton>}
    </div>
  );
};

/** One panel's shape while the sheet is first read. */
const PanelShape = () => (
  <div className="panel">
    <i className="line short" />
    {[0, 1, 2].map((n) => (
      <div key={n} className="sk-item">
        <i className="dot" />
        <i className="line" />
      </div>
    ))}
  </div>
);

const mesLoading = (
  <MesFrame
    tone="neutral"
    stage="reading"
    nav={<i className="sk pill-shape" aria-hidden="true" />}
    answer={
      <div className="month-answer" aria-hidden="true">
        <p className="month-label">
          <i className="sk w-title" />
        </p>
        <span className="big-money">
          <span className="int">
            <i className="sk w-figure" />
          </span>
        </span>
      </div>
    }
  >
    <div className="skeleton board-shape" aria-hidden="true">
      <PanelShape />
      <PanelShape />
      <PanelShape />
    </div>
  </MesFrame>
);

const Months = ({ view, readAt }: { view: MonthsView; readAt: string }) => {
  // The month on screen lives in the URL: a warning can link to it and reload keeps it.
  const picked = useSearch({ from: "/mes" }).m ?? null;
  const navigate = useNavigate({ from: "/mes" });
  const { months, current } = view;
  const at = months.findIndex((m) => m.key === picked);
  const idx = at >= 0 ? at : months.findIndex((m) => m.key === current);
  const m = months[idx];
  if (!m)
    return (
      <MesFrame
        tone="neutral"
        stage="answer"
        answer={
          <section className="page-head empty-cards">
            <BrandMark width={64} className="quiet-mark" />
            <p className="muted">A planilha não tem meses para mostrar.</p>
          </section>
        }
      />
    );
  const open = (key: string) =>
    navigate({
      search: key === current ? {} : { m: key },
      replace: true,
      viewTransition: false,
      resetScroll: false,
    });
  const step = (by: 1 | -1) => {
    const to = months[idx + by];
    return to ? () => open(to.key) : null;
  };
  const now = m.key === view.today.slice(0, 7);
  // Every warning on today's month, each also on its own.
  const warnings = view.warnings.filter((i) => now || warningMonth(i, view.today) === m.key);
  const bars = (
    <YearBars months={months.filter((x) => x.year === m.year)} shown={m} onPick={open} />
  );
  const extrato = <Extrato m={m} now={now} readAt={readAt} />;
  const panels: Record<
    "year" | "stats" | "closed" | "news" | "days" | "outflows" | "reserve",
    ReactNode
  > = {
    // A closed month's year is in its top.
    year: !m.past && <section className="panel">{bars}</section>,
    stats: <Stats m={m} />,
    closed: now
      ? view.moments.length > 0 && <Again stories={view.moments} />
      : (m.story || m.wins.some((w) => w.kind === "reserve")) && (
          <Closed key={m.key} m={m} reserve={view.steps !== null} />
        ),
    news: warnings.length > 0 && <News items={warnings} months={months} shown={m.key} />,
    days:
      m.days.length > 0 ? (
        <DayLine
          key={m.key}
          month={m}
          now={now ? Number(view.today.slice(8)) : null}
          foot={extrato}
        />
      ) : (
        <section className="panel">{extrato}</section>
      ),
    outflows: m.outflows.length > 0 && <Outflows key={m.key} month={m} />,
    reserve: view.reserve && view.steps && (
      <ReservePanel
        r={view.reserve}
        steps={view.steps}
        year={view.years.find((y) => y.year === m.year)}
      />
    ),
  };
  return (
    <MesFrame
      tone={m.state.tone}
      said={monthSaid(m)}
      stage="answer"
      strip={<MonthStrip month={m} />}
      nav={<MonthNav month={m} back={step(-1)} ahead={step(1)} />}
      answer={<MonthAnswer month={m} />}
      chip={m.past ? m.result !== null && <ResultChip result={m.result} /> : <SimulateChip />}
      foot={m.past && bars}
      onTurn={(by) => step(by)?.()}
    >
      <Board
        panels={panels}
        // Wide screens: each column takes the next panels in the phone's order, split where the
        // columns end closest together.
        two={[
          ["year", "stats", "closed", "news", "days"],
          ["outflows", "reserve"],
        ]}
        three={[["year", "stats", "closed", "news"], ["days", "outflows"], ["reserve"]]}
      />
    </MesFrame>
  );
};

/** Mês answers one question: does the balance hold until the end of the month? */
const MesView = ({ data }: { data: ProjectionResponse }) => {
  const view = useMemo(() => monthsView(data), [data]);
  return <Months view={view} readAt={view.readAt} />;
};

export const Mes = () => (
  <WithProjection
    loading={mesLoading}
    failed={(error) => (
      <MesFrame tone="neutral" stage="error">
        {error}
      </MesFrame>
    )}
  >
    {(data) => <MesView data={data} />}
  </WithProjection>
);
