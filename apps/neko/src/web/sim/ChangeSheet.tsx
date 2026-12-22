import type { ChangeEffect } from "@neko/engine";
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { institutionOf } from "../../shared/institutions.ts";
import type { ScenarioView } from "../../shared/screens.ts";
import { AmountInput } from "../AmountInput.tsx";
import { CardAvatar } from "../CardAvatar.tsx";
import {
  IconBag,
  IconCard,
  IconIncome,
  IconMonth,
  IconOutgo,
  IconPix,
  IconPlus,
  IconTrendDown,
  IconTrendUp,
} from "../icons.tsx";
import { Sheet } from "../Sheet.tsx";
import {
  cutText,
  dayOf,
  KIND_ASK,
  KIND_LABEL,
  type Kind,
  type Outcome,
  outcomes,
  PIX,
  parcelLabel,
  repeatLabel,
  whenText,
} from "../simText.ts";
import { type Row, typoOf } from "./changes.ts";

/** How Brazilian stores usually split a card purchase. */
const PARCELS = [1, 2, 3, 6, 10, 12] as const;
/** Money in or out once, or on the same day for months (a freela, a loan's parcels). */
const REPEATS = [1, 3, 12, 24] as const;

export const KIND_ICON: Record<Kind, () => React.JSX.Element> = {
  compra: IconBag,
  entrada: IconIncome,
  saida: IconOutgo,
};

/** A live text that waits for the typing to settle, so a screen reader reads the answer once. */
export const useSettled = (text: string, ms = 700) => {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const t = setTimeout(() => setSettled(text), ms);
    return () => clearTimeout(t);
  }, [text, ms]);
  return settled;
};

/**
 * Chips that pick one: native radios, so the group is one Tab stop and the arrows move inside it,
 * dressed as the app's chips.
 */
const ChipRadios = <T extends string | number>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly { readonly value: T; readonly label: string; readonly icon?: ReactNode }[];
  value: T;
  onPick: (v: T) => void;
}) => {
  const name = useId();
  return (
    <fieldset className="chip-radios sim-chips" aria-label={label}>
      {options.map((o) => (
        <label key={String(o.value)} className="chip-radio">
          <input
            type="radio"
            name={name}
            checked={o.value === value}
            onChange={() => onPick(o.value)}
          />
          {o.icon}
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
};

const OutcomeIcon = ({ o }: { o: Outcome }) =>
  o.kind === "plan" ? (
    <IconMonth />
  ) : o.kind === "pace" ? (
    <IconCard />
  ) : o.bad ? (
    <IconTrendDown />
  ) : (
    <IconTrendUp />
  );

/** One change: how much, how, and right under it what it does. */
const ChangeBlock = ({
  row,
  r,
  effect,
  headed,
  open,
  value,
  onChange,
  onRemove,
}: {
  row: Row;
  r: ScenarioView;
  /** This change on its own; null while it says too little to count. */
  effect: ChangeEffect | null;
  /** Others are in the sheet too: it says which one it is. */
  headed: boolean;
  /** The sheet opened for it. */
  open: boolean;
  /** Its amount's field, when the sheet opened for it and there is still nothing in it. */
  value: RefObject<HTMLInputElement | null> | undefined;
  onChange: (patch: Partial<Row>) => void;
  onRemove: () => void;
}) => {
  const id = useId();
  const { today, end } = r;
  const compra = row.kind === "compra";
  const typo = typoOf(row.typed);
  const outOfRange = !compra && (row.date < today || row.date > end);
  const pix = compra && row.pay === PIX;
  // Parcels picked for a card wait there while the purchase is on Pix, which has none.
  const paid = pix ? { ...row, count: 1 } : row;
  const due = pix ? null : (r.cards.find((c) => c.name === row.pay)?.due ?? null);
  // A day outside the sheet says only that: no effect next to the error.
  const found = outOfRange || !effect ? [] : outcomes(r, paid, effect);
  const when = outOfRange
    ? `Escolha um dia de hoje até ${dayOf(end, today)}.`
    : whenText({ ...paid, due }, today);
  const cut = effect && !outOfRange ? cutText(row.kind, effect, end, today) : "";
  const said = useSettled(found.map((o) => `${o.title}, ${o.detail}.`).join(" "));
  const name = KIND_LABEL[row.kind].toLowerCase();
  return (
    <section
      className="sim-change"
      aria-label={KIND_ASK[row.kind]}
      tabIndex={-1}
      data-open={open ? "" : undefined}
    >
      {headed && <h3>{KIND_ASK[row.kind]}</h3>}
      <label className="sim-value">
        <span className="sr-only">Valor da {name}</span>
        <span aria-hidden="true">R$</span>
        <AmountInput
          ref={value}
          inputMode="decimal"
          autoComplete="off"
          maxLength={16}
          placeholder="0,00"
          value={row.typed}
          aria-invalid={typo !== null || undefined}
          aria-describedby={typo !== null ? `${id}-err` : undefined}
          onChange={(e) => onChange({ typed: e.target.value })}
        />
      </label>
      {typo && (
        <p id={`${id}-err`} className="hint error">
          {typo}
        </p>
      )}
      {compra ? (
        <>
          <ChipRadios
            label="Pago com"
            options={[
              ...r.cards.map((c) => ({
                value: c.name,
                label: c.name,
                icon: institutionOf(c.name) ? <CardAvatar name={c.name} /> : <IconCard />,
              })),
              { value: PIX, label: PIX, icon: <IconPix /> },
            ]}
            value={row.pay}
            onPick={(pay) => onChange({ pay })}
          />
          {!pix && (
            <ChipRadios
              label="Parcelas"
              options={PARCELS.map((n) => ({ value: n, label: parcelLabel(n) }))}
              value={row.count}
              onPick={(count) => onChange({ count })}
            />
          )}
        </>
      ) : (
        <>
          <label className="field sim-day">
            Dia
            <input
              type="date"
              min={today}
              max={end}
              value={row.date}
              aria-invalid={outOfRange || undefined}
              aria-describedby={when ? `${id}-when` : undefined}
              onChange={(e) => onChange({ date: e.target.value })}
            />
          </label>
          <ChipRadios
            label="Repetir"
            options={REPEATS.map((n) => ({ value: n, label: repeatLabel(n) }))}
            value={row.count}
            onPick={(count) => onChange({ count })}
          />
        </>
      )}
      {found.length > 0 && (
        <ul className="sim-outcomes">
          {found.map((o) => (
            <li key={o.kind} className={o.below ? "below" : o.bad ? "bad" : undefined}>
              <OutcomeIcon o={o} />
              <span>
                <strong>{o.title}</strong>
                <span>{o.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="sr-only" role="status">
        {said}
      </p>
      {when && (
        <p id={`${id}-when`} className={outOfRange ? "hint error" : "hint"}>
          {when}
        </p>
      )}
      {cut && <p className="hint">{cut}</p>}
      <button type="button" className="text-link sim-take" onClick={onRemove}>
        Tirar {name}
      </button>
    </section>
  );
};

/**
 * The what-ifs, stacked in one sheet: the one just added (or tapped) first in the keyboard's way,
 * its amount ready to type. Closing keeps them on the screen; nothing leaves this visit.
 */
export const ChangeSheet = ({
  open,
  rows,
  r,
  effectOf,
  room,
  onAdd,
  onEdit,
  onRemove,
  onClose,
}: {
  /** The change the sheet opened for; null while it is closed. */
  open: number | null;
  rows: readonly Row[];
  r: ScenarioView;
  effectOf: (key: number) => ChangeEffect | null;
  /** There is room for one more. */
  room: boolean;
  onAdd: (kind: Kind) => void;
  onEdit: (key: number, patch: Partial<Row>) => void;
  onRemove: (key: number) => void;
  onClose: () => void;
}) => {
  const value = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const one = rows.length === 1 ? rows[0] : undefined;
  // Another change added with the sheet already open: the keys go to its amount. One already filled
  // (reopened, or next to the one taken out) keeps its field for a tap, so a phone's keyboard never
  // covers what it says and a hidden value is not shown; keys left with no place go to its block.
  // biome-ignore lint/correctness/useExhaustiveDependencies: taking out another change (rows.length) leaves the keys with no place too
  useEffect(() => {
    if (open === null) return;
    if (value.current) value.current.focus();
    else if (!document.activeElement?.closest("dialog"))
      body.current?.querySelector<HTMLElement>("[data-open]")?.focus();
  }, [open, rows.length]);
  return (
    <Sheet
      open={open !== null}
      title={one ? KIND_ASK[one.kind] : "E se…"}
      onClose={onClose}
      initialFocus={value}
    >
      <div className="sim-sheet" ref={body}>
        {rows.map((row) => (
          <ChangeBlock
            key={row.key}
            row={row}
            r={r}
            effect={effectOf(row.key)}
            headed={!one}
            open={row.key === open}
            value={row.key === open && row.typed.trim() === "" ? value : undefined}
            onChange={(patch) => onEdit(row.key, patch)}
            onRemove={() => onRemove(row.key)}
          />
        ))}
        {room && (
          <div className="sim-more">
            <p className="meta">E mais</p>
            {(["compra", "entrada", "saida"] as const).map((k) => (
              <button key={k} type="button" className="ghost small" onClick={() => onAdd(k)}>
                <IconPlus />
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="wide" onClick={onClose}>
          Ver a simulação
        </button>
      </div>
    </Sheet>
  );
};
