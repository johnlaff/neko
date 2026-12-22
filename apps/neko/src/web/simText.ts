import type { Cents, Change, ChangeEffect, Effect, Pace } from "@neko/engine";
import type { ScenarioView } from "../shared/screens.ts";
import { capitalize, dayLabel, money, monthName, shortDate } from "./format.ts";
import { simFigure } from "./Pace.tsx";

/**
 * What Simular says, in the same words on the site and the app (ui/SimText.kt);
 * test/copy.test.ts compares the two. Amounts that decide show their cents; the chart and the
 * month table stay in whole reais.
 */

export type Kind = Exclude<Change["kind"], "pix">;

export const PACE_LABEL: Record<Pace, string> = {
  planilha: "Só a planilha",
  teto: "O teto",
  media: "A média",
};
/** The chart's line, named as the pace picked. */
export const PACE_LINE: Record<Pace, string> = {
  planilha: "Simulação",
  teto: "Com o teto",
  media: "Com a média",
};
export const KIND_LABEL: Record<Kind, string> = {
  compra: "Compra",
  entrada: "Entrada",
  saida: "Saída",
};
export const KIND_HINT: Record<Kind, string> = {
  compra: "À vista ou parcelada",
  entrada: "Freela, 13º, bônus",
  saida: "Uma conta nova",
};
/** The question each kind asks, over its fields. */
export const KIND_ASK: Record<Kind, string> = {
  compra: "E se eu comprar…",
  entrada: "E se entrar…",
  saida: "E se sair…",
};
/** One change on its own is the subject of the answer's sentence. */
export const KIND_NOUN: Record<Kind, string> = {
  compra: "A compra",
  entrada: "A entrada",
  saida: "A saída",
};
/** The purchase that goes out at once: no bill, no parcels. */
export const PIX = "Pix";

export const parcelLabel = (n: number) => (n === 1 ? "À vista" : `${n}x`);
export const repeatLabel = (n: number) => (n === 1 ? "Uma vez" : `${n} meses`);

/** "dez", or "dez 2027" when it is not this year: the same month in every place on the screen. */
export const monthLabel = (year: number, month: number, today: string) =>
  `${monthName(month).slice(0, 3)}${String(year) === today.slice(0, 4) ? "" : `\u00a0${year}`}`;
/** "12 mai 2027" in one piece: a date never breaks across lines in a sentence. */
export const dayOf = (iso: string, today: string) => dayLabel(iso, today).replaceAll(" ", "\u00a0");
export const monthOf = (yyyyMm: string, today: string) =>
  monthLabel(Number(yyyyMm.slice(0, 4)), Number(yyyyMm.slice(5, 7)), today);
/** "novembro", or "janeiro de 2027" outside today's year. */
const wholeMonth = (yyyyMm: string, today: string) =>
  `${monthName(Number(yyyyMm.slice(5, 7)))}${yyyyMm.slice(0, 4) === today.slice(0, 4) ? "" : ` de ${yyyyMm.slice(0, 4)}`}`;

type Answered = Pick<
  ScenarioView,
  "pace" | "today" | "end" | "lowest" | "sheetLowest" | "firstNegative" | "full"
>;

/** Over the big figure: until when it looks. */
export const lowestLabel = (r: Pick<Answered, "end" | "today">) =>
  `Menor saldo até ${dayOf(r.end, r.today)}`;

/** The premise under the figure, when it goes below zero, and what the sheet alone would say. */
export const premiseText = (r: Answered) => {
  const premise =
    r.pace === "teto"
      ? "Se você gastar o teto todo mês."
      : r.pace === "media"
        ? "Se você gastar a média todo mês."
        : "Só com o que já está na planilha.";
  const out = [
    r.firstNegative && `Fica negativo em ${dayOf(r.firstNegative.date, r.today)}.`,
    premise,
  ];
  if (r.lowest && r.sheetLowest && r.lowest.balance !== r.sheetLowest.balance)
    out.push(
      r.pace === "planilha"
        ? `Sem as mudanças, seria ${money(r.sheetLowest.balance)}.`
        : `Só com a planilha, seria ${money(r.sheetLowest.balance)}.`,
    );
  return out.filter(Boolean).join(" ");
};

/** Over the paces: from when they count. */
export const paceTitle = (today: string) =>
  `Gastos de ${monthName((Number(today.slice(5, 7)) % 12) + 1)} em diante`;

/** Under them: what the pace picked spends. */
export const paceText = (pace: Pace, monthly: Cents | null) =>
  pace === "planilha" || monthly === null
    ? "Só o que já está lançado, sem o gasto do dia a dia."
    : pace === "teto"
      ? `${money(monthly)} por mês em cartões e Pix.`
      : `${money(monthly)} por mês, a média dos últimos 3 meses.`;

/** Where a purchase's parcels go when the pace already fills the month. */
const PACE_IN: Record<Pace, string> = { planilha: "", teto: "no teto", media: "na média" };

/**
 * "As mudanças tiram R$ 300,00 do menor saldo e R$ 1.800,00 do saldo final." With one change it is
 * that change, in the singular: "A compra tira…". The same amount on both reads once: "tira
 * R$ 300,00 do menor saldo e do saldo final"; nothing at all is "não mexe no saldo".
 */
const deltaSentence = (e: Effect, who: string, plural: boolean) => {
  const verb = (pl: string, sg: string) => (plural ? pl : sg);
  if (e.lowest === 0 && e.end === 0) return `${who} ${verb("não mexem", "não mexe")} no saldo`;
  if (e.lowest === e.end)
    return e.lowest < 0
      ? `${who} ${verb("tiram", "tira")} ${money(-e.lowest)} do menor saldo e do saldo final`
      : `${who} ${verb("somam", "soma")} ${money(e.lowest)} ao menor saldo e ao saldo final`;
  const part = (d: number, what: string, withVerb: boolean) =>
    d === 0
      ? `${verb("não mexem", "não mexe")} no ${what}`
      : d < 0
        ? `${withVerb ? `${verb("tiram", "tira")} ` : ""}${money(-d)} do ${what}`
        : `${withVerb ? `${verb("somam", "soma")} ` : ""}${money(d)} ao ${what}`;
  const sameWay = Math.sign(e.lowest) === Math.sign(e.end);
  return `${who} ${part(e.lowest, "menor saldo", true)} e ${part(e.end, "saldo final", !sameWay)}`;
};

/** What the changes did to the answer; `single` is the one there is. Empty without any. */
export const effectText = (
  r: Pick<ScenarioView, "pace" | "effect" | "effects">,
  single: Kind | null,
) => {
  if (!r.effect) return "";
  const delta = deltaSentence(r.effect, single ? KIND_NOUN[single] : "As mudanças", !single);
  // Parcels the pace holds leave the balance as it was, and the line says why.
  const held = r.effects.some((x) => (x.inPace?.amount ?? 0) > 0);
  return r.effect.lowest === 0 && r.effect.end === 0 && held
    ? `${delta}: as parcelas cabem ${PACE_IN[r.pace]}.`
    : `${delta}.`;
};

/** One thing a change does, over what it is about. */
export interface Outcome {
  readonly kind: "plan" | "pace" | "lowest";
  readonly title: string;
  readonly detail: string;
  readonly bad: boolean;
  /** The lowest balance goes below zero with it. */
  readonly below: boolean;
}

/**
 * What a change does, one fact a row: what still fits in the plan it lands on, what the day to day
 * loses each month, and what the lowest balance does with that change alone: how far it falls, or
 * where it lands once that is below zero.
 */
export const outcomes = (
  r: Pick<ScenarioView, "canSpend" | "cycle" | "today">,
  change: { readonly kind: Kind; readonly count: number },
  effect: ChangeEffect,
): Outcome[] => {
  const out: Outcome[] = [];
  const parcels = change.count > 1;
  if (effect.onPlan && r.canSpend && r.cycle) {
    const cs = r.canSpend;
    const fig = simFigure(cs, r.cycle);
    const plan =
      cs.mode === "month"
        ? `Diário de ${monthName(Number(r.today.slice(5, 7)))}`
        : `${cs.mode === "cards" ? "teto das faturas" : "plano da fatura"} de ${monthName(Number(cs.due.slice(5, 7)))}`;
    out.push({
      kind: "plan",
      title: `${fig.over ? "Passa" : "Ainda cabem"} ${money(fig.amount)}`,
      detail: `${fig.over ? "do" : "no"} ${plan}, com ${parcels ? "a 1ª parcela" : "a compra"}`,
      bad: fig.over,
      below: false,
    });
  }
  const held = effect.inPace;
  if (held) {
    const until = wholeMonth(held.until, r.today);
    const each = held.perMonth * held.count === held.amount ? "" : "até ";
    out.push({
      kind: "pace",
      title:
        held.count === 1
          ? `${capitalize(until)} perde ${money(held.amount)}`
          : `Cada mês perde ${each}${money(held.perMonth)}`,
      detail:
        held.count === 1
          ? `no dia a dia, por causa ${parcels ? "da parcela" : "da compra"}`
          : `no dia a dia, até ${until}`,
      bad: false,
      below: false,
    });
  }
  const what = `se for só ${change.kind === "compra" ? "essa compra" : change.kind === "entrada" ? "essa entrada" : "essa saída"}`;
  const below = effect.lowest < 0 && effect.lowestBalance < 0;
  out.push({
    kind: "lowest",
    title: below
      ? `Menor saldo vai a ${money(effect.lowestBalance)}`
      : effect.lowest === 0
        ? "Menor saldo não muda"
        : `Menor saldo ${effect.lowest < 0 ? "cai" : "sobe"} ${money(Math.abs(effect.lowest))}`,
    detail: below ? `Abaixo de zero, ${what}` : what,
    bad: effect.lowest < 0,
    below,
  });
  return out;
};

/** When a purchase starts to be paid, or a repeated amount comes back. */
export const whenText = (
  c: {
    readonly kind: Kind;
    readonly count: number;
    readonly date: string;
    /** The bill a purchase starts on; null on Pix. */
    readonly due: string | null;
  },
  today: string,
) =>
  c.kind === "compra"
    ? c.due === null
      ? "Sai da conta hoje."
      : `${c.count > 1 ? "1ª parcela" : "Sai da conta"} em ${dayOf(c.due, today)}.`
    : c.count > 1
      ? `Todo dia ${Number(c.date.slice(8, 10))}, ${c.count} meses seguidos.`
      : "";

/** The sheet ends before the change does. */
export const cutText = (kind: Kind, e: ChangeEffect, end: string, today: string) =>
  e.counted < e.of
    ? `A planilha vai até ${monthOf(end.slice(0, 7), today)}: ${e.counted} de ${e.of} ${kind === "compra" ? "parcelas entram" : "entram"} na conta.`
    : "";

/** A change in the screen's list: "Compra de R$ 600,00", "3x no Nubank". */
export const changeTitle = (kind: Kind, amount: Cents | null) =>
  amount === null ? KIND_LABEL[kind] : `${KIND_LABEL[kind]} de ${money(amount)}`;
export const changeDetail = (
  c: {
    readonly kind: Kind;
    readonly count: number;
    readonly date: string;
    readonly pay: string;
    readonly valid: boolean;
  },
  today: string,
) =>
  !c.valid
    ? "Fora da conta: confira o valor e o dia"
    : c.kind === "compra"
      ? c.pay === PIX
        ? "No Pix, hoje"
        : `${parcelLabel(c.count)} no ${c.pay}`
      : `${c.count > 1 ? `${c.count} meses, desde` : "Em"} ${c.date === today ? "hoje" : shortDate(c.date)}`.replace(
          "Em hoje",
          "Hoje",
        );
