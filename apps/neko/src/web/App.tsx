import { useQuery } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  lazyRouteComponent,
  Outlet,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { Fragment, lazy, Suspense, useEffect, useState } from "react";
import type { UsageEvent } from "../shared/usage.ts";
import { api, used } from "./api.ts";
import { faturasSearch } from "./faturas/search.ts";
import { readAtLabel } from "./format.ts";
import {
  IconCard,
  IconEye,
  IconEyeOff,
  IconMonth,
  IconSettings,
  IconSheetRefresh,
  IconToday,
} from "./icons.tsx";
import { MiaHead, MiaScreen, type MiaTopic } from "./Mia.tsx";
import { toggleValues, useValuesHidden } from "./privacy.ts";
import { syncPush } from "./Reminders.tsx";
import { reportError } from "./report.ts";
import { Hoje } from "./screens/Hoje.tsx";
import { ErrorBlock, Skeleton, useProjection } from "./useProjection.tsx";

// Hoje is where the app opens; the other screens load on their own and are fetched while the
// phone is idle, so switching tabs never waits on the network.
const screens = {
  faturas: () => import("./screens/Faturas.tsx"),
  mes: () => import("./screens/Mes.tsx"),
  ajustes: () => import("./screens/Ajustes.tsx"),
  simular: () => import("./screens/Simular.tsx"),
};
const prefetchScreens = () => {
  const run = () => {
    for (const load of Object.values(screens)) load().catch(() => {});
  };
  if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 3000 });
  else setTimeout(run, 1500);
};

// Signing in happens once per device, so its WebAuthn code loads only when the login shows.
const Login = lazy(() => import("./Login.tsx").then((m) => ({ default: m.Login })));

/** The tabs Mia can be asked about from the head, and what she is asked about there. */
const MIA_TOPIC: Record<string, MiaTopic> = {
  "/": "hoje",
  "/faturas": "faturas",
  "/mes": "mes",
  // Ajustes has no numbers of its own: she starts with Hoje's, and the head stays the same on every tab.
  "/ajustes": "hoje",
};

/** Which screen a path counts as in Ajustes › Uso do Neko. */
const SCREEN_USE: Record<string, UsageEvent> = {
  "/": "hoje",
  "/faturas": "faturas",
  "/mes": "mes",
  "/ajustes": "ajustes",
  "/mia": "mia",
};

const TITLES: Record<string, string> = {
  "/": "Hoje",
  "/faturas": "Faturas",
  "/mes": "Mês",
  "/ajustes": "Ajustes",
};

/**
 * Keyboard shortcuts: a key presses whatever on screen declares it in aria-keyshortcuts (1 to 4
 * the tabs, R read again, L Lançar, arrows the month, M Mia, Esc out of her), so the hint and the action never drift.
 * Never while typing in a field or with a dialog open.
 */
/** A chip (radio or checkbox) only takes arrows and space: a letter or a digit is a shortcut there. */
const isTyping = (t: EventTarget | null, key: string) => {
  if (!(t instanceof HTMLElement)) return false;
  if (t instanceof HTMLInputElement && ["radio", "checkbox"].includes(t.type))
    return key.length !== 1 || key === " ";
  return t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName);
};
const onShortcut = (e: KeyboardEvent) => {
  // A widget that used the key itself (the Mês calendar's arrows) keeps it.
  if (
    e.defaultPrevented ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.repeat ||
    isTyping(e.target, e.key)
  )
    return;
  if (document.querySelector("dialog[open]")) return;
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const target = document.querySelector<HTMLElement>(`[aria-keyshortcuts="${CSS.escape(key)}"]`);
  // Only what is on screen answers: Mia's rail is hidden on a phone, and so are its digits.
  if (!target || target.getClientRects().length === 0) return;
  if (target instanceof HTMLButtonElement && target.disabled) return;
  e.preventDefault();
  // A field takes the keyboard; anything else is pressed.
  if (target instanceof HTMLInputElement) target.focus();
  else target.click();
};

/**
 * The screen's name, when the sheet was read and a way to read it again: the same head as the
 * Android app, on every screen. The brand lives in the icon and the tab, not over every screen.
 */
const Masthead = () => {
  const q = useProjection();
  const hidden = useValuesHidden();
  const path = useRouterState({ select: (s) => s.location.pathname });
  // Reads the app starts on its own (coming back to the tab, a stale screen) are silent: the
  // last reading stays and the time updates when the new one lands. Only a read the person asked
  // for shows progress, as in stale-while-revalidate apps.
  const [asked, setAsked] = useState(false);
  const reading = asked && q.isFetching;
  const readAgain = () => {
    used("ler");
    setAsked(true);
    q.refetch().finally(() => setAsked(false));
  };
  return (
    <header className="masthead">
      <div className="masthead-title">
        <h1>{TITLES[path] ?? "Neko"}</h1>
        {q.data && (
          <p className={q.data.offline ? "read warn" : "read"} role="status">
            {q.data.offline && <span className="read-dot" aria-hidden="true" />}
            {reading
              ? "Lendo a planilha…"
              : `${q.data.offline ? "Sem conexão · Lida" : "Planilha lida"} ${readAtLabel(q.data.sheet.readAt)}`}
          </p>
        )}
      </div>
      {MIA_TOPIC[path] && <MiaHead topic={MIA_TOPIC[path]} />}
      <button
        type="button"
        className="icon"
        onClick={toggleValues}
        // The word says what the press does, so it changes with the state (and the name a screen
        // reader reads stays the word on screen).
        aria-label={hidden ? "Mostrar valores" : "Esconder valores"}
        title={hidden ? "Mostrar valores" : "Esconder valores"}
      >
        {hidden ? <IconEyeOff /> : <IconEye />}
        <span className="icon-label">{hidden ? "Mostrar valores" : "Esconder valores"}</span>
      </button>
      <button
        type="button"
        className={`icon${reading ? " spinning" : ""}`}
        onClick={readAgain}
        disabled={reading}
        aria-label={reading ? "Lendo a planilha" : "Ler a planilha de novo"}
        aria-keyshortcuts="R"
        title="Ler a planilha de novo (R)"
      >
        <IconSheetRefresh />
        <span className="icon-label">Ler a planilha</span>
      </button>
    </header>
  );
};

/** The four tabs: a dock under the page on a phone, a rail beside it on a wide screen. */
const Tabs = ({ wide = false }: { wide?: boolean }) => (
  <nav className={wide ? "dock wide-only" : "dock"} aria-label="Telas">
    <Link to="/" activeOptions={{ exact: true }} aria-keyshortcuts="1" title="Hoje (1)">
      <IconToday />
      Hoje
    </Link>
    <Link to="/faturas" aria-keyshortcuts="2" title="Faturas (2)">
      <IconCard />
      Faturas
    </Link>
    <Link to="/mes" aria-keyshortcuts="3" title="Mês (3)">
      <IconMonth />
      Mês
    </Link>
    <Link to="/ajustes" aria-keyshortcuts="4" title="Ajustes (4)">
      <IconSettings />
      Ajustes
    </Link>
  </nav>
);

const Shell = () => {
  // Amounts are formatted while rendering, so the screen remounts when values hide or show.
  const hidden = useValuesHidden();
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(prefetchScreens, []);
  useEffect(syncPush, []);
  // Each screen shown counts once, and again when Neko comes back to the front, as on Android.
  useEffect(() => {
    const screen = SCREEN_USE[path];
    if (!screen) return;
    used(screen);
    const back = () => document.visibilityState === "visible" && used(screen);
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [path]);
  useEffect(() => {
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);
  // Mia's and Simular's screens are the whole page, with their own bar on top and no dock. On a
  // wide screen Mia keeps the rail, as chat apps keep their side menu: her answers send him to the
  // tabs, one click away. Simular stays a task of its own.
  if (path === "/mia" || path === "/simular")
    return (
      <>
        {path === "/mia" && <Tabs wide />}
        {/* Its own page: nothing of it is reused by the tabs' page, nor theirs by it. */}
        <main key="whole" className={path === "/mia" ? "mia-page" : "sim-page"}>
          <Fragment key={hidden ? "hidden" : "shown"}>
            <Outlet />
          </Fragment>
        </main>
      </>
    );
  return (
    <>
      {/* The tabs come first, as they read on a wide screen: the rail before the page. */}
      <Tabs />
      <main className="page">
        <Masthead />
        <Fragment key={hidden ? "hidden" : "shown"}>
          <Outlet />
        </Fragment>
      </main>
    </>
  );
};

const rootRoute = createRootRoute({ component: Shell });
const miaRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mia",
  // ?de=faturas opens her with questions about the screen she was asked from.
  validateSearch: (s: Record<string, unknown>): { de?: "faturas" | "mes" } =>
    s.de === "faturas" || s.de === "mes" ? { de: s.de } : {},
  component: () => <MiaScreen topic={miaRoute.useSearch().de} />,
});
const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: "/", component: Hoje }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/faturas",
    // ?m=2026-12 opens that month; ?cartao=, ?pessoa=, ?revisar=true or ?parcelas=true open a page over it.
    validateSearch: faturasSearch,
    component: lazyRouteComponent(screens.faturas, "Faturas"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/mes",
    // ?m=2026-11 opens that month, so a warning can point straight at it.
    validateSearch: (s: Record<string, unknown>): { m?: string } =>
      typeof s.m === "string" && /^\d{4}-\d{2}$/.test(s.m) ? { m: s.m } : {},
    component: lazyRouteComponent(screens.mes, "Mes"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/ajustes",
    component: lazyRouteComponent(screens.ajustes, "Ajustes"),
  }),
  miaRoute,
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/simular",
    component: lazyRouteComponent(screens.simular, "Simular"),
  }),
]);
// A screen that breaks says so in the app's words and offers a way out, not a stack trace.
function ScreenError({ error, reset }: { error: unknown; reset: () => void }) {
  useEffect(() => reportError(error), [error]);
  return (
    <ErrorBlock
      title="Esta tela travou"
      text="A planilha não foi alterada. Recarregar costuma resolver."
      retry={() => {
        reset();
        window.location.reload();
      }}
    />
  );
}

const router = createRouter({
  routeTree,
  defaultPendingComponent: Skeleton,
  defaultErrorComponent: ScreenError,
  // Tabs slide toward where they sit in the dock; browsers without View Transitions just swap.
  defaultViewTransition: true,
  // Back from Mia (or any screen) finds Hoje where it was left.
  scrollRestoration: true,
});

// A second tap mid-slide skips the first transition (Chrome), and Firefox skips one that starts
// while the tab is hidden; the router leaves that rejection unhandled. Nothing went wrong: the new
// screen shows.
window.addEventListener("unhandledrejection", (e) => {
  if (e.reason instanceof DOMException && /transition/i.test(e.reason.message)) e.preventDefault();
});

const TAB_ORDER = ["/", "/faturas", "/mes", "/ajustes"];
router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation, pathChanged }) => {
  // Only a move you make slides (a tab, or a page of one, like a card's in Faturas): the app's first
  // screen and a jump within the same page (#h-queue) are simply there (styles.css runs the slide
  // only under data-nav).
  if (!fromLocation || (!pathChanged && fromLocation.searchStr === toLocation.searchStr)) {
    delete document.documentElement.dataset.nav;
    return;
  }
  // Mia's and Simular's screens sit past the tabs: opening one goes forward, leaving it goes back.
  const place = (path: string) => {
    const i = TAB_ORDER.indexOf(path);
    return i === -1 ? TAB_ORDER.length : i;
  };
  const from = place(fromLocation.pathname);
  const to = place(toLocation.pathname);
  document.documentElement.dataset.nav = to >= from ? "forward" : "back";
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export const App = () => {
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  if (me.isPending)
    return (
      <main className="page">
        <Skeleton />
      </main>
    );
  if (!me.data?.email)
    return (
      <Suspense fallback={<main className="center login" />}>
        <Login />
      </Suspense>
    );
  return <RouterProvider router={router} />;
};
