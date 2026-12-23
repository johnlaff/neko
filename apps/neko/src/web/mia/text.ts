import type {
  Mia2Conversa,
  Mia2Fonte,
  Mia2Motivo,
  Mia2Rotina,
  Mia2Veredito,
} from "../../shared/types.ts";
import { capitalize, dayLabel, HIDDEN_MONEY, money, shortDate, weekday } from "../format.ts";
import type { MiaTopic } from "../Mia.tsx";

/**
 * The words of Mia's screens (specs/004-mia), one file so the web and the Android app say the same:
 * test/copy.test.ts compares them with ui/MiaWords.kt.
 */

/** Under her name when her agent is on: the first Mia has fewer tools and does not say it. */
export const MIA_ROLE = "Lê tudo no Neko";
export const HELLO = "Oi, eu sou a Mia.";
export const HELLO_LINE =
  "Eu leio a sua planilha todo dia, pra você não precisar fazer conta de cabeça.";
/** Her own voice saying it (public/mia-oi.mp3 and res/raw/mia_oi.mp3), in seconds. */
export const HELLO_SECONDS = 6;

/** What a purchase's answer already says: not suggested after one. */
export const ROOM = "Quanto ainda cabe este mês?";
/**
 * A question the owner finishes: the chip puts its start in the field, the cursor after it, for
 * what, how much and in how many times. Mia checks it against the teto (posso_comprar).
 */
export const FILL = "Posso comprar…?";
export const FILL_TEXT = "Posso comprar ";
/** After "Não cabe" at once: the same purchase in parcels, how many finished in the field too. */
export const PARCEL = "E se eu parcelar…?";
export const PARCEL_TEXT = "E se eu parcelar em ";
/** What the method asks before parcels: in how many, and how long the thing lasts. */
const PARCEL_HINT = "e quanto tempo dura. Ex.: em 5x, dura uns 8 anos.";

export interface Fill {
  readonly text: string;
  readonly hint: string;
}
/**
 * Questions finished in the field: the chip puts their start there, the cursor after it, and the
 * line over the field says what to write until it is sent.
 */
export const FILLS: Readonly<Record<string, Fill>> = {
  [FILL]: {
    text: FILL_TEXT,
    hint: "O quê, quanto e como paga. Ex.: uma geladeira de R$\u00a03.000 no Pix ou em 5x",
  },
  [PARCEL]: { text: PARCEL_TEXT, hint: `Em quantas vezes, ${PARCEL_HINT}` },
};

const TOPICS: Record<MiaTopic, readonly string[]> = {
  hoje: [ROOM, "Como foram meus últimos 6 meses?"],
  faturas: [
    "Quanto vem nas próximas faturas?",
    "Mostra as faturas dos próximos meses",
    "Quanto tenho nos vales?",
  ],
  mes: ["Este mês está melhor que o anterior?", "Quanto gastei com mercado este ano?"],
};
const ALL = Object.values(TOPICS).flat();
const once = (q: string, i: number, all: readonly string[]) => all.indexOf(q) === i;

/** Four questions to start with: the first about the screen she was opened from, then a purchase. */
export const starters = (topic: MiaTopic = "hoje"): string[] => {
  const [first = ROOM, ...rest] = TOPICS[topic];
  return [first, FILL, ...rest, ...ALL].filter(once).slice(0, 4);
};

/** The picture on a starting question's card. */
export const questionKind = (q: string): "teto" | "compra" | "fatura" | "meses" =>
  q === ROOM ? "teto" : q === FILL ? "compra" : /fatura|vales/.test(q) ? "fatura" : "meses";

/** A question as asked, whatever its case or closing mark, so a typed one is not suggested again. */
const same = (q: string) => q.toLowerCase().replace(/[\s?!.…]+$/, "");
export const notAsked = (asked: readonly string[]) => (q: string) =>
  !asked.some((a) => (q === FILL ? same(a).startsWith(same(FILL_TEXT)) : same(a) === same(q)));
/** The field holds a question's start ("Posso comprar") and not yet the rest: nothing to send. */
export const onlyStem = (typed: string) =>
  Object.values(FILLS).some((f) => same(typed) === same(f.text));
/** The question being finished: its hint stays until it is sent, so nothing jumps. */
export const fillOf = (typed: string) =>
  Object.values(FILLS).find((f) => same(typed).startsWith(same(f.text)));

/** A purchase the Neko checked for "Posso comprar?", and its verdict. */
export interface Purchase {
  readonly veredito: Mia2Veredito;
  readonly valor: number;
  readonly parcelas: number;
  readonly meio: "cartao" | "pix";
  /** The card it went on, the main one when she was not told. */
  readonly cartao?: string | null | undefined;
  /** Split, the months it lasts, as said or as she guessed: it can turn Cabe into Aperta. */
  readonly dura?: number | null | undefined;
}

export const VERDICT: Record<
  Mia2Veredito,
  { readonly word: string; readonly tone: "pos" | "warn" | "neg" }
> = {
  cabe: { word: "Cabe", tone: "pos" },
  aperta: { word: "Aperta", tone: "warn" },
  nao_cabe: { word: "Não cabe", tone: "neg" },
};

/** How long it lasts, in the words of the parcel hint; never rounded, so it reads as checked. */
const lasts = (months: number) => {
  if (months === 0) return "se consome logo";
  if (months === 1) return "dura um mês";
  if (months % 12 !== 0) return `dura uns ${months} meses`;
  return months === 12 ? "dura um ano" : `dura uns ${months / 12} anos`;
};

const reais = (value: number, hidden: boolean) =>
  hidden ? HIDDEN_MONEY : money(Math.round(value * 100));

/** The purchase as checked, so what she assumed (the main card, at once, how long it lasts) is in sight. */
export const purchaseLabel = (v: Omit<Purchase, "veredito">, hidden: boolean) => {
  const value = reais(v.valor, hidden);
  if (v.meio === "pix") return `${value} no Pix`;
  const card = v.cartao || "cartão";
  if (v.parcelas === 1) return `${value} à vista no ${card}`;
  const split = `${value} em ${v.parcelas}x no ${card}`;
  return v.dura == null ? split : `${split}, ${lasts(v.dura)}`;
};

/** The line over the field; splitting a purchase names it, so the question keeps its context. */
export const hintFor = (fill: Fill, purchase: Purchase | undefined, hidden: boolean) =>
  fill.text !== PARCEL_TEXT || !purchase
    ? fill.hint
    : `Em quantas vezes os ${reais(purchase.valor, hidden)} no ${purchase.cartao || "cartão"}, ${PARCEL_HINT}`;

/** After her routine, what one asks next about that week or that month. */
const ROUTINE_NEXT: Record<Mia2Rotina["tipo"], readonly string[]> = {
  semana: ["Quanto vem nas próximas faturas?", "Este mês está melhor que o anterior?"],
  mes: ["Como guardo mais este mês?", "Quais foram as maiores saídas do mês passado?"],
};

/**
 * What to ask after a purchase checked. On the card: Pix first (the method's way), then in one
 * parcel. After "Não cabe" at once, the method's next step: parcel it, if it lasts (she asks in how
 * many times and what it is), and how to set more aside.
 */
const purchaseNext = (v: Purchase): string[] => {
  if (v.veredito === "nao_cabe")
    return [...(v.parcelas === 1 ? [PARCEL] : []), "Como guardo mais este mês?"];
  if (v.meio === "pix") return [];
  return ["E no Pix?", ...(v.parcelas > 1 ? ["E em 1x no cartão?"] : [])];
};

/**
 * After an answer, two questions not asked yet; after her routine, about its week or month first.
 * After a purchase: that purchase another way, or another purchase, never what its answer said.
 */
export const nextQuestions = (
  asked: readonly string[],
  topic: MiaTopic,
  routine?: Mia2Rotina["tipo"],
  purchase?: Purchase,
) => {
  const after = purchase ? [...purchaseNext(purchase), FILL] : [];
  return [...(routine ? ROUTINE_NEXT[routine] : []), ...after, ...starters(topic), ...ALL]
    .filter(once)
    .filter((q) => after.includes(q) || (notAsked(asked)(q) && !(purchase && q === ROOM)))
    .slice(0, 2);
};

/** "Ouvir · 0:11": how long her voice takes on it. */
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}`;

const listed = (xs: readonly string[]) =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}` : (xs[0] ?? "");

/** "Leu Faturas, Parcelas e Bancos". */
export const readTitle = (sources: readonly Mia2Fonte[]) =>
  `Leu ${listed(sources.map((s) => s.nome))}`;

/** `2026-10-05`, `06:00`: a reading's moment in São Paulo. */
export interface When {
  readonly day: string;
  readonly time: string;
}
/** "Nubank e Itaú, planilha lida hoje às 06:00". */
export const sourceLine = (s: Mia2Fonte, when: When | null, today: string) => {
  if (!when) return s.detalhe ?? "";
  const at = `${when.day === today ? "hoje" : shortDate(when.day)} às ${when.time}`;
  const read = s.de === "bancos" ? `lidos ${at}` : `planilha lida ${at}`;
  return s.detalhe ? `${s.detalhe}, ${read}` : capitalize(read);
};

export const RATE_GOOD = "Gostei";
export const RATE_BAD = "Não gostei";
export const RATE_ASK = "O que não ficou bom?";
export const RATE_REASON: Record<Mia2Motivo, string> = {
  numero: "Número errado",
  entendeu: "Não entendeu",
  longa: "Longa demais",
  faltou: "Faltou algo",
};
export const RATE_NOTE = "Fica guardado o motivo e qual resposta foi, para revisar depois.";
export const RATE_THANKS = "Guardado para revisar depois.";

/** Under the field, when the microphone brought no words. */
export const HEARING = {
  bloqueado: "O microfone está bloqueado. Libere nas permissões do site ou escreva a pergunta.",
  falhou: "Não deu para ouvir agora. Escreva a pergunta.",
} as const;

/** How to pay, when the question did not say. */
export const PAY = {
  how: "Como você vai pagar?",
  pix: "Pix ou débito",
  times: "Em quantas vezes?",
  other: "Outro",
  otherField: "Quantas vezes",
  limit: "De 1 a 48 vezes",
  go: "Ver se cabe",
} as const;
export const PAY_TIMES = [1, 3, 6, 10, 12] as const;
export const MAX_TIMES = 48;
export const creditLabel = (card: string) => `Crédito ${card}`;
/** The pick, sent as the next message. */
export const payAnswer = (card: string | null, times: number | null) =>
  card === null || times === null ? "No Pix ou débito" : `No crédito ${card}, em ${times}x`;

/** Under what she proposes to launch, until it is launched or set aside. */
export const LAUNCH_WAITS = "Se não lançar agora, ele fica em Para lançar.";
export const LAUNCH_GONE = "Já saiu de Para lançar.";
export const LAUNCH_LOADING = "Buscando em Para lançar…";
/** "Lançado no Diário de 5 out", from the line it wrote. */
export const launchedText = (line: string | null) =>
  !line ? "Lançado na planilha" : `Lançado ${/^Di/.test(line) ? "no" : "na"} ${line}`;

export const NOTED = "Anotei:";
export const NOTE_UNDONE = "Desfeito. Não vou usar isso.";
export const NOTE_CHANGED = "Essa lembrança já mudou. Veja em O que a Mia lembra.";

/** How an answer that did not simply end ended: the title, the line under it and what to press. */
export const ENDED = {
  falhou: {
    title: "Não consegui terminar essa resposta",
    line: "A pergunta continua aqui, é só tentar de novo.",
    again: "Tentar de novo",
  },
  rede: {
    title: "A conexão caiu no meio da resposta",
    line: "A pergunta continua aqui, é só tentar de novo.",
    again: "Tentar de novo",
  },
  parou: {
    title: "Você parou esta resposta",
    line: "",
    again: "Perguntar de novo",
  },
  cheia: {
    title: "Esta conversa ficou longa demais",
    line: "Ela continua em Conversas. Comece uma nova para continuar.",
    again: "Nova conversa",
  },
  lembrancas: {
    title: "Esta conversa usa lembranças que você desligou ou apagou",
    line: "Ela continua em Conversas. Comece uma nova para continuar.",
    again: "Nova conversa",
  },
} as const;
/** Stopped before the check: what she wrote stays, its values not looked at. */
export const STOPPED_VALUES = "Os valores acima não foram conferidos.";
/** A failed question that had a picture, opened again later: the picture was never kept. */
export const PHOTO_GONE = "A foto não fica guardada. Envie de novo para perguntar.";
export const RESTING = "A Mia descansa até o mês que vem. Os números seguem nas telas.";
export const HELD = "Sua pergunta vai quando ela terminar.";
export const VOICE_REST = "A voz da Mia volta no dia 1º.";
export const VOICE_FAILED = "O áudio não veio. Tente de novo.";

/** The clip beside the field. */
export const ATTACH = {
  open: "Enviar foto ou fatura",
  photo: "Foto ou print",
  camera: "Câmera",
  pdf: "PDF da fatura",
  pdfLine: "Abre em Faturas",
  remove: "Tirar a foto",
  failed: "Essa foto não abriu. Tente outra.",
  sent: "Foto enviada",
} as const;

/** Conversas: the previous ones. */
export const TALKS = {
  title: "Conversas",
  week: "Esta semana",
  older: "Mais antigas",
  empty: "Suas conversas com a Mia ficam aqui.",
  swipe: "Arraste uma conversa para o lado para apagar.",
  delete: "Apagar",
  deleteAll: "Apagar todas as conversas",
  askAll: "Apagar todas as conversas?",
  askAllLine: "Elas saem do Neko e da Anthropic. Não dá para desfazer.",
  ask: "Apagar esta conversa?",
  askLine: "Ela sai do Neko e da Anthropic. Não dá para desfazer.",
  gone: "Esta conversa não existe mais.",
} as const;
/** Conversations from before their words were kept: they only have a way out. */
export const olderTalks = (n: number) =>
  n === 1
    ? "Mais 1 conversa anterior, sem o texto guardado, sai junto."
    : `Mais ${n} conversas anteriores, sem o texto guardado, saem junto.`;

const dayNumber = (d: string) => Date.parse(`${d}T12:00:00Z`) / 86_400_000;
/** "Hoje", "Ontem", "Sáb" in the last seven days, then "1 out". */
export const talkDay = (day: string, today: string) => {
  const ago = Math.round(dayNumber(today) - dayNumber(day));
  if (ago <= 0) return "Hoje";
  if (ago === 1) return "Ontem";
  return ago < 7 ? capitalize(weekday(day)) : dayLabel(day, today);
};
/** The last seven days, and what came before. */
export const talkGroups = <T extends Pick<Mia2Conversa, "em">>(
  talks: readonly T[],
  dayOf: (iso: string) => string,
  today: string,
) => {
  const recent = (t: T) => dayNumber(today) - dayNumber(dayOf(t.em)) < 7;
  return [
    { title: TALKS.week, talks: talks.filter(recent) },
    { title: TALKS.older, talks: talks.filter((t) => !recent(t)) },
  ].filter((g) => g.talks.length > 0);
};

/** O que a Mia lembra, in Ajustes. */
export const MEMORY = {
  title: "O que a Mia lembra",
  line: "Coisas que você contou e que ela usa nas respostas. Valores ela sempre lê da planilha e dos bancos, nunca daqui.",
  empty: "Ela ainda não anotou nada. Conte algo numa conversa e aparece aqui.",
  switch: "Lembrar entre conversas",
  switchLine: "Desligado, a Mia não usa nem anota lembranças",
  noted: "Anotado em",
  forget: "Apagar",
  ask: "Apagar esta lembrança?",
  askLine: "Ela sai do Neko e da Anthropic. Não dá para desfazer.",
  deleteAll: "Apagar todas as lembranças",
  askAll: "Apagar todas as lembranças?",
  askAllLine: "Elas saem do Neko e da Anthropic. Não dá para desfazer.",
} as const;

/** Before the first conversation, and in Ajustes later. */
export const ABOUT = {
  title: "Antes de conversar com a Mia",
  rows: [
    {
      icon: "planilha",
      title: "O que ela lê",
      text: "Tudo o que você vê no Neko: a planilha, os bancos que você ligou, os vales da Alelo, os pontos da Livelo, seus ajustes e o uso do app. E as fotos que enviar. O celular das pessoas não vai. Ela sugere lançamentos, mas só você confirma o que entra na planilha.",
    },
    {
      icon: "nuvem",
      title: "Quem recebe",
      text: "A Anthropic, que faz o Claude, recebe suas mensagens, fotos e os dados que a Mia consultar. Essa empresa não usa isso para treinar o modelo. Se você usar o Ouvir, a ElevenLabs recebe o texto daquela resposta.",
    },
    {
      icon: "relogio",
      title: "O que fica guardado",
      text: "Conversas e lembranças ficam no Neko e na Anthropic até você apagar. O Neko não guarda as fotos.",
    },
    {
      icon: "certo",
      title: "Valores conferidos pelo Neko",
      text: "O Neko compara cada valor da resposta com o que a Mia leu e marca quando não acha a origem.",
    },
  ],
  start: "Começar",
  policy: "Ler a política de privacidade",
} as const;

/** Mia's group in Ajustes. */
export const SETTINGS = {
  title: "Mia",
  line: "O que ela lembra, as conversas e seus dados",
  memory: MEMORY.title,
  talks: TALKS.title,
  about: "Como a Mia usa seus dados",
} as const;
