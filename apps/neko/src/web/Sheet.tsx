import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { IconClose } from "./icons.tsx";

/**
 * A decision about one thing, over the screen it came from: a sheet from the bottom on a phone, a
 * drawer from the right on a wide screen (as Monarch opens a transaction). The native dialog keeps
 * the focus inside, Esc closes it, and a tap outside does too. What it holds mounts on each open,
 * so a half-made choice never survives a close. An alert (a yes or no before something is lost)
 * stays a sheet on a phone and becomes a small centered dialog on a wide screen, with the focus on
 * the safe answer.
 */
export const Sheet = ({
  open,
  title,
  onClose,
  children,
  alert = false,
  initialFocus,
  describedBy,
}: {
  open: boolean;
  /** Read out when it opens, and shown on top beside the close button. */
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** A yes or no before something is lost: role alertdialog, centered on a wide screen. */
  alert?: boolean;
  /** What takes the focus when it opens, the safe answer of an alert; else the first control. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** The id of the text an alert asks about, read out with its title. */
  describedBy?: string;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      initialFocus?.current?.focus();
    }
    if (!open && d.open) d.close();
  }, [open, initialFocus]);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc closes it natively; the click is the backdrop's.
    <dialog
      ref={ref}
      className={alert ? "sheet sheet-alert" : "sheet"}
      role={alert ? "alertdialog" : undefined}
      aria-label={title}
      aria-describedby={describedBy}
      onClose={onClose}
      onClick={(e) => {
        // The backdrop is the dialog itself, and so is the sheet's empty space around its body: only
        // a tap outside the sheet's box closes it, so a half-made choice is never lost to a stray tap.
        if (e.target !== e.currentTarget) return;
        const box = e.currentTarget.getBoundingClientRect();
        const inside =
          e.clientX >= box.left &&
          e.clientX <= box.right &&
          e.clientY >= box.top &&
          e.clientY <= box.bottom;
        if (!inside) onClose();
      }}
    >
      {open && (
        <div className="sheet-body">
          <div className="sheet-head">
            <h2>{title}</h2>
            <button type="button" className="icon" aria-label="Fechar" onClick={onClose}>
              <IconClose />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
};
