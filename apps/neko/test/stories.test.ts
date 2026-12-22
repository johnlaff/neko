import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type BankCardLine, billChecks, cents, localDate, ownerKey } from "@neko/engine";
import { describe, expect, it } from "vitest";
import { cell, item, ledger } from "../../../packages/engine/test/builders.ts";
import { everyStory, goal, inRange, lastParcel, newYear, turning } from "../e2e/moments.ts";
import { monthsView } from "../src/shared/screens.ts";
import { monthStory, storiesOf } from "../src/shared/stories.ts";
import { todayView } from "../src/shared/today.ts";
import type { ProjectionResponse, Story } from "../src/shared/types.ts";
import { markMoment, momentsFor, pickMoments, type SeenMoment } from "../src/worker/moments.ts";
import { sqliteD1 } from "./d1.ts";

const fixture = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "e2e", "projection.json"), "utf8"),
) as ProjectionResponse;
const plain = (s: string | undefined) => s?.replace(/\u00a0/g, " ");
const titles = (s: Story | null | undefined) => s?.pages.map((p) => plain(p.title));
const rows = (s: Story | null | undefined, page = 0) =>
  Object.fromEntries((s?.pages[page]?.rows ?? []).map((r) => [r.label, plain(r.value)]));
/** The fixture with one of its months changed. */
const withMonth = (r: ProjectionResponse, key: string, change: object): ProjectionResponse => ({
  ...r,
  projection: {
    ...r.projection,
    months: r.projection.months.map((m) =>
      `${m.year}-${String(m.month).padStart(2, "0")}` === key ? { ...m, ...change } : m,
    ),
  },
});
const on = (r: ProjectionResponse, today: string): ProjectionResponse => ({
  ...r,
  projection: { ...r.projection, today: localDate(today) },
});

describe("Virar o mês", () => {
  it("opens the first week with the month closed, its ceiling and the ceiling begun", () => {
    const [s] = storiesOf(inRange(fixture));
    expect(titles(s)).toEqual([
      "Com R$ 1.000,00 na conta",
      "Sobraram R$ 212,40",
      "24% das entradas foram para a Economia",
      "O teto de outubro é R$ 5.000,00",
    ]);
    expect(rows(s)).toEqual({
      Teto: "Sobraram R$ 212,40",
      Guardado: "R$ 1.800,00 · 24%",
      "Dias fechados": "24 de 30",
    });
    expect(rows(s, 3)).toEqual({ "Já usado": "R$ 1.340,00", "Ainda cabem": "R$ 3.660,00" });
    expect(storiesOf(on(inRange(fixture), "2026-10-08"))).toEqual([]);
  });

  it("puts the highest month-end balance in the place of the first page", () => {
    const [s] = storiesOf(turning(fixture));
    expect(titles(s)?.[0]).toBe("O maior saldo de fim de mês da planilha");
    // A tab older than what is read could hold a higher one: the title says from when.
    const older = { ...turning(fixture).sheet, tabs: { "2024": 3, "2025": 1, "2026": 2 } };
    expect(titles(storiesOf({ ...turning(fixture), sheet: older })[0])?.[0]).toBe(
      "O maior saldo de fim de mês desde janeiro de 2025",
    );
  });

  it("says a passed ceiling plainly, without a page about it", () => {
    const t = inRange(fixture);
    const s = storiesOf({
      ...t,
      facts: { spend: { month: "2026-09", bills: cents(5_100_00), pix: cents(0) }, kept: [] },
    })[0];
    expect(rows(s).Teto).toBe("Passou R$ 100,00");
    expect(titles(s)?.some((x) => x?.startsWith("Sobraram"))).toBe(false);
  });

  it("leaves out what it does not know: the ceiling without a bank, the days before the count", () => {
    const { facts: _, days: __, ...t } = inRange(fixture);
    expect(rows(storiesOf(t)[0])).toEqual({ Guardado: "R$ 1.800,00 · 24%" });
  });

  it("never tells a month that ended in the red, and does not praise one that lost money", () => {
    const red = withMonth(turning(fixture), "2026-09", { endSheet: cents(-1) });
    expect(storiesOf(red)).toEqual([]);
    expect(monthStory(red, 2026, 9)).toBeNull();
    const lost = withMonth(turning(fixture), "2026-09", { result: cents(-1) });
    expect(storiesOf(lost)[0]?.tone).toBe("neutral");
  });

  it("says more than was earned as it is, the same percent Mês shows", () => {
    const more = withMonth(turning(fixture), "2026-09", { savedShare: 150 });
    expect(rows(storiesOf(more)[0]).Guardado).toMatch(/ · 150%$/);
  });

  it("shows the Economia page only inside the method's range", () => {
    const at = (savedShare: number) =>
      titles(monthStory(withMonth(inRange(fixture), "2026-09", { savedShare }), 2026, 9))?.some(
        (x) => x?.includes("Economia"),
      );
    expect([19, 20, 30, 31].map(at)).toEqual([false, true, true, false]);
  });
});

describe("Mês keeps the summary of every closed month", () => {
  it("without the ceiling of the month begun", () => {
    const v = monthsView(inRange(fixture));
    const sep = v.months.find((m) => m.key === "2026-09");
    expect(sep?.story?.label).toBe("Resumo de setembro");
    expect(titles(sep?.story)).not.toContain("O teto de outubro é R$ 5.000,00");
    expect(v.months.find((m) => m.key === "2026-10")?.story).toBeNull();
  });
});

describe("Retrospectiva", () => {
  it("tells the year in January, one page a subject, numbered", () => {
    const s = storiesOf(newYear(fixture))[0];
    expect(s?.id).toBe("ano:2026");
    expect(s?.pages.map((p) => p.kicker)).toEqual([
      "1 de 6 · Entrou e saiu",
      "2 de 6 · O que sobrou",
      "3 de 6 · Teto",
      "4 de 6 · Reserva",
      "5 de 6 · Dias em dia",
      "6 de 6 · Faturas",
    ]);
    expect(storiesOf(on(newYear(fixture), "2027-02-01"))[0]?.id).not.toBe("ano:2026");
  });

  it("does not celebrate a year with nothing left in any month", () => {
    const y = newYear(fixture);
    const flat = {
      ...y,
      projection: {
        ...y.projection,
        months: y.projection.months.map((m) => ({ ...m, sobra: cents(-1) })),
      },
    };
    const page = storiesOf(flat)[0]?.pages[1];
    expect(page?.title).toBe("O resultado de cada mês");
    expect(page?.share).toBeNull();
    expect(page?.figure?.kind === "bars" && page.figure.bars.some((b) => b.lit)).toBe(false);
  });

  it("never puts an amount in what is shared", () => {
    for (const s of Object.values(everyStory(fixture)))
      for (const p of s.pages) expect(`${p.share?.title} ${p.share?.lines}`).not.toContain("R$");
  });
});

describe("the other moments", () => {
  it("keeps a goal of December the same moment in January", () => {
    const r = goal(fixture);
    const day = { date: localDate("2026-12-28"), amount: cents(800_00) };
    const at = (today: string) =>
      storiesOf(on({ ...r, facts: { spend: null, kept: [day] } }, today)).find(
        (s) => s.kind === "reserva",
      )?.id;
    expect(at("2026-12-28")).toBe("reserva:2026:3");
    expect(at("2027-01-03")).toBe("reserva:2026:3");
  });

  it("names the goal, the parcels and the days", () => {
    const all = everyStory(fixture);
    expect(all.reserva?.id).toBe("reserva:2026:3");
    expect(titles(all.reserva)).toEqual(["A reserva chegou a 3 meses de custo de vida"]);
    expect(titles(all.parcela)).toEqual(["Acabaram as parcelas de Celular da Vila"]);
    expect(rows(all.parcelas)).toMatchObject({ Outras: "1" });
    expect(all.dias?.id).toBe("dias:30");
  });

  it("waits for the bill to close and be on the sheet, and lets it go a week after", () => {
    const r = lastParcel(fixture);
    const [check] = r.bank.checks;
    const but = (over: object) =>
      storiesOf({ ...r, bank: { ...r.bank, checks: [{ ...check, ...over }] } } as never);
    expect(but({})).toHaveLength(1);
    expect(but({ closed: false })).toEqual([]);
    // Not all of it is on the sheet: on its day `disagrees` goes quiet, the gap stays.
    expect(but({ gap: cents(3_000_00) })).toEqual([]);
    expect(but({ sheet: 0 })).toEqual([]);
    expect(storiesOf(on(r, "2026-10-19"))).toHaveLength(1);
    expect(storiesOf(on(r, "2026-10-20"))).toEqual([]);
  });

  it("tells the last parcel only when the bank lists it on that bill", () => {
    const r = lastParcel(fixture);
    const [line] = r.bank.checks[0]?.lines ?? [];
    const card = r.projection.cards.find((c) => c.card.name === "Cartão Azul")?.card;
    if (!line || !card) throw new Error("no bill in the fixture");
    // September's bill has parcel 11, with the store's text cut short, as the bank writes it.
    const before = { ...line, billMonth: "2026-09", installment: 11, description: "CELULAR DA V" };
    const told = (october: BankCardLine) => {
      const total = october.amount;
      const rows = ledger("2026-09-01", 60, 0, {
        "2026-09-12": { saida: cell(250_00, [item(250_00, card.name)]) },
        "2026-10-12": { saida: cell(total, [item(total, card.name)]) },
      });
      const checks = billChecks(
        rows,
        [card],
        [before, october],
        r.projection.today,
        [{ cards: [card.name], billMonth: "2026-10", total }],
        localDate("2026-09-01"),
      );
      expect(checks.map((c) => c.gap)).toContain(0);
      return storiesOf({ ...r, bank: { ...r.bank, checks } } as ProjectionResponse).map(titles);
    };
    expect(told(line)).toEqual([["Acabaram as parcelas de Celular da Vila"]]);
    // The bill closed without it: parcel 12 of 12 is only what parcel 11 says is owed.
    const bakery = { ...line, amount: cents(20_00), description: "PADARIA", installment: null };
    expect(told({ ...bakery, installments: null })).toEqual([]);
  });

  it("leaves out a purchase that is all someone else's", () => {
    const r = lastParcel(fixture);
    const line = r.bank.checks[0]?.lines[0];
    const key = line && ownerKey(line);
    expect(key).toBeTruthy();
    const marked = (share?: number) =>
      storiesOf({
        ...r,
        bank: { ...r.bank, owners: [{ key, person: "Bia", ...(share ? { share } : {}) }] },
      } as unknown as ProjectionResponse);
    expect(marked()).toEqual([]);
    expect(marked(100_00)).toHaveLength(1);
  });
});

describe("one a day, three a month, once each", () => {
  const story = (id: string, kind: Story["kind"] = "parcela"): Story => ({
    id,
    kind,
    label: "",
    name: id,
    tone: "good",
    pages: [],
  });
  const seen = (id: string, day: string, withStory = true): SeenMoment =>
    withStory ? { id, day, story: story(id, id.split(":")[0] as Story["kind"]) } : { id, day };
  const today = localDate("2026-10-12");
  const now = (stories: Story[], s: SeenMoment[], switchOn = true) =>
    pickMoments(stories, s, today, switchOn).now?.id ?? null;

  it("shows the first one not seen", () => {
    const both = [story("parcela:a"), story("dias:30")];
    expect(now(both, [])).toBe("parcela:a");
    expect(now(both, [seen("parcela:a", "2026-10-11")])).toBe("dias:30");
    expect(now(both, [seen("parcela:a", "2026-10-12")])).toBeNull();
    expect(now(both, [], false)).toBeNull();
  });

  it("stops at three a month, but never holds back the month or the year", () => {
    const three = ["01", "02", "03"].map((d) => seen(`parcela:${d}`, `2026-10-${d}`));
    expect(now([story("dias:30")], three)).toBeNull();
    expect(now([story("mes:2026-09", "mes")], three)).toBe("mes:2026-09");
    const before = three.map((s) => ({ ...s, day: s.day.replace("-10-", "-09-") }));
    expect(now([story("dias:30")], before)).toBe("dias:30");
    const free = [seen("mes:2026-09", "2026-10-01"), ...three.slice(1)];
    expect(now([story("dias:30")], free)).toBe("dias:30");
  });

  it("keeps what was opened for a week, newest first, the month apart", () => {
    const { recent } = pickMoments(
      [],
      [
        seen("dias:7", "2026-10-05"),
        seen("parcela:a", "2026-10-06"),
        seen("mes:2026-09", "2026-10-07"),
        seen("dias:30", "2026-10-08"),
      ],
      today,
      true,
    );
    expect(recent.map((s) => s.id)).toEqual(["dias:30", "parcela:a"]);
  });

  it("marks one once, keeps its story as it was, and forgets one that is not there", async () => {
    const db = sqliteD1();
    const r = goal(fixture);
    expect((await momentsFor(db as never, r, true)).now?.id).toBe("reserva:2026:3");
    await markMoment(db as never, r, "dias:7");
    expect((await momentsFor(db as never, r, true)).now?.id).toBe("reserva:2026:3");
    await markMoment(db as never, r, "reserva:2026:3");
    await markMoment(db as never, r, "reserva:2026:3");
    const after = await momentsFor(db as never, r, true);
    expect(after.now).toBeNull();
    expect(after.recent.map((s) => s.id)).toEqual(["reserva:2026:3"]);
    expect(todayView({ ...r, moments: after }, []).moment).toBeNull();
  });

  it("keeps both when two devices mark at once", async () => {
    // On an empty row and over one already there.
    for (const first of [[], ["ano:2025"]]) {
      const db = sqliteD1();
      if (first.length > 0)
        db.sqlite
          .prepare("INSERT INTO setting (key, value) VALUES ('moments', ?)")
          .run(JSON.stringify(first.map((id) => ({ id, day: "2026-01-02" }))));
      await Promise.all([
        markMoment(db as never, goal(fixture), "reserva:2026:3"),
        markMoment(db as never, lastParcel(fixture), storiesOf(lastParcel(fixture))[0]?.id ?? ""),
      ]);
      const row = db.sqlite.prepare("SELECT value FROM setting WHERE key = 'moments'").get();
      const ids = (JSON.parse(String(row?.value)) as SeenMoment[]).map((s) => s.id);
      expect(ids.sort()).toEqual(
        [...first, "reserva:2026:3", storiesOf(lastParcel(fixture))[0]?.id].sort(),
      );
    }
  });
});

describe("what a picture and a screen reader say", () => {
  const all = everyStory(fixture);
  it("puts the page's own record first in the picture", () => {
    const p = all.mes?.pages[0];
    expect(p?.share?.lines[0]).toBe(p?.title);
    expect(p?.share?.lines.length).toBeLessThanOrEqual(4);
  });
  it("never says a month had no entries when only the days were not counted yet", () => {
    const f = all.ano?.pages
      .map((p) => p.figure)
      .find((f) => f?.title === "Dias em dia em cada mês");
    const texts = f?.kind === "bars" ? f.bars.map((b) => b.text) : [];
    expect(texts[0]).toBe("Ainda sem contagem");
    expect(texts).not.toContain("Sem lançamentos");
  });
});

/**
 * Every story as the Android app reads it, for its tests and pictures. UPDATE_CONTRACT=1 rewrites
 * the file after an intended change.
 */
describe("the contract with the Android app", () => {
  it("matches the file its tests read", () => {
    const path = join(import.meta.dirname, "../../android/app/src/test/resources/stories.json");
    const stories = everyStory(fixture);
    if (process.env.UPDATE_CONTRACT) writeFileSync(path, `${JSON.stringify(stories, null, 2)}\n`);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(JSON.parse(JSON.stringify(stories)));
  });
});
