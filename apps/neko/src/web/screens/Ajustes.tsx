import { useQuery } from "@tanstack/react-query";
import { useCanGoBack, useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { type AjustesView, ajustesView } from "../../shared/screens.ts";
import { Banks } from "../ajustes/Banks.tsx";
import { Cards } from "../ajustes/Cards.tsx";
import { Help } from "../ajustes/Help.tsx";
import { Index } from "../ajustes/Index.tsx";
import { Notices } from "../ajustes/Notices.tsx";
import { PersonPage, You } from "../ajustes/Person.tsx";
import { Security, Usage } from "../ajustes/Security.tsx";
import { SheetPage } from "../ajustes/SheetPage.tsx";
import { type AjustesSearch, ajustesParent, ajustesTitle } from "../ajustes/search.ts";
import { Today } from "../ajustes/Today.tsx";
import { api } from "../api.ts";
import { LaunchToast } from "../lancar/launch.tsx";
import { Masthead } from "../Masthead.tsx";
import { MiaSettings } from "../mia/Settings.tsx";
import { ErrorBlock, Skeleton, WithProjection } from "../useProjection.tsx";

const Page = ({
  search,
  v,
  onDone,
}: {
  search: AjustesSearch;
  v: AjustesView;
  onDone: () => void;
}): ReactNode => {
  switch (search.p) {
    case "voce":
      return <You settings={v.settings} onDone={onDone} />;
    case "pessoa":
      return (
        <PersonPage key={search.nome ?? ""} v={v} name={search.nome ?? null} onDone={onDone} />
      );
    case "hoje":
      return <Today v={v} />;
    case "planilha":
      return <SheetPage v={v} />;
    case "cartoes":
      return <Cards v={v} />;
    case "bancos":
      return <Banks sheetCards={v.cards.map((c) => c.name)} />;
    case "mia":
      return <MiaSettings />;
    case "avisos":
      return <Notices settings={v.settings} />;
    case "seguranca":
      return <Security />;
    case "uso":
      return <Usage />;
    case "ajuda":
      return <Help settings={v.settings} />;
    default:
      return <Index v={v} />;
  }
};

/** Ajustes: a list of its parts, each with how it stands now, and a page for each (`?p=`). */
export const Ajustes = () => {
  // What is open lives in the address: back closes it, reload keeps it.
  const search = useSearch({ from: "/ajustes" });
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const navigate = useNavigate({ from: "/ajustes" });
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const onBack = () => {
    if (canGoBack) router.history.back();
    else navigate({ search: ajustesParent(search), replace: true });
  };
  return (
    <>
      {search.p && <Masthead page={{ title: ajustesTitle(search), onBack }} />}
      <WithProjection>
        {(r) =>
          settings.data ? (
            <Page search={search} v={ajustesView(r, settings.data)} onDone={onBack} />
          ) : settings.isError ? (
            <ErrorBlock
              title="Os ajustes não abriram"
              text="Pode ser a conexão. Nada foi alterado."
              retry={() => settings.refetch()}
              busy={settings.isFetching}
            />
          ) : (
            <Skeleton />
          )
        }
      </WithProjection>
      <LaunchToast />
    </>
  );
};
