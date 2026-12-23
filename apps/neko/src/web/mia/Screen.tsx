import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api, type ProjectionResponse } from "../api.ts";
import { BrandMark } from "../BrandMark.tsx";
import { StatementStatus, useReadStatement } from "../faturas/Statement.tsx";
import { maskMia, shortDate } from "../format.ts";
import {
  IconBag,
  IconBars,
  IconCard,
  IconCheck,
  IconImage,
  IconPlus,
  IconRefresh,
  IconTalks,
  IconTarget,
} from "../icons.tsx";
import { LaunchToast } from "../lancar/launch.tsx";
import {
  type MiaTopic,
  miaWaiting,
  refocusOpener,
  useKeyboardResizes,
  useMiaStatus,
  useSeconds,
} from "../Mia.tsx";
import { noteSeen, takeQueued } from "../MiaLine.tsx";
import { useValuesHidden } from "../privacy.ts";
import { About } from "./About.tsx";
import { Answer, lastPurchase, verdictIn } from "./Answer.tsx";
import { Composer } from "./Composer.tsx";
import { Foot, Listen, TableWay } from "./Foot.tsx";
import { MiaHead, useBack } from "./Head.tsx";
import { photoUrl } from "./photo.ts";
import { atDesk, lessMotion, moving, useMoving } from "./Rich.tsx";
import {
  ask,
  canRetry,
  currentChat,
  type End,
  restart,
  retry,
  type Step,
  stop,
  type Turn,
  takeRoutine,
  useChat,
} from "./store.ts";
import {
  ATTACH,
  ENDED,
  FILLS,
  fillOf,
  HELD,
  HELLO,
  HELLO_LINE,
  HELLO_SECONDS,
  hintFor,
  MIA_ROLE,
  nextQuestions,
  notAsked,
  onlyStem,
  PHOTO_GONE,
  purchaseLabel,
  questionKind,
  RESTING,
  starters,
  TALKS,
  VERDICT,
} from "./text.ts";
import { hush } from "./voice.ts";

const KIND = {
  teto: <IconTarget />,
  compra: <IconBag />,
  meses: <IconBars />,
  fatura: <IconCard />,
} as const;

/** Before the first question: who she is, in her own voice, and four questions to start with. */
const Hello = ({
  topic,
  away,
  asking,
  pick,
}: {
  topic: MiaTopic;
  /** Out of sight while a question is typed, so a tap never loses it; they keep their room. */
  away: boolean;
  /** False while she rests: nothing to ask. */
  asking: boolean;
  pick: (q: string) => void;
}) => (
  <div className="mia-empty">
    <BrandMark width={64} className="mia-mark" />
    <h2>{HELLO}</h2>
    <p className="muted">{HELLO_LINE}</p>
    <div className="mia-hello-voice">
      <Listen voice={{ src: "/mia-oi.mp3" }} seconds={HELLO_SECONDS} />
    </div>
    {asking && (
      <div className={away ? "mia-starters away" : "mia-starters"}>
        {starters(topic).map((q) => (
          <button
            key={q}
            type="button"
            className="mia-card"
            onClick={() => pick(q)}
            aria-describedby={q in FILLS ? "mia-fill-chip" : undefined}
          >
            <span className="mia-card-icon" aria-hidden="true">
              {KIND[questionKind(q)]}
            </span>
            {q}
          </button>
        ))}
      </div>
    )}
  </div>
);

/**
 * Reached with Tab, a chip half in the row's fade slides into full view. Only its row moves:
 * scrollIntoView would also scroll the page, which keeps fields clear of the dock.
 */
const revealChip = (chip: HTMLElement) => {
  const row = chip.parentElement;
  if (!row) return;
  const c = chip.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  const fade = r.width * 0.15;
  if (c.right > r.right - fade) row.scrollLeft += c.right - r.right + fade;
  else if (c.left < r.left) row.scrollLeft -= r.left - c.left + 4;
};

/** What she is doing, with what she already read under it, until her answer starts. */
const Working = ({ label, steps }: { label: string; steps: readonly Step[] }) => (
  <>
    <div className="mia-wait">
      {label && (
        <span className="mia-avatar small" aria-hidden="true">
          <BrandMark width={22} className="mia-mark" />
        </span>
      )}
      <p className="mia-doing" aria-live="polite">
        {label}
      </p>
      <span className="mia-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </div>
    {label && steps.length > 0 && (
      <ul className="mia-steps">
        {steps.map((s) => (
          <li key={s.nome} data-done={s.done || undefined}>
            {s.done ? <IconCheck /> : <span className="mia-step-ring" aria-hidden="true" />}
            {s.nome}
            {s.done && <span className="sr-only">, lido</span>}
          </li>
        ))}
      </ul>
    )}
  </>
);

/** How an answer that did not simply end ended, and the way on. */
const Ended = ({
  t,
  end,
  act,
}: {
  t: Turn;
  end: Exclude<End, null | "descansa">;
  /** Null on an older turn: the conversation went on. */
  act: (() => void) | null;
}) => {
  const words = ENDED[end];
  const again = end === "cheia" || end === "lembrancas" || canRetry(t);
  const line = again ? words.line : PHOTO_GONE;
  return (
    <div className="panel mia-ended">
      <span className="mia-ended-icon" data-quiet={end === "parou" || undefined} aria-hidden="true">
        <IconRefresh />
      </span>
      <div>
        <p className="mia-ended-title" role="status">
          {words.title}
        </p>
        {line && <p className="mia-ended-line">{line}</p>}
        {act && again && (
          <button type="button" className="soft" onClick={act}>
            {words.again}
          </button>
        )}
      </div>
    </div>
  );
};

/** What the owner sent, at the right: the picture, then the words. */
const Asked = ({ t, hidden }: { t: Turn; hidden: boolean }) => {
  if (t.rotina)
    return (
      <p className={`mia-pill mia-routine ${t.tom === "neg" ? "neg" : "pos"}`}>
        {maskMia(t.pergunta)}
      </p>
    );
  return (
    <>
      {typeof t.foto === "string" && !hidden ? (
        <img className="mia-photo" src={photoUrl(t.foto)} alt={ATTACH.sent} />
      ) : (
        t.foto && (
          <p className="mia-photo-sent">
            <IconImage />
            {ATTACH.sent}
          </p>
        )
      )}
      {t.pergunta && (
        // An amount never breaks from its R$.
        <p className="mia-q">{maskMia(t.pergunta).replace(/R\$ (?=\S)/g, "R$\u00a0")}</p>
      )}
    </>
  );
};

const smooth = () => (lessMotion() ? "auto" : "smooth");

/**
 * Mia's screen: the whole page for the conversation, her answer written as it comes, charts and
 * cards in it, every R$ checked against the Neko's numbers and a stop while she works.
 */
export const Mia2Screen = ({ topic = "hoje" }: { topic?: MiaTopic | undefined }) => {
  const status = useMiaStatus();
  // Before the first conversation: what she reads, who gets it and what is kept.
  return status.data?.sobre === false ? <About first /> : <Talk topic={topic} />;
};

const Talk = ({ topic }: { topic: MiaTopic }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const back = useBack();
  const status = useMiaStatus();
  const hidden = useValuesHidden();
  const { turns, pending, limited, status: doing, steps, sessao } = useChat();
  const [typed, setTyped] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  /** A question typed and sent while she answers: it goes when she is done. */
  const [held, setHeld] = useState(false);
  /** Said to a screen reader when an answer ends while the owner is typing the next question. */
  const [told, setTold] = useState("");
  /** The answers whose charts show their table. */
  const [tables, setTables] = useState<ReadonlySet<number>>(new Set());
  /** A bill's PDF was picked here: how its reading goes shows in the conversation. */
  const [bill, setBill] = useState(false);
  const readBill = useReadStatement();
  const last = useRef<HTMLLIElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const seconds = useSeconds(pending?.since);
  /** Questions asked while the screen is open: only their answers move; the rest were read. */
  const [here] = useState(() => new Set<number>());
  if (pending) here.add(pending.n);
  const [still] = useState(lessMotion);
  const routine = useQuery({
    queryKey: ["mia2-rotina"],
    queryFn: api.mia2Rotina,
    staleTime: 60_000,
  });
  useEffect(() => {
    const r = routine.data?.rotina;
    if (!r) return;
    // Read here, her routine leaves Mia's line on Hoje too, on every device.
    const id = `rotina:${r.id}`;
    const onHoje = queryClient.getQueryData<ProjectionResponse>(["projection"])?.nota?.id === id;
    if (takeRoutine(r) || onHoje) noteSeen(queryClient, id);
  }, [routine.data, queryClient]);
  useMoving();
  const showing = moving.size > 0;
  useKeyboardResizes();
  useEffect(() => {
    if (currentChat().turns.length === 0 && !atDesk())
      title.current?.focus({ preventScroll: true });
    return () => {
      hush();
      refocusOpener();
    };
  }, []);
  // A question just sent goes to the top, under the bar; the answer then grows under it in the room
  // kept for it, never scrolled away. A starter tapped is gone: the focus waits on the page.
  useEffect(() => {
    if (!pending) return;
    last.current?.scrollIntoView({ block: "start", behavior: smooth() });
    if (document.activeElement === document.body)
      (atDesk() ? input.current : body.current)?.focus({ preventScroll: true });
  }, [pending]);
  const now = useRef({ typed, held });
  now.current = { typed, held };
  // A finished answer, all on screen (her last words shown, not only arrived), takes the focus to
  // be read, where it is (no jump), while the owner is still here. Typing the next question, or just
  // after Parar, the field keeps it (the keyboard stays up): the answer is announced instead, and a
  // question sent while she answered goes now, so it rises under the bar with nothing landing above.
  const finished = pending === null && !showing ? turns.length : -1;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per finished answer
  useEffect(() => {
    if (finished <= 0) return;
    const at = document.activeElement;
    const t = currentChat().turns.at(-1);
    const end = t?.end ?? null;
    // Said aloud when the focus stays in the field: that she answered, and the Neko's verdict.
    const v = end === null ? verdictIn(t) : undefined;
    const answered = `A Mia respondeu.${v ? ` ${VERDICT[v.veredito].word}: ${purchaseLabel(v, hidden)}.` : ""}`;
    if (now.current.held) {
      setHeld(false);
      if (end === null && (now.current.typed.trim() || photo)) {
        send(now.current.typed);
        return setTold(`${answered} Sua próxima pergunta foi enviada.`);
      }
    }
    if (at === input.current && (now.current.typed || end === "parou")) {
      setTold(end === null ? answered : "");
      return;
    }
    const ours = at === document.body || at === input.current || at === title.current;
    // At a desk there is no keyboard to close: the field keeps the focus, as in every desktop chat.
    if (atDesk() && input.current && (ours || at === body.current)) {
      setTold(end === null ? answered : "");
      return input.current.focus({ preventScroll: true });
    }
    if (!last.current) return;
    if (!ours && !body.current?.contains(at)) return;
    last.current.focus({ preventScroll: true });
  }, [finished]);

  const s = status.data;
  const send = (q: string, picture = photo) => {
    const pergunta = q.trim();
    if ((!pergunta && !picture) || currentChat().pending) return;
    hush();
    setTyped("");
    setPhoto(null);
    setTold("");
    setBill(false);
    void ask(queryClient, pergunta, picture ?? undefined);
  };
  // "Posso comprar…?" is finished in the field: focused in the tap itself, so the phone's keyboard
  // opens, and the cursor after the words.
  // The words and the hint are on the page before the focus, so a screen reader says them.
  const pick = (q: string) => {
    const fill = FILLS[q];
    if (!fill) return send(q);
    const field = input.current;
    flushSync(() => setTyped(fill.text));
    // The answer above stays where it was read.
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(fill.text.length, fill.text.length);
  };
  // Parar takes Enviar's place: a second tap on Enviar right after it is not a stop.
  const halt = (tap: boolean) => {
    const p = currentChat().pending;
    if (!p || (tap && Date.now() - p.since < 600)) return;
    setHeld(false);
    stop();
    input.current?.focus();
  };
  const newChat = () => {
    hush();
    restart();
    here.clear();
    setTables(new Set());
    (input.current ?? body.current)?.focus();
  };
  const resting = Boolean(s?.pausadaAte) || limited;
  const asked = turns.map((t) => t.pergunta);
  const end = turns.at(-1)?.end ?? null;
  // Nothing more fits in this conversation: only a new one goes on.
  const closed = end === "cheia" || end === "lembrancas";
  // Her card asks or proposes something: that is the next step, not another question.
  const waits = turns.at(-1)?.parts.some((p) => p.t === "escolha" || p.t === "lancamento");
  const next =
    turns.length === 0 || waits || typed.trim() || photo || pending || showing || resting || closed
      ? []
      : nextQuestions(asked, topic, turns[0]?.rotina, lastPurchase(turns));
  // A question being finished in the field, and what to write in it.
  const fill = fillOf(typed);
  const hint = fill && hintFor(fill, lastPurchase(turns), hidden);
  const composing = Boolean(s?.ligada && !resting && !closed);
  // The question Mia's line on Hoje left starts a new conversation (one open stays in Conversas).
  // While she rests it waits in the field.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as the screen opens
  useEffect(() => {
    const q = takeQueued();
    if (!q || currentChat().pending) return;
    if (!s?.ligada || resting) return setTyped(q);
    restart();
    void ask(queryClient, q);
  }, []);
  // At a desk the field holds the focus as soon as it is on the page, ready for the first words.
  useEffect(() => {
    if (!atDesk()) return;
    // Back from a tab of the rail, its link (the same one on every screen) still holds the focus.
    const at = document.activeElement;
    if (at && at !== document.body && at !== title.current && !at.closest(".dock")) return;
    if (composing) input.current?.focus({ preventScroll: true });
    else if (currentChat().turns.length === 0) title.current?.focus({ preventScroll: true });
  }, [composing]);

  return (
    <>
      <MiaHead title={title} role={MIA_ROLE}>
        <Link
          to="/mia/conversas"
          className="button soft round"
          aria-label={TALKS.title}
          title={TALKS.title}
        >
          <IconTalks />
        </Link>
        {turns.length > 0 && (
          // Stays put while an answer is on its way, so the bar does not jump; usable again after.
          <button
            type="button"
            className="soft round"
            aria-label="Nova conversa"
            title="Nova conversa"
            disabled={Boolean(pending)}
            onClick={newChat}
          >
            <IconPlus />
          </button>
        )}
      </MiaHead>
      <div className="mia-body" ref={body} tabIndex={-1}>
        {s?.pausadaAte && !limited && (
          <p className="muted mia-lead">
            A Mia descansa até {shortDate(s.pausadaAte)}. Os números seguem nas telas.
          </p>
        )}
        {turns.length === 0 && !pending && (
          <Hello
            topic={topic}
            away={Boolean(typed.trim() || photo)}
            asking={composing}
            pick={pick}
          />
        )}
        {turns.length > 0 && (
          <ol className="mia-talk v2" aria-label="Conversa com a Mia">
            {turns.map((t, i) => {
              const newest = i === turns.length - 1;
              const working = pending?.n === t.n;
              // While she writes, the dots alone say more is coming.
              const label = doing ?? (t.parts.length > 0 ? "" : miaWaiting(seconds));
              const done = !working && !(newest && showing);
              const open = tables.has(t.n);
              const tableId = `mia-table-${t.n}`;
              const onTable = () =>
                setTables((all) => {
                  const to = new Set(all);
                  if (!to.delete(t.n)) to.add(t.n);
                  return to;
                });
              return (
                <li
                  key={t.n}
                  ref={newest ? last : undefined}
                  tabIndex={newest ? -1 : undefined}
                  className={here.has(t.n) ? "fresh" : undefined}
                >
                  <Asked t={t} hidden={hidden} />
                  <Answer
                    t={t}
                    working={working}
                    hidden={hidden}
                    paced={here.has(t.n) && !still}
                    table={open ? tableId : null}
                    onPay={newest && !pending && composing ? (a) => send(a, null) : null}
                  />
                  {working && <Working label={label.replace(/…$/, "")} steps={steps} />}
                  {/* Cut short after its chart came: the numbers are still one tap away. */}
                  {done && t.end !== null && t.parts.some((p) => p.t === "grafico") && (
                    <div className="mia-ways">
                      <TableWay id={tableId} open={open} onTable={onTable} />
                    </div>
                  )}
                  {t.end === "descansa" ? (
                    <p className="mia-status" role="status">
                      {RESTING}
                    </p>
                  ) : (
                    t.end && (
                      <Ended
                        t={t}
                        end={t.end}
                        act={
                          !newest || pending || resting
                            ? null
                            : closed
                              ? newChat
                              : () => retry(queryClient)
                        }
                      />
                    )
                  )}
                  {done && t.end === null && (
                    <Foot
                      t={t}
                      sessao={sessao}
                      newest={newest}
                      voice={Boolean(s?.voz) && !hidden}
                      tableId={tableId}
                      table={open}
                      onTable={onTable}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {bill && (
          <div className="panel mia-bill">
            <StatementStatus
              month={null}
              onPick={(m) => void navigate({ to: "/faturas", search: { m } })}
            />
          </div>
        )}
        <p className="mia-status" aria-live="polite">
          {limited && end !== "descansa" ? RESTING : ""}
        </p>
        <p className="sr-only" aria-live="polite">
          {told}
        </p>
        <span id="mia-fill-chip" hidden>
          Começa a pergunta no campo
        </span>
      </div>
      {composing && (
        <Composer
          input={input}
          typed={typed}
          onTyped={(to) => {
            setTyped(to);
            if (!to.trim()) setHeld(false);
          }}
          photo={photo}
          onPhoto={setPhoto}
          onPdf={(file) => {
            setBill(true);
            readBill.mutate(file);
          }}
          busy={Boolean(pending)}
          held={held}
          hint={hint}
          canSend={Boolean(typed.trim() || photo) && (Boolean(photo) || !onlyStem(typed))}
          hidden={hidden}
          onSubmit={() => {
            // While she answers, Enter keeps the next question for when she is done.
            if (!pending) return send(typed);
            if (!typed.trim() && !photo) return;
            setHeld(true);
            setTold(HELD);
          }}
          onStop={() => halt(true)}
          onEscape={() => {
            if (pending) halt(false);
            else if (typed) setTyped("");
            else if (photo) setPhoto(null);
            else back();
          }}
          onUp={() => {
            // ↑ in an empty field brings back the last question, to change and send again.
            const lastAsked = turns.at(-1);
            if (pending || !lastAsked?.pergunta || lastAsked.rotina) return false;
            setTyped(lastAsked.pergunta);
            return true;
          }}
          onBlocked={() => {
            flushSync(() => setTold(""));
            setTold(hint ?? "");
          }}
        >
          <LaunchToast />
          {next.length > 0 && (
            // New ones rise when an answer brings them, not when Mia opens.
            <div className={`mia-suggest${here.size > 0 ? " fresh" : ""}`} key={turns.length}>
              {next.map((q) => (
                // A suggested question: sent on a tap, or, for "Posso comprar…?", started in the field.
                <button
                  key={q}
                  type="button"
                  className="chip-button"
                  onClick={() => pick(q)}
                  onFocus={(e) => revealChip(e.currentTarget)}
                  aria-describedby={q in FILLS ? "mia-fill-chip" : undefined}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
        </Composer>
      )}
    </>
  );
};
