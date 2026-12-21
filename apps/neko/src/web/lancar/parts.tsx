import { type ReactNode, useEffect, useRef, useState } from "react";
import type { QueueItemView, QueueLine } from "../../shared/queue.ts";
import { BrandMark } from "../BrandMark.tsx";
import { CardAvatar, RowAvatar } from "../CardAvatar.tsx";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { money, signed } from "../format.ts";
import {
  IconArrow,
  IconChevron,
  IconIncome,
  IconMore,
  IconPix,
  IconReceipt,
  IconRepeat,
  IconToday,
} from "../icons.tsx";

/** The pieces every card of Para lançar is made of (specs/005-lancamentos). */

const KIND_ICON: Partial<Record<QueueItemView["kind"], () => React.JSX.Element>> = {
  diario: IconPix,
  entrada: IconIncome,
  resgate: IconIncome,
  previsto: IconToday,
  "conta-propria": IconRepeat,
  guardar: IconRepeat,
};

/** Mia's round mark, for what came from a conversation with her. */
const MiaAvatar = () => (
  <span className="avatar q-mia" aria-hidden="true">
    <BrandMark width={28} className="mia-mark" />
  </span>
);

/**
 * Whose the item is: Mia's round mark, the bank's logo, two letters for a card of a bank Neko does
 * not know, and otherwise the icon of what it is about.
 */
export const ItemMark = ({ item }: { item: QueueItemView }) => {
  if (item.key.startsWith("mia:")) return <MiaAvatar />;
  if (item.kind === "cartao") return <CardAvatar name={item.brand ?? item.title} />;
  const Kind = KIND_ICON[item.kind] ?? IconReceipt;
  return (
    <RowAvatar card={item.brand}>
      {item.kind === "previsto" ? <Kind /> : <CategoryIcon text={item.title} fallback={<Kind />} />}
    </RowAvatar>
  );
};

/** The card's head: the mark, the name over what it is and when, and the value when there is one. */
export const ItemHead = ({
  mark,
  id,
  title,
  sub,
  children,
}: {
  mark: ReactNode;
  id: string;
  title: string;
  sub: string;
  /** At the right edge: the value, or the menu when the answers below leave it no room. */
  children?: ReactNode;
}) => (
  <div className="q-head">
    {mark}
    <span className="q-title">
      <strong id={id}>{title}</strong>
      <span className="q-sub">{sub}</span>
    </span>
    {children}
  </div>
);

/** "+R$ 150,00" in green for money that comes in, the value alone for the rest. */
export const ItemAmount = ({ item }: { item: QueueItemView }) => {
  if (!item.amount) return null;
  const into = item.kind === "entrada" || item.kind === "resgate";
  const [bill] = item.options[0]?.lines ?? [];
  // A bill that goes down by what the bank explains reads as a fall.
  const falls = item.kind === "cartao" && item.go.amount === null && item.purchases[0]?.exact;
  return (
    <span className={into ? "q-amount pos" : "q-amount"}>
      {into
        ? signed(item.amount, "+")
        : falls && bill && bill.before !== null && bill.after < bill.before
          ? signed(item.amount, "−")
          : money(item.amount)}
    </span>
  );
};

/** Before → after, with "—" while the owner has not typed the value yet. */
const Move = ({ line, blank = false }: { line: QueueLine; blank?: boolean }) => (
  <span className="q-move">
    {line.before !== null && (
      <>
        <span className="q-before">{money(line.before)}</span>
        <IconArrow />
        <span className="sr-only">vai para</span>
      </>
    )}
    <strong>
      {blank
        ? "—"
        : line.before === null
          ? signed(Math.abs(line.after), line.after < 0 ? "−" : "+")
          : money(line.after)}
    </strong>
  </span>
);

/** Lines in sight in the box; past them, behind a tap (a purchase in many parcels). */
const LINES_SHOWN = 3;

/**
 * What Lançar writes: "Saída de 12 nov  R$ 2.838,07 → R$ 3.259,11". One line is the whole box; more
 * than one of the same day share its heading, and lines of several days each say their own.
 */
export const ChangeBox = ({
  lines,
  blank = false,
}: {
  lines: readonly QueueLine[];
  /** The value is still to be typed: the lines show where it goes, and what is there now. */
  blank?: boolean;
}) => {
  const [first, ...others] = lines;
  if (!first) return null;
  if (others.length === 0)
    return (
      <div className="q-box one">
        <span className="q-where">{first.label}</span>
        <Move line={first} blank={blank} />
      </div>
    );
  const day = lines.every((l) => l.day === first.day) ? first.day : null;
  const row = (l: QueueLine) => (
    <li key={`${l.label}|${l.before}`}>
      <span className="q-where">{day ? l.what : l.label}</span>
      <Move line={l} blank={blank} />
    </li>
  );
  const rest = lines.length > LINES_SHOWN + 1 ? lines.slice(LINES_SHOWN) : [];
  return (
    <div className="q-box">
      <p className="q-box-head">Na planilha{day ? `, em ${day}` : ""}</p>
      <ul>{lines.slice(0, lines.length - rest.length).map(row)}</ul>
      {rest.length > 0 && (
        <details className="formula">
          <summary>
            <IconChevron />
            Mais {rest.length} linhas
          </summary>
          <ul>{rest.map(row)}</ul>
        </details>
      )}
    </div>
  );
};

/** The turning mark inside a button while its answer is on the way. */
export const Spinner = () => <span className="q-spinner" aria-hidden="true" />;

/**
 * "···": what else can be done with the item, in a small list under or over the button. Esc and a
 * tap outside close it; ↑ and ↓ go through it.
 */
export const MoreMenu = ({
  describedBy,
  disabled,
  down = false,
  children,
}: {
  describedBy: string;
  disabled: boolean;
  /** Opens under the button, when it sits at the top of the card. */
  down?: boolean;
  children: (close: () => void) => ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const entries = () => [...(list.current?.querySelectorAll<HTMLElement>("a, button") ?? [])];
  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>("a, button")?.focus();
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Node && button.current?.parentElement?.contains(e.target)))
        setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Esc and ↑ ↓ for the list inside
    <span
      className="q-more"
      // Tab out of the list closes it, as a tap outside does.
      onBlur={(e) => {
        const to = e.relatedTarget;
        if (open && to && !e.currentTarget.contains(to)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (!open) return;
        const all = entries();
        const at = all.indexOf(document.activeElement as HTMLElement);
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          button.current?.focus();
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          all[(at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
        } else if (e.key === "Home" || e.key === "End") {
          e.preventDefault();
          all.at(e.key === "Home" ? 0 : -1)?.focus();
        } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          // They page the deck; inside the list they do nothing.
          e.preventDefault();
        }
      }}
    >
      <button
        ref={button}
        type="button"
        className="soft round"
        aria-label="Mais opções"
        aria-describedby={describedBy}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <IconMore />
      </button>
      {open && (
        <ul ref={list} className={down ? "q-menu down" : "q-menu"}>
          {children(() => setOpen(false))}
        </ul>
      )}
    </span>
  );
};
