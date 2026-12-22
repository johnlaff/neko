import { type Cents, cents, isForecastItem, type NoteItem, normalizeName } from "@neko/engine";
import {
  checkCell,
  checkEconomia,
  type EditOp,
  type EditPlan,
  editedCell,
  formulaTerm,
  planCellEdit,
  sectionOf,
} from "./edit.ts";
import type { ApiCell } from "./grid.ts";
import { parseNote } from "./note.ts";

/**
 * Takes one launch out of a cell the owner went on writing in (specs/005-lancamentos): only the
 * lines Neko put there move, and only while each of them is still whole. Pure, like the edits.
 */

/** The same line by its whole name: "Café #viagem" and "Café #trabalho" are two purchases. */
const sameLine = (a: NoteItem, b: NoteItem) =>
  a.section === b.section && a.description === b.description;

/** About the same thing, whatever the tags and the case: "Luz" and "luz (casa)". */
const alike = (a: NoteItem, b: NoteItem) =>
  a.section === b.section && normalizeName(a.description) === normalizeName(b.description);

/** The lines of `xs` that `ys` does not have, one for one. */
const without = (xs: readonly NoteItem[], ys: readonly NoteItem[]): NoteItem[] => {
  const left = [...ys];
  return xs.filter((x) => {
    const at = left.findIndex((y) => sameLine(x, y) && x.amount === y.amount);
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
};

/** What a launch did to a cell's note: the lines it added and the ones it took away. */
export const noteChange = (
  before: string,
  after: string,
): { readonly added: readonly NoteItem[]; readonly removed: readonly NoteItem[] } => {
  const was = parseNote(before).items;
  const now = parseNote(after).items;
  return { added: without(now, was), removed: without(was, now) };
};

/**
 * The cell as it is now without what a launch did to it, from the note before and after that
 * launch: a line it added goes, one it changed gets its old value back, one it took away returns.
 * The Diário previsto returns only to a day left with nothing. A line it took away that is back
 * already stays as it is. Refuses when a line it added is not there, whole, any more, or when one
 * like the line it took away was written since: putting it back could count it twice.
 */
export const planCellUndo = (
  cell: ApiCell | undefined,
  beforeNote: string,
  afterNote: string,
): EditPlan => {
  const check = checkCell(cell);
  if (!check.ok) return check;
  const { added, removed } = noteChange(beforeNote, afterNote);
  const lost = [...removed];
  const ops: EditOp[] = added.map((line) => {
    const at = lost.findIndex((old) => sameLine(old, line));
    const [old] = at < 0 ? [] : lost.splice(at, 1);
    return {
      section: line.section,
      description: line.description,
      target: "line",
      was: line.amount,
      amount: old?.amount ?? cents(0),
      exact: true,
    };
  });
  const since = noteChange(afterNote, cell?.note ?? "").added;
  let now = cell;
  let plan: EditPlan = {
    ok: true,
    formula:
      cell?.userEnteredValue?.formulaValue ??
      (check.total === 0 ? "" : `=SUM(${formulaTerm(check.total)})`),
    note: cell?.note ?? "",
    before: check.total,
    after: check.total,
  };
  const apply = (op: EditOp) => {
    if (!plan.ok) return;
    const next = planCellEdit(now, op);
    if (next.ok) now = editedCell(next);
    plan = next;
  };
  for (const op of ops) apply(op);
  for (const line of lost) {
    // A launch only ever takes away lines worth something, under a header Neko knows.
    const section = line.section === null ? null : sectionOf(line.section);
    if (section === undefined) return { ok: false, reason: "a linha tem um título desconhecido" };
    if (isForecastItem(line) && parseNote(now?.note).items.length > 0) continue;
    const back = since.filter((x) => alike(x, line));
    if (back.some((x) => sameLine(x, line) && x.amount === line.amount)) continue;
    if (back.length > 0) return { ok: false, reason: `a linha ${line.description} já voltou` };
    apply({ section, description: line.description, target: "line", amount: line.amount });
  }
  return plan.ok ? { ...plan, before: check.total } : plan;
};

/**
 * The month's Economia without the term a launch put at the end of it: `after` is the formula that
 * launch wrote, and what the owner added since goes on from it.
 */
export const planEconomiaUndo = (
  cell: ApiCell | undefined,
  op: { readonly amount: Cents; readonly column: "entrada" | "saida" | "diario" },
  after: string,
): EditPlan => {
  const check = checkEconomia(cell);
  if (!check.ok) return check;
  const changed = { ok: false, reason: "a conta mudou" } as const;
  const now = cell?.userEnteredValue?.formulaValue?.trim() ?? "";
  const rest = now.slice(after.length);
  if (!now.startsWith(after) || !/^\s*([-+]|$)/.test(rest)) return changed;
  const sign = op.column === "entrada" ? "-" : "+";
  const term = `${sign}${formulaTerm(op.amount)}`;
  // The first term of the month has no plus sign: `=500`.
  const first = after === `=${term.replace("+", "")}`;
  if (!first && !after.endsWith(term)) return changed;
  const kept = first ? "=" : after.slice(0, -term.length);
  const formula = kept === "=" ? `=${rest.trim().replace(/^\+\s*/, "")}` : `${kept}${rest}`;
  const total = check.total - (sign === "-" ? -op.amount : op.amount);
  return {
    ok: true,
    formula: formula === "=" ? "" : formula,
    note: cell?.note ?? "",
    before: check.total as Cents,
    after: total as Cents,
  };
};
