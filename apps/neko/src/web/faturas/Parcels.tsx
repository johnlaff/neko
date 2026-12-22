import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { ParcelPlanView, ParcelSideView, ParcelsView } from "../../shared/screens.ts";
import { Board } from "../Board.tsx";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { BigMoney } from "../Figures.tsx";
import { bankLineName, capitalize, money } from "../format.ts";
import { IconAlert, IconChevron } from "../icons.tsx";
import { Sheet } from "../Sheet.tsx";
import { useKept } from "../useKept.ts";
import { ItemHead, OwnerForm } from "./Owner.tsx";
import { RowBody } from "./Row.tsx";
import { Segments } from "./Segments.tsx";
import {
  initialOf,
  listed,
  monthAfter,
  monthOf,
  monthYear,
  personInitial,
  plural,
  shortMonth,
} from "./text.ts";

/** A plan's name, without the bank's "05/10". */
const planName = (p: Pick<ParcelPlanView, "description" | "installments">) =>
  bankLineName({ description: p.description, installment: p.installments });

const planKey = (p: ParcelPlanView) => `${p.card}|${p.description}|${p.first}|${p.amount}`;

/** More months than this do not fit a phone's width one by one, each with its name. */
const LONG_PLAN = 8;

/** Every month of a plan, first to last. */
const planMonths = (p: ParcelPlanView) =>
  Array.from({ length: p.installments }, (_, i) => monthAfter(p.first, i));

/** Paid, this month's and still to come, for the timeline. */
const stepOf = (p: ParcelPlanView, i: number) =>
  i < p.installment - 1 ? "paid" : i === p.installment - 1 ? "now" : undefined;

/** How much of a split purchase is this side's: `sua metade`, `metade`, `uma parte`. */
const shareText = (p: ParcelPlanView, own: boolean) => {
  if (p.share === null) return null;
  const half =
    p.part === Math.round(p.amount / 2) || p.part === p.amount - Math.round(p.amount / 2);
  return half ? (own ? "sua metade" : "metade") : own ? "sua parte" : "uma parte";
};

const PlanRow = ({
  p,
  own,
  oneCard,
  onPick,
}: {
  p: ParcelPlanView;
  own: boolean;
  /** Every plan is on the same card: the card's name would only repeat. */
  oneCard: boolean;
  onPick: () => void;
}) => {
  const at =
    p.installment === 0
      ? `Primeira em ${monthYear(p.first)}`
      : `Parcela ${p.installment} de ${p.installments}`;
  const meta = [at, shareText(p, own), oneCard ? null : p.card].filter(Boolean).join(" · ");
  return (
    <li className="buy plan">
      <button
        type="button"
        className="row-link"
        aria-haspopup="dialog"
        aria-label={`${planName(p)}, ${money(p.part)} por mês, ${meta}, até ${monthYear(p.last)}: abrir`}
        onClick={onPick}
      >
        <RowBody
          icon={
            <span className="avatar" aria-hidden="true">
              <CategoryIcon text={p.description} fallback={initialOf(planName(p))} />
            </span>
          }
          name={planName(p)}
          value={money(p.part)}
          meta={meta}
          valueMeta={`Até ${monthYear(p.last)}`}
          chevron={false}
        >
          {/* One piece per parcel, filled up to this month's: the words over it say the same. */}
          <span className="plan-track" aria-hidden="true">
            {planMonths(p).map((m, i) => (
              <i key={m} className={i < p.installment ? "on" : undefined} />
            ))}
          </span>
        </RowBody>
      </button>
    </li>
  );
};

/** One plan: its timeline, what was paid and what is left, and whose it is. */
const PlanDetail = ({
  p,
  side,
  month,
  people,
  onDone,
}: {
  p: ParcelPlanView;
  side: string | null;
  month: string;
  people: readonly string[];
  onDone: () => void;
}) => {
  const left = p.installments - Math.max(1, p.installment) + 1;
  const leftLabel =
    p.installment === 0
      ? plural(left, "parcela a pagar", "parcelas a pagar")
      : left === 1
        ? `Falta só a de ${monthOf(month)}`
        : `${left} a pagar, com a de ${monthOf(month)}`;
  return (
    <>
      <div
        className={p.installments > LONG_PLAN ? "plan-long" : "plan-steps"}
        role="img"
        aria-label={`${p.installment === 0 ? "Nenhuma parcela paga" : `Parcela ${p.installment} de ${p.installments}`}, de ${monthYear(p.first)} a ${monthYear(p.last)}`}
      >
        {p.installments > LONG_PLAN ? (
          <>
            <div className="plan-track">
              {planMonths(p).map((m, i) => (
                <i key={m} className={stepOf(p, i)} />
              ))}
            </div>
            <p>
              <span>{capitalize(monthYear(p.first))}</span>
              <span>{capitalize(monthYear(p.last))}</span>
            </p>
          </>
        ) : (
          <div className="plan-line">
            {planMonths(p).map((m, i) => (
              <span key={m} className={stepOf(p, i)}>
                <i />
                {shortMonth(m)}
              </span>
            ))}
          </div>
        )}
      </div>
      <dl className="ledger">
        {p.part !== p.amount && (
          <>
            <dt>{side === null ? "Sua parte por mês" : `${side} paga por mês`}</dt>
            <dd>{money(p.part)}</dd>
          </>
        )}
        {p.installment > 1 && (
          <>
            <dt>{plural(p.installment - 1, "parcela paga", "parcelas pagas")}</dt>
            <dd>{money(p.paid)}</dd>
          </>
        )}
        <dt>{leftLabel}</dt>
        <dd>{money(p.left)}</dd>
        <dt>Última parcela</dt>
        <dd>{monthYear(p.last)}</dd>
      </dl>
      {p.theirCard ? (
        <p className="hint">
          {p.person && p.person !== p.card
            ? `Está no ${p.card}, e a fatura desse cartão já é toda de ${p.person}.`
            : "A fatura desse cartão já é toda de outra pessoa."}
        </p>
      ) : (
        p.key && (
          <OwnerForm
            markKey={p.key}
            amount={p.amount}
            current={p.person ? { person: p.person, share: p.share } : null}
            installment={p.installment}
            installments={p.installments}
            monthly={false}
            people={people}
            onDone={onDone}
          />
        )
      )}
      {p.installment > 0 && (
        <Link className="text-link" to="/faturas" search={{ m: month, cartao: p.card }}>
          Ver na fatura de {monthOf(month)}
          {"\u00a0"}
          <span aria-hidden="true">›</span>
        </Link>
      )}
    </>
  );
};

/** When each plan ends, down a line: what leaves the bills, and the month they are free of it. */
const Ends = ({ side }: { side: ParcelSideView }) => {
  const names = (plans: readonly ParcelPlanView[]) => listed(plans.map(planName));
  const last = (n: number) => (n === 1 ? "Última parcela de" : "Últimas parcelas de");
  return (
    <section className="panel ends-panel">
      <h2>Quando acabam</h2>
      <ol className="ends">
        {side.ended && (
          <li className="past">
            <b>{monthYear(side.ended.month)}</b>
            <span>
              {names(side.ended.plans)} {side.ended.plans.length === 1 ? "acabou" : "acabaram"}
            </span>
            <span className="amount">{money(side.ended.amount)}</span>
          </li>
        )}
        {side.groups.map((g) => (
          <li key={g.last}>
            <b>{monthYear(g.last)}</b>
            <span>
              {last(g.plans.length)} {names(g.plans)}
            </span>
            <span className="amount">{money(g.frees)}</span>
          </li>
        ))}
        <li className="free">
          <b>{monthYear(monthAfter(side.last, 1))}</b>
          <span>
            {side.person === null
              ? "Suas faturas ficam sem parcelas"
              : `${side.person} fica sem parcelas`}
          </span>
        </li>
      </ol>
    </section>
  );
};

/** One side of the page: the owner's parcels, or one person's. */
const Side = ({
  side,
  view,
  onPick,
}: {
  side: ParcelSideView;
  view: ParcelsView;
  onPick: (p: ParcelPlanView) => void;
}) => {
  const { month } = view;
  const own = side.person === null;
  const plans = side.groups.flatMap((g) => g.plans);
  const [short] = view.short;
  const top = (
    <div className="page-figure">
      <h2>
        {own
          ? `Nas faturas de ${monthOf(month)}`
          : `Parte de ${side.person} nas faturas de ${monthOf(month)}`}
      </h2>
      <BigMoney cents={side.now} tone="plain" />
      <dl className="facts">
        <div>
          <dt>Depois de {monthOf(month)}</dt>
          <dd>{money(side.after)}</dd>
        </div>
        <div>
          <dt>Última parcela</dt>
          <dd>{monthYear(side.last)}</dd>
        </div>
      </dl>
      {short && (
        // Para lançar has the change: nothing is written without a tap.
        <Link className="panel nav-row nav-notice" to="/" hash="h-queue">
          <span className="round-icon warn" aria-hidden="true">
            <IconAlert />
          </span>
          <span className="nav-row-text">
            <b>
              {view.short.length === 1
                ? `Faltam ${money(short.missing)} de parcelas no ${short.card} de ${monthOf(short.due.slice(0, 7))}`
                : `Faltam ${money(view.shortBy)} de parcelas em ${view.short.length} faturas`}
            </b>
            <span>Corrigir em Para lançar</span>
          </span>
          <IconChevron />
        </Link>
      )}
    </div>
  );
  const list = (
    <div className="stack">
      <ul className="panel rows lead plans" aria-label="Compras parceladas">
        {plans.map((p) => (
          <PlanRow
            key={planKey(p)}
            p={p}
            own={own}
            oneCard={new Set(plans.map((x) => x.card)).size === 1}
            onPick={() => onPick(p)}
          />
        ))}
      </ul>
      {view.leftOut.length > 0 && (
        <p className="footnote">Sem detalhe do banco, ficam de fora: {listed(view.leftOut)}.</p>
      )}
    </div>
  );
  return (
    // Wide screens: the month and when each ends beside the list of plans.
    <Board panels={{ top, list, ends: <Ends side={side} /> }} two={[["top"], ["list", "ends"]]} />
  );
};

/**
 * Faturas › Parcelas (specs/008-parcelas): every purchase in parcels, the owner's apart from each
 * person's: how much the month's bills carry, what still comes after, and when each plan ends.
 * A plan picked opens its timeline and "De quem é?", which marks the whole plan.
 */
export const Parcels = ({ view, people }: { view: ParcelsView; people: readonly string[] }) => {
  const [who, setWho] = useKept<string>("whose", view.sides[0]?.person ?? "");
  const [picked, setPicked] = useState<ParcelPlanView | null>(null);
  const side = view.sides.find((s) => (s.person ?? "") === who) ?? view.sides[0];
  if (!side) return null;
  return (
    <>
      {view.sides.length > 1 && (
        <Segments
          legend="De quem são as parcelas"
          value={side.person ?? ""}
          onChange={setWho}
          options={view.sides.map((s) => ({
            key: s.person ?? "",
            label: s.person === null ? `Suas · ${s.count}` : `De ${s.person} · ${s.count}`,
            icon: s.person !== null && (
              <span className="avatar person" aria-hidden="true">
                {personInitial(s.person)}
              </span>
            ),
          }))}
        />
      )}
      <Side key={side.person ?? ""} side={side} view={view} onPick={setPicked} />
      <Sheet
        open={picked !== null}
        title={picked ? planName(picked) : "Parcelas"}
        item={
          picked && (
            <ItemHead
              description={picked.description}
              name={planName(picked)}
              meta={capitalize(
                [
                  picked.card,
                  picked.installment === 0
                    ? `primeira em ${monthYear(picked.first)}`
                    : `parcela ${picked.installment} de ${picked.installments}`,
                  // The row says this side's part; the head, what the bank charges.
                  picked.part !== picked.amount && "valor inteiro",
                ]
                  .filter(Boolean)
                  .join(" · "),
              )}
              amount={picked.amount}
            />
          )
        }
        onClose={() => setPicked(null)}
      >
        {picked && (
          <PlanDetail
            p={picked}
            side={side.person}
            month={view.month}
            people={people}
            onDone={() => setPicked(null)}
          />
        )}
      </Sheet>
    </>
  );
};
