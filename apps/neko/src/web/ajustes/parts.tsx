import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useId, useRef, useState } from "react";
import type { SettingsPatch } from "../../shared/types.ts";
import { api, type UserSettings } from "../api.ts";
import { IconChevron } from "../icons.tsx";
import { opens } from "./opened.ts";
import type { AjustesSearch } from "./search.ts";

/** What each part of Ajustes wears on its icon, so the list is found by colour as well as by name. */
export type Tint = "jade" | "amber" | "purple" | "blue" | "neutral";

export const Tile = ({ tint, children }: { tint: Tint; children: ReactNode }) => (
  <span className={`tile ${tint}`} aria-hidden="true">
    {children}
  </span>
);

/** A row that opens a page of Ajustes: its icon, what it is and how it stands now. */
export const PageRow = ({
  id,
  search,
  lead,
  title,
  sub,
  ask,
}: {
  id: string;
  search: AjustesSearch;
  lead: ReactNode;
  title: string;
  sub: ReactNode;
  /** Something waits for an answer in there: one word, with the amber dot. */
  ask?: string | false;
}) => (
  <li>
    <Link className="nav-row" to="/ajustes" search={search} {...opens(id)}>
      {lead}
      <span className="nav-row-body">
        <span className="nav-row-text">
          <b>{title}</b>
          <span>{sub}</span>
        </span>
        {ask && <span className="chip warn ask">{ask}</span>}
      </span>
      <IconChevron />
    </Link>
  </li>
);

/** Rows under a small title. */
export const Group = ({
  id,
  title,
  children,
  note,
}: {
  id: string;
  title?: string;
  children: ReactNode;
  /** Under the rows. */
  note?: ReactNode;
}) => (
  <section className="set-group" aria-labelledby={title ? id : undefined}>
    {title && (
      <h2 id={id} tabIndex={-1}>
        {title}
      </h2>
    )}
    {children}
    {note && <p className="footnote">{note}</p>}
  </section>
);

/** A row with its control at the end. A failure takes the place of the line about it. */
export const Line = ({
  lead,
  title,
  sub,
  error,
  children,
}: {
  lead?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  error?: string | null | undefined | false;
  children: ReactNode;
}) => (
  <div className="set-line">
    {lead}
    <span className="nav-row-text">
      <b>{title}</b>
      {error ? (
        <span className="error" role="alert">
          {error}
        </span>
      ) : (
        sub && <span>{sub}</span>
      )}
    </span>
    {children}
  </div>
);

/** On or off, saved as it is pressed. The whole row presses it. */
export const SwitchLine = ({
  lead,
  title,
  sub,
  error,
  on,
  busy = false,
  disabled = false,
  onChange,
}: {
  lead?: ReactNode;
  title: string;
  sub?: ReactNode;
  error?: string | null | undefined | false;
  on: boolean;
  /** On its way: it keeps the keyboard, which a disabled control would drop, and waits. */
  busy?: boolean;
  /** Not to be used now; the line under its name says why. */
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) => (
  <label className="set-label">
    <Line lead={lead} title={title} sub={sub} error={error}>
      <input
        type="checkbox"
        role="switch"
        className="switch"
        aria-checked={on}
        checked={on}
        disabled={disabled}
        aria-disabled={busy || undefined}
        onChange={(e) => {
          if (!busy) onChange(e.target.checked);
        }}
      />
    </Line>
  </label>
);

export const NOT_SAVED = "Não salvou. Tente de novo";

/** What the Worker answered takes the settings' place, and what is computed from them is read again. */
export const useSaved = () => {
  const queryClient = useQueryClient();
  return async (saved: UserSettings) => {
    // A reading asked before the change would bring the old settings back.
    await queryClient.cancelQueries({ queryKey: ["settings"] });
    queryClient.setQueryData(["settings"], saved);
    queryClient.invalidateQueries({ queryKey: ["projection"] });
  };
};

/** One change to the settings; `variables` is what is on its way while it is pending. */
export const usePatch = () => {
  const saved = useSaved();
  return useMutation({
    mutationFn: (change: SettingsPatch) => api.patchSettings(change),
    onSuccess: saved,
  });
};

/** What is hard to get back asks once more, in its place; coral, since it takes something away. */
export const DangerAction = ({
  icon,
  action,
  question,
  detail,
  confirm,
  busy = false,
  error,
  onConfirm,
}: {
  icon?: ReactNode;
  action: string;
  question: string;
  detail: string;
  confirm: string;
  busy?: boolean;
  error?: string | null | undefined | false;
  onConfirm: () => void;
}) => {
  const id = useId();
  const [asking, setAsking] = useState(false);
  const cancelled = useRef(false);
  const cancel = () => {
    cancelled.current = true;
    setAsking(false);
  };
  if (!asking)
    return (
      <button
        type="button"
        className="danger-action"
        // biome-ignore lint/a11y/noAutofocus: only after Cancelar, whose button is gone.
        autoFocus={cancelled.current}
        onClick={() => setAsking(true)}
      >
        {icon}
        {action}
      </button>
    );
  return (
    // biome-ignore lint/a11y/useSemanticElements: a question with two answers, not a set of fields.
    <div
      className="danger-ask"
      role="group"
      aria-labelledby={`${id}-q`}
      aria-describedby={`${id}-d`}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        // Esc answers the question; without this it would also leave the page.
        e.preventDefault();
        cancel();
      }}
    >
      <p>
        <b id={`${id}-q`}>{question}</b>
        <span id={`${id}-d`}>{detail}</span>
      </p>
      <span className="confirm">
        <button
          type="button"
          className="ghost small"
          // biome-ignore lint/a11y/noAutofocus: the button that asked is gone, and this is the safe answer.
          autoFocus
          onClick={cancel}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="ghost small danger"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onConfirm();
          }}
        >
          {confirm}
        </button>
      </span>
      {error && (
        <p className="hint error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};
