import {
  addDays,
  groupUpcomingByDay,
  type Habit,
  type HealthIssue,
  type UpcomingDay,
} from "@neko/engine";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { saldoView } from "../../shared/queue.ts";
import { HEALTH_DAYS, inHoje, issueKey, saveStep, saveToday } from "../../shared/today.ts";
import { AlertList, issueText } from "../Alerts.tsx";
import { Answer, AnswerStrip, answerOf, boxOf } from "../Answer.tsx";
import { api, type ProjectionResponse, used } from "../api.ts";
import { Board } from "../Board.tsx";
import { BrandMark } from "../BrandMark.tsx";
import { RowAvatar } from "../CardAvatar.tsx";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { ItemName } from "../Figures.tsx";
import { money, relativeDay, sheetCellUrl, shortDate, signed } from "../format.ts";
import { busyVisit } from "../Hint.tsx";
import {
  IconCard,
  IconChevron,
  IconExternal,
  IconIncome,
  IconPlus,
  IconReceipt,
} from "../icons.tsx";
import { LaunchToast, ManualLaunch, ParaLancar } from "../Launch.tsx";
import { CARDS_COME_FROM } from "../learn.ts";
import { Masthead } from "../Masthead.tsx";
import { MiaLine } from "../MiaLine.tsx";
import { MomentLine, useMoment } from "../moments/Moment.tsx";
import { PrevistoReview } from "../Previsto.tsx";
import { keepSaveTipGone, SaveTip, saveTipGone } from "../SaveTip.tsx";
import { type Stage, StateTop } from "../StateTop.tsx";
import { Streak } from "../Streak.tsx";
import { useMedia } from "../useMedia.ts";
import { WithProjection } from "../useProjection.tsx";

/** Warnings in view, the worst first; the rest wait behind one line. */
const SHOWN_ALERTS = 2;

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
const KIND_NAME = { card: "Fatura", bill: "Conta", income: "Entrada" } as const;

const Days = ({ days, today }: { days: readonly UpcomingDay[]; today: string }) => (
  <div className="days">
    {days.map((d) => (
      <section key={d.date} className="day" aria-label={relativeDay(d.date, today)}>
        <h3>
          {relativeDay(d.date, today)}
          {/* The day's total only adds up more than one line; with one, it repeated the row. */}
          {d.items.length > 1 && d.net !== 0 && (
            <>
              {" "}
              · {d.net > 0 ? "Entram" : "Saem"} {money(Math.abs(d.net))}
            </>
          )}
        </h3>
        <ul className="rows lead">
          {d.items.map((u) => {
            const Icon = KIND_ICON[u.kind];
            return (
              <li key={`${u.kind}-${u.description}-${u.amount}`}>
                <RowAvatar
                  card={u.kind === "card" ? u.description : null}
                  className={`avatar${u.kind === "income" ? " pos" : ""}`}
                >
                  {/* Money coming in keeps its arrow, whatever it is called. */}
                  {u.kind === "bill" ? (
                    <CategoryIcon text={u.description} fallback={<Icon />} />
                  ) : (
                    <Icon />
                  )}
                </RowAvatar>
                <span className="name">
                  <ItemName text={u.description || "Sem descrição"} />
                </span>
                <span className={`value${u.kind === "income" ? " pos" : ""}`}>
                  {signed(u.amount, u.kind === "income" ? "+" : "−")}
                </span>
                <span className="meta">{KIND_NAME[u.kind]}</span>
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

/** The run, once there is one: the counter stays in sight, its calendar a tap away. */
const showsStreak = (h: Habit | null | undefined): h is Habit =>
  h != null && (h.streak > 0 || h.atRisk === true);

/**
 * Where the keyboard goes when Mia's line or the payday's tip is set aside: the title of the panel that takes its place,
 * or the figure on top when nothing follows it, brought into view (WCAG 2.4.11).
 */
const afterGone = (line: Element | null) => {
  let next = line?.closest(".cell")?.nextElementSibling;
  while (next && !next.querySelector("h2")) next = next.nextElementSibling;
  const to = next?.querySelector<HTMLElement>("h2") ?? document.getElementById("h-dial");
  if (!to) return;
  if (!to.hasAttribute("tabindex")) to.tabIndex = -1;
  // Once the line is gone, so the page has settled where the title now is.
  requestAnimationFrame(() => to.focus());
};

/**
 * Hoje's answer while the sheet is first read (the head says so): its own rows (the title and how
 * much is used, the figure, the bar and its two ends), each a glass shape inside a line of the same
 * text, so the reading brings the words and numbers at the height they will take. On a desk the
 * same two columns as the answer (styles.css).
 */
const TopSkeleton = () => (
  <section className="today top-skeleton" aria-busy="true" aria-label="Lendo a planilha">
    <div className="today-answer" aria-hidden="true">
      <div className="today-head">
        <span className="title-shape">
          <i className="sk w-title" />
        </span>
        <i className="sk chip-shape" />
      </div>
      <span className="big-money">
        <span className="int">
          <i className="sk w-figure" />
        </span>
      </span>
    </div>
    <div className="today-bar" aria-hidden="true">
      <i className="sk bar-shape" />
      <p className="bar-ends">
        <i className="sk w-short" />
        <i className="sk w-short" />
      </p>
    </div>
  </section>
);

/**
 * Hoje's top with its head, then what follows it: the same element before the first reading and
 * after it, so the head (and the keyboard on it) stays in place while the colour and the numbers
 * land, as on Android.
 */
const HojeFrame = ({
  tone,
  said = "",
  stage,
  top,
  strip,
  children,
}: {
  tone: string;
  said?: string;
  stage: Stage;
  top: ReactNode;
  strip?: ReactNode;
  children: ReactNode;
}) => (
  <>
    <StateTop tone={tone} said={said} stage={stage} heightKey="neko.topHeight" strip={strip}>
      <Masthead screen="/" inTop />
      {top}
    </StateTop>
    {children}
  </>
);

/** One panel's shape while the sheet is first read; as many as the window has columns (styles.css). */
const PanelShape = () => (
  <div className="panel">
    <i className="line short" />
    {[0, 1, 2].map((n) => (
      <div key={n} className="sk-item">
        <i className="dot" />
        <i className="line" />
      </div>
    ))}
  </div>
);

const hojeLoading = (
  <HojeFrame tone="neutral" stage="reading" top={<TopSkeleton />}>
    <div className="skeleton board-shape" aria-hidden="true">
      <PanelShape />
      <PanelShape />
      <PanelShape />
    </div>
  </HojeFrame>
);

/**
 * Hoje answers the daily check-in: what still fits, Para lançar and the next 7 days, always there.
 * The rest shows only on the day it matters (Mia's line, a Conferência point, the payday's tip, the
 * warnings, the review of the Diário previsto), one tip at a time, each saying what and how much in
 * a line, with the why a tap away.
 */
export const Hoje = () => {
  // On a window this tall Mia's line fits in the top with Lançar still in sight, as on the board.
  const tall = useMedia("(min-height: 47.5rem)");
  const [tipGone, setTipGone] = useState(saveTipGone);
  const moment = useMoment();
  const momentLine = moment.waiting && (
    <MomentLine
      name={moment.waiting.name}
      onOpen={moment.show}
      onGone={(line) => {
        afterGone(line);
        moment.dismiss();
      }}
    />
  );
  return (
    <>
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
          const save = saveToday(p.saving, p.today);
          // The sheet's balance off from the bank's: Lançar a diferença is the next step, so launching
          // by hand stays quiet, as while items wait.
          const gap = saldoView(bank?.saldo)?.draft != null;
          // A visit that opens with items to launch keeps its first screen for them (latched).
          const busy = busyVisit((bank?.queue?.length ?? 0) > 0 || gap);
          const [shown, rest] = splitDays(groupUpcomingByDay(p.upcoming));
          const answer = cs && answerOf(cs);
          // Over the plan, the top already says the bill is high: no second notice.
          const alerts = (p.insights ?? []).filter(
            (i) => inHoje(i) && !(answer?.over && i.kind === "bill-above-average"),
          );
          // One box in the top at a time: its own (the days ahead, the cycle's end) or Mia's line. On a
          // short window with items to launch the line waits under Para lançar, so Lançar stays in sight.
          // The day's moment goes before it, under the head.
          const inTop =
            nota && cs && !(momentLine && tall) && !boxOf(cs, p.dailyForecast) && (tall || !busy);
          const line = nota && <MiaLine nota={nota} onGone={afterGone} />;
          return (
            <HojeFrame
              tone={answer?.tone ?? "neutral"}
              said={answer?.said ?? ""}
              stage="answer"
              strip={cs && <AnswerStrip cs={cs} />}
              top={
                <>
                  {tall && momentLine}
                  {cs ? (
                    <Answer
                      cs={cs}
                      daily={p.dailyForecast}
                      source={daily.source}
                      readAt={sheet.readAt}
                      stalled={bank?.stalled ?? []}
                      note={inTop && line}
                    />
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
                  )}
                </>
              }
            >
              <Board
                panels={{
                  moment: !tall && momentLine,
                  // What the daily watch found, or Mia's routine, when the top has no room for it: first
                  // under it, or under Para lançar on a visit that opens with items to launch.
                  nota: !inTop && !busy && line,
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
                  notaAfter: !inTop && busy && line,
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
                  save: save && tipGone !== save.date && (
                    <SaveTip
                      save={save}
                      step={saveStep(save, p.reserve)}
                      today={p.today}
                      writing={writing ?? false}
                      sheetUrl={todayUrl}
                      onGone={(tip) => {
                        keepSaveTipGone(save.date);
                        afterGone(tip);
                        setTipGone(save.date);
                      }}
                    />
                  ),
                  insights: alerts.length > 0 && <AlertList shown={SHOWN_ALERTS} items={alerts} />,
                  streak: showsStreak(habit) && <Streak habit={habit} />,
                  next: (
                    <section className="panel">
                      <div className="panel-head">
                        {/* Where the keyboard goes when the Diário previsto review leaves. */}
                        <h2 id="h-next" tabIndex={-1}>
                          Próximos 7 dias
                        </h2>
                        {p.upcoming.length > 0 && (
                          <span className="meta">
                            {p.upcoming.length === 1 ? "1 item" : `${p.upcoming.length} itens`}
                          </span>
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
                  ["moment", "nota", "queue", "notaAfter", "quick", "conference", "save"],
                  ["insights", "streak", "next", "previsto"],
                ]}
                three={[
                  ["moment", "nota", "queue", "notaAfter", "quick"],
                  ["conference", "save", "insights", "streak"],
                  ["next", "previsto"],
                ]}
              />
              <LaunchToast />
            </HojeFrame>
          );
        }}
      </WithProjection>
      {moment.story}
    </>
  );
};
