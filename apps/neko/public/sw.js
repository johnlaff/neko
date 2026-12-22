// Neko service worker: the app shell works offline and the last projection stays readable.
// Hashed assets are immutable (cache first); pages and the projection go to the network first
// and fall back to the last good copy. Nothing here ever writes anywhere but this device.
// Filled in by vite.config.ts at build time: a hash of this build and its hashed files.
const BUILD = "dev";
const ASSETS = [];
const SHELL = `neko-shell-${BUILD}`;
// A new number drops the copies of older builds, when a screen reads a field they do not have.
// v3: each answer in Para lançar carries its own name, value and button (`options[].go`).
const DATA = "neko-data-v3";
const OFFLINE_API = ["/api/me", "/api/projection", "/api/history", "/api/settings"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) =>
        c.addAll(["/", "/manifest.webmanifest", "/favicon.png", "/favicon.svg", ...ASSETS]),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

/** The newest read kept of each address: one asked before it that lands after keeps nothing. */
const kept = new Map();
let asked = 0;
/** Reads asked up to here belong to a session that ended: they keep nothing either. */
let ended = 0;
const forget = () => {
  ended = asked;
  return caches.delete(DATA);
};

const networkFirst = async (request, cacheName, fallbackUrl) => {
  const turn = ++asked;
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    const at = fallbackUrl ?? request.url;
    if (response.ok && turn > Math.max(ended, kept.get(at) ?? 0)) {
      kept.set(at, turn);
      await cache.put(fallbackUrl ?? request, response.clone());
    }
    // Signed out on the server (from another device, or the session ended): the finance data
    // kept for offline use goes too, so it cannot be read on this device afterwards.
    else if (response.status === 401 && cacheName === DATA) await forget();
    return response;
  } catch {
    const hit = await cache.match(fallbackUrl ?? request);
    if (!hit) throw new Error("offline and not cached");
    const headers = new Headers(hit.headers);
    headers.set("x-neko-offline", "1");
    return new Response(hit.body, { status: hit.status, headers });
  }
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ??
          fetch(request).then((res) => {
            const copy = res.clone();
            if (res.ok) caches.open(SHELL).then((c) => c.put(request, copy));
            return res;
          }),
      ),
    );
    return;
  }
  if (OFFLINE_API.includes(url.pathname)) {
    event.respondWith(networkFirst(request, DATA));
    return;
  }
  if (request.mode === "navigate") event.respondWith(networkFirst(request, SHELL, "/"));
});

// Logging out wipes the cached sheet data from this device.
self.addEventListener("message", (event) => {
  if (event.data === "logout") event.waitUntil(forget());
});

// Notifications the Worker sends (worker/push.ts): the morning message, the evening one with what
// waits in Para lançar, the ceiling crossing a mark and the rare alert. The same tag replaces the
// last one of its kind.
self.addEventListener("push", (event) => {
  const msg = event.data?.json() ?? { title: "Neko", body: "", url: "/", tag: "neko" };
  event.waitUntil(
    (async () => {
      // By evening the morning's numbers are old: it leaves the tray when the evening one comes.
      if (msg.tag === "evening")
        for (const n of await self.registration.getNotifications({ tag: "morning" })) n.close();
      await self.registration.showNotification(msg.title, {
        body: msg.body,
        tag: msg.tag,
        icon: "/icon-192.png",
        badge: "/badge-96.png",
        data: { url: msg.url },
      });
    })(),
  );
});

// What a tap on each kind counts as (shared/usage.ts NOTICE_TAP): only how often, never what it said.
const NOTICE_TAP = {
  morning: "notificacao_manha",
  ceiling: "notificacao_manha",
  evening: "notificacao_noite",
  alert: "notificacao_aviso",
};

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const to = event.notification.data?.url ?? "/";
  // Hoje opened by a notification: what the notice says comes first, so no moment opens over it
  // (web/moments/arrival.ts).
  const url = to === "/" ? "/#aviso" : to;
  const tap = NOTICE_TAP[event.notification.tag];
  event.waitUntil(
    Promise.all([
      tap &&
        fetch("/api/usage", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ event: tap, app: "web" }),
        }).catch(() => {}),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
        const own =
          url.startsWith("/") &&
          windows.find((w) => new URL(w.url).origin === self.location.origin);
        return own ? own.focus().then((w) => w.navigate(url)) : self.clients.openWindow(url);
      }),
    ]),
  );
});
