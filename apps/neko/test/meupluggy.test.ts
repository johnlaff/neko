import { describe, expect, it } from "vitest";
import type { Env } from "../src/worker/env.ts";
import {
  downAllDay,
  keepSignIn,
  parseCookies,
  refreshBanks,
  seal,
  unseal,
} from "../src/worker/meupluggy.ts";
import { sqliteD1 } from "./d1.ts";

// Invented account, items and tokens (public repo).
const SECRET = "segredo-de-teste";
const OWNER = "dono@example.com";
const NOW = new Date("2026-11-11T02:00:00Z");
const env = { SESSION_SECRET: SECRET, ALLOWED_EMAILS: OWNER } as unknown as Env;

/**
 * Pluggy Passport (passport.pluggy.ai) and Pluggy's API: a session the site renews on every
 * answer, and banks that take a moment to update.
 */
const fakeSite = (opts: { expired?: boolean; itemsStatus?: number } = {}) => {
  const calls: string[] = [];
  const updating = new Map<string, number>();
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    const cookie = headers.get("cookie") ?? "";
    calls.push(`${method} ${url.host}${url.pathname} ${cookie}`.trim());
    const answer = (status: number, body?: unknown, extra: Record<string, string> = {}) =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: new Headers(extra),
      });
    const path = `${url.host}${url.pathname}`;
    const signedIn = /wos-session=sessao-\d/.test(cookie);
    if (path === "passport.pluggy.ai/api/me")
      return opts.expired || !signedIn
        ? answer(403, { message: "Forbidden" })
        : answer(200, { email: OWNER }, { "set-cookie": "wos-session=sessao-2; Path=/" });
    if (path === "passport.pluggy.ai/api/my/items")
      if (opts.itemsStatus) return answer(opts.itemsStatus, { message: "Internal Server Error" });
      else
        return answer(200, [
          { id: "original-a", status: "UPDATED" },
          { id: "original-b", status: "UPDATED" },
        ]);
    if (path === "passport.pluggy.ai/api/connect-token") {
      const body = JSON.parse(String(init?.body));
      if (body.clientUserId !== `my-pluggy:${OWNER}`) return answer(403);
      return answer(201, { accessToken: `token-${body.itemId}` });
    }
    const item = /^api\.pluggy\.ai\/items\/(.+)$/.exec(path)?.[1];
    if (item) {
      if (headers.get("x-api-key") !== `token-${item}`) return answer(403);
      if (method === "PATCH") {
        updating.set(item, 2);
        return answer(200, { id: item, status: "UPDATING" });
      }
      const left = (updating.get(item) ?? 1) - 1;
      updating.set(item, left);
      return answer(200, { id: item, status: left > 0 ? "UPDATING" : "UPDATED" });
    }
    return answer(404);
  }) as typeof fetch;
  return { f, calls };
};

const signedIn = async (session = "sessao-1") => {
  const db = sqliteD1();
  db.sqlite
    .prepare("INSERT INTO meu_pluggy (id, session) VALUES (1, ?)")
    .run(await seal(SECRET, { "wos-session": session }));
  return db;
};

const stored = (db: ReturnType<typeof sqliteD1>) =>
  db.sqlite.prepare("SELECT * FROM meu_pluggy").get() as Record<string, string | null>;

describe("Meu Pluggy sign-in", () => {
  it("keeps the cookies only encrypted, and only this secret opens them", async () => {
    const sealed = await seal(SECRET, { "wos-session": "sessao" });
    expect(sealed).not.toContain("sessao");
    expect(await unseal(SECRET, sealed)).toEqual({ "wos-session": "sessao" });
    await expect(unseal("outro-segredo", sealed)).rejects.toThrow();
  });

  it("reads the cookie header the app's WebView ended with", () => {
    expect(parseCookies("wos-session=abc=; outro=1;; =x; vazio=")).toEqual({
      "wos-session": "abc=",
      outro: "1",
    });
  });

  it("keeps the WebView's session once the site says whose it is, renewed", async () => {
    const db = sqliteD1();
    const site = fakeSite();
    expect(await keepSignIn(db as never, env, site.f, "wos-session=sessao-1; _ga=x", NOW)).toBe(
      true,
    );
    expect(site.calls).toEqual(["GET passport.pluggy.ai/api/me wos-session=sessao-1; _ga=x"]);
    const row = stored(db);
    expect(row.signed_in_at).toBe(NOW.toISOString());
    expect(await unseal(SECRET, row.session ?? "")).toEqual({
      "wos-session": "sessao-2",
      _ga: "x",
    });
  });

  it("keeps nothing that signs nobody in", async () => {
    const db = sqliteD1();
    const site = fakeSite();
    expect(await keepSignIn(db as never, env, site.f, "_ga=x", NOW)).toBe(false);
    expect(await keepSignIn(db as never, env, site.f, "  ", NOW)).toBe(false);
    expect(stored(db)).toBeUndefined();
  });
});

describe("Meu Pluggy refresh", () => {
  it("asks every bank with its own token, waits until each is done and keeps the renewed session", async () => {
    const db = await signedIn();
    const site = fakeSite();
    const waits: number[] = [];
    const asked = await refreshBanks(db as never, env, site.f, async (ms) => {
      waits.push(ms);
    });
    expect(asked).toBe("refreshed");
    expect(site.calls.filter((c) => c.startsWith("PATCH"))).toEqual([
      "PATCH api.pluggy.ai/items/original-a",
      "PATCH api.pluggy.ai/items/original-b",
    ]);
    expect(site.calls).toContain("GET passport.pluggy.ai/api/me wos-session=sessao-1");
    expect(waits.length).toBeGreaterThan(0);
    expect(await unseal(SECRET, stored(db).session ?? "")).toEqual({ "wos-session": "sessao-2" });
  });

  it("without a session asks nothing, and an ended one is dropped for a new sign-in", async () => {
    const none = sqliteD1();
    expect(await refreshBanks(none as never, env, fakeSite().f)).toBe("signed-out");
    const db = await signedIn();
    const site = fakeSite({ expired: true });
    expect(await refreshBanks(db as never, env, site.f)).toBe("expired");
    expect(stored(db).session).toBeNull();
    expect(site.calls.some((c) => c.startsWith("PATCH"))).toBe(false);
  });

  it("with the site down asks nothing, says so and keeps the renewed session", async () => {
    const db = await signedIn();
    const site = fakeSite({ itemsStatus: 500 });
    expect(await refreshBanks(db as never, env, site.f)).toBe("unavailable");
    expect(site.calls.some((c) => c.startsWith("PATCH"))).toBe(false);
    expect(await unseal(SECRET, stored(db).session ?? "")).toEqual({ "wos-session": "sessao-2" });
  });

  it("names the answer the site gave when it is not the list of banks", async () => {
    const db = await signedIn();
    await expect(refreshBanks(db as never, env, fakeSite({ itemsStatus: 404 }).f)).rejects.toThrow(
      "meu pluggy /api/my/items: 404",
    );
  });
});

describe("Meu Pluggy failing all day", () => {
  const at = (iso: string) => new Date(iso);
  it("speaks only after a whole day of failed refreshes, and starts over after one that works", async () => {
    const db = sqliteD1() as never;
    // 20:30 one evening, the next morning, then the next evening (São Paulo, in UTC).
    expect(await downAllDay(db, true, at("2026-11-28T23:30:00Z"))).toBe(false);
    expect(await downAllDay(db, true, at("2026-11-29T09:00:00Z"))).toBe(false);
    expect(await downAllDay(db, true, at("2026-11-29T23:29:00Z"))).toBe(true);
    expect(await downAllDay(db, false, at("2026-11-30T09:00:00Z"))).toBe(false);
    expect(await downAllDay(db, true, at("2026-11-30T23:30:00Z"))).toBe(false);
  });
});
