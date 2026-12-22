import {
  type Habit,
  RECORD_MIN,
  type ReserveStep,
  type ReserveSteps,
  type SavingStep,
} from "@neko/engine";
import type { SaldoView } from "../shared/queue.ts";
import type { DailySource } from "../shared/types.ts";
import { money, roundMoney, waitingText } from "./format.ts";

/**
 * What Neko teaches, in its own words: one tip per screen the first time it has data, and the
 * full list in Ajustes › Ajuda. The Android app (ui/Learn.kt) says the same, word for word.
 */
export const HINTS = {
  mes: "O saldo de cada dia vem da planilha. Com o gasto dos dias à frente previsto, ele fica realista.",
} as const;

/** The last line of Hoje's "Como é calculado": what the top's colour says, by the month's mode. */
export const TOP_COLOUR = {
  pace: "A cor do topo diz o mesmo: verde no ritmo, âmbar acima dele, coral quando passa.",
  ceiling: "A cor do topo diz o mesmo: verde até 75% do teto, âmbar depois, coral quando passa.",
} as const;

/** Opens Ajustes › Ajuda. */
export const LEARN_INTRO = "Todas as dicas do app, num lugar só.";

/** Where cards come from, when the sheet has none: Hoje and Faturas say it the same way. */
export const CARDS_COME_FROM = "Os cartões vêm das notas de Saída, abaixo da linha CARTÕES.";

export const IDEAS: readonly { readonly title: string; readonly body: string }[] = [
  {
    title: "De onde vêm os números",
    body: "Tudo vem da sua planilha. O Neko lê e faz as contas, e só escreve nela quando você escolhe Lançar.",
  },
  {
    title: "A cor do topo",
    body: "O topo de Hoje muda com o mês: verde no ritmo, âmbar acima do ritmo ou depois de 75% do teto, coral quando passa e marrom enquanto não há número. No Mês, ela diz como o saldo termina. As palavras no topo dizem o mesmo.",
  },
  {
    title: "Saída ou diário",
    body: "Conta com data e valor certos vai em Saída. O gasto do dia a dia é diário. No cartão, a compra entra só na fatura, no dia do vencimento.",
  },
  {
    title: "Fatura e reembolso",
    body: "No cartão de outra pessoa, a fatura vai para Saída e o reembolso para Entrada, os dois no dia do vencimento. O reembolso é o total da fatura, menos o que já voltou antes desse dia. Em Só a fatura, só a Saída muda: o reembolso fica em Para lançar, para quando você decidir.",
  },
  {
    title: "Os dias à frente",
    body: "Deixe previsto o gasto de cada dia futuro e troque pelo real quando o dia passar. Sem isso, o saldo de lá parece maior.",
  },
  {
    title: "O dia mais baixo",
    body: "Olhe o menor saldo daqui para frente. Se ficar abaixo de zero, você já sabe quando e quanto vai faltar.",
  },
  {
    title: "Guardar primeiro",
    body: "No dia em que o dinheiro entra, separe o que der. O saldo cai, e tudo bem: mire guardar de 20% a 30% das entradas.",
  },
  {
    title: "Reserva",
    body: "Antes de investir, junte de 6 a 12 meses do seu custo de vida.",
  },
];

/** Para lançar's fixed sentences, in the same words on the site and the app (ui/Learn.kt). */
export const LAUNCH = {
  /** Writing is off in Ajustes. */
  off: "Para lançar daqui, ligue Lançar pelo Neko.",
  offLink: "Abrir Ajustes",
  /** The Saldo that is not the bank's: which way, over the figure, and the question under it. */
  bankMore: ["O banco tem a mais", "Entrou algo que não está na planilha?"],
  bankLess: ["O banco tem a menos", "Saiu algo que não está na planilha?"],
  /** Nothing waits: the Saldo matches, its difference was ignored, it is being read, or has none. */
  even: "O saldo da planilha bate com o do banco",
  gapIgnored: "A diferença do saldo foi ignorada",
  checking: "Conferindo o saldo com o banco…",
  checkedLater: "O saldo é conferido na próxima leitura da planilha",
  noBalance: "Sem saldo do banco para conferir hoje",
  /** A launch whose cell the owner changed since. */
  changed: "Mudou na planilha depois. Desfazer daqui apagaria a sua mudança.",
  undoThere: "A planilha mudou depois. Desfaça direto na planilha.",
  /** The banks asked to be read again. */
  bankSilent:
    "Algum banco não respondeu ao Meu Pluggy. O que foi lido antes continua aqui; tente mais tarde.",
  refreshFailed:
    "O Neko não conseguiu atualizar os bancos. O que foi lido antes continua aqui; tente mais tarde.",
  /** Lançar à mão, from a sentence. */
  say: "Escreva numa frase ou preencha embaixo",
  notUnderstood: "A Mia não entendeu. Diga o valor e o tipo.",
  resting: "A Mia descansa até o mês que vem. Preencha embaixo.",
  silent: "A Mia não respondeu. Preencha embaixo.",
} as const;

/** Why the day is closed: the Saldo matches, waits on the bank, or its difference was set aside. */
export const closedText = (saldo: Pick<SaldoView, "diff" | "waiting">) =>
  saldo.waiting.length > 0
    ? waitingText(saldo.waiting)
    : saldo.diff === 0
      ? LAUNCH.even
      : LAUNCH.gapIgnored;

/** Hoje's streak, in the same words on the site and the app (ui/Learn.kt). */
export const HABIT = {
  rule: "Conta quando a planilha muda ou você abre o Neko com tudo lançado. Se esquecer um dia e acertar no seguinte, a sequência continua.",
  /** Yesterday went without a change: today's edit is what keeps the run. */
  atRisk: "Lance hoje para continuar",
  /** Today's edit mended yesterday. */
  mended: "Ontem acertado",
  /** Today counts because Para lançar said "Dia fechado", with no change to the sheet. */
  checkedToday: "Hoje conferido",
  /** Today's edit. */
  editedToday: "Hoje já lançado",
  /** The run is the longest so far. */
  best: "É o seu recorde",
  /** What each mark means; a day the sheet changed and a day checked look the same. */
  legend: {
    edited: "Em dia",
    rest: "Acertado no dia seguinte",
    missed: "Sem lançar",
    today: "Hoje",
  },
  /** Each day's mark, as the screen reader says it. */
  days: {
    edited: "lançado",
    checked: "conferido",
    rest: "acertado no dia seguinte",
    missed: "sem lançar",
    today: "hoje, em aberto",
    future: "ainda não chegou",
  },
  milestones: {
    7: "Uma semana inteira com a planilha em dia.",
    21: "Três semanas: lançar já faz parte do seu dia.",
    66: "66 dias é o tempo médio para um hábito se firmar.",
    100: "Cem dias de planilha em dia.",
    200: "Duzentos dias: o método virou rotina.",
    365: "Um ano inteiro de planilha em dia.",
  } as Record<number, string>,
} as const;

/** The run in words; while yesterday waits to be mended the sheet is not "em dia", only the run. */
export const streakLabel = (streak: number, atRisk = false) =>
  streak === 0
    ? "Comece hoje"
    : `${atRisk ? "Sequência de" : "Planilha em dia há"} ${streak} ${streak === 1 ? "dia" : "dias"}`;

/**
 * What the streak's line says under the run, the news of the day first: what keeps it going, the
 * mark it reached, yesterday mended, the record, then today done. Null when there is nothing to add.
 */
export const streakNote = (h: Habit): string | null =>
  h.atRisk
    ? HABIT.atRisk
    : h.milestone != null
      ? (HABIT.milestones[h.milestone] ?? null)
      : h.mended
        ? HABIT.mended
        : h.streak >= RECORD_MIN && h.streak >= h.best
          ? HABIT.best
          : h.editedToday
            ? HABIT.editedToday
            : h.checkedToday
              ? HABIT.checkedToday
              : h.best > h.streak
                ? `Recorde: ${h.best} dias`
                : null;

/**
 * Mês's totals, the method's (app do Breno, aula 4): what was kept against the 20% to 30% goal
 * and what a day really cost. Same words on the site and the app (ui/Learn.kt).
 */
export const TOTALS = {
  saved: "Guardado",
  /** The month still has Reserva lines ahead of today. */
  toSave: "A guardar",
  daily: "Por dia",
  dailyCaption: "Diário e faturas",
  cost: "Custo de vida",
  costNote:
    "Custo de vida é o que saiu sem contar o que foi guardado. A reserva de emergência do método cobre de 6 a 12 meses desse custo.",
} as const;

/** Under Ver extrato, why a month that kept money can show the balance going down. */
export const resultNote = (down: boolean) =>
  `Quanto o saldo ${down ? "caiu" : "subiu"} é a diferença entre o começo e o fim do mês. O que foi guardado também sai da conta.`;

/** Where the diário in use comes from, after its value. */
export const dailySourceText = (source: DailySource) =>
  source === "settings"
    ? "seu ajuste"
    : source === "sheet-note"
      ? "da nota na planilha"
      : "média dos últimos 3 meses";

/** Mês's reserve panel, in the same words on the site and the app (ui/Learn.kt). */
export const RESERVE = {
  title: "Reserva de emergência",
  more: "Como funciona",
  rule: "O método pede de 6 a 12 meses, guardados onde dá para sacar na hora.",
  /** What it is, for who has none yet; the first goal follows. */
  what: "Dinheiro guardado para imprevistos, como um conserto ou um mês sem salário.",
  start: "Para começar, crie na planilha uma linha chamada Reserva.",
  empty: "Para contar aqui, lance o valor como Saída sob o título Reserva, nas notas.",
  nothing: "Nada guardado ainda",
  kept: "guardados na planilha",
  done: "Todas as metas cumpridas",
  minimum: "Já tem os 6 meses que o método pede.",
  cost: "Custo de vida por mês",
} as const;

/** A goal's distance in whole reais, rounded up: the goal is a multiple of an average. */
const upToReal = (cents: number) => roundMoney(Math.ceil(cents / 100) * 100);

const months = (n: number) => `${n} ${n === 1 ? "mês" : "meses"} de custo de vida`;

/** A step as a goal: "os primeiros R$ 3.000" or "3 meses de custo de vida". */
export const stepGoal = (s: ReserveStep) =>
  s.months === null ? `os primeiros ${roundMoney(s.amount)}` : months(s.months);

/**
 * A goal's short name, under its part of the bar. The first one is the method's own round number,
 * the same for everyone: it stays in words while the values are hidden.
 */
export const goalName = (s: ReserveStep) =>
  s.months === null
    ? `R$ ${s.amount / 100_000} mil`
    : `${s.months} ${s.months === 1 ? "mês" : "meses"}`;

/** Under the panel's title: the goal being climbed to. */
export const stepsMeta = (s: ReserveSteps, kept: number) =>
  !s.next
    ? RESERVE.done
    : kept <= 0
      ? RESERVE.nothing
      : `${s.reached + 1 === s.steps.length ? "Última meta" : "Próxima meta"}: ${goalName(s.next)}`;

/** True once the method's minimum of 6 months is kept: from there on 12 is his call. */
const minimumKept = (s: ReserveSteps) => s.steps[s.reached - 1]?.months === 6;

/** In the panel's box: how far the next goal is, the amount in bold between the two halves. */
export const stepLeft = (
  s: ReserveSteps,
  kept: number,
): { readonly before: string; readonly amount: string; readonly after: string } => {
  const last = s.steps.at(-1);
  if (!s.next)
    return { before: `Já passou de ${last ? stepGoal(last) : ""}.`, amount: "", after: "" };
  if (kept <= 0)
    return {
      before: `${RESERVE.what} A primeira meta é `,
      amount: s.next.months === null ? money(s.next.amount) : stepGoal(s.next),
      after: ".",
    };
  return {
    before: minimumKept(s) ? `${RESERVE.minimum} Para 12 meses, faltam ` : "Faltam ",
    amount: money(s.missing),
    after: minimumKept(s) ? "." : ` para ${stepGoal(s.next)}.`,
  };
};

/** The goals in one line, before the method's rule. */
export const stepsRule = (s: ReserveSteps) => {
  const n = s.steps.flatMap((x) => (x.months === null ? [] : [x.months]));
  const list = `${n.slice(0, -1).join(", ")} e ${n.at(-1)} meses de custo de vida`;
  const first = s.steps[0];
  return first?.months === null
    ? `Metas: ${roundMoney(first.amount)}, depois ${list}.`
    : `Metas: ${list}.`;
};

/** Hoje's payday card: what saving it all does to the reserve. */
export const saveStepText = (s: SavingStep) => {
  if (s.missing > 0) return `Com isso, faltam ${upToReal(s.missing)} para ${stepGoal(s.step)}`;
  if (s.step.months === null) return `Com isso, a reserva chega a ${roundMoney(s.step.amount)}`;
  if (s.step.months === 6) return "Com isso, a reserva cobre 6 meses, o mínimo do método";
  return `Com isso, a reserva cobre ${months(s.step.months)}`;
};

export const costLabel = (months: number) =>
  months === 1 ? "Custo de vida do último mês" : `Custo de vida, média de ${months} meses`;
