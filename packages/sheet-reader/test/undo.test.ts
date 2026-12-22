import { cents } from "@neko/engine";
import { describe, expect, it } from "vitest";
import {
  type ApiCell,
  type EditOp,
  noteChange,
  planCellEdit,
  planCellUndo,
  planEconomiaEdit,
  planEconomiaUndo,
} from "../src/index.ts";

const sum = (formula: string, value: number, note: string): ApiCell => ({
  userEnteredValue: { formulaValue: formula },
  effectiveValue: { numberValue: value },
  note,
});

/** The cell an edit leaves, as the sheet would hand it back. */
const edited = (cell: ApiCell | undefined, op: EditOp): ApiCell => {
  const p = planCellEdit(cell, op);
  if (!p.ok) throw new Error(p.reason);
  return p.formula === "" ? { note: p.note } : sum(p.formula, p.after / 100, p.note);
};
const line = (amount: number, description: string, over: Partial<EditOp> = {}): EditOp => ({
  amount: cents(amount),
  description,
  section: null,
  target: "line",
  ...over,
});
const note = (cell: ApiCell | undefined) => cell?.note ?? "";

describe("planCellUndo: takes back only what Neko put in the cell", () => {
  it("removes its own line and leaves the ones written after", () => {
    const before = sum("=SUM(20)", 20, "R$ 20,00 - Café");
    const after = edited(before, line(4250, "Feira"));
    const now = edited(after, line(1000, "Padaria"));
    expect(planCellUndo(now, note(before), note(after))).toEqual({
      ok: true,
      formula: "=SUM(20+10)",
      note: "R$ 20,00 - Café\nR$ 10,00 - Padaria",
      before: 7250,
      after: 3000,
    });
  });

  it("gives a changed line its old value back", () => {
    const before = sum("=SUM(300+50)", 350, "CARTÕES\nR$ 300,00 - Visa\nR$ 50,00 - Master");
    const after = edited(
      before,
      line(35000, "Visa", { target: "card", section: "cartoes", was: cents(30000) }),
    );
    const now = edited(
      after,
      line(6000, "Master", { target: "card", section: "cartoes", was: cents(5000) }),
    );
    expect(planCellUndo(now, note(before), note(after))).toMatchObject({
      ok: true,
      formula: "=SUM(300+60)",
      note: "CARTÕES\nR$ 300,00 - Visa\nR$ 60,00 - Master",
    });
  });

  it("puts back a line Neko took away, in its own section", () => {
    const before = sum("=SUM(100+30)", 130, "CONTAS\nR$ 100,00 - Luz\nR$ 30,00 - Água");
    const after = edited(before, line(0, "Luz", { section: "contas", was: cents(10000) }));
    const now = edited(after, line(500, "Gás", { section: "contas" }));
    expect(planCellUndo(now, note(before), note(after))).toMatchObject({
      ok: true,
      note: "CONTAS\nR$ 30,00 - Água\nR$ 5,00 - Gás\nR$ 100,00 - Luz",
      after: 13500,
    });
  });

  it("brings the Diário previsto back only to a day left with nothing", () => {
    const before = sum("=SUM(100)", 100, "R$ 100,00 - Previsto");
    const after = edited(before, line(4250, "Feira", { dropForecast: true }));
    const more = edited(after, line(1000, "Padaria"));
    expect(planCellUndo(more, note(before), note(after))).toMatchObject({
      ok: true,
      note: "R$ 10,00 - Padaria",
    });
    // The owner only reworded a blank line: the day goes back to its forecast.
    expect(
      planCellUndo({ ...after, note: `${note(after)}\n` }, note(before), note(after)),
    ).toMatchObject({ ok: true, note: "R$ 100,00 - Previsto", after: 10000 });
  });

  it("refuses once the launched line is not whole any more, or the cell is not understood", () => {
    const before = sum("=SUM(20)", 20, "R$ 20,00 - Café");
    const after = edited(before, line(4250, "Feira"));
    const smaller = sum("=SUM(20+40)", 60, "R$ 20,00 - Café\nR$ 40,00 - Feira");
    expect(planCellUndo(smaller, note(before), note(after)).ok).toBe(false);
    const text = { ...after, note: `${note(after)}\nR$ dez - Bar` };
    expect(planCellUndo(text, note(before), note(after)).ok).toBe(false);
  });

  it("leaves a line it took away alone once it is back, and refuses when one like it came", () => {
    const before = sum("=SUM(100+30)", 130, "CONTAS\nR$ 100,00 - Luz\nR$ 30,00 - Água");
    const after = edited(before, line(0, "Luz", { section: "contas", was: cents(10000) }));
    const again = edited(after, line(10000, "Luz", { section: "contas" }));
    expect(planCellUndo(again, note(before), note(after))).toMatchObject({
      ok: true,
      note: "CONTAS\nR$ 30,00 - Água\nR$ 100,00 - Luz",
      after: 13000,
    });
    const other = edited(after, line(11000, "Luz", { section: "contas" }));
    expect(planCellUndo(other, note(before), note(after)).ok).toBe(false);
  });

  it("takes the purchase it launched, not another with the same value under other tags", () => {
    const after = edited(undefined, line(1000, "Café #viagem"));
    const now = edited(after, line(1000, "Café #trabalho"));
    expect(planCellUndo(now, "", note(after))).toMatchObject({
      ok: true,
      note: "R$ 10,00 - Café #trabalho",
      after: 1000,
    });
  });

  it("names the lines a launch added and took away, by section, name and value", () => {
    expect(
      noteChange(
        "R$ 100,00 - Previsto\nR$ 5,00 - Bala",
        "R$ 5,00 - Bala\nR$ 5,00 - bala\nR$ 42,50 - Feira",
      ),
    ).toEqual({
      added: [
        { amount: 500, description: "bala", section: null },
        { amount: 4250, description: "Feira", section: null },
      ],
      removed: [{ amount: 10000, description: "Previsto", section: null }],
    });
  });
});

describe("planEconomiaUndo", () => {
  const fx = (f: string, n: number): ApiCell => ({
    userEnteredValue: { formulaValue: f },
    effectiveValue: { numberValue: n },
  });
  const put = (cell: ApiCell | undefined, amount: number, column: "saida" | "entrada") => {
    const p = planEconomiaEdit(cell, { amount: cents(amount), column });
    if (!p.ok) throw new Error(p.reason);
    return p.formula;
  };

  it("takes its own term out and keeps what came after it", () => {
    const op = { amount: cents(50000), column: "saida" } as const;
    expect(planEconomiaUndo(fx("=500+300", 800), op, put(undefined, 50000, "saida"))).toMatchObject(
      { ok: true, formula: "=300", after: 30000 },
    );
    expect(planEconomiaUndo(fx("=500-300", 200), op, "=500")).toMatchObject({
      ok: true,
      formula: "=-300",
      after: -30000,
    });
    const resgate = { amount: cents(30000), column: "entrada" } as const;
    expect(
      planEconomiaUndo(fx("=500-300+20", 220), resgate, put(fx("=500", 500), 30000, "entrada")),
    ).toMatchObject({ ok: true, formula: "=500+20", after: 52000 });
  });

  it("refuses when the formula does not go on from the one it wrote", () => {
    const op = { amount: cents(5000), column: "saida" } as const;
    expect(planEconomiaUndo(fx("=500", 500), op, "=50").ok).toBe(false);
    expect(planEconomiaUndo(fx("=40+10", 50), op, "=50").ok).toBe(false);
  });
});
