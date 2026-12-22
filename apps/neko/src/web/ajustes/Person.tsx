import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { PERSON_COLORS, type PersonColor, phoneOf, phoneText } from "../../shared/people.ts";
import type { AjustesView } from "../../shared/screens.ts";
import { ApiError, api, type UserSettings } from "../api.ts";
import { CardAvatar } from "../CardAvatar.tsx";
import { IconCamera, IconCheck } from "../icons.tsx";
import { OwnAvatar, PersonAvatar, personStyle } from "../PersonAvatar.tsx";
import { OWN, photoOf, setPhoto, squareOf } from "../photos.ts";
import { sameSession } from "../signedIn.ts";
import { moveOpened } from "./opened.ts";
import { DangerAction, NOT_SAVED, SwitchLine, usePatch, useSaved } from "./parts.tsx";
import { cardText } from "./text.ts";

/** The photo on top, in a round frame, and the way to choose, change or take it off. */
const PhotoPicker = ({
  photo,
  onPick,
  children,
}: {
  photo: string | null;
  onPick: (photo: string | null) => void;
  children: ReactNode;
}) => {
  const input = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState(false);
  const choose = () => input.current?.click();
  return (
    <div className="photo-picker">
      <button
        type="button"
        className="photo-frame"
        tabIndex={-1}
        aria-hidden="true"
        onClick={choose}
      >
        {children}
        <span className="photo-badge">
          <IconCamera />
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const [file] = e.target.files ?? [];
          // The same picture picked again is a pick too.
          e.target.value = "";
          if (!file) return;
          setFailed(false);
          try {
            onPick(await squareOf(file));
          } catch {
            setFailed(true);
          }
        }}
      />
      <span className="photo-acts">
        <button type="button" className="text-link" onClick={choose}>
          {photo ? "Trocar foto" : "Escolher foto"}
        </button>
        {photo && (
          <button type="button" className="text-link" onClick={() => onPick(null)}>
            Tirar foto
          </button>
        )}
      </span>
      <p className={failed ? "hint error" : "hint"} role={failed ? "alert" : undefined}>
        {failed
          ? "Não deu para abrir essa imagem. Escolha outra."
          : "A foto fica só neste aparelho."}
      </p>
    </div>
  );
};

/** The owner's own page: the name and the photo. */
export const You = ({ settings, onDone }: { settings: UserSettings; onDone: () => void }) => {
  const [name, setName] = useState(settings.ownName);
  const [photo, setOwnPhoto] = useState(() => photoOf(OWN));
  const save = usePatch();
  return (
    <form
      className="set-page person-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (save.isPending) return;
        save.mutate(
          { ownName: name.trim() },
          {
            onSuccess: () => {
              setPhoto(OWN, photo);
              onDone();
            },
          },
        );
      }}
    >
      <PhotoPicker photo={photo} onPick={setOwnPhoto}>
        <OwnAvatar name={name} photo={photo} className="large" />
      </PhotoPicker>
      <label className="box-field">
        <span>Nome</span>
        <input
          value={name}
          maxLength={40}
          autoCapitalize="words"
          autoComplete="given-name"
          placeholder="Como o Neko chama você"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {save.isError && (
        <p className="hint error" role="alert">
          {NOT_SAVED}
        </p>
      )}
      <button type="submit" aria-disabled={save.isPending || undefined}>
        {save.isPending ? "Salvando…" : "Salvar"}
      </button>
    </form>
  );
};

const COLORS = Object.entries(PERSON_COLORS) as [PersonColor, (typeof PERSON_COLORS)["teal"]][];

/** Renamed or removed on another device since the page opened. */
const isGone = (e: unknown) => e instanceof ApiError && e.code === "person-gone";

const refusal = (e: unknown, name: string) =>
  e instanceof ApiError && e.code === "person-exists"
    ? `Já existe ${name} em Pessoas. Use outro nome.`
    : e instanceof ApiError && e.code === "person-named"
      ? `${name} está em compras divididas e não pode mudar de nome nem sair da lista.`
      : e instanceof ApiError && e.code === "person-full"
        ? "Pessoas já tem 20 nomes. Remova um para adicionar outro."
        : NOT_SAVED;

/** In place of a page whose person left the list; it takes the keys the form had. */
const Gone = ({ name }: { name: string | null }) => {
  const at = useRef<HTMLParagraphElement>(null);
  useEffect(() => at.current?.focus(), []);
  return (
    <section className="panel">
      <p ref={at} className="muted" tabIndex={-1}>
        {name} não está mais em Pessoas.
      </p>
    </section>
  );
};

/** Someone the owner splits purchases with: how they look, which cards are theirs, their phone. */
export const PersonPage = ({
  v,
  name: was,
  onDone,
}: {
  v: AjustesView;
  /** Null for someone new. */
  name: string | null;
  onDone: () => void;
}) => {
  const id = useId();
  const before = was === null ? undefined : v.people.find((p) => p.name === was);
  // As the page opened: what is switched here is told against it.
  const [opened] = useState(before);
  const [name, setName] = useState(before?.name ?? "");
  const [photo, setTheirPhoto] = useState(() => (before ? photoOf(before.name) : null));
  const [color, setColor] = useState<PersonColor>(
    // Someone new starts on a colour nobody has yet.
    before?.color ?? COLORS.find(([k]) => !v.people.some((p) => p.color === k))?.[0] ?? "teal",
  );
  const [cards, setCards] = useState<readonly string[]>(before?.cards ?? []);
  const [phone, setPhone] = useState(before?.phone ? phoneText(before.phone) : "");
  const [tried, setTried] = useState(false);
  const [phoneLeft, setPhoneLeft] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);
  const phoneField = useRef<HTMLInputElement>(null);
  const saved = useSaved();
  const queryClient = useQueryClient();
  const who = name.trim();
  const digits = phone.trim() === "" ? null : phoneOf(phone);
  const phoneBad = phone.trim() !== "" && digits === null;
  const save = useMutation({
    mutationFn: () =>
      api.savePerson(opened ? { name: opened.name, cards: opened.cards } : null, {
        name: who,
        color,
        phone: digits,
        cards: [...cards],
      }),
    onMutate: sameSession,
    onSuccess: async (settings, _, still) => {
      // Signed out meanwhile: nothing of it stays on the device.
      if (!still()) return;
      setPhoto(who, photo, opened?.name ?? who);
      if (opened) moveOpened(`a-p-${opened.name}`, `a-p-${who}`);
      await saved(settings);
      onDone();
    },
    onError: (e) => {
      if (isGone(e)) queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
  });
  const remove = useMutation({
    mutationFn: () => api.removePerson(before?.name ?? ""),
    onSuccess: async (settings) => {
      if (before) {
        setPhoto(before.name, null);
        moveOpened(`a-p-${before.name}`, "a-add");
      }
      await saved(settings);
      onDone();
    },
  });
  // Just renamed or removed, the list no longer has them, and the page is on its way out.
  const leaving = [save, remove].some((m) => m.isPending || m.isSuccess);
  if ((was !== null && !before && !leaving) || isGone(save.error)) return <Gone name={was} />;
  const nameBad = tried && who === "";
  return (
    <form
      className="set-page person-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        setPhoneLeft(true);
        // The first one to fix takes the keyboard, and is brought into view with it.
        if (who === "") nameField.current?.focus();
        else if (phoneBad) phoneField.current?.focus();
        else if (!save.isPending) save.mutate();
      }}
    >
      <PhotoPicker photo={photo} onPick={setTheirPhoto}>
        <PersonAvatar name={who} color={color} photo={photo} className="large" />
      </PhotoPicker>
      <div>
        <label className="box-field">
          <span>Nome</span>
          <input
            ref={nameField}
            value={name}
            maxLength={40}
            autoCapitalize="words"
            autoComplete="off"
            readOnly={before?.named}
            aria-invalid={nameBad}
            aria-describedby={`${id}-n`}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <p id={`${id}-n`} className={nameBad ? "hint error" : "hint"} aria-live="polite">
          {nameBad
            ? "Falta o nome"
            : before?.named
              ? "O nome já está em linhas da planilha, por isso não muda nem sai da lista."
              : null}
        </p>
      </div>
      <fieldset className="swatches">
        <legend>{who ? `Cor de ${who}` : "Cor"}</legend>
        <div>
          {COLORS.map(([key, c]) => (
            <label key={key} title={c.name}>
              <input
                type="radio"
                name={`${id}-color`}
                aria-label={c.name}
                checked={color === key}
                onChange={() => setColor(key)}
              />
              <span style={personStyle(key)} aria-hidden="true">
                <IconCheck />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {v.cards.length > 0 && (
        <ul className="panel set-rows" aria-label="Cartões">
          {v.cards.map((c) => {
            const on = cards.includes(c.name);
            const other = v.people.find((p) => p !== before && p.cards.includes(c.name));
            return (
              <li key={c.name}>
                <SwitchLine
                  lead={<CardAvatar name={c.name} />}
                  title={`${cardText(c.name)} é ${who ? `de ${who}` : "dessa pessoa"}`}
                  sub={
                    on
                      ? "Fica fora do seu teto. A fatura vira reembolso."
                      : other && `Hoje é de ${other.name}`
                  }
                  on={on}
                  onChange={(x) =>
                    setCards(x ? [...cards, c.name] : cards.filter((n) => n !== c.name))
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
      <div>
        <label className="box-field">
          <span>Celular, para mandar a conta</span>
          <input
            ref={phoneField}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="Opcional"
            value={phone}
            aria-invalid={phoneLeft && phoneBad}
            aria-describedby={`${id}-p`}
            onChange={(e) => setPhone(e.target.value)}
            onBlur={() => setPhoneLeft(true)}
          />
        </label>
        <p
          id={`${id}-p`}
          className={phoneLeft && phoneBad ? "hint error kept" : "hint kept"}
          aria-live="polite"
        >
          {phoneLeft && phoneBad
            ? "Use o DDD e o número, como (11) 98765-4321"
            : digits
              ? "Mandar a conta abre o WhatsApp com a mensagem pronta."
              : null}
        </p>
      </div>
      {save.isError && (
        <p className="hint error" role="alert">
          {refusal(save.error, who)}
        </p>
      )}
      <button type="submit" aria-disabled={save.isPending || undefined}>
        {save.isPending ? "Salvando…" : "Salvar"}
      </button>
      {before && !before.named && before.cards.length > 0 && (
        <p className="hint">
          Para remover {before.name}, desligue antes{" "}
          {before.cards.length === 1 ? "o cartão" : "os cartões"} e salve.
        </p>
      )}
      {before && !before.named && before.cards.length === 0 && (
        <>
          <DangerAction
            action={`Remover ${before.name}`}
            question={`Remover ${before.name}?`}
            detail="Sai da lista de pessoas. A planilha não muda."
            confirm="Remover"
            busy={remove.isPending}
            onConfirm={() => remove.mutate()}
          />
          {remove.isError && (
            <p className="hint error" role="alert">
              {refusal(remove.error, before.name)}
            </p>
          )}
        </>
      )}
    </form>
  );
};
