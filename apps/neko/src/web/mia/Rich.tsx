import { Fragment, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Mia2Valor } from "../../shared/types.ts";
import { HIDDEN_MONEY, hideMoneyIn, hidePointsIn, monthName } from "../format.ts";
import { ScreenLink } from "../Mia.tsx";
import { paceCut, paceStep, WORD_FADE_MS } from "../miaPace.ts";
import { seenParts } from "./store.ts";

/** Values in reais keep their place but say nothing while values are hidden. */
const Value = ({
  texto,
  v,
  hidden,
  note,
}: {
  texto: string;
  v: Mia2Valor | undefined;
  hidden: boolean;
  /** The note under the text that says this value came from nowhere. */
  note?: string | undefined;
}) => {
  const shown = hidden ? HIDDEN_MONEY : texto;
  if (!v) return <span className="mia-value">{shown}</span>;
  const where =
    v.tela === "faturas"
      ? "ver faturas"
      : v.mes
        ? `ver ${monthName(Number(v.mes.slice(5, 7)))}`
        : "ver o mês";
  if (!v.conferido)
    return (
      <span className="mia-value unchecked" aria-describedby={note}>
        {shown}
      </span>
    );
  // Hoje is where she is opened from; a simulation is not kept anywhere to go back to.
  if (v.tela === "faturas" || v.tela === "mes")
    return (
      <ScreenLink
        v={{ tela: v.tela, mes: v.mes }}
        className="mia-value"
        title={`${shown} · ${where}`}
      >
        {shown}
      </ScreenLink>
    );
  return <span className="mia-value">{shown}</span>;
};

const NOT_CHECKED: Mia2Valor = { conferido: false };

/** Words of a piece of her text as it arrives, each keyed by where it starts in the line. */
const words = (s: string, from: number): ReactNode[] => {
  let at = from;
  return s.split(/(\s+)/).map((w) => {
    const k = at;
    at += w.length;
    return w === "" || /^\s+$/.test(w) ? (
      w
    ) : (
      <span key={`w${k}`} className="mia-w">
        {w}
      </span>
    );
  });
};

const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One line of her text: **bold**, and each R$ value as she wrote it, checked or not. */
const Inline = ({
  text,
  valores,
  hidden,
  note,
  stopped,
  fade,
}: {
  text: string;
  valores: Readonly<Record<string, Mia2Valor>> | null;
  hidden: boolean;
  note?: string | undefined;
  /** The text of an answer stopped before the check: its values carry the unchecked mark. */
  stopped: boolean;
  /** Still arriving: each word is its own piece, fading in as it comes. */
  fade: boolean;
}) => {
  const keys = Object.keys(valores ?? {}).sort((a, b) => b.length - a.length);
  // While the text is still coming, any amount is plain (and hidden when values are). Like the
  // checked keys, it takes no space before it, so a value keeps its place when it is checked.
  const money =
    keys.length > 0
      ? new RegExp(`(${keys.map(literal).join("|")})`, "g")
      : /((?:[−+-]\s?)?R\$\s?[−+-]?\s?[\d.,]*\d|\d(?:[\d.,]*\d)?[ \t\u00A0\u202F]+pontos?\b)/g;
  // A word keeps its place (its key) as more words come after it, so only new words fade in.
  let at = 0;
  const pieces = (s: string, bold: boolean, key: string): ReactNode[] =>
    s.split(money).map((piece, i) => {
      const k = `${key}-${i}`;
      const from = at;
      at += piece.length;
      // Around the checked values, any other amount hides too while values are hidden.
      const plain = hidden ? hideMoneyIn(piece) : piece;
      if (i % 2 === 0) return <Fragment key={k}>{fade ? words(plain, from) : plain}</Fragment>;
      const v = valores?.[piece] ?? (stopped ? NOT_CHECKED : undefined);
      const node = <Value key={k} texto={piece} v={v} hidden={hidden} note={note} />;
      const value = bold ? <strong key={k}>{node}</strong> : node;
      return fade ? (
        <span key={`v${from}`} className="mia-w">
          {value}
        </span>
      ) : (
        value
      );
    });
  return (
    <>
      {text.split(/\*\*(.+?)\*\*/g).flatMap((seg, i): ReactNode[] => {
        const key = `${i}`;
        return i % 2 === 1
          ? [<strong key={key}>{pieces(seg, false, key)}</strong>]
          : pieces(seg, false, key);
      })}
    </>
  );
};

/** Her text in short paragraphs and lists, nothing richer: no headings, no tables, no HTML. */
const Rich = ({
  texto,
  valores,
  hidden,
  note,
  stopped,
  fade,
}: {
  texto: string;
  valores: Readonly<Record<string, Mia2Valor>> | null;
  hidden: boolean;
  note?: string | undefined;
  stopped: boolean;
  fade: boolean;
}) => {
  const blocks: { list: boolean; lines: string[] }[] = [];
  // A bold still being written shows plain until it closes.
  const whole =
    (texto.match(/\*\*/g)?.length ?? 0) % 2 === 1 ? texto.replace(/\*\*(?!.*\*\*)/s, "") : texto;
  for (const raw of whole.split("\n")) {
    const line = raw.trim().replace(/^#+\s*/, "");
    const open = blocks.at(-1);
    if (!line) {
      if (open?.lines.length) blocks.push({ list: false, lines: [] });
      continue;
    }
    const item = /^([-•*]|\d+[.)])\s+/.exec(line);
    const text = item ? line.slice(item[0].length) : line;
    if (open && open.lines.length === 0) {
      open.list = Boolean(item);
      open.lines.push(text);
    } else if (open && open.list === Boolean(item)) open.lines.push(text);
    else blocks.push({ list: Boolean(item), lines: [text] });
  }
  return (
    <div className="mia-rich">
      {blocks
        .filter((b) => b.lines.length > 0)
        .map((b, i) =>
          b.list ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: blocks of one finished text, in order
            <ul key={i}>
              {b.lines.map((l, j) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: lines of one block, in order
                <li key={j}>
                  <Inline
                    text={l}
                    valores={valores}
                    hidden={hidden}
                    note={note}
                    stopped={stopped}
                    fade={fade}
                  />
                </li>
              ))}
            </ul>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: blocks of one finished text, in order
            <p key={i}>
              {b.lines.map((l, j) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: lines of one block, in order
                <Fragment key={j}>
                  {j > 0 && <br />}
                  <Inline
                    text={l}
                    valores={valores}
                    hidden={hidden}
                    note={note}
                    stopped={stopped}
                    fade={fade}
                  />
                </Fragment>
              ))}
            </p>
          ),
        )}
    </div>
  );
};

/** Her texts still showing word by word: what comes after an answer waits for them. */
export const moving = new Set<string>();
const movers = new Set<() => void>();
let moved = 0;
const move = (key: string, on: boolean) => {
  if (on === moving.has(key)) return;
  if (on) moving.add(key);
  else moving.delete(key);
  moved++;
  for (const f of movers) f();
};
/** Renders again whenever a text starts or stops moving; `moving` then says which. */
export const useMoving = () =>
  useSyncExternalStore(
    (f) => {
      movers.add(f);
      return () => movers.delete(f);
    },
    () => moved,
  );

/**
 * Her text at reading pace: as it arrives, whole words show at a steady flow and fade in
 * (miaPace.ts). `paced` false shows it all at once: an answer already read, a stopped one, or
 * when the system asks for less motion. `fading` stays on until the last word has faded in.
 */
const usePaced = (key: string, texto: string, done: boolean, paced: boolean) => {
  const [shown, setShown] = useState(paced ? 0 : texto.length);
  const [fading, setFading] = useState(paced);
  const pos = useRef(0);
  useEffect(() => {
    if (!paced) return setShown(texto.length);
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
      last = now;
      pos.current = paceStep(pos.current, texto.length, dt);
      setShown(paceCut(texto, pos.current, done));
      if (pos.current < texto.length) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [texto, done, paced]);
  const settled = !paced || (done && shown >= texto.length);
  useEffect(() => {
    if (!settled) {
      move(key, true);
      return setFading(true);
    }
    // What comes after (a chart, a note, the ways out) waits for the last word to fade in, so it
    // lands once, all together, and nothing moves under the thumb after.
    const timer = setTimeout(
      () => {
        if (paced) seenParts.add(key);
        setFading(false);
        move(key, false);
      },
      paced ? WORD_FADE_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [key, settled, paced]);
  useEffect(() => () => move(key, false), [key]);
  return { shown: paced ? shown : texto.length, fading: fading && paced };
};

export const lessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A mouse or a trackpad: no on-screen keyboard to open or to cover her answer. */
export const atDesk = () => window.matchMedia("(pointer: fine)").matches;

/** One text of hers, shown at reading pace; what goes under it waits until it is all there. */
export const PacedText = ({
  id,
  texto,
  done,
  paced,
  children,
  ...rich
}: {
  id: string;
  texto: string;
  done: boolean;
  paced: boolean;
  children: ReactNode;
} & Omit<Parameters<typeof Rich>[0], "texto" | "fade">) => {
  // Points say what they are after the number: hidden before the cut, so it never shows alone.
  const whole = rich.hidden ? hidePointsIn(texto) : texto;
  const { shown, fading } = usePaced(id, whole, done, paced);
  return (
    <>
      <Rich texto={whole.slice(0, shown)} fade={fading} {...rich} />
      {!fading && children}
    </>
  );
};
