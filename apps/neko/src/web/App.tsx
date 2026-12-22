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
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { UsageEvent } from "../shared/usage.ts";
import { syncPush } from "./ajustes/push.ts";
import { type AjustesSearch, ajustesSearch } from "./ajustes/search.ts";
import { api, used } from "./api.ts";
import { BrandMark } from "./BrandMark.tsx";
import { type FaturasSearch, faturasPage, faturasSearch } from "./faturas/search.ts";
import { IconCard, IconHome, IconMonth } from "./icons.tsx";
import { inviteFromUrl } from "./invite.ts";
import { LoginGround } from "./LoginGround.tsx";
import { Masthead, TITLES } from "./Masthead.tsx";
import { MiaScreen, MiaTab } from "./Mia.tsx";
import { reportError } from "./report.ts";
import { Hoje } from "./screens/Hoje.tsx";
import { shortcutsOn } from "./shortcuts.ts";
import { keepSignedIn, wasSignedIn } from "./signedIn.ts";
import { ErrorBlock, Skeleton } from "./useProjection.tsx";

// Hoje is where the app opens; the other screens load on their own and are fetched while the
// phone is idle, so switching tabs never waits on the network.
const screens = {
  faturas: () => import("./screens/Faturas.tsx"),
  mes: () => import("./screens/Mes.tsx"),
  ajustes: () => import("./screens/Ajustes.tsx"),
  simular: () => import("./screens/Simular.tsx"),
  mia: () => import("./mia/pages.ts"),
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
 * the tabs, 4 Ajustes from Hoje, R read again, V hides the values, L Lançar, arrows the month, M Mia, Esc out of her), so the hint and the action never drift.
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
  // Turned off in Ajustes: one key alone presses nothing; Esc and the arrows still do. Nor on a
  // touch screen, where Ajustes does not offer to turn them off (WCAG 2.1.4).
  if (e.key.length === 1 && (!shortcutsOn() || matchMedia("(pointer: coarse)").matches)) return;
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const target = document.querySelector<HTMLElement>(`[aria-keyshortcuts="${CSS.escape(key)}"]`);
  // Only what is on screen answers: Mia's rail is hidden on a phone, and so are its digits.
  if (!target || target.getClientRects().length === 0) return;
  if (target instanceof HTMLButtonElement && target.disabled) return;
  e.preventDefault();
  // A field takes the keyboard; anything else is pressed.
  if (isTyping(target, "")) target.focus();
  else target.click();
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
          <IconMonth />
          <span className="tab-name">Mês</span>
        </Link>
      </div>
      <MiaTab />
    </nav>
  );
};

const Shell = () => {
  const path = useRouterState({ select: (s) => s.location.pathname });
  // A card's bill, a person: a page over Faturas, with a head of its own (faturas/search.ts). Read
  // from the screen on show, not from the address on its way: the two heads never stand together.
  const page = useRouterState({
    select: (s) => {
      const m = s.matches.at(-1);
      if (m?.routeId === "/ajustes") return (m.search as AjustesSearch).p ? "page" : null;
      const search: FaturasSearch = m?.routeId === "/faturas" ? m.search : {};
      return faturasPage(search) ? (search.revisar ? "review" : "page") : null;
    },
  });
  const over = page !== null;
  // The review is one decision after another: it has the whole screen, as on the approved canvas.
  const review = page === "review";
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
    // A page over a screen names itself (Masthead).
    if (!over) document.title = TITLES[path] ? `${TITLES[path]} · Neko` : "Neko";
  }, [path, over]);
  useEffect(() => {
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);
  // Mia's and Simular's screens are the whole page, with their own bar on top and no dock. On a
  // wide screen Mia keeps the rail, as chat apps keep their side menu: her answers send him to the
  // tabs, one click away. Simular stays a task of its own.
  const mia = path === "/mia" || path.startsWith("/mia/");
  if (mia || path === "/simular")
    return (
      <>
        {mia && <Tabs wide />}
        {/* Its own page: nothing of it is reused by the tabs' page, nor theirs by it. */}
        <main key="whole" className={mia ? "mia-page" : "sim-page"}>
          <Outlet />
        </main>
      </>
    );
  // Ajustes opens from Hoje's top as a page of its own, with the way back and no tabs on a phone.
  const pushed = path === "/ajustes" || review;
  return (
    <>
      {/* The tabs come first, as they read on a wide screen: the rail before the page. A link
      seen only by the keyboard skips them, straight to the screen. */}
      <a className="skip" href="#tela">
        Pular para a tela
      </a>
      <Tabs wide={pushed} />
      <main
        id="tela"
        tabIndex={-1}
        className={path === "/ajustes" ? "page pushed settings" : pushed ? "page pushed" : "page"}
      >
        {/* Hoje and Mês draw their heads inside their tops, in the colour of the month's state (neutral while
        the sheet is first read, and over the error when nothing could be read). */}
        {path !== "/" && path !== "/mes" && !over && <Masthead />}
        <Outlet />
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
    // ?m=2026-12 opens that month; ?cartao=, ?pessoa=, ?parcelas=true, ?assinaturas=true or ?revisar=true open a page over it.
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
    // ?p=cartoes opens that page of it (ajustes/search.ts), so a warning can point straight at it.
    validateSearch: ajustesSearch,
    component: lazyRouteComponent(screens.ajustes, "Ajustes"),
  }),
  miaRoute,
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/mia/conversas",
    component: lazyRouteComponent(screens.mia, "Talks"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/mia/lembrancas",
    component: lazyRouteComponent(screens.mia, "Memories"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/mia/sobre",
    component: lazyRouteComponent(screens.mia, "About"),
  }),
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
    // Mia's pages sit past her own screen.
    return i === -1 ? TAB_ORDER.length + (path.startsWith("/mia/") ? 1 : 0) : i;
  };
  const from = place(fromLocation.pathname);
  const to = place(toLocation.pathname);
  // A page of the same screen: back is a step back in the history.
  const back = pathChanged
    ? to < from
    : toLocation.state.__TSR_index < fromLocation.state.__TSR_index;
  document.documentElement.dataset.nav = back ? "back" : "forward";
});

/**
 * The keyboard follows the screen: a control that leaves with it hands the keys to the next one's
 * name, and out of Ajustes they go back to the gear that opened it. A press on the tabs, which stay,
 * keeps them there; Mia and Simular place them themselves.
 */
let left: string | null = null;
router.subscribe("onBeforeNavigate", ({ fromLocation, pathChanged }) => {
  // A key pressed again mid-way finds the keys already dropped: the first screen left still counts.
  // A sheet opened from the coloured top stands outside main (Answer.tsx) and leaves with it too.
  if (pathChanged && document.activeElement?.closest("main, dialog"))
    left ??= fromLocation?.pathname ?? "";
});
router.subscribe("onRendered", () => {
  const from = left;
  left = null;
  if (from === null || document.activeElement?.closest("main, nav")) return;
  const gear = document.querySelector<HTMLElement>('.masthead a[href="/ajustes"]');
  const to = from === "/ajustes" && gear?.getClientRects().length ? gear : null;
  (to ?? document.querySelector<HTMLElement>("main h1"))?.focus({ preventScroll: true });
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

/** The mark while the session is asked, on a device not known to be signed in; a long wait says so. */
const Opening = () => {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLate(true), 8000);
    return () => clearTimeout(t);
  }, []);
  return (
    <main className="opening" aria-label="Abrindo o Neko">
      <BrandMark />
      {/* The same words as the boot mark's (index.html), which this one follows. */}
      <p role="status">
        {late && (
          <>
            Está demorando.{" "}
            <button type="button" className="text-link" onClick={() => window.location.reload()}>
              Recarregar
            </button>
          </>
        )}
      </p>
    </main>
  );
};

/**
 * Who may see the app is the Worker's to say (`/api/me`). Until it answers, a device that was signed
 * in opens on its screen, tabs and reading already under way; any other keeps the opening's mark.
 */
export const App = () => {
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  // An invite in the address is for the login: it waits for the answer with the address untouched.
  const [was] = useState(() => wasSignedIn() && inviteFromUrl() === null);
  const answered = me.data && me.data.email !== null;
  useEffect(() => {
    if (answered !== undefined) keepSignedIn(answered);
  }, [answered]);
  if (answered ?? was) return <RouterProvider router={router} />;
  if (me.isPending) return <Opening />;
  return (
    <Suspense fallback={<LoginGround />}>
      {/* The login's button leaves with it: the keys go to the first screen's name (onRendered). */}
      <Login
        onEnter={() => {
          left = "login";
        }}
      />
    </Suspense>
  );
};
