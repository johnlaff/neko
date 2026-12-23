// Kept apart from the screen, so the router reads Ajustes' address without loading the screen.

export const AJUSTES_PAGES = [
  "voce",
  "pessoa",
  "hoje",
  "planilha",
  "cartoes",
  "bancos",
  "mia",
  "avisos",
  "seguranca",
  "uso",
  "ajuda",
] as const;
export type AjustesPage = (typeof AJUSTES_PAGES)[number];

/** What Ajustes shows: the list, or one page of it (`p`); `nome` is whose page `pessoa` opens. */
export interface AjustesSearch {
  p?: AjustesPage;
  nome?: string;
}

export const ajustesSearch = (s: Record<string, unknown>): AjustesSearch => {
  const p = AJUSTES_PAGES.find((x) => x === s.p);
  if (!p) return {};
  // A name of digits alone comes out of the address as a number.
  const nome = typeof s.nome === "number" ? String(s.nome) : s.nome;
  return p === "pessoa" && typeof nome === "string" && nome.length > 0 && nome.length <= 40
    ? { p, nome }
    : { p };
};

export const ajustesTitle = ({ p, nome }: AjustesSearch): string => {
  switch (p) {
    case "voce":
      return "Você";
    case "pessoa":
      return nome ?? "Adicionar pessoa";
    case "hoje":
      return "Cálculo de Hoje";
    case "planilha":
      return "Planilha e lançamentos";
    case "cartoes":
      return "Cartões";
    case "bancos":
      return "Bancos e contas";
    case "mia":
      return "Mia";
    case "avisos":
      return "Notificações e atalhos";
    case "seguranca":
      return "Segurança e acesso";
    case "uso":
      return "Uso do Neko";
    case "ajuda":
      return "Ajuda";
    default:
      return "Ajustes";
  }
};

/** Where the way back leads when the step before was not Ajustes (a link, a notification). */
export const ajustesParent = ({ p }: AjustesSearch): AjustesSearch =>
  p === "uso" ? { p: "seguranca" } : {};
