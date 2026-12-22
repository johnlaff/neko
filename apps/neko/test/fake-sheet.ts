import type { Placement } from "@neko/engine";
import { type ApiCell, SHEET_MAP } from "@neko/sheet-reader";
import { locate, type SheetsApi } from "../src/worker/writer.ts";

type Entered = NonNullable<ApiCell["userEnteredValue"]>;
interface FakeCell {
  value: Entered;
  note: string;
}

/** `=SUM(1200+150,5)` or `=500-300` in the sheet's dialect, evaluated like Sheets would. */
const evaluate = (v: Entered): number => {
  if (v.numberValue !== undefined) return v.numberValue;
  const f = v.formulaValue ?? "";
  const inner = /^=SUM\((.*)\)$/s.exec(f)?.[1] ?? f.slice(1);
  return [...inner.matchAll(/([-+]?)\s*([\d,]+)/g)].reduce(
    (a, [, sign, n]) => a + (sign === "-" ? -1 : 1) * Number((n ?? "").replace(",", ".")),
    0,
  );
};

/** The Economia tab's sheetId in the fake; year tabs use their year. */
export const ECONOMIA = 9;
/** Its 2026 block: year in column G of row 4, Economia in column I, jan on row 5. */
const economiaGrid = (cellAt: (row: number, col: number) => ApiCell): ApiCell[][] => {
  const t = (s: string): ApiCell => ({ effectiveValue: { stringValue: s } });
  const months = "jan fev mar abr mai jun jul ago set out nov dez".split(" ");
  return Array.from({ length: 20 }, (_, row) =>
    Array.from({ length: 11 }, (_, col) => {
      if (row === 3 && col === 6) return { effectiveValue: { numberValue: 2026 } };
      if (row === 3 && col === 7) return t("Entradas");
      if (row === 3 && col === 8) return t("Economia");
      if (row >= 4 && row < 16 && col === 6) return t(months[row - 4] ?? "");
      return cellAt(row, col);
    }),
  );
};

/**
 * A year tab in memory: Data holds the day, Saldo carries like the sheet's (1000, then each day's
 * Entrada − Saída − Diário, month after month), and hooks let a test break the sheet on purpose.
 */
export const fakeSheet = () => {
  const cells = new Map<string, FakeCell>();
  const key = (tab: string, row: number, col: number) => `${tab}:${row}:${col}`;
  const writes: string[] = [];
  const batches: number[] = [];
  const hooks = {
    failWrite: (_k: string): string | null => null,
    mangle: (_k: string, c: FakeCell): FakeCell => c,
  };
  const at = (tab: string, row: number, col: number): ApiCell => {
    const offset = tab === String(ECONOMIA) ? -1 : col % SHEET_MAP.blockWidth;
    if (offset === SHEET_MAP.offsets.data)
      return { effectiveValue: { numberValue: row - SHEET_MAP.firstDayRow + 1 } };
    if (offset === SHEET_MAP.offsets.saldo) {
      const v = (r: number, c: number) => evaluate(cells.get(key(tab, r, c))?.value ?? {});
      const { entrada, saida, diario } = SHEET_MAP.offsets;
      // Like the sheet's first day ('2026'!BS33 + …), a year starts from the year before's Saldo.
      let saldo = 1000;
      for (const [k, c] of cells) {
        const [t = "", , c2 = ""] = k.split(":");
        if (t === String(ECONOMIA) || Number(t) >= Number(tab)) continue;
        const o = Number(c2) % SHEET_MAP.blockWidth;
        const sign = o === entrada ? 1 : o === saida || o === diario ? -1 : 0;
        saldo += sign * evaluate(c.value);
      }
      for (let block = 0; block <= col - offset; block += SHEET_MAP.blockWidth)
        for (let r = SHEET_MAP.firstDayRow; r <= (block === col - offset ? row : 32); r++)
          saldo += v(r, block + entrada) - v(r, block + saida) - v(r, block + diario);
      return { effectiveValue: { numberValue: Math.round(saldo * 100) / 100 } };
    }
    const c = cells.get(key(tab, row, col));
    if (!c) return {};
    const out: ApiCell = Object.keys(c.value).length > 0 ? { userEnteredValue: c.value } : {};
    if (c.value.formulaValue !== undefined || c.value.numberValue !== undefined)
      out.effectiveValue = { numberValue: evaluate(c.value) };
    if (c.note !== "") out.note = c.note;
    return out;
  };
  const api: SheetsApi = {
    async readEconomia() {
      return { sheetId: ECONOMIA, rows: economiaGrid((r, c) => at(String(ECONOMIA), r, c)) };
    },
    async readRow(tab, row, firstCol) {
      return {
        sheetId: Number(tab),
        cells: [0, 1, 2, 3, 4].map((i) => at(tab, row, firstCol + i)),
      };
    },
    async writeCell(sheetId, row, col, value, note) {
      const k = key(String(sheetId), row, col);
      const fail = hooks.failWrite(k);
      if (fail) throw new Error(fail);
      writes.push(k);
      cells.set(k, hooks.mangle(k, { value, note }));
    },
    async readDays(tab) {
      return {
        sheetId: Number(tab),
        rows: Array.from({ length: 31 }, (_, r) =>
          Array.from({ length: 72 }, (_, c) => at(tab, SHEET_MAP.firstDayRow + r, c)),
        ),
      };
    },
    async writeCells(list) {
      const fail = list
        .map((c) => hooks.failWrite(key(String(c.sheetId), c.row, c.col)))
        .find(Boolean);
      if (fail) throw new Error(fail);
      batches.push(list.length);
      for (const c of list) {
        const k = key(String(c.sheetId), c.row, c.col);
        writes.push(k);
        cells.set(k, hooks.mangle(k, { value: c.value, note: c.note }));
      }
    },
  };
  const set = (p: Pick<Placement, "date" | "column">, value: Entered, note: string) => {
    const l = locate(p);
    cells.set(key(l.tab, l.row, l.col), { value, note });
  };
  const get = (p: Pick<Placement, "date" | "column">) => {
    const l = locate(p);
    return at(l.tab, l.row, l.col);
  };
  return {
    api,
    set,
    get,
    writes,
    batches,
    hooks,
    key: (p: Pick<Placement, "date" | "column">) => {
      const l = locate(p);
      return key(l.tab, l.row, l.col);
    },
  };
};
