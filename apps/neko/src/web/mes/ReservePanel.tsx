import type { Reserve, ReserveSteps, YearTotals } from "@neko/engine";
import { BigMoney } from "../Figures.tsx";
import { money } from "../format.ts";
import { IconChevron, IconPiggy } from "../icons.tsx";
import { costLabel, goalName, RESERVE, stepLeft, stepsMeta, stepsRule } from "../learn.ts";

/**
 * The method's emergency reserve, goal by goal. At a glance: what the sheet shows as kept, the five
 * goals by name and how far the next one is. Behind "Como funciona": how to start, the months
 * behind the cost of living and the method's rule.
 */
export const ReservePanel = ({
  r,
  steps: s,
  year,
}: {
  r: Reserve;
  steps: ReserveSteps;
  year: YearTotals | undefined;
}) => {
  const kept = r.kept > 0;
  const left = stepLeft(s, r.kept);
  // Shown only when it adds something: with everything kept this year it repeats the total.
  const yearSaved = year && year.saved > 0 && year.saved !== r.kept ? year : null;
  return (
    <section className={`panel reserve${kept ? "" : " empty"}`} aria-labelledby="h-reserve">
      <div className="reserve-head">
        <span className="row-icon" aria-hidden="true">
          <IconPiggy />
        </span>
        {/* The month's news about the reserve lands here, keys included. */}
        <h2 id="h-reserve" tabIndex={-1}>
          {RESERVE.title}
        </h2>
        <p className="meta">{stepsMeta(s, r.kept)}</p>
      </div>
      {kept && (
        <div className="reserve-kept">
          <BigMoney cents={r.kept} tone="plain" />
          <p>{RESERVE.kept}</p>
        </div>
      )}
      <ol className="goals">
        {s.steps.map((g, i) => (
          <li
            key={g.months ?? 0}
            className={i < s.reached ? "on" : g === s.next ? "next" : undefined}
          >
            <i aria-hidden="true" />
            <span>
              {goalName(g)}
              <span className="sr-only">
                {i < s.reached ? ", cumprida" : g === s.next ? ", próxima meta" : ""}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p className={kept ? "reserve-next" : "reserve-what"}>
        {left.before}
        {left.amount && <strong>{left.amount}</strong>}
        {left.after}
      </p>
      {kept ? (
        <dl className="reserve-facts">
          <div>
            <dt>{RESERVE.cost}</dt>
            <dd>{money(r.cost)}</dd>
          </div>
          {yearSaved && (
            <div>
              <dt>Guardado em {yearSaved.year}</dt>
              <dd>{money(yearSaved.saved)}</dd>
            </div>
          )}
        </dl>
      ) : (
        <p className="reserve-start">{RESERVE.start}</p>
      )}
      <details className="formula">
        <summary>
          <IconChevron />
          {RESERVE.more}
        </summary>
        {!kept && <p>{RESERVE.empty}</p>}
        <p>{stepsRule(s)}</p>
        <p>
          {costLabel(r.costMonths)}: {money(r.cost)}.
        </p>
        <p>{RESERVE.rule}</p>
      </details>
    </section>
  );
};
