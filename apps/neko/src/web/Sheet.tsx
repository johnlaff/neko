import {
  Fragment,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { IconClose } from "./icons.tsx";

/**
 * A decision about one thing, over the screen it came from: a sheet from the bottom on a phone, a
 * drawer from the right on a wide screen (as Monarch opens a transaction). The native dialog keeps
 * the focus inside, Esc closes it, and a tap outside does too. What it holds mounts on each open,
 * so a half-made choice never survives a close. An alert (a yes or no before something is lost)
 * stays a sheet on a phone and becomes a small centered dialog on a wide screen, with the focus on
 * the safe answer. It leaves the way it came, quicker (styles.css): for that moment it keeps showing
 * what it held when it closed, then lets it go.
 */
/** How long a closing sheet keeps its content: its exit (--t-exit, 200 ms) and a frame more. */
const LEAVE_MS = 240;

export const Sheet = ({
  open,
  title,
  onClose,
  children,
  alert = false,
  initialFocus,
  describedBy,
  named = false,
  aside,
  item,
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
  /** What the sheet is about, on top in the title's place (its icon, name and value). */
  item?: ReactNode;
  /** The title is the name of the one thing the sheet is about, at the answer size (DESIGN.md). */
  named?: boolean;
  /** A few words on the title's line, before Fechar: "6 itens". */
  aside?: string;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  // What it held on its way out: callers clear their own state on close, so the last open's title
  // and content stay for the exit (LEAVE_MS), and each open gets a fresh body (`opens`).
  const last = useRef({ title, children, item });
  useLayoutEffect(() => {
    if (open) last.current = { title, children, item };
  });
  const [opens, setOpens] = useState(0);
  const [was, setWas] = useState(open);
  const [leaving, setLeaving] = useState(false);
  if (open !== was) {
    setWas(open);
    setLeaving(!open);
    if (open) setOpens((n) => n + 1);
  }
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(false), LEAVE_MS);
    return () => clearTimeout(t);
  }, [leaving]);
  const shown = open ? { title, children, item } : last.current;
  // Before paint, in the same commit that makes it inert: the native close hands the focus back to
  // what opened it before anything can blur to the page.
  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      initialFocus?.current?.focus();
    }
    if (!open && d.open) d.close();
  }, [open, initialFocus]);
  const close = (
    <button type="button" className="icon" aria-label="Fechar" onClick={onClose}>
      <IconClose />
    </button>
  );
  return (
    // Esc closes it natively; the click is the backdrop's.
    <dialog
      ref={ref}
      className={alert ? "sheet sheet-alert" : "sheet"}
      role={alert ? "alertdialog" : undefined}
      aria-label={shown.title}
      // Leaving, it is only a picture: no taps, no focus, nothing for a screen reader.
      inert={!open}
      aria-hidden={open ? undefined : true}
      aria-describedby={describedBy}
      // Only a close of its own (Esc): the close event of one asked for by the caller comes after
      // the fact, and could otherwise shut a sheet opened again meanwhile.
      onClose={() => {
        if (open) onClose();
      }}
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
      {(open || leaving) && (
        <Fragment key={opens}>
          {/* Over what scrolls: an item's head, taller than a title, goes up with its content, so it
              never covers what the keyboard is on. */}
          {shown.item && <div className="sheet-close">{close}</div>}
          <div className="sheet-body">
            {shown.item ? (
              <div className="sheet-head of-item">{shown.item}</div>
            ) : (
              <div className="sheet-head">
                <h2 className={named ? "named" : undefined}>{shown.title}</h2>
                {aside && <span className="meta">{aside}</span>}
                {close}
              </div>
            )}
            {shown.children}
          </div>
        </Fragment>
      )}
    </dialog>
  );
};
