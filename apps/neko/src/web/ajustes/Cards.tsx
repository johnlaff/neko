import type { CardConfig } from "@neko/engine";
import { useEffect, useId, useRef, useState } from "react";
import { ownerOfCard } from "../../shared/people.ts";
import type { AjustesView } from "../../shared/screens.ts";
import { Board } from "../Board.tsx";
import { CardAvatar } from "../CardAvatar.tsx";
import { IconCheck } from "../icons.tsx";
import { NOT_SAVED, SwitchLine, usePatch } from "./parts.tsx";

/** The day a bill closes: Neko guesses it from the due day until the owner says. */
const Closing = ({ c, onDone }: { c: CardConfig; onDone: () => void }) => {
  const id = useId();
  const [typed, setTyped] = useState(String(c.closingDay));
  const [tried, setTried] = useState(false);
  const save = usePatch();
  const day = /^\d{1,2}$/.test(typed.trim()) ? Number(typed) : 0;
  const good = day >= 1 && day <= 31;
  const bad = tried && !good;
  const send = (closingDay: number | null) => {
    if (save.isPending) return;
    save.mutate({ card: { name: c.name, dueDay: c.dueDay, closingDay } }, { onSuccess: onDone });
  };
  return (
    <form
      className="closing-box"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (good) send(day);
      }}
    >
      <p id={`${id}-q`}>Em que dia a fatura do {c.name} fecha?</p>
      <div className="closing-ask">
        <label className="box-field">
          <span>Dia</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={2}
            value={typed}
            aria-invalid={bad}
            aria-describedby={`${id}-q${bad ? ` ${id}-e` : ""}`}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => setTried(true)}
          />
        </label>
        <button type="submit" aria-disabled={save.isPending || undefined}>
          {save.isPending ? "Salvando…" : c.closingEstimated ? "Confirmar" : "Salvar"}
        </button>
      </div>
      {bad && (
        <p id={`${id}-e`} className="hint error" role="alert">
          Use um dia de 1 a 31
        </p>
      )}
      {save.isError && (
        <p className="hint error" role="alert">
          {NOT_SAVED}
        </p>
      )}
      <p className="hint">
        {c.closingEstimated
          ? "Até você confirmar, este cartão não aparece no Lançar à mão."
          : "Está na fatura, como data de fechamento ou melhor dia de compra."}
      </p>
      {!c.closingEstimated && (
        <button type="button" className="text-link" onClick={() => send(null)}>
          Não sei, usar um dia estimado
        </button>
      )}
    </form>
  );
};

const Card = ({ c, v }: { c: CardConfig; v: AjustesView }) => {
  const [open, setOpen] = useState(false);
  const save = usePatch();
  const saved = v.settings.othersCards.includes(c.name);
  const others = save.isPending ? !saved : saved;
  const owner = saved ? ownerOfCard(c.name, v.people) : null;
  const article = useRef<HTMLElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  const drawn = useRef(false);
  // The field that was answered is gone, and the keyboard with it: it stays on this card.
  // biome-ignore lint/correctness/useExhaustiveDependencies: what makes the field come or go.
  useEffect(() => {
    if (drawn.current && (!document.activeElement || document.activeElement === document.body))
      (change.current ?? article.current)?.focus({ preventScroll: true });
    drawn.current = true;
  }, [c.closingEstimated, open]);
  return (
    <article ref={article} tabIndex={-1} className="panel card-set" aria-label={c.name}>
      <div className="set-line">
        <CardAvatar name={c.name} />
        <span className="nav-row-text">
          <b>{c.name}</b>
          <span>
            {c.closingEstimated
              ? `Vence dia ${c.dueDay}`
              : `Vence dia ${c.dueDay} · fecha dia ${c.closingDay}`}
          </span>
        </span>
        {c.closingEstimated ? (
          <span className="chip warn ask">A confirmar</span>
        ) : (
          <>
            <span className="confirmed">
              <IconCheck />
              <span className="sr-only">Fechamento confirmado</span>
            </span>
            <button
              ref={change}
              type="button"
              className="text-link"
              aria-expanded={open}
              aria-label={
                open
                  ? `Fechar sem trocar o dia do ${c.name}`
                  : `Trocar o dia em que o ${c.name} fecha`
              }
              onClick={() => setOpen((x) => !x)}
            >
              {open ? "Fechar" : "Trocar"}
            </button>
          </>
        )}
      </div>
      {(c.closingEstimated || open) && (
        <Closing key={`${c.closingEstimated}`} c={c} onDone={() => setOpen(false)} />
      )}
      <SwitchLine
        title="Cartão de outra pessoa"
        sub={owner ? `De ${owner}. Fica fora do teto e do Diário` : "Fica fora do teto e do Diário"}
        error={save.isError && NOT_SAVED}
        on={others}
        busy={save.isPending}
        onChange={(on) => save.mutate({ card: { name: c.name, others: on } })}
      />
    </article>
  );
};

export const Cards = ({ v }: { v: AjustesView }) => {
  if (v.cards.length === 0)
    return (
      <section className="panel">
        <p className="muted">
          Nenhum cartão na planilha. Eles aparecem aqui quando uma nota de Saída tiver uma fatura.
        </p>
      </section>
    );
  const names = v.cards.map((c) => c.name);
  const half = Math.ceil(names.length / 2);
  return (
    <section className="set-group" aria-labelledby="g-cards">
      <h2 id="g-cards">Seus cartões</h2>
      <Board
        panels={Object.fromEntries(v.cards.map((c) => [c.name, <Card key={c.name} c={c} v={v} />]))}
        two={[names.slice(0, half), names.slice(half)]}
      />
    </section>
  );
};
