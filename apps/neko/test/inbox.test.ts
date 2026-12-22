import { localDate, type PointsEvent, pointsLedger } from "@neko/engine";
import { describe, expect, it } from "vitest";
import type { StatementAnswer } from "../src/shared/types.ts";
import type { Env } from "../src/worker/env.ts";
import {
  allowedSender,
  billerOf,
  mailedBill,
  mailedConta,
  mailedPoints,
  receiveEmail,
} from "../src/worker/inbox.ts";
import { sqliteD1 } from "./d1.ts";

// Invented addresses (public repo).
const OWNER = "dono@example.com";
const PDF = btoa("%PDF-1.7 fatura inventada");

const mime = (from: string, attachment: boolean) =>
  [
    `From: ${from}`,
    "To: fatura@neko.example",
    "Subject: Sua fatura chegou",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="b"',
    "",
    "--b",
    "Content-Type: text/plain; charset=utf-8",
    "",
    "Segue a fatura.",
    ...(attachment
      ? [
          "--b",
          'Content-Type: application/pdf; name="fatura.pdf"',
          "Content-Transfer-Encoding: base64",
          'Content-Disposition: attachment; filename="fatura.pdf"',
          "",
          PDF,
        ]
      : []),
    "--b--",
    "",
  ].join("\r\n");

const message = (from: string, attachment = true) => {
  const rejected: string[] = [];
  return {
    rejected,
    from,
    raw: new Response(mime(from, attachment)).body as ReadableStream<Uint8Array>,
    setReject: (reason: string) => {
      rejected.push(reason);
    },
  };
};

const env = { ALLOWED_EMAILS: ` ${OWNER} ,outro@example.com` } as unknown as Env;

const taker = () => {
  const taken: unknown[] = [];
  const take = async (_env: Env, body: unknown): Promise<StatementAnswer> => {
    taken.push(body);
    return { read: true, due: "2026-12-12", cards: 2, lines: 10, added: [] };
  };
  return { taken, take };
};

describe("fatura@: the bill by e-mail", () => {
  it("takes the bank and the owner's own forwarding, nobody else", () => {
    expect(allowedSender("Dono@Example.com", [OWNER])).toBe(true);
    expect(allowedSender("faturas@cartoes.bradesco.com.br", [OWNER])).toBe(true);
    expect(allowedSender("faturabradescard@infobradesco.com.br", [OWNER])).toBe(true);
    expect(allowedSender("todomundo@nubank.com.br", [OWNER])).toBe(true);
    expect(allowedSender("faturas@bradesco.com.br.golpe.com", [OWNER])).toBe(false);
    expect(allowedSender("faturas@golpeinfobradesco.com.br", [OWNER])).toBe(false);
    expect(allowedSender("alguem@example.com", [OWNER])).toBe(false);
  });

  it("takes the owner's Gmail filter, which forwards with a tagged sender", () => {
    expect(allowedSender("dono+caf_=fatura=neko.example@example.com", [OWNER])).toBe(true);
    expect(allowedSender("outro+caf_=fatura=neko.example@example.com", [OWNER])).toBe(false);
  });

  it("reads each PDF attached, as one sent from Faturas", async () => {
    const { taken, take } = taker();
    const m = message(OWNER);
    await receiveEmail(m, env, take);
    expect(taken).toEqual([{ pdf: PDF }]);
    expect(m.rejected).toEqual([]);
  });

  it("refuses a stranger writing as the bank, by the From the bank's DMARC protects", async () => {
    // The envelope sender is not covered by the bank's DMARC policy (a subdomain without SPF is
    // not rejected); the From header is, so both must be allowed.
    const { taken, take } = taker();
    const m = {
      ...message("aviso@faturas.nubank.com.br"),
      raw: new Response(mime("alguem@example.com", true)).body as ReadableStream<Uint8Array>,
    };
    await receiveEmail(m, env, take);
    expect(taken).toEqual([]);
    expect(m.rejected).toHaveLength(1);
  });

  it("refuses a stranger and reads nothing", async () => {
    const { taken, take } = taker();
    const m = message("alguem@example.com");
    await receiveEmail(m, env, take);
    expect(taken).toEqual([]);
    expect(m.rejected).toHaveLength(1);
  });

  it("reads nothing from an e-mail without a PDF, or from Gmail's forwarding check", async () => {
    const { taken, take } = taker();
    await receiveEmail(message(OWNER, false), env, take);
    await receiveEmail(message("forwarding-noreply@google.com"), env, take);
    expect(taken).toEqual([]);
  });
});

// A card bank outside Open Finance (Nubank) writes the closed bill's total in the e-mail itself.
const closingMime = (from: string, html: string) =>
  [
    `From: ${from}`,
    "To: fatura@neko.example",
    "Subject: Sua fatura fechou",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="b"',
    "",
    "--b",
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    html,
    "--b",
    'Content-Type: application/pdf; name="fatura.pdf"',
    "Content-Transfer-Encoding: base64",
    'Content-Disposition: attachment; filename="fatura.pdf"',
    "",
    PDF,
    "--b--",
    "",
  ].join("\r\n");

const CLOSED =
  "<div><strong>Olá, Fulano.</strong><br><br>A fatura do seu cartão de crédito Nubank com vencimento no dia 2 de dezembro fechou no valor de R$&nbsp;1.234,56.<br><br>O pagamento já está agendado.</div>";

describe("fatura@: a bill that comes as the e-mail's own words", () => {
  const today = localDate("2026-11-25");

  it("reads the card, the due day and the total, in the year closest to the day it came", () => {
    expect(mailedBill(CLOSED, today)).toEqual({ card: "Nubank", due: "2026-12-02", total: 123456 });
    const january = CLOSED.replace("2 de dezembro", "2 de janeiro").replace("1.234,56", "4,08");
    expect(mailedBill(january, localDate("2026-12-27"))).toEqual({
      card: "Nubank",
      due: "2027-01-02",
      total: 408,
    });
    // Accents written as HTML entities read the same.
    const encoded = CLOSED.replace("cartão de crédito", "cart&atilde;o de cr&eacute;dito").replace(
      "2 de dezembro",
      "10 de mar&ccedil;o",
    );
    expect(mailedBill(encoded, localDate("2027-02-28"))).toEqual({
      card: "Nubank",
      due: "2027-03-10",
      total: 123456,
    });
    expect(mailedBill("Segue a fatura.", today)).toBeNull();
  });

  it("keeps it without reading the PDF, and a later e-mail for the same bill replaces it", async () => {
    const db = sqliteD1();
    const { taken, take } = taker();
    const send = (html: string) => ({
      from: "todomundo@nubank.com.br",
      raw: new Response(closingMime("todomundo@nubank.com.br", html))
        .body as ReadableStream<Uint8Array>,
      setReject: () => {},
    });
    const withDb = { ...env, DB: db } as unknown as Env;
    const now = new Date("2026-11-25T12:00:00Z");
    await receiveEmail(send(CLOSED), withDb, take, now);
    await receiveEmail(send(CLOSED.replace("1.234,56", "1.300,00")), withDb, take, now);
    expect(taken).toEqual([]);
    expect(db.sqlite.prepare("SELECT card, due_date, total FROM mailed_bill").all()).toEqual([
      { card: "Nubank", due_date: "2026-12-02", total: 130000 },
    ]);
  });
});

// A biller the owner set in BILL_SENDERS (light, phone) writes the value and due day in the e-mail.
const BILLER = "contas@luzdovale.example";
const withBillers = { ...env, BILL_SENDERS: "luzdovale.example, fonix.example" } as unknown as Env;

const billMime = (from: string, text: string) =>
  [
    `From: ${from}`,
    "To: fatura@neko.example",
    "Subject: Sua conta chegou",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="b"',
    "",
    "--b",
    "Content-Type: text/plain; charset=utf-8",
    "",
    text,
    "--b",
    'Content-Type: application/pdf; name="conta.pdf"',
    "Content-Transfer-Encoding: base64",
    'Content-Disposition: attachment; filename="conta.pdf"',
    "",
    PDF,
    "--b--",
    "",
  ].join("\r\n");

const LIGHT = "Olá, Fulano. Sua conta de outubro: Vencimento: 15/11/2026 Valor a pagar: R$ 187,60";

describe("fatura@: a bill from a biller the owner set", () => {
  it("reads the due day and the value, however the biller lays them out", () => {
    expect(mailedConta(LIGHT)).toEqual({ due: "2026-11-15", total: 18760 });
    expect(mailedConta("DATA DE VENCIMENTO | 01/12/2026 | TOTAL A PAGAR | 1.062,50")).toEqual({
      due: "2026-12-01",
      total: 106250,
    });
    expect(mailedConta("Valor da fatura: R$ 62,50 Data de vencimento: 01/12/2026")).toEqual({
      due: "2026-12-01",
      total: 6250,
    });
    // A dunning notice with no due day is not a bill.
    expect(mailedConta("TOTAL A PAGAR R$ 187,60")).toBeNull();
  });

  it("names the biller by its domain, only for the senders the owner set", () => {
    const billers = ["luzdovale.example", "fonix.example"];
    expect(billerOf(BILLER, billers)).toBe("Luzdovale");
    expect(billerOf("Conta@Mail.Fonix.example", billers)).toBe("Fonix");
    expect(billerOf("contas@luzdovale.example.golpe.example", billers)).toBeNull();
    expect(billerOf("alguem@example.com", billers)).toBeNull();
    expect(allowedSender(BILLER, [OWNER], billers)).toBe(true);
    expect(allowedSender(BILLER, [OWNER])).toBe(false);
  });

  it("keeps it without reading the PDF, from the biller or forwarded by the owner", async () => {
    const db = sqliteD1();
    const { taken, take } = taker();
    const send = (from: string, text: string) => ({
      from,
      raw: new Response(billMime(from, text)).body as ReadableStream<Uint8Array>,
      setReject: () => {},
    });
    const withDb = { ...withBillers, DB: db } as unknown as Env;
    const now = new Date("2026-10-20T12:00:00Z");
    await receiveEmail(send(BILLER, LIGHT), withDb, take, now);
    // Forwarded by hand: the biller is the one in the forwarded header.
    const forwarded = `---------- Forwarded message ---------\nFrom: <no-reply@fonix.example>\nDate: Mon, 19 Oct 2026\n\nData de vencimento: 01/12/2026 Valor da fatura: R$ 62,50`;
    await receiveEmail(send(OWNER, forwarded), withDb, take, now);
    // From a biller nobody set, or a notice without a due day: nothing kept, no PDF read either.
    await receiveEmail(send(BILLER, "TOTAL A PAGAR R$ 187,60"), withDb, take, now);
    expect(taken).toEqual([]);
    expect(
      db.sqlite.prepare("SELECT biller, due_date, total, read_at FROM mailed_conta").all(),
    ).toEqual([
      { biller: "Luzdovale", due_date: "2026-11-15", total: 18760, read_at: now.toISOString() },
      { biller: "Fonix", due_date: "2026-12-01", total: 6250, read_at: now.toISOString() },
    ]);
  });
});

// Livelo writes the points in the e-mail: invented numbers and people (public repo).
const LIVELO = "livelo@mail.infolivelo.com.br";
const SALDO = `Caso não esteja visualizando corretamente esta mensagem
https://click.livelo.example/?qs=ABC
acesse aqui

 Saldo em 14/09/2026:
 10.000 pts

 Fulano, pode comemorar!

 Você ganhou 1.500 pontos Livelo
 com o pagamento da fatura do seu
 cartão de crédito Banco do Brasil este mês!

 Pontos recebidos no mês:

 1.500 pts

 Saldo total:

 10.000 pts`;
const CREDITO = `Você recebeu pontos Livelo da compra realizada no parceiro Uber Do
Brasil!
Nº do pedido Livelo: 00000000-0000-4000-8000-000000000000
Data do pedido: 16/09/2026

Pontos recebidos
6 pts
Saldo total em :
pts`;
const PAGSTIX = `Olá Fulano, recebemos seu pedido no PagStix!
Numero do pedido
w1
Data do pedido
17/09/2026
Pontos
2.000`;
const AMAZON = `Seu pedido na Amazon Brasil usando pontos Livelo foi realizado com sucesso!
Nº do pedido: 1 Data do pedido: 18/09/2026 Valor total: 4.000 pontos`;
const CANCELADO = `Fulano, seu pedido na Amazon Brasil usando pontos Livelo foi cancelado pelo parceiro.
Os pontos serão devolvidos. Nº do pedido: 1 Valor total: 4.000 pontos`;

describe("fatura@: what Livelo says about the points", () => {
  const at = new Date("2026-09-19T01:30:00Z");
  const base = { at: at.toISOString(), balance: null };

  it("reads the month's card points with the official balance, one card per e-mail", () => {
    expect(mailedPoints(SALDO, at)).toEqual({
      ...base,
      kind: "saldo",
      date: "2026-09-14",
      who: "Banco do Brasil",
      points: 1_500,
      balance: 10_000,
    });
    // The same words out of the HTML alone.
    const html =
      "<p>Saldo em 14/09/2026:<br> <span style='color: #000'> 10.000 pts</span></p><p>Voc&ecirc; ganhou 8 pontos Livelo\n com o pagamento da fatura do seu cart&atilde;o de cr&eacute;dito Bradesco este m&ecirc;s!</p>";
    expect(mailedPoints(html, at)).toMatchObject({ who: "Bradesco", points: 8, balance: 10_000 });
  });

  it("reads points from a purchase, an exchange and a cancelled one", () => {
    expect(mailedPoints(CREDITO, at)).toEqual({
      ...base,
      kind: "credito",
      date: "2026-09-16",
      who: "Uber",
      points: 6,
    });
    expect(mailedPoints(PAGSTIX, at)).toEqual({
      ...base,
      kind: "troca",
      date: "2026-09-17",
      who: "PagStix",
      points: 2_000,
    });
    expect(mailedPoints(AMAZON, at)).toEqual({
      ...base,
      kind: "troca",
      date: "2026-09-18",
      who: "Amazon",
      points: 4_000,
    });
    // With no day in the words, it is the day the e-mail was written, in São Paulo.
    expect(mailedPoints(CANCELADO, at)).toEqual({
      ...base,
      kind: "devolucao",
      date: "2026-09-18",
      who: "Amazon",
      points: 4_000,
    });
  });

  it("reads nothing from an offer, or from an e-mail with the number missing", () => {
    expect(mailedPoints("Ganhe até 10 pontos por real no parceiro!", at)).toBeNull();
    expect(mailedPoints(CREDITO.replace("6 pts", ""), at)).toBeNull();
    expect(mailedPoints(SALDO.replace("Saldo em", "Saldo de"), at)).toBeNull();
    // Half a number is no number.
    expect(mailedPoints(PAGSTIX.replace("2.000", "<b>2</b>.000"), at)).toBeNull();
    expect(mailedPoints(PAGSTIX.replace("2.000", "<b>12</b>.000"), at)).toBeNull();
  });

  const livelo = (from: string, id: string, date: string, text: string) => ({
    from,
    raw: new Response(
      [
        "From: Livelo <livelo@mail.infolivelo.com.br>",
        `Message-ID: <${id}@livelo.example>`,
        `Date: ${date}`,
        "Subject: Pontos",
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=utf-8",
        "Content-Transfer-Encoding: 8bit",
        "",
        text,
      ].join("\r\n"),
    ).body as ReadableStream<Uint8Array>,
    setReject: () => {
      throw new Error("refused");
    },
  });

  it("keeps each e-mail once, in the order Livelo wrote them, and the balance follows", async () => {
    const db = sqliteD1();
    const { taken, take } = taker();
    const withDb = { ...env, DB: db } as unknown as Env;
    const now = new Date("2026-09-20T12:00:00Z");
    const filter = "dono+caf_=fatura=neko.example@example.com";
    const credit = () => livelo(filter, "b", "Wed, 16 Sep 2026 20:00:00 -0300", CREDITO);
    await receiveEmail(credit(), withDb, take, now);
    await receiveEmail(
      livelo(LIVELO, "a", "Tue, 15 Sep 2026 02:00:00 -0300", SALDO),
      withDb,
      take,
      now,
    );
    await receiveEmail(credit(), withDb, take, now);
    await receiveEmail(
      livelo(filter, "c", "Thu, 17 Sep 2026 09:00:00 -0300", "Ofertas da semana"),
      withDb,
      take,
      now,
    );
    expect(taken).toEqual([]);
    const rows = db.sqlite
      .prepare("SELECT kind, at, date, who, points, balance FROM livelo_event ORDER BY at")
      .all() as unknown as PointsEvent[];
    expect(rows.map((r) => [r.kind, r.at])).toEqual([
      ["saldo", "2026-09-15T05:00:00.000Z"],
      ["credito", "2026-09-16T23:00:00.000Z"],
    ]);
    expect(pointsLedger(rows, localDate("2026-09-20"))?.balance).toBe(10_006);
  });

  it("takes only Livelo's own domain", () => {
    expect(allowedSender(LIVELO, [OWNER])).toBe(true);
    expect(allowedSender("livelo@infolivelo.com.br.golpe.example", [OWNER])).toBe(false);
    expect(allowedSender("livelo@golpeinfolivelo.com.br", [OWNER])).toBe(false);
  });
});
