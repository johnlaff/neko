import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { Mia2Lembrancas } from "../../shared/types.ts";
import { api, type MiaStatus } from "../api.ts";
import { civilToday, dayLabel, maskMoney, momentOf } from "../format.ts";
import { IconTrash } from "../icons.tsx";
import { useValuesHidden } from "../privacy.ts";
import { ErrorBlock } from "../useProjection.tsx";
import { AskDelete, DeleteAll } from "./Ask.tsx";
import { MiaPage } from "./Head.tsx";
import { MEMORY } from "./text.ts";

const KEY = ["mia2-lembrancas"] as const;
type Memory = Mia2Lembrancas["lembrancas"][number];

const Row = ({ memory: m }: { memory: Memory }) => {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const trash = useRef<HTMLButtonElement>(null);
  const remove = useMutation({
    mutationFn: () => api.deleteMemory(m.id),
    onSuccess: () => {
      document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
      queryClient.setQueryData<Mia2Lembrancas>(KEY, (d) =>
        d ? { ...d, lembrancas: d.lembrancas.filter((x) => x.id !== m.id) } : d,
      );
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
  const at = momentOf(m.em);
  if (asking)
    return (
      <AskDelete
        question={MEMORY.ask}
        item={maskMoney(m.texto)}
        detail={MEMORY.askLine}
        confirm={MEMORY.forget}
        busy={remove.isPending}
        error={remove.error}
        onCancel={() => {
          setAsking(false);
          requestAnimationFrame(() => trash.current?.focus());
        }}
        onConfirm={() => remove.mutate()}
      />
    );
  return (
    <div className="mia-memory">
      <p>
        {maskMoney(m.texto)}
        {at && (
          <span>
            {MEMORY.noted} {dayLabel(at.day, civilToday())}
          </span>
        )}
      </p>
      <button
        ref={trash}
        type="button"
        className="icon"
        aria-label={`${MEMORY.forget}: ${maskMoney(m.texto)}`}
        title={MEMORY.forget}
        onClick={() => setAsking(true)}
      >
        <IconTrash />
      </button>
    </div>
  );
};

export const Memories = () => {
  const queryClient = useQueryClient();
  useValuesHidden();
  const list = useQuery({ queryKey: KEY, queryFn: api.memories });
  const turn = useMutation({
    mutationFn: (memoria: boolean) => api.saveMiaPrefs({ memoria }),
    onSuccess: (prefs) => {
      queryClient.setQueryData<Mia2Lembrancas>(KEY, (d) =>
        d ? { ...d, ligada: prefs.memoria } : d,
      );
      queryClient.setQueryData<MiaStatus>(["mia"], (s) => (s ? { ...s, ...prefs } : s));
    },
  });
  const removeAll = useMutation({
    mutationFn: api.deleteMemories,
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
    onSuccess: () => {
      document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
      queryClient.setQueryData<Mia2Lembrancas>(KEY, (d) => (d ? { ...d, lembrancas: [] } : d));
    },
  });
  const d = list.data;
  const on = d ? (turn.isPending ? !d.ligada : d.ligada) : true;
  return (
    <MiaPage title={MEMORY.title} line={MEMORY.line}>
      {!d ? (
        list.isError ? (
          <ErrorBlock
            title="As lembranças não abriram"
            text="Pode ser a conexão. Nada foi alterado."
            retry={() => list.refetch()}
            busy={list.isFetching}
          />
        ) : (
          <p className="muted mia-lead" role="status">
            Abrindo as lembranças…
          </p>
        )
      ) : (
        <>
          {d.lembrancas.length > 0 ? (
            <ul className="panel list mia-memories">
              {d.lembrancas.map((m) => (
                <li key={m.id}>
                  <Row memory={m} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="panel mia-none">{MEMORY.empty}</p>
          )}
          <div className="panel list">
            <label className="setting">
              <span className="label">
                {MEMORY.switch}
                <span className={turn.isError ? "sub error" : "sub"}>
                  {turn.isError ? "Não salvou. Tente de novo" : MEMORY.switchLine}
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="switch"
                aria-checked={on}
                checked={on}
                disabled={turn.isPending}
                onChange={(e) => turn.mutate(e.target.checked)}
              />
            </label>
          </div>
          {d.lembrancas.length > 0 && (
            <DeleteAll
              action={MEMORY.deleteAll}
              question={MEMORY.askAll}
              detail={MEMORY.askAllLine}
              confirm={MEMORY.forget}
              busy={removeAll.isPending}
              error={removeAll.error}
              onConfirm={() => removeAll.mutate()}
            />
          )}
        </>
      )}
    </MiaPage>
  );
};
