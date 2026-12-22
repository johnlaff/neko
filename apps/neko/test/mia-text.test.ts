import { describe, expect, it } from "vitest";
import { stepsAfter } from "../src/web/mia/store.ts";
import {
  notAsked,
  onlyStem,
  questionKind,
  starters,
  talkGroups,
  VERDICT,
} from "../src/web/mia/text.ts";

// The words themselves are compared with the Android app's in copy.test.ts.
describe("Mia's words", () => {
  it("offers four questions, a purchase always the second, none of them twice", () => {
    for (const topic of ["hoje", "faturas", "mes"] as const) {
      const four = starters(topic);
      expect(four).toHaveLength(4);
      expect(new Set(four).size).toBe(4);
      expect(questionKind(four[1] as string)).toBe("compra");
    }
  });

  it("does not suggest again a question typed another way", () => {
    const left = notAsked(["quanto ainda cabe este mês", "Posso comprar um sofá de R$ 900?"]);
    expect(starters("hoje").filter(left)).toEqual([
      "Como foram meus últimos 6 meses?",
      "Quanto vem nas próximas faturas?",
    ]);
  });

  it("has nothing to send while only a question's start is in the field", () => {
    expect(onlyStem("Posso comprar ")).toBe(true);
    expect(onlyStem("Posso comprar um sofá")).toBe(false);
  });

  it("groups conversations by the last seven days, without an empty group", () => {
    const talks = [{ em: "2026-10-05" }, { em: "2026-09-29" }, { em: "2026-09-28" }];
    const same = (d: string) => d;
    expect(talkGroups(talks, same, "2026-10-05").map((g) => g.talks.length)).toEqual([2, 1]);
    expect(talkGroups(talks.slice(0, 1), same, "2026-10-05")).toHaveLength(1);
    expect(talkGroups([], same, "2026-10-05")).toEqual([]);
  });

  it("has a word for every verdict, so the colour never says it alone", () => {
    expect(Object.values(VERDICT).map((v) => v.word)).toEqual(["Cabe", "Aperta", "Não cabe"]);
  });
});

describe("the steps while she works", () => {
  it("ends the step before when another begins, and never lists one twice", () => {
    const one = stepsAfter([], "Leu as faturas");
    expect(one).toEqual([{ nome: "Leu as faturas", done: false }]);
    const two = stepsAfter(one, "Fez a conta");
    expect(two.map((s) => s.done)).toEqual([true, false]);
    expect(stepsAfter(two, "Fez a conta")).toHaveLength(2);
    // Writing the answer has no step of its own: what she did is done.
    expect(stepsAfter(two, undefined).every((s) => s.done)).toBe(true);
  });
});
