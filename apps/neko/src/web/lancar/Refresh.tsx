import type { StalledBank } from "@neko/engine";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api.ts";
import { CardAvatar } from "../CardAvatar.tsx";
import { banksRead, stalledText, stalledTitle } from "../format.ts";
import { IconClock, IconRefresh } from "../icons.tsx";
import { LAUNCH } from "../learn.ts";
import { Spinner } from "./parts.tsx";

/** Where the owner sees the banks of the account, and signs in to one that stopped. */
const MEU_PLUGGY = "https://passport.pluggy.ai";

/**
 * Meu Pluggy reads every bank now (about half a minute) and the screen shows the news. With no
 * session there, the owner signs in from the Android app, whose WebView can hand Neko the session;
 * a browser tab cannot.
 */
export const useRefreshBanks = () => {
  const queryClient = useQueryClient();
  const refresh = useMutation({
    mutationFn: api.refreshBanks,
    // Offline, React Query would hold the call until the connection is back; the screen says it failed.
    networkMode: "always",
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["projection"] }),
  });
  return {
    run: () => refresh.mutate(),
    pending: refresh.isPending,
    /** What came of it, when it is not just newer numbers on screen. */
    said: refresh.isPending
      ? null
      : refresh.data?.signIn === true
        ? "Para ler os bancos agora, entre no Meu Pluggy pelo app do Neko no celular."
        : refresh.isError
          ? LAUNCH.refreshFailed
          : refresh.data?.ok === false
            ? LAUNCH.bankSilent
            : null,
  };
};
export type RefreshBanks = ReturnType<typeof useRefreshBanks>;

/** What the last try said, on its own line under what was tapped. */
export const RefreshSaid = ({ banks }: { banks: RefreshBanks }) => (
  <p className="q-refresh-said" role="status">
    {banks.said}
  </p>
);

/** "Bancos lidos às 06:00": how fresh the items are, and a tap reads the banks again. */
export const BanksRead = ({
  banks,
  syncedAt,
  today,
}: {
  banks: RefreshBanks;
  syncedAt: string | null;
  today: string;
}) => (
  <button
    type="button"
    className="q-foot-link"
    // Not `disabled`: the focus stays on it while the banks are read.
    aria-disabled={banks.pending || undefined}
    onClick={() => !banks.pending && banks.run()}
  >
    {banks.pending ? <Spinner /> : <IconRefresh />}
    {banks.pending ? "Lendo os bancos…" : banksRead(syncedAt, today)}
    <span className="sr-only">{banks.pending ? "" : ". Ler de novo"}</span>
  </button>
);

/**
 * A bank Meu Pluggy stopped reading, over Para lançar: which one and since when, what is missing
 * because of it, and the two ways out.
 */
export const StalledCard = ({
  stalled,
  banks,
}: {
  stalled: readonly StalledBank[];
  banks: RefreshBanks;
}) => {
  const [first] = stalled;
  if (!first) return null;
  return (
    <section className="panel q-stalled" aria-labelledby="h-stalled">
      <div className="q-head">
        <span className="q-stalled-mark">
          <CardAvatar name={first.label} />
          <span aria-hidden="true">
            <IconClock />
          </span>
        </span>
        <span className="q-title">
          <h2 id="h-stalled">{stalledTitle(stalled)}</h2>
          <span className="q-sub">{stalledText(stalled)}</span>
        </span>
      </div>
      <div className="q-actions">
        <button
          type="button"
          className="soft"
          aria-disabled={banks.pending || undefined}
          aria-busy={banks.pending || undefined}
          onClick={() => !banks.pending && banks.run()}
        >
          {banks.pending ? <Spinner /> : <IconRefresh />}
          {banks.pending ? "Lendo…" : "Tentar agora"}
        </button>
        <a className="button soft" href={MEU_PLUGGY} target="_blank" rel="noreferrer">
          Ver no Meu Pluggy
        </a>
      </div>
      <RefreshSaid banks={banks} />
    </section>
  );
};
