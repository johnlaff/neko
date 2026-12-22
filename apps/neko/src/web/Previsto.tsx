import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import type { PrevistoView } from "../shared/types.ts";
import { AmountInput } from "./AmountInput.tsx";
import { Line, SwitchLine, Tile } from "./ajustes/parts.tsx";
import { ApiError, api, once, reasonOf } from "./api.ts";
import { money, shortDate, toCents } from "./format.ts";
import { IconCheck, IconChevron, IconMonth, IconToday } from "./icons.tsx";
import { showToast } from "./lancar/launch.tsx";
import { Sheet } from "./Sheet.tsx";

/**
 * The Diário previsto (specs/005-lancamentos, Fase 3): a switch in Ajustes that fills the days
 * ahead with what a usual day costs, and the review on Hoje every 3 months. The values come from
 * the Worker; nothing here computes one.
 */

const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");

const useSetPrevisto = (onDone: () => void, seen = () => true) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (value: number) => {
      const r = await once(`previsto:${value}`, (id) => api.previsto(id, value));
      if (r.state !== "done")
        throw new ApiError(422, "write", r.error ?? "Não gravou. A planilha ficou como estava.");
      return { ...r, value };
    },
    onSuccess: (r) => {
      showToast({
        entryId: r.entryId,
        text:
          r.value > 0 ? `Diário previsto: ${money(r.value)} por dia` : "Diário previsto desligado",
      });
      onDone();
      queryClient.invalidateQueries();
    },
    // The sheet that would say it was closed halfway: the bar does.
    onError: (e) => {
      if (!seen()) showToast({ entryId: null, text: reasonOf(e) });
    },
  });
};

const failure = reasonOf;

/** The review leaves once answered: the keyboard goes on to the next days, not back to the top. */
const handOff = () => requestAnimationFrame(() => document.getElementById("h-next")?.focus());

/** The value per day, in a sheet: what the bank says a day costs, what will be written and where. */
const Fill = ({
  previsto: p,
  onDone,
  seen,
}: {
  previsto: PrevistoView;
  onDone: () => void;
  seen: () => boolean;
}) => {
  const id = useId();
  const s = p.suggestion;
  const start = p.on ? p.value : (s?.perDay ?? 0);
  const [typed, setTyped] = useState(start > 0 ? reais(start) : "");
  // A wrong value is pointed out once you leave the field, not while typing.
  const [left, setLeft] = useState(false);
  const run = useSetPrevisto(onDone, seen);
  const amount = toCents(typed);
  const good = amount !== null && amount > 0;
  const bad = left && typed.trim() !== "" && !good;
  // On a failure, focus goes to the reason.
  const failed = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (run.isError) failed.current?.focus();
  }, [run.isError]);
  return (
    <form
      className="amount-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setLeft(true);
        if (good && !run.isPending) run.mutate(amount);
      }}
    >
      <p className="muted">
        {s
          ? `Pelo banco, você gastou em média ${money(s.perDay)} por dia.`
          : "A sugestão aparece quando o Neko tiver 4 semanas dos seus bancos. Até lá, digite o valor."}
      </p>
      <span className="amount-box">
        <span aria-hidden="true">R$</span>
        <AmountInput
          aria-label="Valor por dia"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={typed}
          aria-invalid={bad}
          aria-describedby={bad ? `${id}-e` : undefined}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={() => setLeft(true)}
        />
        <span>por dia</span>
      </span>
      {bad && (
        <p id={`${id}-e`} className="hint error" role="alert">
          Use um valor como 95,00
        </p>
      )}
      {s && (
        <details className="formula">
          <summary>
            <IconChevron />
            Como é calculado
          </summary>
          <p>
            Desde {shortDate(s.from)}: {money(s.cards)} em compras nos seus cartões e {money(s.pix)}{" "}
            em Pix e débito, sem o que a planilha já planeja, divididos por {s.days} dias. Compra
            parcelada conta inteira no dia em que foi feita.
          </p>
        </details>
      )}
      <ul className="what-happens">
        <li>
          <IconMonth />
          <span>
            <b>De hoje até dezembro de {p.lastYear}</b>
            <span>
              {p.on ? "Os dias com a nota Previsto passam a" : "Os dias vazios do Diário recebem"}{" "}
              {good ? money(amount) : "esse valor"}
              {p.on ? "" : ", com a nota Previsto"}
            </span>
          </span>
        </li>
        <li>
          <IconCheck />
          <span>
            <b>O que você já escreveu fica</b>
            <span>{p.on ? "Só o previsto muda" : "Só os dias vazios são preenchidos"}</span>
          </span>
        </li>
      </ul>
      {run.isError && (
        <p className="setting-error" role="alert" tabIndex={-1} ref={failed}>
          {failure(run.error)}
        </p>
      )}
      {/* aria-disabled while writing keeps focus on the button, so Gravando… is read */}
      <button type="submit" disabled={!good} aria-disabled={run.isPending}>
        {run.isPending ? "Gravando…" : p.on ? "Trocar o valor" : "Preencher os dias vazios"}
      </button>
    </form>
  );
};

/** Turning it off takes the previsto out of the days ahead: asked first. */
const Clear = ({ onDone, seen }: { onDone: () => void; seen: () => boolean }) => {
  const run = useSetPrevisto(onDone, seen);
  const failed = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (run.isError) failed.current?.focus();
  }, [run.isError]);
  return (
    <div className="amount-form">
      <p id="previsto-off" className="muted">
        O previsto sai dos dias que vêm. O que você escreveu no Diário fica como está.
      </p>
      {run.isError && (
        <p className="setting-error" role="alert" tabIndex={-1} ref={failed}>
          {failure(run.error)}
        </p>
      )}
      <span className="confirm">
        <button type="button" className="ghost" onClick={onDone}>
          Cancelar
        </button>
        <button
          type="button"
          className="ghost danger"
          aria-disabled={run.isPending}
          onClick={() => run.isPending || run.mutate(0)}
        >
          {run.isPending ? "Apagando…" : "Apagar o previsto"}
        </button>
      </span>
    </div>
  );
};

/** Ajustes › Planilha e lançamentos: on, off, and the value per day. */
export const PrevistoSetting = ({
  previsto: p,
  writing,
}: {
  previsto: PrevistoView;
  writing: boolean;
}) => {
  const [open, setOpen] = useState<"on" | "off" | null>(null);
  const close = () => setOpen(null);
  /** Whether a sheet is still there to say how its write went. */
  const asking = useRef(false);
  useEffect(() => {
    asking.current = open !== null;
    return () => {
      asking.current = false;
    };
  }, [open]);
  const seen = () => asking.current;
  return (
    <>
      <li>
        <SwitchLine
          lead={
            <Tile tint="amber">
              <IconToday />
            </Tile>
          }
          title="Diário previsto"
          sub={
            !writing
              ? p.on
                ? "Ligado. Para mudar, ligue Lançar pelo Neko"
                : "Ligue Lançar pelo Neko para usar"
              : p.on
                ? `Preenche os dias que vêm até dezembro de ${p.lastYear}`
                : "Preenche os dias que vêm com o que você costuma gastar"
          }
          on={p.on}
          disabled={!writing}
          onChange={(on) => setOpen(on ? "on" : "off")}
        />
        <Sheet open={open === "on"} title="Diário previsto" onClose={close}>
          <Fill previsto={p} onDone={close} seen={seen} />
        </Sheet>
        <Sheet
          open={open === "off"}
          title="Desligar o Diário previsto?"
          onClose={close}
          alert
          describedBy="previsto-off"
        >
          <Clear onDone={close} seen={seen} />
        </Sheet>
      </li>
      {p.on && writing && (
        <li>
          <Line title="Valor por dia" sub={money(p.value)}>
            <button
              type="button"
              className="text-link"
              aria-haspopup="dialog"
              aria-label="Trocar o valor por dia"
              onClick={() => setOpen("on")}
            >
              Trocar
            </button>
          </Line>
        </li>
      )}
    </>
  );
};

/**
 * Hoje, every 3 months: what a day really cost beside the value, and whether to change it. Using
 * the real cost writes the days ahead, so it needs writing on; keeping writes nothing.
 */
export const PrevistoReview = ({
  previsto: p,
  writing,
}: {
  previsto: PrevistoView | undefined;
  writing: boolean;
}) => {
  const queryClient = useQueryClient();
  const change = useSetPrevisto(handOff);
  const keep = useMutation({
    mutationFn: api.keepPrevisto,
    onSuccess: () => {
      // The panel leaves with the next read: say why it went.
      showToast({ entryId: null, text: "Mantido. O Neko pergunta de novo em 3 meses" });
      handOff();
      queryClient.invalidateQueries();
    },
  });
  const r = p?.review;
  if (!p?.on || !r) return null;
  const busy = change.isPending || keep.isPending;
  const error = change.error ?? keep.error;
  return (
    <section className="panel" aria-labelledby="h-previsto">
      {/* The fact first, then why it asks and what Usar does before it is chosen (as on Android). */}
      <div className="review-head">
        <span className="row-icon" aria-hidden="true">
          <IconToday />
        </span>
        <div>
          <p className="meta">Diário previsto · a cada 3 meses</p>
          <h2 id="h-previsto">Seu dia tem custado {money(r.real)}</h2>
          <p className="muted">
            {r.real === p.value ? (
              `Desde ${shortDate(r.from)}, igual ao previsto.`
            ) : (
              <>
                Desde {shortDate(r.from)}. O previsto é {money(p.value)}.{" "}
                {writing ? (
                  `Usar grava o novo valor nos dias que vêm${p.lastYear > 0 ? `, até dezembro de ${p.lastYear}` : ""}.`
                ) : (
                  <>
                    Para usar o gasto real, ligue{" "}
                    <Link to="/ajustes" search={{ p: "planilha" }}>
                      Lançar pelo Neko em Ajustes
                    </Link>
                    .
                  </>
                )}
              </>
            )}
          </p>
        </div>
      </div>
      <div className="review-actions">
        {writing && r.real !== p.value && (
          <button type="button" aria-disabled={busy} onClick={() => busy || change.mutate(r.real)}>
            {change.isPending ? "Trocando…" : `Usar ${money(r.real)}`}
          </button>
        )}
        <button
          type="button"
          className="soft"
          aria-disabled={busy}
          onClick={() => busy || keep.mutate()}
        >
          Manter
        </button>
      </div>
      {error && (
        <p className="setting-error" role="alert">
          {failure(error)}
        </p>
      )}
    </section>
  );
};
