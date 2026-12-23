import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cents } from "@neko/engine";
import { describe, expect, it } from "vitest";
import { invoicesView, monthsView } from "../src/shared/screens.ts";
import type { ProjectionResponse, UserSettings } from "../src/shared/types.ts";
import { AJUSTES_PAGES, ajustesTitle } from "../src/web/ajustes/search.ts";
import { checkText, newSeen, seeToolResult } from "../src/worker/grounding.ts";
import { GUIDE } from "../src/worker/guide.ts";
import { purchasesTool, SCREENS, screenTool, shown } from "../src/worker/mcp-screens.ts";
import { sourcesOf, stepOf } from "../src/worker/sources.ts";
import { screenSources } from "./mcp-sources.ts";

const root = join(import.meta.dirname, "..");
const fixture = JSON.parse(
  readFileSync(join(root, "e2e", "projection.json"), "utf8"),
) as ProjectionResponse;

type Screen = keyof typeof SCREENS;
const NAMES = Object.keys(SCREENS) as Screen[];

const settings: Partial<UserSettings> = {
  cycleBudget: 3_600_00,
  ownName: "Rui",
  owners: [...(fixture.bank?.owners ?? [])],
  people: [{ name: "Bia", color: "teal", phone: "5511987654321", cards: [] }],
};
const data = { ...fixture, people: settings.people } as ProjectionResponse;
const sources = screenSources(data, settings);

const read = (r: Awaited<ReturnType<typeof screenTool>>) => {
  const [block] = r.content;
  const text = block?.type === "text" ? block.text : "";
  return { error: r.isError === true, text, out: r.isError ? null : JSON.parse(text) };
};
/** The bill the bank shows in the fixture, and its card there. */
const BILL = "2026-11";
const screen = async (tela: Screen, mes?: string) => read(await screenTool(sources, { tela, mes }));
const purchases = (ask: Parameters<typeof purchasesTool>[1], from = data) =>
  read(purchasesTool({ data: from, settings: settings as UserSettings }, ask));

/**
 * The rule (specs/004-mia, "Tudo o que está no Neko"): what the owner can see, Mia can read. A new
 * route that gives data to a screen gets a line here in the same PR: the tool, or the screen of
 * `tela`, that reaches it, or why it stays out.
 */
const REACHED: Record<string, string> = {
  "/projection": "tela: hoje, faturas e mes",
  "/today": "tela: hoje e para_lancar",
  "/invoices": "tela: faturas, assinaturas e parcelas; compras; pontos; vales",
  "/months": "tela: mes",
  "/ajustes": "tela: ajustes",
  "/settings": "tela: ajustes",
  "/banks": "tela: bancos",
  "/usage": "tela: uso",
  "/history": "tela: mes, fimDoMes",
  "/reminders": "tela: notificacoes",
  "/reminders/hour": "tela: notificacoes",
  "/notices": "tela: notificacoes",
  "/simulate": "simular e posso_comprar",
  "/mia2/conversas": "tela: conversas",
  "/mia2/conversas/:id": "fora: valores de outro dia; o dono abre em Conversas",
  "/mia2/lembrancas": "a memória dela, ligada em cada conversa",
  "/mia2/rotina": "tela: conversas, onde a rotina é uma conversa",
  "/mia": "fora: diz ao app se ela está ligada; nada disso aparece para o dono",
  "/config": "fora: chave pública do login, nada do dono",
  "/me": "fora: acesso",
  "/sessions": "fora: acesso, os aparelhos ligados",
  "/push/key": "fora: chave pública das notificações",
  "/.well-known/assetlinks.json": "fora: liga o site ao app no Android",
};

describe("everything the owner sees is within Mia's reach", () => {
  it("maps every route that gives data to a screen", () => {
    const code = readdirSync(join(root, "src", "worker"))
      .map((f) => readFileSync(join(root, "src", "worker", f), "utf8"))
      .join("\n");
    const under = new Map(
      [...code.matchAll(/\bapp\.route\(\s*"([^"]+)",\s*(\w+)/g)].map(([, at, router]) => [
        router,
        at,
      ]),
    );
    const routes = [...code.matchAll(/\b(\w+)\.get\(\s*"(\/[^"]*)"/g)].map(
      ([, router = "", path]) => `${under.get(router) ?? ""}${path}`,
    );
    expect(routes).toContain("/invoices");
    expect(routes).toContain("/mia2/conversas");
    expect([...new Set(routes)].sort()).toEqual(Object.keys(REACHED).sort());
  });

  it("knows where every page of Ajustes is", () => {
    const places = GUIDE.map((g) => g.lugar);
    for (const p of AJUSTES_PAGES)
      expect(places).toContain(`Ajustes › ${p === "pessoa" ? "Pessoas" : ajustesTitle({ p })}`);
  });

  it("answers with every screen, and none of them has a number without what it counts", async () => {
    for (const tela of NAMES) {
      const { error, out } = await screen(tela);
      expect(error, tela).toBe(false);
      expect(out.o_que_e_cada_campo, tela).not.toBe("");
      // `shown` leaves out, as undefined, a number with no unit: JSON would hide the hole.
      const holes: string[] = [];
      const walk = (v: unknown, at: string) => {
        if (v === undefined) holes.push(at);
        else if (v && typeof v === "object")
          for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`);
      };
      walk(shown(await SCREENS[tela].read(sources)), tela);
      expect(holes).toEqual([]);
    }
  });

  it("never sends a phone, an address of the sheet or an inner code", async () => {
    const all = (await Promise.all(NAMES.map((t) => screen(t)))).map((r) => r.text).join("\n");
    expect(all).toContain("Bia");
    for (const secret of ["987654321", fixture.sheet.id, "docs.google", "acc-check", "item-secret"])
      expect(all).not.toContain(secret);
  });
});

describe("tela", () => {
  it("gives money in reais and every other number in words", async () => {
    const { out } = await screen("faturas", BILL);
    const v = invoicesView(data);
    const month = v.months.find((m) => m.key === BILL);
    const card = month?.cards.find((c) => c.bank);
    expect(out.fatura).toMatchObject({ mes: month?.key, total: (month?.total ?? 0) / 100 });
    const told = out.fatura.cards.find((c: { card: string }) => c.card === card?.card);
    expect(told.amount).toBe((card?.amount ?? 0) / 100);
    expect(told.bank.gap).toBe((card?.bank?.gap ?? 0) / 100);
    expect(told.closesInDays).toBe(`${card?.closesInDays}`);
    expect(out.fatura.owed[0]).toMatchObject({
      person: "Bia",
      total: (month?.owed[0]?.total ?? 0) / 100,
    });
    expect(out.totais).toHaveLength(v.months.length);

    const subs = (await screen("assinaturas")).out.subscriptions;
    expect(subs.total).toBe((v.subscriptions?.total ?? 0) / 100);
    expect(subs.undecided).toBe(`${v.subscriptions?.undecided}`);
    const plan = (await screen("parcelas")).out.parcels.sides[0].groups[0].plans[0];
    expect(plan.installments).toMatch(/^\d+$/);
    expect(typeof plan.paid).toBe("number");
  });

  it("opens another month, and says when the Neko does not have it", async () => {
    const { out } = await screen("mes", "2026-09");
    const sep = monthsView(data).months.find((m) => m.key === "2026-09");
    expect(out.planilha).toMatchObject({
      mes: "2026-09",
      saved: (sep?.saved ?? 0) / 100,
      savedShare: `${sep?.savedShare}%`,
    });
    const tenths = monthsView(data).reserve?.coveredTenths ?? 0;
    expect(out.reserve.coveredTenths).toBe(`${Math.floor(tenths / 10)},${tenths % 10}`);
    // How the month's end moved is told of the month that is still open.
    expect(out.fimDoMes).toBeUndefined();
    expect((await screen("mes")).out.fimDoMes).toMatchObject({ today: "2026-10-01", delta: 250 });
    expect((await screen("mes", "1999-01")).error).toBe(true);
    expect((await screen("faturas", "1999-01")).error).toBe(true);
  });

  it("splits Hoje and Para lançar as the app does, with times in São Paulo", async () => {
    const hoje = (await screen("hoje")).out;
    expect(hoje.queue).toBeUndefined();
    expect(hoje.insights.length).toBeGreaterThan(0);
    expect(hoje.readAt).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    const queue = (await screen("para_lancar")).out;
    expect(queue.queue).toHaveLength(fixture.bank?.queue?.length ?? 0);
    expect(queue.queue[0].note).toBe(fixture.bank?.queue?.[0]?.note);
    expect(queue.queue[0].options[0].draft).toBeUndefined();
  });

  it("never lets her own proposal in Para lançar vouch for a value", async () => {
    const [first] = data.bank?.queue ?? [];
    if (!first || !data.bank) throw new Error("fixture without a queue");
    const hers = { ...first, key: "mia:7", bank: [] };
    const withHers = { ...data, bank: { ...data.bank, queue: [hers] } } as ProjectionResponse;
    const own = read(await screenTool(screenSources(withHers), { tela: "para_lancar" }));
    expect(own.out.queue[0]).toMatchObject({ amount: 42.5, proposta_da_mia: true });
    for (const [text, conferido] of [
      [own.text, false],
      [(await screen("para_lancar")).text, true],
    ] as const) {
      const seen = newSeen();
      seeToolResult(seen, "tela", { tela: "para_lancar" }, text);
      expect(checkText(seen, "R$ 42,50")[0]?.conferido).toBe(conferido);
    }
  });

  it("ties each bank card to its name in the sheet, without the inner codes", async () => {
    const { bancos } = (await screen("bancos")).out;
    expect(bancos[0]).toMatchObject({
      label: "Banco Azul",
      syncedAt: "2026-10-05 08:20",
      lastReadFailed: true,
    });
    expect(bancos[0].accounts[0]).toMatchObject({ balance: 2345.67, use: "corrente" });
    expect(bancos[0].accounts[1].planilha).toEqual([
      { final: "todos", card: "Cartão Azul" },
      { final: "4321", card: "Cartão Azul Bia" },
    ]);
  });

  it("keeps old answers' values out of the conversations", async () => {
    const { out, text } = await screen("conversas");
    expect(out.conversas).toEqual([{ titulo: "Fone em 3x", em: "2026-10-04 09:00" }]);
    expect(text).not.toContain("99,99");
  });

  it("says the day of each notice", async () => {
    expect((await screen("notificacoes")).out.notices).toEqual([
      { title: "75% do teto", body: "Ainda cabem R$ 812,34", date: "2026-10-04" },
    ]);
  });

  it("says when the banks were read too, under the whole Faturas", () => {
    const when = { planilha: "2026-10-05T11:00:00Z", bancos: "2026-10-05T09:00:00Z", nomes: [] };
    const names = (tool: string, input: object) =>
      sourcesOf([{ tool, input, text: "{}" }], when).map((x) => x.nome);
    expect(names("tela", { tela: "faturas" })).toEqual(["Faturas", "Bancos"]);
    expect(names("faturas", {})).toEqual(["Faturas"]);
  });

  it("does not take a missing bank for no parcels and no subscriptions", async () => {
    const none = screenSources({ ...data, bank: null } as ProjectionResponse);
    for (const tela of ["parcelas", "assinaturas"] as const)
      expect(read(await screenTool(none, { tela })).text).toContain("não é zero");
  });

  it("is told under the answer by the screen's name, whichever it read", () => {
    for (const tela of NAMES) {
      expect(stepOf("tela", { tela }), tela).toBeDefined();
      expect(sourcesOf([{ tool: "tela", input: { tela }, text: "{}" }], null), tela).toHaveLength(
        1,
      );
    }
  });

  it("vouches for its money, and never for a count or a value inside a text", async () => {
    const seen = newSeen();
    const { text, out } = await screen("notificacoes");
    expect(out.eveningHour).toBe("21");
    seeToolResult(seen, "tela", { tela: "notificacoes" }, text);
    // The notice says "R$ 812,34": a text can be a store's name or the owner's question too.
    expect(checkText(seen, "Cabem R$ 812,34, não R$ 21,00.").map((c) => c.conferido)).toEqual([
      false,
      false,
    ]);
    const bills = newSeen();
    seeToolResult(bills, "tela", { tela: "faturas" }, (await screen("faturas")).text);
    const total = invoicesView(data).months.find((m) => m.key === data.projection.invoiceMonth);
    const [value] = checkText(
      bills,
      `R$ ${((total?.total ?? 0) / 100).toFixed(2).replace(".", ",")}`,
    );
    expect(value).toMatchObject({ conferido: true, tela: "faturas" });
  });
});

describe("compras", () => {
  it("lists a bill's purchases with the names the screens show, and adds them up", () => {
    const { out } = purchases({ fatura: BILL });
    const lines = invoicesView(data)
      .months.filter((m) => m.key === BILL)
      .flatMap((m) => m.cards.flatMap((c) => c.bank?.lines ?? []));
    expect(out.compras).toHaveLength(lines.length);
    expect(out.total).toBe(lines.reduce((n, l) => n + l.amount, 0) / 100);
    expect(out.compras.map((c: { description: string }) => c.description)).toContain(
      "Loja de Móveis",
    );
    const { total, ja_cobrado, parcelas_a_vir, parte_do_dono } = out;
    expect(out.por_fatura).toEqual([
      { mes: BILL, total, ja_cobrado, parcelas_a_vir, parte_do_dono },
    ]);
  });

  it("finds a store in every bill, without accents or the parcel in its name", () => {
    const { out } = purchases({ termo: "loja de moveis" });
    expect(out.por_fatura.length).toBeGreaterThan(1);
    // Bia pays half of the furniture.
    expect(out.parte_do_dono).toBe(out.total / 2);
    expect(out.compras[0]).toMatchObject({ person: "Bia", mine: 225, amount: 450 });
    expect(out.compras[0].installments).toBe("6");
  });

  it("tells whose each purchase is", () => {
    const bia = purchases({ pessoa: "bia" }).out;
    expect(bia.compras.every((c: { person: string }) => c.person === "Bia")).toBe(true);
    const own = purchases({ pessoa: "dono" }).out;
    expect(own.compras.some((c: { person?: string }) => c.person === undefined)).toBe(true);
    // The earphones are all hers.
    expect(own.compras.some((c: { description: string }) => c.description === "Fone")).toBe(false);
  });

  it("tells the parcels the bank did not charge yet from the ones it did", () => {
    // The bank listed the earphones' first parcel; the second is only owed.
    const { out } = purchases({ termo: "fone" });
    expect(out).toMatchObject({ total: 259.8, ja_cobrado: 129.9, parcelas_a_vir: 129.9 });
    expect(out.compras.map((c: { toCome?: true }) => c.toCome)).toEqual([undefined, true]);
  });

  it("does not take a card no bank reads for zero", () => {
    expect(purchases({ cartao: "verde" })).toMatchObject({ error: true });
    expect(purchases({ cartao: "verde" }).text).toContain("não está ligado a um banco");
    expect(purchases({ cartao: "roxo" }).text).toContain('com o nome "roxo"');
  });

  it("asks which one when a name is part of two", () => {
    const bank = data.bank as NonNullable<ProjectionResponse["bank"]>;
    const [sofa, fone] = (bank.owners ?? []).filter((o) => /movel|moveis|fone/.test(o.key));
    if (!sofa || !fone) throw new Error("fixture without marks");
    const owners = [
      { ...sofa, person: "Ana" },
      { ...fone, person: "Mariana" },
    ];
    const two = { ...data, people: [], bank: { ...bank, owners } } as ProjectionResponse;
    const names = (r: ReturnType<typeof purchases>) => [
      ...new Set(r.out.compras.map((c: { person: string }) => c.person)),
    ];
    expect(names(purchases({ pessoa: "Ana" }, two))).toEqual(["Ana"]);
    expect(names(purchases({ pessoa: "Mari" }, two))).toEqual(["Mariana"]);
    expect(purchases({ pessoa: "an" }, two)).toMatchObject({ error: true });
    expect(purchases({ pessoa: "an" }, two).text).toContain("Mariana, Ana");
    // Two names that differ only by an accent: each by its own spelling, and none by neither.
    const accents = [
      { ...sofa, person: "Lía" },
      { ...fone, person: "Lia" },
    ];
    const near = { ...data, people: [], bank: { ...bank, owners: accents } } as ProjectionResponse;
    expect(names(purchases({ pessoa: "Lía" }, near))).toEqual(["Lía"]);
    expect(names(purchases({ pessoa: "Lia" }, near))).toEqual(["Lia"]);
    expect(purchases({ pessoa: "LIA" }, near)).toMatchObject({ error: true });
    // The owner by his name in Ajustes, too.
    expect(purchases({ pessoa: "rui" }).out.pessoa).toBe("dono");
    expect(purchases({ cartao: "cartão" }).text).toContain("Cartão Azul, Cartão Verde");
  });

  it("gives the owner no part of a bill that is someone else's or paid back", () => {
    const owned = (change: Partial<{ others: boolean; reimbursed: boolean }>, all = true) => ({
      ...data,
      projection: {
        ...data.projection,
        invoices: data.projection.invoices.map((m) => ({
          ...m,
          cards: m.cards.map((c) => (c.card === "Cartão Azul" ? { ...c, ...change } : c)),
        })),
        bills: [
          { due: `${BILL}-12`, card: "Cartão Azul", amount: 100, reimbursed: true },
          ...(all
            ? []
            : [{ due: `${BILL}-12`, card: "Cartão Azul", amount: 9, reimbursed: false }]),
        ],
      },
    });
    const ask = (d: object) =>
      purchases({ fatura: BILL, cartao: "Cartão Azul" }, d as ProjectionResponse).out;
    // An old mark of Bia's is still on it: the whole bill is the other person's anyway.
    const theirs = ask(owned({ others: true }));
    expect(theirs.parte_do_dono).toBe(0);
    expect(theirs.compras.map((c: { person: string }) => c.person)).not.toContain("Bia");
    for (const c of theirs.compras) expect(c.part).toBe(c.amount);
    const back = ask(owned({ reimbursed: true }));
    expect(back.parte_do_dono).toBe(0);
    expect(back.faturas_reembolsadas).toEqual([
      { mes: BILL, cartao: "Cartão Azul", quanto: "toda" },
    ]);
    // Paid back in part, nobody knows which purchase: his part stays, and it says so.
    const part = ask(owned({ reimbursed: true }, false));
    expect(part.parte_do_dono).toBeGreaterThan(0);
    expect(part.faturas_reembolsadas[0].quanto).toBe("em parte");
  });

  it("says it does not know when no bank showed a purchase", () => {
    const bank = { ...data.bank, checks: [] } as unknown as NonNullable<ProjectionResponse["bank"]>;
    expect(purchases({ termo: "fone" }, { ...data, bank }).text).toContain("não é zero");
    // Never linked is not a reading that failed: she says which one it is.
    const without = (d = data) => purchases({ fatura: BILL }, d).out.cartoes_sem_compras;
    expect(without()).toEqual([{ cartao: "Cartão Verde", motivo: expect.any(String) }]);
    const both = { ...data.bank, linked: ["Cartão Azul", "Cartão Verde"] };
    const linked = without({ ...data, bank: both } as ProjectionResponse);
    expect(without()[0].motivo).toContain("não está ligado a um banco");
    expect(linked[0].motivo).toContain("ainda não mostrou");
    expect(purchases({ fatura: "2026-10", cartao: "azul" }).text).toContain("2026-11, 2026-12");
  });

  it("never takes a bill's total that came by e-mail for the card's purchases", () => {
    const [seen] = data.bank?.checks ?? [];
    const mailed = { ...seen, card: "Cartão Verde", bank: 9, parcels: 0, closed: true, lines: [] };
    const bank = { ...data.bank, checks: [...(data.bank?.checks ?? []), mailed] };
    const from = { ...data, bank } as unknown as ProjectionResponse;
    // On the very bill the e-mail told of, and asked for by name.
    const { out } = purchases({ fatura: BILL }, from);
    expect(out.cartoes_sem_compras).toEqual([
      { cartao: "Cartão Verde", motivo: expect.stringContaining("não está ligado a um banco") },
    ]);
    const named = purchases({ cartao: "verde" }, from);
    expect(named).toMatchObject({ error: true });
    expect(named.text).toContain("não está ligado a um banco");
    // A linked card whose closed bill came with no purchase: its total is no proof of zero.
    const known = { ...bank, linked: ["Cartão Azul", "Cartão Verde"] };
    const closed = purchases({ fatura: BILL }, { ...data, bank: known } as never).out;
    expect(closed.cartoes_sem_compras).toEqual([
      { cartao: "Cartão Verde", motivo: expect.stringContaining("ainda não mostrou") },
    ]);
    // Closed at nothing, as an additional card nobody used: that is a zero.
    const unused = { ...known, checks: [...(data.bank?.checks ?? []), { ...mailed, bank: 0 }] };
    const zero = purchases({ fatura: BILL }, { ...data, bank: unused } as never).out;
    expect(zero.cartoes_sem_compras).toEqual([]);
  });

  it("says its totals are of every kind of store", () => {
    expect(purchases({ fatura: BILL }).out.o_que_e_cada_campo).toContain("qualquer tipo de loja");
  });

  it("names the search under the answer, never one with a value", () => {
    const foot = (termo: string) => {
      const input = { termo, cartao: "azul" };
      return sourcesOf([{ tool: "compras", input, text: purchases(input).text }], null)[0]?.detalhe;
    };
    expect(foot("fone")).toBe('Com "fone" e Cartão Azul');
    expect(foot("R$ 450,00")).toBe("Cartão Azul");
    expect(foot("R$ ４５０")).toBe("Cartão Azul");
    // Card by card, the bill they are all of comes once, after them.
    const read = ["Azul", "Verde", "Amazon"].map((cartao) => ({
      tool: "compras",
      input: { cartao, fatura: "2026-11" },
      text: JSON.stringify({ cartao }),
    }));
    expect(sourcesOf(read, null)[0]?.detalhe).toBe("Azul, Verde e Amazon, faturas de novembro");
    const next = { tool: "compras", input: { fatura: "2026-12" }, text: "{}" };
    expect(sourcesOf([next], null)[0]?.detalhe).toBe("Faturas de dezembro");
    expect(sourcesOf([...read, next], null)[0]?.detalhe).toBe(
      "Azul, Verde e Amazon, faturas de novembro e dezembro",
    );
  });

  it("does not take what the bank did not show for zero", () => {
    expect(purchases({ fatura: "2026-05" })).toMatchObject({ error: true });
    expect(purchases({ fatura: "2026-05" }).text).toContain("não é zero");
    expect(purchases({}, { ...data, bank: null }).error).toBe(true);
    expect(purchases({ termo: "loja que não existe" }).out).toMatchObject({
      total: 0,
      compras: [],
    });
  });

  it("cuts a long list and still adds up all of it", () => {
    const bank = data.bank as NonNullable<ProjectionResponse["bank"]>;
    const [first] = bank.checks;
    const line = first?.lines[0];
    if (!first || !line) throw new Error("fixture without purchases");
    const many = Array.from({ length: 200 }, () => ({ ...line, amount: cents(10_00) }));
    const long = { ...data, bank: { ...bank, checks: [{ ...first, lines: many }] } };
    const { out } = purchases({ fatura: BILL }, long as ProjectionResponse);
    expect(out.compras).toHaveLength(150);
    expect(out.total).toBe(2000);
    expect(out.aviso).toContain("de 200");
  });
});
