import { useEffect, useRef, useState } from "react";

/** The part of the browser's speech recognition used here; TypeScript's DOM has none of it. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type Maker = new () => Recognition;
/** Why nothing was heard: the microphone is not allowed, or the browser's service did not answer. */
export type HearingFailed = "bloqueado" | "falhou";
/** Nothing was said, or the owner stopped: not a failure. */
const QUIET = new Set(["aborted", "no-speech"]);
const BLOCKED = new Set(["not-allowed", "service-not-allowed"]);
const maker = (): Maker | undefined => {
  const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/**
 * Speaking instead of typing, with the browser's own recognition: the words go to the field, to be
 * read before they are sent, after what was already typed. Null where the browser has none.
 */
export const useDictation = (typed: string, onWords: (words: string) => void) => {
  const [on, setOn] = useState(false);
  const [failed, setFailed] = useState<HearingFailed | null>(null);
  const current = useRef<Recognition | null>(null);
  const words = useRef(onWords);
  words.current = onWords;
  useEffect(() => () => current.current?.abort(), []);
  const Make = maker();
  if (!Make) return null;
  const toggle = () => {
    if (current.current) return current.current.stop();
    const r = new Make();
    r.lang = "pt-BR";
    r.interimResults = true;
    const start = typed.trim();
    r.onresult = (e) => {
      const said = Array.from(e.results).map((x) => x[0]?.transcript ?? "");
      words.current([start, said.join("").trim()].filter(Boolean).join(" "));
    };
    r.onend = () => {
      current.current = null;
      setOn(false);
    };
    r.onerror = ({ error }) => {
      if (!QUIET.has(error)) setFailed(BLOCKED.has(error) ? "bloqueado" : "falhou");
    };
    current.current = r;
    setFailed(null);
    setOn(true);
    r.start();
  };
  /** The question was sent, or the field cleared: what is still being heard is not for the next. */
  const drop = () => {
    setFailed(null);
    const r = current.current;
    if (!r) return;
    r.onresult = null;
    r.abort();
  };
  return { on, failed, toggle, drop };
};
