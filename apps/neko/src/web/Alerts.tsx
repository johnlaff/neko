import type { HealthIssue, Insight } from "@neko/engine";
import { Link } from "@tanstack/react-router";
import { capitalize, money, monthName, shortDate } from "./format.ts";
import {
  IconCard,
  IconChevron,
  IconMonth,
  IconReceipt,
  IconTrendDown,
  IconTrendUp,
} from "./icons.tsx";

/** Each warning in a few words, with the figure that shows it and where to look next. */
export const insightView = (i: Insight) => {
  switch (i.kind) {
    case "goes-negative":
      return {
        tone: "bad",
        to: "/mes",
        month: i.start.slice(0, 7),
        title: i.already
          ? "Saldo negativo agora"
          : `Saldo negativo a partir de ${shortDate(i.start)}`,
        detail:
          i.already && i.until
            ? `Positivo de novo em ${shortDate(i.until)}. No pior dia, faltam ${money(-i.deepest)}`
            : `No pior dia, ${shortDate(i.deepestDate)}, faltam ${money(-i.deepest)}`,
      } as const;
    case "month-negative":
      return {
        tone: "warn",
        to: "/mes",
        month: `${i.year}-${String(i.month).padStart(2, "0")}`,
        title: `${capitalize(monthName(i.month))} gasta mais do que entra`,
        detail: `Saem ${money(i.amount)} a mais`,
      } as const;
    case "income-committed":
      return {
        tone: "warn",
        to: "/mes",
        month: `${i.year}-${String(i.month).padStart(2, "0")}`,
        title: `${capitalize(monthName(i.month))}: ${i.share}% da renda já tem destino`,
        detail:
          i.amount > 0
            ? `Sobram ${money(i.amount)} para o Diário`
            : `Faltam ${money(-i.amount)} antes do Diário`,
      } as const;
    case "no-spending-ahead":
      return {
        tone: "warn",
        to: "/mes",
        month: `${i.year}-${String(i.month).padStart(2, "0")}`,
        title: `${capitalize(monthName(i.month))} ainda sem gastos previstos`,
        detail: "Sem diário nem fatura lançados, esse saldo ainda está alto",
      } as const;
    case "bill-above-average":
      return {
        tone: "warn",
        to: "/faturas",
        title: `Fatura do ${i.card} acima da média`,
        detail: `${money(i.over)} a mais`,
      } as const;
    case "fixed-up":
      return {
        tone: "warn",
        to: "/mes",
        title: `${capitalize(i.label)} subiu`,
        detail: `${money(i.amount)} este mês, ${money(i.change)} a mais`,
      } as const;
    case "closing-estimated":
      return {
        // A setup question, not a warning: color stays for real deviations.
        tone: "ask",
        to: "/ajustes",
        title: `Qual dia fecha o ${i.card}?`,
        detail: `Estimado: fecha perto de ${shortDate(i.closing)}. Confirme em Ajustes`,
      } as const;
    default:
      // A copy cached by an older version can carry a kind this one no longer knows.
      return null;
  }
};

const COLUMN = { entrada: "Entrada", saida: "Saída", diario: "Diário" } as const;

/** A Conferência point: what is off, in a few words, and the figures that show it. */
export const issueText = (i: HealthIssue): { title: string; detail: string } => {
  switch (i.kind) {
    case "missing-date":
      return { title: "Data vazia", detail: "A linha não tem data na planilha" };
    case "note-mismatch":
      return {
        title: `${COLUMN[i.column]} não bate com a nota`,
        detail: `Nota ${money(i.notes)} · Célula ${money(i.cell)}`,
      };
    case "balance-mismatch":
      return {
        title: "Saldo não bate",
        detail: `Planilha ${money(i.sheet)} · Pela soma ${money(i.computed)}`,
      };
    case "missing-bill":
      return {
        title: `Fatura ${i.card} não lançada`,
        detail: "Venceu e não tem linha na nota de Saída",
      };
    case "unparsed-note":
      return { title: `${COLUMN[i.column]}: nota não entendida`, detail: `"${i.lines[0] ?? ""}"` };
  }
};

/** What each warning is about, drawn: the one place its colour shows. */
const ALERT_ICON: Record<Insight["kind"], () => React.JSX.Element> = {
  "goes-negative": IconTrendDown,
  "month-negative": IconTrendDown,
  "income-committed": IconReceipt,
  "no-spending-ahead": IconMonth,
  "bill-above-average": IconTrendUp,
  "fixed-up": IconTrendUp,
  "closing-estimated": IconCard,
};

/**
 * Warnings in one neutral card, a row each: what it is about, how much under it, and the colour only
 * on the icon. Each opens where to look next: Hoje's now, Mês's month. `here` marks the ones already
 * on the right screen, which are plain rows with nowhere to go. With more than `shown`, the first
 * ones (the engine sorts the worst first) and the rest behind one line.
 */
export const AlertList = ({
  items,
  here = () => false,
  shown = items.length,
}: {
  items: readonly Insight[];
  here?: (i: Insight) => boolean;
  shown?: number;
}) => {
  const known = items.filter((i) => insightView(i) !== null);
  if (known.length === 0) return null;
  const rest = known.slice(shown);
  const rows = (list: readonly Insight[]) =>
    list.map((i) => {
      const v = insightView(i);
      if (!v) return null;
      const Icon = ALERT_ICON[i.kind];
      const text = (
        <>
          <span className="row-icon" aria-hidden="true">
            <Icon />
          </span>
          <span className="alert-text">
            <strong>{v.title}</strong>
            <span>{v.detail}</span>
          </span>
        </>
      );
      return (
        <li key={i.kind}>
          {here(i) ? (
            <div className={`alert ${v.tone}`}>{text}</div>
          ) : (
            <Link
              to={v.to}
              search={"month" in v ? { m: v.month } : {}}
              className={`alert ${v.tone}`}
            >
              {text}
              <IconChevron />
            </Link>
          )}
        </li>
      );
    });
  return (
    <section className="panel alerts" aria-label="Avisos">
      <ul>{rows(known.slice(0, shown))}</ul>
      {rest.length > 0 && (
        <details className="more-alerts">
          <summary>
            <IconChevron />
            {rest.length === 1 ? "Mais 1 aviso" : `Mais ${rest.length} avisos`}
          </summary>
          <ul>{rows(rest)}</ul>
        </details>
      )}
    </section>
  );
};
