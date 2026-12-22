import { z } from "zod";

/**
 * Two switches of Mia's own, each in its own row so one never overwrites the other: "Antes de
 * conversar com a Mia" was read, and "Lembrar entre conversas". Apart from the settings of Ajustes,
 * which recompute the sheet when they change.
 */
export interface MiaPrefs {
  readonly sobre: boolean;
  readonly memoria: boolean;
}

export const MiaPrefsBody = z
  .object({ sobre: z.literal(true), memoria: z.boolean() })
  .partial()
  .strict();

const KEYS = { sobre: "mia_sobre", memoria: "mia_memoria" } as const;

export const loadPrefs = async (db: D1Database): Promise<MiaPrefs> => {
  const rows = await db
    .prepare("SELECT key, value FROM setting WHERE key IN (?, ?)")
    .bind(KEYS.sobre, KEYS.memoria)
    .all<{ key: string; value: string }>();
  const at = new Map(rows.results.map((r) => [r.key, r.value]));
  return { sobre: at.get(KEYS.sobre) === "true", memoria: at.get(KEYS.memoria) !== "false" };
};

export const savePrefs = async (db: D1Database, body: z.infer<typeof MiaPrefsBody>) => {
  for (const [name, value] of Object.entries(body))
    await db
      .prepare(
        "INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')",
      )
      .bind(KEYS[name as keyof typeof KEYS], String(value))
      .run();
};
