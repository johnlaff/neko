import { type CanSpend, cents, type DayCounts, localDate, type Reserve } from "@neko/engine";
import { storiesOf } from "../src/shared/stories.ts";
import type { ProjectionResponse, Story } from "../src/shared/types.ts";

/**
 * The invented fixture on the days each moment happens (specs/009-momentos), for the unit tests,
 * the e2e and the Android app's pictures: one place, so all of them draw the same stories.
 */

const days = (over: Partial<DayCounts> = {}): DayCounts => ({
  total: 30,
  since: localDate("2026-08-20"),
  months: { "2026-08": 9, "2026-09": 24, "2026-10": 5 },
  best: 12,
  mark: null,
  ...over,
});

const ceiling = (over: Partial<CanSpend>): Partial<CanSpend> => ({
  mode: "cards",
  budget: cents(5_000_00),
  budgetSource: "configured",
  accumulated: cents(1_340_00),
  left: cents(3_660_00),
  usedPercent: 26,
  overBy: cents(0),
  ...over,
});

/** The 1st of a month with a ceiling, a bank and a month of September to close. */
export const turning = (r: ProjectionResponse): ProjectionResponse => ({
  ...r,
  projection: {
    ...r.projection,
    canSpend: r.projection.canSpend && { ...r.projection.canSpend, ...ceiling({}) },
  },
  days: days(),
  facts: {
    spend: { month: "2026-09", bills: cents(4_512_30), pix: cents(275_30) },
    kept: [],
  },
});

/** The same, with 24% of September's income kept: inside the method's range. */
export const inRange = (r: ProjectionResponse): ProjectionResponse => {
  const t = turning(r);
  return {
    ...t,
    projection: {
      ...t.projection,
      months: t.projection.months.map((m) =>
        m.year === 2026 && m.month === 9
          ? { ...m, saved: cents(1_800_00), savedShare: 24, endSheet: cents(1_000_00) }
          : m,
      ),
    },
  };
};

/** The first day of the year after. */
export const newYear = (r: ProjectionResponse): ProjectionResponse => {
  const t = turning(r);
  return {
    ...t,
    projection: { ...t.projection, today: localDate("2027-01-01") },
    facts: { spend: null, kept: [] },
    days: days({
      total: 118,
      since: localDate("2026-08-20"),
      months: { "2026-08": 9, "2026-09": 24, "2026-10": 29, "2026-11": 26, "2026-12": 30 },
      best: 41,
    }),
  };
};

const later = (r: ProjectionResponse): ProjectionResponse => ({
  ...r,
  projection: { ...r.projection, today: localDate("2026-10-12") },
});

const reserve: Reserve = {
  cost: cents(6_000_00),
  costMonths: 3,
  min: cents(36_000_00),
  max: cents(72_000_00),
  kept: cents(18_600_00),
  coveredTenths: 31,
};

/** What was just kept takes the reserve past three months of the cost of living. */
export const goal = (r: ProjectionResponse): ProjectionResponse => ({
  ...later(r),
  projection: { ...later(r).projection, reserve },
  facts: { spend: null, kept: [{ date: localDate("2026-10-12"), amount: cents(800_00) }] },
});

/** A closed bill, on the sheet, with the last parcel of a phone. */
export const lastParcel = (r: ProjectionResponse, stores = ["CELULAR DA VILA"]) => {
  const t = later(r);
  const due = localDate("2026-10-12");
  return {
    ...t,
    bank: t.bank && {
      ...t.bank,
      owners: [],
      checks: [
        {
          card: "Cartão Azul",
          due,
          bank: cents(3_100_00),
          parcels: cents(250_00),
          sheet: cents(3_100_00),
          gap: cents(0),
          closed: true,
          disagrees: false,
          lines: stores.map((description, i) => ({
            card: "Cartão Azul",
            amount: cents(250_00 + i * 10_00),
            billMonth: "2026-10",
            description,
            installment: 12 - i,
            installments: 12 - i,
            date: localDate("2025-10-15"),
          })),
        },
      ],
    },
  } satisfies ProjectionResponse;
};

/** The thirtieth day with the sheet in order. */
export const thirtyDays = (r: ProjectionResponse): ProjectionResponse => ({
  ...later(r),
  days: days({
    since: localDate("2026-08-28"),
    months: { "2026-08": 2, "2026-09": 21, "2026-10": 7 },
    mark: { days: 30, date: localDate("2026-10-12") },
  }),
});

/** Every kind of story, named as its picture is. */
export const everyStory = (r: ProjectionResponse): Record<string, Story> => {
  const first = (x: ProjectionResponse) => {
    const [story] = storiesOf(x);
    if (!story) throw new Error("the fixture has no story for that day");
    return story;
  };
  return {
    mes: first(turning(r)),
    economia: first(inRange(r)),
    ano: first(newYear(r)),
    reserva: first(goal(r)),
    parcela: first(lastParcel(r)),
    parcelas: first(lastParcel(r, ["CELULAR DA VILA", "SOFA CLARO", "CURSO DE FOTO", "TENIS"])),
    dias: first(thirtyDays(r)),
  };
};
