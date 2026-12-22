import type { Cents, Draft, EntryKind, LocalDate, MiaEntry } from "@neko/engine";
import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import {
  allLaunched,
  type LaunchedView,
  type PurchasesView,
  type QueueItemView,
  type QueueLine,
  saldoView,
} from "../shared/queue.ts";
import type { BankView, IgnoredItem } from "../shared/types.ts";
import { AmountInput } from "./AmountInput.tsx";
import { ApiError, api, once, type ProjectionResponse, reasonOf, used } from "./api.ts";
import { CategoryIcon } from "./CategoryIcon.tsx";
import {
  bankLineName,
  bankSaid,
  bankText,
  billMove,
  detailsLabel,
  historyCount,
  jumpLabel,
  latestPurchases,
  maskMoney,
  money,
  morePurchases,
  paybackFollows,
  purchasesText,
  readAtLabel,
  shortDate,
  stalledShort,
  stalledText,
  toCents,
  undoneText,
  unmatchedText,
  waitingText,
} from "./format.ts";
import {
  IconAlert,
  IconCard,
  IconCheck,
  IconChevron,
  IconChevronLeft,
  IconIncome,
  IconPlus,
  IconReceipt,
  IconRefresh,
  IconRepeat,
  IconToday,
} from "./icons.tsx";
import { toggleValues, valuesHidden } from "./privacy.ts";

/**
 * Para lançar and Lançar à mão (specs/005-lancamentos, Fase 2). The screen sends drafts the
 * Worker built; nothing here decides a cell. Every launch shows Desfazer for a few seconds.
 */

/** How long Desfazer stays on screen after a launch. */
const UNDO_MS = 10_000;

/**
 * `ignored` brings back an item Ignorar took away; `entryId` undoes a launch of the queue item
 * `key`. `back` names the item Desfazer just brought back, so the deck shows it again.
 */
type Toast = {
  readonly entryId: string | null;
  readonly text: string;
  readonly ignored?: string;
  readonly key?: string;
  readonly back?: string;
} | null;
let toast: Toast = null;
const listeners = new Set<() => void>();
export const showToast = (t: Toast) => {
  toast = t;
  for (const f of listeners) f();
};
const useToast = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => toast,
  );

/**
 * What was answered (Lançar, Ignorar), by the reading of the sheet it was answered on. It stays out
 * of the queue until a newer reading says what became of it, on whatever tab that finds him: a read
 * that fails, or this device's copy, never offers again what was already written. Desfazer brings
 * it back at once.
 */
const answers = new Map<string, string>();
const answered = (queryClient: QueryClient, key: string) => {
  const on = queryClient.getQueryData<ProjectionResponse>(["projection"])?.sheet.readAt;
  if (on) answers.set(key, on);
};

const message = reasonOf;

/** One request: the Worker writes only if each changed line still holds what Neko showed. */
const useLaunch = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      draft,
      key,
      adjust,
    }: {
      draft: Draft;
      key?: string;
      name?: string;
      /** Outro valor: the value typed for one bill of a card item (`QueueItemView.adjust`). */
      adjust?: { due: LocalDate; amount: number };
    }) => {
      const result = await once(`launch:${JSON.stringify({ draft, adjust })}`, (id) =>
        api.launch({ id, draft, ...(key ? { key } : {}), ...(adjust ? { adjust } : {}) }),
      );
      if (result.state !== "done")
        throw new ApiError(
          422,
          "write",
          result.error ?? "Não gravou. A planilha ficou como estava.",
        );
      return result;
    },
    // The toast names what was written, so Desfazer says what it undoes.
    onSuccess: (r, { key, name }) => {
      if (key) answered(queryClient, key);
      showToast({
        entryId: r.entryId,
        text: name ? `Lançado: ${name}` : "Lançado na planilha",
        ...(key ? { key } : {}),
      });
      queryClient.invalidateQueries({ queryKey: ["projection"] });
    },
  });
};

/** Desfazer, at the bottom of Hoje, for a few seconds after each launch. */
export const LaunchToast = () => {
  const t = useToast();
  const queryClient = useQueryClient();
  const undo = useMutation({
    mutationFn: async (t: NonNullable<Toast>) => {
      if (t.ignored) {
        await api.unignore(t.ignored);
        return true;
      }
      const entryId = t.entryId;
      return entryId
        ? (await once(`undo:${entryId}`, () => api.undoEntry(entryId))).state === "undone"
        : false;
    },
    onSuccess: (undone, t) => {
      const back = undone ? (t.ignored ?? t.key) : undefined;
      if (back) answers.delete(back);
      showToast({
        entryId: null,
        text: undone ? undoneText(t.text) : "A planilha mudou depois. Desfaça direto na planilha.",
        ...(back ? { back } : {}),
      });
      queryClient.invalidateQueries({ queryKey: ["projection"] });
    },
    onError: (e) => showToast({ entryId: null, text: message(e) }),
  });
  // The clock stops while the pointer or the keyboard is on Desfazer, and starts over after.
  const [held, setHeld] = useState(false);
  // A toast that leaves under the pointer gets no mouseleave: the next one starts unheld.
  useEffect(() => {
    if (!t) setHeld(false);
  }, [t]);
  useEffect(() => {
    if (!t || undo.isPending || held) return;
    const timer = setTimeout(() => showToast(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [t, undo.isPending, held]);
  if (!t) return null;
  return (
    <div
      className="toast"
      role="status"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>{maskMoney(t.text)}</span>
      {(t.entryId || t.ignored) && (
        <button
          type="button"
          className="ghost small"
          disabled={undo.isPending}
          // Z reaches it from anywhere on the page, as in a mail app, before the toast goes.
          aria-keyshortcuts="Z"
          title="Desfazer (Z)"
          onClick={() => undo.mutate(t)}
        >
          {undo.isPending ? "Desfazendo…" : "Desfazer"}
        </button>
      )}
    </div>
  );
};

/** Under a bill's "O que lançar": what each pick writes (Android BILL_CHOICE_HOW). */
const BILL_CHOICE_HOW = [
  "Fatura e reembolso: a fatura vai para Saída e o reembolso para Entrada, os dois no dia do vencimento. O reembolso é o total da fatura, menos o que já voltou antes desse dia.",
  "Só a fatura: só a Saída muda. O reembolso fica em Para lançar, para quando você decidir.",
] as const;

const signed = (c: number) => `${c < 0 ? "−" : "+"}${money(Math.abs(c))}`;

/**
 * One change, read like a ledger line: where on the left, the new value on the right, and under
 * them what it was and by how much it moves.
 */
const Change = ({ line, allNew }: { line: QueueLine; allNew: boolean }) => {
  // When every line is new the box's head says so once; each line then needs no "Linha nova".
  const was =
    line.change === "economia"
      ? "Na aba Economia"
      : line.before === null
        ? allNew
          ? null
          : "Linha nova"
        : `Era ${money(line.before)}`;
  return (
    <li className="q-change">
      <span className="q-where">{bankText(line.label)}</span>
      <strong className="q-new">
        {line.change === "economia" ? signed(line.after) : money(line.after)}
      </strong>
      {was && <span className="q-was">{was}</span>}
      {line.diff !== null && line.diff !== 0 && <span className="q-diff">{signed(line.diff)}</span>}
      {line.note && <span className="q-why">{line.note}</span>}
    </li>
  );
};

/** Whether Lançar only adds lines (no line it changes, nothing in the Economia tab). */
const onlyNew = (lines: readonly QueueLine[]) =>
  lines.every((l) => l.before === null && l.change !== "economia");

/** What Lançar writes in the sheet; past the first three, behind a tap. */
const Impact = ({ lines }: { lines: readonly QueueLine[] }) => {
  const first = lines.slice(0, 3);
  const rest = lines.slice(3);
  const allNew = onlyNew(lines);
  return (
    <div className="q-impact">
      <p className="q-impact-head">
        {!allNew
          ? "Na planilha"
          : lines.length === 1
            ? "Linha nova na planilha"
            : `${lines.length} linhas novas na planilha`}
      </p>
      <ul>
        {first.map((l) => (
          <Change key={`${l.label}|${l.before}|${l.after}`} line={l} allNew={allNew} />
        ))}
      </ul>
      {rest.length > 0 && (
        <details className="formula">
          <summary>
            <IconChevron />
            Mais {rest.length === 1 ? "1 mudança" : `${rest.length} mudanças`}
          </summary>
          <ul>
            {rest.map((l) => (
              <Change key={`${l.label}|${l.before}|${l.after}`} line={l} allNew={allNew} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

type Purchase = PurchasesView["lines"][number];

/** `text` with `part` in bold: the figure a sentence asks to check stands out as the headline's. */
const strong = (text: string, part: string) => {
  const at = text.indexOf(part);
  return at < 0 ? (
    text
  ) : (
    <>
      {text.slice(0, at)}
      <strong>{part}</strong>
      {text.slice(at + part.length)}
    </>
  );
};

/** `5 out ·` held together, so a wrapped line never starts with the dot or splits the day. */
const lead = (day: string) => `${shortDate(day)} ·`.replaceAll(" ", "\u00a0");

/** `15 out · 1/3`: when, and which parcel when it is one. */
const purchaseWhen = (l: Purchase) =>
  [
    l.date && shortDate(l.date),
    l.installment !== null && l.installments !== null && `${l.installment}/${l.installments}`,
  ]
    .filter(Boolean)
    .join(" · ");

const Purchase = ({ line }: { line: Purchase }) => (
  <li>
    <span className="text">
      {bankLineName(line)} <small>{purchaseWhen(line)}</small>
    </span>
    <span className={line.amount < 0 ? "amount pos" : "amount"}>{money(line.amount)}</span>
  </li>
);

const Purchases = ({ rows }: { rows: readonly Purchase[] }) => (
  <ul>
    {rows.map((l, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: the bank can list two equal purchases.
      <Purchase key={`${l.description}|${l.date}|${i}`} line={l} />
    ))}
  </ul>
);

/**
 * How one bill moves and why, like a receipt (specs/005-lancamentos): the change on top, then the
 * purchases behind it, the biggest first. The rows in sight always add up to the change: the rest
 * folds into one row with its sum, and the bank's rounding has a row of its own. When nothing adds
 * up, the newest purchases wait behind a tap, so nobody tries to add them.
 */
const BillGroup = ({ g, own, other }: { g: PurchasesView; own: boolean; other: boolean }) => {
  const hidden = g.lines.slice(g.shown);
  const moved = `${billMove(g.change)} ${money(Math.abs(g.change))}`;
  const made = g.lines.length > 1 ? purchasesText(g) : "";
  return (
    <div className="q-bill bank-lines">
      {own ? (
        <p className="q-delta">
          {billMove(g.change)} <strong>{money(Math.abs(g.change))}</strong>
        </p>
      ) : (
        <p className="q-buys-head">
          Fatura de {lead(g.due)} {moved}
        </p>
      )}
      {g.exact ? (
        <>
          {own && made && <p className="q-delta-sub">{made}</p>}
          {g.shown > 0 && <Purchases rows={g.lines.slice(0, g.shown)} />}
          {hidden.length > 0 && (
            <details className="formula q-more">
              <summary>
                <span>
                  {morePurchases(hidden.length, g.shown)}
                  <IconChevron />
                </span>
                <span className="amount">{money(g.more)}</span>
              </summary>
              <Purchases rows={hidden} />
            </details>
          )}
          {(g.repeated !== 0 || g.rounding !== 0) && (
            <ul className="q-adjust">
              {g.repeated !== 0 && (
                <li>
                  <span className="text">Parcelas das compras acima</span>
                  <span className="amount">{money(g.repeated)}</span>
                </li>
              )}
              {g.rounding !== 0 && (
                <li>
                  <span className="text">Arredondamento do banco</span>
                  <span className="amount">{money(g.rounding)}</span>
                </li>
              )}
            </ul>
          )}
        </>
      ) : (
        g.lines.length > 0 && (
          <>
            <p className="q-warn">
              <IconAlert />
              <span>{strong(unmatchedText(g.due, g.bill, other), money(g.bill))}</span>
            </p>
            <details className="formula q-more">
              <summary>
                <span>
                  {latestPurchases(g.lines.length, g.to)}
                  <IconChevron />
                </span>
              </summary>
              <Purchases rows={g.lines} />
            </details>
          </>
        )
      )}
    </div>
  );
};

const BillChange = ({
  groups,
  due,
  other,
}: {
  groups: readonly PurchasesView[];
  due: LocalDate;
  /** The bill Outro valor can change, if any. */
  other: LocalDate | undefined;
}) => (
  <div className="q-bills">
    {groups.map((g) => (
      <BillGroup key={g.due} g={g} own={g.due === due} other={g.due === other} />
    ))}
  </div>
);

/** The day's whole cell and what the bank showed, for whoever wants to check; none, nothing to open. */
const detailsOf = (item: QueueItemView, lines: readonly QueueLine[]) => ({
  cells: lines.flatMap((l) => (l.cell ? [l.cell] : [])),
  bank: item.bank,
});

const Details = ({ id, of }: { id: string; of: ReturnType<typeof detailsOf> }) => (
  <ul className="q-bank" id={id}>
    {of.cells.map((c) => (
      <li key={`${c.label}|${c.before}`}>
        <span>{c.label}</span>
        <span>
          {money(c.before)} → {money(c.after)}
        </span>
      </li>
    ))}
    {of.bank.map((m) => (
      <li key={`${m.date}|${m.amount}|${m.description}`}>
        <span>
          {lead(m.date)} {bankText(m.description)}
        </span>
        <span className={m.amount > 0 ? "pos" : undefined}>
          {m.amount > 0 ? "+" : "−"}
          {money(Math.abs(m.amount))}
        </span>
      </li>
    ))}
  </ul>
);

const HOW: readonly { kind: EntryKind; label: string }[] = [
  { kind: "diario", label: "Pix ou débito" },
  { kind: "entrada", label: "Entrada" },
  { kind: "conta", label: "Conta" },
];

const PARCELS = [1, 2, 3, 6, 10, 12];

type Editable = Extract<Draft, { type: "new" } | { type: "fix" } | { type: "advance" }>;

const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");

/**
 * Valor, tipo and Lançar. With a draft from Para lançar (Ajustar), only value, day and name
 * change; by hand, the owner also says how it was paid, and the parcels on a card.
 */
export const EntryForm = ({
  draft,
  cards = [],
  today,
  launchKey,
  onValor = true,
  onAmount,
  onClose,
  onDone = onClose,
}: {
  draft?: Editable;
  cards?: readonly string[];
  today: LocalDate;
  launchKey?: string;
  /**
   * False when the amount comes ready to confirm: the keyboard starts on the form, as on Android. On
   * Valor it would show an amount kept hidden, and an Enter still held would launch it unread.
   */
  onValor?: boolean;
  /** Told the amount as it is typed, null while the field has none. */
  onAmount?: (amount: Cents | null) => void;
  onClose: () => void;
  onDone?: () => void;
}) => {
  const id = useId();
  const [typed, setTyped] = useState(draft ? reais(draft.amount) : "");
  const [how, setHow] = useState<string>(
    draft?.type === "new" ? (draft.card ? `card:${draft.card}` : draft.kind) : "diario",
  );
  const [count, setCount] = useState(1);
  const [date, setDate] = useState<string>(draft?.date ?? today);
  const [name, setName] = useState(draft?.description ?? "");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!onValor) form.current?.focus({ preventScroll: true });
  }, [onValor]);
  const launch = useLaunch();
  const amount = toCents(typed);
  const card = how.startsWith("card:") ? how.slice(5) : null;
  const parcels = PARCELS.includes(count) ? PARCELS : [...PARCELS, count].sort((a, b) => a - b);
  const mia = useQuery({ queryKey: ["mia"], queryFn: api.mia, staleTime: 60_000 });
  // Lançar com a Mia, by hand only, while she is on and not resting for the month.
  const say = !draft && mia.data?.ligada === true && !mia.data.pausadaAte;
  const ok =
    amount !== null &&
    amount > 0 &&
    name.trim() !== "" &&
    // A sentence that left the way of paying open asks the owner to pick one.
    (draft !== undefined || how !== "") &&
    /^\d{4}-\d{2}-\d{2}$/.test(date);
  // What still keeps Lançar off, said beside it; and a day outside this month, said before it goes.
  const missing =
    amount === null || amount <= 0
      ? typed.trim() === ""
        ? "Falta o valor"
        : "Escreva o valor como 42,50"
      : name.trim() === ""
        ? "Falta o nome"
        : draft === undefined && how === ""
          ? "Escolha o tipo"
          : !/^\d{4}-\d{2}-\d{2}$/.test(date)
            ? "Falta o dia"
            : null;
  const away =
    missing !== null
      ? null
      : date > today
        ? `Vai para ${shortDate(date)}, um dia que ainda não chegou`
        : date.slice(0, 7) !== today.slice(0, 7)
          ? `Vai para ${shortDate(date)}, fora deste mês`
          : null;

  const build = (): Draft | null => {
    if (!ok || amount === null) return null;
    const common = { amount: amount as Cents, date: date as LocalDate, description: name.trim() };
    if (draft?.type === "fix" || draft?.type === "advance") return { ...draft, ...common };
    if (card) return { type: "new", kind: "cartao", card, installments: count, ...common };
    return { type: "new", kind: (draft?.kind ?? how) as EntryKind, ...common };
  };

  return (
    <form
      ref={form}
      tabIndex={-1}
      className="panel sim entry"
      aria-label={draft ? "Ajustar antes de lançar" : "Lançar à mão"}
      onSubmit={(e) => {
        e.preventDefault();
        const d = build();
        if (d)
          launch.mutate(
            { draft: d, ...(launchKey ? { key: launchKey } : {}) },
            { onSuccess: onDone },
          );
      }}
    >
      {say && (
        <SaySentence
          cards={cards}
          // A new sentence replaces every field, so nothing from the last one stays behind.
          onFill={(e) => {
            setTyped(e.amount !== undefined ? reais(e.amount) : "");
            setHow(e.kind === "cartao" && e.card ? `card:${e.card}` : (e.kind ?? ""));
            setCount(e.kind === "cartao" ? (e.installments ?? 1) : 1);
            setDate(e.date ?? today);
            setName(e.description ?? "");
          }}
        />
      )}
      <label className="field" htmlFor={`${id}-v`}>
        Valor
      </label>
      <span className="affix big">
        <span aria-hidden="true">R$</span>
        <AmountInput
          id={`${id}-v`}
          inputMode="decimal"
          autoComplete="off"
          // biome-ignore lint/a11y/noAutofocus: the value is what this form opens for, unless Mia is on
          autoFocus={onValor && !say}
          placeholder="0,00"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            onAmount?.(toCents(e.target.value) as Cents | null);
          }}
        />
      </span>
      {!draft && (
        <>
          <span className="field" id={`${id}-how`}>
            Tipo
          </span>
          <fieldset className="how" aria-labelledby={`${id}-how`}>
            {[...HOW, ...cards.map((c) => ({ kind: `card:${c}`, label: c }))].map((o) => (
              <button
                key={o.kind}
                type="button"
                className="chip-button"
                aria-pressed={how === o.kind}
                onClick={() => setHow(o.kind)}
              >
                {o.label}
              </button>
            ))}
          </fieldset>
          {card && (
            <fieldset className="parcels" aria-label="Parcelas">
              {parcels.map((n) => (
                <button
                  key={n}
                  type="button"
                  className="chip-button"
                  aria-pressed={count === n}
                  onClick={() => setCount(n)}
                >
                  {n === 1 ? "À vista" : `${n}×`}
                </button>
              ))}
            </fieldset>
          )}
        </>
      )}
      <div className="entry-row">
        <label className="field">
          Nome
          <input
            value={name}
            maxLength={80}
            placeholder="Padaria"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="field">
          Dia
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      {launch.isError && (
        <p className="setting-error" role="alert">
          {message(launch.error)}
        </p>
      )}
      <p className="hint" aria-live="polite">
        {missing ?? away}
      </p>
      <div className="actions">
        {/* The figure as read, so "1950.00" can't go in as R$ 195.000,00 unseen */}
        <button type="submit" disabled={!ok || launch.isPending}>
          {launch.isPending ? "Lançando…" : ok ? `Lançar ${money(amount)}` : "Lançar"}
        </button>
        <button type="button" className="ghost" disabled={launch.isPending} onClick={onClose}>
          Cancelar
        </button>
      </div>
    </form>
  );
};

/**
 * Lançar com a Mia (Fase 4): one sentence fills the fields below; the owner checks them and taps
 * Lançar as always. Shown only while Mia is on and not resting for the month.
 */
const SaySentence = ({
  cards,
  onFill,
}: {
  cards: readonly string[];
  onFill: (e: MiaEntry) => void;
}) => {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [frase, setFrase] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const fill = useMutation({
    mutationFn: () => api.miaEntry(frase.trim(), cards),
    onSuccess: ({ lancamento }) => {
      if (!lancamento) {
        setSaid("A Mia não entendeu. Diga o valor e o tipo.");
        return;
      }
      onFill(lancamento);
      // The line names what is still missing, so Lançar off is never a puzzle.
      setSaid(
        lancamento.amount === undefined
          ? "A Mia preencheu. Diga o valor e lance."
          : !lancamento.kind
            ? "A Mia preencheu. Escolha o tipo e lance."
            : !lancamento.description
              ? "A Mia preencheu. Dê um nome e lance."
              : "A Mia preencheu. Confira e lance.",
      );
      // The phone keyboard closes, so the filled fields and Lançar show.
      input.current?.blur();
    },
    onError: (e) =>
      setSaid(
        e instanceof ApiError && e.status === 429
          ? "A Mia descansa até o mês que vem. Preencha abaixo."
          : "A Mia não respondeu. Preencha abaixo.",
      ),
  });
  const send = () => {
    if (frase.trim() && !fill.isPending) {
      setSaid(null);
      fill.mutate();
    }
  };
  return (
    <div className="say">
      <label className="field" htmlFor={`${id}-f`}>
        Numa frase
      </label>
      <span className="say-row">
        <AmountInput
          ref={input}
          id={`${id}-f`}
          // biome-ignore lint/a11y/noAutofocus: with Mia on, the sentence is what the form opens for
          autoFocus
          autoComplete="off"
          maxLength={300}
          placeholder="Padaria 12,50 no Pix"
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
        <button
          type="button"
          className="ghost small"
          aria-disabled={!frase.trim() || fill.isPending}
          onClick={send}
        >
          {fill.isPending ? "Preenchendo…" : "Preencher"}
        </button>
      </span>
      <p className="hint" aria-live="polite">
        {said}
      </p>
    </div>
  );
};

/** Lançar à mão: a button on Hoje that opens the form in place. */
export const ManualLaunch = ({ cards, today }: { cards: readonly string[]; today: LocalDate }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="add"
        aria-expanded={open}
        aria-keyshortcuts="L"
        title="Lançar (L)"
        onClick={() => {
          if (!open) used("lancar");
          setOpen(!open);
        }}
      >
        <IconPlus />
        Lançar à mão
      </button>
      {open && <EntryForm cards={cards} today={today} onClose={() => setOpen(false)} />}
    </>
  );
};

/** The item's mark: what it is about when the name says it, else what kind of line it makes. */
/**
 * Outro valor (specs/005-lancamentos): the bill's value as the bank's app shows it, typed in when
 * the bank's purchases don't explain the change. The Worker builds what it writes from its own
 * read; the payback, when the option has one, follows the value typed.
 */
const OtherValue = ({
  adjust,
  draft,
  launchKey,
  name,
  onClose,
  onDone,
  onPending,
}: {
  adjust: NonNullable<QueueItemView["adjust"]>;
  draft: Extract<Draft, { type: "card" }>;
  launchKey: string;
  name: string;
  onClose: () => void;
  onDone: () => void;
  /** While it writes, the item's other answers (Ignorar, the choice) wait. */
  onPending: (pending: boolean) => void;
}) => {
  const id = useId();
  const [typed, setTyped] = useState("");
  const launch = useLaunch();
  // Written stays pending while the item slides away, so a second Enter never sends it again.
  const pending = launch.isPending || launch.isSuccess;
  useEffect(() => onPending(pending), [pending, onPending]);
  const amount = toCents(typed);
  const ok = amount !== null && amount > 0;
  const payback = draft.also?.some((a) => a.line.date === adjust.due) ?? false;
  return (
    <form
      className="panel sim entry"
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
        if (!ok || amount === null || pending) return;
        launch.mutate(
          {
            draft,
            key: launchKey,
            name: `${name}, ${money(amount)}`,
            adjust: { due: adjust.due, amount },
          },
          { onSuccess: onDone },
        );
      }}
    >
      <label className="field" htmlFor={`${id}-v`}>
        Valor da fatura no app do banco
      </label>
      <span className="affix big">
        <span aria-hidden="true">R$</span>
        <AmountInput
          id={`${id}-v`}
          inputMode="decimal"
          autoComplete="off"
          // biome-ignore lint/a11y/noAutofocus: the value is what this form opens for
          autoFocus
          placeholder="0,00"
          aria-describedby={`${id}-h`}
          aria-invalid={(typed.trim() !== "" && !ok) || undefined}
          enterKeyHint="done"
          readOnly={pending}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </span>
      {/* One block, so the line that waits for a bad value takes no room until it has one */}
      <div className="q-notes">
        <p className="hint" id={`${id}-h`}>
          {bankSaid(adjust.bank)}.{payback && ` ${paybackFollows(adjust.ahead)}`}
        </p>
        <p className="hint" aria-live="polite">
          {typed.trim() !== "" && !ok ? "Escreva o valor como 42,50" : ""}
        </p>
      </div>
      {launch.isError && (
        <p className="setting-error" role="alert">
          {message(launch.error)}
        </p>
      )}
      {/* The same row as the item's own answers: Lançar wide, Cancelar beside it */}
      <div className="q-actions">
        {/* The figure as read, so "1950.00" can't go in as R$ 195.000,00 unseen */}
        <button
          type="submit"
          className="q-go"
          disabled={!ok && !pending}
          aria-disabled={pending || undefined}
          aria-busy={pending || undefined}
        >
          {pending && <span className="q-spinner" aria-hidden="true" />}
          {pending ? "Lançando…" : ok ? `Lançar ${money(amount)}` : "Lançar"}
        </button>
        <button type="button" className="ghost" disabled={pending} onClick={onClose}>
          Cancelar
        </button>
      </div>
    </form>
  );
};

const KIND_ICON: Partial<Record<QueueItemView["kind"], () => React.JSX.Element>> = {
  cartao: IconCard,
  entrada: IconIncome,
  resgate: IconIncome,
  previsto: IconToday,
  "conta-propria": IconRepeat,
  guardar: IconRepeat,
};
const Mark = ({ item }: { item: QueueItemView }) => {
  const Kind = KIND_ICON[item.kind] ?? IconReceipt;
  return (
    <span className="avatar" aria-hidden="true">
      {item.kind === "cartao" || item.kind === "previsto" ? (
        <Kind />
      ) : (
        <CategoryIcon text={item.title} fallback={<Kind />} />
      )}
    </span>
  );
};

const Row = ({
  item,
  writing,
  today,
  choice,
  onChoice,
  onGone,
  onTyping,
  onBusy,
}: {
  item: QueueItemView;
  writing: boolean;
  today: LocalDate;
  /** The picked option, kept by the deck so paging away and back never resets it. */
  choice: number;
  onChoice: (choice: number) => void;
  onGone: (key: string) => void;
  /** Outro valor open: the deck holds still, so a page never drops what is being typed. */
  onTyping: (typing: boolean) => void;
  /** Its answer on the way or just in: the deck keeps it until it slides off. */
  onBusy: (busy: boolean) => void;
}) => {
  const id = useId();
  const [adjusting, setAdjusting] = useState(false);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const launch = useLaunch();
  const queryClient = useQueryClient();
  // Done: the item slides off the deck before the next one takes its place.
  const leave = () => {
    setLeaving(true);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(
      () => {
        onGone(item.key);
        // Undone before it was off the deck: the item stays, with its buttons.
        setLeaving(false);
      },
      still ? 120 : 220,
    );
  };
  const answer = useMutation({
    mutationFn: async (a: { ignore: true } | { use: "guardado" | "corrente" }) => {
      if ("ignore" in a) await api.ignore(item.key);
      else await api.accountUse(item.key.replace(/^conta:/, ""), a.use);
      return "ignore" in a;
    },
    onSuccess: (ignored) => {
      answered(queryClient, item.key);
      if (ignored)
        showToast({ entryId: null, text: `Ignorado: ${bankText(item.title)}`, ignored: item.key });
      leave();
      queryClient.invalidateQueries({ queryKey: ["projection"] });
    },
  });
  const option = item.options[choice] ?? item.options[0];
  const draft = option?.draft ?? null;
  const question = item.options.every((o) => o.draft === null);
  // A bill whose purchases don't add up to the change: Lançar says the bank's figure it writes.
  const unsureBill = item.purchases.find((g) => !g.exact && g.lines.length > 0);
  // A total to check is never launched blind: with values hidden, the button shows them first.
  const blind = unsureBill !== undefined && valuesHidden();
  const unsure = unsureBill !== undefined;
  const name = bankText(item.title);
  // The toast says what and how much: "Lançado: Fatura Cartão Azul, R$ 3.259,11".
  const said = (amount: number | null) => (amount === null ? name : `${name}, ${money(amount)}`);
  const other = useRef<HTMLButtonElement>(null);
  const [otherPending, setOtherPending] = useState(false);
  const busy = launch.isPending || answer.isPending || leaving || otherPending;
  useLayoutEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  const error = launch.error ?? answer.error;
  const lines = option?.lines ?? [];
  // Outro valor open: the form says what the bank showed; the receipt, Ignorar and the bank's
  // lines wait under it, so nothing on screen argues with the value being typed.
  const typing = adjusting && draft?.type === "card" && item.adjust !== undefined;
  useEffect(() => {
    onTyping(typing);
    return () => onTyping(false);
  }, [typing, onTyping]);
  const details = detailsOf(item, lines);
  const hasDetails = details.cells.length > 0 || details.bank.length > 0;
  return (
    <li
      className={`q-item${leaving ? " leaving" : ""}${busy ? " busy" : ""}`}
      data-key={item.key}
      aria-busy={busy}
    >
      <div className="q-head">
        <Mark item={item} />
        <span className="name" id={`${id}-name`}>
          {name}
        </span>
        <span className="meta">
          {item.kind === "cartao" ? `Vence ${shortDate(item.date)}` : shortDate(item.date)}
        </span>
      </div>
      {item.purchases.length > 0 && !typing && (
        <BillChange groups={item.purchases} due={item.date} other={item.adjust?.due} />
      )}
      {item.note && <p className="q-note">{item.note}</p>}
      {item.options.length > 1 && !question && (
        <>
          {/* Read aloud once, from the legend */}
          <p className="q-choice-head" aria-hidden="true">
            O que lançar
          </p>
          {/* One pick of a few, native radios as Android's radio group: ← and → move the pick. */}
          <fieldset className="q-choice">
            <legend className="sr-only">O que lançar</legend>
            {item.options.map((o, i) => (
              <label key={o.label}>
                <input
                  type="radio"
                  name={`${id}-choice`}
                  checked={choice === i}
                  disabled={busy}
                  onChange={() => onChoice(i)}
                />
                {o.label}
              </label>
            ))}
          </fieldset>
          {/* What each pick writes, one tap away, as every figure's "Como é calculado". */}
          {item.kind === "cartao" && (
            <details className="formula q-choice-how">
              <summary>
                <IconChevron />
                Como é calculado
              </summary>
              {BILL_CHOICE_HOW.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </details>
          )}
        </>
      )}
      {/* Outro valor writes its own figure: the bank's lines would contradict what is typed */}
      {lines.length > 0 && !typing && <Impact lines={lines} />}
      {typing && draft?.type === "card" && item.adjust ? (
        <OtherValue
          adjust={item.adjust}
          draft={draft}
          launchKey={item.key}
          name={name}
          onClose={() => {
            setAdjusting(false);
            requestAnimationFrame(() => other.current?.focus());
          }}
          onDone={leave}
          onPending={setOtherPending}
        />
      ) : adjusting &&
        draft &&
        draft.type !== "card" &&
        draft.type !== "forecast" &&
        draft.type !== "parte" ? (
        <EntryForm
          draft={draft}
          today={today}
          launchKey={item.key}
          onClose={() => setAdjusting(false)}
          onDone={leave}
        />
      ) : (
        <div className="q-actions">
          {question ? (
            item.options.map(
              (o) =>
                o.answer && (
                  <button
                    key={o.label}
                    type="button"
                    className="ghost"
                    disabled={busy}
                    aria-describedby={`${id}-name`}
                    onClick={() => o.answer && answer.mutate({ use: o.answer })}
                  >
                    {o.label}
                  </button>
                ),
            )
          ) : (
            <>
              <button
                type="button"
                // A total to check first is not the default answer: outlined beside Outro valor,
                // so neither reads as the safe tap. It never takes the focus by itself (see onGone).
                className={unsure ? "q-go ghost" : "q-go"}
                data-check={unsure || undefined}
                disabled={!blind && (!writing || !draft || (busy && !launch.isPending))}
                aria-disabled={launch.isPending || undefined}
                aria-busy={launch.isPending || undefined}
                aria-describedby={`${id}-name`}
                onClick={() =>
                  blind
                    ? toggleValues()
                    : !busy &&
                      draft &&
                      launch.mutate(
                        { draft, key: item.key, name: said(item.amount) },
                        { onSuccess: leave },
                      )
                }
              >
                {launch.isPending && <span className="q-spinner" aria-hidden="true" />}
                {launch.isPending
                  ? "Lançando…"
                  : blind
                    ? "Mostrar valores para conferir"
                    : !unsureBill
                      ? "Lançar"
                      : draft?.type === "card" && draft.bills.length === 1
                        ? `Lançar ${money(unsureBill.bill)}`
                        : "Lançar o total do banco"}
              </button>
              {item.adjust && draft?.type === "card" && (
                <button
                  ref={other}
                  type="button"
                  className="ghost"
                  // Like the total beside it, a bill to check first: the focus goes to the title.
                  data-check
                  disabled={!writing || busy}
                  aria-describedby={`${id}-name`}
                  onClick={() => setAdjusting(true)}
                >
                  Outro valor
                </button>
              )}
              {item.adjustable && draft?.type !== "card" && (
                <button
                  type="button"
                  className="ghost"
                  disabled={!writing || busy}
                  aria-describedby={`${id}-name`}
                  onClick={() => setAdjusting(true)}
                >
                  Ajustar
                </button>
              )}
            </>
          )}
        </div>
      )}
      {error && (
        <p className="setting-error" role="alert">
          {message(error)}
        </p>
      )}
      {/* Detalhes to check, Ignorar to leave: both quiet, under the answer */}
      {!typing && (
        <div className="q-foot">
          {hasDetails && (
            <button
              type="button"
              className="q-toggle"
              aria-expanded={open}
              aria-controls={`${id}-d`}
              onClick={() => setOpen(!open)}
            >
              <IconChevron />
              {detailsLabel(details.bank.length, [
                ...new Set(details.cells.flatMap((c) => (c.date ? [c.date] : []))),
              ])}
            </button>
          )}
          <button
            type="button"
            className="text-link q-ignore"
            disabled={busy}
            aria-describedby={`${id}-name`}
            onClick={() => answer.mutate({ ignore: true })}
          >
            Ignorar
          </button>
        </div>
      )}
      {hasDetails && open && !typing && <Details id={`${id}-d`} of={details} />}
    </li>
  );
};

/** With nothing left to launch: yesterday's Saldo, the sheet's beside the bank's, and the gap. */
const Saldo = ({
  bank,
  writing,
  stalled,
  stallSaid,
}: {
  bank: BankView;
  writing: boolean;
  /** Banks Meu Pluggy stopped reading: the gap's button then is no default. */
  stalled: NonNullable<BankView["stalled"]>;
  /** Hoje's figure already says which bank stopped: said once, not again here. */
  stallSaid: boolean;
}) => {
  const s = saldoView(bank.saldo);
  const [fixing, setFixing] = useState(false);
  if (!s) return null;
  const even = s.diff === 0;
  // Only the bank being late with planned lines: nothing to launch, so nothing to fix either.
  const waiting = s.waiting.length > 0;
  return (
    <div className="q-saldo">
      <p className={`q-verdict${even || waiting ? " even" : ""}`}>
        {even || waiting ? (
          <>
            <IconCheck />
            Tudo lançado
          </>
        ) : (
          `${s.diff > 0 ? "Faltam" : "Sobram"} ${money(Math.abs(s.diff))} na planilha`
        )}
      </p>
      <dl className="q-compare">
        <div>
          <dt>Planilha</dt>
          <dd>{money(s.sheet)}</dd>
        </div>
        <div>
          <dt>Banco</dt>
          <dd>{money(s.bank)}</dd>
        </div>
      </dl>
      <p className="q-saldo-when">
        Conferido até o fim de {shortDate(s.date)}
        {even ? ": bate com o banco." : "."}
      </p>
      {waiting && <p className="hint">{waitingText(s.waiting)}</p>}
      {s.stale.length > 0 && (
        <p className="hint">Sem atualizar hoje: {s.stale.join(", ")}. O saldo pode estar velho.</p>
      )}
      {stalled.length > 0 && !stallSaid && <p className="hint">{stalledText(stalled)}</p>}
      {s.draft?.type === "new" &&
        (fixing ? (
          <EntryForm draft={s.draft} today={s.date} onClose={() => setFixing(false)} />
        ) : (
          writing && (
            <div className="q-actions">
              {/* The screen's one filled button: Lançar à mão waits quiet under it. With a bank
              not read for days the gap may be stale, so it is outlined, no default. */}
              <button
                type="button"
                className={stalled.length > 0 ? "q-go ghost" : "q-go"}
                onClick={() => setFixing(true)}
              >
                Lançar a diferença
              </button>
            </div>
          )
        ))}
    </div>
  );
};

/**
 * How fresh the bank numbers are, and Atualizar: Meu Pluggy reads every bank now (about half a
 * minute) and the screen shows the news. With no session there, the owner signs in from the
 * Android app, whose WebView can hand Neko the session; a browser tab cannot.
 */
const Refresh = ({
  syncedAt,
  stalled,
}: {
  syncedAt: string | null;
  stalled: NonNullable<BankView["stalled"]>;
}) => {
  const queryClient = useQueryClient();
  const refresh = useMutation({
    mutationFn: api.refreshBanks,
    // Offline, React Query would hold the call until the connection is back; the app says it failed.
    networkMode: "always",
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["projection"] }),
  });
  const needsSignIn = refresh.data?.signIn === true;
  const text = refresh.isPending
    ? "Atualizando os bancos…"
    : needsSignIn
      ? "Para atualizar os bancos na hora, entre no Meu Pluggy pelo app no celular: Atualizar e depois Entrar."
      : // Neko itself did not answer (or there is no internet): no bank is to blame.
        refresh.isError
        ? "O Neko não conseguiu atualizar os bancos. O que foi lido antes continua aqui; tente mais tarde."
        : refresh.data?.ok === false
          ? "Algum banco não respondeu ao Meu Pluggy. O que foi lido antes continua aqui; tente mais tarde."
          : // The read time is the oldest bank's: with a stalled one, that bank's own, so name it instead.
            stalled.length > 0
            ? stalledShort(stalled)
            : syncedAt
              ? `Bancos lidos ${readAtLabel(syncedAt).replaceAll(" ", "\u00a0")}`
              : "Bancos ainda não lidos";
  return (
    <p className="q-sync">
      <span aria-live="polite">{text}</span>
      {!needsSignIn && (
        <button
          type="button"
          className="text-link refresh"
          disabled={refresh.isPending}
          onClick={() => refresh.mutate()}
        >
          <IconRefresh />
          Atualizar
        </button>
      )}
    </p>
  );
};

/**
 * Para lançar on screen saying "Tudo lançado" counts the day in the streak: a quiet day is a day
 * in order. Asked once per reading of the bank; the Worker checks the queue again before it counts,
 * and the reading after shows the day counted.
 */
const useCheckDay = (due: boolean, reading: BankView) => {
  const queryClient = useQueryClient();
  const asked = useRef<BankView | null>(null);
  const { mutate } = useMutation({
    mutationFn: api.checkHabit,
    onSuccess: (r) => {
      if (r.counted) queryClient.invalidateQueries({ queryKey: ["projection"] });
    },
  });
  useEffect(() => {
    if (!due || asked.current === reading) return;
    asked.current = reading;
    mutate();
  }, [due, reading, mutate]);
};

/** Where the evening notification lands (worker/push.ts PARA_LANCAR). */
const PARA_LANCAR_ID = "para-lancar";

/**
 * Para lançar on Hoje: a deck, one item at a time. "4 de 6" between the arrows says where in the
 * whole queue, and the edges under the card say more are waiting.
 */
export const ParaLancar = ({
  bank,
  readAt,
  writing,
  today,
  counted,
  stallSaid = false,
}: {
  bank: BankView;
  /** When the sheet this queue comes from was read. */
  readAt: string;
  writing: boolean;
  today: LocalDate;
  /** Today already counts in the streak: the sheet changed or this was already checked. */
  counted: boolean;
  /** Hoje's figure already says which bank stopped being read: the queue does not repeat it. */
  stallSaid?: boolean;
}) => {
  const queue = bank.queue;
  useCheckDay(allLaunched(queue, bank.saldo) && !counted, bank);
  // Desfazer's toast draws the deck again, with the item it brought back.
  useToast();
  const listed = new Set((queue ?? []).map((i) => i.key));
  // Answered items count as done, so "5 de 6" never moves when Hoje is read again.
  // The one in front while its answer lands: it slides off before it goes.
  const holding = useRef(false);
  const front = useRef<string | undefined>(undefined);
  const hold = useCallback((busy: boolean) => {
    holding.current = busy;
  }, []);
  const gone = new Set(
    [...answers]
      .filter(([k, on]) => readAt <= on || !listed.has(k))
      .map(([k]) => k)
      .filter((k) => !(holding.current && k === front.current)),
  );
  const [at, setAt] = useState(0);
  const [, redraw] = useState(0);
  const [back, setBack] = useState(false);
  // Hoje opens with its item in place; only a move of yours (a page, an answer) slides the next in.
  const [moved, setMoved] = useState(false);
  // "5 de 6" opens the list of items, to go straight to one.
  const [jumping, setJumping] = useState(false);
  // An item's Outro valor is open: no paging until it is sent or Cancelar.
  const [typing, setTyping] = useState(false);
  const jump = useRef<HTMLButtonElement>(null);
  const jumpList = useRef<HTMLUListElement>(null);
  // Open, the list puts the focus on the item in front; any tap outside closes it.
  useEffect(() => {
    if (!jumping) return;
    jumpList.current?.querySelector<HTMLElement>("[aria-current='true']")?.focus();
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Node && jump.current?.parentElement?.contains(e.target)))
        setJumping(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [jumping]);
  // Each item's picked option ("Só a fatura"), so a peek at the next item never undoes it.
  const [choices, setChoices] = useState<Readonly<Record<string, number>>>({});
  const deck = useRef<HTMLElement>(null);
  // A finger's sideways swipe pages the deck, as on Android (64px, mostly sideways). The tap a
  // swipe can end in is dropped, so a swipe across Lançar never writes.
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  // Each item keeps the number it first showed up with, so skipping one and answering the next
  // never renumbers it. One that arrives later takes its place after the item before it.
  const seen = useRef<string[]>([]);
  (queue ?? []).forEach((i, n) => {
    const order = seen.current;
    if (order.includes(i.key)) return;
    const prev = queue?.[n - 1];
    order.splice(prev ? order.indexOf(prev.key) + 1 : 0, 0, i.key);
  });
  const drawn = queue !== undefined;
  // The evening notification opens "/#para-lancar": the deck comes into view once it is drawn and
  // its title takes the focus. The hash stays: the router's own scroll would undo a cleaned address.
  useEffect(() => {
    const bring = () => {
      const at = deck.current;
      if (window.location.hash !== `#${PARA_LANCAR_ID}` || !at) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      at.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
      at.querySelector<HTMLElement>("#h-queue")?.focus({ preventScroll: true });
    };
    if (drawn) bring();
    window.addEventListener("hashchange", bring);
    return () => window.removeEventListener("hashchange", bring);
  }, [drawn]);
  if (!queue) return null;
  const items = queue.filter((i) => !gone.has(i.key));
  const stalled = bank.stalled ?? [];
  // Only a read with nothing in it hides the deck: the last item going keeps it, and the focus.
  // Today's launches keep it too, for Desfazer after the toast.
  const launched = writing && (bank.launched ?? []).length > 0;
  if (queue.length === 0 && !bank.saldo && stalled.length === 0 && !launched) return null;
  const index = Math.min(at, Math.max(items.length - 1, 0));
  const item = items[index];
  front.current = item?.key;
  const numbered = seen.current.filter((k) => gone.has(k) || items.some((i) => i.key === k));
  const total = numbered.length;
  const go = (to: number) => {
    setMoved(true);
    setBack(to < index);
    setAt(to);
  };
  return (
    <section
      ref={deck}
      id={PARA_LANCAR_ID}
      className="panel q-deck"
      aria-labelledby="h-queue"
      data-under={Math.min(Math.max(items.length - 1 - index, 0), 2)}
      onPointerDown={(e) => {
        swiped.current = false;
        swipe.current =
          e.pointerType === "touch" && !typing ? { x: e.clientX, y: e.clientY } : null;
      }}
      onPointerCancel={() => {
        swipe.current = null;
      }}
      onPointerUp={(e) => {
        const from = swipe.current;
        swipe.current = null;
        if (!from) return;
        const dx = e.clientX - from.x;
        if (Math.abs(dx) < 64 || Math.abs(dx) < 2 * Math.abs(e.clientY - from.y)) return;
        swiped.current = true;
        const to = dx < 0 ? index + 1 : index - 1;
        if (to >= 0 && to < items.length) go(to);
      }}
      onClickCapture={(e) => {
        if (!swiped.current) return;
        swiped.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      // ← and → go through the items while the focus is on the card, but not inside a field.
      onKeyDown={(e) => {
        if (e.defaultPrevented || e.target instanceof HTMLInputElement || typing) return;
        const to = e.key === "ArrowLeft" ? index - 1 : e.key === "ArrowRight" ? index + 1 : -1;
        if (to < 0 || to >= items.length) return;
        e.preventDefault();
        // From inside the item, which is redrawn, the focus goes to the deck's title, not the page.
        const inside = e.target instanceof Element && e.target.closest(".queue") !== null;
        go(to);
        if (inside)
          requestAnimationFrame(() =>
            deck.current?.querySelector<HTMLElement>("#h-queue")?.focus(),
          );
      }}
    >
      <div className="panel-head">
        <h2 id="h-queue" tabIndex={-1}>
          Para lançar
        </h2>
        {total > 1 && items.length > 0 && !typing && (
          <span className="q-nav">
            <button
              type="button"
              className="icon"
              aria-label="Anterior"
              aria-keyshortcuts="ArrowLeft"
              title="Anterior (←)"
              // aria-disabled, not disabled: at the first item the focus stays on the arrow.
              aria-disabled={index === 0 || undefined}
              onClick={() => index > 0 && go(index - 1)}
            >
              <IconChevronLeft />
            </button>
            {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape and ↑ ↓ for the list inside */}
            <span
              className="q-jump"
              // Tab out of the list closes it, as a tap outside does. A click leaves no next focus in
              // Safari: that one is the tap's to handle, or the pick inside would close the list first.
              onBlur={(e) => {
                const to = e.relatedTarget;
                if (jumping && to && !e.currentTarget.contains(to)) setJumping(false);
              }}
              onKeyDown={(e) => {
                if (!jumping) return;
                const buttons = [
                  ...(jumpList.current?.querySelectorAll<HTMLButtonElement>("button") ?? []),
                ];
                const now = buttons.indexOf(document.activeElement as HTMLButtonElement);
                if (e.key === "Escape") {
                  e.preventDefault();
                  setJumping(false);
                  jump.current?.focus();
                } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && now >= 0) {
                  e.preventDefault();
                  const to = now + (e.key === "ArrowDown" ? 1 : -1);
                  buttons[Math.min(Math.max(to, 0), buttons.length - 1)]?.focus();
                } else if ((e.key === "Home" || e.key === "End") && now >= 0) {
                  e.preventDefault();
                  buttons[e.key === "Home" ? 0 : buttons.length - 1]?.focus();
                } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  // ← and → page the deck; inside the list they do nothing.
                  e.preventDefault();
                }
              }}
            >
              <button
                ref={jump}
                type="button"
                className="q-count"
                aria-expanded={jumping}
                aria-controls="q-jump-list"
                aria-label={jumpLabel(item ? numbered.indexOf(item.key) + 1 : total, total)}
                onClick={() => setJumping(!jumping)}
              >
                {item ? numbered.indexOf(item.key) + 1 : total} de {total}
                <IconChevron />
              </button>
              {jumping && (
                <ul id="q-jump-list" className="q-jump-list" ref={jumpList}>
                  {items.map((i, k) => (
                    <li key={i.key}>
                      <button
                        type="button"
                        aria-current={k === index || undefined}
                        onClick={() => {
                          go(k);
                          setJumping(false);
                          jump.current?.focus();
                        }}
                      >
                        {/* The number "5 de 6" gave it, so the list and the count agree */}
                        <span className="num">{numbered.indexOf(i.key) + 1}</span>
                        <span className="name">{bankText(i.title)}</span>
                        {i.amount !== null && <span className="amount">{money(i.amount)}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {/* Where the deck is, said after each page or pick */}
              <span className="sr-only" aria-live="polite">
                {item
                  ? `${numbered.indexOf(item.key) + 1} de ${total}, ${bankText(item.title)}`
                  : ""}
              </span>
            </span>
            <button
              type="button"
              className="icon"
              aria-label="Próximo"
              aria-keyshortcuts="ArrowRight"
              title="Próximo (→)"
              aria-disabled={index >= items.length - 1 || undefined}
              onClick={() => index < items.length - 1 && go(index + 1)}
            >
              <IconChevron />
            </button>
          </span>
        )}
      </div>
      {item ? (
        <ul className={`queue${moved ? " moved" : ""}${back ? " back" : ""}`}>
          <Row
            key={item.key}
            item={item}
            writing={writing}
            today={today}
            choice={choices[item.key] ?? 0}
            onChoice={(c) => setChoices({ ...choices, [item.key]: c })}
            onTyping={setTyping}
            onBusy={hold}
            onGone={(k) => {
              holding.current = false;
              // Drawn at once, so the next item is there to take the focus.
              flushSync(() => {
                setMoved(true);
                setBack(false);
                redraw((n) => n + 1);
              });
              // The next item's Lançar takes the focus, so a run of items goes tap by tap. With no
              // answer to take (writing off, the last item gone, or a bank total to check before
              // it is written), the deck's title does: a run of Enter never writes an unchecked total.
              const at = deck.current;
              const next = at?.querySelector<HTMLButtonElement>(
                ".queue .q-actions button:not(:disabled):not([data-check])",
              );
              (next ?? at?.querySelector<HTMLElement>("#h-queue"))?.focus();
            }}
          />
        </ul>
      ) : (
        <Saldo bank={bank} writing={writing} stalled={stalled} stallSaid={stallSaid} />
      )}
      {!writing && items.length > 0 && (
        <p className="hint">Para lançar daqui, ligue Lançar pelo Neko em Ajustes.</p>
      )}
      {/* A quiet queue is not news when a bank stopped being read: Atualizar sits right below.
      Said once per screen: when Hoje's figure says it, not here again. */}
      {stalled.length > 0 && !stallSaid && (item || !saldoView(bank.saldo)) && (
        <p className="hint">{stalledText(stalled)}</p>
      )}
      <div className="q-tail">
        {/* Said above in this panel, the stall leaves the foot to the read time it explains. */}
        <Refresh syncedAt={bank.syncedAt} stalled={stallSaid ? stalled : []} />
        <History launched={writing ? (bank.launched ?? []) : []} ignored={bank.ignored ?? []} />
      </div>
    </section>
  );
};

/**
 * Today's launches and what Ignorar set aside, behind one quiet line at the foot
 * ("2 lançados hoje · 1 ignorado"): two histories, one tap. Atualizar stays out of it, in sight.
 * With both inside, each list carries its name.
 */
const History = ({
  launched,
  ignored,
}: {
  launched: readonly LaunchedView[];
  ignored: readonly IgnoredItem[];
}) => {
  const label = historyCount(launched.length, ignored.length);
  if (!label) return null;
  const both = launched.length > 0 && ignored.length > 0;
  return (
    <details className="formula q-ignored">
      <summary>
        <IconChevron />
        {label}
      </summary>
      <Launched items={launched} titled={both} />
      <Ignored items={ignored} titled={both} />
    </details>
  );
};

/**
 * Today's launches: each one undone after its toast is gone, while its cells still hold what Neko
 * wrote; otherwise the line says the sheet changed, and the sheet is where to undo.
 */
const Launched = ({ items, titled }: { items: readonly LaunchedView[]; titled: boolean }) => {
  const queryClient = useQueryClient();
  const undo = useMutation({
    mutationFn: async (l: LaunchedView) =>
      (await once(`undo:${l.entryId}`, () => api.undoEntry(l.entryId))).state === "undone",
    onSuccess: (undone, l) => {
      showToast({
        entryId: null,
        text: undone
          ? `Desfeito: ${bankText(l.title)}, ${money(l.amount)}`
          : "A planilha mudou depois. Desfaça direto na planilha.",
      });
      queryClient.invalidateQueries({ queryKey: ["projection"] });
    },
  });
  if (items.length === 0) return null;
  return (
    <>
      {titled && <p className="q-group">Lançados hoje</p>}
      <ul className="q-bank">
        {items.map((l) => (
          <li key={l.entryId}>
            <span className="q-done">
              <span className="q-done-name">
                {bankText(l.title)} · <span className="amount">{money(l.amount)}</span>
              </span>
              <span className="q-done-where">{l.where}</span>
              {/* Under the day, so a long name keeps the row's width at any text size */}
              {l.changed && <span className="q-done-changed">Mudou na planilha · desfaça lá</span>}
            </span>
            {!l.changed && (
              <button
                type="button"
                className="text-link"
                disabled={undo.isPending}
                aria-label={`Desfazer ${bankText(l.title)}`}
                onClick={() => undo.mutate(l)}
              >
                {undo.isPending && undo.variables?.entryId === l.entryId
                  ? "Desfazendo…"
                  : "Desfazer"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {undo.isError && <p className="hint error">{message(undo.error)}</p>}
    </>
  );
};

/** What Ignorar set aside: any of it comes back after Desfazer is gone. */
const Ignored = ({ items, titled }: { items: readonly IgnoredItem[]; titled: boolean }) => {
  const queryClient = useQueryClient();
  const back = useMutation({
    mutationFn: api.unignore,
    onSuccess: (_, key) => {
      answers.delete(key);
      queryClient.invalidateQueries({ queryKey: ["projection"] });
    },
  });
  if (items.length === 0) return null;
  return (
    <>
      {titled && <p className="q-group">Ignorados</p>}
      <ul className="q-bank">
        {items.map((i) => (
          <li key={i.key}>
            <span>
              {lead(i.date)} {bankText(i.title)}
            </span>
            <button
              type="button"
              className="text-link"
              disabled={back.isPending}
              aria-label={`Trazer de volta ${bankText(i.title)}`}
              onClick={() => back.mutate(i.key)}
            >
              Trazer de volta
            </button>
          </li>
        ))}
      </ul>
      {back.isError && <p className="hint error">{message(back.error)}</p>}
    </>
  );
};
