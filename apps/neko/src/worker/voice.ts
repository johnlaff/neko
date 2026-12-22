import type { Mia2Parte, Mia2Rotina } from "../shared/types.ts";

/**
 * "Ouvir" (specs/004-mia): Mia's own voice, from ElevenLabs, saying the same words the answer
 * shows. Only on a tap, only an answer already kept here, and each one is paid once: its audio
 * stays with the conversation. The Neko picks the feeling by the moment; the model never does.
 */
const VOICE = "uCsjOqwvHa74XFRh15h8";
const MODEL = "eleven_v4";
/** Characters a month, inside the plan already paid. */
export const VOICE_CAP = 20_000;
/** Answers are 60 words; a longer one is cut at a sentence. */
const MAX_CHARS = 700;
/** Audios kept; the oldest go first. */
const KEPT = 100;

type Moment = "cabe" | "aperta" | "nao_cabe" | "resumo" | "resposta";

const FEELING: Record<Moment, string> = {
  cabe: "[playful] ",
  aperta: "",
  nao_cabe: "[gently] ",
  resumo: "",
  resposta: "[warmly] ",
};

const momentOf = (parts: readonly Mia2Parte[], kind: Mia2Rotina["tipo"] | null): Moment => {
  if (kind) return "resumo";
  const v = parts.findLast((p) => p.t === "veredito");
  return v?.t === "veredito" ? v.veredito : "resposta";
};

/** Her words as she says them: no marks, and no cents from R$ 100 up. */
const plain = (text: string) =>
  text
    .replace(/\*\*/g, "")
    .replace(/^\s*(?:[-*•]|\d+\.)\s+/gm, "")
    .replace(/(R\$\s?)(\d{1,3}(?:\.\d{3})+|\d{3,}),\d{2}(?!\d)/g, "$1$2")
    .replace(/\s*\n+\s*/g, " ")
    .trim();

const cut = (s: string) => {
  if (s.length <= MAX_CHARS) return s;
  const head = s.slice(0, MAX_CHARS);
  const end = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  return end > 0 ? head.slice(0, end + 1) : head;
};

/** What the voice is asked to say; empty when the answer has no words. `kind`: her routine's. */
export const spokenText = (
  parts: readonly Mia2Parte[],
  kind: Mia2Rotina["tipo"] | null = null,
): string => {
  const words = cut(plain(parts.flatMap((p) => (p.t === "mensagem" ? [p.texto] : [])).join("\n")));
  return words && FEELING[momentOf(parts, kind)] + words;
};

/** About how long that takes: her pace measured on the approved lines, digits read out in words. */
export const speechSeconds = (spoken: string): number => {
  const words = spoken.replace(/\[[a-z ]+\] ?/g, "");
  if (!words) return 0;
  return Math.max(1, Math.round((words.length + 3 * (words.match(/\d/g)?.length ?? 0)) / 14));
};

export const secondsOf = (
  parts: readonly Mia2Parte[],
  kind: Mia2Rotina["tipo"] | null = null,
): number => speechSeconds(spokenText(parts, kind));

/** The month's characters are spent; her voice comes back with the next one. */
export class VoiceCap extends Error {}

/** The audio of an answer: the one kept, or a new one, kept for next time. */
export const speak = async (
  deps: { readonly db: D1Database; readonly key: string; readonly fetch: typeof fetch },
  answer: { readonly session: string; readonly n: number; readonly spoken: string },
  month: string,
): Promise<ArrayBuffer> => {
  const { db } = deps;
  const kept = await db
    .prepare("SELECT audio FROM mia2_voice WHERE session = ? AND n = ?")
    .bind(answer.session, answer.n)
    .first<{ audio: ArrayBuffer | readonly number[] }>();
  // D1 hands a BLOB back as an array of bytes.
  if (kept) return new Uint8Array(kept.audio as ArrayLike<number> & ArrayBuffer).buffer;
  const chars = answer.spoken.length;
  // Counted before it is asked, so two taps at once cannot both slip under the cap.
  const booked = await db
    .prepare(
      `INSERT INTO mia2_voice_use (month, chars) SELECT ?1, ?2 WHERE ?2 <= ?3
       ON CONFLICT(month) DO UPDATE SET chars = chars + ?2 WHERE chars + ?2 <= ?3`,
    )
    .bind(month, chars, VOICE_CAP)
    .run();
  if ((booked.meta.changes ?? 0) === 0) throw new VoiceCap();
  const unbook = () =>
    db
      .prepare("UPDATE mia2_voice_use SET chars = chars - ? WHERE month = ?")
      .bind(chars, month)
      .run();
  let audio: ArrayBuffer;
  try {
    const res = await deps.fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_64`,
      {
        method: "POST",
        headers: { "xi-api-key": deps.key, "content-type": "application/json" },
        body: JSON.stringify({
          text: answer.spoken,
          model_id: MODEL,
          language_code: "pt",
          voice_settings: { stability: 0.5, similarity_boost: 0.8 },
        }),
      },
    );
    if (!res.ok) throw new Error(`elevenlabs ${res.status}`);
    audio = await res.arrayBuffer();
  } catch (e) {
    await unbook();
    throw e;
  }
  await db.batch([
    // A conversation deleted meanwhile keeps nothing.
    db
      .prepare(
        `INSERT OR REPLACE INTO mia2_voice (session, n, audio)
         SELECT session, n, ? FROM mia2_turn WHERE session = ? AND n = ?`,
      )
      .bind(audio, answer.session, answer.n),
    db
      .prepare(
        "DELETE FROM mia2_voice WHERE rowid NOT IN (SELECT rowid FROM mia2_voice ORDER BY rowid DESC LIMIT ?)",
      )
      .bind(KEPT),
  ]);
  return audio;
};
