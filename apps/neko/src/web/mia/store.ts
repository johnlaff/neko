import type { QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import type {
  Mia2Conversa,
  Mia2Fonte,
  Mia2Line,
  Mia2Motivo,
  Mia2Parte,
  Mia2Rotina,
  Mia2Turno,
} from "../../shared/types.ts";
import { ApiError, api } from "../api.ts";

/**
 * The conversation with her agent, kept outside the screen: leaving to check a month and coming back
 * finds it as it was, an answer still coming included. The Worker keeps it too, so an older one opens
 * here again (Conversas).
 */

/** A piece of her answer; a text still coming has no values yet: they are checked once it is whole. */
export type Part =
  | Mia2Parte
  | {
      readonly t: "mensagem";
      readonly id: string;
      readonly texto: string;
      readonly valores: null;
    };
export type PartOf<T extends Part["t"]> = Extract<Part, { t: T }>;

/**
 * How an answer ended, when it did not simply end: stopped, conversation too long, she could not
 * finish (falhou), the connection dropped (rede), the month's cap (descansa), or the conversation
 * holds a memory the owner turned off or deleted (lembrancas).
 */
export type End = "parou" | "cheia" | "falhou" | "rede" | "descansa" | "lembrancas" | null;

export interface Turn {
  readonly n: number;
  /** The owner's question, or the name of her routine. */
  readonly pergunta: string;
  /** The picture sent with it (base64), or true when only the fact that there was one is left. */
  readonly foto?: string | true | undefined;
  /** Hers, by herself (Sunday's week, the month closed): her routine's name stands for a question. */
  readonly rotina?: Mia2Rotina["tipo"] | undefined;
  readonly tom?: "neg" | null | undefined;
  readonly parts: readonly Part[];
  readonly end: End;
  /** Its place in the conversation the Worker keeps, to rate it and to hear it. */
  readonly turno?: number | undefined;
  readonly fontes: readonly Mia2Fonte[];
  readonly nota: { readonly boa: boolean; readonly motivo: Mia2Motivo | null } | null;
  readonly segundos?: number | undefined;
}

export interface Step {
  readonly nome: string;
  readonly done: boolean;
}

interface Chat {
  readonly sessao: string | null;
  readonly turns: readonly Turn[];
  /** The question being answered, and since when. */
  readonly pending: { readonly n: number; readonly since: number } | null;
  /** What she is doing, while she is not writing, and what she already read. */
  readonly status: string | null;
  readonly steps: readonly Step[];
  readonly limited: boolean;
}
const EMPTY: Chat = {
  sessao: null,
  turns: [],
  pending: null,
  status: null,
  steps: [],
  limited: false,
};
const IDLE = { pending: null, status: null, steps: [] } as const;

let chat: Chat = EMPTY;
const listeners = new Set<() => void>();
const setChat = (next: Partial<Chat>) => {
  chat = { ...chat, ...next };
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const currentChat = () => chat;
export const useChat = () => useSyncExternalStore(subscribe, () => chat);
/** Whether a conversation is open, for "Continuar a conversa" on the way in. */
export const useMia2Open = () => useChat().turns.length > 0;

let reading: AbortController | null = null;

const patch = (n: number, fn: (t: Turn) => Turn) =>
  setChat({ turns: chat.turns.map((t) => (t.n === n ? fn(t) : t)) });

/** A piece in its place: a text comes again and again, longer each time, under the same id. */
const put = (parts: readonly Part[], part: Part): readonly Part[] =>
  parts.some((p) => p.t === part.t && p.id === part.id)
    ? parts.map((p) => (p.t === part.t && p.id === part.id ? part : p))
    : [...parts, part];

/** What she read before is done; a status with a step of its own is the one going on. */
export const stepsAfter = (steps: readonly Step[], passo: string | undefined): readonly Step[] => {
  const done = steps.map((s) => (s.nome === passo ? s : { ...s, done: true }));
  if (!passo) return done;
  return done.some((s) => s.nome === passo)
    ? done.map((s) => (s.nome === passo ? { ...s, done: false } : s))
    : [...done, { nome: passo, done: false }];
};

/**
 * Her texts and boards already shown in full, by turn and piece: they never come word by word
 * again, not coming back to the screen. A new conversation, or a question asked again in its place,
 * starts them over.
 */
export const seenParts = new Set<string>();

const NEW = { parts: [], end: null, fontes: [], nota: null } as const;

export const ask = async (queryClient: QueryClient, pergunta: string, foto?: string) => {
  if (chat.pending) return;
  const n = (chat.turns.at(-1)?.n ?? 0) + 1;
  for (const k of seenParts)
    if (chat.turns.length === 0 || k.startsWith(`${n}:`)) seenParts.delete(k);
  const controller = new AbortController();
  reading = controller;
  setChat({
    turns: [...chat.turns, { n, pergunta, foto, ...NEW }],
    ...IDLE,
    pending: { n, since: Date.now() },
  });
  let ended = false;
  let end = null as End;
  const line = (l: Mia2Line) => {
    switch (l.t) {
      case "sessao":
        return setChat({ sessao: l.id });
      case "status":
        return setChat({ status: l.texto, steps: stepsAfter(chat.steps, l.passo) });
      case "parcial":
        setChat({ status: null });
        return patch(n, (t) => ({
          ...t,
          parts: put(t.parts, { t: "mensagem", id: l.id, texto: l.texto, valores: null }),
        }));
      case "refazendo":
        return patch(n, (t) => ({ ...t, parts: [] }));
      case "leu":
        return patch(n, (t) => ({ ...t, fontes: l.fontes }));
      case "fim":
        ended = true;
        return patch(n, (t) => ({ ...t, turno: l.turno, segundos: l.segundos }));
      case "erro":
        ended = true;
        end =
          l.motivo === "limite_mes"
            ? "descansa"
            : l.motivo === "limite_conversa"
              ? "cheia"
              : l.motivo === "lembrancas"
                ? "lembrancas"
                : "falhou";
        return;
      default:
        setChat({ status: null });
        return patch(n, (t) => ({ ...t, parts: put(t.parts, l) }));
    }
  };
  /** What she changed elsewhere: Para lançar, her notes, the list of conversations. */
  const refresh = () => {
    const parts = chat.turns.find((t) => t.n === n)?.parts ?? [];
    void queryClient.invalidateQueries({ queryKey: ["mia2-conversas"] });
    if (parts.some((p) => p.t === "lancamento"))
      void queryClient.invalidateQueries({ queryKey: ["projection"] });
    if (parts.some((p) => p.t === "anotei"))
      void queryClient.invalidateQueries({ queryKey: ["mia2-lembrancas"] });
  };
  try {
    await api.askMia2({
      ask: {
        pergunta,
        sessao: chat.sessao ?? undefined,
        ...(foto ? { foto: { tipo: "image/jpeg", dados: foto } } : {}),
      },
      line,
      signal: controller.signal,
    });
    if (!ended) end = "rede";
  } catch (e) {
    // Stopped: what she had already left in Para lançar shows with its card all the same.
    if (controller.signal.aborted) return refresh();
    end = e instanceof ApiError && e.status === 429 ? "descansa" : "rede";
  } finally {
    if (reading === controller) reading = null;
  }
  refresh();
  if (controller.signal.aborted) return;
  // The question stays where it was asked, with a way on under it; a half answer goes.
  if (end) patch(n, (t) => ({ ...t, end, ...(end === "cheia" ? {} : { parts: [] }) }));
  if (end === "descansa") {
    void queryClient.invalidateQueries({ queryKey: ["mia"] });
    return setChat({ ...IDLE, limited: true });
  }
  setChat(IDLE);
};

/** Stops her answer: what she wrote stays, marked as stopped. */
export const stop = () => {
  const p = chat.pending;
  if (!p) return;
  reading?.abort();
  if (chat.sessao) void api.stopMia2(chat.sessao).catch(() => undefined);
  patch(p.n, (t) => ({ ...t, end: "parou" }));
  setChat(IDLE);
};

/** Whether a question can be asked again in its place: its picture, if any, must still be here. */
export const canRetry = (t: Turn) =>
  (t.end === "falhou" || t.end === "rede" || t.end === "parou") && t.foto !== true;

/** Asks again, in its place, a question that got no answer or whose answer was stopped. */
export const retry = (queryClient: QueryClient) => {
  const t = chat.turns.at(-1);
  if (!t || !canRetry(t) || chat.pending) return;
  setChat({ turns: chat.turns.slice(0, -1) });
  void ask(queryClient, t.pergunta, typeof t.foto === "string" ? t.foto : undefined);
};

/** A new conversation; the one that was open stays in Conversas. */
export const restart = () => {
  if (chat.pending) stop();
  seenParts.clear();
  setChat({ ...EMPTY, limited: chat.limited });
};

/** An older conversation, from Conversas, to read and to go on with. */
export const openTalk = (talk: Mia2Conversa, turnos: readonly Mia2Turno[]) => {
  if (chat.pending) stop();
  seenParts.clear();
  setChat({
    ...EMPTY,
    limited: chat.limited,
    sessao: talk.id,
    turns: turnos.map(
      (t, i): Turn => ({
        n: t.n,
        turno: t.n,
        pergunta: t.pergunta,
        foto: t.foto || undefined,
        // Her routine opens its conversation: its name stands where a question would.
        ...(i === 0 && talk.tipo ? { rotina: talk.tipo, tom: talk.tom } : {}),
        parts: t.partes,
        end: t.fim,
        fontes: t.fontes,
        nota: t.nota,
        segundos: t.segundos,
      }),
    ),
  });
};

/** One or every conversation deleted: the one on screen goes too. */
export const forgetTalk = (id: string | null) => {
  if (id !== null && chat.sessao !== id) return;
  if (chat.pending) stop();
  seenParts.clear();
  setChat({ ...EMPTY, limited: chat.limited });
};

const ROUTINE_SEEN = "neko.mia2.rotina";
const routineSeen = (id: string) => {
  try {
    return localStorage.getItem(ROUTINE_SEEN) === id;
  } catch {
    return false;
  }
};

/**
 * Her routine, the first time her screen opens after it came: it becomes the conversation (the one
 * that was open stays in Conversas) and the next question goes on in it.
 */
export const takeRoutine = (r: Mia2Rotina): boolean => {
  if (chat.pending || routineSeen(r.id)) return false;
  try {
    localStorage.setItem(ROUTINE_SEEN, r.id);
  } catch {
    // Without storage it shows again next time, which is harmless.
  }
  seenParts.clear();
  setChat({
    ...EMPTY,
    limited: chat.limited,
    sessao: r.sessao,
    turns: [
      {
        n: 1,
        turno: 1,
        pergunta: r.titulo,
        rotina: r.tipo,
        tom: r.tom,
        parts: r.partes,
        end: null,
        fontes: r.fontes ?? [],
        nota: null,
        segundos: r.segundos,
      },
    ],
  });
  return true;
};

/** Gostei or Não gostei: shown at once, taken back when the Worker did not get it. */
export const rate = async (
  t: Pick<Turn, "n" | "turno" | "nota">,
  boa: boolean | null,
  motivo?: Mia2Motivo,
): Promise<boolean> => {
  const { sessao } = chat;
  if (!sessao || t.turno === undefined) return false;
  patch(t.n, (x) => ({ ...x, nota: boa === null ? null : { boa, motivo: motivo ?? null } }));
  try {
    await api.rateAnswer(sessao, t.turno, boa, motivo);
    return true;
  } catch {
    if (chat.sessao === sessao) patch(t.n, (x) => ({ ...x, nota: t.nota }));
    return false;
  }
};
