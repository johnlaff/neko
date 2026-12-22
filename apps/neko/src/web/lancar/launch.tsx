import type { Draft, LocalDate } from "@neko/engine";
import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ApiError, api, once, type ProjectionResponse, reasonOf } from "../api.ts";
import { maskMoney, notUndoneText, undoneText } from "../format.ts";
import { LAUNCH } from "../learn.ts";

/**
 * What every way of launching shares (specs/005-lancamentos, Fase 2): the request, what was already
 * answered on this device, and Desfazer. The screen sends drafts the Worker built; nothing here
 * decides a cell.
 */

/** How long Desfazer stays on screen after a launch. */
const UNDO_MS = 10_000;

/**
 * `ignored` brings back an item Ignorar took away; `entryId` undoes a launch of the queue item
 * `key`. `failed` is why the last Desfazer did not go through: it stays there to try again.
 * `undone` is what Desfazer left: `back` names the item it brought back, so the deck shows it again.
 */
type Toast = {
  readonly entryId: string | null;
  readonly text: string;
  readonly ignored?: string;
  readonly key?: string;
  readonly failed?: string | undefined;
  readonly undone?: true;
  readonly back?: string;
} | null;
let toast: Toast = null;
/** What waits for the toast on screen to go. */
let next: Toast = null;
const listeners = new Set<() => void>();
export const showToast = (t: Toast) => {
  toast = t ?? next;
  if (!t) next = null;
  for (const f of listeners) f();
};
export const useToast = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => toast,
  );

/**
 * What was answered (Lançar, Ignorar), by the reading of the sheet it was answered on. It stays out
 * of the queue until a newer reading says what became of it, on whatever tab that finds him: a read
 * that fails, or this device's copy, never offers again what was already written. Desfazer brings
 * it back at once.
 */
export const answers = new Map<string, string>();
export const answered = (queryClient: QueryClient, key: string) => {
  const on = queryClient.getQueryData<ProjectionResponse>(["projection"])?.sheet.readAt;
  if (on) answers.set(key, on);
};

/**
 * One request: the Worker writes only if each changed line still holds what Neko showed. `onFail`
 * hears of a refusal even when the form that asked is gone.
 */
export const useLaunch = (onFail?: (error: unknown) => void) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      draft,
      key,
      adjust,
    }: {
      draft: Draft;
      key?: string;
      /** An item only this device knows (the Saldo): it leaves the deck, the Worker is not told. */
      mark?: string;
      name?: string;
      /** Outro valor: the value typed for one bill of a card item (`QueueItemView.adjust`). */
      adjust?: { due: LocalDate; amount: number };
    }) => {
      const result = await once(`launch:${JSON.stringify({ draft, adjust })}`, (id) =>
        api.launch({ id, draft, ...(key ? { key } : {}), ...(adjust ? { adjust } : {}) }),
      );
      if (result.state !== "done")
        throw new ApiError(
          422,
          "write",
          result.error ?? "Não gravou. A planilha ficou como estava.",
        );
      return result;
    },
    // The toast names what was written, so Desfazer says what it undoes.
    onSuccess: (r, { key, mark = key, name }) => {
      if (mark) answered(queryClient, mark);
      showToast({
        entryId: r.entryId,
        text: name ? `Lançado: ${name}` : "Lançado na planilha",
        ...(mark ? { key: mark } : {}),
      });
      queryClient.invalidateQueries({ queryKey: ["projection"] });
    },
    onError: (e) => onFail?.(e),
  });
};

/** Desfazer, at the bottom of Hoje, for a few seconds after each launch. */
export const LaunchToast = () => {
  const t = useToast();
  const queryClient = useQueryClient();
  const undo = useMutation({
    mutationFn: async (t: NonNullable<Toast>) => {
      if (t.ignored) {
        await api.unignore(t.ignored);
        return true;
      }
      const entryId = t.entryId;
      return entryId
        ? (await once(`undo:${entryId}`, () => api.undoEntry(entryId))).state === "undone"
        : false;
    },
    onSuccess: (undone, t) => {
      const back = undone ? (t.ignored ?? t.key) : undefined;
      if (back) answers.delete(back);
      // Another launch came while this one was being undone: its Desfazer stays.
      if (toast === t)
        showToast({
          entryId: null,
          text: undone ? undoneText(t.text) : LAUNCH.undoThere,
          undone: true,
          ...(back ? { back } : {}),
        });
      queryClient.invalidateQueries({ queryKey: ["projection"] });
    },
    onError: (e, t) => {
      if (toast === t) return showToast({ ...t, failed: reasonOf(e) });
      // Another launch came while this one was being undone: its turn first, then this one says so.
      const late = { ...t, text: notUndoneText(t.text), failed: undefined };
      if (toast) next = late;
      else showToast(late);
    },
  });
  // Only for the toast it came from: the next launch's Desfazer is free to be pressed.
  const undoing = undo.isPending && undo.variables === t;
  // The clock stops while the pointer or the keyboard is on Desfazer, and starts over after.
  const [held, setHeld] = useState(false);
  // Desfazer that leaves with the focus or the pointer on it tells nobody: with nothing to press,
  // the notice is held no more, and the next one starts free.
  const canUndo = Boolean(t?.entryId || t?.ignored);
  useEffect(() => {
    if (!canUndo) setHeld(false);
  }, [canUndo]);
  useEffect(() => {
    if (!t || undoing || held) return;
    const timer = setTimeout(() => showToast(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [t, undoing, held]);
  if (!t) return null;
  return (
    <div
      className="toast"
      role="status"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>{t.failed ?? maskMoney(t.text)}</span>
      {canUndo && (
        <button
          type="button"
          className="ghost small"
          // Off by aria, so the keyboard stays on it to try again.
          aria-disabled={undoing || undefined}
          // Z reaches it from anywhere on the page, as in a mail app, before the toast goes.
          aria-keyshortcuts="Z"
          title="Desfazer (Z)"
          onClick={() => {
            if (!undoing) undo.mutate(t);
          }}
        >
          {undoing ? "Desfazendo…" : "Desfazer"}
        </button>
      )}
    </div>
  );
};
