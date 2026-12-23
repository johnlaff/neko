import {
  cents,
  type LocalDate,
  localDate,
  mergeStatement,
  type VoucherCard,
  type VoucherMove,
  vouchersNow,
} from "@neko/engine";
import { z } from "zod";
import { type VouchersView, vouchersView } from "../shared/vouchers.ts";

type Row = Omit<VoucherCard, "moves"> & { readonly moves: string };

const kept = async (db: D1Database): Promise<readonly VoucherCard[]> => {
  const { results } = await db
    .prepare("SELECT kind, last4, at, balance, daily, latest, next, moves FROM alelo_card")
    .all<Row>();
  return results.map((r) => ({ ...r, moves: JSON.parse(r.moves) as VoucherMove[] }));
};

/** A page as its screens show it, and the instant (ISO) of what it tells; null before any reading. */
export interface VouchersRead {
  readonly at: string | null;
  readonly view: VouchersView;
}

/** VR and VA as last read on the phone (saveVouchers); with no card before the first reading. */
export const readVouchers = async (db: D1Database, today: LocalDate): Promise<VouchersRead> => {
  const cards = await kept(db);
  return { at: vouchersNow(cards)[0]?.at ?? null, view: vouchersView(cards, today) };
};
export const loadVouchers = async (db: D1Database, today: LocalDate): Promise<VouchersView> =>
  (await readVouchers(db, today)).view;

// Only days that exist, so localDate has nothing to refuse.
const Day = z.iso.date().transform((s) => localDate(s));
const Amount = z
  .number()
  .int()
  .min(-100_000_000)
  .max(100_000_000)
  .transform((n) => cents(n));

/**
 * What the owner's phone read on Alelo's own site, signed in there by the owner: each card's balance,
 * statement and next benefit, nothing else of it.
 */
export const VouchersReading = z.object({
  /** Seconds since it was read: the phone's clock may be wrong. */
  ago: z.number().int().nonnegative().max(31_536_000),
  cards: z
    .array(
      z.object({
        kind: z.enum(["refeicao", "alimentacao"]),
        last4: z.string().regex(/^\d{4}$/),
        balance: Amount.refine((n) => n >= 0),
        daily: Amount.refine((n) => n > 0).nullable(),
        latest: Day.nullable(),
        next: Day.nullable(),
        moves: z
          .array(z.object({ date: Day, who: z.string().min(1).max(200), amount: Amount }))
          .max(5_000),
      }),
    )
    .min(1)
    .max(10),
});
export type VouchersReading = z.infer<typeof VouchersReading>;

/**
 * Keeps a reading, each card's statement joined to what was there. The same one sent again, as after
 * an answer that got lost, changes nothing, and an older one that arrives late does not undo a newer.
 */
export const saveVouchers = async (
  db: D1Database,
  { ago, cards }: VouchersReading,
  now: Date,
): Promise<void> => {
  const at = new Date(now.getTime() - ago * 1_000).toISOString();
  const before = await kept(db);
  const insert = db.prepare(
    `INSERT INTO alelo_card (kind, last4, at, balance, daily, latest, next, moves)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (kind, last4) DO UPDATE SET
       at = excluded.at, balance = excluded.balance, daily = excluded.daily,
       latest = excluded.latest, next = excluded.next, moves = excluded.moves
     WHERE excluded.at >= alelo_card.at`,
  );
  await db.batch(
    cards.map((c) => {
      const old = before.find((b) => b.kind === c.kind && b.last4 === c.last4);
      const read = [...c.moves].sort((a, b) => b.date.localeCompare(a.date));
      const moves = JSON.stringify(mergeStatement(old?.moves ?? [], read));
      return insert.bind(c.kind, c.last4, at, c.balance, c.daily, c.latest, c.next, moves);
    }),
  );
};
