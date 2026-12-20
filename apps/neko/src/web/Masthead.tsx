import { Link, useCanGoBack, useRouter, useRouterState } from "@tanstack/react-router";
import { useLayoutEffect, useRef, useState } from "react";
import { ApiError, used } from "./api.ts";
import { readAtLabel } from "./format.ts";
import { IconChevronLeft, IconEye, IconEyeOff, IconSettings, IconSheetRefresh } from "./icons.tsx";
import { toggleValues, useValuesHidden } from "./privacy.ts";
import { useProjection } from "./useProjection.tsx";

export const TITLES: Record<string, string> = {
  "/": "Hoje",
  "/faturas": "Faturas",
  "/mes": "Mês",
  "/ajustes": "Ajustes",
  "/mia": "Mia",
  "/simular": "Simular",
};

/**
 * The screen's name, when the sheet was read and a way to read it again: the same head as the
 * Android app, on every screen. Hoje's sits inside its top, in the colour of the month's state,
 * with the way to Ajustes (no longer a tab); Ajustes has the way back. Mia is the round button
 * beside the tabs, not part of the head. In the top (inTop) the screen's name is for screen
 * readers only and the line of when the sheet was read leads the row, as on the approved canvas.
 */
/**
 * Where the keyboard goes when a head is drawn anew: a head that goes while holding the keyboard
 * (Hoje's top, drawn again when values hide or show; the error taking the top's place, and back)
 * hands it to the same button of the next. Ajustes opens from the gear (its title takes the focus)
 * and gives it back to the gear when left. Taken by the next head that draws itself; dropped soon
 * when none does, and later for a page that may still be loading.
 */
type Land = "eye" | "read" | "title" | "gear";
let land: Land | null = null;
let landTimer: ReturnType<typeof setTimeout> | undefined;
const landNext = (to: Land) => {
  land = to;
  clearTimeout(landTimer);
  landTimer = setTimeout(() => (land = null), to === "eye" ? 100 : 2000);
};

export const Masthead = ({ screen, inTop = false }: { screen?: string; inTop?: boolean }) => {
  const eye = useRef<HTMLButtonElement>(null);
  const read = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const gear = useRef<HTMLAnchorElement>(null);
  const q = useProjection();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const hidden = useValuesHidden();
  // Hoje names its own screen: while a tab change renders, its top never takes the next title.
  const current = useRouterState({ select: (s) => s.location.pathname });
  const path = screen ?? current;
  // Reads the app starts on its own (coming back to the tab, a stale screen) are silent: the
  // last reading stays and the time updates when the new one lands. Only a read the person asked
  // for shows progress, as in stale-while-revalidate apps.
  const [asked, setAsked] = useState(false);
  // The first reading is one too: the button turns and says so, as when asked.
  const reading = (asked && q.isFetching) || q.isPending;
  const warn = q.data?.offline === true || q.isError;
  useLayoutEffect(() => {
    const to = land && { eye, read, title, gear }[land].current;
    if (to) {
      land = null;
      to.focus();
    }
    // Run while this head is still on the page, before the next draws itself.
    return () => {
      const at = document.activeElement;
      const held = at === eye.current ? "eye" : at === read.current ? "read" : null;
      if (held) landNext(held);
    };
  }, []);
  // Leaving Ajustes by any way (Voltar, Esc, the browser's back), the keyboard lands on the gear.
  useLayoutEffect(() => (path === "/ajustes" ? () => landNext("gear") : undefined), [path]);
  const readAgain = () => {
    // Pressed while reading (the R key too): the read already under way answers it.
    if (reading) return;
    used("ler");
    setAsked(true);
    q.refetch().finally(() => setAsked(false));
  };
  return (
    <header className="masthead">
      {path === "/ajustes" && (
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
        <h1 ref={title} tabIndex={-1} className={inTop ? "sr-only" : undefined}>
          {TITLES[path] ?? "Neko"}
        </h1>
        {/* Before the first reading it already says the sheet is being read, so the line is in
        place and the reading only changes its words. */}
        <p className={warn ? "read warn" : "read"} role="status">
          {warn && !reading && <span className="read-dot" aria-hidden="true" />}
          {reading
            ? "Lendo a planilha…"
            : !q.data
              ? // Nothing read yet: the error under the head says why and how to try again.
                q.error instanceof ApiError
                ? "Falha ao ler"
                : "Sem conexão"
              : // The day stays whole and so does the time: a narrow head breaks before the day,
                // and with large text after its comma too. A read that failed keeps the last one
                // on screen and says so here, in the offline pattern.
                `${q.data.offline ? "Sem conexão · Lida" : q.isError ? "Falha ao ler · Lida" : "Planilha lida"} ${readAtLabel(q.data.sheet.readAt).replace(/(?<!,) /g, "\u00a0")}`}
        </p>
      </div>
      {/* The buttons keep together: where the line beside them has no room (a phone at 200%),
      they go under it as one row, not one by one. */}
      <div className="masthead-actions">
        <button
          ref={eye}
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
          ref={read}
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
          <span className="icon-label">Ler a planilha</span>
        </button>
        {path === "/" && (
          <Link
            ref={gear}
            to="/ajustes"
            onClick={() => landNext("title")}
            className="icon"
            aria-label="Ajustes"
            aria-keyshortcuts="4"
            title="Ajustes (4)"
          >
            <IconSettings />
            <span className="icon-label">Ajustes</span>
          </Link>
        )}
      </div>
    </header>
  );
};
