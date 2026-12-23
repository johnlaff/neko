import { Fragment, useEffect } from "react";
import type { Mia2Numero } from "../../shared/types.ts";
import { HIDDEN_MONEY, maskMoney, money, monthName } from "../format.ts";
import { MiaChart } from "../MiaChart.tsx";
import { mixNumber, useMorph } from "../useMorph.ts";
import { Noted, PayChoice, Proposal } from "./Cards.tsx";
import { moving, PacedText, useMoving } from "./Rich.tsx";
import { type Part, type PartOf, seenParts, type Turn } from "./store.ts";
import { type Purchase, purchaseLabel, STOPPED_VALUES, VERDICT } from "./text.ts";

/** What an answer is made of, in the order she gave it. */

/** The last purchase an answer checked. */
export const verdictIn = (t: Turn | undefined) =>
  t?.parts.findLast((p): p is PartOf<"veredito"> => p.t === "veredito");

/**
 * The purchase to ask next about: the last answer's, or, after a follow-up that failed or was
 * stopped, the one before it, so its ways on are not lost.
 */
export const lastPurchase = (turns: readonly Turn[]): Purchase | undefined => {
  for (const t of [...turns].reverse()) {
    const v = verdictIn(t);
    if (v || (t.end !== "falhou" && t.end !== "rede" && t.end !== "parou")) return v;
  }
  return undefined;
};

/** The screens an answer's checked values came from, two at most, as quiet ways out. */
export const waysOut = (t: Turn) => {
  const seen = new Map<
    string,
    { key: string; tela: "faturas" | "mes"; mes?: string | undefined; label: string }
  >();
  for (const p of t.parts) {
    const values =
      p.t === "mensagem" ? Object.values(p.valores ?? {}) : p.t === "numeros" ? p.numeros : [];
    for (const v of values.map((x) => ({ conferido: true, ...x }))) {
      if (!v.conferido || (v.tela !== "faturas" && v.tela !== "mes")) continue;
      const key = `${v.tela}:${v.mes ?? ""}`;
      if (seen.has(key)) continue;
      const label =
        v.tela === "faturas"
          ? "Ver faturas"
          : v.mes
            ? `Ver ${monthName(Number(v.mes.slice(5, 7)))}`
            : "Ver o mês";
      seen.set(key, { key, tela: v.tela, mes: v.mes, label });
    }
  }
  return [...seen.values()].slice(0, 2);
};

const AMOUNT = /[−-]?\s?R\$\s?[−-]?\s?[\d.,]*\d|\d[ \t\u00A0\u202F]+pontos?\b/;

/** The values of one piece of her text that came from nowhere. */
const unchecked = (p: PartOf<"mensagem">) =>
  Object.entries(p.valores ?? {}).flatMap(([k, v]) => (v.conferido ? [] : [k]));

/** Whether a stopped answer has values she never got to check. */
export const stoppedValues = (t: Turn) =>
  t.end === "parou" &&
  t.parts.some((p) => p.t === "mensagem" && p.valores === null && AMOUNT.test(p.texto));

/**
 * A number of her board, counting up from zero as it arrives, as the Neko's figures do (an answer
 * already read shows still). Plain, not a link: where it came from is in the ways out under it.
 */
const Figure = ({ x, count, hidden }: { x: Mia2Numero; count: boolean; hidden: boolean }) => {
  const cents = Math.round(x.valor * 100);
  const { from, to, e } = useMorph(cents, String(cents), mixNumber, count ? 0 : undefined);
  // Hidden, a value says nothing, not even its sign. A screen reader hears the value, never the count.
  return (
    <div>
      <dt>{maskMoney(x.rotulo)}</dt>
      <dd className={cents < 0 && !hidden ? "neg" : undefined}>
        {hidden ? (
          HIDDEN_MONEY
        ) : (
          <>
            <span aria-hidden="true">{money(Math.round(mixNumber(from, to, e)))}</span>
            <span className="sr-only">{money(cents)}</span>
          </>
        )}
      </dd>
      {x.nota && <dd className="fig-note">{maskMoney(x.nota)}</dd>}
    </div>
  );
};

/** Her board: two to four numbers side by side, a short label over each, every one checked. */
const Board = ({
  id,
  numeros,
  count,
  hidden,
}: {
  id: string;
  numeros: readonly Mia2Numero[];
  count: boolean;
  hidden: boolean;
}) => {
  useEffect(() => {
    seenParts.add(id);
  }, [id]);
  return (
    <dl className="panel figures mia-numbers">
      {numeros.map((x, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one board, in the order she gave
        <Figure key={i} x={x} count={count} hidden={hidden} />
      ))}
    </dl>
  );
};

/**
 * "Posso comprar?": the Neko's verdict, never her words, in a neutral pill with the tone in its dot,
 * and the purchase as checked beside it; her text under them gives the reason.
 */
const Verdict = ({ v, hidden }: { v: Purchase; hidden: boolean }) => (
  <p className="mia-verdict">
    <span className={`mia-pill ${VERDICT[v.veredito].tone}`}>
      <span className="sr-only">Veredito do Neko: </span>
      {VERDICT[v.veredito].word}
    </span>
    <span className="mia-verdict-what">{purchaseLabel(v, hidden)}</span>
  </p>
);

/** The note under a text that names the values which came from nowhere. */
const Loose = ({ id, values, hidden }: { id: string; values: string[]; hidden: boolean }) => (
  <p className="mia-note warn" id={id}>
    {hidden ? (
      values.length > 1 ? (
        "Alguns valores não estão"
      ) : (
        "Um valor não está"
      )
    ) : (
      <>
        {values.map((v, i) => (
          <Fragment key={v}>
            {i > 0 && ", "}
            <span className="mia-value unchecked">{v}</span>
          </Fragment>
        ))}
        {values.length > 1 ? " não estão" : " não está"}
      </>
    )}{" "}
    nos números do Neko. Confira antes de usar.
  </p>
);

/** Her answer's pieces, each text followed by the note on its values that came from nowhere. */
export const Answer = ({
  t,
  working,
  hidden,
  paced,
  table,
  onPay,
}: {
  t: Turn;
  working: boolean;
  hidden: boolean;
  /** Asked here and now: her words come at reading pace (not an answer already read). */
  paced: boolean;
  /** The charts' values as tables, asked for under the answer: its id, or null while closed. */
  table: string | null;
  /** How to pay, answered on her card; null once the conversation went on. */
  onPay: ((answer: string) => void) | null;
}) => {
  useMoving();
  const stoppedNote = stoppedValues(t) ? `mia-stopped-${t.n}` : undefined;
  // Her pieces come in order: a chart, or her next text, waits for the words before it.
  const shown = t.parts.findIndex((p) => moving.has(`${t.n}:${p.id}`));
  const lastItem = t.parts.findLast((p) => p.t === "lancamento")?.id;
  const firstChart = t.parts.find((p) => p.t === "grafico")?.id;
  const piece = (p: Part) => {
    const id = `${t.n}:${p.id}`;
    switch (p.t) {
      case "grafico":
        return (
          <MiaChart
            grafico={p.grafico}
            table={table !== null}
            tableId={p.id === firstChart ? (table ?? undefined) : undefined}
          />
        );
      case "veredito":
        return <Verdict v={p} hidden={hidden} />;
      case "numeros":
        return (
          <Board id={id} numeros={p.numeros} count={paced && !seenParts.has(id)} hidden={hidden} />
        );
      case "escolha":
        return onPay && !working ? <PayChoice cartao={p.cartao} onPick={onPay} /> : null;
      case "lancamento":
        return <Proposal part={p} last={p.id === lastItem} settled={!working} />;
      case "anotei":
        return <Noted part={p} />;
      case "mensagem": {
        const stopped = t.end === "parou" && p.valores === null;
        // Her values are checked once her text is whole: the note may show then, with what follows.
        const loose = unchecked(p);
        const note = stopped
          ? stoppedNote
          : loose.length > 0
            ? `mia-note-${t.n}-${p.id}`
            : undefined;
        return (
          <PacedText
            id={id}
            texto={p.texto}
            done={p.valores !== null || !working}
            // Parar keeps what she wrote, all of it, at once; what was shown once stays shown.
            paced={paced && t.end !== "parou" && !seenParts.has(id)}
            valores={p.valores}
            hidden={hidden}
            note={note}
            stopped={stopped}
          >
            {note && !stopped && <Loose id={note} values={loose} hidden={hidden} />}
          </PacedText>
        );
      }
    }
  };
  return (
    <>
      {t.parts.slice(0, shown < 0 ? undefined : shown + 1).map((p) => (
        <Fragment key={`${p.t}:${p.id}`}>{piece(p)}</Fragment>
      ))}
      {stoppedNote && (
        <p className="mia-note" id={stoppedNote}>
          {STOPPED_VALUES}
        </p>
      )}
    </>
  );
};
