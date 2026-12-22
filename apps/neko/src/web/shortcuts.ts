import { useSyncExternalStore } from "react";

/**
 * Whether one key alone presses something (App.tsx), on this device. Off, someone who speaks to the
 * computer or brushes the keys sets nothing off (WCAG 2.1.4); Esc and the arrows still work.
 */
const KEY = "neko.noShortcuts";

const read = () => {
  try {
    return localStorage.getItem(KEY) !== "1";
  } catch {
    return true;
  }
};

let on = read();
const listeners = new Set<() => void>();

export const shortcutsOn = () => on;

export const setShortcuts = (next: boolean) => {
  on = next;
  try {
    if (next) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "1");
  } catch {
    // Private mode: the choice holds until the page closes.
  }
  for (const l of listeners) l();
};

export const useShortcuts = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, shortcutsOn);
