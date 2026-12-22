import type { QueryClient } from "@tanstack/react-query";
import { api } from "./api.ts";
import { clearPhotos } from "./photos.ts";

/**
 * Whether this device was signed in the last time the Worker said so. With it the app opens on its
 * own screen (the tabs already work, the sheet's reading starts at once) instead of a blank wait
 * for the session's answer; a session that ended still drops to the login as soon as any call says
 * so. Nothing about who: only that somebody was.
 */
const KEY = "neko.in";

export const wasSignedIn = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

let ended = 0;

/** Asked when a save leaves: whether, once answered, the session that sent it is still this one. */
export const sameSession = () => {
  const at = ended;
  // The mark on the device too: another tab may have signed out.
  const was = wasSignedIn();
  return () => at === ended && was === wasSignedIn();
};

export const keepSignedIn = (on: boolean) => {
  // The people's photos live on this device only as long as the session does.
  if (!on) {
    ended++;
    clearPhotos();
  }
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: the next opening waits for the session's answer.
  }
};

/**
 * Out of this device. What was asked before is dropped: the app opens before the session's answer
 * (`wasSignedIn`), and one that left the server before the sign-out would bring the app back.
 */
export const signOut = async (queryClient: QueryClient) => {
  await api.logout();
  await queryClient.cancelQueries();
  queryClient.setQueryData(["me"], { email: null });
};
