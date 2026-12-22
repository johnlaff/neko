import { describe, expect, it } from "vitest";
import { Person, phoneOf, phoneText } from "../src/shared/people.ts";
import {
  keepBankCards,
  loadSettings,
  PersonRefused,
  patched,
  personRemoved,
  personSaved,
  SettingsPatch,
  settingsHash,
  subscriptionMarked,
  UserSettings,
  updateSettings,
} from "../src/worker/settings.ts";
import { sqliteD1 } from "./d1.ts";

describe("settings", () => {
  it("keeps checked Conferência points out of the projection cache key", async () => {
    const base = UserSettings.parse({});
    const checked = { ...base, reviewed: ["balance-mismatch|2026-09-13|2026!AU12"] };
    expect(await settingsHash(checked)).toBe(await settingsHash(base));
    expect(await settingsHash({ ...base, othersCards: ["Verde"] })).not.toBe(
      await settingsHash(base),
    );
  });

  it("a form that does not send the bank cards keeps the saved ones", () => {
    const cards = [{ accountId: "a", cardNumber: null, card: "Visa" }];
    const current = UserSettings.parse({ bankCards: cards });
    expect(keepBankCards({ othersCards: ["Verde"] }, current)).toMatchObject({
      othersCards: ["Verde"],
      bankCards: cards,
    });
    expect(keepBankCards({ bankCards: [] }, current).bankCards).toEqual([]);
  });

  it("keeps the Diário previsto and its Desfazer out of the Ajustes form", () => {
    const undo = { entry: crypto.randomUUID(), dailyForecast: null, since: null };
    const current = UserSettings.parse({
      dailyForecast: 95_00,
      previstoSince: "2026-10-09",
      previstoUndo: undo,
    });
    expect(keepBankCards({ dailyForecast: 50_00 }, current)).toMatchObject({
      dailyForecast: 95_00,
      previstoSince: "2026-10-09",
      previstoUndo: undo,
    });
  });
});

describe("updateSettings", () => {
  it("keeps both of two changes made at once", async () => {
    const db = sqliteD1() as unknown as D1Database;
    const mark = (key: string) =>
      updateSettings(db, (s) => subscriptionMarked(s, key, "cancel", undefined, "2026-12-22"));
    // The first row too: nothing is saved yet when both start.
    await Promise.all([mark("a"), mark("b"), mark("c")]);
    expect((await loadSettings(db)).cancel.toSorted()).toEqual(["a", "b", "c"]);
    await Promise.all([
      updateSettings(db, (s) => patched(s, { moments: false })),
      updateSettings(db, (s) => ({ ...s, owners: [{ key: "k", person: "Bia" }] })),
      mark("d"),
    ]);
    const s = await loadSettings(db);
    expect(s.moments).toBe(false);
    expect(s.owners).toHaveLength(1);
    expect(s.cancel).toContain("d");
  });

  it("never writes a row it could not read back", async () => {
    const db = sqliteD1() as unknown as D1Database;
    const people = Array.from({ length: 21 }, (_, i) => Person.parse({ name: `P${i}` }));
    await expect(updateSettings(db, (s) => ({ ...s, people }))).rejects.toThrow();
    expect((await loadSettings(db)).people).toEqual([]);
  });

  it("writes nothing when nothing changes", async () => {
    const db = sqliteD1();
    await updateSettings(db as unknown as D1Database, (s) => s);
    expect(await db.prepare("SELECT value FROM setting").first()).toBeNull();
  });
});

describe("a change from a page of Ajustes", () => {
  const base = UserSettings.parse({
    cycleBudget: 2_500_00,
    cards: [{ name: "Cartão Azul", closingDay: 5, dueDay: 12 }],
    othersCards: ["Cartão Verde"],
    people: [{ name: "Bia", cards: ["Cartão Verde"] }],
  });

  it("touches only what it sends", () => {
    expect(patched(base, { writing: false })).toEqual({ ...base, writing: false });
    expect(patched(base, { cycleBudget: null }).cycleBudget).toBeNull();
  });

  it("confirms a card's closing day and takes it back", () => {
    const done = patched(base, { card: { name: "Cartão Verde", closingDay: 3, dueDay: 10 } });
    expect(done.cards).toEqual([
      ...base.cards,
      { name: "Cartão Verde", closingDay: 3, dueDay: 10 },
    ]);
    expect(done.othersCards).toEqual(["Cartão Verde"]);
    expect(patched(done, { card: { name: "Cartão Verde", closingDay: null } }).cards).toEqual(
      base.cards,
    );
  });

  it("a card that is the owner's again is nobody else's", () => {
    const mine = patched(base, { card: { name: "Cartão Verde", others: false } });
    expect(mine.othersCards).toEqual([]);
    expect(mine.people[0]?.cards).toEqual([]);
    expect(patched(mine, { card: { name: "Cartão Verde", others: true } }).othersCards).toEqual([
      "Cartão Verde",
    ]);
  });

  it("never changes the Diário previsto's value while it is on the sheet", () => {
    const on = { ...base, previstoSince: "2026-10-09", dailyForecast: 95_00 };
    expect(patched(on, { dailyForecast: 10_00 }).dailyForecast).toBe(95_00);
    expect(patched(base, { dailyForecast: 10_00 }).dailyForecast).toBe(10_00);
  });

  it("refuses a field it does not know", () => {
    expect(SettingsPatch.safeParse({ owners: [] }).success).toBe(false);
  });
});

describe("people in Ajustes", () => {
  const person = (p: Partial<Person> & { name: string }) => Person.parse(p);
  const base = UserSettings.parse({
    othersCards: ["Cartão Verde"],
    owners: [{ key: "k", person: "Lia", share: 10_00 }],
    onArrival: ["Lia"],
  });

  const LIA = { name: "Lia", cards: [] };

  it("a card given to someone is out of the ceiling, and theirs alone", () => {
    const bia = personSaved(base, {
      was: null,
      person: person({ name: "Bia", cards: ["Cartão Azul"] }),
    });
    expect(bia.othersCards).toEqual(["Cartão Verde", "Cartão Azul"]);
    const rafa = personSaved(bia, {
      was: null,
      person: person({ name: "Rafa", cards: ["Cartão Azul"] }),
    });
    expect(rafa.people.map((p) => [p.name, p.cards])).toEqual([
      ["Bia", []],
      ["Rafa", ["Cartão Azul"]],
    ]);
    const freed = personSaved(rafa, {
      was: { name: "Rafa", cards: ["Cartão Azul"] },
      person: person({ name: "Rafa" }),
    });
    // Only what was Rafa's comes back: the other card's owner has no name, and keeps it out.
    expect(freed.othersCards).toEqual(["Cartão Verde"]);
  });

  it("a person known only from a purchase keeps their name, and can take the rest", () => {
    const next = personSaved(base, {
      was: LIA,
      person: person({ name: "Lia", color: "rose", phone: "5511987654321" }),
    });
    expect(next.people).toEqual([
      { name: "Lia", color: "rose", phone: "5511987654321", cards: [] },
    ]);
    // The sheet has "Livraria Lia": under another name Neko would propose it again.
    expect(() => personSaved(base, { was: LIA, person: person({ name: "Lívia" }) })).toThrow(
      PersonRefused,
    );
    // The same name written another way changes everywhere at once.
    const lia = personSaved(base, { was: LIA, person: person({ name: "LIA" }) });
    expect(lia.owners[0]?.person).toBe("LIA");
    expect(lia.onArrival).toEqual(["LIA"]);
  });

  it("nobody takes a name already there", () => {
    expect(() => personSaved(base, { was: null, person: person({ name: "lia" }) })).toThrow(
      PersonRefused,
    );
  });

  it("renames someone with no purchase yet, and keeps their place in the list", () => {
    const two = UserSettings.parse({ people: [{ name: "Bai" }, { name: "Rafa" }] });
    const next = personSaved(two, {
      was: { name: "Bai", cards: [] },
      person: person({ name: "Bia" }),
    });
    expect(next.people.map((p) => p.name)).toEqual(["Bia", "Rafa"]);
    expect(personRemoved(next, "Rafa").people.map((p) => p.name)).toEqual(["Bia"]);
  });

  it("does not drop someone with a card or a purchase", () => {
    const s = UserSettings.parse({
      othersCards: ["Cartão Verde"],
      people: [{ name: "Bia", cards: ["Cartão Verde"] }],
    });
    expect(() => personRemoved(s, "Bia")).toThrow(PersonRefused);
  });

  it("a page left open changes only the cards it switched", () => {
    const opened = { name: "Bia", cards: ["Cartão Verde"] };
    const s = UserSettings.parse({ othersCards: opened.cards, people: [opened] });
    const phone = "5511987654321";
    // Another device gave the green card back to the owner and the blue one to Bia.
    const mine = patched(s, { card: { name: "Cartão Verde", others: false } });
    const now = personSaved(mine, {
      was: { name: "Bia", cards: [] },
      person: person({ name: "Bia", cards: ["Cartão Azul"] }),
    });
    const late = personSaved(now, { was: opened, person: person({ ...opened, phone }) });
    expect(late.othersCards).toEqual(["Cartão Azul"]);
    expect(late.people).toEqual([{ name: "Bia", color: "teal", phone, cards: ["Cartão Azul"] }]);
  });

  it("someone renamed or removed meanwhile is not brought back", () => {
    const s = UserSettings.parse({ people: [{ name: "Ana" }] });
    expect(() =>
      personSaved(s, { was: { name: "Bia", cards: [] }, person: person({ name: "Bia" }) }),
    ).toThrow(new PersonRefused("gone"));
  });

  it("a full list takes nobody else, and still changes and removes", () => {
    const names = Array.from({ length: 20 }, (_, i) => `P${i}`);
    const s = UserSettings.parse({ people: names.map((name) => ({ name })) });
    expect(() => personSaved(s, { was: null, person: person({ name: "Bia" }) })).toThrow(
      new PersonRefused("full"),
    );
    const was = { name: "P3", cards: [] };
    expect(personSaved(s, { was, person: person({ name: "Bia" }) }).people[3]?.name).toBe("Bia");
    expect(personRemoved(s, "P3").people).toHaveLength(19);
  });

  it("the whole form of an older app leaves no one with a card that is the owner's again", () => {
    const s = UserSettings.parse({
      othersCards: ["Cartão Verde"],
      people: [{ name: "Bia", cards: ["Cartão Verde"] }],
    });
    expect(keepBankCards({ othersCards: ["Cartão Verde"] }, s).people).toEqual(s.people);
    expect(keepBankCards({ othersCards: [] }, s).people[0]?.cards).toEqual([]);
  });

  it("their colour and phone never make the sheet be read again", async () => {
    const s = UserSettings.parse({ people: [{ name: "Bia" }] });
    expect(await settingsHash(s)).toBe(await settingsHash(UserSettings.parse({})));
  });
});

describe("phones", () => {
  it("reads what people type, with Brazil's code when it is left out", () => {
    expect(phoneOf("(11) 98765-4321")).toBe("5511987654321");
    expect(phoneOf("011 3456-7890")).toBe("551134567890");
    expect(phoneOf("+351 912 345 678")).toBe("351912345678");
    expect(phoneOf("98765-4321")).toBeNull();
    expect(phoneText("5511987654321")).toBe("(11) 98765-4321");
    expect(phoneText("351912345678")).toBe("+351912345678");
  });
});
