import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type PointerEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { SubscriptionsView } from "../../shared/types.ts";
import { api } from "../api.ts";
import { Board } from "../Board.tsx";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { BigMoney } from "../Figures.tsx";
import { bankText, merchantName, money, shortDate } from "../format.ts";
import { IconCheck, IconChevron, IconClose, IconRepeat, IconTrendUp } from "../icons.tsx";
import { Sheet } from "../Sheet.tsx";
import { ItemHead, OwnerForm } from "./Owner.tsx";
import { RowBody } from "./Row.tsx";
import { listed, monthOf, plural } from "./text.ts";

type Row = SubscriptionsView["items"][number];

export const nameOf = (r: Pick<Row, "description">) => bankText(merchantName(r.description));
const dayOf = (r: Row) => Number(r.last.slice(8, 10));
/** What asks for a look first: charged after the mark, went up, or new. */
const flagged = (r: Row) => r.again !== null || r.before !== null || r.isNew;

const Tile = ({ text }: { text: string }) => (
  <span className="avatar" aria-hidden="true">
    <CategoryIcon text={text} fallback={<IconRepeat />} />
  </span>
);

/** Under its name: the card, the day it charges, and what there is to know about it. */
const metaOf = (r: Row) =>
  [
    r.card,
    `dia ${dayOf(r)}`,
    r.isNew ? "nova" : null,
    r.cancel ? "a cancelar" : null,
    r.split ? `dividida com ${r.split.person}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** How much more it charges since it went up. */
const Rise = ({ r }: { r: Row }) =>
  r.rise ? (
    <span className="rise">
      <IconTrendUp />
      Subiu {money(r.rise)}
    </span>
  ) : null;

const useMark = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      key,
      ...marks
    }: {
      key: string;
      mark?: "cancel" | "keep" | null;
      hidden?: boolean;
    }) => api.markSubscription(key, marks),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["projection"] }),
  });
};

/** Everything about one subscription, and the decisions about it: keep, cancel, split, hide. */
const SubscriptionDetail = ({
  r,
  people,
  onHide,
}: {
  r: Row;
  people: readonly string[];
  onHide: () => void;
}) => {
  const id = useId();
  const mark = useMark();
  const [owner, setOwner] = useState(false);
  const saving = mark.isPending && mark.variables.mark !== undefined;
  const choice = saving ? mark.variables.mark : r.cancel ? "cancel" : r.kept ? "keep" : null;
  const top = Math.max(1, ...r.charged.map((c) => c.amount));
  return (
    <div className="sub-detail">
      <p className="muted">
        {money(r.amount * 12)} em um ano.
        {r.before !== null && ` Antes custava ${money(r.before)} por mês.`}
      </p>
      {r.again && (
        <p className="sub-again">
          <IconRepeat />
          Cobrou em {shortDate(r.again)}, depois de marcada para cancelar.
        </p>
      )}
      {r.charged.length > 0 && (
        <ul className="sub-charges" aria-label="Últimas cobranças">
          {r.charged.map((c) => (
            <li key={c.date}>
              <span className="meta">{shortDate(c.date)}</span>
              <i style={{ width: `${Math.round((c.amount / top) * 100)}%` }} aria-hidden="true" />
              <span>{money(c.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      <fieldset className="chip-radios sub-choice">
        <legend className="sr-only">O que fazer com {nameOf(r)}</legend>
        {(
          [
            ["cancel", "Vou cancelar"],
            ["keep", "Manter"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="chip-radio">
            <input
              type="radio"
              name={`${id}-mark`}
              checked={choice === k}
              // Not disabled while saving: that would drop the keyboard's focus to the page.
              aria-disabled={saving || undefined}
              onChange={() => {
                if (!saving) mark.mutate({ key: r.key, mark: k });
              }}
            />
            {choice === k && <IconCheck />}
            {label}
          </label>
        ))}
      </fieldset>
      {choice === "cancel" && (
        <p className="hint">
          Cancele no app ou no site dela. Quando a cobrança parar, ela sai da lista.
        </p>
      )}
      {r.splitKey &&
        (owner ? (
          <div className="sub-owner">
            <OwnerForm
              markKey={r.splitKey}
              amount={r.amount}
              current={r.split ? { person: r.split.person, share: r.split.share } : null}
              installments={null}
              monthly
              people={people}
              onDone={() => setOwner(false)}
            />
          </div>
        ) : (
          <button type="button" className="setting sub-split" onClick={() => setOwner(true)}>
            <span className="label">
              {r.split ? `Dividida com ${r.split.person}` : "Dividir com alguém"}
              <span className="sub">
                {r.split
                  ? r.split.share < r.amount
                    ? `${r.split.person} paga ${money(r.split.share)} todo mês`
                    : `${r.split.person} paga tudo todo mês`
                  : "Metade todo mês, ou outro valor"}
              </span>
            </span>
            <IconChevron />
          </button>
        ))}
      {mark.isError && (
        <p className="warn" role="alert">
          Não salvou.{" "}
          <button type="button" className="text-link" onClick={() => mark.mutate(mark.variables)}>
            Tentar de novo
          </button>
        </p>
      )}
      <button
        type="button"
        className="text-link quiet"
        disabled={mark.isPending}
        onClick={() => mark.mutate({ key: r.key, hidden: true }, { onSuccess: onHide })}
      >
        Não é assinatura
      </button>
    </div>
  );
};

/** `Cancelada em setembro: App de Treino, R$ 19,90 por mês.`: what no longer charges. */
const CutLine = ({ cut }: { cut: SubscriptionsView["cut"] }) => {
  const [first] = cut.items;
  if (!first) return null;
  const one = cut.items.length === 1;
  const on = one && first.on ? ` em ${monthOf(first.on.slice(0, 7))}` : "";
  return (
    <p className="subs-cut">
      {one ? `Cancelada${on}` : "Canceladas"}: {listed(cut.items.map(nameOf))}, {money(cut.total)}{" "}
      por mês.
    </p>
  );
};

/**
 * Faturas › Assinaturas: charges of the same value that came back each month on the owner's cards.
 * What they take a month on top, one that charged after it was marked to cancel said right under
 * it, then all of them, what asks for a look first (that one, went up, new) and then the biggest.
 * One picked opens its sheet; deciding lives there and in the review.
 */
export const Subscriptions = ({
  subs,
  month,
  people,
}: {
  subs: SubscriptionsView;
  month: string;
  people: readonly string[];
}) => {
  const mark = useMark();
  const [open, setOpen] = useState<string | null>(null);
  const [gone, setGone] = useState<Row | null>(null);
  const undo = useRef<HTMLButtonElement>(null);
  // The row it came from is gone: the focus waits on Desfazer instead of falling to the page.
  useEffect(() => {
    if (gone) undo.current?.focus();
  }, [gone]);
  const order = [...subs.items.filter(flagged), ...subs.items.filter((r) => !flagged(r))];
  const picked = subs.items.find((r) => r.key === open) ?? null;
  const marked = subs.items.filter((r) => r.cancel).length;
  const top = (
    <div className="page-figure">
      <h2>Por mês, nos seus cartões</h2>
      <BigMoney cents={subs.total} tone="plain" />
      {subs.items
        .filter((r) => r.again !== null)
        .map((r) => (
          <button
            key={r.key}
            type="button"
            className="panel nav-row nav-notice"
            aria-haspopup="dialog"
            onClick={() => setOpen(r.key)}
          >
            <span className="round-icon warn" aria-hidden="true">
              <IconRepeat />
            </span>
            <span className="nav-row-text">
              <b>
                {nameOf(r)} cobrou {money(r.amount)}
              </b>
              <span>Em {shortDate(r.again ?? "")}. Você tinha marcado para cancelar.</span>
            </span>
          </button>
        ))}
    </div>
  );
  const list = (
    <div className="stack">
      {order.length === 0 && <p className="muted">Nenhuma assinatura na lista.</p>}
      <ul className="panel rows lead" aria-label="Assinaturas" hidden={order.length === 0}>
        {order.map((r) => (
          <li key={r.key} className="buy">
            <button
              type="button"
              className="row-link"
              aria-haspopup="dialog"
              onClick={() => setOpen(r.key)}
            >
              <RowBody
                icon={<Tile text={r.description} />}
                name={nameOf(r)}
                value={money(r.amount)}
                meta={metaOf(r)}
                valueMeta={r.rise === null ? null : <Rise r={r} />}
              />
            </button>
          </li>
        ))}
      </ul>
      <div aria-live="polite" className="subs-status">
        {gone && (
          <p className="hint">
            {nameOf(gone)} saiu da lista.{" "}
            <button
              ref={undo}
              type="button"
              className="text-link"
              disabled={mark.isPending}
              onClick={() =>
                mark.mutate({ key: gone.key, hidden: false }, { onSuccess: () => setGone(null) })
              }
            >
              Desfazer
            </button>
          </p>
        )}
        {mark.isError && (
          <p className="warn" role="alert">
            Não voltou para a lista. Tente de novo.
          </p>
        )}
      </div>
      {order.length > 0 && (
        <Link className="button" to="/faturas" search={{ m: month, revisar: true }}>
          {subs.undecided === 0
            ? "Revisar de novo"
            : `Revisar ${plural(subs.undecided, "assinatura", "assinaturas")}`}
        </Link>
      )}
      {subs.toCancel > 0 && (
        <p className="subs-cut">
          {marked === 1 ? "A marcada" : `As ${marked} marcadas`} para cancelar:{" "}
          {money(subs.toCancel)} a menos por mês.
        </p>
      )}
      <CutLine cut={subs.cut} />
      {subs.hidden.length > 0 && (
        <details className="formula subs-hidden">
          <summary>
            Não são assinaturas ({subs.hidden.length})
            <IconChevron />
          </summary>
          <ul className="rows">
            {subs.hidden.map((r) => (
              <li key={r.key}>
                <span className="name">{nameOf(r)}</span>
                <button
                  type="button"
                  className="ghost small"
                  disabled={mark.isPending}
                  onClick={() => mark.mutate({ key: r.key, hidden: false })}
                >
                  Voltar para a lista
                </button>
                <span className="meta">
                  {r.card} · {money(r.amount)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
  return (
    <>
      <Board panels={{ top, list }} two={[["top"], ["list"]]} />
      <Sheet
        open={picked !== null}
        title={picked ? nameOf(picked) : "Assinatura"}
        item={
          picked && (
            <ItemHead
              description={picked.description}
              fallback={<IconRepeat />}
              name={nameOf(picked)}
              meta={metaOf(picked)}
              amount={picked.amount}
            />
          )
        }
        onClose={() => setOpen(null)}
      >
        {picked && (
          <SubscriptionDetail
            r={picked}
            people={people}
            onHide={() => {
              setGone(picked);
              setOpen(null);
            }}
          />
        )}
      </Sheet>
    </>
  );
};

/** The end of a review: what was marked to cancel, and what it takes off each month. */
const ReviewDone = ({
  subs,
  rows,
  decided,
  failed,
  onRetry,
  onBack,
  onAgain,
}: {
  subs: SubscriptionsView;
  rows: readonly Row[];
  decided: Record<string, "keep" | "cancel">;
  failed: Record<string, "keep" | "cancel">;
  onRetry: () => void;
  onBack: () => void;
  onAgain: () => void;
}) => {
  const title = useRef<HTMLHeadingElement>(null);
  // The total comes from the projection, not from adding the marks here: only once it has them all.
  const counted = rows.every((x) => {
    const now = subs.items.find((r) => r.key === x.key);
    const mark = decided[x.key];
    return !mark || !now || (mark === "cancel" ? now.cancel : now.kept);
  });
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const cancel = rows.filter((x) => (decided[x.key] ?? (x.cancel ? "cancel" : null)) === "cancel");
  const lost = rows.filter((x) => failed[x.key] !== undefined);
  // Skipped or not saved, nothing was decided about it.
  const kept = rows.every((x) => decided[x.key] === "keep" || (!failed[x.key] && x.kept));
  return (
    <section className="panel review-done">
      <span className="avatar pos" aria-hidden="true">
        <IconCheck />
      </span>
      <h2 ref={title} tabIndex={-1}>
        Pronto
      </h2>
      <p className="muted">
        {cancel.length === 0
          ? kept
            ? "Você manteve todas."
            : "Nenhuma marcada para cancelar."
          : `${plural(cancel.length, "assinatura marcada", "assinaturas marcadas")} para cancelar. Cancele cada uma no app ou no site dela; quando a cobrança parar, ela sai da lista.`}
      </p>
      {cancel.length > 0 && (
        <ul className="rows lead">
          {cancel.map((x) => (
            <li key={x.key} className="buy">
              <span className="row-link">
                <RowBody
                  icon={<Tile text={x.description} />}
                  name={nameOf(x)}
                  value={money(x.amount)}
                  meta={x.card}
                  chevron={false}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="pos" aria-live="polite">
        {counted && subs.toCancel > 0
          ? `Com todas as marcadas: ${money(subs.toCancel)} a menos por mês`
          : ""}
      </p>
      {lost.length > 0 && (
        <p className="warn" role="alert">
          Não salvou: {lost.map(nameOf).join(", ")}.{" "}
          <button type="button" className="text-link" onClick={onRetry}>
            Tentar de novo
          </button>
        </p>
      )}
      <div className="actions">
        <button type="button" onClick={onBack}>
          Voltar para Assinaturas
        </button>
        <button type="button" className="ghost" onClick={onAgain}>
          Revisar de novo
        </button>
      </div>
    </section>
  );
};

const FLING = 90;

/**
 * "Revisar uma a uma": the subscriptions without a decision, one at a time and biggest first, with
 * what each costs in a year; Manter or Vou cancelar, by button, arrow key or a swipe of the card
 * (Monarch's review, Tinder's gesture). All of them when every one has a decision already. The
 * list is fixed when it opens, so a decision never moves the next one.
 */
export const Review = ({
  subs,
  head,
  onBack,
}: {
  subs: SubscriptionsView;
  /** The page's head, with where the review is at its end. */
  head: (at?: ReactNode) => ReactNode;
  onBack: () => void;
}) => {
  const queryClient = useQueryClient();
  const [rows] = useState(() => {
    const open = subs.items.filter((r) => !r.cancel && !r.kept);
    return open.length > 0 ? open : subs.items;
  });
  const [at, setAt] = useState(0);
  const [decided, setDecided] = useState<Record<string, "keep" | "cancel">>({});
  const [failed, setFailed] = useState<Record<string, "keep" | "cancel">>({});
  const [dx, setDx] = useState(0);
  const start = useRef<number | null>(null);
  const r = rows[at] ?? null;
  const done = r === null;
  // Each decision is saved as it is made; the projection is read again once, at the end or on
  // leaving, not after every swipe, and only when the ones on their way have arrived. They go one
  // at a time: the Worker saves the marks all together, and of two at once one could be lost.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const unread = useRef(false);
  const read = useRef(() => {
    if (!unread.current) return;
    unread.current = false;
    void saving.current.then(() => queryClient.invalidateQueries({ queryKey: ["projection"] }));
  });
  useEffect(() => {
    if (done) read.current();
  }, [done]);
  useEffect(() => () => read.current(), []);
  const save = (key: string, mark: "keep" | "cancel") => {
    unread.current = true;
    saving.current = saving.current
      .then(() => api.markSubscription(key, { mark }))
      .then(
        () => {
          setFailed(({ [key]: _, ...rest }) => rest);
          setDecided((d) => ({ ...d, [key]: mark }));
        },
        () => {
          // What did not save is not counted as decided: the end says which ones, to try again.
          setFailed((f) => ({ ...f, [key]: mark }));
          setDecided(({ [key]: _, ...rest }) => rest);
        },
      );
  };
  const decide = (mark: "keep" | "cancel") => {
    if (!r) return;
    setDecided((d) => ({ ...d, [r.key]: mark }));
    setDx(0);
    setAt((i) => i + 1);
    save(r.key, mark);
  };
  /** On to the next without deciding: it stays without a decision, for another day. */
  const skip = () => {
    setDx(0);
    setAt((i) => i + 1);
  };
  // At a keyboard the arrows decide, as the swipe does: → keeps, ← cancels. Never while typing
  // or with a sheet open.
  const onKey = useRef(decide);
  onKey.current = decide;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector("dialog[open]")) return;
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))
      )
        return;
      if (e.key === "ArrowRight") onKey.current("keep");
      else if (e.key === "ArrowLeft") onKey.current("cancel");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  if (!r)
    return (
      <>
        {head()}
        <ReviewDone
          subs={subs}
          rows={rows}
          decided={decided}
          failed={failed}
          onRetry={() => {
            for (const [key, mark] of Object.entries(failed)) save(key, mark);
            read.current();
          }}
          onBack={onBack}
          onAgain={() => {
            setDecided({});
            setFailed({});
            setAt(0);
          }}
        />
      </>
    );

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    start.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (start.current !== null) setDx(e.clientX - start.current);
  };
  const onPointerUp = () => {
    if (start.current === null) return;
    start.current = null;
    if (Math.abs(dx) > FLING) decide(dx > 0 ? "keep" : "cancel");
    else setDx(0);
  };
  const since = `${monthOf(r.history.since.slice(0, 7)).slice(0, 3)} de ${r.history.since.slice(0, 4)}`;
  return (
    <>
      {head(`${at + 1} de ${rows.length}`)}
      <section className="review">
        <div className="review-progress" aria-hidden="true">
          {rows.map((x, i) => (
            <i key={x.key} className={i <= at ? "on" : undefined} />
          ))}
        </div>
        <p className="sr-only" aria-live="polite">
          {`${nameOf(r)}, ${money(r.amount)} por mês, ${at + 1} de ${rows.length}`}
        </p>
        <div className="review-deck" data-behind={Math.min(2, rows.length - at - 1)}>
          <div
            key={r.key}
            className={`review-card${dx > 30 ? " keeping" : dx < -30 ? " cutting" : ""}`}
            style={
              dx
                ? { translate: `${dx}px 0`, rotate: `${dx / 25}deg`, transition: "none" }
                : undefined
            }
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
              start.current = null;
              setDx(0);
            }}
          >
            <span className="verdict keep" aria-hidden="true">
              Manter
            </span>
            <span className="verdict cut" aria-hidden="true">
              Vou cancelar
            </span>
            <Tile text={r.description} />
            <h2>{nameOf(r)}</h2>
            <p className="muted">
              {[
                r.card,
                `todo dia ${dayOf(r)}`,
                `${plural(r.history.charges, "cobrança", "cobranças")} até agora`,
              ].join(" · ")}
            </p>
            <BigMoney cents={r.amount} tone="plain" />
            <p className="muted">por mês, {money(r.amount * 12)} em um ano</p>
            <Rise r={r} />
            {r.again && (
              <p className="sub-again">
                <IconRepeat />
                Cobrou de novo em {shortDate(r.again)}
              </p>
            )}
            <dl className="review-since">
              {/* Where the bank's own records begin about then, it may be older than they say. */}
              <dt>{r.history.older ? "Desde antes de" : "Desde"}</dt>
              <dd>{since}</dd>
            </dl>
          </div>
        </div>
        {/* In the swipe's order: left cancels, right keeps. */}
        <div className="review-acts">
          <button type="button" className="quiet" onClick={() => decide("cancel")}>
            <IconClose />
            Vou cancelar
          </button>
          <button type="button" onClick={() => decide("keep")}>
            <IconCheck />
            Manter
          </button>
        </div>
        <p className="hint review-how">
          <span className="coarse">Ou arraste: para a esquerda cancela, para a direita mantém</span>
          <span className="fine">Ou use as setas: ← cancela, → mantém</span>
        </p>
        <div className="review-nav">
          {at > 0 && (
            <button type="button" className="text-link quiet" onClick={() => setAt((i) => i - 1)}>
              Voltar uma
            </button>
          )}
          <button type="button" className="text-link" onClick={skip}>
            Pular esta
          </button>
        </div>
      </section>
    </>
  );
};
