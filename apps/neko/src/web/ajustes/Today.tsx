import type { CanSpend } from "@neko/engine";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useId, useState } from "react";
import type { AjustesView } from "../../shared/screens.ts";
import { answerOf, barOf } from "../Answer.tsx";
import { Bar } from "../Figures.tsx";
import { money } from "../format.ts";
import { IconInfo } from "../icons.tsx";
import { AmountSheet } from "./AmountSheet.tsx";
import { Line, NOT_SAVED, usePatch } from "./parts.tsx";

/** Hoje's top as it is with what is chosen now, small and in the colour of its state. */
const Preview = ({ cs }: { cs: CanSpend | null }) => {
  const a = cs && answerOf(cs);
  return (
    <section
      className="state-top today-preview"
      data-tone={a?.tone ?? "neutral"}
      data-settled=""
      aria-label="Assim fica o topo de Hoje"
    >
      <p>Assim fica o topo de Hoje</p>
      {cs && a ? (
        <>
          <p className="today-preview-line">
            <span>{a.title}</span> <b>{money(a.amount)}</b>
          </p>
          <Bar {...barOf(cs)} />
        </>
      ) : (
        <p>Nenhum cartão para acompanhar ainda</p>
      )}
    </section>
  );
};

/** One of two ways to follow the month, with what it does and its own value under it. */
const Choice = ({
  name,
  title,
  text,
  chosen,
  busy,
  onChoose,
  children,
}: {
  name: string;
  title: string;
  text: string;
  chosen: boolean;
  busy: boolean;
  onChoose: () => void;
  children?: ReactNode;
}) => {
  const id = useId();
  return (
    <div className="choice-card">
      <label>
        <input
          type="radio"
          name={name}
          checked={chosen}
          aria-describedby={id}
          aria-disabled={busy || undefined}
          onChange={() => {
            if (!busy) onChoose();
          }}
        />
        <span>
          <b>{title}</b>
          <span id={id}>{text}</span>
        </span>
      </label>
      {children && <div className="choice-extra">{children}</div>}
    </div>
  );
};

/** The ceiling taken off in this visit, so choosing it again starts from it. */
let lastCeiling: number | null = null;

export const Today = ({ v }: { v: AjustesView }) => {
  const { settings: s, previsto } = v;
  const id = useId();
  const [asking, setAsking] = useState<"teto" | "diario" | null>(null);
  const mode = usePatch();
  const card = usePatch();
  const on = previsto?.on === true;
  const ceiling =
    mode.isPending && mode.variables.cycleBudget === null ? null : (s.cycleBudget ?? null);
  const usual = (card.isPending ? card.variables.usualCard : s.usualCard) ?? "";
  const names = v.cards.map((c) => c.name);
  return (
    <div className="set-page">
      <Preview cs={v.canSpend} />
      {on && (
        <p className="set-note">
          <IconInfo />
          <span>
            O Diário previsto está ligado e passa na frente do que você escolher aqui.{" "}
            <Link to="/ajustes" search={{ p: "planilha" }} className="text-link">
              Ver Planilha
            </Link>
          </span>
        </p>
      )}
      {/* With the Diário previsto on, neither is what Hoje shows now: said, and not in jade. */}
      <fieldset className="choice-cards" data-waiting={on || undefined}>
        <legend>
          {on
            ? "Com o Diário previsto desligado, Hoje mostra"
            : "O que o número grande de Hoje mostra"}
        </legend>
        <Choice
          name={`${id}-mode`}
          title="Quanto ainda cabe no teto"
          text="Conta as suas faturas do mês seguinte e os Pix e débitos do mês que não estavam na planilha, e mostra quanto falta para o teto."
          chosen={ceiling !== null}
          busy={mode.isPending}
          onChoose={() => setAsking("teto")}
        >
          {ceiling !== null && (
            <p className="choice-value">
              <b>Teto de {money(ceiling)}</b>
              <button
                type="button"
                className="text-link"
                aria-haspopup="dialog"
                aria-label="Trocar o teto"
                onClick={() => setAsking("teto")}
              >
                Trocar
              </button>
            </p>
          )}
        </Choice>
        <Choice
          name={`${id}-mode`}
          title="A fatura do cartão principal"
          text="Sem teto. Hoje acompanha só a fatura aberta de um cartão."
          chosen={ceiling === null}
          busy={mode.isPending}
          onChoose={() => {
            lastCeiling = s.cycleBudget;
            mode.mutate({ cycleBudget: null });
          }}
        >
          <label className="choice-value">
            <span className="muted">Cartão principal</span>
            <select
              className="set-select"
              value={usual}
              aria-disabled={card.isPending || undefined}
              onChange={(e) => {
                if (!card.isPending) card.mutate({ usualCard: e.target.value || null });
              }}
            >
              <option value="">{v.autoCard ? `Automático (${v.autoCard})` : "Automático"}</option>
              {names.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </Choice>
      </fieldset>
      {(mode.isError || card.isError) && (
        <p className="hint error" role="alert">
          {NOT_SAVED}
        </p>
      )}
      {!on && (
        <>
          <div className="panel set-rows">
            <Line
              title="Gasto por dia"
              sub={`${money(s.dailyForecast ?? v.dailyAuto)}, ${s.dailyForecast === null ? "da planilha" : "escolhido por você"}. É o ritmo do cartão principal`}
            >
              <button
                type="button"
                className="text-link"
                aria-haspopup="dialog"
                aria-label="Trocar o gasto por dia"
                onClick={() => setAsking("diario")}
              >
                Trocar
              </button>
            </Line>
          </div>
          <p className="set-note">
            <IconInfo />
            <span>
              Se você ligar o Diário previsto, ele passa na frente do teto.{" "}
              <Link to="/ajustes" search={{ p: "planilha" }} className="text-link">
                Ver Planilha
              </Link>
            </span>
          </p>
        </>
      )}
      <AmountSheet
        open={asking === "teto"}
        onClose={() => setAsking(null)}
        title="Teto do mês"
        hint="Para cartões, Pix e débito do mês. As contas da planilha ficam de fora."
        example="2.500,00"
        unit="por mês"
        initial={s.cycleBudget ?? lastCeiling}
        change={(cents) => ({ cycleBudget: cents })}
      />
      <AmountSheet
        open={asking === "diario"}
        onClose={() => setAsking(null)}
        title="Gasto por dia"
        hint="Quanto um dia seu costuma custar. Sem um valor seu, o Neko usa o da planilha."
        example="177,00"
        unit="por dia"
        initial={s.dailyForecast}
        change={(cents) => ({ dailyForecast: cents })}
        clear={s.dailyForecast !== null && "Usar o da planilha"}
      />
    </div>
  );
};
