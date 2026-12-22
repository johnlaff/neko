import { civilToday } from "../format.ts";

/**
 * When a moment may open by itself (specs/009-momentos): only on the first normal opening of the
 * day on this device, straight into Hoje, and only if nothing was pressed before the sheet was
 * read. Opened by a notification, a shortcut or a link, or already in use, Hoje offers it instead.
 */

const KEY = "neko.momentDay";
/** What a notification's tap adds to Hoje's address (public/sw.js). */
const NOTICE = "#aviso";

/** Since when this opening counts, or null once the chance is gone. */
let since: number | null = null;

const arrive = () => {
  since = null;
  const { pathname, search, hash } = window.location;
  if (hash === NOTICE) {
    window.history.replaceState(window.history.state, "", `${pathname}${search}`);
    return;
  }
  if (pathname !== "/" || search || hash) return;
  const day = civilToday();
  try {
    if (localStorage.getItem(KEY) === day) return;
    localStorage.setItem(KEY, day);
  } catch {
    // Private mode: nothing remembers the day, so nothing opens by itself.
    return;
  }
  since = Date.now();
};

const spend = () => {
  since = null;
};

/** Once, as the site loads (main.tsx). */
export const watchArrivals = () => {
  arrive();
  // An installed site left in the background opens again without loading.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") arrive();
  });
  // A notification brings the window to the front on its way to Hoje.
  window.addEventListener("hashchange", () => {
    if (window.location.hash === NOTICE) arrive();
  });
  for (const e of ["pointerdown", "keydown", "wheel", "touchmove"] as const)
    window.addEventListener(e, spend, { capture: true, passive: true });
};

/**
 * Whether the moment opens by itself on this reading, once: `readAt` is when the answer came, so a
 * copy kept from before the opening never decides.
 */
export const takeArrival = (readAt: number): boolean => {
  if (since === null || readAt < since) return false;
  since = null;
  return !document.querySelector("dialog[open]");
};
