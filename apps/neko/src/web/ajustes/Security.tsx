import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useRef } from "react";
import type { UsageCount } from "../../shared/usage.ts";
import { api, type Device, reasonOf } from "../api.ts";
import { days } from "../format.ts";
import { IconBars, IconLaptop, IconLogout, IconPhone } from "../icons.tsx";
import { focusOpened } from "./opened.ts";
import { DangerAction, Group, Line, PageRow, Tile } from "./parts.tsx";

const MOBILE = /iPhone|iPad|Android/;

/** "Usado hoje", "Usado ontem", "Usado há 12 dias", from the device's own clock. */
const lastUsed = (iso: string) => {
  const day = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60_000) / 86_400_000);
  const diff = day(new Date()) - day(new Date(iso));
  return diff <= 0 ? "Usado hoje" : diff === 1 ? "Usado ontem" : `Usado há ${diff} dias`;
};

/** Where Neko is signed in, with a way to sign any other browser out. */
const Devices = () => {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ["sessions"], queryFn: api.sessions });
  const done = () => queryClient.invalidateQueries({ queryKey: ["sessions"] });
  const end = useMutation({ mutationFn: api.endSession, onSuccess: done });
  const endOthers = useMutation({ mutationFn: api.endOtherSessions, onSuccess: done });
  const count = Array.isArray(list.data) ? list.data.length : 0;
  const before = useRef(count);
  // The device signed out took its button, and the keyboard, with it: it stays on the list.
  useEffect(() => {
    if (count < before.current && document.activeElement === document.body)
      document.getElementById("g-devices")?.focus({ preventScroll: true });
    before.current = count;
  }, [count]);
  if (list.isPending) return <p className="muted">Procurando os aparelhos…</p>;
  // Parsed at the boundary: anything but a list (an old Worker, a proxy page) says it was not read.
  if (!Array.isArray(list.data))
    return (
      <p className="muted" role="alert">
        A lista de aparelhos não abriu.{" "}
        <button type="button" className="text-link" onClick={() => list.refetch()}>
          Tentar de novo
        </button>
      </p>
    );
  if (list.data.length === 0) return <p className="muted">Nenhum aparelho na lista.</p>;
  const others = list.data.filter((d) => !d.current).length;
  const failed = end.error ?? endOthers.error;
  return (
    <>
      <ul className="panel set-rows">
        {list.data.map((d: Device) => (
          <li key={d.id}>
            <Line
              lead={
                <span className="tile plain" aria-hidden="true">
                  {MOBILE.test(d.device) ? <IconPhone /> : <IconLaptop />}
                </span>
              }
              title={d.device}
              sub={d.current ? "Este aparelho" : lastUsed(d.lastSeenAt)}
            >
              {d.current ? (
                <span className="set-value muted">Agora</span>
              ) : (
                <button
                  type="button"
                  className="text-link"
                  aria-disabled={end.isPending || undefined}
                  aria-label={`Sair do ${d.device}`}
                  onClick={() => {
                    if (!end.isPending) end.mutate(d.id);
                  }}
                >
                  Sair
                </button>
              )}
            </Line>
          </li>
        ))}
      </ul>
      {others > 1 && (
        <DangerAction
          icon={<IconLogout />}
          action={`Sair dos outros ${others} aparelhos`}
          question={`Sair dos outros ${others} aparelhos?`}
          detail="Cada um precisará entrar de novo com a chave de acesso. Este continua aberto."
          confirm="Sair"
          busy={endOthers.isPending}
          onConfirm={() => endOthers.mutate()}
        />
      )}
      {failed && (
        <p className="hint error" role="alert">
          {reasonOf(failed)}
        </p>
      )}
    </>
  );
};

export const Security = () => {
  const usage = useQuery({ queryKey: ["usage"], queryFn: api.usage });
  const s = usage.data;
  useEffect(focusOpened, []);
  return (
    <div className="set-page">
      <Group id="g-devices" title="Aparelhos com o Neko aberto">
        <Devices />
      </Group>
      <Group id="g-usage" title="Seu uso">
        <ul className="panel nav-rows tiled">
          <PageRow
            id="a-uso"
            search={{ p: "uso" }}
            lead={
              <Tile tint="neutral">
                <IconBars />
              </Tile>
            }
            title={
              !s || !Array.isArray(s.screens)
                ? "Uso do Neko"
                : s.days === 0
                  ? `Sem uso nos últimos ${s.window} dias`
                  : `Aberto em ${s.days} dos últimos ${s.window} dias`
            }
            sub="Telas e botões que você mais usa"
          />
        </ul>
      </Group>
    </div>
  );
};

const times = (n: number) => (n === 0 ? "Nunca" : n === 1 ? "1 vez" : `${n} vezes`);

const Counts = ({
  id,
  title,
  items,
}: {
  id: string;
  title: string;
  items: readonly UsageCount[];
}) => (
  <Group id={id} title={title}>
    <dl className="panel ledger">
      {items.map((e) => (
        <Fragment key={e.event}>
          <dt>{e.label}</dt>
          <dd className={e.count === 0 ? "muted" : undefined}>{times(e.count)}</dd>
        </Fragment>
      ))}
    </dl>
  </Group>
);

/**
 * What was opened in the last 30 days, counted on Neko's own server (the Worker's usage.ts), so
 * what to keep or cut is decided with data.
 */
export const Usage = () => {
  const usage = useQuery({ queryKey: ["usage"], queryFn: api.usage });
  const s = usage.data;
  // Parsed at the boundary: an older Worker answers without it.
  if (!s || !Array.isArray(s.screens) || !Array.isArray(s.taps))
    return (
      <p className="muted" role="status">
        {usage.isPending ? "Lendo o uso…" : "O uso não abriu. Tente de novo daqui a pouco."}
      </p>
    );
  return (
    <div className="set-page">
      <Group
        id="u-where"
        title={
          s.days === 0
            ? `Sem uso nos últimos ${s.window} dias`
            : `Aberto em ${s.days} dos últimos ${s.window} dias`
        }
      >
        <dl className="panel ledger">
          <dt>No app Android</dt>
          <dd>{days(s.android)}</dd>
          <dt>No site</dt>
          <dd>{days(s.web)}</dd>
        </dl>
      </Group>
      <Counts id="u-screens" title="Telas" items={s.screens} />
      <Counts id="u-taps" title="Botões" items={s.taps} />
      {Array.isArray(s.notices) && (
        <Counts id="u-notices" title="Notificações abertas" items={s.notices} />
      )}
      <p className="footnote">
        Só contagens de telas e botões, no servidor do Neko. Nenhum valor da planilha.
      </p>
    </div>
  );
};
