import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { type IgnoredItem, type LaunchedView, SALDO_KEY } from "../../shared/queue.ts";
import { api, once, type ProjectionResponse, reasonOf } from "../api.ts";
import { RowAvatar } from "../CardAvatar.tsx";
import { CategoryIcon } from "../CategoryIcon.tsx";
import { historyCount, money, sheetCellUrl, undoFirstText } from "../format.ts";
import { IconExternal, IconPix, IconReceipt, IconRepeat } from "../icons.tsx";
import { LAUNCH } from "../learn.ts";
import { Sheet } from "../Sheet.tsx";
import { answers, showToast } from "./launch.tsx";

type SheetInfo = ProjectionResponse["sheet"];

/** One line of either list: its mark, the name over where it went, and the way back. */
const HistoryRow = ({
  brand,
  title,
  where,
  icon,
  note,
  children,
}: {
  brand: string | null;
  title: ReactNode;
  where: string;
  icon: ReactNode;
  note?: string | false;
  children: ReactNode;
}) => (
  <li>
    <RowAvatar card={brand}>{icon}</RowAvatar>
    <span className="q-title">
      <strong>{title}</strong>
      <span className="q-sub">{where}</span>
    </span>
    {children}
    {note && <p className="q-sub">{note}</p>}
  </li>
);

/**
 * Today's launches: each one undone after its toast is gone, while the sheet still holds what Neko
 * wrote, the last one of a day first; otherwise the sheet is where to undo.
 */
const Launched = ({
  items,
  sheet,
  onBack,
}: {
  items: readonly LaunchedView[];
  sheet: SheetInfo;
  onBack: () => void;
}) => {
  const queryClient = useQueryClient();
  const undo = useMutation({
    mutationFn: async (l: LaunchedView) =>
      (await once(`undo:${l.entryId}`, () => api.undoEntry(l.entryId))).state === "undone",
    onSuccess: (undone, l) => {
      showToast({
        entryId: null,
        text: undone ? `Desfeito: ${l.title}, ${money(l.amount)}` : LAUNCH.undoThere,
      });
      queryClient.invalidateQueries({ queryKey: ["projection"] });
      onBack();
    },
  });
  return (
    <>
      <ul className="q-list">
        {items.map((l) => {
          const href = l.ref && sheetCellUrl(sheet.id, sheet.tabs[l.ref.tab], l.ref.a1);
          return (
            <HistoryRow
              key={l.entryId}
              brand={l.brand}
              icon={<CategoryIcon text={l.title} fallback={<IconReceipt />} />}
              title={
                <>
                  {l.title} · <span className="amount">{money(l.amount)}</span>
                </>
              }
              where={l.where}
              note={l.undoFirst ? undoFirstText(l.undoFirst) : l.changed && LAUNCH.changed}
            >
              {!l.changed ? (
                <button
                  type="button"
                  className="text-link"
                  disabled={undo.isPending}
                  aria-label={`Desfazer ${l.title}`}
                  onClick={() => undo.mutate(l)}
                >
                  {undo.isPending && undo.variables?.entryId === l.entryId
                    ? "Desfazendo…"
                    : "Desfazer"}
                </button>
              ) : (
                !l.undoFirst &&
                href && (
                  <a
                    className="text-link"
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Abrir na planilha: ${l.title}`}
                  >
                    Abrir na planilha
                    <IconExternal />
                  </a>
                )
              )}
            </HistoryRow>
          );
        })}
      </ul>
      {undo.isError && (
        <p className="setting-error" role="alert">
          {reasonOf(undo.error)}
        </p>
      )}
    </>
  );
};

/** What Ignorar set aside: any of it comes back after Desfazer is gone. */
const Ignored = ({ items, onBack }: { items: readonly IgnoredItem[]; onBack: () => void }) => {
  const queryClient = useQueryClient();
  const back = useMutation({
    mutationFn: (i: IgnoredItem) => api.unignore(i.key),
    onSuccess: (_, i) => {
      answers.delete(i.key);
      showToast({ entryId: null, text: `De volta em Para lançar: ${i.title}`, back: i.key });
      queryClient.invalidateQueries({ queryKey: ["projection"] });
      onBack();
    },
  });
  return (
    <>
      <ul className="q-list">
        {items.map((i) => (
          <HistoryRow
            key={i.key}
            brand={i.brand}
            icon={i.key.startsWith(SALDO_KEY) ? <IconRepeat /> : <IconPix />}
            title={i.title}
            where={i.where}
          >
            <button
              type="button"
              className="text-link"
              disabled={back.isPending}
              aria-label={`Trazer de volta ${i.title}`}
              onClick={() => back.mutate(i)}
            >
              {back.isPending && back.variables?.key === i.key ? "Trazendo…" : "Trazer de volta"}
            </button>
          </HistoryRow>
        ))}
      </ul>
      {back.isError && (
        <p className="setting-error" role="alert">
          {reasonOf(back.error)}
        </p>
      )}
    </>
  );
};

export interface HistoryProps {
  readonly launched: readonly LaunchedView[];
  readonly ignored: readonly IgnoredItem[];
  readonly sheet: SheetInfo;
  /** Something was undone or brought back: the deck shows it, and takes the focus. */
  readonly onBack: () => void;
}

/** Both lists, each under its name: open in a closed day, in a sheet while items wait. */
export const HistoryLists = ({
  launched,
  ignored,
  sheet,
  onBack,
  titled = true,
}: HistoryProps & {
  /** Off when what holds the only list already says its name. */
  titled?: boolean;
}) => (
  <>
    {launched.length > 0 && (
      <>
        {titled && <h3 className="q-group">Lançados hoje</h3>}
        <Launched items={launched} sheet={sheet} onBack={onBack} />
      </>
    )}
    {ignored.length > 0 && (
      <>
        {titled && <h3 className="q-group">{ignored.length === 1 ? "Ignorado" : "Ignorados"}</h3>}
        <Ignored items={ignored} onBack={onBack} />
      </>
    )}
  </>
);

/** "2 lançados hoje · 1 ignorado" under the deck, while other items wait: a tap opens the lists. */
export const HistoryLink = (props: HistoryProps) => {
  const [open, setOpen] = useState(false);
  const label = historyCount(props.launched.length, props.ignored.length);
  const both = props.launched.length > 0 && props.ignored.length > 0;
  return (
    <>
      {label && (
        <button
          type="button"
          className="q-foot-link"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          {label}
        </button>
      )}
      <Sheet
        open={open}
        title={
          both ? "Lançados e ignorados" : props.ignored.length > 0 ? "Ignorados" : "Lançados hoje"
        }
        named
        onClose={() => setOpen(false)}
      >
        <HistoryLists
          {...props}
          titled={both}
          onBack={() => {
            // The toast that says what came back is under the sheet.
            setOpen(false);
            props.onBack();
          }}
        />
      </Sheet>
    </>
  );
};
