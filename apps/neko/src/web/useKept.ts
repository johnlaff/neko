import { useRouterState } from "@tanstack/react-router";
import { useState } from "react";

/** What was picked on each step of the history, gone when the site closes. */
const kept = new Map<string, unknown>();

/**
 * A choice on a page (a filter, whose parcels) that is still there on the way back to it: it belongs
 * to that step of the history, so the page opened again from a link starts over, as on Android.
 */
export const useKept = <T>(name: string, start: T): [T, (value: T) => void] => {
  const step = useRouterState({ select: (s) => s.location.state.__TSR_key });
  // The step the page opened on: a tab change draws this page once more under the next one's.
  const [id] = useState(`${step}|${name}`);
  const [value, setValue] = useState<T>(() => (kept.has(id) ? (kept.get(id) as T) : start));
  return [
    value,
    (next) => {
      kept.set(id, next);
      setValue(next);
    },
  ];
};
