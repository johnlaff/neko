import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type UserSettings } from "../api.ts";
import { IconBars, IconBell, IconClock, IconMonth } from "../icons.tsx";
import { setShortcuts, useShortcuts } from "../shortcuts.ts";
import { Group, Line, NOT_SAVED, SwitchLine, Tile, usePatch } from "./parts.tsx";
import { registration, usePushState } from "./push.ts";

const fromBase64Url = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

/** The hours Ajustes offers for the evening message (worker/notices.ts EVENING_HOURS). */
const EVENING_HOURS = [19, 20, 21, 22, 23] as const;

/**
 * The evening message's hour, the same on the browser and the phone: what waits in Para lançar
 * comes when the owner's day allows logging it, and the banks are read half an hour before.
 */
const EveningHour = () => {
  const queryClient = useQueryClient();
  const hour = useQuery({ queryKey: ["evening-hour"], queryFn: api.eveningHour });
  const save = useMutation({
    mutationFn: api.saveEveningHour,
    onSuccess: (data) => queryClient.setQueryData(["evening-hour"], data),
  });
  const value = save.isPending ? save.variables : hour.data?.eveningHour;
  if (value === undefined) return null;
  return (
    <label className="set-label">
      <Line
        lead={
          <Tile tint="amber">
            <IconClock />
          </Tile>
        }
        title="Lembrete da noite"
        sub="Se o dia não fechou. Lê os bancos meia hora antes"
        error={save.isError && NOT_SAVED}
      >
        <select
          className="set-select"
          value={value}
          aria-disabled={save.isPending || undefined}
          onChange={(e) => {
            if (!save.isPending) save.mutate(Number(e.target.value));
          }}
        >
          {EVENING_HOURS.map((h) => (
            <option key={h} value={h}>
              {h}h
            </option>
          ))}
        </select>
      </Line>
    </label>
  );
};

/**
 * Neko's notifications on this device only: in the morning when a bill is due or the ceiling
 * crossed a mark, at the evening hour what waits in Para lançar, and the rare alert.
 */
const DayNotices = () => {
  const [state, setState] = usePushState();
  const [error, setError] = useState<string | null>(null);
  const toggle = async () => {
    setError(null);
    const reg = await registration();
    if (!reg) return;
    setState("busy");
    const current = await reg.pushManager.getSubscription().catch(() => null);
    try {
      if (current) {
        await api.unsubscribePush(current.endpoint);
        await current.unsubscribe();
        return setState("off");
      }
      const { publicKey } = await api.pushKey();
      if (!publicKey) throw new Error("Notificações ainda não configuradas no servidor");
      if ((await Notification.requestPermission()) !== "granted") return setState("denied");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: fromBase64Url(publicKey),
      });
      await api.subscribePush(sub.toJSON());
      setState("on");
    } catch (e) {
      // Browser push errors come in English and name internals; say what to do instead.
      setError(
        e instanceof Error && e.message.startsWith("Notificações")
          ? e.message
          : `Não deu para ${current ? "desligar" : "ligar"} agora. Confira a conexão e tente de novo`,
      );
      setState(current ? "on" : "off");
    }
  };
  return (
    <>
      <li>
        <SwitchLine
          lead={
            <Tile tint="amber">
              <IconBell />
            </Tile>
          }
          title="Avisos do dia"
          sub={
            state === "unsupported"
              ? "Instale o Neko na tela inicial primeiro"
              : state === "denied"
                ? "Bloqueados no navegador. Libere nos ajustes dele"
                : "Contas de manhã e Para lançar à noite"
          }
          error={error}
          on={state === "on"}
          busy={state === "busy" || state === "loading"}
          disabled={state === "unsupported" || state === "denied"}
          onChange={toggle}
        />
      </li>
      {state === "on" && (
        <li>
          <EveningHour />
        </li>
      )}
    </>
  );
};

export const Notices = ({ settings }: { settings: UserSettings }) => {
  const save = usePatch();
  const keys = useShortcuts();
  // On by default, also in a copy of the settings kept from before it existed.
  const saved = settings.moments ?? true;
  const moments = save.isPending ? !saved : saved;
  return (
    <div className="set-page">
      <Group id="g-here" title="Neste aparelho">
        <ul className="panel set-rows">
          <DayNotices />
        </ul>
      </Group>
      <Group id="g-open" title="Ao abrir o Neko">
        <ul className="panel set-rows">
          <li>
            <SwitchLine
              lead={
                <Tile tint="jade">
                  <IconMonth />
                </Tile>
              }
              title="Virada do mês e conquistas"
              sub={moments ? "No máximo uma por dia" : "Os resumos continuam em Mês"}
              error={save.isError && NOT_SAVED}
              on={moments}
              busy={save.isPending}
              onChange={(on) => save.mutate({ moments: on })}
            />
          </li>
        </ul>
      </Group>
      {/* Only where there is a keyboard to press them (styles.css). */}
      <div className="keys-only">
        <Group id="g-keys" title="Atalhos">
          <ul className="panel set-rows">
            <li>
              <SwitchLine
                lead={
                  <Tile tint="neutral">
                    <IconBars />
                  </Tile>
                }
                title="Atalhos de uma tecla"
                sub="Só neste aparelho. A lista está em Ajuda"
                on={keys}
                onChange={setShortcuts}
              />
            </li>
          </ul>
        </Group>
      </div>
      <p className="footnote">
        Nenhum aviso lança nada sozinho: tudo espera a sua confirmação em Para lançar.
      </p>
    </div>
  );
};
