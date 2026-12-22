import { Link } from "@tanstack/react-router";
import { type ReactNode, useId, useState } from "react";
import type { BankLineView, InvoiceRow } from "../../shared/screens.ts";
import { Board } from "../Board.tsx";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { bankLineName, capitalize, money, readAtLabel, shortDate } from "../format.ts";
import { IconAlert, IconChevron, IconMonth } from "../icons.tsx";
import { Sheet } from "../Sheet.tsx";
import { useKept } from "../useKept.ts";
import { BankCard } from "./BankCard.tsx";
import { ItemHead, OwnerForm } from "./Owner.tsx";
import { RowBody } from "./Row.tsx";
import { SplitBar } from "./SplitBar.tsx";
import { StatementUpload } from "./Statement.tsx";
import {
  billTitle,
  buyDay,
  closeText,
  initialOf,
  isParcel,
  monthOf,
  monthYear,
  personInitial,
} from "./text.ts";

type Filter = "all" | "buys" | "parcels" | `p:${string}`;

const LineRow = ({
  l,
  today,
  shared,
  onPick,
}: {
  l: BankLineView;
  today: string;
  /** Someone else has a part of this bill: then each purchase says whose it is. */
  shared: boolean;
  onPick: (() => void) | null;
}) => {
  const theirs = l.person !== null && l.mine === null;
  const whose = !l.person ? "sua" : theirs ? `de ${l.person}` : `dividida com ${l.person}`;
  const meta = capitalize(
    [
      isParcel(l) ? `${l.installment} de ${l.installments}` : l.date ? buyDay(l.date, today) : null,
      shared || l.person ? whose : null,
      l.fromStatement ? "da fatura em PDF" : null,
    ]
      .filter(Boolean)
      .join(" · "),
  );
  const body = (
    <RowBody
      icon={
        <span className="avatar" aria-hidden="true">
          <CategoryIcon text={l.description} fallback={initialOf(bankLineName(l))} />
        </span>
      }
      name={bankLineName(l)}
      value={money(l.amount)}
      quiet={theirs}
      meta={meta}
      valueMeta={l.mine === null ? null : `Sua parte ${money(l.mine)}`}
      chevron={onPick !== null}
    />
  );
  return (
    <li className="buy">
      {onPick ? (
        <button
          type="button"
          className="row-link"
          aria-haspopup="dialog"
          aria-label={`${bankLineName(l)}, ${money(l.amount)}, ${meta}${l.mine !== null ? `, sua parte ${money(l.mine)}` : ""}: de quem é`}
          onClick={onPick}
        >
          {body}
        </button>
      ) : (
        <span className="row-link">{body}</span>
      )}
    </li>
  );
};

/**
 * One card's bill on a page of its own (Faturas › a card): the card with what the sheet has, what
 * the bank has so far and how much of it is the owner's, then the bank's purchases, newest first
 * and the parcels after, filtered by kind or person. A purchase picked asks whose it is.
 */
export const CardBill = ({
  c,
  month,
  today,
  readAt,
  people,
  head,
  onPickMonth,
}: {
  c: InvoiceRow;
  month: string;
  today: string;
  /** When the banks were read; null before the first read. */
  readAt: string | null;
  people: readonly string[];
  head: (sub: string) => ReactNode;
  onPickMonth: (month: string) => void;
}) => {
  const id = useId();
  const [filter, setFilter] = useKept<Filter>("filter", "all");
  const [picked, setPicked] = useState<BankLineView | null>(null);
  const lines = c.bank?.lines ?? [];
  const persons = [...new Set(lines.flatMap((l) => (l.person ? [l.person] : [])))];
  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "Tudo", count: lines.length },
    { key: "buys", label: "Compras", count: lines.filter((l) => !isParcel(l)).length },
    { key: "parcels", label: "Parcelas", count: lines.filter(isParcel).length },
    ...persons.map((p) => ({ key: `p:${p}` as Filter, label: p, count: 1 })),
  ];
  // The person of the filter may have just lost their last purchase here.
  const on = filters.some((f) => f.key === filter && f.count > 0) ? filter : "all";
  const pass = (l: BankLineView) =>
    on === "all" ||
    (on === "buys" && !isParcel(l)) ||
    (on === "parcels" && isParcel(l)) ||
    (on.startsWith("p:") && l.person === on.slice(2));
  const shown = [
    ...lines
      .filter((l) => !isParcel(l))
      .toSorted((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
    ...lines.filter(isParcel),
  ].filter(pass);
  const gap = c.bank?.gap ?? 0;
  const bill = (
    <div className="bill-page">
      <BankCard c={c} line="Na planilha" pill={closeText(c, today)} page />
      {(c.bank || c.limit) && (
        <section className="panel bill-bank" aria-label="No banco">
          {c.bank && (
            <p className="bill-line">
              <span>{c.bank.closed ? "No banco, fechada" : "No banco até agora"}</span>
              <b>{money(c.bank.amount)}</b>
            </p>
          )}
          {c.split && (
            <>
              <SplitBar
                mine={{ label: "Sua", amount: c.split.mine }}
                theirs={c.split.theirs.map((t) => ({ label: t.person, amount: t.amount }))}
              />
              <p className="hint">Só a sua parte conta no teto.</p>
            </>
          )}
          {c.limit && (
            <p className="bill-line quiet">
              <span>Limite livre</span>
              <span>{money(c.limit.available)}</span>
            </p>
          )}
        </section>
      )}
      {c.bank?.disagrees && (
        // Para lançar has the change: nothing is written without a tap.
        <Link className="panel nav-row nav-notice" to="/" hash="h-queue">
          <span className="round-icon warn" aria-hidden="true">
            <IconAlert />
          </span>
          <span className="nav-row-text">
            <b>
              O banco tem {money(Math.abs(gap))} a {gap > 0 ? "mais" : "menos"} que a planilha
            </b>
            <span>Corrigir em Para lançar</span>
          </span>
          <IconChevron />
        </Link>
      )}
    </div>
  );
  const list = (
    <section className="bill-buys">
      <div className="section-head">
        <h2>Compras no banco</h2>
        {c.linked && readAt && <span className="meta">Lido {readAtLabel(readAt)}</span>}
      </div>
      {lines.length === 0 ? (
        <p className="muted">
          {c.linked
            ? "O banco não mandou compras desta fatura."
            : "Este cartão não está ligado a um banco, então as compras não aparecem aqui."}
        </p>
      ) : (
        <>
          <fieldset className="chip-radios bill-filters">
            <legend className="sr-only">Mostrar</legend>
            {filters
              .filter((f) => f.count > 0 || f.key === "all")
              .map((f) => (
                <label key={f.key} className="chip-radio">
                  <input
                    type="radio"
                    name={`${id}-filter`}
                    checked={on === f.key}
                    onChange={() => setFilter(f.key)}
                  />
                  {f.key.startsWith("p:") && (
                    <span className="avatar person" aria-hidden="true">
                      {personInitial(f.label)}
                    </span>
                  )}
                  {f.label}
                </label>
              ))}
          </fieldset>
          <div className="panel buys">
            {on === "parcels" && c.bank && c.bank.parcels > 0 && (
              <Link
                className="nav-row"
                to="/faturas"
                search={{ m: month, cartao: c.card, parcelas: true }}
              >
                <span className="round-icon" aria-hidden="true">
                  <IconMonth />
                </span>
                <span className="nav-row-text">
                  <b>{money(c.bank.parcels)} em parcelas</b>
                  <span>
                    {c.bank.parcelsUntil ? `A última em ${monthYear(c.bank.parcelsUntil)}. ` : ""}
                    Ver todas as parcelas
                  </span>
                </span>
                <IconChevron />
              </Link>
            )}
            <ul className="rows lead">
              {shown.map((l, i) => (
                <LineRow
                  // The bank sends the same text twice for two equal purchases: the index tells them apart.
                  // biome-ignore lint/suspicious/noArrayIndexKey: lines have no id of their own here.
                  key={`${l.description}-${l.date}-${i}`}
                  l={l}
                  today={today}
                  shared={c.split !== null}
                  onPick={l.key === null ? null : () => setPicked(l)}
                />
              ))}
            </ul>
          </div>
        </>
      )}
      {c.linked && <StatementUpload month={month} onPick={onPickMonth} />}
    </section>
  );
  return (
    <>
      {head(billTitle(c, today))}
      {/* Wide screens: the bill beside its purchases. */}
      <Board panels={{ bill, list }} two={[["bill"], ["list"]]} />
      <Sheet
        open={picked !== null}
        title="De quem é?"
        item={
          picked && (
            <ItemHead
              description={picked.description}
              name={bankLineName(picked)}
              meta={`${c.card} · ${
                isParcel(picked)
                  ? `parcela ${picked.installment} de ${picked.installments}`
                  : picked.date
                    ? shortDate(picked.date)
                    : `fatura de ${monthOf(month)}`
              }`}
              amount={picked.amount}
            />
          )
        }
        onClose={() => setPicked(null)}
      >
        {picked?.key && (
          <OwnerForm
            markKey={picked.key}
            amount={picked.amount}
            current={picked.person ? { person: picked.person, share: picked.part } : null}
            installment={picked.installment}
            installments={picked.installments}
            monthly={picked.key.endsWith("|mensal")}
            people={people}
            onDone={() => setPicked(null)}
          />
        )}
      </Sheet>
    </>
  );
};
