import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Story as StoryData } from "../../shared/types.ts";
import { api, type ProjectionResponse } from "../api.ts";
import { maskMoney } from "../format.ts";
import { IconClose, IconPlay } from "../icons.tsx";
import { useValuesHidden } from "../privacy.ts";
import { useProjection } from "../useProjection.tsx";
import { takeArrival } from "./arrival.ts";
import { Story } from "./Story.tsx";
import { tell, wasTold } from "./told.ts";

/** Told once: gone from Hoje here for good, and from the other devices once the Worker has it. */
const momentSeen = (queryClient: QueryClient, story: StoryData) => {
  tell(story.id);
  queryClient.setQueryData<ProjectionResponse>(["projection"], (d) =>
    d?.moments?.now?.id === story.id
      ? {
          ...d,
          moments: {
            now: null,
            // A month's own story stays on its month, in Mês.
            recent: story.kind === "mes" ? d.moments.recent : [story, ...d.moments.recent],
          },
        }
      : d,
  );
  void api.seeMoment(story.id).catch(() => undefined);
};

/**
 * The day's moment in Hoje (specs/009-momentos): on the day's first normal opening it takes the
 * screen by itself; any other time it waits in a line at the top. `story` is the screen while open.
 */
export const useMoment = () => {
  const queryClient = useQueryClient();
  const { data, dataUpdatedAt } = useProjection();
  const now = data?.moments?.now ?? null;
  const waiting = now && !wasTold(now.id) ? now : null;
  const offline = data?.offline === true;
  const [open, setOpen] = useState<StoryData | null>(null);
  const show = (s: StoryData) => {
    setOpen(s);
    momentSeen(queryClient, s);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked once for each reading
  useEffect(() => {
    if (!data || offline) return;
    // Told here, and the Worker did not hear of it: said again, or the next one never comes.
    if (now && !waiting) void api.seeMoment(now.id).catch(() => undefined);
    if (!takeArrival(dataUpdatedAt)) return;
    if (waiting) show(waiting);
  }, [dataUpdatedAt]);
  // What opened it is gone from the screen: the keyboard lands on the day's answer.
  const closed = useRef(false);
  useEffect(() => {
    if (open || !closed.current) return;
    closed.current = false;
    if (document.activeElement === document.body)
      document.getElementById("h-dial")?.focus({ preventScroll: true });
  }, [open]);
  return {
    waiting,
    show: () => {
      if (waiting) show(waiting);
    },
    dismiss: () => {
      if (waiting) momentSeen(queryClient, waiting);
    },
    story: open && (
      <Story
        story={open}
        onClose={() => {
          setOpen(null);
          closed.current = true;
        }}
      />
    ),
  };
};

/** The line that opens the story, and the cross that sets it aside for good. */
export const MomentLine = ({
  name,
  onOpen,
  onGone,
}: {
  name: string;
  onOpen: () => void;
  /** Told where the line stands, before it goes, so the keyboard can land next to it. */
  onGone: (line: Element | null) => void;
}) => {
  useValuesHidden();
  return (
    <aside className="moment-line" aria-label="Momento">
      <button type="button" className="moment-open" onClick={onOpen}>
        <IconPlay />
        <span>
          {maskMoney(name)}
          <span aria-hidden="true">{"\u00a0›"}</span>
        </span>
      </button>
      <button
        type="button"
        className="icon moment-close"
        aria-label="Dispensar"
        title="Dispensar"
        onClick={(e) => onGone(e.currentTarget.closest(".moment-line"))}
      >
        <IconClose />
      </button>
    </aside>
  );
};
