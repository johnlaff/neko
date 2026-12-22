import type { Draft, Habit, MiaEntry } from "@neko/engine";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import type { Person } from "../shared/people.ts";
import type {
  BanksResponse,
  DailySource,
  HistoryResponse,
  Mia2Ask,
  Mia2Conversa,
  Mia2Conversas,
  Mia2Lembrancas,
  Mia2Line,
  Mia2Motivo,
  Mia2Rotina,
  Mia2Turno,
  MiaReply,
  MiaStatus,
  ProjectionResponse,
  SettingsPatch,
  StatementAnswer,
  UserSettings,
} from "../shared/types.ts";
import type { UsageEvent, UsageSummary } from "../shared/usage.ts";

export type {
  BanksResponse,
  DailySource,
  HistoryResponse,
  MiaReply,
  MiaStatus,
  ProjectionResponse,
  UserSettings,
};

/** What Mia gets with a question: the last exchanges and the values they showed. */
export interface MiaAsk {
  pergunta: string;
  historico: readonly { pergunta: string; resposta: string }[];
  valores: MiaReply["valores"];
}

/** A browser signed in to this account; `current` is the one asking. */
export interface Device {
  id: string;
  device: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

/** What a launch or an undo did; `error` says why a part failed. */
export interface LaunchResult {
  entryId: string;
  state: "done" | "failed" | "undone";
  error?: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Where to fix it: the sheet, when its format is what failed. */
    readonly url: string | null = null,
  ) {
    super(message);
  }
}

/** How long a call may wait, like the app's: 30 s, and 90 s for Mia and writes to the sheet. */
const WAIT = 30_000;
const LONG_WAIT = 90_000;
/** Mia 2 thinks, reads and draws: the Worker gives up on a question after 4 minutes. */
const MIA2_WAIT = 300_000;
/** Reading a bill PDF: two careful reads at most. */
const PDF_WAIT = 300_000;

/**
 * This build of the site: the address of the page's own script, which carries its hash. Each call
 * takes it along, so the copy the service worker keeps says which build asked for it (warm.ts).
 */
export const BUILD =
  (typeof document !== "undefined" &&
    document
      .querySelector<HTMLScriptElement>('script[type="module"][src]')
      ?.src.split("/")
      .pop()) ||
  "dev";

const request = async <T>(path: string, init?: RequestInit, wait = WAIT): Promise<T> => {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "content-type": "application/json", "x-neko-build": BUILD, ...init?.headers },
    credentials: "same-origin",
    signal: AbortSignal.timeout(wait),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    message?: string;
    url?: string;
  };
  if (!res.ok)
    throw new ApiError(
      res.status,
      body.error ?? "unknown",
      body.message ?? res.statusText,
      body.url ?? null,
    );
  // The service worker answers with the last good copy when the network is down.
  if (res.headers.get("x-neko-offline")) Object.assign(body, { offline: true });
  return body as T;
};

/** Worker refusals whose message is written for the owner; any other text stays out of sight. */
const SPOKEN = new Set(["busy", "write", "writing-off", "sheet-structure"]);

/**
 * Why an action failed, in Portuguese the owner can act on: the Worker's own words when it
 * refused, and plain advice when the connection dropped (the same tap again writes once).
 */
export const reasonOf = (e: unknown): string => {
  if (e instanceof ApiError && SPOKEN.has(e.code) && e.message)
    return e.message.replace(/^./, (c) => c.toUpperCase());
  if (e instanceof ApiError) return "Algo falhou no Neko. Tente de novo daqui a pouco.";
  return "A conexão caiu. Tente de novo: nada é gravado duas vezes.";
};

/** Ids of writes whose answer never came: the same write again sends the same id, which writes once. */
const unanswered = new Map<string, string>();

export const once = async <T>(what: string, run: (id: string) => Promise<T>): Promise<T> => {
  const id = unanswered.get(what) ?? crypto.randomUUID();
  unanswered.set(what, id);
  try {
    const result = await run(id);
    unanswered.delete(what);
    return result;
  } catch (e) {
    // A refusal is final; after a 5xx the write may have landed, so the retry keeps the id.
    if (e instanceof ApiError && e.status < 500) unanswered.delete(what);
    throw e;
  }
};

export const api = {
  config: () => request<{ googleClientId: string | null }>("/config"),
  me: () => request<{ email: string | null }>("/me"),
  login: (credential: string) =>
    request<{ email: string }>("/auth/google", {
      method: "POST",
      body: JSON.stringify({ credential }),
    }),
  passkeyRegisterOptions: (invite: string) =>
    request<PublicKeyCredentialCreationOptionsJSON>("/passkey/register/options", {
      method: "POST",
      body: JSON.stringify({ invite }),
    }),
  passkeyRegister: (invite: string, response: RegistrationResponseJSON) =>
    request<{ email: string }>("/passkey/register/verify", {
      method: "POST",
      body: JSON.stringify({ invite, response }),
    }),
  passkeyLoginOptions: () =>
    request<PublicKeyCredentialRequestOptionsJSON>("/passkey/login/options", { method: "POST" }),
  passkeyLogin: (response: AuthenticationResponseJSON) =>
    request<{ email: string }>("/passkey/login/verify", {
      method: "POST",
      body: JSON.stringify({ response }),
    }),
  logout: () => {
    navigator.serviceWorker?.controller?.postMessage("logout");
    return request<{ ok: true }>("/auth/logout", { method: "POST" });
  },
  projection: () => request<ProjectionResponse & { offline?: true }>("/projection"),
  pushKey: () => request<{ publicKey: string | null }>("/push/key"),
  subscribePush: (s: PushSubscriptionJSON) =>
    request<{ ok: true }>("/push/subscription", { method: "POST", body: JSON.stringify(s) }),
  unsubscribePush: (endpoint: string) =>
    request<{ ok: true }>("/push/subscription", {
      method: "DELETE",
      body: JSON.stringify({ endpoint }),
    }),
  eveningHour: () => request<{ eveningHour: number }>("/reminders/hour"),
  saveEveningHour: (hour: number) =>
    request<{ eveningHour: number }>("/reminders/hour", {
      method: "PUT",
      body: JSON.stringify({ hour }),
    }),
  sessions: () => request<Device[]>("/sessions"),
  endSession: (id: string) =>
    request<{ ok: true }>(`/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }),
  endOtherSessions: () => request<{ ok: true }>("/sessions/others", { method: "DELETE" }),
  history: () => request<HistoryResponse>("/history"),
  // A Worker older than the screen (mid-deploy, or a stale cache) can leave out a newer field.
  settings: () =>
    request<UserSettings>("/settings").then((s) => ({ ...s, reviewed: s.reviewed ?? [] })),
  /** One change at a time, over what the Worker has now: nothing changed elsewhere is lost. */
  patchSettings: (change: SettingsPatch) =>
    request<UserSettings>("/settings", { method: "PATCH", body: JSON.stringify(change) }),
  /** Someone the owner splits with: `was` is who the page opened with, null for a new one. */
  savePerson: (was: Pick<Person, "name" | "cards"> | null, person: Person) =>
    request<UserSettings>("/settings/person", {
      method: "PUT",
      body: JSON.stringify({ was, person }),
    }),
  removePerson: (name: string) =>
    request<UserSettings>(`/settings/person?name=${encodeURIComponent(name)}`, {
      method: "DELETE",
    }),
  banks: () => request<BanksResponse>("/banks"),
  /** A subscription's marks: `mark` and `hidden` left out keep that side as it is. */
  markSubscription: (key: string, marks: { mark?: "cancel" | "keep" | null; hidden?: boolean }) =>
    request<{ ok: true }>("/banks/subscription", {
      method: "PUT",
      body: JSON.stringify({ key, ...marks }),
    }),
  /** Whose a purchase is: all of it (`share` null), their `share` of it, or the owner's (null). */
  markOwner: (key: string, person: string | null, share: number | null = null) =>
    request<{ ok: true }>("/banks/owner", {
      method: "PUT",
      body: JSON.stringify({ key, person, share }),
    }),
  /** A person's part: planned on the due day, or only once their Pix lands. */
  markPerson: (person: string, onArrival: boolean) =>
    request<{ ok: true }>("/banks/person", {
      method: "PUT",
      body: JSON.stringify({ person, onArrival }),
    }),
  saveBanks: (items: readonly { itemId: string; label: string }[]) =>
    request<{ ok: true }>("/banks", { method: "PUT", body: JSON.stringify({ items }) }),
  mia: () => request<MiaStatus>("/mia"),
  /**
   * Mia 2: one question, her work handed to `line` as it happens. Resolves when she is done;
   * aborting stops the reading here (stopMia2 stops her).
   */
  askMia2: async ({
    ask,
    line,
    signal,
  }: {
    ask: Mia2Ask;
    line: (l: Mia2Line) => void;
    signal: AbortSignal;
  }) => {
    const res = await fetch("/api/mia2", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(ask),
      signal: AbortSignal.any([signal, AbortSignal.timeout(MIA2_WAIT)]),
    });
    if (!res.ok || !res.body) {
      const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      throw new ApiError(res.status, body.error ?? "unknown", body.message ?? res.statusText);
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      rest += value;
      const lines = rest.split("\n");
      rest = lines.pop() ?? "";
      for (const l of lines) if (l.trim()) line(JSON.parse(l) as Mia2Line);
    }
  },
  /** Mia's line on Hoje tapped or set aside: it does not come back, on any device. */
  seeNote: (id: string) =>
    request<unknown>("/mia/nota", { method: "POST", body: JSON.stringify({ id }) }),
  /** A moment told or set aside: it does not come back to Hoje, on any device. */
  seeMoment: (id: string) =>
    request<unknown>("/moments/seen", { method: "POST", body: JSON.stringify({ id }) }),
  /** Her latest routine (Sunday's week, the month closed), while it is news. */
  mia2Rotina: () => request<{ rotina: Mia2Rotina | null }>("/mia2/rotina"),
  stopMia2: (sessao: string) =>
    request<{ ok: true }>("/mia2/parar", { method: "POST", body: JSON.stringify({ sessao }) }),
  talks: () => request<Mia2Conversas>("/mia2/conversas"),
  talk: (id: string) =>
    request<{ conversa: Mia2Conversa; turnos: readonly Mia2Turno[] }>(
      `/mia2/conversas/${encodeURIComponent(id)}`,
    ),
  deleteTalk: (id: string) =>
    request<unknown>(`/mia2/conversas/${encodeURIComponent(id)}`, { method: "DELETE" }, LONG_WAIT),
  /** Every conversation, a step at a time: again while what is left goes down. */
  deleteTalks: async () => {
    for (let left = Number.POSITIVE_INFINITY; ; ) {
      const { restam } = await request<{ restam: number }>(
        "/mia2/conversas",
        { method: "DELETE" },
        LONG_WAIT,
      );
      if (restam === 0) return;
      if (restam >= left) throw new ApiError(502, "unknown", "");
      left = restam;
    }
  },
  /** What the owner thought of an answer; null takes it back. */
  rateAnswer: (sessao: string, n: number, boa: boolean | null, motivo?: Mia2Motivo) =>
    request<unknown>("/mia2/avaliar", {
      method: "POST",
      body: JSON.stringify({ sessao, n, boa, ...(motivo ? { motivo } : {}) }),
    }),
  /** Her voice saying an answer. */
  hearAnswer: async (sessao: string, n: number): Promise<Blob> => {
    const res = await fetch("/api/mia2/ouvir", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ sessao, n }),
      signal: AbortSignal.timeout(LONG_WAIT),
    });
    if (!res.ok) throw new ApiError(res.status, "unknown", res.statusText);
    return res.blob();
  },
  memories: () => request<Mia2Lembrancas>("/mia2/lembrancas"),
  deleteMemory: (id: string) =>
    request<unknown>(`/mia2/lembrancas/${encodeURIComponent(id)}`, { method: "DELETE" }),
  deleteMemories: () => request<unknown>("/mia2/lembrancas", { method: "DELETE" }, LONG_WAIT),
  /** Desfazer on "Anotei": refused (409) once the note changed. */
  undoMemory: (texto: string, caminho: string) =>
    request<unknown>("/mia2/lembrancas/desfazer", {
      method: "POST",
      body: JSON.stringify({ texto, caminho }),
    }),
  saveMiaPrefs: (prefs: { sobre?: true; memoria?: boolean }) =>
    request<{ sobre: boolean; memoria: boolean }>("/mia2/preferencias", {
      method: "PUT",
      body: JSON.stringify(prefs),
    }),
  askMia: (ask: MiaAsk) =>
    request<MiaReply>("/mia", { method: "POST", body: JSON.stringify(ask) }, LONG_WAIT),
  miaEntry: (frase: string, cartoes: readonly string[]) =>
    request<{ lancamento: MiaEntry | null }>(
      "/mia/lancamento",
      {
        method: "POST",
        body: JSON.stringify({ frase, cartoes }),
      },
      LONG_WAIT,
    ),
  /** One request: the Worker reads each cell and writes only if every changed line still holds what Neko saw. */
  launch: (body: {
    id: string;
    draft: Draft;
    key?: string;
    adjust?: { due: string; amount: number };
  }) =>
    request<LaunchResult>("/entries", { method: "POST", body: JSON.stringify(body) }, LONG_WAIT),
  /** The bank's bill PDF, base64: kept only when its sums close. */
  readStatement: (pdf: string) =>
    request<StatementAnswer>(
      "/statement",
      { method: "POST", body: JSON.stringify({ pdf }) },
      PDF_WAIT,
    ),
  undoEntry: (id: string) =>
    request<LaunchResult>(`/entries/${encodeURIComponent(id)}/undo`, { method: "POST" }, LONG_WAIT),
  /** The Diário previsto on the days ahead at `value` per day; 0 takes it away. */
  previsto: (id: string, value: number) =>
    request<LaunchResult>(
      "/entries/previsto",
      { method: "POST", body: JSON.stringify({ id, value }) },
      LONG_WAIT,
    ),
  /**
   * Atualizar: Meu Pluggy reads every bank and the Worker waits for it (up to about a minute).
   * signIn: there is no session at Meu Pluggy, so the banks were only read.
   */
  refreshBanks: () =>
    request<{ ok: boolean; signIn: boolean }>("/banks/refresh", { method: "POST" }, LONG_WAIT),
  /** Entrar no Meu Pluggy: the page where the owner asks for the e-mailed link. */
  /** Hoje shows Para lançar with "Dia fechado": the day counts in the streak if the Worker agrees. */
  checkHabit: () => request<{ counted: boolean; habit: Habit }>("/habit/check", { method: "POST" }),
  /** The review every 3 months, answered "keep the value". */
  keepPrevisto: () => request<{ ok: true }>("/queue/previsto/manter", { method: "POST" }),
  ignore: (key: string) =>
    request<{ ok: true }>("/queue/ignore", { method: "POST", body: JSON.stringify({ key }) }),
  unignore: (key: string) =>
    request<{ ok: true }>("/queue/unignore", { method: "POST", body: JSON.stringify({ key }) }),
  accountUse: (account: string, use: "guardado" | "corrente") =>
    request<{ ok: true }>("/queue/account", {
      method: "POST",
      body: JSON.stringify({ account, use }),
    }),
  saveBankCards: (cards: UserSettings["bankCards"]) =>
    request<{ ok: true }>("/banks/cards", { method: "PUT", body: JSON.stringify({ cards }) }),
  usage: () => request<UsageSummary>("/usage"),
};

/**
 * Counts one use of a screen or button (shared/usage.ts): sent and forgotten, so it never slows
 * the screen nor shows an error. It survives the page closing right after.
 */
export const used = (event: UsageEvent) => {
  request("/usage", {
    method: "POST",
    keepalive: true,
    body: JSON.stringify({ event, app: "web" }),
  }).catch(() => {});
};
