import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "./api.ts";
import { BrandMark } from "./BrandMark.tsx";
import { IconCard, IconFingerprint, IconSheet, IconTarget } from "./icons.tsx";
import { inviteFromUrl } from "./invite.ts";
import { LoginGround } from "./LoginGround.tsx";

interface Gis {
  accounts: {
    id: {
      initialize: (o: { client_id: string; callback: (r: { credential: string }) => void }) => void;
      renderButton: (el: HTMLElement, o: Record<string, string>) => void;
    };
  };
}

const loadGis = () =>
  new Promise<Gis>((resolve, reject) => {
    const w = window as unknown as { google?: Gis };
    if (w.google) return resolve(w.google);
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.onload = () => (w.google ? resolve(w.google) : reject(new Error("gis")));
    s.onerror = reject;
    document.head.append(s);
  });

const passkeyError = (e: unknown, creating: boolean) => {
  if (e instanceof Error && e.name === "NotAllowedError")
    // The browser says the same for a cancel and for a device without the key.
    return creating
      ? "Cancelado. Tente de novo quando quiser."
      : "Não entrou. Tente de novo ou, se este aparelho ainda não tem a chave de acesso, abra o link do convite.";
  if (e instanceof ApiError && e.code === "invite-invalid")
    return "Este convite expirou ou já foi usado. Se este aparelho já tem a chave de acesso, é só entrar.";
  if (e instanceof ApiError && e.code === "passkey-rejected")
    return creating
      ? "Não deu para salvar a chave de acesso. Tente de novo."
      : "Esta chave de acesso não abre o Neko.";
  if (e instanceof ApiError) return "O Neko não respondeu agora. Tente de novo daqui a pouco.";
  return "Não deu para entrar agora. Confira a conexão e tente de novo.";
};

/**
 * Signed in: who it is, asked again. What was asked before belongs to the ended session, so its
 * refusals, already here or still on their way, are dropped: one landing now would undo the sign-in,
 * or show as a sheet that could not be read. Only what no screen holds goes: the question about the
 * session itself may have failed too, and it is the one that opens the app.
 */
const askAgain = async (queryClient: QueryClient) => {
  await queryClient.cancelQueries();
  queryClient.removeQueries({ type: "inactive", predicate: (q) => q.state.status === "error" });
  await queryClient.invalidateQueries({ queryKey: ["me"] });
};

const GoogleButton = ({
  clientId,
  onError,
}: {
  clientId: string;
  onError: (m: string) => void;
}) => {
  const button = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!button.current) return;
    const el = button.current;
    loadGis()
      .then((g) => {
        g.accounts.id.initialize({
          client_id: clientId,
          callback: ({ credential }) =>
            api
              .login(credential)
              .then(() => askAgain(queryClient))
              .catch(() => onError("Essa conta não tem acesso ao Neko.")),
        });
        g.accounts.id.renderButton(el, {
          theme: "filled_black",
          size: "large",
          shape: "pill",
          text: "signin_with",
          locale: "pt-BR",
        });
      })
      .catch(() =>
        onError("O login do Google não carregou. Confira a internet e recarregue a página."),
      );
  }, [clientId, queryClient, onError]);
  return <div ref={button} />;
};

/** `onEnter` runs as the login gives way to the app's own screen. */
export const Login = ({ onEnter }: { onEnter: () => void }) => {
  const config = useQuery({ queryKey: ["config"], queryFn: api.config });
  const queryClient = useQueryClient();
  const [invite, setInvite] = useState(inviteFromUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientId = config.data?.googleClientId;

  const dropInvite = () => {
    window.history.replaceState(null, "", "/");
    setInvite(null);
  };

  const signedIn = async () => {
    dropInvite();
    onEnter();
    await askAgain(queryClient);
  };

  const run = async (creating: boolean, task: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
      await signedIn();
    } catch (e) {
      setError(passkeyError(e, creating));
      // A spent invite is no way in: the page goes back to the one that may be.
      if (e instanceof ApiError && e.code === "invite-invalid") dropInvite();
    } finally {
      setBusy(false);
    }
  };

  const create = (token: string) =>
    run(true, async () => {
      const optionsJSON = await api.passkeyRegisterOptions(token);
      await api.passkeyRegister(token, await startRegistration({ optionsJSON }));
    });

  const enter = () =>
    run(false, async () => {
      const optionsJSON = await api.passkeyLoginOptions();
      await api.passkeyLogin(await startAuthentication({ optionsJSON }));
    });

  const go = invite ? () => create(invite) : enter;
  return (
    <LoginGround>
      <div className="login-about">
        <BrandMark width={96} />
        <h1>Neko</h1>
        {invite ? (
          <p className="login-line">
            Crie uma chave de acesso neste aparelho. Depois, você entra com o desbloqueio dele, sem
            senha.
          </p>
        ) : (
          <>
            <p className="login-line">Sua planilha, lida todo dia.</p>
            <ul className="login-points">
              <li>
                <IconTarget />
                Quanto ainda cabe no mês, toda manhã
              </li>
              <li>
                <IconCard />
                Cada fatura antes de fechar
              </li>
              <li>
                <IconSheet />
                Nada muda na planilha sem o seu toque
              </li>
            </ul>
          </>
        )}
      </div>
      <div className="login-go">
        {error && (
          <p className="top-box login-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="button"
          // Not disabled: a disabled button drops the keyboard's focus while the device asks.
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) go();
          }}
        >
          <IconFingerprint />
          {busy
            ? "Aguardando o aparelho…"
            : invite
              ? "Criar chave de acesso"
              : "Entrar com digital ou rosto"}
        </button>
        {!invite && <p>Sem senha: usa a chave de acesso deste aparelho.</p>}
        {!invite && clientId && <GoogleButton clientId={clientId} onError={setError} />}
      </div>
    </LoginGround>
  );
};
