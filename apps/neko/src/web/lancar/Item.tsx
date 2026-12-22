import type { LocalDate } from "@neko/engine";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { QueueItemView } from "../../shared/queue.ts";
import { api, type ProjectionResponse, reasonOf } from "../api.ts";
import { billQuestion, goText, money, saidText, sheetCellUrl } from "../format.ts";
import { IconAlert, IconExternal } from "../icons.tsx";
import { toggleValues, valuesHidden } from "../privacy.ts";
import { BillBody, OtherValue } from "./Bill.tsx";
import { type Editable, EntrySheet } from "./EntryForm.tsx";
import { answered, showToast, useLaunch } from "./launch.tsx";
import { ChangeBox, ItemAmount, ItemHead, ItemMark, MoreMenu, Spinner } from "./parts.tsx";

/** What a card of the deck asks of it, whether it is a bank's item or the Saldo. */
export interface CardProps {
  readonly data: Pick<ProjectionResponse, "projection" | "cardsKnown" | "sheet">;
  readonly writing: boolean;
  readonly today: LocalDate;
  readonly onGone: (key: string) => void;
  /** Its answer on the way or just in: the deck keeps it until it slides off. */
  readonly onBusy: (busy: boolean) => void;
}

/** Answered: the card slides off the deck before the next one takes its place. */
export const useLeave = (key: string, onGone: (key: string) => void, reset: () => void) => {
  const [leaving, setLeaving] = useState(false);
  const leave = () => {
    setLeaving(true);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(
      () => {
        onGone(key);
        // Undone before it was off the deck: the item stays, with its buttons.
        setLeaving(false);
        reset();
      },
      still ? 120 : 220,
    );
  };
  return { leaving, leave };
};

/** Ignorar, for an item and for the Saldo's difference: it waits under the day's launches. */
export const useIgnore = (key: string, title: string, onDone: () => void) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.ignore(key),
    onSuccess: () => {
      answered(queryClient, key);
      showToast({ entryId: null, text: `Ignorado: ${title}`, ignored: key });
      onDone();
      queryClient.invalidateQueries({ queryKey: ["projection"] });
    },
  });
};

/** The card itself, busy while its answer is on the way and gone to the side once it is in. */
export const Card = ({
  id,
  leaving,
  busy,
  error,
  onBusy,
  children,
}: {
  id: string;
  leaving: boolean;
  busy: boolean;
  error: unknown;
  onBusy: (busy: boolean) => void;
  children: ReactNode;
}) => {
  useLayoutEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  return (
    <article
      className={`panel q-card${leaving ? " leaving" : ""}${busy ? " busy" : ""}`}
      aria-labelledby={id}
      aria-busy={busy}
    >
      {children}
      {error != null && (
        <p className="setting-error" role="alert">
          {reasonOf(error)}
        </p>
      )}
    </article>
  );
};

/** Ignorar and the day in the sheet, behind "···". */
export const More = ({
  name,
  href,
  disabled,
  down = false,
  onIgnore,
}: {
  name: string;
  /** The day in the sheet, when the item has one. */
  href: string | null;
  disabled: boolean;
  down?: boolean;
  onIgnore: () => void;
}) => (
  <MoreMenu describedBy={name} disabled={disabled} down={down}>
    {(close) => (
      <>
        {href && (
          <li>
            <a href={href} target="_blank" rel="noreferrer" onClick={close}>
              Ver o dia na planilha
              <IconExternal />
            </a>
          </li>
        )}
        <li>
          <button
            type="button"
            onClick={() => {
              close();
              onIgnore();
            }}
          >
            Ignorar
          </button>
        </li>
      </>
    )}
  </MoreMenu>
);

/** One item of Para lançar: what it is, what goes to the sheet, and its answers. */
export const ItemCard = ({
  item,
  data,
  writing,
  today,
  choice,
  onChoice,
  onGone,
  onTyping,
  onBusy,
}: CardProps & {
  item: QueueItemView;
  /** The picked option, kept by the deck so paging away and back never resets it. */
  choice: number;
  onChoice: (choice: number) => void;
  /** Outro valor open: the deck holds still, so a page never drops what is being typed. */
  onTyping: (typing: boolean) => void;
}) => {
  const id = useId();
  const name = `${id}-name`;
  const [adjusting, setAdjusting] = useState(false);
  const [other, setOther] = useState(false);
  const launch = useLaunch();
  const { leaving, leave } = useLeave(item.key, onGone, launch.reset);
  const queryClient = useQueryClient();
  const ignore = useIgnore(item.key, item.title, leave);
  const use = useMutation({
    mutationFn: (as: "guardado" | "corrente") =>
      api.accountUse(item.key.replace(/^conta:/, ""), as),
    onSuccess: () => {
      answered(queryClient, item.key);
      leave();
      queryClient.invalidateQueries({ queryKey: ["projection"] });
    },
  });
  const option = item.options[choice] ?? item.options[0];
  const draft = option?.draft ?? null;
  const question = item.options.every((o) => o.draft === null);
  const busy = launch.isPending || ignore.isPending || use.isPending || leaving;
  const otherButton = useRef<HTMLButtonElement>(null);
  // Outro valor open: the form takes the question's place, so nothing on screen argues with the
  // value being typed.
  const adjust = other && draft?.type === "card" ? item.adjust : undefined;
  const typing = adjust !== undefined;
  useEffect(() => {
    onTyping(typing);
    return () => onTyping(false);
  }, [typing, onTyping]);
  const lines = option?.lines ?? [];
  const { ask } = item;
  const said = item.said ? saidText(item.said) : null;
  // A total to check is never launched blind: with values hidden, the button shows them first.
  const blind = ask !== null && valuesHidden();
  const editable: Editable | null =
    item.adjustable && (draft?.type === "new" || draft?.type === "fix" || draft?.type === "advance")
      ? draft
      : null;
  const go = () => {
    if (busy || !option || !draft) return;
    launch.mutate(
      {
        draft,
        key: item.key,
        // The toast says what and how much: "Lançado: Fatura do Itaú, R$ 3.259,11".
        name: option.amount ? `${option.name}, ${money(option.amount)}` : option.name,
      },
      { onSuccess: leave },
    );
  };
  const href = item.ref && sheetCellUrl(data.sheet.id, data.sheet.tabs[item.ref.tab], item.ref.a1);
  const more = (down = false) => (
    <More name={name} href={href} disabled={busy} down={down} onIgnore={() => ignore.mutate()} />
  );
  const [moved] = question ? item.bank : [];
  return (
    <Card
      id={name}
      leaving={leaving}
      busy={busy}
      error={typing || adjusting ? null : (launch.error ?? ignore.error ?? use.error)}
      onBusy={onBusy}
    >
      <ItemHead mark={<ItemMark item={item} />} id={name} title={item.title} sub={item.sub}>
        {ask ? (
          // The two answers of a bill to check fill their row: the rest stays up here.
          !typing && more(true)
        ) : item.kind === "cartao" ? null : moved ? (
          <span className="q-amount">{money(Math.abs(moved.amount))}</span>
        ) : (
          <ItemAmount item={item} />
        )}
      </ItemHead>
      {adjust && draft?.type === "card" ? (
        <OtherValue
          item={{ ...item, adjust }}
          draft={draft}
          lines={lines}
          data={data}
          launch={launch}
          onClose={() => {
            setOther(false);
            launch.reset();
            requestAnimationFrame(() => otherButton.current?.focus());
          }}
          onDone={leave}
        />
      ) : (
        <>
          {said && <p className="q-said">{said}</p>}
          {item.kind === "cartao" && <BillBody item={item} />}
          {item.note && <p className="q-note">{item.note}</p>}
          {item.atBank && (
            <p className="q-note">
              No banco: {item.atBank.text}, {money(Math.abs(item.atBank.amount))}
            </p>
          )}
          {item.options.length > 1 && !question && (
            <Choice id={id} item={item} choice={choice} disabled={busy} onChoice={onChoice} />
          )}
          <ChangeBox lines={lines} />
          {question ? (
            <div className="q-actions">
              {item.options.map(
                (o) =>
                  o.answer && (
                    <button
                      key={o.label}
                      type="button"
                      className="soft"
                      disabled={busy}
                      aria-describedby={name}
                      onClick={() => o.answer && use.mutate(o.answer)}
                    >
                      {o.label}
                    </button>
                  ),
              )}
              {more()}
            </div>
          ) : ask ? (
            <div className="q-check">
              <span className="q-check-icon" aria-hidden="true">
                <IconAlert />
              </span>
              <p id={`${id}-ask`}>
                <strong>{billQuestion(ask)}</strong>
                <span>{ask.why}</span>
              </p>
              <div className="q-actions">
                {blind ? (
                  <button type="button" className="soft" data-check onClick={toggleValues}>
                    Mostrar valores para conferir
                  </button>
                ) : (
                  <>
                    {/* Two even answers: neither reads as the safe tap, and neither takes the
                    focus by itself (see the deck's onGone). */}
                    <button
                      type="button"
                      className="soft"
                      data-check
                      disabled={!writing || (busy && !launch.isPending)}
                      aria-disabled={launch.isPending || undefined}
                      aria-busy={launch.isPending || undefined}
                      aria-describedby={`${id}-ask`}
                      onClick={go}
                    >
                      {launch.isPending && <Spinner />}
                      {launch.isPending ? "Lançando…" : "Sim, lançar"}
                    </button>
                    {/* A closed bill's total is final: a value typed over it would not hold. */}
                    <button
                      ref={otherButton}
                      type="button"
                      className="soft"
                      data-check
                      disabled={busy || (item.adjust !== undefined && !writing)}
                      aria-describedby={`${id}-ask`}
                      onClick={() => (item.adjust ? setOther(true) : ignore.mutate())}
                    >
                      {item.adjust ? "Não, outro valor" : "Não, ignorar"}
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="q-actions">
              <button
                type="button"
                className="q-go"
                disabled={!writing || !draft || (busy && !launch.isPending)}
                aria-disabled={launch.isPending || undefined}
                aria-busy={launch.isPending || undefined}
                aria-describedby={name}
                onClick={go}
              >
                {launch.isPending && <Spinner />}
                {launch.isPending
                  ? "Lançando…"
                  : goText(option?.go ?? { text: "Lançar", amount: null })}
              </button>
              {editable && (
                <button
                  type="button"
                  className="soft"
                  aria-haspopup="dialog"
                  disabled={!writing || busy}
                  aria-describedby={name}
                  onClick={() => {
                    launch.reset();
                    setAdjusting(true);
                  }}
                >
                  Ajustar
                </button>
              )}
              {more()}
            </div>
          )}
        </>
      )}
      {editable && (
        <EntrySheet
          use={adjusting ? { by: "adjust", draft: editable, key: item.key } : null}
          data={data}
          today={today}
          launch={launch}
          onClose={() => setAdjusting(false)}
          onDone={() => {
            setAdjusting(false);
            leave();
          }}
        />
      )}
    </Card>
  );
};

/** One pick of a few, native radios as Android's radio group: ← and → move the pick. */
const Choice = ({
  id,
  item,
  choice,
  disabled,
  onChoice,
}: {
  id: string;
  item: QueueItemView;
  choice: number;
  disabled: boolean;
  onChoice: (choice: number) => void;
}) => (
  <fieldset className="q-choice">
    <legend>O que lançar</legend>
    <span>
      {item.options.map((o, i) => (
        <label key={o.label}>
          <input
            type="radio"
            name={`${id}-choice`}
            checked={choice === i}
            disabled={disabled}
            onChange={() => onChoice(i)}
          />
          {o.label}
        </label>
      ))}
    </span>
  </fieldset>
);
