import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";

// The API as the smoke and visual tests see it: invented data only (AGENTS.md).

export const projection = readFileSync(join(import.meta.dirname, "projection.json"), "utf8");

type Data = ReturnType<typeof JSON.parse>;

/**
 * Hoje with the month's ceiling for cards and Pix: R$ 2.500, of which `spent` is used, three
 * quarters on next month's bills and the rest in this month's Pix.
 */
export const ceiling = (spent: number) => (d: Data) => {
  const budget = 250_000;
  const share = Math.floor((spent * 100) / budget);
  const over = Math.max(0, spent - budget);
  d.previsto.on = false;
  d.projection.canSpend = {
    ...d.projection.canSpend,
    mode: "cards",
    card: "",
    budget,
    budgetSource: "configured",
    accumulated: spent,
    bills: Math.round(spent * 0.75),
    pix: spent - Math.round(spent * 0.75),
    left: Math.max(0, budget - spent),
    overBy: over,
    perDay: over ? 0 : Math.floor((budget - spent) / 27),
    usedPercent: over ? Math.max(101, share) : share,
    used: [100, 75, 50].find((mark) => share >= mark) ?? 0,
    daysLeft: 27,
    closing: "2026-10-31",
    due: "2026-11-30",
    cycleDays: 31,
    paceExpected: spent,
    paceGap: 0,
    daysBehind: 0,
  };
};

/** The same figures as the usual card's plan for its cycle, which closes on 31 out. */
export const cycle = (spent: number) => (d: Data) => {
  ceiling(spent)(d);
  Object.assign(d.projection.canSpend, { mode: "cycle", card: "Cartão Azul", used: undefined });
};

/** The invented projection with changes, as the API's answer. */
export const changed = (...changes: ((d: Data) => void)[]) => {
  const d = JSON.parse(projection);
  for (const change of changes) change(d);
  return JSON.stringify(d);
};
/** The invented cards renamed to banks the app knows, marks included: the bill cards in colour. */
export const banked = projection
  .replaceAll("Cartão Azul", "Nubank")
  .replaceAll("cartao azul", "nubank")
  .replaceAll("Cartão Verde", "Itaú")
  .replaceAll("cartao verde", "itau");

export const API: Record<string, unknown> = {
  "/api/me": { email: "dono@example.com" },
  "/api/config": { googleClientId: null },
  "/api/history": { points: [], delta: null },
  "/api/sessions": [],
  "/api/push/key": { publicKey: null },
  "/api/mia": { ligada: true, usadoPct: 3, pausadaAte: null },
  "/api/settings": {
    dailyForecast: null,
    usualCard: null,
    cycleBudget: null,
    cards: [],
    othersCards: ["Cartão Verde"],
    writing: true,
    previstoSince: "2026-07-01",
    reviewed: [],
    // Someone invented, on two purchases of the projection.
    ownName: "",
    people: [{ name: "Bia", color: "teal", phone: null, cards: ["Cartão Verde"] }],
    owners: [
      { key: "cartao azul|musica|2190|mensal", person: "Bia", share: 1095 },
      { key: "cartao azul|livraria|8000", person: "Bia", share: null },
    ],
    onArrival: [],
  },
  "/api/usage": {
    window: 30,
    days: 12,
    android: 10,
    web: 4,
    screens: [
      { event: "hoje", label: "Hoje", count: 31 },
      { event: "faturas", label: "Faturas", count: 6 },
    ],
    taps: [{ event: "simular", label: "Simular", count: 0 }],
    notices: [
      { event: "notificacao_manha", label: "Contas e teto", count: 3 },
      { event: "notificacao_noite", label: "Lançar o dia", count: 8 },
      { event: "notificacao_aviso", label: "Avisos", count: 0 },
    ],
  },
  // Invented bank, the same one e2e/make-projection.ts puts in the projection.
  "/api/banks": {
    configured: true,
    cards: [{ accountId: "cartao-azul", cardNumber: null, card: "Cartão Azul" }],
    items: [
      {
        itemId: "11111111-1111-4111-8111-111111111111",
        label: "Banco Azul",
        syncedAt: "2026-10-05T09:00:00.000Z",
        error: null,
        accounts: [
          {
            id: "conta",
            name: "Conta corrente",
            card: false,
            last4: "0001",
            balance: 2_353_747,
            cardNumbers: [],
            use: "corrente",
          },
          {
            id: "cartao-azul",
            name: "Azul Platinum",
            card: true,
            last4: "4321",
            balance: 1_640_00,
            cardNumbers: ["4321", "8765"],
            use: null,
          },
        ],
      },
    ],
  },
};

// An invented answer, shaped like the Worker's: the text points, the values come beside it.
const MIA_REPLY = {
  texto: "Em setembro saíram {{v1}}, e as saídas caíram {{v2}} desde agosto.",
  valores: {
    v1: { tipo: "total", rotulo: "Saídas de 2026-09", tela: "mes", mes: "2026-09", cents: 512_340 },
    v2: { tipo: "diferenca", rotulo: "Saídas: 2026-09 menos 2026-08", tela: "mes", cents: -20_000 },
  },
  modelo: "claude-haiku-5-5",
};

/** Answers the API from fixtures and fails the test on any error the page logs or throws. */
export const open = async (
  page: Page,
  path: string,
  body = projection,
  answers: Record<string, unknown> = API,
) => {
  const errors: string[] = [];
  let settings = answers["/api/settings"] as object;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/mia" && route.request().method() === "POST")
      return route.fulfill({ json: MIA_REPLY });
    if (pathname === "/api/mia/lancamento")
      return route.fulfill({
        json: {
          lancamento: {
            kind: "cartao",
            card: "Cartão Azul",
            installments: 4,
            amount: 12_000,
            date: "2026-10-04",
            description: "Farmácia",
          },
        },
      });
    if (pathname === "/api/entries/preview")
      return route.fulfill({ json: { parts: [{ fingerprint: "f" }] } });
    if (pathname === "/api/entries")
      return route.fulfill({ json: { entryId: "e", state: "done" } });
    if (pathname.startsWith("/api/entries/") && pathname.endsWith("/undo"))
      return route.fulfill({
        json: { entryId: pathname.split("/")[3], state: "undone", parts: [] },
      });
    if (
      pathname.startsWith("/api/queue/") ||
      ["/api/banks/subscription", "/api/banks/owner", "/api/banks/person"].includes(pathname)
    )
      return route.fulfill({ json: { ok: true } });
    if (pathname === "/api/projection")
      return route.fulfill({ contentType: "application/json", body });
    // A change to the settings answers with them as they stay, as the Worker does.
    if (pathname === "/api/settings" && route.request().method() === "PATCH") {
      const { card, ...change } = route.request().postDataJSON() as {
        card?: { name: string; dueDay: number; closingDay?: number | null; others?: boolean };
      };
      const was = settings as { cards: { name: string }[]; othersCards: string[] };
      settings = {
        ...was,
        ...change,
        ...(card?.closingDay !== undefined && {
          cards: [
            ...was.cards.filter((c) => c.name !== card.name),
            ...(card.closingDay === null ? [] : [card]),
          ],
        }),
        ...(card?.others !== undefined && {
          othersCards: [
            ...was.othersCards.filter((c) => c !== card.name),
            ...(card.others ? [card.name] : []),
          ],
        }),
      };
    }
    if (pathname.startsWith("/api/settings/person")) {
      const was = settings as { people: { name: string }[]; othersCards: string[] };
      const put = route.request().method() === "PUT";
      const { was: opened, person } = put
        ? route.request().postDataJSON()
        : { was: { name: new URL(route.request().url()).searchParams.get("name") }, person: null };
      const before = opened?.name;
      const cards: string[] = person?.cards ?? [];
      settings = {
        ...was,
        people: [...was.people.filter((p) => p.name !== before), ...(person ? [person] : [])],
        othersCards: [...was.othersCards.filter((c) => !cards.includes(c)), ...cards],
      };
      return route.fulfill({ json: settings });
    }
    if (pathname === "/api/settings") return route.fulfill({ json: settings });
    if (pathname in answers) return route.fulfill({ json: answers[pathname] });
    return route.fulfill({ status: 204 });
  });
  await page.goto(path);
  return errors;
};
