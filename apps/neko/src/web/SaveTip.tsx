import type { Cents, LocalDate, Saving, SavingStep } from "@neko/engine";
import { useEffect, useRef, useState } from "react";
import type { ProjectionResponse } from "./api.ts";
import { money, shortDate } from "./format.ts";
import { IconClose, IconPiggy } from "./icons.tsx";
import { EntryForm } from "./lancar/EntryForm.tsx";
import { useLaunch } from "./lancar/launch.tsx";
import { saveStepText } from "./learn.ts";

/** The payday whose tip this device set aside: the next one shows again. */
const KEY = "neko.saveTipGone";
export const saveTipGone = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
export const keepSaveTipGone = (payday: LocalDate) => {
  try {
    localStorage.setItem(KEY, payday);
  } catch {
    // Private mode: it stays away until the page closes.
  }
};

/**
 * Dia de guardar, on the payday only (pay yourself first): how much fits, the proof that the
 * account still holds, and one button. It opens the same form as Lançar à mão, already filled, which
 * says what the reserve gets to and writes only on Lançar. Both sentences are about the amount the
 * tip offers: with another one typed, the reserve's goes, and past the offer so does the account's,
 * which no longer holds. The cross puts it away until the next payday, on this device.
 */
export const SaveTip = ({
  save,
  step,
  today,
  writing,
  data,
  sheetUrl,
  onGone,
}: {
  save: Saving;
  step: SavingStep | null;
  today: LocalDate;
  writing: boolean;
  data: Pick<ProjectionResponse, "projection" | "cardsKnown">;
  /** The sheet on today's row, where to write it by hand while Neko does not launch. */
  sheetUrl: string | null;
  /** Set aside: told where the tip stood, so the keyboard can land next to it. */
  onGone: (tip: Element | null) => void;
}) => {
  const [open, setOpen] = useState(false);
  const launch = useLaunch();
  // The amount in the form; null while the field has none.
  const [typed, setTyped] = useState<Cents | null>(save.amount);
  const past = open && typed !== null && typed > save.amount;
  // The form closed: the keyboard goes back to the button that opened it, not to the page.
  const opener = useRef<HTMLButtonElement>(null);
  const closed = useRef(false);
  useEffect(() => {
    if (open || !closed.current) return;
    closed.current = false;
    opener.current?.focus({ preventScroll: true });
  }, [open]);
  const close = () => {
    closed.current = true;
    setOpen(false);
  };
  return (
    <section className="panel save" aria-labelledby="h-save">
      <div className="save-head">
        <span className="row-icon pos" aria-hidden="true">
          <IconPiggy />
        </span>
        <h2 id="h-save">Dá pra guardar {money(save.amount)} hoje</h2>
        <button
          type="button"
          className="icon"
          aria-label="Dispensar até o próximo salário"
          title="Dispensar até o próximo salário"
          onClick={(e) => onGone(e.currentTarget.closest(".save"))}
        >
          <IconClose />
        </button>
      </div>
      <p className="muted" aria-live="polite">
        {past ? (
          <>
            Passa do que dá pra guardar hoje: <strong>{money(save.amount)}</strong>.
          </>
        ) : (
          <>
            Pela planilha, ficam pelo menos <strong>{money(save.leftAtLowest)}</strong> na conta até{" "}
            <span className="nowrap">{shortDate(save.until)}</span>.
          </>
        )}
      </p>
      {open ? (
        <>
          {step && typed === save.amount && <p className="muted">{saveStepText(step)}.</p>}
          <EntryForm
            use={{
              by: "save",
              draft: {
                type: "new",
                kind: "reserva",
                amount: save.amount as Cents,
                date: today,
                description: "Reserva",
              },
            }}
            data={data}
            today={today}
            launch={launch}
            onAmount={setTyped}
            onDone={close}
            onCancel={close}
          />
        </>
      ) : writing ? (
        <button
          ref={opener}
          type="button"
          className="soft"
          onClick={() => {
            // The offer may have changed since the last time (a launch, a new reading).
            setTyped(save.amount);
            launch.reset();
            setOpen(true);
          }}
        >
          Lançar na Economia
        </button>
      ) : (
        sheetUrl && (
          <a className="button soft" href={sheetUrl} target="_blank" rel="noreferrer">
            Abrir a planilha
          </a>
        )
      )}
    </section>
  );
};
