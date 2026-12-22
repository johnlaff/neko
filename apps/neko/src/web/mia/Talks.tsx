import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import type { Mia2Conversa, Mia2Conversas } from "../../shared/types.ts";
import { ApiError, api, reasonOf } from "../api.ts";
import { civilToday, maskMoney, momentOf } from "../format.ts";
import { IconPlus, IconTrash } from "../icons.tsx";
import { useValuesHidden } from "../privacy.ts";
import { ErrorBlock } from "../useProjection.tsx";
import { AskDelete, DeleteAll } from "./Ask.tsx";
import { MiaPage } from "./Head.tsx";
import { forgetTalk, openTalk, restart } from "./store.ts";
import { olderTalks, TALKS, talkDay, talkGroups } from "./text.ts";

const KEY = ["mia2-conversas"] as const;
/** Her routine still kept for the Mia screen would open again a conversation that is gone. */
const forgetRoutine = (queryClient: QueryClient) =>
  queryClient.removeQueries({ queryKey: ["mia2-rotina"] });
const dayOf = (iso: string) => momentOf(iso)?.day ?? civilToday();

/** One conversation: a tap opens it, dragged aside (or with the mouse over it) it can be deleted. */
const Row = ({
  talk,
  today,
  opening,
  onOpen,
}: {
  talk: Mia2Conversa;
  today: string;
  opening: boolean;
  onOpen: () => void;
}) => {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const slide = useRef<HTMLDivElement>(null);
  const trash = useRef<HTMLButtonElement>(null);
  const remove = useMutation({
    mutationFn: () => api.deleteTalk(talk.id),
    onSuccess: () => {
      forgetTalk(talk.id);
      forgetRoutine(queryClient);
      // The row leaves with the keys on it: they go to the page's name.
      document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
      queryClient.setQueryData<Mia2Conversas>(KEY, (d) =>
        d ? { ...d, conversas: d.conversas.filter((c) => c.id !== talk.id) } : d,
      );
    },
  });
  if (asking)
    return (
      <AskDelete
        question={TALKS.ask}
        item={maskMoney(talk.titulo)}
        detail={TALKS.askLine}
        confirm={TALKS.delete}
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
    <div className="mia-slide" ref={slide}>
      <button type="button" className="mia-talk-row" aria-busy={opening} onClick={onOpen}>
        <span className="mia-talk-words">
          <strong>{maskMoney(talk.titulo)}</strong>
          {talk.linha && <span>{maskMoney(talk.linha)}</span>}
        </span>
        <span className="mia-talk-day">
          {opening ? (
            <span className="q-spinner" aria-hidden="true" />
          ) : (
            talkDay(dayOf(talk.em), today)
          )}
        </span>
      </button>
      <button
        ref={trash}
        type="button"
        className="mia-talk-delete"
        aria-label={`${TALKS.delete} ${maskMoney(talk.titulo)}`}
        onClick={() => setAsking(true)}
      >
        <IconTrash />
        <span aria-hidden="true">{TALKS.delete}</span>
      </button>
    </div>
  );
};

export const Talks = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  useValuesHidden();
  const list = useQuery({ queryKey: KEY, queryFn: api.talks });
  const toMia = () => void navigate({ to: "/mia", replace: true });
  const open = useMutation({
    mutationFn: (id: string) => api.talk(id),
    onSuccess: ({ conversa, turnos }) => {
      openTalk(conversa, turnos);
      toMia();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 404)
        void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
  const removeAll = useMutation({
    mutationFn: api.deleteTalks,
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
    onSuccess: () => {
      forgetTalk(null);
      forgetRoutine(queryClient);
      document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
      queryClient.setQueryData<Mia2Conversas>(KEY, { conversas: [], antigas: 0 });
    },
  });
  const today = civilToday();
  const talks = list.data?.conversas ?? [];
  const older = list.data?.antigas ?? 0;
  const none = talks.length === 0 && older === 0;
  return (
    <MiaPage
      title={TALKS.title}
      action={
        <button
          type="button"
          className="soft round"
          aria-label="Nova conversa"
          title="Nova conversa"
          onClick={() => {
            restart();
            toMia();
          }}
        >
          <IconPlus />
        </button>
      }
    >
      {!list.data ? (
        list.isError ? (
          <ErrorBlock
            title="As conversas não abriram"
            text="Pode ser a conexão. Elas continuam guardadas."
            retry={() => list.refetch()}
            busy={list.isFetching}
          />
        ) : (
          <p className="muted mia-lead" role="status">
            Abrindo as conversas…
          </p>
        )
      ) : (
        <>
          {open.isError && (
            <p className="setting-error" role="alert">
              {open.error instanceof ApiError && open.error.status === 404
                ? TALKS.gone
                : reasonOf(open.error)}
            </p>
          )}
          {none && <p className="muted mia-lead">{TALKS.empty}</p>}
          {talkGroups(talks, dayOf, today).map((g) => (
            <section key={g.title} className="set-group" aria-label={g.title}>
              <h2>{g.title}</h2>
              <ul className="panel list mia-talks">
                {g.talks.map((t) => (
                  <li key={t.id}>
                    <Row
                      talk={t}
                      today={today}
                      opening={open.isPending && open.variables === t.id}
                      onOpen={() => {
                        if (!open.isPending) open.mutate(t.id);
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {talks.length > 0 && <p className="mia-swipe-note">{TALKS.swipe}</p>}
          {!none && (
            <DeleteAll
              action={TALKS.deleteAll}
              question={TALKS.askAll}
              detail={older > 0 ? `${TALKS.askAllLine} ${olderTalks(older)}` : TALKS.askAllLine}
              confirm={TALKS.delete}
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
