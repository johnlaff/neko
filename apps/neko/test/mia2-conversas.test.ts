import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { localDate } from "@neko/engine";
import { describe, expect, it } from "vitest";
import { ANSWERS, MEMORIES, ROUTINE, TALKS } from "../e2e/mia.ts";
import { clip } from "../src/shared/note.ts";
import type { Mia2Conversas, Mia2Line, Mia2Turno } from "../src/shared/types.ts";
import {
  deleteAllConversations,
  deleteConversation,
  listConversations,
  loadConversation,
  loadParts,
  saveRating,
} from "../src/worker/conversations.ts";
import {
  deleteAllMemories,
  deleteMemory,
  listMemories,
  notedBy,
  undoNote,
} from "../src/worker/memory.ts";
import { spentThisMonth } from "../src/worker/mia.ts";
import { CHART_TOOL, ensureSetup, PAYMENT_TOOL } from "../src/worker/mia2.ts";
import { loadPrefs, savePrefs } from "../src/worker/prefs.ts";
import { runRoutine, saveRoutine } from "../src/worker/routines.ts";
import { type Read, sourcesOf } from "../src/worker/sources.ts";
import { secondsOf, speak, spokenText, VOICE_CAP, VoiceCap } from "../src/worker/voice.ts";
import { sqliteD1 } from "./d1.ts";
import {
  type Ev,
  fakeApi,
  idle,
  KNOWN,
  message,
  SETUP,
  SITE,
  TODAY,
  toolResult,
  toolUse,
  turn,
} from "./fake-mia.ts";

const d1 = (db: ReturnType<typeof sqliteD1>) => db as unknown as D1Database;
const SESSION = "sesn_0000000001";
const end = idle("end_turn");
const kinds = (lines: readonly Mia2Line[]) =>
  lines.filter((l) => l.t !== "status" && l.t !== "parcial").map((l) => l.t);

/** The Android tests read these files too. UPDATE_CONTRACT=1 rewrites them. */
const contract = (name: string, text: string) => {
  const path = join(import.meta.dirname, "../../android/app/src/test/resources", name);
  if (process.env.UPDATE_CONTRACT) writeFileSync(path, text);
  expect(readFileSync(path, "utf8")).toBe(text);
};

describe("mia2 conversations", () => {
  it("keep each answer as the phone showed it, under a short name", async () => {
    const db = sqliteD1();
    const booked: string[] = [];
    const api = fakeApi({
      title: "Faturas de dezembro.",
      streams: [
        [
          toolUse("u1", "faturas", {}),
          toolResult("u1", { cartoes: [{ cartao: "Azul" }, { cartao: "Verde" }], total: 900 }),
          message("m1", "Vêm **R$ 900,00** nas faturas.\n- Azul"),
          end,
        ],
        [message("m2", "Nada muda."), end],
      ],
    });
    const record = async (model: string) => {
      booked.push(model);
    };
    await turn(api, db, { pergunta: "Quanto vem?" }, 0, { record } as never);
    await turn(api, db, { pergunta: "E se nada mudar?", sessao: SESSION });
    // The name is made once, by the small model, and booked like the rest.
    expect(booked).toEqual(["claude-haiku-5-5"]);
    expect(await listConversations(d1(db))).toEqual({
      conversas: [
        {
          id: SESSION,
          titulo: "Faturas de dezembro",
          linha: "Vêm R$ 900,00 nas faturas.",
          em: "2026-11-12T15:00:00.000Z",
          tipo: null,
          tom: null,
        },
      ],
      antigas: 0,
    });
    const found = await loadConversation(d1(db), SESSION, false);
    expect(found?.turnos.map((t) => [t.n, t.pergunta, t.partes.length, t.fim])).toEqual([
      [1, "Quanto vem?", 1, null],
      [2, "E se nada mudar?", 1, null],
    ]);
    expect(found?.turnos[0]?.fontes).toEqual([
      {
        nome: "Faturas",
        detalhe: "Azul e Verde",
        de: "planilha",
        lida: "2026-11-12T09:00:00Z",
      },
    ]);
  });

  it("are called by their question when the name fails or carries money or points", async () => {
    for (const title of ["Compra de R$ 600", "Saldo de 48.250 pontos", "Livelo com 48.250"]) {
      const db = sqliteD1();
      const api = fakeApi({ title, streams: [[message("m1", "Cabe."), end]] });
      await turn(api, db, { pergunta: "Posso comprar a cadeira?" });
      expect((await listConversations(d1(db))).conversas[0]?.titulo).toBe(
        "Posso comprar a cadeira?",
      );
    }
  });

  it("cut a long line before a number that would lose its word, so it can still be hidden", () => {
    for (const max of [60, 160])
      for (const tail of ["48.250 pontos", "12,5 mil pontos"])
        for (let k = 1; k <= tail.length + 1; k++)
          expect(clip(`${"a".repeat(max - k)} ${tail} e mais`, max)).toMatch(/^a+(?: \D+)?…$/);
    expect(clip(`${"a".repeat(50)} R$ 1.234,56 no dia`, 60)).toBe(`${"a".repeat(50)} R$ 1.234…`);
  });

  it("put an answer asked again in the place of the one that failed or was stopped", async () => {
    const db = sqliteD1();
    const api = fakeApi({
      streams: [
        [message("m1", "Vou ver"), idle("retries_exhausted")],
        [message("m2", "São **três** contas."), end],
        [{ type: "user.interrupt", id: "i1" }, message("m3", "Hum"), end],
        [message("m4", "Uma."), end],
      ],
    });
    const first = await turn(api, db, { pergunta: "Quantas contas?" });
    expect(first.at(-1)).toEqual({ t: "erro", motivo: "falha" });
    const ask = (pergunta: string) => turn(api, db, { pergunta, sessao: SESSION });
    expect((await ask("Quantas contas?")).at(-1)).toEqual({ t: "fim", turno: 1 });
    expect((await ask("E ontem?")).at(-1)).toEqual({ t: "fim", turno: 2 });
    expect((await ask("Outra coisa?")).at(-1)).toEqual({ t: "fim", turno: 3 });
    const kept = await loadConversation(d1(db), SESSION, false);
    expect(kept?.turnos.map((t) => [t.n, t.pergunta, t.fim])).toEqual([
      [1, "Quantas contas?", null],
      [2, "E ontem?", "parou"],
      [3, "Outra coisa?", null],
    ]);
  });

  it("hold her routines too, and nothing of one that failed", async () => {
    const run = async (streams: Ev[][]) => {
      const db = sqliteD1();
      await runRoutine({
        ...KNOWN,
        client: fakeApi({ streams }).client,
        db: d1(db),
        today: localDate("2026-11-01"),
        now: () => new Date("2026-11-01T09:05:00Z"),
        setup: SETUP,
        tom: "neg",
        notify: async () => undefined,
      });
      return listConversations(d1(db));
    };
    expect(await run([[message("m1", "Outubro fechou no vermelho."), end]])).toMatchObject({
      conversas: [{ titulo: "Fechamento de outubro", tipo: "mes", tom: "neg" }],
    });
    expect((await run([[idle("retries_exhausted")]])).conversas).toEqual([]);
  });

  it("are deleted at Anthropic first, then here with their marks, voice and routine card", async () => {
    const db = sqliteD1();
    let refuse = true;
    const api = fakeApi({
      streams: [[message("m1", "Oi."), end]],
      answer: (method, path) => {
        if (method !== "DELETE" || path !== `/v1/sessions/${SESSION}`) return undefined;
        return refuse
          ? Response.json({ type: "error", error: { type: "api_error" } }, { status: 500 })
          : { id: SESSION, type: "session_deleted" };
      },
    });
    await turn(api, db, { pergunta: "Oi" });
    await saveRating(d1(db), { sessao: SESSION, n: 1, boa: true }, "2026-11-12T15:00:00Z");
    await saveRoutine(d1(db), {
      id: "semana:2026-11-08",
      tipo: "semana",
      titulo: "Semana",
      dia: "2026-11-08",
      sessao: SESSION,
      partes: [],
    });
    // What Anthropic refused to delete is not said to be gone.
    await expect(deleteConversation(api.client, d1(db), SESSION)).rejects.toThrow();
    expect((await listConversations(d1(db))).conversas).toHaveLength(1);
    refuse = false;
    expect(await deleteConversation(api.client, d1(db), SESSION)).toBe(true);
    for (const t of ["mia2_session", "mia2_turn", "mia2_rating"])
      expect(await d1(db).prepare(`SELECT COUNT(*) AS n FROM ${t}`).first()).toEqual({ n: 0 });
    expect(
      await d1(db).prepare("SELECT 1 AS ok FROM setting WHERE key = 'mia_rotina'").first(),
    ).toBeNull();
    // Someone else's id reaches nobody.
    const before = api.sent.length;
    expect(await deleteConversation(api.client, d1(db), "sesn_other0000")).toBe(false);
    expect(api.sent).toHaveLength(before);
  });

  it("take one already gone from Anthropic, or still answering, as deleted", async () => {
    const db = sqliteD1();
    const add = (id: string) =>
      d1(db)
        .prepare("INSERT INTO mia2_session (id, started_at, last_at) VALUES (?, '1', '1')")
        .bind(id)
        .run();
    await add("sesn_gone00000");
    await add("sesn_busy00000");
    let interrupted = false;
    const api = fakeApi({
      answer: (method, path) => {
        if (method !== "DELETE" || path !== "/v1/sessions/sesn_busy00000") return undefined;
        if (interrupted) return { id: "x" };
        interrupted = true;
        return Response.json({ type: "error", error: {} }, { status: 409 });
      },
    });
    // Sessions from before their words were kept are counted, and go with the rest.
    expect((await listConversations(d1(db))).antigas).toBe(2);
    expect(await deleteAllConversations(api.client, d1(db))).toEqual({ restam: 0 });
    expect(api.posted("sesn_busy00000/events")[0]?.body).toEqual({
      events: [{ type: "user.interrupt" }],
    });
  });

  it("keep a mark on an answer that is there, and take it back", async () => {
    const db = sqliteD1();
    const api = fakeApi({ streams: [[message("m1", "Oi."), end]] });
    await turn(api, db, { pergunta: "Oi" });
    const rate = (boa: boolean | null, motivo?: "longa") =>
      saveRating(d1(db), { sessao: SESSION, n: 1, boa, motivo }, "2026-11-12T15:00:00Z");
    const mark = async () => (await loadConversation(d1(db), SESSION, false))?.turnos[0]?.nota;
    await rate(false, "longa");
    expect(await mark()).toEqual({ boa: false, motivo: "longa" });
    // A reason only goes with a bad one.
    await rate(true, "longa");
    expect(await mark()).toEqual({ boa: true, motivo: null });
    await rate(null);
    expect(await mark()).toBeNull();
    expect(await saveRating(d1(db), { sessao: SESSION, n: 9, boa: true }, "x")).toBe(false);
  });
});

describe("mia2 cards", () => {
  const proposed = {
    em_para_lancar: true,
    chave: "mia:p1",
    lancamento: { tipo: "pix", valor: 38, dia: TODAY, nome: "Almoço" },
  };

  it("show what she left in Para lançar and what she noted, once, even after a redo", async () => {
    const api = fakeApi({
      streams: [
        [
          toolUse("u1", "propor_lancamento", { valor: 38 }),
          toolResult("u1", proposed),
          {
            type: "agent.tool_use",
            id: "t1",
            name: "write",
            input: { file_path: "/mnt/memory/mia/almoco.md", content: "# Almoço\n- É no Pix.\n" },
          },
          { type: "agent.tool_result", id: "tr1", tool_use_id: "t1", content: [] },
          message("m1", "Confere antes de lançar. Sobram R$ 77."),
          end,
          message("m2", "Ainda não foi pra planilha. Confere antes de lançar:"),
          end,
        ],
      ],
    });
    const lines = await turn(api, sqliteD1(), { pergunta: "Paguei 38 no almoço, lança aí" });
    expect(kinds(lines)).toEqual([
      "sessao",
      "mensagem",
      "lancamento",
      "anotei",
      "refazendo",
      "mensagem",
      "lancamento",
      "anotei",
      "fim",
    ]);
    expect(lines.find((l) => l.t === "anotei")).toEqual({
      t: "anotei",
      id: "t1",
      texto: "É no Pix.",
      caminho: "/almoco.md",
    });
    contract("mia2-lancar.ndjson", `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`);
  });

  it("ask how to pay with the app's own options", async () => {
    const api = fakeApi({
      streams: [
        [
          { type: "agent.custom_tool_use", id: "c1", name: PAYMENT_TOOL, input: {} },
          idle("requires_action"),
          message("m1", "Pra ver se cabe, me diz:"),
          end,
        ],
      ],
    });
    const lines = await turn(api, sqliteD1(), {
      pergunta: "Posso comprar um celular de R$ 1.800?",
    });
    expect(kinds(lines)).toEqual(["sessao", "mensagem", "escolha", "fim"]);
    expect(lines).toContainEqual({ t: "escolha", id: "c1", cartao: "Azul" });
    contract("mia2-escolha.ndjson", `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`);
  });

  it("check the ceiling's line like any value, and drop a highlight that is no label", async () => {
    const draw = (id: string, limite: number, destaque: string): Ev => ({
      type: "agent.custom_tool_use",
      id,
      name: CHART_TOOL,
      input: {
        titulo: "Cartões e Pix por mês",
        tipo: "barras",
        rotulos: ["out", "nov"],
        series: [{ nome: "Gasto", valores: [3000, 1900] }],
        limite: { nome: "Teto", valor: limite },
        destaque,
      },
    });
    const api = fakeApi({
      streams: [
        [
          toolUse("u1", "resumo_meses", {}),
          toolResult("u1", { x: [3000, 1900], teto: 3600 }),
          message("m1", "Novembro está menor."),
          draw("c1", 5000, "nov"),
          idle("requires_action"),
          draw("c2", 3600, "nov"),
          idle("requires_action"),
          draw("c3", 3600, "dez"),
          idle("requires_action"),
          end,
        ],
      ],
    });
    const lines = await turn(api, sqliteD1(), { pergunta: "Como foram os meses?" });
    const drawn = lines.flatMap((l) => (l.t === "grafico" ? [l.grafico] : []));
    expect(drawn.map((g) => [g.destaque, g.limite])).toEqual([
      ["nov", { nome: "Teto", valor: 3600 }],
      [undefined, { nome: "Teto", valor: 3600 }],
    ]);
  });

  it("send a picture with the question, keep only that there was one, and redo nothing", async () => {
    const db = sqliteD1();
    const api = fakeApi({ streams: [[message("m1", "**R$ 23,40** na padaria."), end]] });
    const foto = { tipo: "image/jpeg" as const, dados: "abcd" };
    const lines = await turn(api, db, { pergunta: "", foto });
    expect(kinds(lines)).toEqual(["sessao", "mensagem", "fim"]);
    expect(api.posted("/events")[0]?.body).toEqual({
      events: [
        {
          type: "user.message",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "abcd" } },
            { type: "text", text: "Leia esta foto." },
          ],
        },
      ],
    });
    const kept = (await loadConversation(d1(db), SESSION, false))?.turnos[0];
    expect(kept).toMatchObject({ pergunta: "", foto: true });
    expect(JSON.stringify(kept)).not.toContain("abcd");
  });
});

describe("mia2 sources", () => {
  const read = (tool: string, input: unknown, out: unknown): Read => ({
    tool,
    input,
    text: JSON.stringify(out),
  });
  it("say each place once, with what was read of it, the banks last", () => {
    const when = { planilha: "P", bancos: "B", nomes: ["Azul", "Verde"] };
    expect(
      sourcesOf(
        [
          read("periodo", {}, {}),
          read("mes", { mes: "2026-09" }, {}),
          read("mes", { mes: "2026-10" }, {}),
          read("parcelas", {}, { compras: [{}] }),
          read("gasto_com", { termo: "mercado" }, {}),
        ],
        when,
      ),
    ).toEqual([
      { nome: "Mês", detalhe: "Setembro e outubro", de: "planilha", lida: "P" },
      { nome: "Parcelas", detalhe: "1 compra", de: "bancos" },
      { nome: "Saídas", detalhe: 'Com "mercado"', de: "planilha", lida: "P" },
      { nome: "Bancos", detalhe: "Azul e Verde", de: "bancos", lida: "B" },
    ]);
    expect(sourcesOf([], when)).toEqual([]);
  });

  it("say when the vouchers and the points were read, never the sheet's or the banks' time", () => {
    const at = { lido_em: "2026-10-05 08:20" };
    expect(
      sourcesOf(
        [read("vales", {}, at), read("vales", { mes: "2026-09" }, at), read("pontos", {}, at)],
        {
          planilha: "P",
          bancos: "B",
          nomes: ["Azul"],
        },
      ),
    ).toEqual([
      { nome: "Alelo", detalhe: "Vales lidos em 5 out, às 08:20" },
      { nome: "Pontos Livelo", detalhe: "Lidos em 5 out, às 08:20" },
    ]);
  });
});

describe("mia2 memory", () => {
  type Mem = { id: string; path: string; content: string; versions: string[] };
  /** Her store at Anthropic, with versions, as the API keeps them. */
  const store = (initial: Mem[] = []) => {
    const mems = new Map(initial.map((m) => [m.id, m]));
    const redacted: string[] = [];
    let gone = false;
    const versionsOf = new Map(initial.map((m) => [m.id, m.versions]));
    const api = fakeApi({
      answer: (method, path, body, url) => {
        const at = path.replace("/v1/memory_stores/memstore_1", "");
        if (at === path) return undefined;
        if (at === "" && method === "DELETE") {
          gone = true;
          return { id: "memstore_1" };
        }
        if (at === "/memories")
          return {
            data: [...mems.values()].map((m) => ({
              type: "memory",
              id: m.id,
              path: m.path,
              content: m.content,
              updated_at: `2026-10-0${m.id.slice(-1)}T12:00:00Z`,
            })),
          };
        if (at === "/memory_versions") {
          const id = url.searchParams.get("memory_id") ?? "";
          return {
            data: (versionsOf.get(id) ?? []).map((content, i) => ({
              id: `${id}-v${i}`,
              content,
              redacted_at: null,
            })),
          };
        }
        const redact = /^\/memory_versions\/([^/]+)\/redact$/.exec(at);
        if (redact) {
          redacted.push(redact[1] ?? "");
          return { id: redact[1] };
        }
        const id = at.split("/")[2] ?? "";
        const m = mems.get(id);
        if (!m) return undefined;
        if (method === "DELETE") mems.delete(id);
        else m.content = (body as { content: string }).content;
        return { id };
      },
    });
    return { api, mems, redacted, isGone: () => gone };
  };
  const ready = async (s: ReturnType<typeof store>) => {
    const db = sqliteD1();
    await ensureSetup(s.api.client, d1(db), SITE, "t");
    return d1(db);
  };
  const MEMS: Mem[] = [
    { id: "mem_1", path: "/bia.md", content: "O Verde é da Bia.", versions: ["O Verde é da Bia."] },
    {
      id: "mem_2",
      path: "/estilo.md",
      content: "# Estilo\n- Prefere **respostas curtas**.",
      versions: ["Prefere **respostas curtas**.", "Prefere respostas longas."],
    },
  ];
  const fresh = () => store(MEMS.map((m) => ({ ...m })));

  it("lists what she noted in plain words, newest first, and deletes one with its past", async () => {
    const s = fresh();
    const db = await ready(s);
    expect(await listMemories(s.api.client, db)).toEqual([
      { id: "mem_2", texto: "Prefere respostas curtas.", em: "2026-10-02T12:00:00Z" },
      { id: "mem_1", texto: "O Verde é da Bia.", em: "2026-10-01T12:00:00Z" },
    ]);
    await deleteMemory(s.api.client, db, "mem_2");
    expect([...s.mems.keys()]).toEqual(["mem_1"]);
    expect(s.redacted).toEqual(["mem_2-v0", "mem_2-v1"]);
  });

  it("undoes a new note by deleting it, a changed one by going back, a stale one not at all", async () => {
    const s = fresh();
    const db = await ready(s);
    const undo = (texto: string, caminho: string) => undoNote(s.api.client, db, { texto, caminho });
    expect(await undo("Outra coisa.", "/bia.md")).toBe(false);
    expect(await undo("O Verde é da Bia.", "/bia.md")).toBe(true);
    expect(s.mems.has("mem_1")).toBe(false);
    expect(await undo("Prefere respostas curtas.", "/estilo.md")).toBe(true);
    expect(s.mems.get("mem_2")?.content).toBe("Prefere respostas longas.");
  });

  it("deletes everything with the store, and closes the conversations that held it", async () => {
    const s = store();
    const db = sqliteD1();
    const api = fakeApi({
      streams: [
        [message("m1", "Oi."), end],
        [message("m2", "Oi."), end],
      ],
    });
    await ensureSetup(s.api.client, d1(db), SITE, "t");
    await turn(api, db, { pergunta: "Oi" });
    await deleteAllMemories(s.api.client, d1(db));
    expect(s.isGone()).toBe(true);
    const setup = { ...SETUP, memoryStore: "memstore_2" };
    const lines = await turn(api, db, { pergunta: "E aí?", sessao: SESSION }, 0, {}, setup);
    expect(lines).toEqual([{ t: "erro", motivo: "lembrancas" }]);
  });

  it("is left out of a conversation while it is off, and stops the ones that hold it", async () => {
    const db = sqliteD1();
    const api = fakeApi({
      streams: [
        [message("m1", "Oi."), end],
        [message("m2", "Oi."), end],
      ],
    });
    const off = { memoria: false };
    await turn(api, db, { pergunta: "Oi" }, 0, off);
    expect(api.posted("/v1/sessions")[0]?.body).toMatchObject({ resources: [] });
    // Turned on again, a conversation without it goes on as it was.
    expect((await turn(api, db, { pergunta: "E?", sessao: SESSION })).at(-1)).toMatchObject({
      t: "fim",
    });
    const other = sqliteD1();
    const held = fakeApi({ streams: [[message("m1", "Oi."), end]] });
    await turn(held, other, { pergunta: "Oi" });
    expect(await turn(held, other, { pergunta: "E?", sessao: SESSION }, 0, off)).toEqual([
      { t: "erro", motivo: "lembrancas" },
    ]);
  });

  it("only takes as a note what went to her memory", () => {
    const write = (file_path: string) => notedBy("write", { file_path, content: "Um fato." });
    expect(write("/mnt/memory/mia/a.md")).toEqual({ texto: "Um fato.", caminho: "/a.md" });
    expect(write("/tmp/conta.py")).toBeNull();
    expect(notedBy("read", { file_path: "/mnt/memory/mia/a.md" })).toBeNull();
  });

  it("starts on, with the page about her unread", async () => {
    const db = d1(sqliteD1());
    expect(await loadPrefs(db)).toEqual({ sobre: false, memoria: true });
    await savePrefs(db, { sobre: true });
    await savePrefs(db, { memoria: false });
    expect(await loadPrefs(db)).toEqual({ sobre: true, memoria: false });
  });
});

describe("mia2 voice", () => {
  const says = (texto: string) => ({ t: "mensagem" as const, id: "m", texto, valores: {} });
  const verdict = (veredito: "cabe" | "aperta" | "nao_cabe") => ({
    t: "veredito" as const,
    id: "v",
    veredito,
    valor: 1,
    parcelas: 1,
    meio: "pix" as const,
  });

  it("says the words on screen, without marks or cents from a hundred up", () => {
    expect(
      spokenText([says("Cabem **R$ 1.212,80** até o dia 30.\n- Café: R$ 9,50\n- R$ 640,15")]),
    ).toBe("[warmly] Cabem R$ 1.212 até o dia 30. Café: R$ 9,50 R$ 640");
    expect(spokenText([verdict("cabe"), says("Pode pedir!")])).toBe("[playful] Pode pedir!");
    expect(spokenText([verdict("aperta"), says("Hum, aperta.")])).toBe("Hum, aperta.");
    expect(spokenText([verdict("nao_cabe"), says("Não agora.")])).toBe("[gently] Não agora.");
    expect(spokenText([says("Semana fechada.")], "semana")).toBe("Semana fechada.");
    expect(spokenText([])).toBe("");
  });

  it("knows about how long it takes, near the approved lines", () => {
    expect(
      secondsOf([
        says(
          "Oi, eu sou a Mia. Eu leio a sua planilha todo dia, pra você não precisar fazer conta de cabeça.",
        ),
      ]),
    ).toBe(7);
    expect(secondsOf([])).toBe(0);
  });

  it("is paid once per answer, stops at the month's cap and gives back what failed", async () => {
    const db = sqliteD1();
    const api = fakeApi({ streams: [[message("m1", "Pode pedir!"), end]] });
    await turn(api, db, { pergunta: "Posso?" });
    const answer = await loadParts(d1(db), SESSION, 1);
    const spoken = spokenText(answer?.partes ?? []);
    let status = 200;
    const asked: unknown[] = [];
    const deps = {
      db: d1(db),
      key: "k",
      fetch: (async (_: unknown, init?: RequestInit) => {
        asked.push(JSON.parse(String(init?.body)));
        return new Response(new Uint8Array([1, 2, 3]), { status });
      }) as typeof fetch,
    };
    const say = (n = 1) => speak(deps, { session: SESSION, n, spoken }, "2026-11");
    const chars = async () =>
      (await d1(db).prepare("SELECT chars FROM mia2_voice_use").first<{ chars: number }>())?.chars;
    status = 500;
    await expect(say()).rejects.toThrow("elevenlabs 500");
    expect(await chars()).toBe(0);
    status = 200;
    expect([...new Uint8Array(await say())]).toEqual([1, 2, 3]);
    expect([...new Uint8Array(await say())]).toEqual([1, 2, 3]);
    expect(asked).toHaveLength(2);
    expect(asked[1]).toMatchObject({ text: "[warmly] Pode pedir!", language_code: "pt" });
    expect(await chars()).toBe(spoken.length);
    await d1(db).prepare("UPDATE mia2_voice_use SET chars = ?").bind(VOICE_CAP).run();
    await expect(say(2)).rejects.toThrow(VoiceCap);
    // Its length goes with the answer only while the voice is on.
    expect((await loadConversation(d1(db), SESSION, true))?.turnos[0]?.segundos).toBe(1);
    expect((await loadConversation(d1(db), SESSION, false))?.turnos[0]?.segundos).toBeUndefined();
  });
});

describe("mia2 history contract", () => {
  it("matches what the app reads", async () => {
    const db = sqliteD1();
    const api = fakeApi({
      title: "Cadeira em 3x",
      cost: ["7"],
      streams: [
        [
          toolUse("u1", "faturas", {}),
          toolResult("u1", { cartoes: [{ cartao: "Azul" }], total: 3904.32 }),
          message("m1", "Hum, aperta. As faturas chegam a **R$ 3.904,32**."),
          end,
        ],
        [message("m2", "Vou"), idle("retries_exhausted")],
      ],
    });
    await turn(api, db, { pergunta: "Posso comprar a cadeira em 3x?" });
    await turn(api, db, { pergunta: "E em 6x?", sessao: SESSION });
    await saveRating(d1(db), { sessao: SESSION, n: 1, boa: false, motivo: "longa" }, "x");
    const list: Mia2Conversas = await listConversations(d1(db));
    contract("mia2-conversas.json", `${JSON.stringify(list, null, 2)}\n`);
    const one = await loadConversation(d1(db), SESSION, true);
    expect(one?.turnos.map((t: Mia2Turno) => t.fim)).toEqual([null, "falhou"]);
    contract("mia2-conversa.json", `${JSON.stringify(one, null, 2)}\n`);
    expect(await spentThisMonth(d1(db), TODAY)).toBe(70_000);
  });

  it("hands the pictures of the Android app the site's own answers", () => {
    const screens = { talks: TALKS, memories: MEMORIES, routine: ROUTINE, answers: ANSWERS };
    contract("mia2-telas.json", `${JSON.stringify(screens, null, 2)}\n`);
  });
});
