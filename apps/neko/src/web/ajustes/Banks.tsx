import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { api, type BanksResponse, reasonOf, type UserSettings } from "../api.ts";
import { Board } from "../Board.tsx";
import { CardAvatar } from "../CardAvatar.tsx";
import { readAtLabel } from "../format.ts";
import {
  IconAlert,
  IconBank,
  IconCard,
  IconCheck,
  IconChevron,
  IconPlus,
  IconUnlink,
} from "../icons.tsx";
import { Sheet } from "../Sheet.tsx";
import { DangerAction, Line } from "./parts.tsx";
import { cardText } from "./text.ts";

const MAX_BANKS = 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type BankCards = UserSettings["bankCards"];
type Item = BanksResponse["items"][number];
type Account = Item["accounts"][number];

const status = (i: Item) =>
  i.error
    ? "Não leu da última vez"
    : i.syncedAt
      ? `Lido ${readAtLabel(i.syncedAt)} · pelo Meu Pluggy`
      : "Ainda sem leitura · pelo Meu Pluggy";

/** The sheet's name for a bank card, or for one physical card on it; "" when not tied. */
const tiedTo = (cards: BankCards, accountId: string, number: string | null) =>
  cards.find((c) => c.accountId === accountId && c.cardNumber === number)?.card ?? "";

const tie = (cards: BankCards, accountId: string, number: string | null, card: string) => [
  ...cards.filter((c) => !(c.accountId === accountId && c.cardNumber === number)),
  ...(card ? [{ accountId, cardNumber: number, card }] : []),
];

const icon = (card: boolean) => (
  <span className="tile plain" aria-hidden="true">
    {card ? <IconCard /> : <IconBank />}
  </span>
);

/** The answer to "guarda ou dia a dia", changeable here after Para lançar asked it. */
const AccountUse = ({ a }: { a: Account }) => {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (use: "guardado" | "corrente") => api.accountUse(a.id, use),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const use = save.isPending ? save.variables : a.use;
  return (
    <label className="set-label">
      <Line
        lead={icon(false)}
        title={a.name}
        sub={use === "guardado" ? "O que vai para ela fica guardado" : "Pix e débito"}
        error={save.isError && reasonOf(save.error)}
      >
        <select
          className="set-select"
          value={use ?? ""}
          aria-disabled={save.isPending || undefined}
          onChange={(e) => {
            if (!save.isPending) save.mutate(e.target.value as "guardado" | "corrente");
          }}
        >
          {use === null && (
            <option value="" disabled>
              Escolher
            </option>
          )}
          <option value="corrente">Diário</option>
          <option value="guardado">Economia</option>
        </select>
      </Line>
    </label>
  );
};

/** Which card of the sheet a bank card is, or one physical card on it. */
const CardTie = ({
  a,
  number,
  cards,
  sheetCards,
}: {
  a: Account;
  number: string | null;
  cards: BankCards;
  sheetCards: readonly string[];
}) => {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationKey: ["bank-cards"],
    mutationFn: (card: string) => api.saveBankCards(tie(cards, a.id, number, card)),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  // Each one sends the whole list as it reads it, so a second one waits for the first.
  const saving = useIsMutating({ mutationKey: ["bank-cards"] }) > 0;
  const account = tiedTo(cards, a.id, null);
  return (
    <label className="set-label">
      <Line
        lead={icon(true)}
        title={number ? `Final ${number}` : a.name}
        sub={number ? "Titular ou adicional" : "Cartão de crédito"}
        error={save.isError && reasonOf(save.error)}
      >
        <select
          className="set-select"
          value={save.isPending ? save.variables : tiedTo(cards, a.id, number)}
          // This one keeps the keyboard while it saves; the others wait for it.
          disabled={saving && !save.isPending}
          aria-disabled={save.isPending || undefined}
          onChange={(e) => {
            if (!save.isPending) save.mutate(e.target.value);
          }}
        >
          {/* A physical card left untied counts as its card account does. */}
          <option value="">{number && account ? `Como ${account}` : "Não entra"}</option>
          {sheetCards.map((c) => (
            <option key={c} value={c}>
              {cardText(c)}
            </option>
          ))}
        </select>
      </Line>
    </label>
  );
};

const Bank = ({
  i,
  data,
  sheetCards,
}: {
  i: Item;
  data: BanksResponse;
  sheetCards: readonly string[];
}) => {
  const queryClient = useQueryClient();
  const unlink = useMutation({
    mutationFn: () =>
      api.saveBanks(
        data.items
          .filter((x) => x.itemId !== i.itemId)
          .map((x) => ({ itemId: x.itemId, label: x.label })),
      ),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  return (
    <article className="panel bank-set" aria-label={i.label}>
      <div className="set-line bank-head">
        <CardAvatar name={i.label} />
        <span className="nav-row-text">
          <b>{i.label}</b>
          <span className={i.error ? "error" : undefined}>{status(i)}</span>
        </span>
        <span className={i.error ? "confirmed off" : "confirmed"} aria-hidden="true">
          {i.error ? <IconAlert /> : i.syncedAt && <IconCheck />}
        </span>
      </div>
      {i.accounts.length > 0 && (
        <>
          <p className="bank-ask">Cada conta entra na planilha como</p>
          <ul className="set-rows">
            {i.accounts.flatMap((a) =>
              a.card
                ? // One line for the card account, and one per physical card when it has more.
                  [null, ...(a.cardNumbers.length > 1 ? a.cardNumbers : [])].map((n) => (
                    <li key={`${a.id}-${n}`}>
                      <CardTie a={a} number={n} cards={data.cards} sheetCards={sheetCards} />
                    </li>
                  ))
                : [
                    <li key={a.id}>
                      <AccountUse a={a} />
                    </li>,
                  ],
            )}
          </ul>
        </>
      )}
      <div className="bank-off">
        <DangerAction
          icon={<IconUnlink />}
          action={`Desconectar o ${i.label}`}
          question={`Desconectar o ${i.label}?`}
          detail="Para ligar de novo, é preciso o código da conexão no Meu Pluggy."
          confirm="Desconectar"
          busy={unlink.isPending}
          onConfirm={() => unlink.mutate()}
        />
        <p className="hint">Apaga do Neko o que veio deste banco. A planilha não muda.</p>
        {unlink.isError && (
          <p className="hint error" role="alert">
            {reasonOf(unlink.error)}
          </p>
        )}
      </div>
    </article>
  );
};

const LinkForm = ({ data, onDone }: { data: BanksResponse; onDone: () => void }) => {
  const id = useId();
  const queryClient = useQueryClient();
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [tried, setTried] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      api.saveBanks([
        ...data.items.map((x) => ({ itemId: x.itemId, label: x.label })),
        { itemId: code.trim(), label: label.trim() },
      ]),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onDone();
    },
  });
  const known = UUID.test(code.trim());
  // One line saying what is missing, once Ligar was pressed or a wrong code was typed.
  const why =
    code.trim() !== "" && !known
      ? "Esse código não parece o da conexão. Copie do Meu Pluggy, na lista das suas conexões."
      : tried && label.trim() === ""
        ? "Falta o nome do banco"
        : tried && !known
          ? "Falta o código da conexão, que fica no Meu Pluggy"
          : null;
  return (
    <form
      className="amount-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (known && label.trim() !== "" && !save.isPending) save.mutate();
      }}
    >
      <p className="muted">
        Conecte o banco no Meu Pluggy e copie de lá o código da conexão. O Neko só lê.
      </p>
      <label className="box-field">
        <span>Banco</span>
        <input
          placeholder="Ex.: Nubank"
          value={label}
          maxLength={40}
          autoComplete="off"
          onChange={(e) => setLabel(e.target.value)}
        />
      </label>
      <label className="box-field">
        <span>Código da conexão</span>
        <input
          placeholder="Do Meu Pluggy"
          value={code}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={code.trim() !== "" && !known}
          aria-describedby={`${id}-why`}
          onChange={(e) => setCode(e.target.value)}
        />
      </label>
      <p className="hint error" id={`${id}-why`} aria-live="polite">
        {save.isError ? reasonOf(save.error) : why}
      </p>
      <button type="submit" aria-disabled={save.isPending || undefined}>
        {save.isPending ? "Ligando…" : "Ligar"}
      </button>
    </form>
  );
};

/**
 * The banks linked in Meu Pluggy (specs/003-open-finance): when each was read, which card of the
 * sheet each bank card is, and whether each account keeps savings.
 */
export const Banks = ({ sheetCards }: { sheetCards: readonly string[] }) => {
  const list = useQuery({ queryKey: ["banks"], queryFn: api.banks });
  const [linking, setLinking] = useState(false);
  const data = list.data;
  if (!data?.items)
    return (
      <section className="panel">
        <p className="muted" role="status">
          {list.isPending ? "Procurando os bancos…" : "Os bancos não abriram."}{" "}
          {!list.isPending && (
            <button type="button" className="text-link" onClick={() => list.refetch()}>
              Tentar de novo
            </button>
          )}
        </p>
      </section>
    );
  const ids = data.items.map((i) => i.itemId);
  return (
    <>
      <Board
        panels={{
          ...Object.fromEntries(
            data.items.map((i) => [
              i.itemId,
              <Bank key={i.itemId} i={i} data={data} sheetCards={sheetCards} />,
            ]),
          ),
          more: (
            <div className="set-group">
              {data.items.length < MAX_BANKS && (
                <button
                  type="button"
                  className="panel nav-row add-row"
                  aria-haspopup="dialog"
                  onClick={() => setLinking(true)}
                >
                  <span className="tile neutral" aria-hidden="true">
                    <IconPlus />
                  </span>
                  <span className="nav-row-text">
                    <b>{data.items.length === 0 ? "Ligar um banco" : "Ligar outro banco"}</b>
                    <span>Pelo Meu Pluggy, só leitura</span>
                  </span>
                  <IconChevron />
                </button>
              )}
              <p className="footnote">O Neko só lê os bancos. Nada sai da sua conta por aqui.</p>
            </div>
          ),
        }}
        two={[
          [...ids.filter((_, k) => k % 2 === 0), ...(ids.length % 2 === 0 ? ["more"] : [])],
          [...ids.filter((_, k) => k % 2 === 1), ...(ids.length % 2 === 1 ? ["more"] : [])],
        ]}
      />
      <Sheet
        open={linking}
        title={data.items.length === 0 ? "Ligar um banco" : "Ligar outro banco"}
        onClose={() => setLinking(false)}
      >
        <LinkForm data={data} onDone={() => setLinking(false)} />
      </Sheet>
    </>
  );
};
