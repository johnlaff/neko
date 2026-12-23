import type { ReactNode } from "react";
import { RowBody } from "./Row.tsx";

/** What a statement by month shares: Pontos Livelo and Alelo. */

/** Months open on the page; the ones before them take a line each ([Older]). */
export const OPEN_MONTHS = 2;

/** A month's name over its movements, and beside it what came in and went out. */
export const MonthHead = ({ name, sums = "" }: { name: string; sums?: string }) => (
  <div className="points-month-head">
    <h2>{name}</h2>
    {sums && <span className="meta">{sums}</span>}
  </div>
);

/** A month on one line. With more to say of it, it opens under itself. */
export const MonthLine = ({
  name,
  value = "",
  note,
  children,
}: {
  name: string;
  value?: string;
  note: string;
  children?: ReactNode;
}) => {
  const line = <RowBody name={name} value={value} meta={note} chevron={Boolean(children)} />;
  return (
    <li>
      {children ? (
        <details>
          <summary className="row-link">{line}</summary>
          {children}
        </details>
      ) : (
        <div className="row-link">{line}</div>
      )}
    </li>
  );
};

/** The months before the open ones, each a [MonthLine]. */
export const Older = ({ children }: { children: ReactNode }) => (
  <section className="points-month">
    <MonthHead name="Meses anteriores" />
    <ul className="panel rows month-lines">{children}</ul>
  </section>
);
