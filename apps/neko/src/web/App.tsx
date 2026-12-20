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
import { Fragment, lazy, Suspense, useEffect, useRef } from "react";
import type { UsageEvent } from "../shared/usage.ts";
import { api, used } from "./api.ts";
import { faturasSearch } from "./faturas/search.ts";
import { IconCard, IconHome, IconToday } from "./icons.tsx";
import { Masthead, TITLES } from "./Masthead.tsx";
import { MiaScreen, MiaTab } from "./Mia.tsx";
import { useValuesHidden } from "./privacy.ts";
import { syncPush } from "./Reminders.tsx";
import { reportError } from "./report.ts";
import { Hoje } from "./screens/Hoje.tsx";
import { ErrorBlock, Skeleton } from "./useProjection.tsx";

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

/** Which screen a path counts as in Ajustes › Uso do Neko. */
const SCREEN_USE: Record<string, UsageEvent> = {
  "/": "hoje",
  "/faturas": "faturas",
  "/mes": "mes",
  "/ajustes": "ajustes",
  "/mia": "mia",
};

/**
 * Keyboard shortcuts: a key presses whatever on screen declares it in aria-keyshortcuts (1 to 3
 * the tabs, 4 Ajustes from Hoje, R read again, L Lançar, arrows the month, M Mia, Esc out of her), so the hint and the action never drift.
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
  const at = document.activeElement;
  // A field takes the keyboard; anything else is pressed.
  if (target instanceof HTMLInputElement) target.focus();
  else target.click();
  // A tab pressed from a control of the screen: the control goes with the screen, so the keys
  // land on the next screen's name (as Ajustes' from the gear), not on the page.
  if (
    target.closest(".dock") &&
    at instanceof HTMLElement &&
    at !== document.body &&
    !at.closest(".dock")
  ) {
    // Watched for a moment: a key pressed again mid-way skips the first move, and the page may
    // drop the keys once more as the screen is drawn.
    let frames = 40;
    const land = () => {
      if (document.activeElement === document.body || document.activeElement === null)
        document.querySelector<HTMLElement>("main .masthead h1")?.focus({ preventScroll: true });
      if (frames-- > 0) requestAnimationFrame(land);
    };
    requestAnimationFrame(land);
  }
};

/**
 * In a very narrow window (a phone at 200% zoom) the bar with Mia over it takes a third of the
 * screen: it steps down while the page scrolls down and comes back as soon as it scrolls up, as
 * Material's bottom app bar and the browsers' own bars do. The keyboard on it brings it back too.
 */
const NARROW = "(max-width: 14.375rem)";
const useTuck = () => {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const dock = ref.current;
    if (!dock) return;
    const narrow = window.matchMedia(NARROW);
    let last = window.scrollY;
    const show = () => dock.removeAttribute("data-tucked");
    const onScroll = () => {
      const y = window.scrollY;
      if (!narrow.matches || y < last - 4 || y < 48) show();
      else if (y > last + 4 && !dock.contains(document.activeElement))
        dock.setAttribute("data-tucked", "");
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    dock.addEventListener("focusin", show);
    narrow.addEventListener("change", show);
    return () => {
      window.removeEventListener("scroll", onScroll);
      dock.removeEventListener("focusin", show);
      narrow.removeEventListener("change", show);
    };
  }, []);
  return ref;
};

/**
 * The tabs: a floating pill on a phone, the current one with its name and the others by their
 * icon (their names stay for screen readers and the title), and Mia's round button beside it
 * (Visor's and Pierre's bar). On a wide screen the same bar stands on the left as a rail.
 * Ajustes is not a tab: it opens from Hoje's top.
 */
const Tabs = ({ wide = false }: { wide?: boolean }) => {
  const tuck = useTuck();
  return (
    <nav ref={tuck} className={wide ? "dock wide-only" : "dock"} aria-label="Telas">
      <div className="dock-tabs">
        <Link to="/" activeOptions={{ exact: true }} aria-keyshortcuts="1" title="Hoje (1)">
          <IconHome />
          <span className="tab-name">Hoje</span>
        </Link>
        <Link to="/faturas" aria-keyshortcuts="2" title="Faturas (2)">
          <IconCard />
          <span className="tab-name">Faturas</span>
        </Link>
        <Link to="/mes" aria-keyshortcuts="3" title="Mês (3)">
          <IconToday />
          <span className="tab-name">Mês</span>
        </Link>
      </div>
      <MiaTab />
    </nav>
  );
};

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
  // The browser's tab, its history and a screen reader name the screen, not only the app.
  useEffect(() => {
    document.title = TITLES[path] ? `${TITLES[path]} · Neko` : "Neko";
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
  // Ajustes opens from Hoje's top as a page of its own, with the way back and no tabs on a phone.
  const pushed = path === "/ajustes";
  return (
    <>
      {/* The tabs come first, as they read on a wide screen: the rail before the page. A link
      seen only by the keyboard skips them, straight to the screen. */}
      <a className="skip" href="#tela">
        Pular para a tela
      </a>
      <Tabs wide={pushed} />
      <main id="tela" tabIndex={-1} className={pushed ? "page pushed" : "page"}>
        {/* Hoje draws its head inside its top, in the colour of the month's state (neutral while
        the sheet is first read, and over the error when nothing could be read). */}
        {path !== "/" && <Masthead />}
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

const TAB_ORDER = ["/", "/faturas", "/mes"];
router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation, pathChanged }) => {
  // Only a move you make slides (a tab, or a page of one, like a card's in Faturas): the app's first
  // screen and a jump within the same page (#h-queue) are simply there (styles.css runs the slide
  // only under data-nav).
  if (!fromLocation || (!pathChanged && fromLocation.searchStr === toLocation.searchStr)) {
    delete document.documentElement.dataset.nav;
    return;
  }
  // Ajustes, Mia's and Simular's screens sit past the tabs: opening one goes forward, leaving it goes back.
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
