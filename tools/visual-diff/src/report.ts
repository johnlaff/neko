/** A screenshot that differs between the base branch ("antes") and the PR ("depois"). */
export interface Item {
  /** Path under antes/ and depois/, platform first, e.g. web/hoje-celular-claro.png. */
  path: string;
  status: "mudou" | "nova" | "saiu";
  /** Share of the picture that changed (mudou only). */
  share?: number;
  /** The Antes | Depois | Diferença picture, relative to the report. */
  image: string;
}

export interface Summary {
  items: Item[];
  /** Screenshots drawn on both sides and equal pixel for pixel. */
  same: number;
  /** Commits the pictures were drawn from: the base branch and the PR merged into it. */
  commits: { antes: string; depois: string };
  /** Lines worth saying above the list, such as a platform that was not drawn. */
  notes: string[];
}

/** gh pr-artifact takes at most 50 attachments per call; the rest stay in the Actions run. */
export const MAX_IMAGES = 50;

const PLATFORMS: Record<string, string> = { web: "Site", android: "Android" };

export const label = (path: string) => {
  const [platform = "", ...rest] = path.replace(/\.png$/, "").split("/");
  return { platform: PLATFORMS[platform] ?? platform, name: rest.join("/") };
};

const pct = (share: number) =>
  share < 0.001
    ? "menos de 0,1%"
    : new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 }).format(share);

const statusText = (item: Item) =>
  item.status === "mudou"
    ? `mudou ${pct(item.share ?? 0)}`
    : item.status === "nova"
      ? "tela nova"
      : "saiu";

const joinPt = (parts: string[]) =>
  parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}`;

/** "3 telas mudaram, 1 é nova e 92 estão iguais." The first part names the screens. */
export const headline = (s: Summary) => {
  const n = (status: Item["status"]) => s.items.filter((i) => i.status === status).length;
  // [how many, first in the sentence (one, many), after it (one, many)]
  const kinds: [number, string, string, string, string][] = [
    [n("mudou"), "tela mudou", "telas mudaram", "mudou", "mudaram"],
    [n("nova"), "tela é nova", "telas são novas", "é nova", "são novas"],
    [n("saiu"), "tela saiu", "telas saíram", "saiu", "saíram"],
    [s.same, "tela está igual", "telas estão iguais", "está igual", "estão iguais"],
  ];
  if (kinds.slice(0, 3).every(([k]) => k === 0))
    return s.same === 0 ? "Nenhuma tela foi desenhada." : `Nenhuma tela mudou (${s.same} iguais).`;
  const parts = kinds
    .filter(([k]) => k > 0)
    .map(
      ([k, one, many, shortOne, shortMany], i) =>
        `${k} ${i === 0 ? (k === 1 ? one : many) : k === 1 ? shortOne : shortMany}`,
    );
  return `${joinPt(parts)}.`;
};

const intro = (s: Summary) => [
  `**${headline(s)}**`,
  "",
  `Antes: a base em \`${s.commits.antes.slice(0, 7)}\`. Depois: a PR junto da base em \`${s.commits.depois.slice(0, 7)}\`.`,
  ...s.notes.flatMap((note) => ["", `> ${note}`]),
];

const title = (item: Item) => {
  const { platform, name } = label(item.path);
  return `${platform} · \`${name}\` · ${statusText(item)}`;
};

/**
 * The PR artifact: one Antes | Depois | Diferença picture per change, each under its title.
 * Image paths are local files that `gh pr-artifact publish --attach` uploads and rewrites.
 */
export const renderArtifact = (s: Summary) => {
  const lines = intro(s);
  s.items.forEach((item, i) => {
    lines.push("", `### ${title(item)}`);
    if (i < MAX_IMAGES) {
      const { name } = label(item.path);
      const alt =
        item.status === "mudou"
          ? `${name}: antes, depois e a diferença em vermelho`
          : `${name}: ${item.status === "nova" ? "tela nova" : "tela que saiu"}`;
      lines.push("", `![${alt}](./${item.image})`);
    } else lines.push("", "Imagem no artefato `diff-visual` da execução do Actions.");
  });
  return `${lines.join("\n")}\n`;
};

/** The run's summary: the same list as text; the pictures are in the PR and the run. */
export const renderSummary = (s: Summary) => {
  const lines = ["## Diff visual", "", ...intro(s)];
  if (s.items.length) lines.push("", ...s.items.map((item) => `- ${title(item)}`));
  lines.push(
    "",
    "Antes, depois e a diferença de cada tela: aba Artifacts da PR e artefato `diff-visual` desta execução.",
  );
  return `${lines.join("\n")}\n`;
};
