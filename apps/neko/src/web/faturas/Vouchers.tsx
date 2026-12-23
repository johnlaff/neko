import { type ReactNode, useState } from "react";
import type {
  VoucherBenefitView,
  VoucherCardView,
  VoucherDailyView,
  VoucherFilter,
  VoucherMonthView,
  VoucherRowView,
  VouchersView,
} from "../../shared/vouchers.ts";
import { Board } from "../Board.tsx";
import { BigMoney } from "../Figures.tsx";
import { maskMoney } from "../format.ts";
import { IconCart, IconMeal, IconPlus, IconStreak } from "../icons.tsx";
import { AleloMark } from "./AleloMark.tsx";
import { MonthHead, MonthLine, Older, OPEN_MONTHS } from "./Months.tsx";
import { RowBody } from "./Row.tsx";
import { Segments } from "./Segments.tsx";
import { VOUCHER_KINDS, voucherAmount, voucherDaily, voucherNote, voucherSums } from "./text.ts";

const KIND_ICONS: Record<VoucherRowView["kind"], () => ReactNode> = {
  refeicao: IconMeal,
  alimentacao: IconCart,
};

const Round = ({ warn = false, children }: { warn?: boolean; children: ReactNode }) => (
  <span className={warn ? "round-icon warn" : "round-icon"} aria-hidden="true">
    {children}
  </span>
);

/** A card of Alelo's in its own colour, the same in both themes: which it is and what it has. */
const Card = ({ card }: { card: VoucherCardView }) => {
  const Icon = KIND_ICONS[card.kind];
  return (
    <li className={`bank-card voucher-card ${card.kind}`}>
      <span className="voucher-card-top" aria-hidden="true">
        <AleloMark />
        <Icon />
      </span>
      <div>
        <h2>{card.name}</h2>
        <BigMoney cents={card.balance} />
      </div>
    </li>
  );
};

const Cards = ({ view }: { view: VouchersView }) => (
  <div className="stack-tight">
    <ul className="voucher-cards">
      {view.cards.map((c) => (
        <Card key={c.name} card={c} />
      ))}
    </ul>
    <p className="footnote">{view.source}. Para ler de novo, use o app do Neko.</p>
  </div>
);

/** When the next benefit comes and what Alelo suggests a day, each as Alelo says it. */
const Next = ({
  benefits,
  daily,
}: {
  benefits: readonly VoucherBenefitView[];
  daily: readonly VoucherDailyView[];
}) => (
  <ul className="panel rows lead">
    {benefits.map((b) => (
      <li key={b.title} className="buy">
        <div className="row-link">
          <RowBody
            icon={
              <Round warn={b.late}>
                <IconStreak />
              </Round>
            }
            name={b.title}
            value=""
            meta={b.note}
            chevron={false}
          />
        </div>
      </li>
    ))}
    {daily.map((d) => (
      <li key={d.name} className="buy">
        <div className="row-link">
          <RowBody
            icon={
              <Round>
                <IconMeal />
              </Round>
            }
            name={voucherDaily(d)}
            value=""
            meta={d.note}
            chevron={false}
          />
        </div>
      </li>
    ))}
  </ul>
);

const Move = ({ row, filter }: { row: VoucherRowView; filter: VoucherFilter }) => {
  const Icon = row.amount > 0 ? IconPlus : KIND_ICONS[row.kind];
  return (
    <li className="buy">
      <div className="row-link">
        <RowBody
          icon={
            <Round>
              <Icon />
            </Round>
          }
          name={maskMoney(row.title)}
          value={voucherAmount(row.amount)}
          meta={voucherNote(row, filter)}
          chevron={false}
        />
      </div>
    </li>
  );
};

const Moves = ({
  month,
  filter,
  className = "rows lead",
}: {
  month: VoucherMonthView;
  filter: VoucherFilter;
  className?: string;
}) => (
  <ul className={className}>
    {month.rows.map(
      (row, i) =>
        (filter === "tudo" || row.kind === filter) && (
          // biome-ignore lint/suspicious/noArrayIndexKey: a month's movements keep their order, and two can read the same
          <Move key={i} row={row} filter={filter} />
        ),
    )}
  </ul>
);

const Month = ({ month, filter }: { month: VoucherMonthView; filter: VoucherFilter }) => (
  <section className="points-month">
    <MonthHead name={month.name} sums={voucherSums(month.sums[filter])} />
    <Moves className="panel rows lead" month={month} filter={filter} />
  </section>
);

const FILTERS: readonly { key: VoucherFilter; label: string }[] = [
  { key: "tudo", label: "Tudo" },
  { key: "refeicao", label: VOUCHER_KINDS.refeicao },
  { key: "alimentacao", label: VOUCHER_KINDS.alimentacao },
];

const Statement = ({ view }: { view: VouchersView }) => {
  const [picked, setFilter] = useState<VoucherFilter>("tudo");
  const both = new Set(view.cards.map((c) => c.kind)).size > 1;
  // A new reading may leave one card, and then there is nothing to choose.
  const filter = both ? picked : "tudo";
  const months = view.months.filter(
    (m) => filter === "tudo" || m.rows.some((r) => r.kind === filter),
  );
  const older = months.slice(OPEN_MONTHS);
  return (
    <div className="stack points-months">
      {both && view.months.length > 0 && (
        <Segments
          legend="O que mostrar no extrato"
          options={FILTERS}
          value={filter}
          onChange={setFilter}
        />
      )}
      {months.slice(0, OPEN_MONTHS).map((m) => (
        <Month key={m.key} month={m} filter={filter} />
      ))}
      {older.length > 0 && (
        <Older>
          {older.map((m) => (
            <MonthLine key={m.key} name={m.name} note={voucherSums(m.sums[filter])}>
              <Moves month={m} filter={filter} />
            </MonthLine>
          ))}
        </Older>
      )}
      {months.length === 0 && <p className="footnote">Nenhum movimento no extrato.</p>}
      {months.length > 0 && <p className="footnote">{view.footnote}</p>}
    </div>
  );
};

/** Before the first reading: what the page will have, and that only the Android app can read it. */
const Unread = () => (
  <section className="panel voucher-unread">
    <AleloMark />
    <h2>Seu VR e seu VA aqui</h2>
    <p className="muted">
      Saldo, extrato e a data do próximo benefício, lidos no site da Alelo depois do seu login. Para
      ler, use Ver na Alelo no app do Neko.
    </p>
  </section>
);

/**
 * Faturas › Alelo (specs/012-alelo): what the VR and the VA have, when the next benefit comes and
 * where the money went, month by month, as last read on Alelo's site by the phone.
 */
export const Vouchers = ({ view }: { view: VouchersView }) =>
  view.cards.length === 0 ? (
    <Unread />
  ) : (
    <Board
      panels={{
        cards: <Cards view={view} />,
        next: <Next benefits={view.benefits} daily={view.daily} />,
        months: <Statement view={view} />,
      }}
      two={[["cards", "next"], ["months"]]}
    />
  );
