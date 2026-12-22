import { useEffect, useRef, useState } from "react";
import type { StoryPage } from "../../shared/types.ts";
import { Sheet } from "../Sheet.tsx";
import { drawPicture, type Picture, sharePicture } from "./picture.ts";

/**
 * A story's page as a picture (specs/009-momentos): seen first, then shared. It says the
 * achievement, never an amount; the amounts go only when asked for here, one picture at a time.
 */

const pictureOf = (page: StoryPage, label: string, amounts: boolean): Picture => {
  const s = page.share;
  const bars = s?.bars && page.figure?.kind === "bars" ? page.figure.bars : undefined;
  if (amounts) return { title: label, lines: [page.title], note: page.text, bars };
  if (!s) return { title: label, lines: [page.title] };
  return s.lines.length > 0
    ? { title: s.title, lines: s.lines, bars }
    : { title: label, lines: [s.title], bars };
};

const Preview = ({ page, label }: { page: StoryPage; label: string }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const [amounts, setAmounts] = useState(false);
  const [state, setState] = useState<"drawing" | "ready" | "sharing" | "failed">("drawing");
  const picture = pictureOf(page, label, amounts);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    setState("drawing");
    drawPicture(canvas, pictureOf(page, label, amounts)).then(
      () => setState("ready"),
      (e) => {
        console.warn("share card", e);
        setState("failed");
      },
    );
  }, [page, label, amounts]);
  const share = async () => {
    if (!ref.current) return;
    setState("sharing");
    await sharePicture(ref.current, picture.title).then(
      () => setState("ready"),
      (e) => {
        console.warn("share card", e);
        setState("failed");
      },
    );
  };
  return (
    <>
      <canvas
        ref={ref}
        className="share-preview"
        role="img"
        aria-label={[picture.title, ...picture.lines, picture.note].filter(Boolean).join(". ")}
      />
      {state === "failed" && (
        <p className="setting-error" role="status">
          A imagem não foi criada. Feche e tente de novo.
        </p>
      )}
      <label className="setting">
        <span className="label">
          Mostrar valores
          <span className="sub">
            {amounts ? "A imagem leva os valores em reais" : "A imagem não leva valores em reais"}
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          aria-checked={amounts}
          checked={amounts}
          onChange={(e) => setAmounts(e.target.checked)}
        />
      </label>
      <button type="button" disabled={state !== "ready"} onClick={share}>
        Compartilhar
      </button>
    </>
  );
};

export const ShareSheet = ({
  open,
  page,
  label,
  onClose,
}: {
  open: boolean;
  page: StoryPage;
  label: string;
  onClose: () => void;
}) => (
  <Sheet open={open} title="Compartilhar" onClose={onClose}>
    <Preview page={page} label={label} />
  </Sheet>
);
