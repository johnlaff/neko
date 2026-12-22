import type { CSSProperties } from "react";
import { institutionOf, needsName, paintOf } from "../../shared/institutions.ts";
import type { InvoiceRow } from "../../shared/screens.ts";
import { BANK_MARKS } from "../bankMarks.ts";
import { money } from "../format.ts";

/** The bank's mark alone, on the card: its brand colour, the card's own ground behind it. */
const Mark = ({ name, ink }: { name: string; ink: string }) => {
  const inst = institutionOf(name);
  const mark = inst && BANK_MARKS[inst.slug];
  if (!inst || !mark) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      // A white mark on a light card would fade into it: there it takes the card's ink.
      fill={inst.fg === "#FFFFFF" ? ink : inst.fg}
      className="bank-mark"
      aria-hidden="true"
      focusable="false"
    >
      <path d={mark.d} fillRule={mark.evenOdd ? "evenodd" : undefined} />
    </svg>
  );
};

/** The card itself, in its bank's colours, with what is written on it. */
export const PaintedCard = ({
  name,
  line,
  amount,
  pill,
  last4,
  page = false,
}: {
  /** The card as the sheet calls it. */
  name: string;
  line: string;
  amount: string;
  pill?: string | null | undefined;
  last4?: string | null | undefined;
  page?: boolean;
}) => {
  const { card, ink } = paintOf(name);
  return (
    <span
      className={page ? "bank-card of-page" : "bank-card"}
      style={
        {
          "--card-from": card[0],
          "--card-mid": card[1],
          "--card-to": card[2],
          "--card-ink": ink,
          "--card-pill": ink === "#FFFFFF" ? "rgb(0 0 0 / 0.22)" : "rgb(255 255 255 / 0.24)",
        } as CSSProperties
      }
    >
      <span className="bank-card-top">
        <Mark name={name} ink={ink} />
        {needsName(name) && <span className="bank-card-name">{name}</span>}
        {pill && <span className="bank-card-pill">{pill}</span>}
      </span>
      <span className="bank-card-mid">
        <span className="bank-card-line">{line}</span>
        <b>{amount}</b>
      </span>
      <span className="bank-card-end">
        {last4 && (
          <>
            <span className="sr-only">Final </span>
            <span aria-hidden="true">•••• </span>
            {last4}
          </>
        )}
      </span>
    </span>
  );
};

/**
 * A bill drawn as the card it belongs to, in its bank's colours: the mark on top (the name too,
 * where the mark does not already say it), a line, what the sheet has and the last digits.
 */
export const BankCard = ({
  c,
  line,
  pill,
  page = false,
}: {
  c: InvoiceRow;
  /** Over the amount: where the bill stands, or what the amount is. */
  line: string;
  /** At the top right, on the bill's own page: where its cycle stands. */
  pill?: string;
  /** On the bill's own page: the amount a step larger. */
  page?: boolean;
}) => (
  <PaintedCard
    name={c.card}
    line={line}
    amount={money(c.amount)}
    pill={pill}
    last4={c.last4}
    page={page}
  />
);
