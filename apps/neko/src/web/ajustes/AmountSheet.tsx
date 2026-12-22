import { useId, useState } from "react";
import type { SettingsPatch } from "../../shared/types.ts";
import { AmountInput } from "../AmountInput.tsx";
import { toCents } from "../format.ts";
import { Sheet } from "../Sheet.tsx";
import { NOT_SAVED, usePatch } from "./parts.tsx";

const typedOf = (cents: number | null) =>
  cents === null || cents === 0 ? "" : (cents / 100).toFixed(2).replace(".", ",");

interface Asked {
  readonly title: string;
  readonly hint: string;
  /** What a wrong value should have looked like. */
  readonly example: string;
  /** After the amount: "por dia". */
  readonly unit?: string;
  /** Already in the field when it opens. */
  readonly initial: number | null;
  readonly change: (cents: number | null) => SettingsPatch;
  /** The way back to no amount of the owner's own, when there is one to take off. */
  readonly clear?: string | false;
}

const Form = ({
  hint,
  title,
  example,
  unit,
  initial,
  change,
  clear,
  onDone,
}: Asked & { onDone: () => void }) => {
  const id = useId();
  const [typed, setTyped] = useState(typedOf(initial));
  // A wrong value is pointed out once the field is left, not while typing.
  const [left, setLeft] = useState(false);
  const save = usePatch();
  const cents = toCents(typed);
  const good = cents !== null && cents > 0;
  const bad = left && typed.trim() !== "" && !good;
  const send = (value: number | null) => {
    if (!save.isPending) save.mutate(change(value), { onSuccess: onDone });
  };
  return (
    <form
      className="amount-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setLeft(true);
        if (good) send(cents);
      }}
    >
      <p className="muted">{hint}</p>
      <span className="amount-box">
        <span aria-hidden="true">R$</span>
        <AmountInput
          aria-label={title}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={typed}
          aria-invalid={bad}
          aria-describedby={bad ? `${id}-e` : undefined}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={() => setLeft(true)}
        />
        {unit && <span>{unit}</span>}
      </span>
      {bad && (
        <p id={`${id}-e`} className="hint error" role="alert">
          Use um valor como {example}
        </p>
      )}
      {save.isError && (
        <p className="hint error" role="alert">
          {NOT_SAVED}
        </p>
      )}
      <button type="submit" disabled={!good} aria-disabled={save.isPending || undefined}>
        {save.isPending ? "Salvando…" : "Salvar"}
      </button>
      {clear && (
        <button
          type="button"
          className="ghost"
          aria-disabled={save.isPending || undefined}
          onClick={() => send(null)}
        >
          {clear}
        </button>
      )}
    </form>
  );
};

/** The amount of one setting, in a sheet: nothing changes before Salvar. */
export const AmountSheet = ({
  open,
  onClose,
  ...asked
}: Asked & { open: boolean; onClose: () => void }) => (
  <Sheet open={open} title={asked.title} onClose={onClose}>
    <Form {...asked} onDone={onClose} />
  </Sheet>
);
