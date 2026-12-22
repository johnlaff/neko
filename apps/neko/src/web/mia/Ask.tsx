import { useEffect, useRef, useState } from "react";
import { reasonOf } from "../api.ts";

/** What Mia keeps goes away for good, so every way to delete it asks first, in its own place. */

/** "Apagar esta conversa?", with Cancelar and Apagar; the keys start on Cancelar. */
export const AskDelete = ({
  question,
  item,
  detail,
  confirm,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  question: string;
  /** Which one, in its own words: the row it takes the place of is no longer there to say it. */
  item?: string;
  detail: string;
  confirm: string;
  busy: boolean;
  error: unknown;
  onCancel: () => void;
  onConfirm: () => void;
}) => {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);
  return (
    <div className="mia-ask">
      <p role="status">
        <strong>{question}</strong>
        {item && <span className="mia-ask-item">{item}</span>}
        <span>{detail}</span>
      </p>
      <span className="mia-ask-acts">
        <button ref={cancel} type="button" className="soft" onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="button"
          className="soft danger"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onConfirm();
          }}
        >
          {busy ? "Apagando…" : confirm}
        </button>
      </span>
      {Boolean(error) && !busy && (
        <p className="setting-error" role="alert">
          {reasonOf(error)}
        </p>
      )}
    </div>
  );
};

/** "Apagar todas as conversas", at the foot of the page. */
export const DeleteAll = ({
  action,
  busy,
  error,
  onConfirm,
  ...words
}: {
  action: string;
  question: string;
  detail: string;
  confirm: string;
  busy: boolean;
  error: unknown;
  onConfirm: () => void;
}) => {
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return asking ? (
    <div className="panel">
      <AskDelete
        {...words}
        busy={busy}
        error={error}
        onCancel={() => {
          setAsking(false);
          requestAnimationFrame(() => button.current?.focus());
        }}
        onConfirm={onConfirm}
      />
    </div>
  ) : (
    <button
      ref={button}
      type="button"
      className="soft danger mia-delete-all"
      onClick={() => setAsking(true)}
    >
      {action}
    </button>
  );
};
