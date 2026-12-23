import type { CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";

/** What Mia's tools answer with (mcp.ts and mcp-screens.ts): reais, plain words and months. */

export const reais = (c: number) => c / 100;

export const answer = (out: unknown): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(out) }],
});
export const refuse = (text: string): CallToolResult => ({
  content: [{ type: "text", text }],
  isError: true,
});

export const Month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .describe("Mês no formato AAAA-MM.");

/** A store's name as anyone types it: no accents, no capitals. */
export const folded = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
