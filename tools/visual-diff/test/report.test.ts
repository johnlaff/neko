import { describe, expect, it } from "vitest";
import {
  headline,
  type Item,
  MAX_IMAGES,
  renderArtifact,
  renderSummary,
  type Summary,
} from "../src/report.ts";

const item = (path: string, status: Item["status"], share?: number): Item => ({
  path,
  status,
  ...(share === undefined ? {} : { share }),
  image: `imagens/${path.replace(/\.png$/, "").replaceAll("/", "--")}.png`,
});

const summary = (items: Item[], same = 10, notes: string[] = []): Summary => ({
  items,
  same,
  commits: { antes: "aaaaaaa1111", depois: "bbbbbbb2222" },
  notes,
});

describe("headline", () => {
  it("says nothing changed, and how many were compared", () => {
    expect(headline(summary([], 96))).toBe("Nenhuma tela mudou (96 iguais).");
    expect(headline(summary([], 0))).toBe("Nenhuma tela foi desenhada.");
  });

  it("names the screens in the first part only", () => {
    const items = [
      item("web/hoje-celular-claro.png", "mudou", 0.03),
      item("web/mes-celular-claro.png", "mudou", 0.01),
      item("android/nova-dark.png", "nova"),
    ];
    expect(headline(summary(items, 92))).toBe("2 telas mudaram, 1 é nova e 92 estão iguais.");
    expect(headline(summary([item("android/x.png", "saiu")], 1))).toBe(
      "1 tela saiu e 1 está igual.",
    );
  });
});

describe("renderArtifact", () => {
  it("shows each change under its platform, name and size", () => {
    const md = renderArtifact(
      summary(
        [
          item("web/hoje-celular-claro.png", "mudou", 0.032),
          item("android/stress/hoje.png", "nova"),
        ],
        5,
        ["Android não foi desenhado."],
      ),
    );
    expect(md).toContain("### Site · `hoje-celular-claro` · mudou 3,2%");
    expect(md).toContain(
      "![hoje-celular-claro: antes, depois e a diferença em vermelho](./imagens/web--hoje-celular-claro.png)",
    );
    expect(md).toContain("### Android · `stress/hoje` · tela nova");
    expect(md).toContain("![stress/hoje: tela nova](./imagens/android--stress--hoje.png)");
    expect(md).toContain("> Android não foi desenhado.");
    expect(md).toContain("`aaaaaaa`");
    expect(md).toContain("`bbbbbbb`");
  });

  it("shows a tiny change as less than 0.1%", () => {
    expect(renderArtifact(summary([item("web/a.png", "mudou", 0.00002)]))).toContain(
      "mudou menos de 0,1%",
    );
  });

  it("attaches at most as many pictures as gh pr-artifact takes", () => {
    const many = Array.from({ length: MAX_IMAGES + 2 }, (_, i) =>
      item(`web/t${i}.png`, "mudou", 0.5),
    );
    const md = renderArtifact(summary(many));
    expect(md.match(/!\[/g)).toHaveLength(MAX_IMAGES);
    expect(md).toContain("Imagem no artefato `diff-visual`");
  });
});

describe("renderSummary", () => {
  it("lists the changes as text, without pictures", () => {
    const md = renderSummary(summary([item("web/mes-mesa-escuro.png", "mudou", 0.2)]));
    expect(md).toContain("- Site · `mes-mesa-escuro` · mudou 20%");
    expect(md).not.toContain("![");
  });
});
