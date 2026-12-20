import { useSyncExternalStore } from "react";

/** Per-device "hide values" switch, for showing the screen to someone else. */
const KEY = "neko.hideValues";

const read = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

let hidden = read();
const listeners = new Set<() => void>();

export const valuesHidden = () => hidden;

const FOCUSABLE = "a[href], button, input, select, textarea, summary, [tabindex]";

/**
 * The screen is drawn anew when values hide or show (Shell), and the control holding the keyboard
 * goes with it: the same control, by its place in the screen, takes it back once drawn. The head's
 * buttons land on their own first (Masthead).
 */
const keepFocus = () => {
  const main = document.querySelector("main");
  const at = document.activeElement;
  if (!main || !(at instanceof HTMLElement) || at === main || !main.contains(at)) return;
  const index = [...main.querySelectorAll(FOCUSABLE)].indexOf(at);
  if (index < 0) return;
  requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return;
    main.querySelectorAll<HTMLElement>(FOCUSABLE)[index]?.focus({ preventScroll: true });
  });
};

export const toggleValues = () => {
  keepFocus();
  hidden = !hidden;
  try {
    localStorage.setItem(KEY, hidden ? "1" : "0");
  } catch {
    // Private mode: the switch still works until the page closes.
  }
  for (const l of listeners) l();
};

export const useValuesHidden = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, valuesHidden);
