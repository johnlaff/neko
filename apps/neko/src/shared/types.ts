import type {
  BankMovement,
  BillCheck,
  CardConfig,
  Cents,
  ClosedSpend,
  DailySuggestion,
  DayCounts,
  Habit,
  KeptDay,
  OwnerMark,
  PhoneTrust,
  Projection,
  RefValue,
  StalledBank,
  SubscriptionList,
  SubscriptionNews,
  TransferDue,
  WatchNews,
  WeekSpend,
} from "@neko/engine";
import { z } from "zod";
import { Person } from "./people.ts";
import type { PointsView } from "./points.ts";
import type { IgnoredItem, LaunchedView, QueueItemView, SaldoRead } from "./queue.ts";
import type { VouchersView } from "./vouchers.ts";

/** Shared by the Worker and the web app; no runtime-specific types here. */

export type DailySource = "settings" | "sheet-note" | "inferred";

/**
 * The diário forecast and where it came from. Without a setting, the method's rule applies: use
 * the real average when it is higher than the plan, never a lower number that paints things green.
 */
export interface DailyForecast {
  readonly value: number;
  readonly source: DailySource;
  /** "previsão do diário" note found in the sheet, with the month it sits in. */
  readonly sheetNote: { readonly perDay: number; readonly date: string } | null;
  /** Average daily card + diário spending over the last 3 full months. */
  readonly inferred: number;
}

export interface ProjectionResponse {
  readonly projection: Projection;
  readonly daily: DailyForecast;
  readonly cardsKnown: readonly CardConfig[];
  readonly sheet: {
    readonly id: string;
    readonly version: string;
    readonly modifiedTime: string;
    readonly readAt: string;
    /** Tab title → gid, for links straight to a cell. */
    readonly tabs: Record<string, number>;
  };
  /**
   * Days the sheet changed, as a streak. Attached fresh on every read, never cached with the
   * projection; absent from copies saved before it existed.
   */
  readonly habit?: Habit;
  /** Neko may write to the sheet now (specs/005-lancamentos); attached fresh, never cached. */
  readonly writing?: boolean;
  /** Who the owner splits with, as Ajustes has them; attached fresh, absent from older copies. */
  readonly people?: readonly Person[];
  /** Bank against sheet (specs/003-open-finance); absent with no bank linked. */
  readonly bank?: BankView | null;
  /** The Diário previsto (specs/005-lancamentos, Fase 3); absent from older copies. */
  readonly previsto?: PrevistoView;
  /** Cards and Pix of the last whole week and the one before, for Sunday's summary; absent without a bank. */
  readonly week?: WeekSpend | null;
  /**
   * Mia's line at the top of Hoje (specs/004-mia, "A linha da Mia em Hoje"). Attached fresh by
   * GET /api/projection and /api/today, never cached; absent from every other read.
   */
  readonly nota?: MiaNote | null;
  /** What the moments need besides the projection (specs/009-momentos); absent from older copies. */
  readonly facts?: {
    /** The month that closed against the ceiling; null without a bank that covers it. */
    readonly spend: ClosedSpend | null;
    /** Kept on the sheet in the last week, day by day. */
    readonly kept: readonly KeptDay[];
  };
  /** The days the sheet was put in order, in total and by month; fresh on every read, like `habit`. */
  readonly days?: DayCounts;
  /** The moment to show now and the ones to see again; attached fresh, never cached. */
  readonly moments?: MomentsView;
  /**
   * Livelo's points (specs/011-pontos), for Faturas; attached fresh, never cached. Null before
   * Livelo's first balance, absent from older copies.
   */
  readonly points?: PointsView | null;
  /**
   * The owner's VR and VA (specs/012-alelo), for Faturas; attached fresh, never cached. Absent from
   * older copies and when they could not be read.
   */
  readonly vouchers?: VouchersView;
}

/** A moment (specs/009-momentos) in full: the pages both the site and the app draw as they come. */
export interface Story {
  /** `mes:2026-09`, `ano:2026`, `reserva:2026:3`, `parcela:<card>:2026-10`, `dias:30`. */
  readonly id: string;
  readonly kind: "mes" | "ano" | "reserva" | "parcela" | "dias";
  /** The small line on top of every page: "Virar o mês", "Seu 2026". */
  readonly label: string;
  /** What Hoje's pill and Mês call it: "Resumo de setembro". */
  readonly name: string;
  /** The ground it is drawn on: the state's green, or the neutral one. Never the red. */
  readonly tone: "good" | "neutral";
  readonly pages: readonly StoryPage[];
}

export interface StoryPage {
  readonly kicker: string;
  readonly title: string;
  /** May be empty. */
  readonly text: string;
  readonly figure: StoryFigure | null;
  readonly rows: readonly { readonly label: string; readonly value: string }[];
  /** The picture to share, in words without amounts; null when the page has none. */
  readonly share: {
    readonly title: string;
    readonly lines: readonly string[];
    /** The figure's bars go in the picture too. */
    readonly bars: boolean;
  } | null;
}

export interface StoryBar {
  /** One letter under the bar. */
  readonly label: string;
  readonly name: string;
  /** Null: nothing on the sheet. */
  readonly value: number | null;
  /** The value in words, for who hears the figure. */
  readonly text: string;
  /** The one the page is about. */
  readonly lit: boolean;
}

export type StoryFigure = { readonly title: string } & (
  | { readonly kind: "bars"; readonly bars: readonly StoryBar[] }
  /** Whole percent used; may pass 100. */
  | { readonly kind: "meter"; readonly used: number }
  | {
      readonly kind: "range";
      readonly value: number;
      readonly from: number;
      readonly to: number;
      readonly max: number;
    }
  | {
      readonly kind: "steps";
      readonly steps: readonly { readonly label: string; readonly on: boolean }[];
    }
  | {
      readonly kind: "months";
      readonly months: readonly {
        readonly label: string;
        readonly name: string;
        readonly on: boolean;
      }[];
    }
  /** A bill's card in its bank's colours: what ended on it, how much that was and "12 de 12". */
  | {
      readonly kind: "card";
      readonly card: string;
      readonly amount: string;
      readonly chip: string | null;
    }
  | { readonly kind: "ring"; readonly count: number }
  | {
      readonly kind: "line";
      readonly points: readonly {
        readonly label: string;
        readonly name: string;
        readonly value: number;
        readonly text: string;
      }[];
    }
);

export interface MomentsView {
  /** At most one a day; null when there is none, or they are switched off in Ajustes. */
  readonly now: Story | null;
  /** Opened in the last week, newest first, to see again in Mês. */
  readonly recent: readonly Story[];
}

/**
 * One line at the top of Hoje: what the daily watch found, or Mia's routine. One at a time, the
 * most urgent first; dismissed or tapped, it does not come back, on any device.
 */
export interface MiaNote {
  /** `vigia:<key>` or `rotina:<id>`: what POST /api/mia/nota marks as seen. */
  readonly id: string;
  readonly tipo: "vigia" | "rotina";
  /** The small line over the sentence: "Cobrança repetida", "Semana de 8 a 14 nov". */
  readonly titulo: string;
  /** One plain sentence, numbers as the bank and the sheet have them. */
  readonly texto: string;
  /** The fact alone, enough while a tap brings what to do from Mia; null: `texto` says it all. */
  readonly curto?: string | null;
  /** What a tap asks Mia; null when the tap only opens her screen (her routine waits there). */
  readonly pergunta: string | null;
  /** Where a tap goes: her screen, or Faturas while Mia is off. */
  readonly abre: "mia" | "faturas";
}

/** The Diário previsto: on or off, its value, and what the bank says a day costs. */
export interface PrevistoView {
  readonly on: boolean;
  /** Value per day; with it off, the Diário Neko uses for the pace. */
  readonly value: number;
  /** When the value was approved; the review comes 3 months later. */
  readonly since: string | null;
  /** From the bank: what a usual day costs. Null with no bank, or too little of it. */
  readonly suggestion: DailySuggestion | null;
  /** Every 3 months while on: the real cost of a day since `from`, beside the value. */
  readonly review: { readonly real: number; readonly from: string } | null;
  /** The last year tab: the forecast fills the days up to its December. */
  readonly lastYear: number;
}

export interface CardLimit {
  /** The sheet's card name. */
  readonly card: string;
  readonly limit: Cents;
  readonly available: Cents;
}

export interface CardEnd {
  /** The sheet's card name. */
  readonly card: string;
  readonly last4: string;
}

/** Only divergences: the bank never changes a balance, a bill or the projection. */
export interface BankView {
  /** When Meu Pluggy last read the bank read longest ago; null before the first read. */
  readonly syncedAt: string | null;
  /** Future bills of the cards tied to a sheet name, with the parcels already owed. */
  readonly checks: readonly BillCheck[];
  /** The sheet's cards the linked banks have, as mapped in Ajustes; absent before. */
  readonly linked?: readonly string[];
  /** Each linked card's limit and what is free of it; absent from a Worker that predates it. */
  readonly limits?: readonly CardLimit[];
  /** The last four digits of each linked card that has one number only; absent before. */
  readonly cardEnds?: readonly CardEnd[];
  /** Account movements with no line in the sheet, oldest first. */
  readonly missing: readonly BankMovement[];
  /** Para lançar: what the bank showed and the sheet does not have yet. */
  readonly queue?: readonly QueueItemView[];
  /** Items set aside with Ignorar, still in the bank's window: one tap brings each back. */
  readonly ignored?: readonly IgnoredItem[];
  /** Today's launches still in the sheet, to undo after the toast; absent from a Worker that predates it. */
  readonly launched?: readonly LaunchedView[];
  /** Yesterday's Saldo against the accounts; null without a balance to compare. */
  readonly saldo?: SaldoRead | null;
  /** Charges that come back each month on your cards; absent from a Worker that predates it. */
  readonly subscriptions?: SubscriptionsView;
  /** Purchases on your cards marked as someone else's; absent from a Worker that predates it. */
  readonly owners?: readonly OwnerMark[];
  /** People whose part goes in when their Pix lands (set on their page in Faturas); absent before. */
  readonly onArrival?: readonly string[];
  /** Money to move into an account before the bank debits a bill from it; absent before. */
  readonly transfers?: readonly TransferDue[];
  /** Avisos de compra: how each bank app's reads fared against the bank; absent before. */
  readonly phone?: readonly PhoneTrust[];
  /** Banks Meu Pluggy has not read for two days or more; absent from a Worker that predates it. */
  readonly stalled?: readonly StalledBank[];
  /** The daily watch: a charge that came twice, a refund, this week; absent from an older Worker. */
  readonly watch?: readonly WatchNews[];
}

/** Engine `subscriptionList`: each subscription with the owner's marks, and the ones he cut. */
export interface SubscriptionsView extends SubscriptionList {
  /**
   * A new one, one that went up, or one marked to cancel that charged again, this week (the 06:00
   * read says each once); absent before.
   */
  readonly news?: readonly SubscriptionNews[];
}

export interface HistoryPoint {
  readonly at: string;
  readonly today: string;
  readonly monthEndProjected: Cents;
}

export interface HistoryResponse {
  readonly points: readonly HistoryPoint[];
  /** Last minus first month-end projection; null with fewer than two readings. */
  readonly delta: Cents | null;
}

const CentsSchema = z.number().int().nonnegative();

const Day = z.number().int().min(1).max(31);

export const UserSettings = z.object({
  /** Planned diário per day, in cents. Null: the sheet's diário plan note, then the past average. */
  dailyForecast: CentsSchema.nullable().default(null),
  usualCard: z.string().min(1).nullable().default(null),
  cycleBudget: CentsSchema.nullable().default(null),
  cards: z
    .array(
      z.object({
        name: z.string().min(1),
        closingDay: Day,
        dueDay: Day,
      }),
    )
    .default([]),
  /** Cards someone else pays (e.g. a partner's), left out of your spending pace. */
  othersCards: z.array(z.string().min(1)).default([]),
  /** Each bank card to its name in the sheet; a null number covers the whole card account. */
  bankCards: z
    .array(
      z.object({
        accountId: z.string().min(1).max(64),
        cardNumber: z
          .string()
          .regex(/^\d{4}$/)
          .nullable(),
        card: z.string().min(1).max(60),
      }),
    )
    .max(20)
    .default([]),
  /** Conferência points already checked (see `issueKey`), hidden from Hoje. */
  reviewed: z.array(z.string().min(1).max(120)).max(300).default([]),
  /** Off: Neko writes nothing to the sheet, whatever is tapped (specs/005-lancamentos). */
  writing: z.boolean().default(true),
  /** Off: no moment opens or shows in Hoje (specs/009-momentos); Mês keeps its summaries. */
  moments: z.boolean().default(true),
  /** What each linked account is, as the owner answered: where savings go, or day to day. */
  accountUse: z.record(z.string().min(1).max(64), z.enum(["guardado", "corrente"])).default({}),
  /** Subscriptions (see engine `subscriptions`, by key) the owner marked to cancel. */
  cancel: z.array(z.string().min(1).max(120)).max(100).default([]),
  /** The day each subscription was marked to cancel: a charge after it is news. */
  cancelOn: z
    .record(z.string().min(1).max(120), z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .default({}),
  /** Subscriptions kept on purpose (Revisar uma a uma › Manter). */
  kept: z.array(z.string().min(1).max(120)).max(100).default([]),
  /** What the owner said is not a subscription: out of the list. */
  notSubs: z.array(z.string().min(1).max(120)).max(100).default([]),
  /** People with no certain day to pay back: their part goes in when their Pix lands, not planned. */
  onArrival: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  /**
   * Purchases on your cards that are someone else's (see engine `ownerKey`, `monthlyKey`), to be
   * paid back: all of each, or their `share` of each charge when the owner split it.
   */
  owners: z
    .array(
      z.object({
        key: z.string().min(1).max(160),
        person: z.string().trim().min(1).max(40),
        share: CentsSchema.optional(),
      }),
    )
    .max(200)
    .default([]),
  /** Who the owner splits with (Ajustes › Pessoas); a name only on a mark is a person too. */
  people: z.array(Person).max(20).default([]),
  /** What Neko calls the owner; empty until they say. */
  ownName: z.string().trim().max(40).default(""),
  /** Origins (bank text, see `originKey`) the owner launched as savings: proposed so next time. */
  savedOrigins: z.array(z.string().min(1).max(80)).max(100).default([]),
  /**
   * The Diário previsto (specs/005-lancamentos, Fase 3): the day the owner approved its value,
   * `dailyForecast`, written on the days ahead; null while it is off.
   */
  previstoSince: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  /** The last fill or change of the Diário previsto and the settings before it, for Desfazer. */
  previstoUndo: z
    .object({
      entry: z.string().uuid(),
      dailyForecast: z.number().int().nonnegative().nullable(),
      since: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable(),
    })
    .nullable()
    .default(null),
});
export type UserSettings = z.infer<typeof UserSettings>;

/**
 * What a page of Ajustes changes: only the fields it sends, over the settings as they are now. A
 * card's closing day goes with its due day (null takes the owner's answer back); `others` says
 * whether someone else pays it.
 */
export const SettingsPatch = z
  .object({
    dailyForecast: UserSettings.shape.dailyForecast.unwrap(),
    usualCard: UserSettings.shape.usualCard.unwrap(),
    cycleBudget: UserSettings.shape.cycleBudget.unwrap(),
    reviewed: UserSettings.shape.reviewed.unwrap(),
    writing: z.boolean(),
    moments: z.boolean(),
    ownName: UserSettings.shape.ownName.unwrap(),
    card: z.object({
      name: z.string().min(1).max(60),
      dueDay: Day.optional(),
      closingDay: Day.nullable().optional(),
      others: z.boolean().optional(),
    }),
  })
  .partial()
  .strict();
export type SettingsPatch = z.infer<typeof SettingsPatch>;

/** Ajustes › Bancos: the linked banks, what each one has, and how its cards map to the sheet. */
export interface BanksResponse {
  /** False until the Pluggy keys are set on the Worker. */
  readonly configured: boolean;
  readonly cards: UserSettings["bankCards"];
  readonly items: readonly {
    readonly itemId: string;
    readonly label: string;
    readonly syncedAt: string | null;
    readonly error: string | null;
    readonly accounts: readonly {
      readonly id: string;
      readonly name: string;
      readonly card: boolean;
      readonly last4: string | null;
      readonly balance: Cents;
      /** Last four digits of each physical card seen on this card account. */
      readonly cardNumbers: readonly string[];
      /** For an account (not a card): where its money goes, as the owner said; null unanswered. */
      readonly use: "guardado" | "corrente" | null;
    }[];
  }[];
}

/**
 * POST /api/statement: the bank's bill PDF read and kept, with the lines it added to what Open
 * Finance sent; or why it was not kept.
 */
export type StatementAnswer =
  | {
      readonly read: true;
      readonly due: string;
      readonly cards: number;
      readonly lines: number;
      readonly added: readonly {
        readonly card: string;
        readonly description: string;
        readonly amount: number;
      }[];
    }
  | {
      readonly read: false;
      /**
       * `mismatch`: a card's lines do not make the total it prints (`problems` says which);
       * `unreadable`: no read came out (a password or a damaged file); `account`: no linked card
       * account has these card numbers; `paused`: the month's AI budget is spent.
       */
      readonly reason: "mismatch" | "unreadable" | "account" | "paused";
      readonly problems?: readonly {
        readonly card: string | null;
        readonly printed: number;
        readonly read: number;
      }[];
      readonly pausedUntil?: string;
    };

/** GET /api/mia: whether Mia is on and how much of the month's cap is spent. */
export interface MiaStatus {
  readonly ligada: boolean;
  /** Whole percent of the monthly cap. */
  readonly usadoPct: number;
  /** `AAAA-MM-DD` Mia comes back, when the cap was reached. */
  readonly pausadaAte: string | null;
  /** 2 when her agent answers (POST /api/mia2); absent or 1 for the first Mia. */
  readonly versao?: 1 | 2;
  /** "Antes de conversar com a Mia" was read; until then her screen opens on it. */
  readonly sobre?: boolean;
  /** "Lembrar entre conversas" (Ajustes). */
  readonly memoria?: boolean;
  /** "Ouvir" is there: the voice's key is configured. */
  readonly voz?: boolean;
}

/** POST /api/mia2: a question, in the conversation `sessao` when there is one. */
export interface Mia2Ask {
  /** Empty only with a picture. */
  readonly pergunta: string;
  readonly sessao?: string | undefined;
  /** A receipt or a screenshot, already made small by the app; read once and never kept here. */
  readonly foto?: { readonly tipo: "image/jpeg"; readonly dados: string } | undefined;
}

/** A money value of Mia 2's text, as written, and whether it came from the Neko. */
export interface Mia2Valor {
  readonly conferido: boolean;
  /** The screen it was read from, to lead back to it. */
  readonly tela?: "hoje" | "faturas" | "mes" | "simular" | undefined;
  /** `AAAA-MM`, on Mês. */
  readonly mes?: string | undefined;
}

/** A chart Mia draws in the conversation, values in reais, one label per value. */
export interface Mia2Grafico {
  readonly titulo: string;
  readonly tipo: "linha" | "barras";
  readonly rotulos: readonly string[];
  readonly series: readonly { readonly nome: string; readonly valores: readonly number[] }[];
  /** What the title leaves out, short, at its right: "nov até o dia 12". */
  readonly nota?: string | undefined;
  /** The label the answer is about, drawn in ink among the others. */
  readonly destaque?: string | undefined;
  /** A dashed line across the plot, as the ceiling's. */
  readonly limite?: { readonly nome: string; readonly valor: number } | undefined;
}

/** One number of the board Mia shows: a short label over a value in reais, checked like her text. */
export interface Mia2Numero {
  readonly rotulo: string;
  readonly valor: number;
  readonly nota?: string | undefined;
  /** The screen it was read from, to lead back to it. */
  readonly tela?: "hoje" | "faturas" | "mes" | "simular" | undefined;
  /** `AAAA-MM`, on Mês. */
  readonly mes?: string | undefined;
}

/**
 * One line of POST /api/mia2's answer (NDJSON), in the order things happen. The text of a message
 * comes first in pieces (`parcial`, each the whole text so far), then whole (`mensagem`), with its
 * money values checked.
 */
export type Mia2Veredito = "cabe" | "aperta" | "nao_cabe";

export type Mia2Line =
  | { readonly t: "sessao"; readonly id: string }
  /** `passo` names what she is reading ("Faturas"), for the steps under the wait. */
  | { readonly t: "status"; readonly texto: string; readonly passo?: string | undefined }
  | { readonly t: "parcial"; readonly id: string; readonly texto: string }
  | {
      readonly t: "mensagem";
      readonly id: string;
      readonly texto: string;
      /** Keyed by the value exactly as it appears in `texto` (`R$ 1.234,56`). */
      readonly valores: Readonly<Record<string, Mia2Valor>>;
    }
  | { readonly t: "grafico"; readonly id: string; readonly grafico: Mia2Grafico }
  /** Two to four numbers side by side, label over value, every one checked. */
  | { readonly t: "numeros"; readonly id: string; readonly numeros: readonly Mia2Numero[] }
  /**
   * "Posso comprar?": the verdict of a purchase as the Neko computed it (tool posso_comprar), shown
   * above her words, which give the reason. Never her own words.
   */
  | {
      readonly t: "veredito";
      readonly id: string;
      readonly veredito: Mia2Veredito;
      /** The purchase checked, so what was assumed (card, at once) shows. Reais. */
      readonly valor: number;
      readonly parcelas: number;
      readonly meio: "cartao" | "pix";
      /** The card it went on (the main one when she was not told); none in Pix. */
      readonly cartao?: string | null | undefined;
      /** Split, the months the thing lasts, as said or as she guessed; 0 when used up at once. */
      readonly dura?: number | null | undefined;
    }
  /** How to pay was not said: the app asks with its own options and sends the pick as a question. */
  | { readonly t: "escolha"; readonly id: string; readonly cartao: string | null }
  /** What she left in Para lançar, shown here with its Lançar while it waits there. */
  | {
      readonly t: "lancamento";
      readonly id: string;
      /** The item's key in Para lançar (`mia:<id>`). */
      readonly chave: string;
      readonly nome: string;
      readonly valor: number;
    }
  /** She noted something the owner told her; `caminho` is what Desfazer sends back. */
  | {
      readonly t: "anotei";
      readonly id: string;
      readonly texto: string;
      readonly caminho: string;
    }
  /** What she read for this answer, once she is done. */
  | { readonly t: "leu"; readonly fontes: readonly Mia2Fonte[] }
  /** A number did not check: what this question showed so far gives way to a new answer. */
  | { readonly t: "refazendo" }
  /** `turno`: the answer's place in its conversation, to rate and to hear it; none when not kept. */
  | {
      readonly t: "fim";
      readonly turno?: number | undefined;
      /** About how long her voice takes on it; none while "Ouvir" is off. */
      readonly segundos?: number | undefined;
    }
  | {
      readonly t: "erro";
      /** `lembrancas`: the conversation holds her memory, and the owner turned it off since. */
      readonly motivo: "limite_mes" | "limite_conversa" | "lembrancas" | "falha";
    };

/** The lines that stay in an answer, in order. */
export type Mia2Parte = Extract<
  Mia2Line,
  { t: "mensagem" | "grafico" | "numeros" | "veredito" | "escolha" | "lancamento" | "anotei" }
>;

/** One place an answer read. */
export interface Mia2Fonte {
  /** As the app names it: "Faturas", "Parcelas", "Bancos". */
  readonly nome: string;
  /** What of it: "Nubank e Itaú", "outubro". */
  readonly detalhe?: string | undefined;
  /** Where it came from, and when that was last read. */
  readonly de?: "planilha" | "bancos" | undefined;
  readonly lida?: string | null | undefined;
}

export const MIA2_REASONS = ["numero", "entendeu", "longa", "faltou"] as const;
export type Mia2Motivo = (typeof MIA2_REASONS)[number];

/** A question and its answer from GET /api/mia2/conversas/:id. */
export interface Mia2Turno {
  readonly n: number;
  readonly pergunta: string;
  readonly foto: boolean;
  readonly partes: readonly Mia2Parte[];
  readonly fontes: readonly Mia2Fonte[];
  readonly fim: "parou" | "cheia" | "falhou" | null;
  readonly nota: { readonly boa: boolean; readonly motivo: Mia2Motivo | null } | null;
  readonly segundos?: number | undefined;
}

/** One row of Conversas. */
export interface Mia2Conversa {
  readonly id: string;
  readonly titulo: string;
  /** The first line of her first answer. */
  readonly linha: string;
  /** When it was last talked in (ISO). */
  readonly em: string;
  readonly tipo: "semana" | "mes" | null;
  readonly tom: "neg" | null;
}

/** GET /api/mia2/conversas: newest first; `antigas` were held before their words were kept. */
export interface Mia2Conversas {
  readonly conversas: readonly Mia2Conversa[];
  readonly antigas: number;
}

/** GET /api/mia2/lembrancas: what she noted across conversations. */
export interface Mia2Lembrancas {
  readonly ligada: boolean;
  readonly lembrancas: readonly {
    readonly id: string;
    readonly texto: string;
    readonly em: string;
  }[];
}

/**
 * What Mia left by herself (worker/routines.ts), from GET /api/mia2/rotina: Sunday's week or the
 * month just closed, shown as the start of a conversation the owner can go on with.
 */
export interface Mia2Rotina {
  /** `semana:2026-11-15`: each is shown once. */
  readonly id: string;
  readonly tipo: "semana" | "mes";
  /** Stands where a question would: "Resumo da semana", "Fechamento de outubro". */
  readonly titulo: string;
  readonly dia: string;
  /** Her conversation, where the owner's next question goes. */
  readonly sessao: string;
  /** 'neg' when the month it closes ended below zero. */
  readonly tom?: "neg" | null | undefined;
  /** Her answer as POST /api/mia2 showed it, a redone one already in place. */
  readonly partes: readonly Mia2Parte[];
  readonly fontes?: readonly Mia2Fonte[] | undefined;
  readonly segundos?: number | undefined;
}

/** One answer from POST /api/mia: `{{vN}}` in the text, each one's value beside it. */
export interface MiaReply {
  readonly texto: string;
  readonly valores: Readonly<Record<string, RefValue>>;
  readonly modelo: string | null;
}
