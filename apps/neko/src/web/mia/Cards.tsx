import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { QueueItemView } from "../../shared/queue.ts";
import { ApiError, api, once, type ProjectionResponse, reasonOf } from "../api.ts";
import { CardAvatar } from "../CardAvatar.tsx";
import { maskMoney } from "../format.ts";
import { IconCheck, IconPix } from "../icons.tsx";
import { ItemCard } from "../lancar/Item.tsx";
import { answers, showToast, useToast } from "../lancar/launch.tsx";
import { LAUNCH } from "../learn.ts";
import { useProjection } from "../useProjection.tsx";
import type { PartOf } from "./store.ts";
import {
  creditLabel,
  LAUNCH_GONE,
  LAUNCH_LOADING,
  LAUNCH_WAITS,
  launchedText,
  MAX_TIMES,
  NOTE_CHANGED,
  NOTE_UNDONE,
  NOTED,
  PAY,
  PAY_TIMES,
  payAnswer,
} from "./text.ts";

/** The cards of her answers that ask or do something: how to pay, what to launch, what she noted. */

/** "Como você vai pagar?": the Neko's own options, the pick sent as the owner's next message. */
export const PayChoice = ({
  cartao,
  onPick,
}: {
  cartao: string | null;
  onPick: (answer: string) => void;
}) => {
  const id = useId();
  const [credit, setCredit] = useState(cartao !== null);
  const [times, setTimes] = useState<number | null>(null);
  const [other, setOther] = useState(false);
  const [typed, setTyped] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const n = other ? Number(typed) : times;
  const valid = n !== null && Number.isInteger(n) && n >= 1 && n <= MAX_TIMES;
  const ready = !credit || valid;
  return (
    <form
      className="panel mia-pay"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onPick(payAnswer(credit ? cartao : null, credit ? n : null));
      }}
    >
      <fieldset className="chip-radios">
        <legend>{PAY.how}</legend>
        <div className="mia-chips">
          {cartao !== null && (
            <label className="chip-radio">
              <input
                type="radio"
                name={`${id}-how`}
                checked={credit}
                onChange={() => setCredit(true)}
              />
              <CardAvatar name={cartao} />
              {creditLabel(cartao)}
            </label>
          )}
          <label className="chip-radio">
            <input
              type="radio"
              name={`${id}-how`}
              checked={!credit}
              onChange={() => setCredit(false)}
            />
            <IconPix />
            {PAY.pix}
          </label>
        </div>
      </fieldset>
      {credit && (
        <fieldset className="chip-radios">
          <legend>{PAY.times}</legend>
          <div className="mia-chips">
            {PAY_TIMES.map((x) => (
              <label key={x} className="chip-radio">
                <input
                  type="radio"
                  name={`${id}-times`}
                  checked={!other && times === x}
                  onChange={() => {
                    setOther(false);
                    setTimes(x);
                  }}
                />
                {x}x
              </label>
            ))}
            <label className="chip-radio">
              <input
                type="radio"
                name={`${id}-times`}
                checked={other}
                onChange={() => {
                  setOther(true);
                  requestAnimationFrame(() => field.current?.focus());
                }}
              />
              {PAY.other}
            </label>
            {other && (
              <label className="affix">
                <span className="sr-only">{PAY.otherField}</span>
                <input
                  ref={field}
                  aria-describedby={`${id}-limit`}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={2}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))}
                />
                <span aria-hidden="true">x</span>
              </label>
            )}
          </div>
          {other && (
            <p className="mia-note" id={`${id}-limit`}>
              {PAY.limit}
            </p>
          )}
        </fieldset>
      )}
      <button type="submit" disabled={!ready}>
        {PAY.go}
      </button>
    </form>
  );
};

/** What was launched from the conversation, by item, so its line stays with its Desfazer. */
const launchedHere = new Map<string, { readonly entryId: string; readonly line: string | null }>();

const Launched = ({ chave, onUndone }: { chave: string; onUndone: () => void }) => {
  const queryClient = useQueryClient();
  const at = launchedHere.get(chave);
  const line = useRef<HTMLParagraphElement>(null);
  // The card left with the keys on its button: they stay on what took its place.
  useEffect(() => {
    if (document.activeElement === document.body) line.current?.focus({ preventScroll: true });
  }, []);
  const undo = useMutation({
    mutationFn: async (entryId: string) =>
      (await once(`undo:${entryId}`, () => api.undoEntry(entryId))).state === "undone",
    onSuccess: (undone) => {
      if (!undone) return;
      answers.delete(chave);
      launchedHere.delete(chave);
      void queryClient.invalidateQueries({ queryKey: ["projection"] });
      onUndone();
    },
  });
  if (!at) return null;
  return (
    <div className="mia-done">
      <p ref={line} tabIndex={-1} role="status">
        <IconCheck />
        {launchedText(at.line)}
      </p>
      {undo.data !== false && (
        <button
          type="button"
          className="text-link"
          aria-disabled={undo.isPending || undefined}
          onClick={() => {
            if (!undo.isPending) undo.mutate(at.entryId);
          }}
        >
          {undo.isPending ? "Desfazendo…" : "Desfazer"}
        </button>
      )}
      {(undo.isError || undo.data === false) && (
        <p className="setting-error" role="alert">
          {undo.isError ? reasonOf(undo.error) : LAUNCH.undoThere}
        </p>
      )}
    </div>
  );
};

const Waiting = ({
  item,
  data,
  last,
}: {
  item: QueueItemView;
  data: ProjectionResponse;
  last: boolean;
}) => {
  const [choice, setChoice] = useState(0);
  const nothing = useCallback(() => undefined, []);
  const writing = data.writing ?? false;
  return (
    <>
      <ItemCard
        item={item}
        data={data}
        writing={writing}
        today={data.projection.today}
        choice={choice}
        onChoice={setChoice}
        onGone={nothing}
        onTyping={nothing}
        onBusy={nothing}
      />
      {!writing ? (
        <p className="mia-note">{LAUNCH.off}</p>
      ) : (
        last && <p className="mia-note">{LAUNCH_WAITS}</p>
      )}
    </>
  );
};

/**
 * What she left in Para lançar, with its own card and its own Lançar: the same item, the same write
 * and the same Desfazer as in Hoje. Nothing is written before that press.
 */
export const Proposal = ({
  part,
  last,
  settled,
}: {
  part: PartOf<"lancamento">;
  last: boolean;
  /** Her answer ended: Para lançar was read again since. */
  settled: boolean;
}) => {
  const { data, isFetching, isError } = useProjection();
  const toast = useToast();
  const [, redraw] = useState(0);
  const { chave } = part;
  const line = useRef<string | null>(null);
  const item = data?.bank?.queue?.find((i) => i.key === chave);
  if (item) line.current = item.options[0]?.lines[0]?.label ?? null;
  // Launched here: the line under her words says it and undoes it, so the toast is not needed.
  useEffect(() => {
    if (toast?.key !== chave || !toast.entryId || toast.failed) return;
    launchedHere.set(chave, { entryId: toast.entryId, line: line.current });
    showToast(null);
    redraw((n) => n + 1);
  }, [toast, chave]);
  if (launchedHere.has(chave))
    return <Launched chave={chave} onUndone={() => redraw((n) => n + 1)} />;
  const on = answers.get(chave);
  const answered = on !== undefined && data !== undefined && data.sheet.readAt <= on;
  if (item && data && !answered) return <Waiting item={item} data={data} last={last} />;
  return (
    <p className="mia-note" role="status">
      {!answered && !isError && (isFetching || !settled) ? (
        LAUNCH_LOADING
      ) : isError && !answered ? (
        <>
          {LAUNCH_WAITS} <Link to="/">Abrir Hoje</Link>
        </>
      ) : (
        LAUNCH_GONE
      )}
    </p>
  );
};

/** What she noted of what the owner told her, said at once and undone in a tap. */
export const Noted = ({ part }: { part: PartOf<"anotei"> }) => {
  const queryClient = useQueryClient();
  const undo = useMutation({
    mutationKey: ["mia2-desfazer", part.id],
    mutationFn: () => api.undoMemory(part.texto, part.caminho),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mia2-lembrancas"] }),
  });
  const changed = undo.error instanceof ApiError && undo.error.status === 409;
  return (
    <div className="mia-noted">
      {undo.isSuccess ? (
        <p role="status">{NOTE_UNDONE}</p>
      ) : (
        <p>
          <strong>{NOTED}</strong> {maskMoney(part.texto)}
        </p>
      )}
      {!undo.isSuccess && !changed && (
        <button
          type="button"
          className="text-link"
          aria-disabled={undo.isPending || undefined}
          onClick={() => {
            if (!undo.isPending) undo.mutate();
          }}
        >
          {undo.isPending ? "Desfazendo…" : "Desfazer"}
        </button>
      )}
      {undo.isError && (
        <p className="setting-error" role="alert">
          {changed ? NOTE_CHANGED : reasonOf(undo.error)}
        </p>
      )}
    </div>
  );
};
