import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import type { PrevistoView } from "../shared/types.ts";
import { AmountInput } from "./AmountInput.tsx";
import { ApiError, api, once, reasonOf } from "./api.ts";
import { money, shortDate, toCents } from "./format.ts";
import { IconChevron, IconToday } from "./icons.tsx";
import { showToast } from "./lancar/launch.tsx";

/**
 * The Diário previsto (specs/005-lancamentos, Fase 3): a switch in Ajustes that fills the days
 * ahead with what a usual day costs, and the review on Hoje every 3 months. The values come from
 * the Worker; nothing here computes one.
 */

const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");

const nearest = (el: Element | null) => el?.scrollIntoView({ block: "nearest" });

const useSetPrevisto = (onDone: () => void) => {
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
  });
};

const failure = reasonOf;

/** The review leaves once answered: the keyboard goes on to the next days, not back to the top. */
const handOff = () => requestAnimationFrame(() => document.getElementById("h-next")?.focus());

/** Ajustes › Planilha: on, off, and the value per day. */
export const PrevistoSetting = ({
  previsto: p,
  writing,
}: {
  previsto: PrevistoView;
  writing: boolean;
}) => {
  const id = useId();
  const [open, setOpen] = useState<"on" | "off" | null>(null);
  const [typed, setTyped] = useState("");
  const run = useSetPrevisto(() => close());
  const amount = toCents(typed);
  // As in Ritmo, a wrong value is pointed out once you leave the field, not while typing.
  const [left, setLeft] = useState(false);
  const bad = left && typed.trim() !== "" && (amount === null || amount <= 0);
  const actions = useRef<HTMLDivElement>(null);
  // The form or the off confirmation opens below the switch and grows (Como é calculado opening, a
  // wrong value, a failure): whenever its size changes, keep its buttons above the dock.
  const form = useRef<HTMLFormElement>(null);
  const off = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = open === "on" ? form.current : open === "off" ? off.current : null;
    if (!el) return;
    const keep = new ResizeObserver(() => nearest(actions.current));
    keep.observe(el);
    return () => keep.disconnect();
  }, [open]);
  useEffect(() => {
    if (open === "off") {
      off.current?.focus({ preventScroll: true });
      nearest(off.current);
    }
  }, [open]);
  // On a failure, focus goes to the reason.
  const failed = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (run.isError) failed.current?.focus({ preventScroll: true });
  }, [run.isError]);
  // Closing puts focus back on the switch, not on the page, once the switch takes it again.
  const toggle = useRef<HTMLInputElement>(null);
  const refocus = useRef(false);
  const close = () => {
    refocus.current = true;
    setOpen(null);
  };
  useEffect(() => {
    if (open !== null || run.isPending || !refocus.current) return;
    refocus.current = false;
    toggle.current?.focus({ preventScroll: true });
  }, [open, run.isPending]);
  const start = () => {
    const value = p.on ? p.value : (p.suggestion?.perDay ?? 0);
    setTyped(value > 0 ? reais(value) : "");
    setLeft(false);
    run.reset();
    setOpen("on");
  };
  const s = p.suggestion;
  return (
    <>
      <label className="setting">
        <span className="label">
          Diário previsto
          <span className="sub" aria-live="polite">
            {!writing
              ? "Ligue Lançar pelo Neko para usar"
              : open === "off"
                ? "Confirme abaixo para desligar"
                : p.on
                  ? `${money(p.value)} por dia nos dias que vêm`
                  : "Desligado"}
          </span>
        </span>
        <input
          type="checkbox"
          ref={toggle}
          role="switch"
          className="switch"
          aria-checked={p.on}
          checked={p.on}
          disabled={!writing || run.isPending}
          onChange={(e) => {
            if (e.target.checked) start();
            else {
              run.reset();
              setOpen("off");
            }
          }}
        />
      </label>
      {p.on && writing && open === null && (
        <button type="button" className="setting quiet" onClick={start}>
          Trocar o valor
        </button>
      )}
      {open === "on" && (
        <form
          ref={form}
          className="sim entry previsto"
          aria-label="Diário previsto"
          onSubmit={(e) => {
            e.preventDefault();
            setLeft(true);
            if (amount !== null && amount > 0 && !run.isPending) run.mutate(amount);
          }}
        >
          {!s && (
            <p className="q-lines">
              <span>
                A sugestão aparece quando o Neko tiver 4 semanas dos seus bancos. Até lá, digite o
                valor.
              </span>
            </p>
          )}
          {s && (
            <>
              <p className="q-lines">
                <span>Pelo banco, um dia seu custa {money(s.perDay)}.</span>
              </p>
              <details className="formula">
                <summary>
                  <IconChevron />
                  Como é calculado
                </summary>
                <p>
                  Desde {shortDate(s.from)}: {money(s.cards)} em compras nos seus cartões e{" "}
                  {money(s.pix)} em Pix e débito, sem o que a planilha já planeja, divididos por{" "}
                  {s.days} dias. Compra parcelada conta inteira no dia em que foi feita.
                </p>
              </details>
            </>
          )}
          <label className="field" htmlFor={`${id}-v`}>
            Valor por dia
          </label>
          <span className="affix big">
            <span aria-hidden="true">R$</span>
            <AmountInput
              id={`${id}-v`}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={typed}
              aria-invalid={bad}
              aria-describedby={bad ? `${id}-e` : undefined}
              onChange={(e) => setTyped(e.target.value)}
              onBlur={() => setLeft(true)}
            />
          </span>
          {bad && (
            <p id={`${id}-e`} className="hint error">
              Use um valor como 95,00
            </p>
          )}
          <p className="hint">
            Cada dia de hoje até dezembro de {p.lastYear} recebe esse valor no Diário, com a nota
            Previsto. O que você escreveu no Diário fica como está.
          </p>
          {run.isError && (
            <p className="setting-error" role="alert" tabIndex={-1} ref={failed}>
              {failure(run.error)}
            </p>
          )}
          <div className="actions" ref={actions}>
            {/* aria-disabled while writing keeps focus on the button, so Gravando… is read */}
            <button
              type="submit"
              disabled={amount === null || amount <= 0}
              aria-disabled={run.isPending}
            >
              {run.isPending ? "Gravando…" : p.on ? "Trocar" : "Preencher"}
            </button>
            <button
              type="button"
              className="ghost"
              aria-disabled={run.isPending}
              onClick={() => run.isPending || close()}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
      {open === "off" && (
        <section
          className="sim entry previsto"
          aria-label="Desligar o Diário previsto"
          tabIndex={-1}
          // Focused on open: a screen reader reads what turning it off does, not just the switch.
          ref={off}
        >
          <p className="hint">
            O previsto sai dos dias que vêm. O que você escreveu no Diário fica como está.
          </p>
          {run.isError && (
            <p className="setting-error" role="alert" tabIndex={-1} ref={failed}>
              {failure(run.error)}
            </p>
          )}
          <div className="actions" ref={actions}>
            <button
              type="button"
              aria-disabled={run.isPending}
              onClick={() => run.isPending || run.mutate(0)}
            >
              {run.isPending ? "Apagando…" : "Apagar o previsto"}
            </button>
            <button
              type="button"
              className="ghost"
              aria-disabled={run.isPending}
              onClick={() => run.isPending || close()}
            >
              Cancelar
            </button>
          </div>
        </section>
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
                    <Link to="/ajustes">Lançar pelo Neko em Ajustes</Link>.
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
