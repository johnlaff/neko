import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiError, api, type ProjectionResponse, used } from "./api.ts";
import { BrandMark } from "./BrandMark.tsx";

export const useProjection = () => useQuery({ queryKey: ["projection"], queryFn: api.projection });

/**
 * Whether the screen gives way to the error. A read again that fails keeps the last reading on
 * screen, and the head says it failed (as the Android app does). Only with nothing read yet, or a
 * sheet out of its format, the error takes its place: numbers computed from a sheet it no longer
 * understands would mislead.
 */
export const failsWhole = (q: ReturnType<typeof useProjection>) =>
  q.isError &&
  (q.data === undefined || (q.error instanceof ApiError && q.error.code === "sheet-structure"));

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
    <button type="button" className="ghost" onClick={retry} disabled={busy}>
      {busy ? "Tentando…" : "Tentar de novo"}
    </button>
  </section>
);

/** Loading and error states shared by every screen, so each screen only renders data. */
export const WithProjection = ({
  children,
  loading,
}: {
  children: (data: ProjectionResponse & { offline?: true }) => ReactNode;
  /** The screen's own placeholder; Hoje's shape when left out. */
  loading?: ReactNode;
}) => {
  const q = useProjection();
  if (q.isPending) return <>{loading ?? <Skeleton />}</>;
  if (q.isError && failsWhole(q)) {
    const structure = q.error instanceof ApiError && q.error.code === "sheet-structure";
    return (
      <ErrorBlock
        title={structure ? "A planilha mudou de formato" : "A planilha não foi lida"}
        text={
          structure
            ? `${q.error.message} Fora do formato esperado, nada foi calculado.`
            : "Pode ser a conexão ou o Google fora do ar. A planilha não foi alterada."
        }
        retry={() => {
          used("ler");
          q.refetch();
        }}
        busy={q.isFetching}
      />
    );
  }
  return q.data === undefined ? null : children(q.data);
};
