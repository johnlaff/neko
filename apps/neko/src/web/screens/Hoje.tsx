import {
  addDays,
  groupUpcomingByDay,
  type Habit,
  type HealthIssue,
  type Insight,
  type Saving,
  type SavingStep,
  type UpcomingDay,
} from "@neko/engine";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { saldoView } from "../../shared/queue.ts";
import { HEALTH_DAYS, inMes, issueKey, saveStep, saveToday } from "../../shared/today.ts";
import { AlertList, insightView, issueText } from "../Alerts.tsx";
import { api, type ProjectionResponse, used } from "../api.ts";
import { Board } from "../Board.tsx";
import { BrandMark } from "../BrandMark.tsx";
import { RowAvatar } from "../CardAvatar.tsx";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { BigMoney, ItemName, Ruler } from "../Figures.tsx";
import {
  days,
  money,
  monthName,
  relativeDay,
  sheetCellUrl,
  shortDate,
  signed,
  stalledText,
} from "../format.ts";
import { busyVisit, Hint } from "../Hint.tsx";
import {
  IconCard,
  IconChevron,
  IconExternal,
  IconIncome,
  IconPlus,
  IconReceipt,
} from "../icons.tsx";
import { LaunchToast, ManualLaunch, ParaLancar } from "../Launch.tsx";
import { CARDS_COME_FROM, dailySourceText, HINTS, saveStepText, TOP_COLOUR } from "../learn.ts";
import { Masthead } from "../Masthead.tsx";
import { MiaLine } from "../MiaLine.tsx";
import { PrevistoReview } from "../Previsto.tsx";
import { Streak } from "../Streak.tsx";
import { WithProjection } from "../useProjection.tsx";

/**
 * Only problems worth acting on, nothing when all is calm, and one at a time: the worst shows, the
 * rest wait behind one quiet line, so Hoje keeps to its three fixed panels.
 */
const SHOWN_ALERTS = 1;

const Insights = ({ items }: { items: readonly Insight[] }) => {
  const known = items.filter((i) => insightView(i) !== null);
  const rest = known.slice(SHOWN_ALERTS);
  if (known.length === 0) return null;
  return (
    <>
      <AlertList items={known.slice(0, SHOWN_ALERTS)} />
      {rest.length > 0 && (
        <details className="more-alerts">
          <summary>
            <IconChevron />
            {rest.length === 1 ? "Mais 1 aviso" : `Mais ${rest.length} avisos`}
          </summary>
          <AlertList items={rest} />
        </details>
      )}
    </>
  );
};

/**
 * The payday nudge as an active choice (pay yourself first), on the payday itself: the amount and
 * the proof that the account still holds. Neko never moves money, so it only says how much fits.
 * A panel of its own, not a warning: nothing is wrong on a day to save.
 */
const SaveCard = ({ save, step }: { save: Saving; step: SavingStep | null }) => (
  <section className="panel save" aria-labelledby="h-save">
    <div className="panel-head">
      <h2 id="h-save">Dia de guardar</h2>
    </div>
    <p className="save-text">
      <strong>Na conta, dá para guardar {money(save.amount)} hoje</strong>
      {step && <span className="save-step">{saveStepText(step)}</span>}
      <span className="muted">
        Depois de guardar, menor saldo até <span className="nowrap">{shortDate(save.until)}</span>:{" "}
        {money(save.leftAtLowest)}
      </span>
    </p>
    <Link to="/mes" search={{ m: save.date.slice(0, 7) }} className="text-link">
      {/* A flex link drops a plain space before the arrow. */}
      Ver no mês{"\u00a0"}
      <span aria-hidden="true">›</span>
    </Link>
  </section>
);

const IssueList = ({
  items,
  sheet,
}: {
  items: readonly HealthIssue[];
  sheet: ProjectionResponse["sheet"];
}) => (
  <ul className="rows">
    {items.map((i) => {
      const t = issueText(i);
      return (
        <li key={`${i.kind}-${i.ref.tab}-${i.ref.a1}`}>
          <a
            className="row-link"
            href={sheetCellUrl(sheet.id, sheet.tabs[i.ref.tab], i.ref.a1)}
            target="_blank"
            rel="noreferrer"
          >
            <span className="name">{t.title}</span>
            <span className="value muted">
              {shortDate(i.date)}
              <IconExternal />
              <span className="sr-only">, abre o dia na planilha</span>
            </span>
            <span className="meta">{t.detail}</span>
          </a>
        </li>
      );
    })}
  </ul>
);

/**
 * Sheet points the method says should hold but do not. Ones already checked can be set aside, so
 * an old difference nobody will fix does not keep the panel yellow; a new one shows up again.
 */
const Conference = ({
  issues,
  sheet,
}: {
  issues: readonly HealthIssue[];
  sheet: ProjectionResponse["sheet"];
}) => {
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const review = useMutation({
    mutationFn: api.saveSettings,
    onSuccess: (saved) => queryClient.setQueryData(["settings"], saved),
  });
  // What the last tap hid, so it can come back with one more tap.
  const [justHid, setJustHid] = useState<readonly string[] | null>(null);
  const seen = new Set(settings.data?.reviewed ?? []);
  const open = issues.filter((i) => !seen.has(issueKey(i)));
  // All clear says nothing: the panel stays only while a point is open or one was just hidden.
  if (open.length === 0 && !justHid) return null;
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Conferência</h2>
        <span className={`chip ${open.length === 0 ? "ok" : "warn"}`}>
          {open.length === 0
            ? "Tudo certo"
            : open.length === 1
              ? "1 ponto"
              : `${open.length} pontos`}
        </span>
      </div>
      {/* All clear is the title and its chip alone: a sentence saying so again only adds height. */}
      {open.length > 0 && (
        <>
          <IssueList items={open} sheet={sheet} />
          {settings.data && (
            <button
              type="button"
              className="text-link"
              disabled={review.isPending}
              onClick={() => {
                const s = settings.data;
                const keys = open.map(issueKey);
                const reviewed = [...s.reviewed, ...keys].slice(-300);
                review.mutate({ ...s, reviewed }, { onSuccess: () => setJustHid(keys) });
              }}
            >
              {review.isPending
                ? "Escondendo…"
                : open.length === 1
                  ? "Já conferi, esconder este"
                  : `Já conferi, esconder os ${open.length}`}
            </button>
          )}
        </>
      )}
      {open.length === 0 && justHid && settings.data && (
        <p className="hint" role="status">
          {justHid.length === 1 ? "1 ponto escondido." : `${justHid.length} pontos escondidos.`}{" "}
          <button
            type="button"
            className="text-link"
            disabled={review.isPending}
            onClick={() => {
              const s = settings.data;
              const back = new Set(justHid);
              review.mutate(
                { ...s, reviewed: s.reviewed.filter((k) => !back.has(k)) },
                { onSuccess: () => setJustHid(null) },
              );
            }}
          >
            {review.isPending ? "Desfazendo…" : "Desfazer"}
          </button>
        </p>
      )}
      {review.isError && (
        <p className="setting-error" role="status">
          Não salvou. Tente de novo.
        </p>
      )}
    </section>
  );
};

/** Days shown before "Ver mais": whole days only, until about this many items. */
const UPCOMING_SHOWN = 4;

const KIND_ICON = { card: IconCard, bill: IconReceipt, income: IconIncome } as const;

const Days = ({ days, today }: { days: readonly UpcomingDay[]; today: string }) => (
  <div className="days">
    {days.map((d) => (
      <section key={d.date} className="day" aria-label={relativeDay(d.date, today)}>
        <header className="day-head">
          <h3>{relativeDay(d.date, today)}</h3>
          {/* The day's total only adds up more than one line; with one, it repeated the row. */}
          {d.items.length > 1 && (
            <span className={d.net > 0 ? "pos" : undefined}>
              {signed(Math.abs(d.net), d.net > 0 ? "+" : "−")}
            </span>
          )}
        </header>
        <ul className="rows lead">
          {d.items.map((u) => {
            const Icon = KIND_ICON[u.kind];
            return (
              <li key={`${u.kind}-${u.description}-${u.amount}`}>
                <RowAvatar
                  card={u.kind === "card" ? u.description : null}
                  className={`avatar${u.kind === "income" ? " pos" : ""}`}
                >
                  {u.kind === "card" ? (
                    <Icon />
                  ) : (
                    <CategoryIcon text={u.description} fallback={<Icon />} />
                  )}
                </RowAvatar>
                <span className="name">
                  <ItemName text={u.description || "Sem descrição"} />
                </span>
                <span className={`value${u.kind === "income" ? " pos" : ""}`}>
                  {signed(u.amount, u.kind === "income" ? "+" : "−")}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    ))}
  </div>
);

/** Whole days up to about UPCOMING_SHOWN items, and the rest. */
const splitDays = (days: readonly UpcomingDay[]) => {
  let count = 0;
  let cut = 0;
  while (
    cut < days.length &&
    (cut === 0 || count + (days[cut]?.items.length ?? 0) <= UPCOMING_SHOWN)
  ) {
    count += days[cut]?.items.length ?? 0;
    cut += 1;
  }
  return [days.slice(0, cut), days.slice(cut)] as const;
};

/**
 * The run, on Hoje only the day it reaches a mark or passes its best (and the day after), the
 * day an edit is what keeps it, and the day that edit mended it: a run that can still be mended
 * keeps people going.
 */
const showsStreak = (h: Habit | null | undefined): h is Habit =>
  h != null && (h.milestone != null || h.record != null || h.atRisk === true || h.mended === true);

/**
 * Where the keyboard goes when Mia's line is set aside: the title of the panel that takes its place,
 * or the figure on top when nothing follows it, brought into view (WCAG 2.4.11).
 */
const afterNote = (line: Element | null) => {
  let next = line?.closest(".cell")?.nextElementSibling;
  while (next && !next.querySelector("h2")) next = next.nextElementSibling;
  const to = next?.querySelector<HTMLElement>("h2") ?? document.getElementById("h-dial");
  if (!to) return;
  if (!to.hasAttribute("tabindex")) to.tabIndex = -1;
  // Once the line is gone, so the page has settled where the title now is.
  requestAnimationFrame(() => to.focus());
};

/**
 * Hoje answers the daily check-in with three fixed panels: what still fits, Para lançar and the
 * next 7 days. Anything else shows only on the day it matters: Mia's line, a Conferência point, a
 * mark of the run, the review of the Diário previsto, a warning, the payday saving.
 */
/** The midpoint of two #rrggbb colours (the top's two glows); the first one if either is not hex. */
const edgeColour = (a: string, b: string) => {
  const x = /^#([0-9a-f]{6})$/i.exec(a.trim())?.[1];
  const y = /^#([0-9a-f]{6})$/i.exec(b.trim())?.[1];
  if (!x || !y) return a.trim();
  const at = (i: number) =>
    Math.round(
      (Number.parseInt(x.slice(i, i + 2), 16) + Number.parseInt(y.slice(i, i + 2), 16)) / 2,
    )
      .toString(16)
      .padStart(2, "0");
  return `#${at(0)}${at(2)}${at(4)}`;
};

/**
 * The top's height at the last answer, on a window this wide: the next visit's first reading
 * lands in the same room, whatever the month's state makes the answer say.
 */
const TOP_HEIGHT = "neko.topHeight";
const lastTopHeight = () => {
  try {
    const [width, height] = (localStorage.getItem(TOP_HEIGHT) ?? "").split(":").map(Number);
    return width === window.innerWidth && height !== undefined && height > 0 ? height : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Hoje's top. While it runs under the browser's own bar (an installed app, Chrome on Android), the
 * bar takes the top's colour, as the Android app's status bar does; it gives the page's back once
 * the top scrolls away, the screen goes, or the window is wide enough for the top to be a block of
 * its own (34rem, styles.css). The colour is read again when the system turns light or dark.
 */
const StateTop = ({
  tone,
  said,
  stage,
  children,
}: {
  tone: string;
  /** What the colour says, in words. */
  said: string;
  /** The first reading, the answer, or the error in the answer's place. */
  stage: Stage;
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [room] = useState(() => (stage === "reading" ? lastTopHeight() : undefined));
  // Kept while nothing in it is open, so the next first reading takes the answer's own height.
  useEffect(() => {
    const el = ref.current;
    if (stage !== "answer" || !el || el.querySelector("details[open]")) return;
    try {
      localStorage.setItem(TOP_HEIGHT, `${window.innerWidth}:${el.getBoundingClientRect().height}`);
    } catch {
      // Private mode: the first reading keeps the shapes' own height.
    }
  });
  // A change of colour under the reader's eyes (a launch, an undo, a new reading) is said aloud;
  // the first colour, as the reading lands, is not: the head already says the sheet was read.
  // Once the words change (another amount, values hidden, a reading that failed) the news is old: it
  // goes, so nobody finds there an amount the screen no longer shows.
  const [news, setNews] = useState("");
  const was = useRef(tone);
  useLayoutEffect(() => {
    setNews(tone !== was.current && was.current !== "neutral" ? said : "");
    was.current = tone;
  }, [tone, said]);
  // The colour travels only from one already shown: the first lands at once with its numbers.
  // Its style is taken before the top may travel, so the browser never sees the two together.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || tone === "neutral" || "settled" in el.dataset) return;
    getComputedStyle(el).getPropertyValue("--wash-glow");
    el.dataset.settled = "";
  }, [tone]);
  useEffect(() => {
    const el = ref.current;
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    if (!el || metas.length === 0 || !("IntersectionObserver" in window)) return;
    const before = metas.map((m) => m.content);
    const bleeds = window.matchMedia("not all and (min-width: 34rem)");
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    let under = false;
    const apply = () => {
      // The colour along the top's edge: its two glows meet there, the left one in a corner and
      // the right in the other. Only the meta of the scheme in use takes it.
      // Read from the state's own tokens, not the top's colours, which may still be on their way.
      const style = getComputedStyle(el);
      const colour = tone
        ? edgeColour(
            style.getPropertyValue(`--hero-${tone}-glow`),
            style.getPropertyValue(`--hero-${tone}-side`),
          )
        : "";
      metas.forEach((m, i) => {
        const inUse = !m.media || window.matchMedia(m.media).matches;
        m.content = under && bleeds.matches && inUse && colour ? colour : (before[i] ?? m.content);
      });
    };
    // A line along the window's top edge: the top is under the bar while it crosses it.
    const watch = new IntersectionObserver(
      ([e]) => {
        under = e?.isIntersecting ?? false;
        apply();
      },
      { rootMargin: "0px 0px -99% 0px" },
    );
    watch.observe(el);
    bleeds.addEventListener("change", apply);
    scheme.addEventListener("change", apply);
    return () => {
      watch.disconnect();
      bleeds.removeEventListener("change", apply);
      scheme.removeEventListener("change", apply);
      under = false;
      apply();
    };
  }, [tone]);
  return (
    <div
      ref={ref}
      className="state-top"
      data-tone={tone}
      // Shorter answers too (no ceiling yet): its height, the shapes past it cut.
      style={stage === "reading" && room ? { height: room, overflow: "clip" } : undefined}
    >
      {children}
      <p className="sr-only" role="status">
        {news}
      </p>
    </div>
  );
};

/**
 * Hoje's answer while the sheet is first read (the head says so): its own rows (the title, the figure between its two
 * lines, the ruler and its legend, "Como é calculado"), each a glass shape inside a line of the same
 * text, so the reading brings the words and numbers at the height they will take. On a desk the
 * same two columns as the answer (styles.css).
 */
const TopSkeleton = () => (
  <section className="today top-skeleton" aria-busy="true" aria-label="Lendo a planilha">
    <div className="today-answer" aria-hidden="true">
      <div className="panel-head">
        <i className="sk w-title" />
      </div>
      <p className="hero-figure">
        <span className="caption">
          <i className="sk w-short" />
        </span>
        <span className="big-money">
          <span className="int">
            <i className="sk w-figure" />
          </span>
        </span>
        <span className="caption">
          <i className="sk w-line" />
        </span>
      </p>
    </div>
    <div className="today-ruler" aria-hidden="true">
      <i className="sk ruler-shape" />
      <p className="ruler-legend">
        <i className="sk w-short" />
        <i className="sk w-short" />
      </p>
    </div>
    <p className="formula-shape" aria-hidden="true">
      <i className="sk w-short" />
    </p>
  </section>
);

/**
 * Hoje's top with its head, then what follows it: the same element before the first reading and
 * after it, so the head (and the keyboard on it) stays in place while the colour and the numbers
 * land, as on Android.
 */
type Stage = "reading" | "answer" | "error";

const HojeFrame = ({
  tone,
  said = "",
  stage,
  top,
  children,
}: {
  tone: string;
  said?: string;
  stage: Stage;
  top: ReactNode;
  children: ReactNode;
}) => (
  <>
    <StateTop tone={tone} said={said} stage={stage}>
      <Masthead screen="/" inTop />
      {top}
    </StateTop>
    {children}
  </>
);

const hojeLoading = (
  <HojeFrame tone="neutral" stage="reading" top={<TopSkeleton />}>
    <div className="skeleton" aria-hidden="true">
      <div className="panel">
        <i className="line short" />
        {[0, 1, 2].map((n) => (
          <div key={n} className="sk-item">
            <i className="dot" />
            <i className="line" />
          </div>
        ))}
      </div>
      <i className="pill" />
    </div>
  </HojeFrame>
);

export const Hoje = () => (
  <WithProjection
    loading={hojeLoading}
    failed={(error) => (
      <HojeFrame tone="neutral" stage="error" top={null}>
        {error}
      </HojeFrame>
    )}
  >
    {({ projection: p, sheet, daily, habit, bank, writing, cardsKnown, previsto, nota }) => {
      const cs = p.canSpend;
      const todayUrl = p.todayRef
        ? sheetCellUrl(sheet.id, sheet.tabs[p.todayRef.tab], p.todayRef.a1)
        : null;
      // Same window the copy promises: the last 60 days and anything ahead.
      const since = addDays(p.today, -HEALTH_DAYS);
      const issues = p.health.filter((i) => i.date >= since).reverse();
      const over = cs !== null && cs.overBy > 0;
      // With the Diário previsto on, the dial is the month's: cards and Pix against the Diário.
      const month = cs?.mode === "month";
      // With the month's ceiling, the dial is next month's bills on all his cards and this month's Pix.
      const cards = cs?.mode === "cards";
      // Behind the Diário, the line under the figure says by how much: the chip would repeat it.
      const behind = month && !over && (cs?.daysBehind ?? 0) > 0;
      const monthTitle = monthName(Number(p.today.slice(5, 7)));
      const billsTitle = cs ? monthName(Number(cs.due.slice(5, 7))) : "";
      const save = saveToday(p.saving, p.today);
      // The sheet's balance off from the bank's: Lançar a diferença is the next step, so launching
      // by hand stays quiet, as while items wait.
      const gap = saldoView(bank?.saldo)?.draft != null;
      // A visit that opens with items to launch keeps its first screen for them (latched).
      const busy = busyVisit((bank?.queue?.length ?? 0) > 0 || gap);
      const [shown, rest] = splitDays(groupUpcomingByDay(p.upcoming));
      // The top takes the colour of what the figure says: past it coral, ahead of the pace (or
      // from 75% of the month's ceiling) amber, on track jade, and no figure at all neutral. The
      // same words as the chip and the caption, so the colour never says something they do not.
      const tone = !cs
        ? "neutral"
        : over
          ? "negative"
          : behind || (!cards && cs.paceGap < 0) || (cards && (cs.used ?? 0) >= 75)
            ? "attention"
            : "good";
      // What the colour says, in words, for a screen reader when a launch or an undo changes it.
      const said = !cs
        ? ""
        : over
          ? `${cards ? "Passou do teto" : month ? "Passou do previsto" : "Passou do plano"} em ${money(cs.overBy)}`
          : cards
            ? (cs.used ?? 0) >= 75
              ? cs.used === 100
                ? "No teto"
                : "75% ou mais do teto"
              : "Abaixo de 75% do teto"
            : tone === "attention"
              ? behind
                ? "Acima do previsto até ontem"
                : "Acima do ritmo"
              : "No ritmo";
      return (
        <HojeFrame
          tone={tone}
          said={said}
          stage="answer"
          top={
            cs ? (
              <section className="today" aria-labelledby="h-dial">
                {/* On a desk the top is wide: the answer on the left, the ruler and its words on
                  the right (styles.css); on a phone and a tablet both wrappers leave no box. */}
                <div className="today-answer">
                  <div className="panel-head">
                    <h2 id="h-dial" tabIndex={-1}>
                      {month
                        ? `Diário de ${monthTitle}`
                        : cards
                          ? `Teto de ${monthTitle}`
                          : cs.card}
                    </h2>
                    {/* The ruler shows how full it is; the chip says whether the pace holds. With
                    the month's ceiling there is no even pace: the chip warns from 75% of it. */}
                    {!over && !behind && !cards && (
                      <span className={`chip ${cs.paceGap >= 0 ? "ok" : "warn"}`}>
                        {cs.paceGap >= 0 ? "No ritmo" : "Acima do ritmo"}
                      </span>
                    )}
                    {!over && cards && (cs.used ?? 0) >= 75 && (
                      <span className="chip warn">
                        {cs.used === 100 ? "No teto" : "75% ou mais"}
                      </span>
                    )}
                  </div>
                  {/* The answer first, read in a glance; the ruler under it, its legend always
                  there. What still fits is never split by the days left: the diário is an average,
                  and a day above it does not lower the next ones. */}
                  <p className="hero-figure">
                    <span className="caption">
                      {over
                        ? cards
                          ? "Passou do teto"
                          : month
                            ? "Passou do previsto"
                            : "Passou do plano"
                        : "Ainda cabem"}
                    </span>
                    <BigMoney cents={over ? cs.overBy : cs.left} tone={over ? "neg" : "plain"} />
                    <span className="caption">
                      {over
                        ? cards
                          ? "em cartões e Pix"
                          : month
                            ? "neste mês"
                            : "neste ciclo"
                        : cards
                          ? `de ${money(cs.budget)} de teto`
                          : month
                            ? `de ${money(cs.budget)} no mês`
                            : `de ${money(cs.budget)} no ciclo`}
                      {cs.daysLeft <= 1
                        ? " · último dia"
                        : // A card's cycle closes on its own day: the date says which bill a
                          // purchase lands on.
                          // A guessed closing day is marked, as everywhere else ("≈ 5 nov").
                          !month && !cards
                          ? ` · fecha ${cs.closingEstimated ? "≈ " : ""}${shortDate(cs.closing)}`
                          : ` · faltam ${days(cs.daysLeft)}`}
                    </span>
                  </p>
                  {/* The figure counts what the banks show: with one not read for days, it says
                  so here, in the same glance, not only under Para lançar. */}
                  {(bank?.stalled?.length ?? 0) > 0 && (
                    <p className="behind stalled">
                      <span className="dot" aria-hidden="true" />
                      {stalledText(bank?.stalled ?? [])}
                    </p>
                  )}
                  {/* Behind the Diário, the verdict sits with the figure, before the ruler that
                  shows it: read in the same glance. */}
                  {behind && (
                    <p className="behind">
                      {money(-cs.paceGap)} acima do previsto até ontem. Uns {days(cs.daysBehind)}{" "}
                      sem gastar e você volta a ele.
                    </p>
                  )}
                </div>
                <div className="today-ruler">
                  <Ruler
                    spent={cs.accumulated}
                    budget={cs.budget}
                    pace={cards ? undefined : cs.paceExpected}
                  />
                  <p className="ruler-legend">
                    {/* A swatch names only the stretch it paints: with amber or coral on the
                    ruler, the ink is not all of Gasto, so Gasto is said in words alone. */}
                    <span>
                      {!over && !(!cards && cs.paceGap < 0) && <i className="sw" />}
                      Gasto {money(cs.accumulated)}
                    </span>
                    <span>
                      <i className="sw tick" />
                      {over || cards
                        ? `${cards ? "Teto" : month ? "Previsto do mês" : "Plano do ciclo"} ${money(cs.budget)}`
                        : `${month ? "Previsto até ontem" : "Ritmo de hoje"} ${money(cs.paceExpected)}`}
                    </span>
                    {/* The amber stretch has its own words: never only a colour.
                    Last, as on the ruler: ink, the tick, then the amber past it. */}
                    {!over && !cards && cs.paceGap < 0 && (
                      <span>
                        <i className="sw ahead" />
                        Acima {money(-cs.paceGap)}
                      </span>
                    )}
                    {over && (
                      <span>
                        <i className="sw over" />
                        Passou {money(cs.overBy)}
                      </span>
                    )}
                  </p>
                  {/* What the month's ceiling adds up, so the figure is never a mystery. */}
                  {cards && (
                    <p className="ruler-split">
                      Cartões {money(cs.bills ?? 0)} · Pix {money(cs.pix ?? 0)}
                    </p>
                  )}
                  {/* The coral has its own tip: one seen on a calm day never hides it. With items
                  to launch, the tips wait for a calmer visit, so Lançar fits the first screen. */}
                  {busy ? null : over ? (
                    <Hint id="hojePassou">{HINTS.hojePassou}</Hint>
                  ) : (
                    <Hint id="hoje">
                      {month ? HINTS.hojeMes : cards ? HINTS.hojeCartoes : HINTS.hoje}
                    </Hint>
                  )}
                  {/* Past it, one next step and no daily goal: a screen that scolds is the one
                  people stop opening (the ostrich effect). The purchases that took it past are
                  on the bills (Mês's "Para onde foi" lists the sheet's Saída, not them). */}
                  {over && (
                    <Link to="/faturas" className="text-link" onClick={() => used("ver_faturas")}>
                      Ver as faturas{"\u00a0"}
                      <span aria-hidden="true">›</span>
                    </Link>
                  )}
                </div>
                <details
                  className="formula"
                  onToggle={(e) => e.currentTarget.open && used("calculo")}
                >
                  <summary className="top-toggle">
                    <IconChevron />
                    Como é calculado
                  </summary>
                  {cards ? (
                    <p>
                      {money(cs.budget)} de teto no mês menos {money(cs.bills ?? 0)} que o banco já
                      mostra nas faturas de {billsTitle} dos seus cartões (compras, parcelas e
                      assinaturas) e {money(cs.pix ?? 0)} de Pix e débito de {monthTitle} que a
                      planilha não planejou. O cartão e as compras de outra pessoa, as contas da
                      planilha e o que vai para a reserva ficam de fora.
                    </p>
                  ) : month ? (
                    <>
                      <p>
                        {money(cs.budget)} de Diário previsto no mês ({money(p.dailyForecast)} por
                        dia) menos {money(cs.accumulated)} gastos até ontem nos seus cartões e no
                        Pix, como o banco mostra.
                      </p>
                      <p>
                        {over
                          ? "O traço na régua é o previsto do mês, e a parte depois dele é o quanto passou."
                          : `O traço na régua é o previsto até ontem: o mês está ${money(Math.abs(cs.paceGap))} ${cs.paceGap >= 0 ? "abaixo" : "acima"} dele.`}
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        {money(cs.budget)}{" "}
                        {cs.budgetSource === "diario"
                          ? `de diário no ciclo (${money(p.dailyForecast)} por dia, ${dailySourceText(daily.source)})`
                          : "de teto para o ciclo"}{" "}
                        menos {money(cs.accumulated)} na fatura.
                      </p>
                      <p>
                        {over
                          ? "O traço na régua é o plano do ciclo, e a parte depois dele é o quanto passou."
                          : `O traço na régua é o ritmo de hoje: a fatura está ${money(Math.abs(cs.paceGap))} ${cs.paceGap >= 0 ? "abaixo" : "acima"} dele.`}
                      </p>
                    </>
                  )}
                  <p>{cards ? TOP_COLOUR.ceiling : TOP_COLOUR.pace}</p>
                </details>
              </section>
            ) : (
              <section className="page-head empty-cards">
                <BrandMark width={64} className="quiet-mark" />
                <h2>Nenhum cartão na planilha</h2>
                <p className="muted">{CARDS_COME_FROM}</p>
                {/* The next step, not only where: the sheet's row of today, where the notes are. */}
                {todayUrl && (
                  <a className="text-link" href={todayUrl} target="_blank" rel="noreferrer">
                    Abrir a planilha{"\u00a0"}
                    <span aria-hidden="true">›</span>
                  </a>
                )}
              </section>
            )
          }
        >
          <Board
            panels={{
              // What the daily watch found, or Mia's routine: one line, first under the top. On a
              // visit that opens with items to launch it waits under Para lançar, so the queue's
              // Lançar stays on the first screen.
              nota: !busy && nota && <MiaLine nota={nota} onGone={afterNote} />,
              // What asks for a tap comes right after Lançar: the sheet's points (none when all is
              // well), then what the bank found, then on payday what to save (pay yourself first).
              // What to know follows.
              queue: bank && (
                <ParaLancar
                  bank={bank}
                  readAt={sheet.readAt}
                  writing={writing ?? false}
                  today={p.today}
                  counted={habit?.editedToday === true || habit?.checkedToday === true}
                  stallSaid={cs !== null}
                />
              ),
              notaAfter: busy && nota && <MiaLine nota={nota} onGone={afterNote} />,
              // One filled button per view: with items waiting, it is the queue's Lançar and
              // launching by hand is the quiet way in, after the queue; with none, this one. Simular
              // lives on Mês, beside the balance it plays with.
              quick: (writing || todayUrl) && (
                <div
                  className={`quick one${writing && ((bank?.queue?.length ?? 0) > 0 || gap) ? " quiet" : ""}`}
                >
                  {writing ? (
                    <ManualLaunch
                      cards={cardsKnown.filter((c) => !c.closingEstimated).map((c) => c.name)}
                      today={p.today}
                    />
                  ) : (
                    todayUrl && (
                      <a
                        className="button"
                        href={todayUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => used("lancar")}
                        aria-keyshortcuts="L"
                        title="Lançar na planilha (L)"
                      >
                        <IconPlus />
                        Lançar na planilha
                      </a>
                    )
                  )}
                </div>
              ),
              conference: issues.length > 0 && <Conference issues={issues} sheet={sheet} />,
              save: save && <SaveCard save={save} step={saveStep(save, p.reserve)} />,
              streak: showsStreak(habit) && <Streak habit={habit} />,
              // Over the plan, the red figure already says the bill is high: no second card.
              insights: (
                <Insights
                  items={(p.insights ?? []).filter(
                    (i) => !inMes(i) && !(over && i.kind === "bill-above-average"),
                  )}
                />
              ),
              next: (
                <section className="panel">
                  <div className="panel-head">
                    {/* Where the keyboard goes when the Diário previsto review leaves. */}
                    <h2 id="h-next" tabIndex={-1}>
                      Próximos 7 dias
                    </h2>
                    {p.upcoming.length > 0 && (
                      <span className="meta">{p.upcoming.length} itens</span>
                    )}
                  </div>
                  {p.upcoming.length === 0 ? (
                    <p className="muted">Nada lançado nos próximos 7 dias.</p>
                  ) : (
                    <>
                      <Days days={shown} today={p.today} />
                      {rest.length > 0 && (
                        <details className="formula">
                          <summary>
                            <IconChevron />
                            Ver mais {rest.length === 1 ? "1 dia" : `${rest.length} dias`}
                          </summary>
                          <Days days={rest} today={p.today} />
                        </details>
                      )}
                    </>
                  )}
                </section>
              ),
              // Every three months: after what is due this week, the order of real use.
              previsto: <PrevistoReview previsto={previsto} writing={writing ?? false} />,
            }}
            // Wide screens: the top goes across, then each column takes the next panels in the
            // phone's order, so the eye and the keyboard go down one column and then the next. What
            // to do now, then what to know.
            two={[
              ["nota", "queue", "notaAfter", "quick", "conference", "save"],
              ["streak", "insights", "next", "previsto"],
            ]}
            three={[
              ["nota", "queue", "notaAfter", "quick"],
              ["conference", "save", "streak"],
              ["insights", "next", "previsto"],
            ]}
          />
          <LaunchToast />
        </HojeFrame>
      );
    }}
  </WithProjection>
);
