import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { api, type MiaStatus } from "../api.ts";
import { BrandMark } from "../BrandMark.tsx";
import { IconCheck, IconChevronLeft, IconClock, IconCloud, IconTable } from "../icons.tsx";
import { useBack } from "./Head.tsx";
import { ABOUT } from "./text.ts";

const ICON = {
  planilha: <IconTable />,
  nuvem: <IconCloud />,
  relogio: <IconClock />,
  certo: <IconCheck />,
} as const;

/**
 * What she reads, who gets it and what is kept: before the first conversation (`first`, with
 * Começar), and from Ajustes whenever wanted.
 */
export const About = ({ first = false }: { first?: boolean }) => {
  const queryClient = useQueryClient();
  const back = useBack(first ? "/" : "/mia");
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const start = useMutation({
    mutationFn: () => api.saveMiaPrefs({ sobre: true }),
    onSuccess: (prefs) =>
      queryClient.setQueryData<MiaStatus>(["mia"], (s) => (s ? { ...s, ...prefs } : s)),
  });
  return (
    <>
      <header className="mia-bar plain">
        <button
          type="button"
          className="soft round"
          onClick={back}
          aria-label="Voltar"
          aria-keyshortcuts="Escape"
          title="Voltar (Esc)"
        >
          <IconChevronLeft />
        </button>
      </header>
      <div className="mia-body mia-pages mia-about">
        <BrandMark width={56} className="mia-mark" />
        <h1 ref={title} tabIndex={-1}>
          {ABOUT.title}
        </h1>
        <ul>
          {ABOUT.rows.map((r) => (
            <li key={r.title}>
              <span className="mia-about-icon" aria-hidden="true">
                {ICON[r.icon]}
              </span>
              <div>
                <h2>{r.title}</h2>
                <p>{r.text}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="mia-about-foot">
          {start.isError && (
            <p className="setting-error" role="alert">
              Não salvou. Tente de novo.
            </p>
          )}
          {first && (
            <button type="button" disabled={start.isPending} onClick={() => start.mutate()}>
              {ABOUT.start}
            </button>
          )}
          <a className="text-link" href="/privacidade" target="_blank" rel="noreferrer">
            {ABOUT.policy}
          </a>
        </div>
      </div>
    </>
  );
};
