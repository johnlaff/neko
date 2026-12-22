import { z } from "zod";
import type { Env } from "./env.ts";
import type { Fetch } from "./pluggy.ts";
import type { Reminder } from "./push.ts";

/**
 * Making the banks refresh now (specs/003-open-finance). Pluggy's API refuses to update the
 * MeuPluggy items Neko reads (400 "MeuPluggy item cant be updated"); only the site can, for a
 * signed-in person, as its Atualizar button does. So Neko keeps the owner's session there,
 * encrypted, and uses it at the 06:00 and evening refreshes, which keeps it from lapsing. Unofficial:
 * if the site changes, this stops, and the banks still refresh once a day on their own.
 *
 * Signing in: since 15/12/2026 Meu Pluggy is Pluggy Passport (passport.pluggy.ai), signed in with
 * WorkOS AuthKit: e-mail and a code, behind bot checks only a real browser passes. So the Android
 * app opens that sign-in in a WebView, the owner signs in there, and the app hands Neko the
 * cookies the WebView ended with; Neko keeps them once the site says whose they are. Nothing here
 * writes anywhere but this table.
 */

const SITE = "https://passport.pluggy.ai";
const SITE_HOST = "passport.pluggy.ai";
const API = "https://api.pluggy.ai";
const AGENT = "Mozilla/5.0 (compatible; Neko)";

/** Where Entrar starts: Pluggy Passport's own sign-in, opened by the app in a WebView. */
export const SIGN_IN_URL = `${SITE}/api/auth/login`;

/** Cookies by host, as a browser keeps them; path and expiry do not matter for these few calls. */
export type Jar = Record<string, Record<string, string>>;

const keep = (jar: Jar, url: URL, res: Response) => {
  for (const line of res.headers.getSetCookie()) {
    const [pair = "", ...attributes] = line.split(";");
    const at = pair.indexOf("=");
    if (at < 1) continue;
    const name = pair.slice(0, at).trim();
    const value = pair.slice(at + 1).trim();
    const host = jar[url.host] ?? {};
    jar[url.host] = host;
    if (value === "" || attributes.some((a) => /^\s*max-age=0\s*$/i.test(a))) delete host[name];
    else host[name] = value;
  }
};

interface Call {
  readonly method?: string;
  readonly headers?: Record<string, string>;
  readonly body?: string | null;
}

const visit = async (f: Fetch, jar: Jar, url: string, init: Call = {}) => {
  const u = new URL(url);
  const cookie = Object.entries(jar[u.host] ?? {})
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
  const res = await f(u.toString(), {
    ...init,
    redirect: "manual",
    headers: { "user-agent": AGENT, ...(cookie ? { cookie } : {}), ...init.headers },
  });
  keep(jar, u, res);
  return res;
};

/** AES-GCM under a key derived from SESSION_SECRET: the cookies are a login, never kept plain. */
const key = async (secret: string) =>
  crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(0),
      info: new TextEncoder().encode("neko meu-pluggy"),
    },
    await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "HKDF", false, [
      "deriveKey",
    ]),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export const seal = async (secret: string, value: unknown): Promise<string> => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await key(secret),
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return `${base64(iv)}.${base64(new Uint8Array(data))}`;
};

export const unseal = async <T>(secret: string, sealed: string): Promise<T> => {
  const [iv = "", data = ""] = sealed.split(".");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(iv) },
    await key(secret),
    bytes(data),
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
};

const row = (db: D1Database) =>
  db.prepare("SELECT session FROM meu_pluggy WHERE id = 1").first<{ session: string | null }>();

type Secret = Pick<Env, "SESSION_SECRET">;

const Me = z.object({ email: z.string().min(3) });

/** A Cookie header ("a=1; b=2"), as Android's CookieManager gives it, as the jar keeps it. */
export const parseCookies = (header: string): Record<string, string> => {
  const cookies: Record<string, string> = {};
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at < 1) continue;
    const name = part.slice(0, at).trim();
    const value = part.slice(at + 1).trim();
    if (name && value) cookies[name] = value;
  }
  return cookies;
};

/**
 * Keeps the session the app's WebView ended with, once the site answers /api/me with it: a
 * header that signs nobody in is not kept. The answer may renew the session, so the renewed
 * cookies are the ones kept.
 */
export const keepSignIn = async (
  db: D1Database,
  env: Secret,
  f: Fetch,
  header: string,
  now = new Date(),
): Promise<boolean> => {
  const cookies = parseCookies(header);
  if (Object.keys(cookies).length === 0) return false;
  const jar: Jar = { [SITE_HOST]: cookies };
  const me = await visit(f, jar, `${SITE}/api/me`, {
    headers: { accept: "application/json", "x-requested-with": "my-pluggy" },
  });
  if (!me.ok || !Me.safeParse(await me.json().catch(() => null)).success) return false;
  await db
    .prepare(
      `INSERT INTO meu_pluggy (id, session, signed_in_at) VALUES (1, ?, ?)
       ON CONFLICT (id) DO UPDATE SET session = excluded.session,
         signed_in_at = excluded.signed_in_at, pending = NULL, pending_state = NULL, pending_at = NULL`,
    )
    .bind(await seal(env.SESSION_SECRET, jar[SITE_HOST]), now.toISOString())
    .run();
  return true;
};

const SiteItem = z.object({ id: z.string().min(1), status: z.string().nullish() });
const Token = z.object({ accessToken: z.string().min(1) });

/**
 * "refreshed": every bank was asked, and waited for until done (or about a minute passed).
 * "signed-out": no session to ask with. "expired": the session just ended; the owner signs in
 * again. "unavailable": meu.pluggy.ai answered 5xx, so it is down for a moment and the next
 * refresh tries again. Either way the banks are still read as Pluggy has them.
 */
export type Asked = "refreshed" | "signed-out" | "expired" | "unavailable";

/**
 * Asks Meu Pluggy to read every bank now, as its Atualizar button does, and waits until each is
 * done; the webhook and the read after this bring the news. Each answer renews the session for
 * another day, so it is saved again.
 */
export const refreshBanks = async (
  db: D1Database,
  env: Secret,
  f: Fetch,
  wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<Asked> => {
  const r = await row(db);
  if (!r?.session) return "signed-out";
  const jar: Jar = { [SITE_HOST]: await unseal(env.SESSION_SECRET, r.session) };
  const site = (path: string, body?: unknown) =>
    visit(f, jar, `${SITE}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        accept: "application/json",
        "x-requested-with": "my-pluggy",
        ...(body ? { "content-type": "application/json", origin: SITE } : {}),
      },
      body: body ? JSON.stringify(body) : null,
    });
  const me = await site("/api/me");
  if (me.status === 401 || me.status === 403 || (me.status >= 300 && me.status < 400)) {
    await db.prepare("UPDATE meu_pluggy SET session = NULL WHERE id = 1").run();
    return "expired";
  }
  const keepSession = async () =>
    db
      .prepare("UPDATE meu_pluggy SET session = ? WHERE id = 1")
      .bind(await seal(env.SESSION_SECRET, jar[SITE_HOST] ?? {}))
      .run();
  const down = async (path: string, status: number) => {
    console.warn("meu pluggy: site down", path, status);
    await keepSession();
    return "unavailable" as const;
  };
  if (me.status >= 500) return down("/api/me", me.status);
  if (!me.ok) throw new Error(`meu pluggy /api/me: ${me.status}`);
  const { email } = Me.parse(await me.json());
  const list = await site("/api/my/items?only_my_items=true");
  if (list.status >= 500) return down("/api/my/items", list.status);
  if (!list.ok) throw new Error(`meu pluggy /api/my/items: ${list.status}`);
  const items = z.array(SiteItem).parse(await list.json());
  const asked: { id: string; token: string }[] = [];
  for (const item of items) {
    // One bank that refuses (its consent ended, say) must not stop the others.
    try {
      const { accessToken } = Token.parse(
        await (
          await site("/api/connect-token", { clientUserId: `my-pluggy:${email}`, itemId: item.id })
        ).json(),
      );
      const res = await f(`${API}/items/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        headers: { "x-api-key": accessToken, "content-type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      if (res.ok) asked.push({ id: item.id, token: accessToken });
      else console.warn("meu pluggy: update refused", res.status);
    } catch (error) {
      console.warn("meu pluggy: update failed", error);
    }
  }
  await keepSession();
  // Each bank takes 3 to 15 seconds, all at once; one that hangs is not waited for past a minute.
  let waiting = asked;
  for (let round = 0; waiting.length > 0 && round < 20; round++) {
    await wait(3000);
    const still: typeof waiting = [];
    for (const a of waiting) {
      const res = await f(`${API}/items/${encodeURIComponent(a.id)}`, {
        headers: { "x-api-key": a.token },
      });
      if (res.ok && SiteItem.parse(await res.json()).status === "UPDATING") still.push(a);
    }
    waiting = still;
  }
  return "refreshed";
};

/** setting row with when the refreshes on meu.pluggy.ai started failing (site down or broken). */
const DOWN_KEY = "meu_pluggy_down_since";
/**
 * A whole day of refreshes failing: from one 06:00 or evening refresh to the same one the next
 * day, with room for the cron starting a little early.
 */
const DOWN_ALL_DAY_MS = 20 * 3_600_000;

/**
 * Keeps when the refreshes started failing and forgets it on the first one that works. True once
 * they have failed for a whole day, so the owner hears it was more than a moment.
 */
export const downAllDay = async (
  db: D1Database,
  failed: boolean,
  now = new Date(),
): Promise<boolean> => {
  if (!failed) {
    await db.prepare("DELETE FROM setting WHERE key = ?").bind(DOWN_KEY).run();
    return false;
  }
  await db
    .prepare("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING")
    .bind(DOWN_KEY, JSON.stringify(now.toISOString()))
    .run();
  const row = await db
    .prepare("SELECT value FROM setting WHERE key = ?")
    .bind(DOWN_KEY)
    .first<{ value: string }>();
  const since = row ? Date.parse(JSON.parse(row.value)) : now.getTime();
  return now.getTime() - since >= DOWN_ALL_DAY_MS;
};

/** Sent once a day while the refreshes keep failing for a whole day. */
export const downReminder: Reminder = {
  title: "O Meu Pluggy está com problema",
  body: "Faz um dia que o Neko não consegue atualizar os bancos na hora. Eles seguem atualizando sozinhos uma vez por dia.",
  url: "/",
  tag: "alert",
};

/** Sent once, when a scheduled refresh finds the session over. */
export const signInReminder: Reminder = {
  title: "Entre no Meu Pluggy de novo",
  // "Bancos lidos às 06:00" is at the foot of the list of items, or of the closed day.
  body: "O Neko parou de atualizar os bancos na hora. No app do celular, abra a lista de Para lançar, toque em Bancos lidos e depois em Entrar.",
  url: "/",
  tag: "alert",
};
