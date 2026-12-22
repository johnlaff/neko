import type { Habit } from "@neko/engine";
import { useIsFetching, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { allLaunched, type QueueItemView, type SaldoView, saldoView } from "../../shared/queue.ts";
import type { BankView } from "../../shared/types.ts";
import { api, type ProjectionResponse, used } from "../api.ts";
import { jumpLabel, money, signed } from "../format.ts";
import { IconCheck, IconChevron, IconPlus } from "../icons.tsx";
import { closedText, LAUNCH } from "../learn.ts";
import { Sheet } from "../Sheet.tsx";
import { ManualLaunch } from "./EntryForm.tsx";
import { HistoryLink, HistoryLists } from "./History.tsx";
import { ItemCard } from "./Item.tsx";
import { answers, useToast } from "./launch.tsx";
import { ItemMark } from "./parts.tsx";
import { BanksRead, RefreshSaid, StalledCard, useRefreshBanks } from "./Refresh.tsx";
import { SaldoCard, SaldoMark } from "./Saldo.tsx";

/**
 * Para lançar on screen saying "Dia fechado" counts the day in the streak: a quiet day is a day in
 * order. Asked once per reading of the bank; the Worker checks the queue again before it counts,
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

/** A finger's sideways move that turns the page, as on Android. */
const SWIPE_PX = 64;

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Moves the page as little as it takes to show the deck from its title down to `answer`, clear of
 * the tab bar and of Desfazer's notice. False when both do not fit: then the deck's top wins, and
 * its button is not there to be tapped without its name.
 */
const settle = (deck: HTMLElement, answer: HTMLElement | null): boolean => {
  const page = getComputedStyle(document.documentElement);
  const notice = document.querySelector(".toast")?.getBoundingClientRect().top;
  const floor = Math.min(
    window.innerHeight - (Number.parseFloat(page.scrollPaddingBottom) || 0),
    notice === undefined ? Number.POSITIVE_INFINITY : notice - 8,
  );
  const margin = Number.parseFloat(getComputedStyle(deck).scrollMarginTop) || 0;
  const over = deck.getBoundingClientRect().top - margin;
  const under = answer ? answer.getBoundingClientRect().bottom - floor : 0;
  const fits = under <= over;
  const by = !fits || over < 0 ? over : Math.max(under, 0);
  if (by !== 0) window.scrollBy({ top: by, behavior: still() ? "auto" : "smooth" });
  return fits;
};

type Draft = NonNullable<SaldoView["draft"]>;
type NewDraft = Extract<Draft, { type: "new" }>;

/** One card of the deck: an item of the queue or, last, the Saldo that does not match. */
type Entry =
  | { readonly key: string; readonly title: string; readonly item: QueueItemView }
  | {
      readonly key: string;
      readonly title: string;
      readonly item: null;
      readonly saldo: SaldoView;
      readonly draft: NewDraft;
    };

const entriesOf = (queue: readonly QueueItemView[], saldo: SaldoView | null): Entry[] => [
  ...queue.map((item) => ({ key: item.key, title: item.title, item })),
  ...(saldo?.draft?.type === "new"
    ? [{ key: saldo.key, title: saldo.title, item: null, saldo, draft: saldo.draft }]
    : []),
];

/** Whether Para lançar has anything to draw: without it, Hoje keeps only Lançar à mão. */
export const hasDeck = (bank: BankView | undefined, writing: boolean) =>
  bank?.queue !== undefined &&
  (bank.queue.length > 0 ||
    saldoView(bank.saldo) !== null ||
    (bank.stalled ?? []).length > 0 ||
    (bank.ignored ?? []).length > 0 ||
    (writing && (bank.launched ?? []).length > 0));

/**
 * Para lançar (specs/005-lancamentos), one card at a time: what the bank and Mia bring, then the
 * Saldo when it does not match, then the day is closed. The pill says where you are and opens the
 * list of all of them; a swipe or the arrow keys go to the next one.
 */
export const ParaLancar = ({
  bank,
  data,
  habit,
  writing,
  todayUrl,
}: {
  bank: BankView;
  data: Pick<ProjectionResponse, "projection" | "cardsKnown" | "sheet">;
  habit: Habit | null | undefined;
  writing: boolean;
  /** The day in the sheet: where launching by hand goes while Neko does not write. */
  todayUrl: string | null;
}) => {
  const { queue } = bank;
  const { today } = data.projection;
  const saldo = saldoView(bank.saldo);
  const all = entriesOf(queue ?? [], saldo);
  const closed = allLaunched(queue, bank.saldo);
  // The day already counts in the streak: the sheet changed today or this was already checked.
  const counted = habit?.editedToday === true || habit?.checkedToday === true;
  useCheckDay(closed && !counted, bank);
  const banks = useRefreshBanks();
  const reading = useIsFetching({ queryKey: ["projection"] }) > 0;
  // A toast draws the deck again: Desfazer's has the item it brought back.
  const toast = useToast();
  const listed = new Set(all.map((e) => e.key));
  // The one in front while its answer lands: it slides off before it goes.
  const holding = useRef(false);
  const front = useRef<string | undefined>(undefined);
  const hold = useCallback((busy: boolean) => {
    holding.current = busy;
  }, []);
  // Answered items count as done, so "5 de 6" never moves when Hoje is read again.
  const gone = new Set(
    [...answers]
      .filter(([k, on]) => data.sheet.readAt <= on || !listed.has(k))
      .map(([k]) => k)
      .filter((k) => !(holding.current && k === front.current)),
  );
  const [at, setAt] = useState(0);
  const [, redraw] = useState(0);
  const [back, setBack] = useState(false);
  // Hoje opens with its item in place; only a move of yours (a page, an answer) slides the next in.
  const [moved, setMoved] = useState(false);
  // "5 de 6" opens the list of items, to go straight to one.
  const [listing, setListing] = useState(false);
  const current = useRef<HTMLButtonElement>(null);
  // An item's Outro valor is open: no paging until it is sent or Cancelar.
  const [typing, setTyping] = useState(false);
  // Each item's picked option ("Só a fatura"), so a peek at the next item never undoes it.
  const [choices, setChoices] = useState<Readonly<Record<string, number>>>({});
  const deck = useRef<HTMLElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  // Each item keeps the number it first showed up with, so skipping one and answering the next
  // never renumbers it. One that arrives later takes its place after the item before it.
  const seen = useRef<string[]>([]);
  all.forEach((e, n) => {
    const order = seen.current;
    if (order.includes(e.key)) return;
    const prev = all[n - 1];
    order.splice(prev ? order.indexOf(prev.key) + 1 : 0, 0, e.key);
  });
  const entries = all.filter((e) => !gone.has(e.key));
  const index = Math.min(at, Math.max(entries.length - 1, 0));
  const entry = entries[index];
  front.current = entry?.key;
  const numbered = seen.current.filter((k) => gone.has(k) || entries.some((e) => e.key === k));
  const total = numbered.length;
  const place = entry ? numbered.indexOf(entry.key) + 1 : total;
  const drawn = hasDeck(bank, writing);

  // What Trazer de volta brought is the one in front.
  const returned = toast?.back === undefined ? -1 : entries.findIndex((e) => e.key === toast.back);
  useEffect(() => {
    if (returned >= 0) setAt(returned);
  }, [returned]);

  const title = useCallback(() => deck.current?.querySelector<HTMLElement>("#h-queue"), []);

  // Desfazer leaves with its notice: the focus it had comes to the deck, where the item is back.
  const said = useRef(toast);
  useEffect(() => {
    if (said.current === toast) return;
    said.current = toast;
    if (!toast?.undone || document.activeElement !== document.body) return;
    if (toast.back !== undefined && deck.current) settle(deck.current, null);
    title()?.focus({ preventScroll: true });
  }, [toast, title]);
  // The title is in the card of a closed day and over the deck otherwise: when one takes the
  // other's place with the focus in it, the focus goes along.
  const within = useRef(false);
  const waits = entry !== undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the card is swapped
  useLayoutEffect(() => {
    if (within.current && document.activeElement === document.body)
      title()?.focus({ preventScroll: true });
  }, [waits, closed]);

  // The evening notification opens "/#para-lancar": the deck comes into view once it is drawn and
  // its title takes the focus. The hash stays: the router's own scroll would undo a cleaned address.
  useEffect(() => {
    const bring = () => {
      const to = deck.current;
      if (window.location.hash !== `#${PARA_LANCAR_ID}` || !to) return;
      to.scrollIntoView({ block: "start", behavior: still() ? "auto" : "smooth" });
      to.querySelector<HTMLElement>("#h-queue")?.focus({ preventScroll: true });
    };
    if (drawn) bring();
    window.addEventListener("hashchange", bring);
    return () => window.removeEventListener("hashchange", bring);
  }, [drawn]);

  if (!drawn) return null;
  const stalled = bank.stalled ?? [];
  const history = {
    launched: writing ? (bank.launched ?? []) : [],
    ignored: bank.ignored ?? [],
    sheet: data.sheet,
    onBack: () => title()?.focus({ preventScroll: true }),
  };
  const go = (to: number) => {
    setMoved(true);
    setBack(to < index);
    setAt(to);
  };
  const onGone = () => {
    holding.current = false;
    // Drawn at once, so the next item is there to take the focus.
    flushSync(() => {
      setMoved(true);
      setBack(false);
      redraw((n) => n + 1);
    });
    // On its way out it was left for something else, as Desfazer on the notice: the focus stays there.
    const on = document.activeElement;
    if (on && on !== document.body && !deck.current?.contains(on)) return;
    // The next item's Lançar takes the focus, so a run of items goes tap by tap. With no answer to
    // take (writing off, the last item gone, a bank total to check before it is written, or a card
    // taller than the screen), the deck's title does: a run of Enter never writes what was not read.
    const next = deck.current?.querySelector<HTMLButtonElement>(
      ".q-card .q-actions button:not(:disabled, [data-check], .round)",
    );
    const fits = deck.current === null || settle(deck.current, next ?? null);
    ((fits && next) || title())?.focus({ preventScroll: true });
  };
  // What a sheet over the deck gets is the sheet's: a swipe or an arrow there turns no page here.
  const inSheet = (target: EventTarget) =>
    target instanceof Element && target.closest("dialog") !== null;
  const card = entry && {
    data,
    writing,
    onGone,
    onBusy: hold,
  };
  return (
    <div className="q-stack">
      <StalledCard stalled={stalled} banks={banks} />
      <section
        ref={deck}
        id={PARA_LANCAR_ID}
        className="q-deck"
        aria-labelledby="h-queue"
        onFocus={() => {
          within.current = true;
        }}
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) within.current = false;
        }}
        onPointerDown={(e) => {
          swiped.current = false;
          swipe.current =
            e.pointerType === "touch" && !typing && !inSheet(e.target)
              ? { x: e.clientX, y: e.clientY }
              : null;
        }}
        onPointerCancel={() => {
          swipe.current = null;
        }}
        onPointerUp={(e) => {
          const from = swipe.current;
          swipe.current = null;
          if (!from) return;
          const dx = e.clientX - from.x;
          if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 2 * Math.abs(e.clientY - from.y)) return;
          swiped.current = true;
          const to = dx < 0 ? index + 1 : index - 1;
          if (to >= 0 && to < entries.length) go(to);
        }}
        // The tap a swipe can end in is dropped, so a swipe across Lançar never writes.
        onClickCapture={(e) => {
          if (!swiped.current) return;
          swiped.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
        // ← and → go through the items while the focus is on the deck, but not inside a field.
        onKeyDown={(e) => {
          // Enter held down answers one item, not the run of them.
          if (e.repeat && e.key === "Enter") return e.preventDefault();
          if (e.defaultPrevented || typing || inSheet(e.target)) return;
          if (e.target instanceof HTMLInputElement) return;
          const to = e.key === "ArrowLeft" ? index - 1 : e.key === "ArrowRight" ? index + 1 : -1;
          if (to < 0 || to >= entries.length) return;
          e.preventDefault();
          // From inside the item, which is redrawn, the focus goes to the title, not the page.
          const inside = e.target instanceof Element && e.target.closest(".q-card") !== null;
          go(to);
          if (inside) requestAnimationFrame(() => title()?.focus());
        }}
      >
        {entry && card ? (
          <>
            <div className="q-top">
              <h2 id="h-queue" tabIndex={-1}>
                Para lançar
              </h2>
              <button
                type="button"
                className="q-count"
                aria-haspopup="dialog"
                aria-label={jumpLabel(place, total)}
                disabled={typing}
                onClick={() => setListing(true)}
              >
                {place} de {total}
                <IconChevron />
              </button>
            </div>
            <div
              key={entry.key}
              className={`q-slide${moved ? " moved" : ""}${back ? " back" : ""}`}
            >
              {entry.item ? (
                <ItemCard
                  {...card}
                  item={entry.item}
                  today={today}
                  choice={choices[entry.key] ?? 0}
                  onChoice={(c) => setChoices({ ...choices, [entry.key]: c })}
                  onTyping={setTyping}
                />
              ) : (
                <SaldoCard
                  {...card}
                  saldo={entry.saldo}
                  draft={entry.draft}
                  stalled={stalled.length > 0}
                />
              )}
            </div>
            {!writing && (
              <p className="hint">
                {LAUNCH.off}{" "}
                <Link to="/ajustes" search={{ p: "planilha" }}>
                  {LAUNCH.offLink}
                </Link>
              </p>
            )}
          </>
        ) : (
          <Closed
            closed={closed}
            // The last answer is in, and the sheet with it not read yet.
            rereading={all.length > 0}
            reading={reading}
            saldo={saldo}
          >
            <HistoryLists {...history} />
          </Closed>
        )}
        {/* Where the deck is, said after each page, pick or answer */}
        <span className="sr-only" aria-live="polite">
          {entry ? `${place} de ${total}, ${entry.title}` : closed ? "Dia fechado" : ""}
        </span>
        <div className="q-foot">
          {writing ? (
            <ManualLaunch data={data} today={today} />
          ) : (
            todayUrl && <SheetLaunch href={todayUrl} />
          )}
          {entry && (history.launched.length > 0 || history.ignored.length > 0) ? (
            <HistoryLink {...history} />
          ) : (
            // A bank that stopped has its own Tentar agora on the card above.
            stalled.length === 0 && (
              <BanksRead banks={banks} syncedAt={bank.syncedAt} today={today} />
            )
          )}
        </div>
        {stalled.length === 0 && <RefreshSaid banks={banks} />}
        <Sheet
          open={listing}
          title="Para lançar"
          named
          aside={entries.length === 1 ? "1 item" : `${entries.length} itens`}
          initialFocus={current}
          onClose={() => setListing(false)}
        >
          <ul className="q-list q-picks">
            {entries.map((e, k) => (
              <li key={e.key}>
                <button
                  ref={k === index ? current : undefined}
                  type="button"
                  aria-current={k === index || undefined}
                  onClick={() => {
                    go(k);
                    setListing(false);
                  }}
                >
                  <PickRow entry={e} />
                </button>
              </li>
            ))}
          </ul>
          {stalled.length === 0 && (
            <>
              <div className="q-foot">
                <BanksRead banks={banks} syncedAt={bank.syncedAt} today={today} />
              </div>
              <RefreshSaid banks={banks} />
            </>
          )}
        </Sheet>
      </section>
    </div>
  );
};

/** A row of the list of items: the mark, the name over what it is, and the value. */
const PickRow = ({ entry }: { entry: Entry }) => {
  const { item } = entry;
  const forecast = item?.kind === "previsto" ? item.options[0]?.lines[0] : undefined;
  const into = item?.kind === "entrada" || item?.kind === "resgate";
  return (
    <>
      {item ? <ItemMark item={item} /> : <SaldoMark saldo={entry.saldo} />}
      <span className="q-title">
        <strong>{entry.title}</strong>
        <span className="q-sub">
          {!item
            ? `${money(Math.abs(entry.saldo.diff))} a ${entry.saldo.diff > 0 ? "mais" : "menos"} no banco`
            : forecast
              ? `${item.hint} ${money(forecast.before ?? 0)} → ${money(forecast.after)}`
              : item.hint}
        </span>
      </span>
      {item?.amount != null && (
        <span className={into ? "q-value pos" : "q-value"}>
          {into ? signed(item.amount, "+") : money(item.amount)}
        </span>
      )}
    </>
  );
};

/** Nothing waits: the day is closed, or why Neko cannot say it is. What was answered stays open. */
const Closed = ({
  closed,
  rereading,
  reading,
  saldo,
  children,
}: {
  closed: boolean;
  rereading: boolean;
  reading: boolean;
  saldo: SaldoView | null;
  children: ReactNode;
}) => (
  <div className="panel q-card q-closed">
    <div className="q-head">
      <span className={closed ? "q-done" : "q-done open"} aria-hidden="true">
        <IconCheck />
      </span>
      <span className="q-title">
        <h2 id="h-queue" tabIndex={-1}>
          {closed ? "Dia fechado" : "Nada para lançar"}
        </h2>
        <span className="q-sub">
          {closed && saldo
            ? closedText(saldo)
            : rereading
              ? reading
                ? LAUNCH.checking
                : LAUNCH.checkedLater
              : LAUNCH.noBalance}
        </span>
      </span>
    </div>
    {children}
  </div>
);

/** Launching by hand while Neko does not write: the day, in the sheet. */
export const SheetLaunch = ({
  href,
  className = "q-add",
}: {
  href: string;
  className?: string;
}) => (
  <a
    className={className}
    href={href}
    target="_blank"
    rel="noreferrer"
    onClick={() => used("lancar")}
    aria-keyshortcuts="L"
    title="Lançar na planilha (L)"
  >
    <IconPlus />
    Lançar na planilha
  </a>
);
