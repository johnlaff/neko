import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useRef } from "react";
import { ApiError, api, type ProjectionResponse, used } from "./api.ts";
import { BrandMark } from "./BrandMark.tsx";

// A screen that mounts while the reading has failed does not read again by itself: "Tentar de
// novo" and the read button do (a head mounted only for the error would otherwise loop).
export const useProjection = () =>
  useQuery({ queryKey: ["projection"], queryFn: api.projection, retryOnMount: false });

/**
 * A sheet out of its format. A read again that fails keeps the last reading on screen, and the
 * head says it failed (as the Android app does). Only with nothing read yet, or a sheet out of its
 * format, the error takes the screen's place: numbers computed from a sheet it no longer
 * understands would mislead.
 */
const isStructure = (error: unknown) =>
  error instanceof ApiError && error.code === "sheet-structure";

/** Placeholder with the shape of the screen, so the layout does not jump when data lands. */
export const Skeleton = () => (
  <div className="skeleton" aria-busy="true">
    <span className="sr-only">Lendo a planilha</span>
    <div className="panel">
      <i className="line short" />
      <i className="figure" />
      <i className="ruler-shape" />
      <div className="sk-row">
        <i className="line" />
        <i className="line" />
      </div>
    </div>
    <div className="panel">
      <i className="line short" />
      {[0, 1, 2, 3].map((n) => (
        <div key={n} className="sk-item">
          <i className="dot" />
          <i className="line" />
        </div>
      ))}
    </div>
    <i className="pill" />
  </div>
);

export const ErrorBlock = ({
  title,
  text,
  retry,
  busy = false,
}: {
  title: string;
  text: string;
  retry: () => void;
  busy?: boolean;
}) => (
  <section className="panel state" role="alert">
    <BrandMark width={64} className="quiet-mark" />
    <h2>{title}</h2>
    <p className="muted">{text}</p>
    <button
      type="button"
      className="ghost"
      // Still focusable while it runs, so the keys stay on it if it fails again.
      aria-disabled={busy || undefined}
      onClick={() => {
        if (!busy) retry();
      }}
    >
      {busy ? "Tentando…" : "Tentar de novo"}
    </button>
  </section>
);

/** Loading and error states shared by every screen, so each screen only renders data. */
export const WithProjection = ({
  children,
  loading,
  failed = (error) => error,
}: {
  children: (data: ProjectionResponse & { offline?: true }) => ReactNode;
  /** The screen's own placeholder; Hoje's shape when left out. */
  loading?: ReactNode;
  /** Where the error stands, so a screen can keep its own head around it (Hoje's top). */
  failed?: (error: ReactNode) => ReactNode;
}) => {
  const q = useProjection();
  // Trying again with nothing read sends the reading back to pending: the error stays on screen,
  // busy, until the answer comes, so the keys stay on its button and it can say "Tentando…".
  const last = useRef<unknown>(null);
  if (q.isError) last.current = q.error;
  else if (!q.isFetching) last.current = null;
  const error = q.isError ? q.error : last.current;
  if (error === null && q.isPending) return <>{loading ?? <Skeleton />}</>;
  if (error !== null && (q.data === undefined || isStructure(error))) {
    const structure = isStructure(error);
    return failed(
      <ErrorBlock
        title={structure ? "A planilha mudou de formato" : "A planilha não foi lida"}
        text={
          structure && error instanceof Error
            ? `${error.message} Fora do formato esperado, nada foi calculado.`
            : "Pode ser a conexão ou o Google fora do ar. A planilha não foi alterada."
        }
        retry={() => {
          used("ler");
          q.refetch();
        }}
        busy={q.isFetching}
      />,
    );
  }
  return q.data === undefined ? null : children(q.data);
};
