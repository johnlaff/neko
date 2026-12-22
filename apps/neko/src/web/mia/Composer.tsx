import { type ReactNode, type RefObject, useId, useLayoutEffect, useRef, useState } from "react";
import {
  IconArrow,
  IconCamera,
  IconClip,
  IconClose,
  IconFile,
  IconImage,
  IconMic,
  IconStop,
} from "../icons.tsx";
import { MoreMenu } from "../lancar/parts.tsx";
import { useDictation } from "./dictate.ts";
import { photoUrl, shrink } from "./photo.ts";
import { atDesk } from "./Rich.tsx";
import { ATTACH, HEARING, HELD } from "./text.ts";

/** Where a question is written, spoken or shown: the clip, the field with its microphone, and Enviar. */
export const Composer = ({
  input,
  typed,
  onTyped,
  photo,
  onPhoto,
  onPdf,
  busy,
  held,
  hint,
  canSend,
  hidden,
  onSubmit,
  onStop,
  onEscape,
  onUp,
  onBlocked,
  children,
}: {
  input: RefObject<HTMLTextAreaElement | null>;
  typed: string;
  onTyped: (typed: string) => void;
  /** The picture to send, already small (base64). */
  photo: string | null;
  onPhoto: (photo: string | null) => void;
  onPdf: (file: File) => void;
  /** She is answering: Enviar gives its place to Parar, and Enter keeps the question for later. */
  busy: boolean;
  held: boolean;
  hint: string | undefined;
  canSend: boolean;
  hidden: boolean;
  onSubmit: () => void;
  onStop: () => void;
  onEscape: () => void;
  /** ↑ in an empty field; says whether it brought something. */
  onUp: () => boolean;
  /** Enter with nothing to send yet: a question's start alone says again what is missing. */
  onBlocked: () => void;
  /** Suggestions, over the field. */
  children?: ReactNode;
}) => {
  const id = useId();
  const pictures = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const pdf = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  const voice = useDictation(typed, onTyped);
  // The field grows with the question, up to four lines, so it is read whole before it goes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the words are what changes the height.
  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    field.style.height = "0";
    field.style.height = `${field.scrollHeight}px`;
  }, [typed, input]);
  const take = async (file: File | undefined) => {
    if (!file) return;
    setFailed(false);
    setOpening(true);
    try {
      onPhoto(await shrink(file));
      input.current?.focus({ preventScroll: true });
    } catch {
      setFailed(true);
    } finally {
      setOpening(false);
    }
  };
  const picker = (
    ref: RefObject<HTMLInputElement | null>,
    accept: string,
    onFile: (file: File | undefined) => void,
    capture?: "environment",
  ) => (
    <input
      ref={ref}
      type="file"
      accept={accept}
      capture={capture}
      hidden
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        onFile(file);
      }}
    />
  );
  return (
    <div className="mia-composer">
      {held && busy && <p className="mia-held">{HELD}</p>}
      {hint && (
        <p className="mia-held" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {failed && (
        <p className="mia-held" role="alert">
          {ATTACH.failed}
        </p>
      )}
      {voice?.failed && (
        <p className="mia-held" role="alert">
          {HEARING[voice.failed]}
        </p>
      )}
      {children}
      {photo && (
        <div className="mia-photo-ready">
          {hidden ? (
            <span className="mia-photo-sent">
              <IconImage />
              {ATTACH.photo}
            </span>
          ) : (
            <img src={photoUrl(photo)} alt="Foto para enviar" />
          )}
          <button
            type="button"
            className="icon"
            aria-label={ATTACH.remove}
            title={ATTACH.remove}
            onClick={() => {
              onPhoto(null);
              input.current?.focus();
            }}
          >
            <IconClose />
          </button>
        </div>
      )}
      <form
        className="mia-form"
        onSubmit={(e) => {
          e.preventDefault();
          voice?.drop();
          onSubmit();
        }}
      >
        <MoreMenu disabled={opening} label={ATTACH.open} icon={<IconClip />}>
          {(close) => {
            const open = (ref: RefObject<HTMLInputElement | null>) => () => {
              close();
              ref.current?.click();
            };
            return (
              <>
                <li>
                  <button type="button" onClick={open(pictures)}>
                    {ATTACH.photo}
                    <IconImage />
                  </button>
                </li>
                {!atDesk() && (
                  <li>
                    <button type="button" onClick={open(camera)}>
                      {ATTACH.camera}
                      <IconCamera />
                    </button>
                  </li>
                )}
                <li>
                  <button type="button" onClick={open(pdf)}>
                    {ATTACH.pdf}
                    <IconFile />
                  </button>
                </li>
              </>
            );
          }}
        </MoreMenu>
        {picker(pictures, "image/*", (f) => void take(f))}
        {picker(camera, "image/*", (f) => void take(f), "environment")}
        {picker(pdf, "application/pdf", (f) => f && onPdf(f))}
        <span className="mia-field">
          <textarea
            ref={input}
            rows={1}
            value={typed}
            maxLength={1000}
            placeholder={
              voice?.on
                ? "Pode falar"
                : photo
                  ? "Pergunte sobre a foto"
                  : busy
                    ? "Outra pergunta?"
                    : "Pergunte à Mia"
            }
            aria-label="Pergunta para a Mia"
            aria-describedby={hint ? `${id}-hint` : undefined}
            aria-keyshortcuts="/"
            autoComplete="off"
            enterKeyHint="send"
            onChange={(e) => onTyped(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends, as in every chat; with Shift it starts a line.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (canSend) e.currentTarget.form?.requestSubmit();
                else onBlocked();
                return;
              }
              if (e.key === "ArrowUp" && !typed && onUp()) return e.preventDefault();
              if (e.key !== "Escape") return;
              e.preventDefault();
              onEscape();
            }}
          />
          {voice && (
            <button
              type="button"
              className="icon mia-mic"
              aria-label={voice.on ? "Parar de ouvir" : "Falar a pergunta"}
              title={voice.on ? "Parar de ouvir" : "Falar a pergunta"}
              aria-pressed={voice.on}
              onClick={voice.toggle}
            >
              <IconMic />
            </button>
          )}
        </span>
        {/* Two elements, not one that changes type: a Parar click that turns it into Enviar
            would otherwise submit the form and send what is in the field. */}
        {busy ? (
          <button
            key="parar"
            type="button"
            className="mia-send mia-stop"
            aria-label="Parar"
            title="Parar"
            onClick={onStop}
          >
            <IconStop />
          </button>
        ) : (
          <button
            key="enviar"
            type="submit"
            className="mia-send"
            aria-label="Enviar"
            title="Enviar"
            disabled={!canSend}
          >
            <IconArrow />
          </button>
        )}
      </form>
      {/* At a desk, before the first question, the keys she answers to, quiet under the field. */}
      <p className="mia-keys">
        <kbd>Enter</kbd> envia · <kbd>↑</kbd> traz a última pergunta · <kbd>/</kbd> volta ao campo ·{" "}
        <kbd>Esc</kbd> para, apaga ou sai
      </p>
    </div>
  );
};
