import { useId, useRef, useState } from "react";
import { MIA2_REASONS } from "../../shared/types.ts";
import { civilToday, momentOf } from "../format.ts";
import {
  IconChevron,
  IconPause,
  IconPlay,
  IconTable,
  IconThumbDown,
  IconThumbUp,
} from "../icons.tsx";
import { ScreenLink } from "../Mia.tsx";
import { waysOut } from "./Answer.tsx";
import { rate, type Turn } from "./store.ts";
import {
  clock,
  RATE_ASK,
  RATE_BAD,
  RATE_GOOD,
  RATE_NOTE,
  RATE_REASON,
  RATE_THANKS,
  readTitle,
  sourceLine,
} from "./text.ts";
import { listen, usePlayer, type Voice, voiceKey } from "./voice.ts";

/** What comes under an answer: her voice, the ways out, what she read and what the owner thought. */

/** "Ouvir · 0:11", one press to hear, another to pause. */
export const Listen = ({ voice, seconds }: { voice: Voice; seconds: number }) => {
  const player = usePlayer();
  const key = voiceKey(voice);
  const mine = player.key === key;
  const loading = mine && player.state === "loading";
  const playing = mine && player.state === "playing";
  return (
    <>
      <button
        type="button"
        className="mia-listen"
        aria-busy={loading || undefined}
        onClick={() => void listen(voice)}
      >
        <span className="mia-listen-sign" aria-hidden="true">
          {loading ? <span className="q-spinner" /> : playing ? <IconPause /> : <IconPlay />}
        </span>
        <span>{playing ? "Pausar" : "Ouvir"}</span>
        <span className="mia-listen-time" aria-hidden="true">
          {` · ${clock(seconds)}`}
        </span>
      </button>
      {player.error?.key === key && (
        <p className="mia-note" role="alert">
          {player.error.text}
        </p>
      )}
    </>
  );
};

/** "Leu Faturas, Parcelas e Bancos", each with when it was read, and Gostei / Não gostei. */
const ReadAndRate = ({ t }: { t: Turn }) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState("");
  const down = useRef<HTMLButtonElement>(null);
  const read = t.fontes.length > 0;
  const kept = t.turno !== undefined;
  const send = async (...to: [boa: boolean | null, motivo?: (typeof MIA2_REASONS)[number]]) => {
    setSaid("");
    const ok = await rate(t, ...to);
    if (!ok) setSaid("Não salvou. Tente de novo.");
    else if (to[1]) setSaid(RATE_THANKS);
  };
  if (!read && !kept) return null;
  const today = civilToday();
  return (
    <>
      <div className="mia-read">
        {read && (
          <button
            type="button"
            className="mia-read-open"
            aria-expanded={open}
            aria-controls={`${id}-read`}
            onClick={() => setOpen(!open)}
          >
            <IconTable />
            <span>{readTitle(t.fontes)}</span>
            <IconChevron />
          </button>
        )}
        {kept && (
          <span className="mia-rate">
            <button
              type="button"
              className="icon"
              aria-label={RATE_GOOD}
              title={RATE_GOOD}
              aria-pressed={t.nota?.boa === true}
              onClick={() => {
                setAsking(false);
                void send(t.nota?.boa === true ? null : true);
              }}
            >
              <IconThumbUp />
            </button>
            <button
              ref={down}
              type="button"
              className="icon"
              aria-label={RATE_BAD}
              title={RATE_BAD}
              aria-pressed={t.nota?.boa === false}
              onClick={() => {
                const back = t.nota?.boa === false;
                setAsking(!back);
                void send(back ? null : false);
              }}
            >
              <IconThumbDown />
            </button>
          </span>
        )}
      </div>
      {read && (
        <dl className="mia-read-list" id={`${id}-read`} hidden={!open}>
          {t.fontes.map((f) => {
            const line = sourceLine(f, momentOf(f.lida), today);
            return (
              <div key={f.nome}>
                <dt>{f.nome}</dt>
                {line && <dd>{line}</dd>}
              </div>
            );
          })}
        </dl>
      )}
      {asking && t.nota?.boa === false && (
        <fieldset className="panel mia-why">
          <legend className="sr-only">{RATE_ASK}</legend>
          <p className="mia-why-ask" aria-hidden="true">
            {RATE_ASK}
          </p>
          <div className="mia-chips">
            {MIA2_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                className="chip-button"
                onClick={() => {
                  setAsking(false);
                  down.current?.focus();
                  void send(false, r);
                }}
              >
                {RATE_REASON[r]}
              </button>
            ))}
          </div>
          <p className="mia-note">{RATE_NOTE}</p>
        </fieldset>
      )}
      <p className="mia-status" role="status">
        {said}
      </p>
    </>
  );
};

/** "Ver em tabela": the numbers of a chart, opened over it. */
export const TableWay = ({
  id,
  open,
  onTable,
}: {
  id: string;
  open: boolean;
  onTable: () => void;
}) => (
  <button
    type="button"
    className="mia-way"
    aria-expanded={open}
    aria-controls={id}
    onClick={onTable}
  >
    Ver em tabela
    <IconChevron />
  </button>
);

export const Foot = ({
  t,
  sessao,
  newest,
  voice,
  tableId,
  table,
  onTable,
}: {
  t: Turn;
  sessao: string | null;
  newest: boolean;
  /** Her voice is on, and nothing on screen is hidden. */
  voice: boolean;
  tableId: string;
  table: boolean;
  onTable: () => void;
}) => {
  const ways = newest ? waysOut(t) : [];
  const hear =
    voice && sessao && t.turno !== undefined && t.segundos
      ? { voice: { sessao, turno: t.turno }, seconds: t.segundos }
      : null;
  const charts = t.parts.some((p) => p.t === "grafico");
  return (
    <div className="mia-foot">
      {(hear || charts || ways.length > 0) && (
        <div className="mia-ways">
          {hear && <Listen {...hear} />}
          {charts && <TableWay id={tableId} open={table} onTable={onTable} />}
          {ways.map((w) => (
            <ScreenLink key={w.key} v={w} className="mia-way">
              {w.label}
              <IconChevron />
            </ScreenLink>
          ))}
        </div>
      )}
      <ReadAndRate t={t} />
    </div>
  );
};
