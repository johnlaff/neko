import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useId, useState } from "react";
import { AmountInput } from "../AmountInput.tsx";
import { api } from "../api.ts";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { money, toCents } from "../format.ts";
import { Segments } from "./Segments.tsx";
import { SplitBar } from "./SplitBar.tsx";
import { initialOf, personInitial } from "./text.ts";

type Whose = "mine" | "split" | "theirs";

/** What the sheet is about, in its head: the purchase's icon, name, line and value. */
export const ItemHead = ({
  description,
  fallback,
  name,
  meta,
  amount,
}: {
  description: string;
  /** The icon where no kind of purchase fits; else its first letter. */
  fallback?: ReactNode;
  name: string;
  meta: string;
  amount: number;
}) => (
  <div className="item-head">
    <span className="avatar" aria-hidden="true">
      <CategoryIcon text={description} fallback={fallback ?? initialOf(name)} />
    </span>
    <div className="row-lines">
      <div className="row-line">
        <h2>{name}</h2>
        <b>{money(amount)}</b>
      </div>
      <span className="meta">{meta}</span>
    </div>
  </div>
);

/** How far the choice reaches, after the amount: `, nesta e nas próximas 3 parcelas`. */
const reach = (installment: number | null, installments: number | null, monthly: boolean) => {
  if (monthly) return ", todo mês";
  if (installment === null || installments === null || installments <= 1) return "";
  // A plan whose first parcel is on a later bill.
  if (installment === 0) return `, nas ${installments} parcelas`;
  const next = installments - installment;
  if (next <= 0) return ", nesta última parcela";
  return next === 1 ? ", nesta e na próxima parcela" : `, nesta e nas próximas ${next} parcelas`;
};

/**
 * Whose a purchase is (Faturas › De quem é?): the owner's, split with someone, or all theirs. The
 * person is the one named last until changed, and a split starts at half, as Splitwise and Monarch
 * open. A parcel takes its whole plan along and a subscription every month of the same value, so
 * later bills follow. Only the owner's part counts in the ceiling; the other part waits in Para
 * lançar as an Entrada.
 */
export const OwnerForm = ({
  markKey,
  amount,
  current,
  installment = null,
  installments,
  monthly,
  people,
  onDone,
}: {
  /** The mark it is saved under (engine `ownerKey`, or `monthlyKey` for a subscription). */
  markKey: string;
  /** One charge, in cents. */
  amount: number;
  current: { readonly person: string; readonly share: number | null } | null;
  /** Which parcel this is, of how many: 0 before the first one. */
  installment?: number | null;
  installments: number | null;
  /** A subscription: the mark holds for every month it charges this value. */
  monthly: boolean;
  people: readonly string[];
  onDone: () => void;
}) => {
  const id = useId();
  const queryClient = useQueryClient();
  const known = current?.share != null && current.share < amount ? current.share : null;
  // A subscription is opened here to be split ("Dividir com alguém"), so it starts there.
  const [whose, setWhose] = useState<Whose>(
    current ? (known === null ? "theirs" : "split") : monthly ? "split" : "mine",
  );
  const [person, setPerson] = useState<string | null>(current?.person ?? people[0] ?? null);
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState("");
  const [half, setHalf] = useState(known === null || known === Math.round(amount / 2));
  const [typed, setTyped] = useState(
    known !== null ? (known / 100).toFixed(2).replace(".", ",") : "",
  );
  const save = useMutation({
    mutationFn: (mark: { person: string | null; share: number | null }) =>
      api.markOwner(markKey, mark.person, mark.share),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["projection"] });
      onDone();
    },
  });

  // Nobody named yet, or a new name asked for: the field in the person's place.
  const naming = person === null;
  const who = person ?? (name.trim() || null);
  const typedCents = toCents(typed);
  const part =
    whose === "mine" ? 0 : whose === "theirs" ? amount : half ? Math.round(amount / 2) : typedCents;
  const tooBig = whose === "split" && !half && typedCents !== null && typedCents >= amount;
  const valid =
    whose === "mine" ||
    (who !== null && part !== null && part > 0 && (whose === "theirs" || part < amount));
  const far = reach(installment, installments, monthly);
  const says =
    whose === "theirs"
      ? `Fica fora do seu teto${far}.`
      : part === null || tooBig || (whose === "split" && part <= 0)
        ? null
        : `${money(amount - part)} no seu teto${far}.`;

  return (
    <form
      className="owner-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || save.isPending) return;
        if (whose === "mine") {
          if (current === null) onDone();
          else save.mutate({ person: null, share: null });
          return;
        }
        const share = whose === "split" ? part : null;
        if (current && who === current.person && share === known) onDone();
        else save.mutate({ person: who, share });
      }}
    >
      <Segments<Whose>
        legend="De quem é?"
        headed
        value={whose}
        onChange={setWhose}
        options={[
          { key: "mine", label: "Minha" },
          { key: "split", label: "Dividida" },
          { key: "theirs", label: "Outra pessoa" },
        ]}
      />
      {whose !== "mine" &&
        (naming ? (
          <div className="owner-name">
            <input
              aria-label="Nome da pessoa"
              placeholder="Nome da pessoa"
              autoCapitalize="words"
              autoComplete="off"
              maxLength={40}
              // biome-ignore lint/a11y/noAutofocus: the name is the next thing to type after the choice.
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {people.length > 0 && (
              <button
                type="button"
                className="text-link"
                onClick={() => setPerson(current?.person ?? people[0] ?? null)}
              >
                Voltar
              </button>
            )}
          </div>
        ) : (
          <div className="owner-person">
            <span className="avatar person" aria-hidden="true">
              {personInitial(person)}
            </span>
            <b>{person}</b>
            <button
              type="button"
              className="text-link"
              aria-expanded={picking}
              onClick={() => setPicking((x) => !x)}
            >
              Trocar
            </button>
          </div>
        ))}
      {whose !== "mine" && !naming && picking && (
        <fieldset className="chip-radios owner-who">
          <legend className="sr-only">Com quem</legend>
          {people.map((p) => (
            <label key={p} className="chip-radio">
              <input
                type="radio"
                name={`${id}-who`}
                checked={person === p}
                onChange={() => setPerson(p)}
              />
              {p}
            </label>
          ))}
          <button
            type="button"
            className="chip-button"
            onClick={() => {
              setPicking(false);
              setPerson(null);
            }}
          >
            Novo nome
          </button>
        </fieldset>
      )}
      {whose === "split" && (
        <>
          <fieldset className="chip-radios owner-modes">
            <legend className="sr-only">Quanto {who ?? "a outra pessoa"} paga</legend>
            {(
              [
                [true, "Metade"],
                [false, "Outro valor"],
              ] as const
            ).map(([k, label]) => (
              <label key={label} className="chip-radio">
                <input
                  type="radio"
                  name={`${id}-mode`}
                  checked={half === k}
                  onChange={() => setHalf(k)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          {!half && (
            <label className="owner-amount">
              <span>{who ?? "A pessoa"} paga</span>
              <span className="affix">
                R$
                <AmountInput
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  aria-invalid={tooBig || undefined}
                  aria-describedby={tooBig ? `${id}-big` : undefined}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                />
              </span>
            </label>
          )}
          {tooBig && (
            <p id={`${id}-big`} className="hint error" role="alert">
              A parte precisa ser menor que {money(amount)}.
            </p>
          )}
          {part !== null && part > 0 && part < amount && (
            <SplitBar
              mine={{ label: "Você", amount: amount - part }}
              theirs={[{ label: who ?? "A pessoa", amount: part }]}
            />
          )}
        </>
      )}
      {says && <p className="hint owner-note">{says}</p>}
      <button type="submit" disabled={!valid || save.isPending}>
        {save.isPending ? "Salvando…" : "Salvar"}
      </button>
      {save.isError && (
        <p className="warn" role="alert">
          Não salvou. Tente Salvar de novo.
        </p>
      )}
    </form>
  );
};
