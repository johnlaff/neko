import type { QueryClient } from "@tanstack/react-query";
import { BUILD } from "./api.ts";

/** The service worker's copy of the last good answers: the same name as DATA in public/sw.js. */
const DATA_CACHE = "neko-data-v3";
/** Not the settings: the form in Ajustes starts from them and saves whole, so an old copy would undo newer ones. */
const WARM = ["me", "projection", "history"] as const;

/**
 * Opens the app on the last copy this device already has, so the first paint shows numbers
 * instead of a skeleton. The copies count as stale, so every screen still asks the network at
 * once and replaces them; logging out deletes the cache, so nothing is warmed after that.
 * Only a copy this same build asked for: an older one may lack a field these screens read, and a
 * screen that breaks on it never gets to ask for a new one.
 */
export const warmFromDevice = async (queryClient: QueryClient) => {
  if (!("caches" in globalThis)) return;
  try {
    const cache = await caches.open(DATA_CACHE);
    await Promise.all(
      WARM.map(async (key) => {
        const [kept] = await cache.keys(`/api/${key}`);
        if (kept?.headers.get("x-neko-build") !== BUILD) return;
        const hit = await cache.match(kept);
        if (!hit?.ok) return;
        queryClient.setQueryData([key], await hit.json(), { updatedAt: 0 });
      }),
    );
  } catch {
    // Storage blocked or a copy unreadable: start from the network as before.
  }
};
