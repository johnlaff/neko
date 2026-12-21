import { adjustCardDraft, cents as asCents, type Draft } from "@neko/engine";
import { useEffect, useId, useRef, useState } from "react";
import {
  dayMonth,
  type PurchasesView,
  type QueueItemView,
  typedLines,
} from "../../shared/queue.ts";
import { AmountInput } from "../AmountInput.tsx";
import { type ProjectionResponse, reasonOf } from "../api.ts";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { BigMoney } from "../Figures.tsx";
import {
  bankLineName,
  billGap,
  goText,
  money,
  paybackFollows,
  shortDate,
  toCents,
} from "../format.ts";
import { IconChevron, IconReceipt, IconTrendDown, IconTrendUp } from "../icons.tsx";
import type { useLaunch } from "./launch.tsx";
import { ChangeBox, Spinner } from "./parts.tsx";

type Purchase = PurchasesView["lines"][number];

/** `15 out · 1/3`: when, and which parcel when it is one. */
const purchaseWhen = (l: Purchase) =>
  [
    l.date && shortDate(l.date),
    l.installment !== null && l.installments !== null && `${l.installment}/${l.installments}`,
  ]
    .filter(Boolean)
    .join(" · ");

const Purchases = ({ rows }: { rows: readonly Purchase[] }) => (
  <ul className="q-buys">
    {rows.map((l, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: the bank can list two equal purchases.
      <li key={`${l.description}|${l.date}|${i}`}>
        <span className="avatar" aria-hidden="true">
          <CategoryIcon text={l.description} fallback={<IconReceipt />} />
        </span>
        <span className="q-title">
          <strong>{bankLineName(l)}</strong>
          <span className="q-sub">{purchaseWhen(l)}</span>
        </span>
        <span className={l.amount < 0 ? "q-value pos" : "q-value"}>{money(l.amount)}</span>
      </li>
    ))}
  </ul>
);

/** The bill's rows no purchase of its own explains, so everything in sight still adds up. */
const Fixes = ({ g }: { g: PurchasesView }) => (
  <ul className="q-buys fixes">
    {g.repeated !== 0 && (
      <li>
        <span className="q-title">Parcelas das compras acima</span>
        <span className="q-value">{money(g.repeated)}</span>
      </li>
    )}
    {g.rounding !== 0 && (
      <li>
        <span className="q-title">Arredondamento do banco</span>
        <span className="q-value">{money(g.rounding)}</span>
      </li>
    )}
  </ul>
);

const Trend = ({ down }: { down: boolean }) => (down ? <IconTrendDown /> : <IconTrendUp />);

/**
 * How a bill moves and why (specs/005-lancamentos). When the bank's purchases explain it, what is
 * new and by how much, then the biggest purchases and one row with the rest, so what is in sight
 * always adds up to the figure. When they do not, the bank's total and how far it is from the sheet.
 */
export const BillBody = ({ item }: { item: QueueItemView }) => {
  const own = item.purchases.find((g) => g.due === item.date);
  const others = item.purchases.filter((g) => g !== own);
  return (
    <div className="q-bill">
      {own?.exact ? (
        <>
          <div className="q-figure">
            <p className="q-trend">
              <Trend down={own.change < 0} />
              {own.head ?? (own.change < 0 ? "A fatura caiu" : "A fatura subiu")}
            </p>
            <BigMoney cents={own.change} tone="plain" />
          </div>
          {own.shown > 0 && <Purchases rows={own.lines.slice(0, own.shown)} />}
          {own.rest && (
            <details className="q-rest">
              <summary>
                <span>
                  {own.rest.text}
                  <IconChevron />
                </span>
                <span className="q-value">{money(own.rest.amount)}</span>
              </summary>
              <Purchases rows={own.lines.slice(own.shown)} />
              <Fixes g={own} />
            </details>
          )}
        </>
      ) : (
        item.go.amount !== null && (
          <div className="q-figure">
            <BigMoney cents={own?.bill ?? item.go.amount} tone="plain" />
            {own && own.change !== 0 && (
              <p className="q-trend">
                <Trend down={own.change < 0} />
                {billGap(own.change)}
              </p>
            )}
          </div>
        )
      )}
      {others.map((g) => {
        const name = `Fatura de ${dayMonth(g.due)}`;
        const moved = `${g.change < 0 ? "−" : "+"}${money(Math.abs(g.change))}`;
        return g.exact && g.lines.length > 0 ? (
          <details key={g.due} className="q-rest">
            <summary>
              <span>
                {name}
                <IconChevron />
              </span>
              <span className="q-value">{moved}</span>
            </summary>
            <Purchases rows={g.lines} />
            <Fixes g={g} />
          </details>
        ) : (
          <p key={g.due} className="q-rest">
            <span>{name}</span>
            <span className="q-value">{moved}</span>
          </p>
        );
      })}
    </div>
  );
};

/**
 * Outro valor (specs/005-lancamentos): the bill's value as the bank's app shows it, typed in when
 * the bank's purchases do not explain the change. The box shows, while it is typed, what goes to
 * the sheet; the Worker builds what it writes from its own read. The payback, when the option has
 * one, follows the value typed.
 */
export const OtherValue = ({
  item,
  draft,
  lines,
  data,
  launch,
  onClose,
  onDone,
}: {
  item: QueueItemView & { adjust: NonNullable<QueueItemView["adjust"]> };
  draft: Extract<Draft, { type: "card" }>;
  /** What the bank's own total would write: where the value goes, before one is typed. */
  lines: QueueItemView["options"][number]["lines"];
  data: Pick<ProjectionResponse, "projection" | "cardsKnown">;
  launch: ReturnType<typeof useLaunch>;
  onClose: () => void;
  onDone: () => void;
}) => {
  const id = useId();
  const { adjust, ask, title } = item;
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  // Written stays pending while the item slides away, so a second Enter never sends it again.
  const pending = launch.isPending || launch.isSuccess;
  const amount = toCents(typed);
  const ok = amount !== null && amount > 0;
  const payback = draft.also?.some((a) => a.line.date === adjust.due) ?? false;
  useEffect(() => field.current?.focus(), []);
  // The same change to the draft the Worker makes with what is sent.
  const typedDraft = ok ? adjustCardDraft(draft, adjust.due, asCents(amount), adjust.ahead) : null;
  const typedTo = typedDraft && typedLines(typedDraft, data.projection, data.cardsKnown);
  return (
    <form
      className="q-other"
      aria-label={`Outro valor da fatura de ${shortDate(adjust.due)}`}
      // Esc is Cancelar, as it closes the list of items.
      onKeyDown={(e) => {
        if (e.key !== "Escape" || pending) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok || pending) return;
        launch.mutate(
          {
            draft,
            key: item.key,
            name: `${title}, ${money(amount)}`,
            adjust: { due: adjust.due, amount },
          },
          { onSuccess: onDone },
        );
      }}
    >
      <label className="q-ask" htmlFor={`${id}-v`}>
        Quanto está no {ask?.app ?? "app do banco"}?
      </label>
      <span className="q-amount-field">
        <span aria-hidden="true">R$</span>
        <AmountInput
          ref={field}
          id={`${id}-v`}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          aria-describedby={`${id}-h`}
          aria-invalid={(typed.trim() !== "" && !ok) || undefined}
          enterKeyHint="done"
          readOnly={pending}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </span>
      <p className="hint" id={`${id}-h`} aria-live="polite">
        {typed.trim() !== "" && !ok
          ? "Escreva o valor como 42,50"
          : payback && paybackFollows(adjust.ahead)}
      </p>
      <ChangeBox lines={typedTo ?? lines} blank={!typedTo} />
      {launch.isError && (
        <p className="setting-error" role="alert">
          {reasonOf(launch.error)}
        </p>
      )}
      <div className="q-actions">
        {/* The figure as read, so "1950.00" can't go in as R$ 195.000,00 unseen */}
        <button
          type="submit"
          className="q-go"
          disabled={!ok && !pending}
          aria-disabled={pending || undefined}
          aria-busy={pending || undefined}
        >
          {pending && <Spinner />}
          {pending ? "Lançando…" : goText({ text: "Lançar", amount: ok ? amount : null })}
        </button>
        <button type="button" className="soft" disabled={pending} onClick={onClose}>
          Cancelar
        </button>
      </div>
    </form>
  );
};
