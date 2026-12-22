import {
  add,
  type BankCardLine,
  type Cents,
  cents,
  daysInMonth,
  formatBRL,
  goalReached,
  type InstallmentPlan,
  KEPT_RANGE,
  type LocalDate,
  type MonthClose,
  monthBefore,
  monthClose,
  monthKey,
  normalizeName,
  parts,
  type ReserveStep,
  reserveSteps,
  samePurchase,
  sub,
  usedPercent,
  type Win,
  yearRecap,
  ymd,
} from "@neko/engine";
import { monthPlus, plansOf } from "./parcels.ts";
import { bankLineName } from "./text.ts";
import type { ProjectionResponse, Story, StoryBar, StoryFigure, StoryPage } from "./types.ts";
import { winText } from "./wins.ts";

/**
 * "Virar o mês" and the moments in words and figures (specs/009-momentos), ready to draw: the site
 * and the app show the same pages because both come from here. Every sentence says what already
 * happened, with the engine's facts; none judges how the money was spent.
 */

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const name = (m: number) => MONTHS[m - 1] ?? "";
const capital = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
const monthOf = (key: string) => name(Number(key.slice(5, 7)));
const day = (d: LocalDate) => `${parts(d).day} de ${name(parts(d).month)}`;
/** `R$ 1.234,56` with the app's minus: the clients hide amounts written this way (`maskMoney`). */
const money = (c: Cents) => formatBRL(c).replace("-", "−");
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const text = (...sentences: (string | false | null | undefined)[]) =>
  sentences.filter(Boolean).join(" ");

/** The days "Virar o mês" waits to be opened, from the 1st. */
export const TURN_DAYS = 7;
/** A closed year is told in January only. */
const YEAR_STORY_MONTH = 1;
/** A bill's last parcels are news until this many days after it is due. */
const PARCEL_DAYS = 7;
/** Purchases named one by one in the story of a bill's last parcels. */
const PARCELS_NAMED = 3;
/** Fewer days in order than this in a year are not worth a page. */
const YEAR_MIN_DAYS = 7;

const page = (p: Partial<StoryPage> & Pick<StoryPage, "kicker" | "title">): StoryPage => ({
  text: "",
  figure: null,
  rows: [],
  share: null,
  ...p,
});
type Rows = StoryPage["rows"];
const row = (label: string, value: string | null | false | undefined): Rows =>
  value ? [{ label, value }] : [];

/** The twelve months of a year as bars; a month with nothing to count stays empty and says why. */
const yearBars = (
  title: string,
  values: ReadonlyMap<number, { readonly value: number; readonly text: string }>,
  none: (month: number) => string = () => "Sem lançamentos",
): StoryFigure => {
  const top = Math.max(...[...values.values()].map((v) => v.value));
  return {
    kind: "bars",
    title,
    bars: MONTHS.map((m, i): StoryBar => {
      const v = values.get(i + 1);
      return {
        label: capital(m).charAt(0),
        name: capital(m),
        value: v?.value ?? null,
        text: v?.text ?? none(i + 1),
        lit: v !== undefined && v.value > 0 && v.value === top,
      };
    }),
  };
};

/** "3 meses"; the first step, before a month of the cost of living, by its amount: "R$ 3 mil". */
const stepName = (s: ReserveStep) =>
  s.months === null ? `R$ ${s.amount / 1000_00} mil` : count(s.months, "mês", "meses");
const nextGoal = (s: ReserveStep | null | undefined) =>
  s ? row(`Próxima meta: ${stepName(s)}`, money(s.amount)) : [];

/** The pages of a month that closed, oldest fact first; null when it is not a story. */
const monthPages = (
  r: ProjectionResponse,
  m: MonthClose,
  /** "Virar o mês" itself, on the first days: the last page is the ceiling of the month begun. */
  turning: boolean,
): StoryPage[] => {
  const p = r.projection;
  const own = monthKey(m);
  const closed = `${capital(name(m.month))} fechou`;
  const ceiling =
    p.canSpend?.mode === "cards" && p.canSpend.budgetSource === "configured"
      ? p.canSpend.budget
      : null;
  const spend = r.facts?.spend?.month === own ? r.facts.spend : null;
  const used = spend && cents(spend.bills + spend.pix);
  const left = ceiling !== null && used !== null ? sub(ceiling, used) : null;
  const under = left !== null && left >= 0;
  const first = ymd(m.year, m.month, 1);
  const days = r.days?.since && r.days.since <= first ? r.days.months[own] : undefined;
  const win = <K extends Win["kind"]>(kind: K) =>
    m.wins.find((w): w is Extract<Win, { kind: K }> => w.kind === kind);
  const blue = win("blue");
  const good = [
    m.redDays === 0 && "Nenhum dia no vermelho.",
    blue && blue.months > 1 && `São ${blue.months} meses seguidos no azul.`,
    win("cards-down") && "As faturas do cartão foram menores que as do mês anterior.",
  ]
    .filter(Boolean)
    .slice(0, 2)
    .join(" ");
  const flow = text(`Entrou ${money(m.entrada)} e saiu ${money(m.saiu)}.`, good);
  const rows: Rows = [
    ...row(
      "Teto",
      left !== null && (left >= 0 ? `Sobraram ${money(left)}` : `Passou ${money(cents(-left))}`),
    ),
    ...row(
      "Guardado",
      m.saved > 0 && `${money(m.saved)}${m.savedShare === null ? "" : ` · ${m.savedShare}%`}`,
    ),
    ...row("Dias fechados", days !== undefined && `${days} de ${m.lastDay}`),
  ];
  const older = Object.keys(r.sheet.tabs).some(
    (t) => /^\d{4}$/.test(t) && Number(t) < (p.months[0]?.year ?? 0),
  );
  const start = m.record?.ends[0];
  const record =
    older && start
      ? `O maior saldo de fim de mês desde ${name(start.month)} de ${start.year}`
      : "O maior saldo de fim de mês da planilha";
  // The page's own fact first; the picture has room for four lines.
  const told = [...(m.record ? [record] : []), ...m.wins.map(winText)].slice(0, 4);
  const share = told.length > 0 ? { title: closed, lines: told, bars: false } : null;
  const pages: StoryPage[] = [
    m.record
      ? page({
          kicker: closed,
          title: record,
          text: `${money(m.balance)} no dia ${m.lastDay}. O recorde anterior era de ${name(m.record.before.month)}${m.record.before.year === m.year ? "" : ` de ${m.record.before.year}`}: ${money(m.record.before.balance)}.`,
          figure: {
            kind: "line",
            title: "Saldo no fim de cada mês",
            points: m.record.ends.map((e) => ({
              label: `${capital(name(e.month)).slice(0, 3)} ${e.year}`,
              name: `${capital(name(e.month))} de ${e.year}`,
              value: e.balance,
              text: money(e.balance),
            })),
          },
          rows: [...row("Entrou", money(m.entrada)), ...row("Saiu", money(m.saiu)), ...rows],
          share,
        })
      : page({
          kicker: closed,
          title: `Com ${money(m.balance)} na conta`,
          text: flow,
          rows,
          share,
        }),
  ];
  const next = monthPlus(own, 1);
  if (under && spend && used !== null && ceiling !== null)
    pages.push(
      page({
        kicker: `Teto de ${name(m.month)}`,
        title: `Sobraram ${money(left)}`,
        text: text(`Foram ${money(used)} dos ${money(ceiling)} do teto.`),
        figure: { kind: "meter", used: usedPercent(used, ceiling) ?? 0, title: "Do teto usado" },
        rows: [
          ...row(`Faturas de ${monthOf(next)}`, money(spend.bills)),
          ...row(`Pix de ${name(m.month)}`, spend.pix > 0 && money(spend.pix)),
        ],
      }),
    );
  if (m.inRange !== null && m.savedShare !== null)
    pages.push(
      page({
        kicker: closed,
        title: `${m.savedShare}% das entradas foram para a Economia`,
        text: text(
          `A faixa do método é de ${KEPT_RANGE.min}% a ${KEPT_RANGE.max}%.`,
          m.inRange === 1
            ? `É a primeira vez em ${m.year}.`
            : `É o ${m.inRange}º mês de ${m.year} na faixa.`,
        ),
        figure: {
          kind: "range",
          title: "Parte das entradas que foi para a Economia",
          value: m.savedShare,
          from: KEPT_RANGE.min,
          to: KEPT_RANGE.max,
          max: 40,
        },
        rows: [...row("Entradas", money(m.ownIncome)), ...row("Economia", money(m.saved))],
      }),
    );
  const cs = p.canSpend;
  if (turning && ceiling !== null && cs) {
    const now = parts(p.today).month;
    pages.push(
      page({
        kicker: `${capital(name(now))} começou`,
        title: `O teto de ${name(now)} é ${money(ceiling)}`,
        text: `Contam as faturas que vencem em ${monthOf(monthPlus(p.today.slice(0, 7), 1))} e o Pix de ${name(now)}.`,
        figure: { kind: "meter", used: cs.usedPercent ?? 0, title: "Do teto usado" },
        rows: [
          ...row("Já usado", money(cs.accumulated)),
          ...row("Ainda cabem", cs.overBy === 0 && money(cs.left)),
        ],
      }),
    );
  }
  return pages;
};

/** What a closed month's story says, for "Ver o resumo de setembro" in Mês; null when it has none. */
export const monthStory = (
  r: ProjectionResponse,
  year: number,
  month: number,
  turning = false,
): Story | null => {
  const m = monthClose(r.projection.months, year, month);
  if (!m) return null;
  return {
    id: `mes:${monthKey(m)}`,
    kind: "mes",
    label: turning ? "Virar o mês" : `Resumo de ${name(month)}`,
    name: `Resumo de ${name(month)}`,
    tone: m.result < 0 ? "neutral" : "good",
    pages: monthPages(r, m, turning),
  };
};

/** "Seu 2026": the year that closed, in up to six pages, on January. */
const yearStory = (r: ProjectionResponse, year: number): Story | null => {
  const p = r.projection;
  const ceiling = p.canSpend?.budgetSource === "configured" ? p.canSpend.budget : null;
  const y = yearRecap(p.months, year, ceiling);
  if (!y) return null;
  const { months } = y;
  const bars = (title: string, of: (m: (typeof months)[number]) => Cents) =>
    yearBars(title, new Map(months.map((m) => [m.month, { value: of(m), text: money(of(m)) }])));
  const since = y.months[0]?.month ?? 1;
  const pages: StoryPage[] = [
    page({
      kicker: "Entrou e saiu",
      title: `Entrou ${money(y.entrada)} em ${year}`,
      text: text(
        `E saiu ${money(y.saiu)}.`,
        since > 1 && `A planilha tem lançamentos desde ${name(since)}.`,
      ),
      figure: bars("Quanto entrou em cada mês", (m) => m.entrada),
      share: { title: `Quanto entrou em cada mês de ${year}`, lines: [], bars: true },
    }),
  ];
  const whole =
    y.sobra >= 0
      ? `No ano todo, foram ${money(y.sobra)}.`
      : `No ano todo, saiu ${money(cents(-y.sobra))} a mais do que entrou${y.saved > 0 ? ", contando o que foi para a reserva" : ""}.`;
  pages.push(
    y.best
      ? page({
          kicker: "O que sobrou",
          title: `${capital(name(y.best.month))} foi o mês que mais sobrou`,
          text: `Sobraram ${money(y.best.sobra)} no mês. ${whole}`,
          figure: bars("Quanto sobrou em cada mês", (m) => m.sobra),
          share: {
            title: `${capital(name(y.best.month))} foi o mês que mais sobrou`,
            lines: [],
            bars: true,
          },
        })
      : page({
          kicker: "O que sobrou",
          title: "O resultado de cada mês",
          text: whole,
          figure: bars("Entradas menos saídas em cada mês", (m) => m.sobra),
        }),
  );
  const { under } = y;
  if (under && under.months.length > 0) {
    const title = `${under.months.length} de ${y.months.length} meses com as faturas dentro do teto`;
    pages.push(
      page({
        kicker: "Teto",
        title,
        text: `Com o teto de hoje, ${money(under.ceiling)}.`,
        figure: {
          kind: "months",
          title: "Meses com as faturas dentro do teto",
          months: MONTHS.map((m, i) => ({
            label: capital(m).charAt(0),
            name: capital(m),
            on: under.months.includes(i + 1),
          })),
        },
        share: { title, lines: [], bars: false },
      }),
    );
  }
  if (y.saved > 0) {
    const steps = p.reserve ? reserveSteps(p.reserve) : null;
    const top = steps?.steps[steps.reached - 1];
    pages.push(
      page({
        kicker: "Reserva",
        title: `${money(y.saved)} guardados em ${year}`,
        text: y.savedShare === null ? "" : `Foram ${y.savedShare}% das entradas.`,
        figure: steps && {
          kind: "steps",
          title: "Metas da reserva",
          steps: steps.steps.map((s, i) => ({ label: stepName(s), on: i < steps.reached })),
        },
        rows: [
          ...row("Reserva hoje", p.reserve && p.reserve.kept > 0 && money(p.reserve.kept)),
          ...nextGoal(steps?.next),
        ],
        share: top?.months
          ? {
              title: `A reserva cobre ${count(top.months, "mês", "meses")} de custo de vida`,
              lines: [],
              bars: false,
            }
          : { title: `Reserva maior no fim de ${year}`, lines: [], bars: false },
      }),
    );
  }
  const closed = Object.entries(r.days?.months ?? {})
    .filter(([k]) => k.startsWith(`${year}-`))
    .map(([k, n]) => ({ month: Number(k.slice(5)), n }));
  const total = closed.reduce((s, x) => s + x.n, 0);
  if (r.days && total >= YEAR_MIN_DAYS) {
    const best = closed.reduce((a, b) => (b.n > a.n ? b : a));
    const title = `${total} dias com a planilha em dia`;
    pages.push(
      page({
        kicker: "Dias em dia",
        title,
        text: text(
          r.days.since && r.days.since > ymd(year, 1, 1) && `Contados desde ${day(r.days.since)}.`,
          `O mês com mais dias foi ${name(best.month)}: ${best.n} de ${daysInMonth(year, best.month)}.`,
        ),
        figure: yearBars(
          "Dias em dia em cada mês",
          new Map(closed.map((x) => [x.month, { value: x.n, text: count(x.n, "dia") }])),
          // The days began to be counted later than the sheet: the months before are not empty ones.
          (month) =>
            r.days?.since && ymd(year, month, daysInMonth(year, month)) < r.days.since
              ? "Ainda sem contagem"
              : "Nenhum dia",
        ),
        rows: row("Maior sequência até hoje", count(r.days.best, "dia")),
        share: { title, lines: [`Em ${year}`], bars: true },
      }),
    );
  }
  if (y.bills > 0) {
    const billed = y.months.filter((m) => m.bills > 0);
    const low = billed.reduce((a, b) => (b.bills < a.bills ? b : a));
    const high = billed.reduce((a, b) => (b.bills > a.bills ? b : a));
    pages.push(
      page({
        kicker: "Faturas",
        title: `As faturas somaram ${money(y.bills)}`,
        text: `Em média, ${money(y.billsAverage)} por mês. Só os seus cartões contam.`,
        figure: bars("Faturas de cada mês", (m) => m.bills),
        rows:
          billed.length > 1
            ? [
                ...row(`Maior, em ${name(high.month)}`, money(high.bills)),
                ...row(`Menor, em ${name(low.month)}`, money(low.bills)),
              ]
            : [],
        share: { title: `As faturas de ${year}, mês a mês`, lines: [], bars: true },
      }),
    );
  }
  return {
    id: `ano:${year}`,
    kind: "ano",
    label: `Seu ${year}`,
    name: `Retrospectiva de ${year}`,
    // What went to the reserve leaves the account and is still the owner's.
    tone: y.sobra + y.saved < 0 ? "neutral" : "good",
    pages: pages.map((x, i) => ({
      ...x,
      kicker: `${i + 1} de ${pages.length} · ${x.kicker}`,
    })),
  };
};

/** A goal of the reserve that the last savings crossed. */
const goalStory = (r: ProjectionResponse): Story | null => {
  const g = r.projection.reserve && goalReached(r.projection.reserve, r.facts?.kept ?? []);
  if (!g) return null;
  const title =
    g.step.months === null
      ? `A reserva chegou a ${money(g.step.amount)}`
      : `A reserva chegou a ${count(g.step.months, "mês", "meses")} de custo de vida`;
  return {
    // By the year it was reached: one from the end of December stays the same in January.
    id: `reserva:${g.on.slice(0, 4)}:${g.step.months ?? 0}`,
    kind: "reserva",
    label: "Reserva",
    name: title,
    tone: "good",
    pages: [
      page({
        kicker: `Meta ${g.index} de ${g.steps.length}`,
        title,
        text: text(
          `Com o que você guardou nos últimos dias, ela chegou a ${money(g.kept)}.`,
          g.step.months !== null && `Dá para ${count(g.step.months, "mês", "meses")} sem salário.`,
        ),
        figure: {
          kind: "steps",
          title: "Metas da reserva",
          steps: g.steps.map((s, i) => ({ label: stepName(s), on: i < g.index })),
        },
        rows: [
          ...row("Guardado", money(g.kept)),
          ...nextGoal(g.next),
          ...row("Faltam", g.next && money(g.missing)),
        ],
      }),
    ],
  };
};

/** The owner's part of a plan's last parcel. */
const lastPart = (p: InstallmentPlan): Cents => {
  const last = p.bills.at(-1);
  return last ? sub(last.amount, last.theirs) : cents(0);
};

/** The bank lists the plan's last parcel on this bill: one it only should have is not told. */
const listed = (lines: readonly BankCardLine[], p: InstallmentPlan) => {
  const amount = p.bills.at(-1)?.amount;
  return lines.some(
    (l) =>
      !l.projected &&
      l.installment === p.installments &&
      amount !== undefined &&
      samePurchase(l, {
        ...l,
        installments: p.installments,
        amount,
        description: p.description,
      }),
  );
};

/**
 * The last parcels of the owner's purchases, once the bill that has them is closed and on the
 * sheet: "lançadas", never "pagas", because the sheet does not say a bill was paid.
 */
const parcelStories = (r: ProjectionResponse): Story[] => {
  const p = r.projection;
  const today = p.today;
  const people = [...new Set((r.bank?.owners ?? []).map((m) => m.person))];
  const bills = (r.bank?.checks ?? []).filter(
    (c) =>
      c.closed &&
      c.gap === 0 &&
      c.sheet > 0 &&
      Date.parse(today) - Date.parse(c.due) <= PARCEL_DAYS * 86_400_000,
  );
  if (bills.length === 0) return [];
  const from = bills.map((c) => c.due.slice(0, 7)).sort()[0] ?? today.slice(0, 7);
  const plans = plansOf(r, people, from);
  return bills.flatMap((c): Story[] => {
    const month = c.due.slice(0, 7);
    const ended = plans.filter(
      (x) =>
        x.last === month &&
        lastPart(x) > 0 &&
        normalizeName(x.card) === normalizeName(c.card) &&
        listed(c.lines, x),
    );
    const [only] = ended;
    if (!only) return [];
    const store = (d: string) => bankLineName({ description: d, installment: 1 });
    const one = ended.length === 1;
    const title = one
      ? `Acabaram as parcelas de ${store(only.description)}`
      : `Acabaram as parcelas de ${ended.length} compras`;
    const done = (n: number) => `${n} de ${n}`;
    return [
      {
        id: `parcela:${normalizeName(c.card)}:${month}`,
        kind: "parcela",
        label: "Parcelas",
        name: title,
        tone: "good",
        pages: [
          page({
            kicker: `Fatura do ${c.card} de ${monthOf(month)}`,
            title,
            text: `As próximas faturas já não têm ${one ? "essa compra" : "essas compras"}.`,
            figure: {
              kind: "card",
              title: one
                ? `${store(only.description)} · última parcela`
                : `${ended.length} compras · últimas parcelas`,
              card: c.card,
              amount: money(add(...ended.map(lastPart))),
              chip: one ? done(only.installments) : null,
            },
            rows: one
              ? [
                  ...row("Parcelas lançadas", done(only.installments)),
                  ...row(`Fatura de ${monthOf(monthPlus(month, 1))}`, "Sem essa parcela"),
                ]
              : [
                  ...ended
                    .slice(0, PARCELS_NAMED)
                    .flatMap((x) => row(store(x.description), done(x.installments))),
                  ...row(
                    "Outras",
                    ended.length > PARCELS_NAMED && String(ended.length - PARCELS_NAMED),
                  ),
                ],
          }),
        ],
      },
    ];
  });
};

/** 7, 30, 100 or 365 days with the sheet in order, in total. */
const daysStory = (r: ProjectionResponse): Story | null => {
  const d = r.days;
  if (!d?.mark || !d.since) return null;
  const today = parts(r.projection.today);
  const at = new Date(`${d.mark.date}T12:00:00Z`).getUTCDay();
  const title = `${d.mark.days} dias com a planilha em dia`;
  return {
    id: `dias:${d.mark.days}`,
    kind: "dias",
    label: "Planilha em dia",
    name: title,
    tone: "good",
    pages: [
      page({
        kicker: `${WEEKDAYS[at]}, ${day(d.mark.date)}`,
        title,
        text: "Cada um fechado por você. Não precisam ser seguidos.",
        figure: { kind: "ring", title: "Dias em dia", count: d.mark.days },
        rows: [
          ...row(
            "Primeiro dia fechado",
            `${day(d.since)}${parts(d.since).year === today.year ? "" : ` de ${parts(d.since).year}`}`,
          ),
          ...row(
            "Neste mês",
            `${d.months[r.projection.today.slice(0, 7)] ?? 0} de ${count(today.day, "dia")}`,
          ),
        ],
      }),
    ],
  };
};

/**
 * Every story with a reason to show today, the one to open first on top: the year, the month that
 * closed, a goal of the reserve, the last parcels, the days in order.
 */
export const storiesOf = (r: ProjectionResponse): Story[] => {
  const today = parts(r.projection.today);
  const before = monthBefore(r.projection.today);
  return [
    today.month === YEAR_STORY_MONTH ? yearStory(r, today.year - 1) : null,
    today.day <= TURN_DAYS ? monthStory(r, before.year, before.month, true) : null,
    goalStory(r),
    ...parcelStories(r),
    daysStory(r),
  ].filter((s): s is Story => s !== null && s.pages.length > 0);
};
