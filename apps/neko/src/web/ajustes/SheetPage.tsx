import type { AjustesView } from "../../shared/screens.ts";
import { IconTable } from "../icons.tsx";
import { PrevistoSetting } from "../Previsto.tsx";
import { NOT_SAVED, SwitchLine, Tile, usePatch } from "./parts.tsx";

/** What Neko may write to the sheet (specs/005-lancamentos): off, it only shows. */
export const SheetPage = ({ v }: { v: AjustesView }) => {
  const save = usePatch();
  const on = save.isPending ? !v.settings.writing : v.settings.writing;
  return (
    <div className="set-page">
      <ul className="panel set-rows">
        <li>
          <SwitchLine
            lead={
              <Tile tint="amber">
                <IconTable />
              </Tile>
            }
            title="Lançar pelo Neko"
            sub={
              on ? "Grava só quando você escolhe Lançar" : "Desligado, o Neko só mostra e não grava"
            }
            error={save.isError && NOT_SAVED}
            on={on}
            disabled={save.isPending}
            onChange={(writing) => save.mutate({ writing })}
          />
        </li>
        {v.previsto && <PrevistoSetting previsto={v.previsto} writing={on} />}
      </ul>
      <p className="footnote">O Neko nunca muda a data, o saldo nem outra aba da planilha.</p>
    </div>
  );
};
