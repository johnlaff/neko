import { useState } from "react";
import type { UserSettings } from "../api.ts";
import { resetHints } from "../Hint.tsx";
import { IconChevron } from "../icons.tsx";
import { IDEAS, LEARN_INTRO } from "../learn.ts";
import { Group, Line, NOT_SAVED, usePatch } from "./parts.tsx";

/** Every idea the tips teach, one press each, for whoever skipped a tip or wants it again. */
export const Help = ({ settings: s }: { settings: UserSettings }) => {
  const [reset, setReset] = useState(false);
  // Conferência points set aside on Hoje come back here, all at once, whenever wanted.
  const restore = usePatch();
  return (
    <div className="set-page">
      <Group id="g-learn" title="Como o Neko calcula">
        <div className="panel learn">
          <p className="learn-text">{LEARN_INTRO}</p>
          {IDEAS.map((idea) => (
            <details key={idea.title} className="formula">
              <summary>
                <IconChevron />
                {idea.title}
              </summary>
              <p>{idea.body}</p>
            </details>
          ))}
        </div>
      </Group>
      <Group id="g-tips" title="Dicas">
        <ul className="panel set-rows">
          <li>
            <Line
              title="Dicas nas telas"
              sub={
                <span role="status">
                  {reset ? "Elas voltam, uma por visita" : "Aparecem uma vez e somem"}
                </span>
              }
            >
              <button
                type="button"
                className="text-link"
                aria-disabled={reset || undefined}
                onClick={() => {
                  resetHints();
                  setReset(true);
                }}
              >
                Rever dicas
              </button>
            </Line>
          </li>
          {(s.reviewed.length > 0 || restore.isSuccess) && (
            <li>
              <Line
                title="Pontos conferidos"
                sub={
                  <span role="status">
                    {restore.isSuccess
                      ? "Eles voltam em Hoje"
                      : `${s.reviewed.length === 1 ? "1 escondido" : `${s.reviewed.length} escondidos`} em Hoje`}
                  </span>
                }
                error={restore.isError && NOT_SAVED}
              >
                <button
                  type="button"
                  className="text-link"
                  aria-disabled={restore.isPending || restore.isSuccess || undefined}
                  onClick={() => {
                    if (!restore.isPending && !restore.isSuccess) restore.mutate({ reviewed: [] });
                  }}
                >
                  Mostrar de novo
                </button>
              </Line>
            </li>
          )}
        </ul>
      </Group>
      {/* Only where there is a keyboard to press them (styles.css). */}
      <div className="keys-only">
        <Group id="g-shortcuts" title="Teclas" note="Para desligar, abra Notificações e atalhos.">
          <dl className="panel ledger keys">
            {(
              [
                ["Trocar de tela", ["1", "2", "3"]],
                ["Ajustes, em Hoje", ["4"]],
                ["Ler a planilha", ["R"]],
                ["Lançar", ["L"]],
                ["Trocar o mês", ["←", "→"]],
                ["Esconder os valores", ["V"]],
                ["Mia", ["M"]],
                ["Escrever para a Mia", ["/"]],
                ["Voltar", ["Esc"]],
              ] as const
            ).map(([what, keys]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>
                  {keys.map((k) => (
                    <kbd key={k}>{k}</kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </Group>
      </div>
    </div>
  );
};
