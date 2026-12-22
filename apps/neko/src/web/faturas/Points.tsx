import { Fragment, type ReactNode, useState } from "react";
import type {
  PointsIcon,
  PointsMonthView,
  PointsRowView,
  PointsView,
} from "../../shared/points.ts";
import { Board } from "../Board.tsx";
import { IconBag, IconCar, IconCard, IconDiff, IconGift } from "../icons.tsx";
import { useValuesHidden } from "../privacy.ts";
import { Sheet } from "../Sheet.tsx";
import { LiveloMark } from "./LiveloMark.tsx";
import { RowBody } from "./Row.tsx";
import {
  buyDay,
  points,
  pointsSince,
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
    <ul className="panel rows lead">
      {month.rows.map((row, i) => (
        <Move
          // biome-ignore lint/suspicious/noArrayIndexKey: a month's movements keep their order, and two can read the same
          key={i}
          row={row}
          onPick={() => onPick(row)}
        />
      ))}
    </ul>
  </section>
);

/**
 * Faturas › Pontos Livelo (specs/011-pontos): how many points there are and where that comes from,
 * then what came in and went out, month by month. A partner with more than one credit in a month is
 * one line, and opens each of them.
 */
export const Points = ({ view, today }: { view: PointsView; today: string }) => {
  // By name, so a credit that arrives while the sheet is open enters it too.
  const [at, setAt] = useState<{ month: string; title: string } | null>(null);
  const picked = view.months
    .find((m) => m.key === at?.month)
    ?.rows.find((r) => r.detail !== null && r.title === at?.title);
  return (
    <>
      <Board
        panels={{
          balance: <Balance view={view} />,
          months: (
            <div className="stack points-months">
              {view.months.map((m) => (
                <Month
                  key={m.key}
                  month={m}
                  onPick={(row) => setAt({ month: m.key, title: row.title })}
                />
              ))}
              {view.since && <p className="footnote">{pointsSince(view.since, today)}</p>}
            </div>
          ),
        }}
        two={[["balance"], ["months"]]}
      />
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
