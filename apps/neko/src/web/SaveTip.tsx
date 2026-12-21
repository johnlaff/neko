import type { Cents, LocalDate, Saving, SavingStep } from "@neko/engine";
import { useState } from "react";
import { money, shortDate } from "./format.ts";
import { IconClose, IconPiggy } from "./icons.tsx";
import { EntryForm } from "./Launch.tsx";
import { saveStepText } from "./learn.ts";

/** The payday whose tip this device set aside: the next one shows again. */
const KEY = "neko.saveTipGone";
const goneFor = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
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
  sheetUrl,
  onGone,
}: {
  save: Saving;
  step: SavingStep | null;
  today: LocalDate;
  writing: boolean;
  /** The sheet on today's row, where to write it by hand while Neko does not launch. */
  sheetUrl: string | null;
  /** Told where the tip stood, before it goes, so the keyboard can land next to it. */
  onGone: (tip: Element | null) => void;
}) => {
  const [gone, setGone] = useState(() => goneFor() === save.date);
  const [open, setOpen] = useState(false);
  // The amount in the form; null while the field has none.
  const [typed, setTyped] = useState<Cents | null>(save.amount);
  const past = open && typed !== null && typed > save.amount;
  if (gone) return null;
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
          onClick={(e) => {
            try {
              localStorage.setItem(KEY, save.date);
            } catch {
              // Private mode: it stays away until the page closes.
            }
            onGone(e.currentTarget.closest(".save"));
            setGone(true);
          }}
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
            draft={{
              type: "new",
              kind: "reserva",
              amount: save.amount as Cents,
              date: today,
              description: "Reserva",
            }}
            today={today}
            onAmount={setTyped}
            onClose={() => {
              setOpen(false);
              setTyped(save.amount);
            }}
          />
        </>
      ) : writing ? (
        <button type="button" className="soft" onClick={() => setOpen(true)}>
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
