import type { Insight } from "@neko/engine";
import { Link } from "@tanstack/react-router";
import type { MonthItem } from "../../shared/screens.ts";
import { IconChevron, IconMonth, IconReceipt, IconTrendDown, IconTrendUp } from "../icons.tsx";
import { monthNews } from "../mesText.ts";

/** Warnings in view, the worst first; the rest wait behind one line, as on Hoje. */
const SHOWN = 2;

const ICON: Partial<Record<Insight["kind"], () => React.JSX.Element>> = {
  "month-negative": IconTrendDown,
  "income-committed": IconReceipt,
  "no-spending-ahead": IconMonth,
  "fixed-up": IconTrendUp,
};

/** The link leaves with its warning once its month opens: the keys go to the screen's name. */
const toTop = () =>
  document.querySelector<HTMLElement>(".month-head h1")?.focus({ preventScroll: true });

/**
 * What the sheet already says of a month ahead: whose month, what happens, why, and the way there.
 * One neutral card, the colour only on the icon.
 */
export const News = ({
  items,
  months,
  shown,
}: {
  items: readonly Insight[];
  months: readonly MonthItem[];
  /** The month on screen: a warning about it has nowhere else to go. */
  shown: string;
}) => {
  const news = items.flatMap((i) => {
    const text = monthNews(i, months);
    if (!text) return [];
    const month =
      "month" in i && "year" in i ? `${i.year}-${String(i.month).padStart(2, "0")}` : "";
    // The top and the totals of the month on screen already say this one.
    if (i.kind === "month-negative" && month === shown) return [];
    return [{ kind: i.kind, month, ...text }];
  });
  if (news.length === 0) return null;
  const rows = (list: typeof news) => (
    <ul>
      {list.map((n) => {
        const Icon = ICON[n.kind] ?? IconMonth;
        return (
          <li key={`${n.kind}-${n.month}`} className="month-news">
            <span className="row-icon" aria-hidden="true">
              <Icon />
            </span>
            <div className="news-text">
              <p className="meta">{n.about}</p>
              <h2>{n.title}</h2>
              <p>{n.detail}</p>
              {n.go && n.month !== shown && (
                <Link to="/mes" search={{ m: n.month }} className="text-link" onClick={toTop}>
                  {n.go}
                  {"\u00a0"}
                  <span aria-hidden="true">›</span>
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
  const rest = news.slice(SHOWN);
  return (
    <section className="panel alerts" aria-label="Avisos">
      {rows(news.slice(0, SHOWN))}
      {rest.length > 0 && (
        <details className="more-alerts">
          <summary>
            <IconChevron />
            {rest.length === 1 ? "Mais 1 aviso" : `Mais ${rest.length} avisos`}
          </summary>
          {rows(rest)}
        </details>
      )}
    </section>
  );
};
