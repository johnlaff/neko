import { useSyncExternalStore } from "react";
import { ApiError, api } from "../api.ts";
import { VOICE_FAILED, VOICE_REST } from "./text.ts";

/**
 * "Ouvir": one voice at a time, wherever it was pressed. An answer's audio comes from the Worker on
 * the first tap and stays for the next ones while the page is open.
 */

interface Player {
  readonly key: string | null;
  readonly state: "loading" | "playing" | "paused";
  /** Why the last press gave no sound, and on which button. */
  readonly error: { readonly key: string; readonly text: string } | null;
}
let player: Player = { key: null, state: "paused", error: null };
const listeners = new Set<() => void>();
const set = (next: Partial<Player>) => {
  player = { ...player, ...next };
  for (const l of listeners) l();
};
export const usePlayer = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => player,
  );

/** What is said: a file of the site, or an answer kept by the Worker. */
export type Voice = { readonly src: string } | { readonly sessao: string; readonly turno: number };
export const voiceKey = (v: Voice) => ("src" in v ? v.src : `${v.sessao}:${v.turno}`);

const urls = new Map<string, string>();
let audio: HTMLAudioElement | null = null;

const sourceOf = async (v: Voice) => {
  if ("src" in v) return v.src;
  const key = voiceKey(v);
  const known = urls.get(key);
  if (known) return known;
  const url = URL.createObjectURL(await api.hearAnswer(v.sessao, v.turno));
  urls.set(key, url);
  return url;
};

export const hush = () => {
  audio?.pause();
  audio = null;
  set({ key: null, state: "paused" });
};

export const listen = async (v: Voice) => {
  const key = voiceKey(v);
  if (player.key === key && audio) {
    if (player.state === "playing") return audio.pause();
    return void audio.play().catch(() => undefined);
  }
  if (player.key === key && player.state === "loading") return;
  hush();
  set({ key, state: "loading", error: null });
  try {
    const src = await sourceOf(v);
    // Another one was pressed, or the screen closed, while this one was coming.
    if (player.key !== key) return;
    const a = new Audio(src);
    audio = a;
    a.onplaying = () => audio === a && set({ state: "playing" });
    a.onpause = () => audio === a && set({ state: "paused" });
    a.onended = () => audio === a && hush();
    // The browser may want one more press when the sound took long to come.
    await a.play().catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === "NotAllowedError")) throw e;
      set({ state: "paused" });
    });
  } catch (e) {
    if (player.key !== key) return;
    hush();
    const capped = e instanceof ApiError && e.status === 429;
    set({ error: { key, text: capped ? VOICE_REST : VOICE_FAILED } });
  }
};
