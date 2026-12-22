import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { OwedView } from "../../shared/screens.ts";
import { api } from "../api.ts";
import { Board } from "../Board.tsx";
import { CardAvatar } from "../CardAvatar.tsx";
import { BigMoney } from "../Figures.tsx";
import { bankLineName, capitalize, money, plainMoney, shortDate } from "../format.ts";
import { IconShare } from "../icons.tsx";
import { PersonAvatar, personStyle, usePerson } from "../PersonAvatar.tsx";
import { useValuesHidden } from "../privacy.ts";
import { Sheet } from "../Sheet.tsx";
import { ItemHead, OwnerForm } from "./Owner.tsx";
import { RowBody } from "./Row.tsx";
import { Segments } from "./Segments.tsx";
import { monthOf, monthYear, plural } from "./text.ts";

type Item = OwedView["items"][number];

const split = (i: Item) => i.part < i.amount;

const isPlan = (i: Item) => i.installment !== null && i.installments !== null && i.installments > 1;

/** `Parcela 3 de 6 · metade`, `2 out · inteira`: which charge it is, and how much of it. */
const itemMeta = (i: Item) =>
  capitalize(
    [
      isPlan(i)
        ? `parcela ${i.installment} de ${i.installments}`
        : i.date
          ? shortDate(i.date)
          : null,
      !split(i)
        ? "inteira"
        : i.part === Math.round(i.amount / 2)
          ? "metade"
          : `parte de ${money(i.amount)}`,
    ]
      .filter(Boolean)
      .join(" · "),
  );

/** `12/12`, the way a message writes a day. */
const slashDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * What the owner sends the person, word for word: each line of the month with its value, and the
 * total. Plain amounts even while the screen hides them: he chose to send it.
 */
const messageOf = (o: OwedView, month: string) =>
  [
    `Oi, ${o.person}! Sua parte nas faturas de ${monthOf(month)}:`,
    ...o.cards.map((c) => `• ${c.card}: ${plainMoney(c.amount)} (vence ${slashDate(c.due)})`),
    ...o.items.map((i) => {
      const what = isPlan(i)
        ? ` (parcela ${i.installment} de ${i.installments})`
        : split(i)
          ? ` (sua parte de ${plainMoney(i.amount)})`
          : "";
      return `• ${bankLineName(i)}${what}: ${plainMoney(i.part)}`;
    }),
    `Total: ${plainMoney(o.total)}`,
  ].join("\n");

/**
 * One person's month on the owner's bills (Faturas › a person), as Splitwise shows a friend's
 * balance: what they owe on top and the message to send them, then their own card's bill and their
 * purchases on the owner's cards, and when their part enters the sheet. Neko sends nothing by
 * itself: the phone's share sheet does, on the owner's tap.
 */
export const Person = ({
  o,
  month,
  people,
}: {
  o: OwedView;
  month: string;
  people: readonly string[];
}) => {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<Item | null>(null);
  // After a tap with no share sheet: the text was copied, or it is shown to copy by hand.
  const [sent, setSent] = useState<"copied" | "by-hand" | null>(null);
  // Its amounts in the open: with the values hidden, only once asked for.
  const [shown, setShown] = useState(false);
  const hidden = useValuesHidden();
  const who = usePerson(o.person);
  const when = useMutation({
    mutationFn: (onArrival: boolean) => api.markPerson(o.person, onArrival),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["projection"] }),
  });
  const onArrival = when.isPending ? when.variables : o.onArrival;
  const send = async () => {
    const text = messageOf(o, month);
    setSent(null);
    setShown(false);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setSent("copied");
    } catch (e) {
      // Closing the share sheet is not a failure; anything else shows the text to copy by hand.
      if (!(e instanceof DOMException && e.name === "AbortError")) setSent("by-hand");
    }
  };
  const top = (
    <section className="person-card" style={personStyle(who?.color ?? "teal")}>
      <div className="person-card-head">
        <PersonAvatar name={o.person} />
        <h2>Nas faturas de {monthOf(month)}</h2>
      </div>
      <BigMoney cents={o.total} tone="plain" />
      {o.later > 0 && (
        <p>
          Depois de {monthOf(month)} ainda vêm {money(o.later)} em parcelas
          {o.until ? `, até ${monthYear(o.until)}` : ""}.
        </p>
      )}
      {who?.phone ? (
        // Their own conversation, with the message written and nothing sent.
        <a
          className="button send"
          href={`https://wa.me/${who.phone}?text=${encodeURIComponent(messageOf(o, month))}`}
          target="_blank"
          rel="noreferrer"
        >
          <IconShare />
          Mandar a conta para {o.person}
        </a>
      ) : (
        <button type="button" className="send" onClick={send}>
          <IconShare />
          Mandar a conta para {o.person}
        </button>
      )}
      <div aria-live="polite">
        {sent && (
          <p>
            {sent === "copied"
              ? "Mensagem copiada. Cole no WhatsApp ou onde preferir."
              : "Não deu para abrir o compartilhar. Copie a mensagem abaixo."}
          </p>
        )}
      </div>
      {/* Only when the share failed: the text to copy by hand, amounts and all. */}
      {sent === "by-hand" &&
        (hidden && !shown ? (
          <button type="button" className="text-link" onClick={() => setShown(true)}>
            Mostrar a mensagem, com os valores
          </button>
        ) : (
          <pre className="message">{messageOf(o, month)}</pre>
        ))}
    </section>
  );
  const rows = o.cards.length + o.items.length;
  const lines = rows > 0 && (
    <section className="stack">
      <div className="section-head">
        <h2>
          {o.items.length > 0
            ? "Nos seus cartões"
            : `${o.cards.length > 1 ? "Nos cartões" : "No cartão"} de ${o.person}`}
        </h2>
        {o.items.length > 0 && (
          <span className="meta">{plural(o.items.length, "compra", "compras")}</span>
        )}
      </div>
      <ul className="panel rows lead">
        {o.cards.map((c) => (
          <li key={c.card} className="buy">
            <Link
              className="row-link"
              to="/faturas"
              search={{ m: month, cartao: c.card }}
              aria-label={`${c.card}, ${money(c.amount)}, fatura inteira, vence ${shortDate(c.due)}: abrir a fatura`}
            >
              <RowBody
                icon={<CardAvatar name={c.card} />}
                name={c.card}
                value={money(c.amount)}
                meta={`Fatura inteira · vence ${shortDate(c.due)}`}
              />
            </Link>
          </li>
        ))}
        {o.items.map((i) => (
          <li key={`${i.key}|${i.card}|${i.description}|${i.date}`} className="buy">
            <button
              type="button"
              className="row-link"
              aria-haspopup="dialog"
              aria-label={`${bankLineName(i)}, ${money(i.part)}, ${i.card}, ${itemMeta(i)}: de quem é`}
              onClick={() => setPicked(i)}
            >
              <RowBody
                icon={<CardAvatar name={i.card} />}
                name={bankLineName(i)}
                value={money(i.part)}
                meta={itemMeta(i)}
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
  const enters = (
    <section className="stack">
      <Segments
        legend={`A parte de ${o.person} entra na planilha`}
        headed
        busy={when.isPending}
        value={onArrival ? "pix" : "due"}
        onChange={(k) => when.mutate(k === "pix")}
        options={[
          { key: "due", label: "No vencimento" },
          { key: "pix", label: "Quando o Pix cair" },
        ]}
      />
      {when.isError && (
        <p className="warn" role="alert">
          Não salvou.{" "}
          <button type="button" className="text-link" onClick={() => when.mutate(when.variables)}>
            Tentar de novo
          </button>
        </p>
      )}
    </section>
  );
  return (
    <>
      <Board panels={{ top, lines, enters }} two={[["top"], ["lines", "enters"]]} />
      <Sheet
        open={picked !== null}
        title="De quem é?"
        item={
          picked && (
            <ItemHead
              description={picked.description}
              name={bankLineName(picked)}
              meta={[
                picked.card,
                isPlan(picked)
                  ? `parcela ${picked.installment} de ${picked.installments}`
                  : picked.date && shortDate(picked.date),
                split(picked) && "valor inteiro",
              ]
                .filter(Boolean)
                .join(" · ")}
              amount={picked.amount}
            />
          )
        }
        onClose={() => setPicked(null)}
      >
        {picked && (
          <OwnerForm
            markKey={picked.key}
            amount={picked.amount}
            current={{ person: o.person, share: split(picked) ? picked.part : null }}
            installment={picked.installment}
            installments={picked.installments}
            monthly={picked.key.endsWith("|mensal")}
            people={people}
            onDone={() => setPicked(null)}
          />
        )}
      </Sheet>
    </>
  );
};
