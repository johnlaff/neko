import { cents, normalizeName, type OwnerMark } from "@neko/engine";
import { z } from "zod";
import { allPeople, ownerOfCard, Person, PersonName } from "../shared/people.ts";
import { UserSettings } from "../shared/types.ts";

export { UserSettings };

const KEY = "user";

/** Tries before giving up on a settings row other devices keep changing. */
const TRIES = 8;

const read = async (db: D1Database) => {
  const row = await db
    .prepare("SELECT value FROM setting WHERE key = ?")
    .bind(KEY)
    .first<{ value: string }>();
  return {
    raw: row?.value ?? null,
    settings: UserSettings.parse(row ? JSON.parse(row.value) : {}),
  };
};

export const loadSettings = async (db: D1Database): Promise<UserSettings> =>
  (await read(db)).settings;

/**
 * Changes the settings and returns them as saved. They are one JSON row that several devices
 * change, so the change is written only over what it was made from, and made again over the newer
 * ones otherwise: two marks at once keep both. `change` may run more than once; giving back what
 * it got writes nothing.
 */
export const updateSettings = async (
  db: D1Database,
  change: (s: UserSettings) => UserSettings,
): Promise<UserSettings> => {
  for (let i = 0; i < TRIES; i++) {
    const { raw, settings } = await read(db);
    const next = change(settings);
    if (next === settings) return settings;
    const value = JSON.stringify(next);
    const put =
      raw === null
        ? db
            .prepare("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING")
            .bind(KEY, value)
        : db
            .prepare(
              "UPDATE setting SET value = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE key = ? AND value = ?",
            )
            .bind(value, KEY, raw);
    if (((await put.run()).meta.changes ?? 0) > 0) return next;
  }
  throw new Error("settings: the change was not written");
};

/** The owner's "De quem é" marks as the engine takes them: a split's share in cents. */
export const ownerMarks = (s: Pick<UserSettings, "owners">): OwnerMark[] =>
  s.owners.map(({ key, person, share }) =>
    share === undefined ? { key, person } : { key, person, share: cents(share) },
  );

/** Hash of what the projection depends on; checked Conferência points, the moments' switch, the
 * people (attached fresh) and what Neko calls the owner only change the screen. */
export const settingsHash = async ({
  reviewed: _,
  moments: __,
  ownName: ___,
  people: ____,
  ...s
}: UserSettings): Promise<string> => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(s)));
  return [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16);
};

/**
 * Fields set elsewhere than the Ajustes form (Ajustes › Bancos, Para lançar, Assinaturas, De quem é, a página de cada pessoa): a settings body that
 * does not send them (Ajustes itself, or an older app) keeps the ones saved.
 */
const KEPT = [
  "bankCards",
  "accountUse",
  "savedOrigins",
  "writing",
  "cancel",
  "cancelOn",
  "kept",
  "notSubs",
  "owners",
  "onArrival",
  // Sent by Ajustes; an app older than the moments does not know it.
  "moments",
  // Changed only by their own routes (PUT /settings/person, PATCH /settings).
  "people",
  "ownName",
] as const;

export const keepBankCards = (body: unknown, current: UserSettings): UserSettings => {
  const b = z.record(z.string(), z.unknown()).parse(body);
  const kept = Object.fromEntries(KEPT.filter((k) => !(k in b)).map((k) => [k, current[k]]));
  const next = UserSettings.parse({ ...b, ...kept });
  // The Diário previsto changes only through its own route, which writes the sheet with it: its
  // value is then the one on the days ahead.
  return {
    ...next,
    previstoSince: current.previstoSince,
    previstoUndo: current.previstoUndo,
    ...(current.previstoSince !== null ? { dailyForecast: current.dailyForecast } : {}),
  };
};

const Day = z.number().int().min(1).max(31);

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

const same = (a: string, b: string) => normalizeName(a) === normalizeName(b);

export const patched = (s: UserSettings, { card, ...fields }: SettingsPatch): UserSettings => {
  // Parsed JSON has no undefined: a field is either sent or absent.
  let next: UserSettings = { ...s, ...(fields as Partial<UserSettings>) };
  // The Diário previsto's value is the one on the sheet's days ahead: only its own route changes it.
  if (s.previstoSince !== null) next = { ...next, dailyForecast: s.dailyForecast };
  if (!card) return next;
  const { name, dueDay, closingDay, others } = card;
  if (closingDay !== undefined) {
    const rest = s.cards.filter((c) => !same(c.name, name));
    const due = dueDay ?? s.cards.find((c) => same(c.name, name))?.dueDay;
    next = {
      ...next,
      cards:
        closingDay === null || due === undefined
          ? rest
          : [...rest, { name, closingDay, dueDay: due }],
    };
  }
  if (others !== undefined) {
    const rest = s.othersCards.filter((c) => !same(c, name));
    next = {
      ...next,
      othersCards: others ? [...rest, name] : rest,
      // The owner's again: nobody else's.
      people: others
        ? s.people
        : s.people.map((p) => ({ ...p, cards: p.cards.filter((c) => !same(c, name)) })),
    };
  }
  return next;
};

/** One person as their page in Ajustes saves them; `was` is the name it opened with, null when new. */
export const PersonBody = z.object({ was: PersonName.nullable(), person: Person });

/** Why a person was not saved: the name is someone else's, or it is already on the sheet's lines. */
export class PersonRefused extends Error {
  constructor(readonly reason: "exists" | "named") {
    super(reason);
  }
}

/**
 * A person saved. Their cards become someone else's (out of the ceiling), a card taken off them is
 * the owner's again, and a card is only one person's. A name already on purchases stays: the sheet
 * has lines under it ("Livraria Bia"), and with another name Neko would propose them all again.
 */
export const personSaved = (
  s: UserSettings,
  { was, person }: z.infer<typeof PersonBody>,
): UserSettings => {
  const all = allPeople(s.people, s.owners);
  const before = was === null ? undefined : all.find((p) => same(p.name, was));
  if (all.some((p) => p !== before && same(p.name, person.name))) throw new PersonRefused("exists");
  const marked = before !== undefined && s.owners.some((m) => same(m.person, before.name));
  if (marked && !same(before.name, person.name)) throw new PersonRefused("named");
  const theirs = (list: readonly string[], card: string) => list.some((c) => same(c, card));
  // What was theirs, by Ajustes or by the card's own name, and is not any more.
  const freed = before
    ? s.othersCards.filter((c) => ownerOfCard(c, all) === before.name && !theirs(person.cards, c))
    : [];
  const rest = s.people
    .filter((p) => !before || !same(p.name, before.name))
    .map((p) => ({ ...p, cards: p.cards.filter((c) => !theirs(person.cards, c)) }));
  const at = before ? s.people.findIndex((p) => same(p.name, before.name)) : -1;
  const renamed = (name: string) => (before && same(name, before.name) ? person.name : name);
  return {
    ...s,
    people: rest.toSpliced(at === -1 ? rest.length : at, 0, person),
    othersCards: [
      ...s.othersCards.filter((c) => !theirs(freed, c)),
      ...person.cards.filter((c) => !theirs(s.othersCards, c)),
    ],
    owners: s.owners.map((m) => ({ ...m, person: renamed(m.person) })),
    onArrival: s.onArrival.map(renamed),
  };
};

/** Takes a person off the list; one still on a purchase or with a card stays where they are. */
export const personRemoved = (s: UserSettings, name: string): UserSettings => {
  const p = s.people.find((x) => same(x.name, name));
  if (!p) return s;
  const all = allPeople(s.people, s.owners);
  if (
    s.owners.some((m) => same(m.person, name)) ||
    s.othersCards.some((c) => ownerOfCard(c, all) === p.name)
  )
    throw new PersonRefused("named");
  return {
    ...s,
    people: s.people.filter((x) => x !== p),
    onArrival: s.onArrival.filter((x) => !same(x, name)),
  };
};

/**
 * A subscription's marks after the owner's tap (PUT /banks/subscription): `mark` undefined and
 * `hidden` undefined leave that side as it is. Marked to cancel today, a charge from tomorrow on
 * is news; kept and to cancel are one answer, never both.
 */
export const subscriptionMarked = (
  s: UserSettings,
  key: string,
  mark: "cancel" | "keep" | null | undefined,
  hidden: boolean | undefined,
  today: string,
): UserSettings => {
  const without = (list: readonly string[]) => list.filter((k) => k !== key);
  let next = s;
  if (mark !== undefined) {
    const { [key]: _, ...cancelOn } = s.cancelOn;
    next = {
      ...next,
      cancel: mark === "cancel" ? [...without(s.cancel), key].slice(-100) : without(s.cancel),
      cancelOn: mark === "cancel" ? { ...cancelOn, [key]: s.cancelOn[key] ?? today } : cancelOn,
      kept: mark === "keep" ? [...without(s.kept), key].slice(-100) : without(s.kept),
    };
  }
  if (hidden !== undefined)
    next = {
      ...next,
      notSubs: hidden ? [...without(s.notSubs), key].slice(-100) : without(s.notSubs),
    };
  return next;
};
