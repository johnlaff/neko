import {
  addDays,
  type CardConfig,
  type Cents,
  type Draft,
  EntryError,
  type EntryKind,
  type LocalDate,
  type MiaEntry,
} from "@neko/engine";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { typedLines } from "../../shared/queue.ts";
import { AmountInput } from "../AmountInput.tsx";
import { ApiError, api, type ProjectionResponse, reasonOf, used } from "../api.ts";
import { BrandMark } from "../BrandMark.tsx";
import { CardAvatar } from "../CardAvatar.tsx";
import { goText, money, shortDate, toCents } from "../format.ts";
import {
  IconCard,
  IconCheck,
  IconIncome,
  IconPix,
  IconPlus,
  IconRepeat,
  IconToday,
} from "../icons.tsx";
import { LAUNCH } from "../learn.ts";
import { useValuesHidden } from "../privacy.ts";
import { Sheet } from "../Sheet.tsx";
import { showToast, useLaunch } from "./launch.tsx";
import { ChangeBox, Spinner } from "./parts.tsx";

/** How it was paid: each kind of the method with its own icon, always the same one. */
const HOW: readonly { kind: EntryKind; label: string; icon: () => React.JSX.Element }[] = [
  { kind: "diario", label: "Pix ou débito", icon: IconPix },
  { kind: "cartao", label: "Cartão", icon: IconCard },
  { kind: "entrada", label: "Entrada", icon: IconIncome },
  { kind: "conta", label: "Conta fixa", icon: IconRepeat },
];

const PARCELS = [1, 2, 3, 6, 10, 12];

/** The drafts whose value, day and name the owner can change before launching. */
export type Editable = Extract<Draft, { type: "new" } | { type: "fix" } | { type: "advance" }>;

const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** One pick of a few, as pills: native radios, so the arrows move inside the group. */
const Chips = <T extends string | number>({
  name,
  legend,
  options,
  value,
  onPick,
}: {
  name: string;
  legend: string;
  options: readonly { readonly value: T; readonly label: ReactNode }[];
  value: T | null;
  onPick: (value: T) => void;
}) => (
  <fieldset className="chip-radios q-chips">
    <legend className="sr-only">{legend}</legend>
    {options.map((o) => (
      <label key={o.value} className="chip-radio">
        <input
          type="radio"
          name={name}
          checked={value === o.value}
          onChange={() => onPick(o.value)}
        />
        {o.label}
      </label>
    ))}
  </fieldset>
);

/** What the sheet of an entry is for: the title it wears, and what it lets change. */
export type EntryUse =
  /** By hand: how it was paid, the parcels, the sentence for Mia. */
  | { readonly by: "hand" }
  /** An item of Para lançar (Ajustar): its value, day and name. */
  | { readonly by: "adjust"; readonly draft: Editable; readonly key: string }
  /** The Saldo's difference, as an entry by hand already filled in. */
  | { readonly by: "saldo"; readonly draft: Editable; readonly key: string }
  /** The payday's tip, which opens it inside itself: a value for the reserve, ready to confirm. */
  | { readonly by: "save"; readonly draft: Editable };

/**
 * An entry before it is written: the value big, as on a calculator, how it was paid, the name and
 * the day, and what goes to the sheet, before → after, while it is filled in.
 */
export const EntryForm = ({
  use,
  data,
  today,
  launch,
  first,
  onAmount,
  onDone,
  onCancel,
}: {
  use: EntryUse;
  data: Pick<ProjectionResponse, "projection" | "cardsKnown">;
  today: LocalDate;
  launch: ReturnType<typeof useLaunch>;
  /** The field that takes the keyboard when the sheet opens. */
  first?: RefObject<HTMLInputElement | null>;
  /** Told the amount as it is typed, null while the field has none. */
  onAmount?: (amount: Cents | null) => void;
  onDone: () => void;
  /** Outside a sheet, which has its ×: the way out, next to Lançar. */
  onCancel?: () => void;
}) => {
  const id = useId();
  const draft = use.by === "hand" ? null : use.draft;
  /** The entry is known, and only its value, day and name can change. */
  const adjusting = use.by === "adjust" || use.by === "save";
  // Inside the tip the keyboard starts on the form: on Valor it would show an amount kept hidden,
  // and an Enter still held would launch it unread.
  const form = useRef<HTMLFormElement>(null);
  const inside = use.by === "save";
  useEffect(() => {
    if (inside) form.current?.focus({ preventScroll: true });
  }, [inside]);
  // A card takes purchases once its closing day is set: before that the bill would be a guess.
  const cards = data.cardsKnown.filter((c) => !c.closingEstimated);
  const [typed, setTyped] = useState(draft ? reais(draft.amount) : "");
  const [how, setHow] = useState<EntryKind | null>(draft?.type === "new" ? draft.kind : "diario");
  const [card, setCard] = useState<string | null>(
    (draft?.type === "new" ? draft.card : undefined) ?? cards[0]?.name ?? null,
  );
  const [count, setCount] = useState(draft?.type === "new" ? (draft.installments ?? 1) : 1);
  const [date, setDate] = useState<string>(draft?.date ?? today);
  const yesterday = addDays(today, -1);
  const [otherDay, setOtherDay] = useState(date !== today && date !== yesterday);
  const [name, setName] = useState(draft?.description ?? "");
  const mia = useQuery({ queryKey: ["mia"], queryFn: api.mia, staleTime: 60_000 });
  // Lançar com a Mia, by hand only, while she is on and not resting for the month.
  const say = use.by === "hand" && mia.data?.ligada === true && !mia.data.pausadaAte;
  const amount = toCents(typed);
  const pending = launch.isPending;

  // What still keeps Lançar off, said over it; and a day outside this month, said before it goes.
  const missing =
    amount === null || amount <= 0
      ? typed.trim() === ""
        ? "Falta o valor"
        : "Escreva o valor como 42,50"
      : !adjusting && how === null
        ? "Escolha o tipo"
        : !isDay(date)
          ? "Falta o dia"
          : name.trim() === ""
            ? "Falta o nome"
            : null;
  const build = (): Editable | null => {
    if (amount === null || amount <= 0 || !isDay(date)) return null;
    const common = {
      amount: amount as Cents,
      date: date as LocalDate,
      description: name.trim(),
    };
    if (adjusting && draft) return { ...draft, ...common };
    if (how === null) return null;
    if (how === "cartao")
      return card === null
        ? null
        : { type: "new", kind: "cartao", card, installments: count, ...common };
    return { type: "new", kind: how, ...common };
  };
  const built = build();
  const lines = built && linesOf(built, data);
  const touched = typed !== "" || name !== "";
  // A day the sheet does not have: nothing to write on.
  const noDay = missing === null && lines === null;
  const note =
    missing !== null
      ? touched
        ? missing
        : null
      : noDay
        ? "A planilha ainda não tem esse dia"
        : date > today
          ? `Vai para ${shortDate(date)}, um dia que ainda não chegou`
          : date.slice(0, 7) !== today.slice(0, 7)
            ? `Vai para ${shortDate(date)}, fora deste mês`
            : null;
  const parcels = PARCELS.includes(count) ? PARCELS : [...PARCELS, count].sort((a, b) => a - b);

  return (
    <form
      ref={form}
      tabIndex={inside ? -1 : undefined}
      className="q-entry"
      aria-label={adjusting ? "Ajustar antes de lançar" : "Lançar à mão"}
      onSubmit={(e) => {
        e.preventDefault();
        if (!built || missing !== null || noDay || pending) return;
        launch.mutate(
          {
            draft: built,
            name: `${built.description}, ${money(built.amount)}`,
            ...(use.by === "adjust" ? { key: use.key } : {}),
            ...(use.by === "saldo" ? { mark: use.key } : {}),
          },
          { onSuccess: onDone },
        );
      }}
    >
      {say && first && (
        <SaySentence
          field={first}
          cards={cards}
          // A new sentence replaces every field, so nothing from the last one stays behind.
          onFill={(e) => {
            setTyped(e.amount !== undefined ? reais(e.amount) : "");
            setHow(e.kind ?? null);
            if (e.kind === "cartao" && e.card) setCard(e.card);
            setCount(e.kind === "cartao" ? (e.installments ?? 1) : 1);
            const day = e.date ?? today;
            setDate(day);
            setOtherDay(day !== today && day !== yesterday);
            setName(e.description ?? "");
          }}
        />
      )}
      <label className="q-value-field">
        <span className="sr-only">Valor</span>
        <span aria-hidden="true">R$</span>
        <AmountInput
          ref={say ? undefined : first}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            onAmount?.(toCents(e.target.value) as Cents | null);
          }}
        />
      </label>
      {!adjusting && (
        <>
          <Chips
            name={`${id}-how`}
            legend="Tipo"
            value={how}
            onPick={setHow}
            options={HOW.filter((h) => h.kind !== "cartao" || cards.length > 0).map((h) => ({
              value: h.kind,
              label: (
                <>
                  <h.icon />
                  {h.label}
                </>
              ),
            }))}
          />
          {how === "cartao" && (
            <>
              <Chips
                name={`${id}-card`}
                legend="Cartão"
                value={card}
                onPick={setCard}
                options={cards.map((c) => ({
                  value: c.name,
                  label: (
                    <>
                      <CardAvatar name={c.name} />
                      {c.name}
                    </>
                  ),
                }))}
              />
              <Chips
                name={`${id}-parcels`}
                legend="Parcelas"
                value={count}
                onPick={setCount}
                options={parcels.map((n) => ({ value: n, label: n === 1 ? "À vista" : `${n}×` }))}
              />
            </>
          )}
        </>
      )}
      <label className="q-field">
        Nome
        <input
          value={name}
          maxLength={80}
          placeholder="Padaria"
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <Chips
        name={`${id}-day`}
        legend="Dia"
        value={otherDay ? "other" : date === yesterday ? "yesterday" : "today"}
        onPick={(d) => {
          setOtherDay(d === "other");
          if (d !== "other") setDate(d === "today" ? today : yesterday);
        }}
        options={[
          { value: "today", label: "Hoje" },
          { value: "yesterday", label: "Ontem" },
          {
            value: "other",
            label: (
              <>
                <IconToday />
                Outro dia
              </>
            ),
          },
        ]}
      />
      {otherDay && (
        <label className="q-field">
          Dia
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      )}
      {lines && <ChangeBox lines={lines} />}
      {launch.isError && (
        <p className="setting-error" role="alert">
          {reasonOf(launch.error)}
        </p>
      )}
      <p className="hint" aria-live="polite">
        {note}
      </p>
      {/* The figure as read, so "1950.00" can't go in as R$ 195.000,00 unseen */}
      <div className="q-actions">
        <button
          type="submit"
          className="q-go"
          disabled={(missing !== null || noDay) && !pending}
          aria-disabled={pending || undefined}
          aria-busy={pending || undefined}
        >
          {pending && <Spinner />}
          {pending
            ? "Lançando…"
            : goText({ text: "Lançar", amount: missing === null ? amount : null })}
        </button>
        {onCancel && (
          <button type="button" className="soft" disabled={pending} onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
};

/** Before → after for what is typed so far; null when the sheet has no such day. */
const linesOf = (draft: Editable, data: Pick<ProjectionResponse, "projection" | "cardsKnown">) => {
  try {
    // The name changes no figure: the box does not wait for it.
    const named = draft.description === "" ? { ...draft, description: "Sem nome" } : draft;
    return typedLines(named, data.projection, data.cardsKnown);
  } catch (e) {
    if (e instanceof EntryError) return null;
    throw e;
  }
};

/**
 * The entry over the screen it came from: from the bottom on a phone, on the side on a desk.
 * `use` null is closed. The launch belongs to whoever opened it, so closing the sheet while it
 * writes loses nothing: the answer still arrives there.
 */
export const EntrySheet = ({
  use,
  data,
  today,
  launch,
  onClose,
  onDone = onClose,
}: {
  use: EntryUse | null;
  data: Pick<ProjectionResponse, "projection" | "cardsKnown">;
  today: LocalDate;
  launch: ReturnType<typeof useLaunch>;
  onClose: () => void;
  onDone?: () => void;
}) => {
  const first = useRef<HTMLInputElement>(null);
  // Closed, it keeps drawing what it held until it is gone (Sheet).
  const last = useRef<EntryUse>({ by: "hand" });
  if (use) last.current = use;
  // With values hidden, a value brought from the item stays under its dots until the owner goes
  // into the field: opening the sheet does not do it for them.
  const covered = useValuesHidden() && last.current.by !== "hand";
  return (
    <Sheet
      open={use !== null}
      title={last.current.by === "adjust" ? "Ajustar" : "Lançar à mão"}
      named
      {...(covered ? {} : { initialFocus: first })}
      onClose={onClose}
    >
      <EntryForm
        use={last.current}
        data={data}
        today={today}
        launch={launch}
        first={first}
        onDone={onDone}
      />
    </Sheet>
  );
};

/**
 * Lançar com a Mia (Fase 4): one sentence fills the fields below; the owner checks them and taps
 * Lançar as always. Shown only while Mia is on and not resting for the month.
 */
const SaySentence = ({
  field,
  cards,
  onFill,
}: {
  field: RefObject<HTMLInputElement | null>;
  cards: readonly CardConfig[];
  onFill: (e: MiaEntry) => void;
}) => {
  const id = useId();
  const [frase, setFrase] = useState("");
  /** The sentence the fields hold now: "Preenchido" stays until another one is written. */
  const [filled, setFilled] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const fill = useMutation({
    mutationFn: (text: string) =>
      api.miaEntry(
        text,
        cards.map((c) => c.name),
      ),
    onSuccess: ({ lancamento }, text) => {
      if (!lancamento) {
        setSaid(LAUNCH.notUnderstood);
        return;
      }
      onFill(lancamento);
      setFilled(text);
      setSaid(null);
      // The phone keyboard closes, so the filled fields and Lançar show.
      field.current?.blur();
    },
    onError: (e) =>
      setSaid(e instanceof ApiError && e.status === 429 ? LAUNCH.resting : LAUNCH.silent),
  });
  const text = frase.trim();
  const send = () => {
    if (text && !fill.isPending) {
      setSaid(null);
      fill.mutate(text);
    }
  };
  return (
    <div className="q-say">
      <label htmlFor={`${id}-f`}>{LAUNCH.say}</label>
      <span className="q-say-field">
        <BrandMark width={24} className="mia-mark" />
        <AmountInput
          ref={field}
          id={`${id}-f`}
          autoComplete="off"
          maxLength={300}
          placeholder="Padaria 12,50 no Pix"
          enterKeyHint="go"
          value={frase}
          onChange={(e) => setFrase(e.target.value)}
          onKeyDown={(e) => {
            // Enter here fills the form; it must not launch it.
            if (e.key === "Enter") {
              e.preventDefault();
              send();
            }
          }}
        />
        {text !== "" && text === filled ? (
          <span className="q-filled">
            <IconCheck />
            Preenchido
          </span>
        ) : (
          text !== "" && (
            <button
              type="button"
              className="text-link"
              aria-disabled={fill.isPending || undefined}
              onClick={send}
            >
              {fill.isPending ? "Preenchendo…" : "Preencher"}
            </button>
          )
        )}
      </span>
      <p className="hint" aria-live="polite">
        {said}
      </p>
      <span className="sr-only" aria-live="polite">
        {filled !== null && filled === text ? "Preenchido. Confira e lance." : ""}
      </span>
    </div>
  );
};

/** Lançar à mão: a quiet way in under Para lançar, or a button of its own with no bank linked. */
export const ManualLaunch = ({
  data,
  today,
  className = "q-add",
}: {
  data: Pick<ProjectionResponse, "projection" | "cardsKnown">;
  today: LocalDate;
  className?: string;
}) => {
  const [open, setOpen] = useState(false);
  const shut = useRef(true);
  shut.current = !open;
  // Closed while it was writing, the sheet cannot say it failed: the toast does.
  const launch = useLaunch((e) => {
    if (shut.current) showToast({ entryId: null, text: reasonOf(e) });
  });
  return (
    <>
      <button
        type="button"
        className={className}
        aria-haspopup="dialog"
        aria-keyshortcuts="L"
        title="Lançar (L)"
        onClick={() => {
          used("lancar");
          launch.reset();
          setOpen(true);
        }}
      >
        <IconPlus />
        Lançar à mão
      </button>
      <EntrySheet
        use={open ? { by: "hand" } : null}
        data={data}
        today={today}
        launch={launch}
        onClose={() => setOpen(false)}
      />
    </>
  );
};
