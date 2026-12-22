import type { CanSpend } from "@neko/engine";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";
import { institutionOf } from "../shared/institutions.ts";
import type { DailySource } from "../shared/types.ts";
import { used } from "./api.ts";
import { CardAvatar } from "./CardAvatar.tsx";
import { Bar, BigMoney } from "./Figures.tsx";
import { days, money, monthName, readAtLabel, shortDate, stalledText } from "./format.ts";
import { IconCard, IconChevron, IconMonth } from "./icons.tsx";
import { dailySourceText, TOP_COLOUR } from "./learn.ts";
import { Sheet } from "./Sheet.tsx";

/**
 * What Hoje's top says for each way of following the month: the ceiling (`cards`), the Diário
 * previsto (`month`) or the usual card's cycle. The colour follows the figure: past it coral, ahead
 * of the pace (or from 75% of the ceiling, which has no pace) amber, on track jade; `said` is that
 * colour in words, for a screen reader when a launch or an undo changes it.
 */
export const answerOf = (cs: CanSpend) => {
  const cards = cs.mode === "cards";
  const month = cs.mode === "month";
  const over = cs.overBy > 0;
  const ahead = !over && !cards && cs.paceGap < 0;
  const warned = !over && cards && (cs.used ?? 0) >= 75;
  const title = cards
    ? over
      ? "Passou do teto"
      : "Ainda cabem no teto"
    : month
      ? over
        ? "Passou do previsto"
        : "Ainda cabem no Diário"
      : over
        ? `${cs.card} passou do plano`
        : `Ainda cabem no ${cs.card}`;
  return {
    over,
    ahead,
    title,
    amount: over ? cs.overBy : cs.left,
    // "Nubank passou do plano" already says of what: the number alone keeps the title on one line.
    used:
      cs.usedPercent == null
        ? null
        : `${cs.usedPercent}%${over && !cards && !month ? "" : " usado"}`,
    tone: over ? "negative" : ahead || warned ? "attention" : "good",
    said: over
      ? `${title} em ${money(cs.overBy)}`
      : warned
        ? cs.used === 100
          ? "No teto"
          : "75% ou mais do teto"
        : cards
          ? "Abaixo de 75% do teto"
          : ahead
            ? month
              ? "Acima do previsto até ontem"
              : "Acima do ritmo"
            : "No ritmo",
  } as const;
};

/** What the top's own box says under the bar: a line in bold and one sentence; null for none. */
export const boxOf = (cs: CanSpend, daily: number): { title: string; text: string } | null => {
  const a = answerOf(cs);
  if (cs.mode === "cards") return null;
  if (cs.mode === "month") {
    // Ahead of the Diário, what is left gives this a day: the number first, why under it. A copy
    // kept on the device before the field existed says nothing.
    if (!a.ahead || cs.perDay == null) return null;
    return {
      title:
        cs.daysLeft <= 1
          ? `${money(cs.perDay)} hoje, último dia do mês`
          : `${money(cs.perDay)} por dia até o fim do mês`,
      text: `Eram ${money(daily)}. Até ontem, saíram ${money(-cs.paceGap)} a mais.`,
    };
  }
  // The card's cycle: when it ends and which bill it goes to. daysLeft counts today: 1 is today.
  const when =
    cs.daysLeft <= 1
      ? "hoje"
      : cs.daysLeft === 2
        ? "amanhã"
        : `${cs.closingEstimated ? "perto de" : "em"} ${shortDate(cs.closing)}`;
  const bill = `na fatura de ${monthName(Number(cs.due.slice(5, 7)))}`;
  const left = cs.daysLeft > 2 ? `Faltam ${days(cs.daysLeft - 1)}. ` : "";
  return {
    title: `O ciclo ${cs.closingEstimated ? "deve fechar" : "fecha"} ${when}`,
    text: `${left}${
      a.over
        ? `O que passar entra ${bill}.`
        : a.ahead
          ? `A fatura está ${money(-cs.paceGap)} acima do ritmo.`
          : `O que comprar até lá entra ${bill}.`
    }`,
  };
};

/** "Como é calculado", a paragraph each: the formula, the pace, the bar and the colour. */
export const howOf = (cs: CanSpend, daily: number, source: DailySource): string[] => {
  const a = answerOf(cs);
  const cards = cs.mode === "cards";
  const month = cs.mode === "month";
  const gap = `${money(Math.abs(cs.paceGap))} ${cs.paceGap >= 0 ? "abaixo" : "acima"} dele`;
  const formula = cards
    ? [
        `${money(cs.budget)} de teto no mês menos ${money(cs.bills ?? 0)} que o banco já mostra nas faturas de ${monthName(Number(cs.due.slice(5, 7)))} dos seus cartões (compras, parcelas e assinaturas) e ${money(cs.pix ?? 0)} de Pix e débito de ${monthName(Number(cs.closing.slice(5, 7)))} que a planilha não planejou.`,
        "O cartão e as compras de outra pessoa, as contas da planilha e o que vai para a reserva ficam de fora.",
      ]
    : month
      ? [
          `${money(cs.budget)} de Diário previsto no mês (${money(daily)} por dia) menos ${money(cs.accumulated)} gastos até ontem nos seus cartões e no Pix, como o banco mostra.`,
        ]
      : [
          `${money(cs.budget)} ${
            cs.budgetSource === "diario"
              ? `de Diário no ciclo (${money(daily)} por dia, ${dailySourceText(source)})`
              : "de teto para o ciclo"
          } menos ${money(cs.accumulated)} na fatura.`,
        ];
  const pace =
    cards || a.over
      ? []
      : [
          month
            ? `O previsto até ontem era ${money(cs.paceExpected)}: o mês está ${gap}.`
            : `O ritmo de hoje é ${money(cs.paceExpected)}: a fatura está ${gap}.`,
        ];
  const bar = a.over
    ? "Na barra, a segunda parte é o quanto passou."
    : cards
      ? "Na barra, a primeira parte são as faturas e a segunda, o Pix e o débito."
      : a.ahead
        ? "Na barra, a segunda parte é o que passou do ritmo."
        : "A barra enche com o que já foi gasto.";
  return [...formula, ...pace, `${bar} ${cards ? TOP_COLOUR.ceiling : TOP_COLOUR.pace}`];
};

/** The top once it scrolled away: the same words and colour in one line (StateTop's `strip`). */
export const AnswerStrip = ({ cs }: { cs: CanSpend }) => {
  const a = answerOf(cs);
  return (
    <>
      <p>
        <span>{a.title}</span>
        <strong>{money(a.amount)}</strong>
      </p>
      {a.used && <span className="chip plain">{a.used}</span>}
    </>
  );
};

/** The top's own box: the days ahead, or the cycle's end, which is also the way to Faturas. */
const TopBox = ({ cs, daily }: { cs: CanSpend; daily: number }) => {
  const box = boxOf(cs, daily);
  if (!box) return null;
  const inside = (
    <>
      <span className="top-box-icon" aria-hidden="true">
        {cs.mode === "month" ? <IconMonth /> : <IconCard />}
      </span>
      <span className="top-box-text">
        <strong>{box.title}</strong>
        <span>{box.text}</span>
      </span>
    </>
  );
  return cs.mode === "month" ? (
    <p className="top-box tinted">{inside}</p>
  ) : (
    <Link to="/faturas" className="top-box" onClick={() => used("ver_faturas")}>
      {inside}
      <IconChevron />
    </Link>
  );
};

/**
 * How much of it is used, and the way to how it is counted: the formula, what the bar and the
 * colour say, and when the sheet was read, in a sheet one tap away.
 */
const Used = ({
  cs,
  daily,
  source,
  readAt,
}: {
  cs: CanSpend;
  daily: number;
  source: DailySource;
  readAt: string;
}) => {
  const [open, setOpen] = useState(false);
  const a = answerOf(cs);
  return (
    <>
      <button
        type="button"
        className="chip plain used"
        aria-haspopup="dialog"
        aria-label={a.used ? `${a.used}, como é calculado` : undefined}
        onClick={() => {
          used("calculo");
          setOpen(true);
        }}
      >
        {a.used ?? "Como é calculado"}
        <IconChevron />
      </button>
      {/* Out of the top: in the page's own colours, not the top's white. */}
      {createPortal(
        <Sheet open={open} title="Como é calculado" onClose={() => setOpen(false)}>
          <div className="how-text">
            {howOf(cs, daily, source).map((text) => (
              <p key={text}>{text}</p>
            ))}
            <p className="meta">Planilha lida {readAtLabel(readAt)}</p>
          </div>
          {/* Past it, one next step and no scolding: the purchases that took it past are there. */}
          {a.over && (
            <Link to="/faturas" className="text-link" onClick={() => used("ver_faturas")}>
              Ver as faturas{"\u00a0"}
              <span aria-hidden="true">›</span>
            </Link>
          )}
        </Sheet>,
        document.body,
      )}
    </>
  );
};

/**
 * Hoje's answer, in the top: what still fits (or by how much it went past), how much is used, the
 * bar and its two ends, and one box at a time under them: the days ahead on a month above the
 * Diário, the cycle's end on a card's plan, or Mia's line (`note`).
 */
export const Answer = ({
  cs,
  daily,
  source,
  readAt,
  stalled,
  note,
}: {
  cs: CanSpend;
  /** The Diário in use, per day. */
  daily: number;
  source: DailySource;
  readAt: string;
  /** Banks not read for days: the figure may be missing their news, so it says so beside it. */
  stalled: readonly { label: string; since: string }[];
  note: ReactNode;
}) => {
  const a = answerOf(cs);
  const cards = cs.mode === "cards";
  const month = cs.mode === "month";
  return (
    <section className="today" aria-labelledby="h-dial">
      {/* On a desk the top is wide: the answer on the left, the bar and its words on the right
        (styles.css); on a phone and a tablet both wrappers leave no box. */}
      <div className="today-answer">
        <div className="today-head">
          {!cards && !month && institutionOf(cs.card) && <CardAvatar name={cs.card} />}
          <h2 id="h-dial" tabIndex={-1}>
            {a.title}
          </h2>
          <Used cs={cs} daily={daily} source={source} readAt={readAt} />
        </div>
        <BigMoney cents={a.amount} tone="plain" />
      </div>
      <div className="today-bar">
        <Bar
          of={Math.max(cs.budget, cs.accumulated)}
          parts={
            a.over
              ? [cs.budget, cs.overBy]
              : cards
                ? [cs.bills ?? cs.accumulated, cs.pix ?? 0]
                : a.ahead
                  ? [cs.paceExpected, -cs.paceGap]
                  : [cs.accumulated, 0]
          }
          past={a.over || a.ahead}
        />
        <p className="bar-ends">
          <span>
            {cards ? "Usado" : "Gasto"} <strong>{money(cs.accumulated)}</strong>
          </span>
          <span>
            {cards ? "Teto" : month ? "Mês" : "Plano do ciclo"} <strong>{money(cs.budget)}</strong>
          </span>
        </p>
        {stalled.length > 0 && (
          <p className="behind stalled">
            <span className="dot" aria-hidden="true" />
            {stalledText(stalled)}
          </p>
        )}
        {/* What the ceiling adds up, so the figure is never a mystery. Each line wears its part of
          the bar; past the ceiling the bar splits another way, and the two wear the same. */}
        {cards && (
          <dl className={`top-stats${a.over ? " past" : ""}`}>
            <div>
              <dt>Faturas de {monthName(Number(cs.due.slice(5, 7)))}</dt>
              <dd>{money(cs.bills ?? 0)}</dd>
            </div>
            <div>
              <dt>Pix e débito de {monthName(Number(cs.closing.slice(5, 7)))}</dt>
              <dd>{money(cs.pix ?? 0)}</dd>
            </div>
          </dl>
        )}
        <TopBox cs={cs} daily={daily} />
        {note}
      </div>
    </section>
  );
};
