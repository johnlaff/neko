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

export const keepSignedIn = (on: boolean) => {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: the next opening waits for the session's answer.
  }
};
