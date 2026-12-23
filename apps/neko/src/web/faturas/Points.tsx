import { Fragment, type ReactNode, useState } from "react";
import type {
  PointsExpiryMonth,
  PointsExpiryView,
  PointsIcon,
  PointsMonthView,
  PointsRowView,
  PointsView,
} from "../../shared/points.ts";
import { Board } from "../Board.tsx";
import { IconBag, IconCar, IconCard, IconClock, IconDiff, IconGift } from "../icons.tsx";
import { useValuesHidden } from "../privacy.ts";
import { Sheet } from "../Sheet.tsx";
import { LiveloMark } from "./LiveloMark.tsx";
import { RowBody } from "./Row.tsx";
import {
  buyDay,
  EXPIRY,
  points,
  pointsNet,
  pointsSums,
  pointsText,
  pointsWord,
  signedPoints,
} from "./text.ts";

const ICONS: Record<PointsIcon, () => ReactNode> = {
  cartao: IconCard,
  viagem: IconCar,
  compra: IconBag,
  troca: IconGift,
  ajuste: IconDiff,
};

const Tile = ({ icon }: { icon: PointsIcon }) => {
  const Icon = ICONS[icon];
  return (
    <span className="round-icon" aria-hidden="true">
      <Icon />
    </span>
  );
};

/** The balance as the bills are drawn, a card in Livelo's colour, white on it in both themes. */
const Balance = ({ view }: { view: PointsView }) => {
  const hidden = useValuesHidden();
  return (
    <section className="bank-card of-page points-card">
      <span className="bank-card-top">
        <LiveloMark />
      </span>
      <div>
        <h2>Seu saldo</h2>
        <p className="points-figure">
          <span className="sr-only">{hidden ? "valor escondido" : pointsText(view.balance)}</span>
          <b aria-hidden="true">{points(view.balance)}</b>
          <span aria-hidden="true">{pointsWord(view.balance)}</span>
        </p>
      </div>
      <p>{view.source}</p>
    </section>
  );
};

const Clock = ({ warn }: { warn: boolean }) => (
  <span className={warn ? "round-icon warn" : "round-icon"} aria-hidden="true">
    <IconClock />
  </span>
);

/**
 * What expires next, which opens the year month by month when the phone read it; or where to see it:
 * only the Android app can open Livelo's page and read it, so here the card says so.
 */
const Expiry = ({ expiry, onOpen }: { expiry: PointsExpiryView | null; onOpen: () => void }) => {
  const opens = Boolean(expiry?.detail);
  const body = (
    <RowBody
      icon={<Clock warn={expiry?.soon === true} />}
      name={expiry?.title ?? EXPIRY}
      value={expiry?.points ? points(expiry.points) : ""}
      meta={expiry?.note ?? "Para ver aqui, use Ver na Livelo no app do Neko."}
      chevron={opens}
    />
  );
  return (
    <ul className="panel rows lead points-expiry">
      <li className="buy">
        {opens ? (
          <button type="button" className="row-link" aria-haspopup="dialog" onClick={onOpen}>
            {body}
          </button>
        ) : (
          <div className="row-link">{body}</div>
        )}
      </li>
    </ul>
  );
};

/** A month on one line. With more to say of it, it opens under itself. */
const MonthLine = ({
  name,
  value,
  note,
  children,
}: {
  name: string;
  value: string;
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

/** The year of what expires, a month a line; one with several days opens them. */
const Lapses = ({ months }: { months: readonly PointsExpiryMonth[] }) => (
  <ul className="rows month-lines">
    {months.map((m) => (
      <MonthLine key={m.key} name={m.name} value={points(m.points)} note={m.note}>
        {m.days.length > 0 && (
          <dl className="month-days">
            {m.days.map((d) => (
              <Fragment key={d.name}>
                <dt>{d.name}</dt>
                <dd>{points(d.points)}</dd>
              </Fragment>
            ))}
          </dl>
        )}
      </MonthLine>
    ))}
  </ul>
);

const Move = ({ row, onPick }: { row: PointsRowView; onPick: () => void }) => {
  const body = (
    <RowBody
      icon={<Tile icon={row.icon} />}
      name={row.title}
      value={signedPoints(row.points)}
      meta={row.note}
      chevron={row.detail !== null}
    />
  );
  return (
    <li className="buy">
      {row.detail ? (
        <button type="button" className="row-link" aria-haspopup="dialog" onClick={onPick}>
          {body}
        </button>
      ) : (
        <div className="row-link">{body}</div>
      )}
    </li>
  );
};

const Moves = ({
  month,
  className = "rows lead",
  onPick,
}: {
  month: PointsMonthView;
  className?: string;
  onPick: (row: PointsRowView) => void;
}) => (
  <ul className={className}>
    {month.rows.map((row, i) => (
      <Move
        // biome-ignore lint/suspicious/noArrayIndexKey: a month's movements keep their order, and two can read the same
        key={i}
        row={row}
        onPick={() => onPick(row)}
      />
    ))}
  </ul>
);

const Month = ({
  month,
  onPick,
}: {
  month: PointsMonthView;
  onPick: (row: PointsRowView) => void;
}) => (
  <section className="points-month">
    <div className="points-month-head">
      <h2>{month.name}</h2>
      <span className="meta">{pointsSums(month)}</span>
    </div>
    <Moves className="panel rows lead" month={month} onPick={onPick} />
  </section>
);

/** Months open on the page; the ones before them take a line each. */
const OPEN_MONTHS = 2;

/**
 * Faturas › Pontos Livelo (specs/011-pontos): how many points there are and where that comes from,
 * what expires next, then what came in and went out, month by month, a year back. A partner with more
 * than one credit in a month is one line, and opens each of them.
 */
export const Points = ({ view, today }: { view: PointsView; today: string }) => {
  // By name, so a credit that arrives while the sheet is open enters it too.
  const [at, setAt] = useState<{ month: string; title: string } | null>(null);
  const [expiring, setExpiring] = useState(false);
  const picked = view.months
    .find((m) => m.key === at?.month)
    ?.rows.find((r) => r.detail !== null && r.title === at?.title);
  const pick = (month: PointsMonthView) => (row: PointsRowView) =>
    setAt({ month: month.key, title: row.title });
  const older = view.months.slice(OPEN_MONTHS);
  const lapses = view.expiry?.detail;
  return (
    <>
      <Board
        panels={{
          balance: <Balance view={view} />,
          expiry: <Expiry expiry={view.expiry} onOpen={() => setExpiring(true)} />,
          months: (
            <div className="stack points-months">
              {view.months.slice(0, OPEN_MONTHS).map((m) => (
                <Month key={m.key} month={m} onPick={pick(m)} />
              ))}
              {older.length > 0 && (
                <section className="points-month">
                  <div className="points-month-head">
                    <h2>Meses anteriores</h2>
                  </div>
                  <ul className="panel rows month-lines">
                    {older.map((m) => (
                      <MonthLine
                        key={m.key}
                        name={m.name}
                        value={pointsNet(m)}
                        note={m.out > 0 ? pointsSums({ in: 0, out: m.out }) : ""}
                      >
                        <Moves month={m} onPick={pick(m)} />
                      </MonthLine>
                    ))}
                  </ul>
                </section>
              )}
              {view.footnote && <p className="footnote">{view.footnote}</p>}
            </div>
          ),
        }}
        two={[["balance", "expiry"], ["months"]]}
      />
      <Sheet
        open={expiring && Boolean(lapses)}
        title="Pontos a vencer"
        item={
          lapses && (
            <div className="item-head">
              <Clock warn={view.expiry?.soon === true} />
              <div className="row-lines">
                <div className="row-line">
                  <h2>Pontos a vencer</h2>
                  <b>{points(lapses.points)}</b>
                </div>
                <span className="meta">{lapses.note}</span>
              </div>
            </div>
          )
        }
        onClose={() => setExpiring(false)}
      >
        {lapses && <Lapses months={lapses.months} />}
      </Sheet>
      <Sheet
        open={picked !== undefined}
        title={picked?.title ?? "Pontos"}
        item={
          picked && (
            <div className="item-head">
              <Tile icon={picked.icon} />
              <div className="row-lines">
                <div className="row-line">
                  <h2>{picked.title}</h2>
                  <b>{signedPoints(picked.points)}</b>
                </div>
                <span className="meta">{picked.detail?.note}</span>
              </div>
            </div>
          )
        }
        onClose={() => setAt(null)}
      >
        <dl className="ledger">
          {picked?.detail?.each.map((c, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two rides of a day can give the same points
            <Fragment key={i}>
              <dt>{buyDay(c.date, today)}</dt>
              <dd>{signedPoints(c.points)}</dd>
            </Fragment>
          ))}
        </dl>
      </Sheet>
    </>
  );
};
