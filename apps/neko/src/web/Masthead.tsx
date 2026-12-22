import { todayIn } from "@neko/engine";
import { Link, useCanGoBack, useRouter, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ApiError, used } from "./api.ts";
import { longDay, readAtLabel } from "./format.ts";
import { IconChevronLeft, IconEye, IconEyeOff, IconSettings, IconSheetRefresh } from "./icons.tsx";
import { toggleValues, useValuesHidden } from "./privacy.ts";
import { useProjection } from "./useProjection.tsx";

export const TITLES: Record<string, string> = {
  "/": "Hoje",
  "/faturas": "Faturas",
  "/mes": "Mês",
  "/ajustes": "Ajustes",
  "/mia": "Mia",
  "/mia/conversas": "Conversas",
  "/mia/lembrancas": "O que a Mia lembra",
  "/mia/sobre": "Antes de conversar com a Mia",
  "/simular": "Simular",
};

/** A reading this long says so, so the wait never looks like a stuck screen. */
const SLOW_MS = 8000;
const useSlow = (reading: boolean) => {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!reading) return;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [reading]);
  return slow;
};
/** Where the last reading of the sheet stands, and a way to read it again: what every head says. */
export const useSheetRead = () => {
  const q = useProjection();
  // Reads the app starts on its own (coming back to the tab, a stale screen) are silent: the
  // last reading stays and the time updates when the new one lands. Only a read the person asked
  // for shows progress, as in stale-while-revalidate apps.
  const [asked, setAsked] = useState(false);
  const [answered, setAnswered] = useState(false);
  // The first reading is one too: the button turns and says so, as when asked.
  const reading = (asked && q.isFetching) || q.isPending;
  const slow = useSlow(reading);
  const warn = q.data?.offline === true || q.isError;
  // This device's copy, shown until the first read of the visit lands: never read here, so no time.
  const kept = q.dataUpdatedAt === 0;
  // The day stays whole and so does the time: a narrow head breaks before the day, and with large
  // text after its comma too.
  const readAt = q.data && readAtLabel(q.data.sheet.readAt).replace(/(?<!,) /g, "\u00a0");
  const readAgain = () => {
    // Pressed while reading (the R key too): the read already under way answers it.
    if (reading) return;
    used("ler");
    setAsked(true);
    q.refetch().finally(() => {
      setAsked(false);
      setAnswered(true);
    });
  };
  const said = reading
    ? slow
      ? "Ainda lendo a planilha…"
      : "Lendo a planilha…"
    : !q.data
      ? // Nothing read yet: the error under the head says why and how to try again.
        q.error instanceof ApiError
        ? "Falha ao ler"
        : "Sem conexão"
      : // A read that failed keeps the last one on screen and says so here, in the offline pattern.
        `${q.data.offline ? "Sem conexão · Lida" : q.isError ? "Falha ao ler · Lida" : "Planilha lida"} ${readAt}`;
  return {
    data: q.data,
    reading,
    warn,
    readAt,
    readAgain,
    said,
    /** Nothing off and nothing just asked: a coloured top leaves the line to other words. */
    quiet: !reading && !warn && !answered && !kept && q.data !== undefined,
  };
};
type SheetRead = ReturnType<typeof useSheetRead>;

/** The values and read-again buttons, together, and what a screen adds after them. */
export const HeadActions = ({ read, children }: { read: SheetRead; children?: ReactNode }) => {
  const hidden = useValuesHidden();
  const { reading, readAgain } = read;
  return (
    <div className="masthead-actions">
      <button
        type="button"
        className="icon"
        onClick={toggleValues}
        // The word says what the press does, so it changes with the state (and the name a screen
        // reader reads stays the word on screen).
        aria-label={hidden ? "Mostrar valores" : "Esconder valores"}
        aria-keyshortcuts="V"
        title={`${hidden ? "Mostrar valores" : "Esconder valores"} (V)`}
      >
        {hidden ? <IconEyeOff /> : <IconEye />}
        <span className="icon-label">{hidden ? "Mostrar valores" : "Esconder valores"}</span>
      </button>
      <button
        type="button"
        className={`icon${reading ? " spinning" : ""}`}
        onClick={readAgain}
        // Not disabled: a disabled button drops the keyboard's focus mid-read.
        aria-disabled={reading || undefined}
        aria-label={reading ? "Lendo a planilha" : "Ler a planilha de novo"}
        aria-keyshortcuts="R"
        title="Ler a planilha de novo (R)"
      >
        <IconSheetRefresh />
        <span className="icon-label">{reading ? "Lendo a planilha" : "Ler a planilha"}</span>
      </button>
      {children}
    </div>
  );
};

/** A page over a screen (a card's bill in Faturas): its own name, and the way back. */
export interface Page {
  title: string;
  /** A line about it, where the screens say when the sheet was read. */
  sub?: string | undefined;
  /** At the end of the row: `1 de 5` in a review. */
  right?: ReactNode;
  onBack: () => void;
}

/**
 * The screen's name, when the sheet was read and a way to read it again: the same head as the
 * Android app, on every screen. Hoje's sits inside its top, in the colour of the month's state,
 * with the way to Ajustes (no longer a tab); Ajustes has the way back. Mia is the round button
 * beside the tabs, not part of the head. In the top (inTop) the screen's name is for screen
 * readers only and the day leads the row, as on the approved canvas: when the sheet was read is in
 * "Como é calculado", and takes the day's place when something is off, while this device's copy is
 * on screen (warm.ts), or right after a read the person asked for, so the press has its answer.
 * While the first reading is `opening` the screen the day is there too: the line under the bar says
 * what is happening (Hoje.tsx TopSkeleton).
 * A `page` over a screen puts its own name there, the keys on it as it opens; on a phone only the
 * values button stays beside it, and the line of the sheet only when a reading was asked for or failed.
 */
export const Masthead = ({
  screen,
  inTop = false,
  opening = false,
  page,
}: {
  screen?: string;
  inTop?: boolean;
  opening?: boolean;
  page?: Page;
}) => {
  const read = useSheetRead();
  const { reading, warn } = read;
  const router = useRouter();
  const canGoBack = useCanGoBack();
  // Hoje names its own screen: while a tab change renders, its top never takes the next title.
  const current = useRouterState({ select: (s) => s.location.pathname });
  const path = screen ?? current;
  const name = useRef<HTMLHeadingElement>(null);
  const title = page?.title;
  useEffect(() => {
    if (title === undefined) return;
    document.title = `${title} · Neko`;
    name.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <header className={page ? "masthead of-page" : "masthead"}>
      {page && (
        <button
          type="button"
          onClick={page.onBack}
          className="icon back"
          aria-label="Voltar"
          aria-keyshortcuts="Escape"
          title="Voltar (Esc)"
        >
          <IconChevronLeft />
        </button>
      )}
      {!page && path === "/ajustes" && (
        <Link
          to="/"
          replace
          // Back is a step back in history (Hoje's place and scroll come back with it); opened
          // straight from an address, it goes to Hoje.
          onClick={(e) => {
            // A modified click (a new tab or window) keeps the browser's own behaviour.
            if (!canGoBack || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
              return;
            e.preventDefault();
            router.history.back();
          }}
          className="icon back"
          aria-label="Voltar"
          aria-keyshortcuts="Escape"
          title="Voltar (Esc)"
        >
          <IconChevronLeft />
        </Link>
      )}
      <div className="masthead-title">
        <h1 ref={name} tabIndex={-1} className={inTop ? "sr-only" : undefined}>
          {title ?? TITLES[path] ?? "Neko"}
        </h1>
        {/* Before the first reading it already says the sheet is being read, so the line is in
        place and the reading only changes its words. */}
        <p className={warn ? "read warn" : "read"} role="status">
          {warn && !reading && <span className="read-dot" aria-hidden="true" />}
          {page && !reading && !warn ? (
            page.sub
          ) : opening ? (
            longDay(todayIn(new Date()))
          ) : inTop && read.quiet && read.data ? (
            <>
              {longDay(read.data.projection.today)}
              <span className="sr-only">. Planilha lida {read.readAt}</span>
            </>
          ) : (
            read.said
          )}
        </p>
      </div>
      {page?.right && <span className="masthead-right">{page.right}</span>}
      {/* The buttons keep together: where the line beside them has no room (a phone at 200%),
      they go under it as one row, not one by one. */}
      <HeadActions read={read}>
        {path === "/" && (
          <Link
            to="/ajustes"
            className="icon"
            aria-label="Ajustes"
            aria-keyshortcuts="4"
            title="Ajustes (4)"
          >
            <IconSettings />
            <span className="icon-label">Ajustes</span>
          </Link>
        )}
      </HeadActions>
    </header>
  );
};
