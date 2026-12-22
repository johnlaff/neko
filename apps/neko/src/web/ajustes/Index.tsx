import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { AjustesView, PersonSetting } from "../../shared/screens.ts";
import { api, type BanksResponse } from "../api.ts";
import { Board } from "../Board.tsx";
import { listed, plural } from "../faturas/text.ts";
import { money, readAtLabel } from "../format.ts";
import {
  IconBank,
  IconBell,
  IconCard,
  IconChevron,
  IconHelp,
  IconInfo,
  IconLock,
  IconLogout,
  IconPlus,
  IconTable,
  IconTalks,
  IconTarget,
} from "../icons.tsx";
import { useMiaStatus } from "../Mia.tsx";
import { SETTINGS } from "../mia/text.ts";
import { OwnAvatar, PersonAvatar } from "../PersonAvatar.tsx";
import { signOut } from "../signedIn.ts";
import { focusOpened, opens } from "./opened.ts";
import { DangerAction, Group, PageRow, Tile } from "./parts.tsx";
import { usePushState } from "./push.ts";
import { cardText } from "./text.ts";

const personLine = (p: PersonSetting) => {
  const [first] = p.cards;
  return (
    [
      p.cards.length === 1 && first
        ? cardText(first)
        : p.cards.length > 1 && `${p.cards.length} cartões`,
      p.splits > 0 && plural(p.splits, "compra dividida", "compras divididas"),
    ]
      .filter(Boolean)
      .join(" · ") || "Nenhuma compra dividida"
  );
};

const todayLine = ({ previsto, settings, autoCard }: AjustesView) =>
  previsto?.on
    ? `Diário previsto de ${money(previsto.value)} por dia`
    : settings.cycleBudget !== null
      ? `Teto de ${money(settings.cycleBudget)} · cartões e Pix`
      : `Fatura do cartão principal · ${settings.usualCard ?? autoCard ?? "automático"}`;

const sheetLine = ({ previsto, settings }: AjustesView) =>
  [
    settings.writing ? "Você confirma cada um" : "Lançar está desligado",
    previsto && `Diário previsto ${previsto.on ? "ligado" : "desligado"}`,
  ]
    .filter(Boolean)
    .join(" · ");

const cardsLine = ({ cards, people }: AjustesView) => {
  if (cards.length === 0) return "Nenhum cartão na planilha";
  const theirs = people
    .filter((p) => p.cards.length > 0)
    .map((p) => `${p.cards.length} de ${p.name}`);
  return [
    plural(cards.length, "cartão", "cartões"),
    ...(cards.some((c) => c.closingEstimated) ? ["fechamento estimado"] : theirs),
  ].join(" · ");
};

const banksLine = (b: BanksResponse | undefined) => {
  if (!b) return "Só leitura, pelo Meu Pluggy";
  if (b.items.length === 0) return "Nenhum banco ligado";
  const failed = b.items.filter((i) => i.error);
  if (failed.length > 0)
    return `${listed(failed.map((i) => i.label))} não ${failed.length === 1 ? "leu" : "leram"} da última vez`;
  const names = listed(b.items.map((i) => i.label));
  // The oldest reading speaks for all of them.
  const at = b.items.map((i) => i.syncedAt).toSorted((x, y) => (x ?? "").localeCompare(y ?? ""))[0];
  return at
    ? `${names} · ${b.items.length === 1 ? "lido" : "lidos"} ${readAtLabel(at)}`
    : `${names} · ainda sem leitura`;
};

/** Ajustes: who, then each part with how it stands now; everything else is one page in. */
export const Index = ({ v }: { v: AjustesView }) => {
  const queryClient = useQueryClient();
  const banks = useQuery({ queryKey: ["banks"], queryFn: api.banks });
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: api.sessions });
  const hour = useQuery({ queryKey: ["evening-hour"], queryFn: api.eveningHour });
  const mia = useMiaStatus();
  const [push] = usePushState();
  const [leaving, setLeaving] = useState<"busy" | "failed" | null>(null);
  useEffect(focusOpened, []);
  const own = v.settings.ownName;
  const devices = Array.isArray(sessions.data) ? sessions.data.length : 0;
  const hasBanks = !banks.data || banks.data.configured || banks.data.items?.length > 0;
  return (
    <Board
      panels={{
        you: (
          <Link
            className="panel you-card"
            to="/ajustes"
            search={{ p: "voce" }}
            {...opens("a-voce")}
          >
            <OwnAvatar name={own} />
            <span className="nav-row-text">
              <b>{own || "Você"}</b>
              <span>Nome e foto</span>
            </span>
            <IconChevron />
          </Link>
        ),
        people: (
          <Group id="g-people" title="Pessoas">
            <ul className="panel nav-rows">
              {v.people.map((p) => (
                <PageRow
                  key={p.name}
                  id={`a-p-${p.name}`}
                  search={{ p: "pessoa", nome: p.name }}
                  lead={<PersonAvatar name={p.name} color={p.color} />}
                  title={p.name}
                  sub={personLine(p)}
                />
              ))}
              <PageRow
                id="a-add"
                search={{ p: "pessoa" }}
                lead={
                  <span className="round-icon" aria-hidden="true">
                    <IconPlus />
                  </span>
                }
                title="Adicionar pessoa"
                sub="Para dividir compras e mandar a conta"
              />
            </ul>
          </Group>
        ),
        money: (
          <ul className="panel nav-rows tiled">
            <PageRow
              id="a-hoje"
              search={{ p: "hoje" }}
              lead={
                <Tile tint="jade">
                  <IconTarget />
                </Tile>
              }
              title="Cálculo de Hoje"
              sub={todayLine(v)}
            />
            <PageRow
              id="a-planilha"
              search={{ p: "planilha" }}
              lead={
                <Tile tint="amber">
                  <IconTable />
                </Tile>
              }
              title="Planilha e lançamentos"
              sub={sheetLine(v)}
            />
            <PageRow
              id="a-cartoes"
              search={{ p: "cartoes" }}
              lead={
                <Tile tint="purple">
                  <IconCard />
                </Tile>
              }
              title="Cartões"
              sub={cardsLine(v)}
              ask={v.cards.some((c) => c.closingEstimated) && "Confirmar"}
            />
            {hasBanks && (
              <PageRow
                id="a-bancos"
                search={{ p: "bancos" }}
                lead={
                  <Tile tint="blue">
                    <IconBank />
                  </Tile>
                }
                title="Bancos e contas"
                sub={banksLine(banks.data)}
              />
            )}
          </ul>
        ),
        device: (
          <ul className="panel nav-rows tiled">
            {mia.data?.ligada && mia.data.versao === 2 && (
              <PageRow
                id="a-mia"
                search={{ p: "mia" }}
                lead={
                  <Tile tint="neutral">
                    <IconTalks />
                  </Tile>
                }
                title={SETTINGS.title}
                sub={SETTINGS.line}
              />
            )}
            <PageRow
              id="a-avisos"
              search={{ p: "avisos" }}
              lead={
                <Tile tint="neutral">
                  <IconBell />
                </Tile>
              }
              title="Notificações e atalhos"
              sub={
                push === "on"
                  ? hour.data
                    ? `Lembrete às ${hour.data.eveningHour}h neste aparelho`
                    : "Ligadas neste aparelho"
                  : "Desligadas neste aparelho"
              }
            />
            <PageRow
              id="a-seguranca"
              search={{ p: "seguranca" }}
              lead={
                <Tile tint="neutral">
                  <IconLock />
                </Tile>
              }
              title="Segurança e acesso"
              sub={
                devices > 0
                  ? `${plural(devices, "aparelho", "aparelhos")} com o Neko aberto`
                  : "Aparelhos com o Neko aberto"
              }
            />
          </ul>
        ),
        about: (
          <ul className="panel nav-rows tiled">
            <PageRow
              id="a-ajuda"
              search={{ p: "ajuda" }}
              lead={
                <Tile tint="neutral">
                  <IconHelp />
                </Tile>
              }
              title="Ajuda"
              sub="Como o Neko calcula e as dicas"
            />
            <li>
              <a className="nav-row" href="/privacidade" target="_blank" rel="noreferrer">
                <Tile tint="neutral">
                  <IconInfo />
                </Tile>
                <span className="nav-row-text">
                  <b>Privacidade</b>
                  <span>O que o Neko guarda e por quanto tempo</span>
                </span>
                <IconChevron />
              </a>
            </li>
          </ul>
        ),
        session: (
          <div className="leave">
            <DangerAction
              icon={<IconLogout />}
              action="Sair deste aparelho"
              question="Sair deste aparelho?"
              detail="Para voltar, entre de novo com a chave de acesso. As fotos guardadas aqui são apagadas."
              confirm="Sair"
              busy={leaving === "busy"}
              error={leaving === "failed" && "Não saiu. Confira a conexão e tente de novo"}
              onConfirm={() => {
                setLeaving("busy");
                signOut(queryClient).catch(() => setLeaving("failed"));
              }}
            />
          </div>
        ),
      }}
      two={[
        ["you", "people", "money"],
        ["device", "about", "session"],
      ]}
    />
  );
};
