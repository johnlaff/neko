import { addDays, type LocalDate, localDate, todayIn } from "@neko/engine";
import { z } from "zod";
import { retryD1 } from "./d1.ts";
import type { Env } from "./env.ts";

/**
 * Open Finance through Meu Pluggy, read-only (specs/003-open-finance). Every response is parsed
 * at this boundary; a webhook only says "look at item X" and is never trusted for data.
 */

const API = "https://api.pluggy.ai";
/**
 * Days re-read on each sync: a closed bill not yet due started up to about 45 days ago, so this
 * covers all of it, plus late postings and deletions.
 */
export const SYNC_DAYS = 75;
export const HOOK_HEADER = "x-neko-hook";

const Auth = z.object({ apiKey: z.string().min(1) });

/**
 * Pluggy answered 5xx: it is down for a moment, not something Neko got wrong. The bank keeps its
 * last read, Ajustes says it is behind, and the next sync reads it again.
 */
export class PluggyDown extends Error {}

const failure = (message: string, status: number) =>
  status >= 500 ? new PluggyDown(message) : new Error(message);

const CreditData = z
  .object({
    creditLimit: z.number().nullish(),
    availableCreditLimit: z.number().nullish(),
    balanceCloseDate: z.string().nullish(),
    balanceDueDate: z.string().nullish(),
  })
  .nullish();

/** Money set apart inside the account, as Mercado Pago's Reservas and Cofrinhos. */
const BankData = z
  .object({
    reservedBalances: z
      .array(
        z.object({
          availableAmounts: z
            .array(z.object({ amount: z.number(), currencyCode: z.string().nullish() }))
            .nullish(),
        }),
      )
      .nullish(),
  })
  .nullish();

const Account = z.object({
  id: z.string().min(1),
  type: z.string(),
  subtype: z.string().nullish(),
  name: z.string(),
  number: z.string().nullish(),
  balance: z.number(),
  creditData: CreditData,
  bankData: BankData,
});

/**
 * What the account holds, in cents. Money put in a Reserva or a Cofrinho comes apart from the
 * balance (`reservedBalances`), and moving it there is no movement at the bank, but it is still
 * the owner's money in that account: left out, the Saldo would look short by all of it.
 */
export const accountCents = (a: z.infer<typeof Account>): number =>
  (a.bankData?.reservedBalances ?? [])
    .flatMap((r) => r.availableAmounts ?? [])
    .filter((x) => (x.currencyCode ?? "BRL") === "BRL")
    .reduce((sum, x) => sum + toCents(x.amount), toCents(a.balance));

const Transaction = z.object({
  id: z.string().min(1),
  date: z.string(),
  description: z.string(),
  amount: z.number(),
  currencyCode: z.string().nullish(),
  amountInAccountCurrency: z.number().nullish(),
  type: z.string(),
  status: z.string().nullish(),
  providerId: z.string().nullish(),
  creditCardMetadata: z
    .object({
      installmentNumber: z.number().int().nullish(),
      totalInstallments: z.number().int().nullish(),
      purchaseDate: z.string().nullish(),
      billId: z.string().nullish(),
      cardNumber: z.string().nullish(),
      billForecastDate: z.string().nullish(),
    })
    .nullish(),
});

const Bill = z.object({
  id: z.string().min(1),
  dueDate: z.string(),
  billClosingDate: z.string().nullish(),
  totalAmount: z.number(),
});

const Page = <T extends z.ZodType>(item: T) =>
  z.object({ results: z.array(item), next: z.string().nullish() });

const Webhook = z.object({ id: z.string(), url: z.string() });

/** When Meu Pluggy last read the bank; the item here only mirrors that connection. */
const Item = z.object({ lastUpdatedAt: z.string().nullish() });

export const WebhookEvent = z.object({ event: z.string(), itemId: z.string().optional() });

export type Fetch = typeof fetch;

/** Reais with two decimals to integer cents, refusing anything that is not money. */
/**
 * A purchase abroad comes in its own currency (USD 10,00); the bill charges it in reais, converted,
 * and that is what the sheet holds.
 */
const inReais = (t: z.infer<typeof Transaction>): number =>
  t.currencyCode && t.currencyCode !== "BRL" && t.amountInAccountCurrency != null
    ? t.amountInAccountCurrency
    : t.amount;

export const toCents = (reais: number): number => {
  const c = Math.round(reais * 100);
  if (!Number.isSafeInteger(c)) throw new RangeError(`not money: ${reais}`);
  return c;
};

/**
 * Pluggy sends instants in UTC. A bare day arrives as midnight UTC and is that civil day; a real
 * instant is read in São Paulo, so a 22:30 purchase does not move to the next day.
 */
export const civilDate = (iso: string): LocalDate =>
  /T00:00:00(\.0+)?Z$/.test(iso) || /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? localDate(iso.slice(0, 10))
    : todayIn(new Date(iso));

const BillMonth = /^\d{4}-\d{2}$/;

export const pluggy = (env: Pick<Env, "PLUGGY_CLIENT_ID" | "PLUGGY_CLIENT_SECRET">, f: Fetch) => {
  let key: string | null = null;
  const auth = async () => {
    if (key) return key;
    const r = await f(`${API}/auth`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        clientId: env.PLUGGY_CLIENT_ID,
        clientSecret: env.PLUGGY_CLIENT_SECRET,
      }),
    });
    if (!r.ok) throw failure(`pluggy auth: ${r.status}`, r.status);
    key = Auth.parse(await r.json()).apiKey;
    return key;
  };
  const call = async (method: string, path: string, body?: unknown): Promise<unknown> => {
    const r = await f(`${API}${path}`, {
      method,
      headers: {
        "X-API-KEY": await auth(),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : null,
    });
    if (!r.ok) throw failure(`pluggy ${method} ${path.split("?")[0]}: ${r.status}`, r.status);
    const text = await r.text();
    return text ? JSON.parse(text) : null;
  };
  /**
   * Follows `next` until the last page (500 lines each). Pluggy sends it as a bare query
   * (`?accountId=…&after=…`), relative to the path just read and not to the API's root.
   */
  const all = async <T extends z.ZodType>(item: T, first: string): Promise<z.infer<T>[]> => {
    const out: z.infer<T>[] = [];
    let path: string | null = first;
    for (let guard = 0; path && guard < 100; guard++) {
      const page = Page(item).parse(await call("GET", path));
      out.push(...page.results);
      const next: URL | null = page.next ? new URL(page.next, `${API}${path}`) : null;
      path = next && next.pathname + next.search;
    }
    return out;
  };
  return {
    accounts: (itemId: string) => all(Account, `/accounts?itemId=${encodeURIComponent(itemId)}`),
    transactions: (accountId: string, from: LocalDate) =>
      all(
        Transaction,
        `/v2/transactions?accountId=${encodeURIComponent(accountId)}&dateFrom=${from}`,
      ),
    bills: (accountId: string) => all(Bill, `/bills?accountId=${encodeURIComponent(accountId)}`),
    /**
     * The item itself, for when its bank was last read. A MeuPluggy item cannot be updated from
     * here (Pluggy answers 400 to a PATCH): only Meu Pluggy refreshes the bank, daily or when the
     * owner taps Atualizar there, and the webhook then brings the news.
     */
    item: async (itemId: string) =>
      Item.parse(await call("GET", `/items/${encodeURIComponent(itemId)}`)),
    webhooks: () => all(Webhook, "/webhooks"),
    createWebhook: (url: string, secret: string) =>
      call("POST", "/webhooks", { event: "all", url, headers: { [HOOK_HEADER]: secret } }),
    deleteWebhook: (id: string) => call("DELETE", `/webhooks/${encodeURIComponent(id)}`),
  };
};

export type Pluggy = ReturnType<typeof pluggy>;

export const configured = (env: Env): boolean =>
  Boolean(env.PLUGGY_CLIENT_ID && env.PLUGGY_CLIENT_SECRET);

/**
 * Re-reads one bank: its accounts, the last SYNC_DAYS of transactions (and the future parcels the
 * card already knows), and the card bills. Idempotent: upserts by Pluggy's id and drops what the
 * bank no longer returns in the window, since Pluggy may delete a transaction and recreate it.
 */
export const syncItem = async (
  db: D1Database,
  api: Pluggy,
  itemId: string,
  today: LocalDate,
): Promise<void> => {
  const from = addDays(today, -SYNC_DAYS);
  try {
    // Read before the data, so the time kept is never newer than what was read.
    const { lastUpdatedAt } = await api.item(itemId);
    const accounts = await api.accounts(itemId);
    for (const a of accounts) {
      const isCard = a.type === "CREDIT";
      const [txns, bills] = await Promise.all([
        api.transactions(a.id, from),
        isCard ? api.bills(a.id) : Promise.resolve([]),
      ]);
      const credit = a.creditData;
      const stmts: D1PreparedStatement[] = [
        db
          .prepare(
            `INSERT INTO bank_account (id, item_id, type, subtype, name, number, balance, credit_limit, available_limit, close_date, due_date)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET type = excluded.type, subtype = excluded.subtype, name = excluded.name,
               number = excluded.number, balance = excluded.balance, credit_limit = excluded.credit_limit,
               available_limit = excluded.available_limit, close_date = excluded.close_date,
               due_date = excluded.due_date, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
          )
          .bind(
            a.id,
            itemId,
            a.type,
            a.subtype ?? null,
            a.name,
            a.number ?? null,
            accountCents(a),
            credit?.creditLimit == null ? null : toCents(credit.creditLimit),
            credit?.availableCreditLimit == null ? null : toCents(credit.availableCreditLimit),
            credit?.balanceCloseDate ? civilDate(credit.balanceCloseDate) : null,
            credit?.balanceDueDate ? civilDate(credit.balanceDueDate) : null,
          ),
      ];
      // An empty answer for an account that had movements is more likely a hiccup at Pluggy than
      // 75 days with nothing: keep what was read before; the next sync drops what is really gone.
      if (txns.length > 0)
        stmts.push(
          db
            .prepare(
              `DELETE FROM bank_txn WHERE account_id = ? AND date >= ? AND id NOT IN (SELECT value FROM json_each(?))`,
            )
            .bind(a.id, from, JSON.stringify(txns.map((t) => t.id))),
        );
      for (const t of txns) {
        const card = t.creditCardMetadata;
        // Kept as Pluggy sends it; bank.ts dates each line by the card's cycle instead.
        const month = card?.billForecastDate?.slice(0, 7);
        stmts.push(
          db
            .prepare(
              `INSERT INTO bank_txn (id, account_id, date, purchase_date, amount, type, status, description, provider_id, installment, installments, bill_id, bill_month, card_number)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET date = excluded.date, purchase_date = excluded.purchase_date,
                 amount = excluded.amount, type = excluded.type, status = excluded.status,
                 description = excluded.description, provider_id = excluded.provider_id,
                 installment = excluded.installment, installments = excluded.installments,
                 bill_id = excluded.bill_id, bill_month = excluded.bill_month,
                 card_number = excluded.card_number, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
            )
            .bind(
              t.id,
              a.id,
              civilDate(t.date),
              card?.purchaseDate ? civilDate(card.purchaseDate) : null,
              toCents(inReais(t)),
              t.type,
              t.status ?? null,
              t.description,
              t.providerId ?? null,
              card?.installmentNumber ?? null,
              card?.totalInstallments ?? null,
              card?.billId ?? null,
              month && BillMonth.test(month) ? month : null,
              card?.cardNumber ?? null,
            ),
        );
      }
      for (const b of bills)
        stmts.push(
          db
            .prepare(
              `INSERT INTO bank_bill (id, account_id, due_date, close_date, total) VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET due_date = excluded.due_date, close_date = excluded.close_date,
                 total = excluded.total, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
            )
            .bind(
              b.id,
              a.id,
              civilDate(b.dueDate),
              b.billClosingDate ? civilDate(b.billClosingDate) : null,
              toCents(b.totalAmount),
            ),
        );
      await db.batch(stmts);
    }
    await db
      .prepare(
        "UPDATE bank_item SET synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), bank_updated_at = ?, error = NULL WHERE item_id = ?",
      )
      .bind(lastUpdatedAt ?? null, itemId)
      .run();
  } catch (error) {
    // The bank's state stays as last read; Ajustes shows that this one is behind and why.
    await db
      .prepare("UPDATE bank_item SET error = ? WHERE item_id = ?")
      .bind(String(error instanceof Error ? error.message : error).slice(0, 200), itemId)
      .run();
    throw error;
  }
};

export const itemIds = (db: D1Database): Promise<string[]> =>
  retryD1(async () =>
    (
      await db.prepare("SELECT item_id FROM bank_item ORDER BY item_id").all<{ item_id: string }>()
    ).results.map((r) => r.item_id),
  );

/**
 * What the webhook starts after answering Pluggy: reads the bank if it is one of ours. A D1
 * hiccup is retried here, so the refresh Pluggy announced is not lost until the 06:00 cron.
 */
export const hookSync = async (
  db: D1Database,
  api: Pluggy,
  itemId: string,
  today: LocalDate,
  waits?: number[],
): Promise<boolean> => {
  if (!(await itemIds(db)).includes(itemId)) return false;
  await retryD1(() => syncItem(db, api, itemId, today), waits);
  return true;
};

/**
 * Every linked bank, one after the other; one failing bank does not stop the rest. `down` counts
 * the failures that were only Pluggy being out (PluggyDown), so they are not reported as bugs.
 */
export const syncAll = async (
  db: D1Database,
  api: Pluggy,
  today: LocalDate,
): Promise<{ failed: number; down: number }> => {
  let failed = 0;
  let down = 0;
  for (const id of await itemIds(db))
    await retryD1(() => syncItem(db, api, id, today)).catch((error) => {
      failed++;
      if (error instanceof PluggyDown) down++;
      console.error("bank sync failed", id, error);
    });
  return { failed, down };
};

/**
 * Registers this site's webhook once; later runs find it and do nothing. When the site moves to
 * another address, the Neko's webhook at the old one is removed, so Pluggy stops calling it.
 */
export const ensureWebhook = async (api: Pluggy, url: string, secret: string): Promise<boolean> => {
  const hooks = await api.webhooks();
  const path = new URL(url).pathname;
  for (const old of hooks.filter((w) => w.url !== url && URL.parse(w.url)?.pathname === path))
    await api.deleteWebhook(old.id);
  if (hooks.some((w) => w.url === url)) return false;
  await api.createWebhook(url, secret);
  return true;
};

/** Constant-time comparison, so the webhook secret cannot be guessed byte by byte. */
export const sameSecret = (a: string, b: string): boolean => {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length || x.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
};
