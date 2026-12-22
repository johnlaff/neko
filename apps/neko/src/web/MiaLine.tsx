import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { MiaNote } from "../shared/types.ts";
import { api, type ProjectionResponse, used } from "./api.ts";
import { BrandMark } from "./BrandMark.tsx";
import { maskMoney } from "./format.ts";
import { IconClose } from "./icons.tsx";

/**
 * Mia's line in Hoje's top (specs/004-mia, "A linha da Mia em Hoje"): what the daily watch found,
 * or her routine, in one sentence the Worker wrote from the rules' own numbers. Where the top has no
 * room for it, a card of its own under it. A tap asks her about
 * it, or opens Faturas without her; the cross sets it aside. Either way it does not come back, on
 * any device.
 */

/** The question the line hands to her screen, asked once as it opens. */
let queued: string | null = null;

/** Her screen takes the question the line left, if any, once. */
export const takeQueued = (): string | null => {
  const q = queued;
  queued = null;
  return q;
};

/** Gone here at once, and on the other devices once the Worker has it. */
export const noteSeen = (queryClient: QueryClient, id: string) => {
  queryClient.setQueryData<ProjectionResponse>(["projection"], (d) =>
    d?.nota?.id === id ? { ...d, nota: null } : d,
  );
  void api.seeNote(id).catch(() => undefined);
};

export const MiaLine = ({
  nota,
  onGone,
}: {
  nota: MiaNote;
  /** Told where the line stood, before it goes, so the keyboard can land next to it. */
  onGone: (line: Element | null) => void;
}) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const open = () => {
    used("nota");
    noteSeen(queryClient, nota.id);
    if (nota.abre === "faturas") return void navigate({ to: "/faturas" });
    queued = nota.pergunta;
    void navigate({ to: "/mia" });
  };
  return (
    <aside className="mia-line" aria-label="Mia">
      <button type="button" className="mia-line-open" onClick={open}>
        <span className="mia-line-tile" aria-hidden="true">
          <BrandMark width={26} className="mia-mark" />
        </span>
        <span className="mia-line-text">
          {/* The chevron says the line opens, as on the alert rows; the mark with amber eyes and the
          dock beside it say whose line it is. */}
          <span className="mia-line-title">
            {nota.titulo}
            <span aria-hidden="true">{"\u00a0›"}</span>
          </span>
          {/* The fact, and what to do about it a tap away in Mia; when the tap only opens Faturas
          (Mia off), nothing would show the rest, so all of it stays. */}
          <span className={`mia-line-says${nota.abre === "mia" ? " clamp" : ""}`}>
            {maskMoney(nota.curto ?? nota.texto)}
          </span>
          <span className="sr-only">
            {nota.abre === "faturas" ? ", abre Faturas" : ", pergunte à Mia"}
          </span>
        </span>
      </button>
      <button
        type="button"
        className="icon mia-line-close"
        aria-label="Dispensar"
        title="Dispensar"
        onClick={(e) => {
          const line = e.currentTarget.closest(".mia-line");
          noteSeen(queryClient, nota.id);
          onGone(line);
        }}
      >
        <IconClose />
      </button>
    </aside>
  );
};
