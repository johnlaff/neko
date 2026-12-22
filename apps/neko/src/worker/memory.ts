import type Anthropic from "@anthropic-ai/sdk";
import type { Mia2Lembrancas } from "../shared/types.ts";

/**
 * "O que a Mia lembra" (specs/004-mia): the facts she noted across conversations, read from her
 * memory store at Anthropic, and the owner's hand over them. Deleting one takes its old versions
 * too; nothing of it is kept here.
 */

const STORE = "mia";
/** Where her sandbox mounts the store. */
const MOUNT = `/mnt/memory/${STORE}/`;

export const storeId = async (db: D1Database): Promise<string | null> =>
  (
    await db
      .prepare("SELECT value FROM mia2_setup WHERE key = 'memory_store'")
      .first<{ value: string }>()
  )?.value ?? null;

/** A note as a person reads it: no headings, list marks or bold, one line. */
export const noteText = (content: string): string =>
  content
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .split("\n")
    .filter((l) => !/^\s*#/.test(l))
    .map((l) =>
      l
        .replace(/^\s*(?:[-*•]|\d+\.)\s+/, "")
        .replace(/\*\*|`/g, "")
        .trim(),
    )
    .filter(Boolean)
    .join(" ");

/** What she wrote with a file tool, when it went to her memory: the note and its path there. */
export const notedBy = (
  tool: string,
  input: unknown,
): { texto: string; caminho: string } | null => {
  const i = (input ?? {}) as Record<string, unknown>;
  const path = i.file_path;
  const content = tool === "write" ? i.content : tool === "edit" ? i.new_string : undefined;
  if (typeof path !== "string" || !path.startsWith(MOUNT) || typeof content !== "string")
    return null;
  const texto = noteText(content);
  return texto ? { texto, caminho: `/${path.slice(MOUNT.length)}` } : null;
};

type Memory = { id: string; path: string; content: string; updated_at: string };

const allMemories = async (client: Anthropic, store: string): Promise<Memory[]> => {
  const out: Memory[] = [];
  for await (const m of client.beta.memoryStores.memories.list(store, { view: "full" }))
    if (m.type === "memory")
      out.push({ id: m.id, path: m.path, content: m.content ?? "", updated_at: m.updated_at });
  return out;
};

export const listMemories = async (
  client: Anthropic,
  db: D1Database,
): Promise<Mia2Lembrancas["lembrancas"]> => {
  const store = await storeId(db);
  if (!store) return [];
  return (await allMemories(client, store))
    .map((m) => ({ id: m.id, texto: noteText(m.content), em: m.updated_at }))
    .filter((m) => m.texto)
    .sort((a, b) => b.em.localeCompare(a.em));
};

const isGone = (e: unknown) => (e as { status?: number }).status === 404;

/** Deletes a memory, then empties its old versions, which outlive it. */
const erase = async (client: Anthropic, store: string, id: string) => {
  await client.beta.memoryStores.memories.delete(id, { memory_store_id: store }).catch((e) => {
    if (!isGone(e)) throw e;
  });
  for await (const v of client.beta.memoryStores.memoryVersions.list(store, { memory_id: id }))
    if (!v.redacted_at)
      await client.beta.memoryStores.memoryVersions.redact(v.id, { memory_store_id: store });
};

export const deleteMemory = async (client: Anthropic, db: D1Database, id: string) => {
  const store = await storeId(db);
  if (store) await erase(client, store, id);
};

/**
 * All of them: the store itself goes, with every version, and her next conversation starts a new
 * one. The conversations that held it cannot go on (mia2.ts).
 */
export const deleteAllMemories = async (client: Anthropic, db: D1Database) => {
  const store = await storeId(db);
  if (!store) return;
  await client.beta.memoryStores.delete(store).catch((e) => {
    if (!isGone(e)) throw e;
  });
  await db.batch([
    db.prepare("DELETE FROM mia2_setup WHERE key = 'memory_store'"),
    db.prepare("UPDATE mia2_session SET memory_store = ? WHERE memory_store IS NULL").bind(store),
  ]);
};

/**
 * Desfazer under "Anotei": the note goes back to how it was before, or away when it was new. Says
 * false when it already changed since, which the owner then sees in the list.
 */
export const undoNote = async (
  client: Anthropic,
  db: D1Database,
  note: { readonly texto: string; readonly caminho: string },
): Promise<boolean> => {
  const store = await storeId(db);
  if (!store) return true;
  const memory = (await allMemories(client, store)).find((m) => m.path === note.caminho);
  if (!memory) return true;
  if (!noteText(memory.content).includes(note.texto)) return false;
  const versions = [];
  for await (const v of client.beta.memoryStores.memoryVersions.list(store, {
    memory_id: memory.id,
    view: "full",
  })) {
    versions.push(v);
    if (versions.length === 2) break;
  }
  const before = versions[1]?.content;
  if (!before) {
    await erase(client, store, memory.id);
    return true;
  }
  await client.beta.memoryStores.memories.update(memory.id, {
    memory_store_id: store,
    content: before,
  });
  const noted = versions[0];
  if (noted)
    await client.beta.memoryStores.memoryVersions.redact(noted.id, { memory_store_id: store });
  return true;
};
