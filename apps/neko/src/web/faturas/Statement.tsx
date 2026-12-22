import {
  type MutationState,
  useMutation,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import type { StatementAnswer } from "../../shared/types.ts";
import { api, reasonOf } from "../api.ts";
import { bankText, merchantName, money, shortDate } from "../format.ts";
import { monthOf, plural } from "./text.ts";

/** What a read of the bill PDF came to, in a sentence. */
const statementText = (a: StatementAnswer): string => {
  if (a.read) {
    const bill = `Fatura que vence em ${shortDate(a.due)} lida`;
    return a.added.length === 0
      ? `${bill}: ${plural(a.lines, "linha", "linhas")} em ${plural(a.cards, "cartão", "cartões")}, e o banco já tinha mandado todas.`
      : `${bill}. Entraram nela ${plural(a.added.length, "linha", "linhas")} que o banco não tinha mandado:`;
  }
  if (a.reason === "mismatch") {
    const card = a.problems?.find((p) => p.card)?.card;
    // A no-break space keeps "final" with its digits.
    return `As somas do PDF não fecharam${card ? ` no cartão final\u00a0${card}` : ""}, então nada foi guardado. Envie de novo para outra leitura.`;
  }
  if (a.reason === "account")
    return "Esses cartões não aparecem nos bancos ligados. Confira os cartões em Ajustes › Bancos.";
  if (a.reason === "paused")
    return `O limite de IA do mês acabou. Volta em ${shortDate(a.pausedUntil ?? "")}.`;
  return "Esse PDF não pôde ser lido. Se ele pede senha, salve uma cópia sem senha e envie de novo.";
};

/** A file the browser could not open: its own words, not "the connection dropped". */
class Unopened extends Error {}

const asBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(new Unopened());
    reader.readAsDataURL(file);
  });

const STATEMENT = ["statement"];

/** Reads the PDF of a bill; the read outlives the screen that asked for it. */
export const useReadStatement = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: STATEMENT,
    // The answer stays a while after leaving the screen, as the lines it brought do.
    gcTime: 30 * 60_000,
    mutationFn: async (file: File) => api.readStatement(await asBase64(file)),
    onSuccess: async (a) => {
      if (a.read) await queryClient.invalidateQueries({ queryKey: ["projection"] });
    },
  });
};

/** The last read asked for, on this screen or another: still going, or done. */
export const useLastStatement = () =>
  useMutationState({
    filters: { mutationKey: STATEMENT },
    select: (m) => m.state as MutationState<StatementAnswer>,
  }).at(-1);

/** What the last read came to, with the lines it brought. */
export const StatementStatus = ({
  month,
  onPick,
}: {
  /** The month on screen; null where there is none, and the way to the bill always shows. */
  month: string | null;
  onPick: (month: string) => void;
}) => {
  const last = useLastStatement();
  const answer = last?.status === "success" ? last.data : undefined;
  // The lines landed on the bill's own month, which may not be the one on screen.
  const elsewhere =
    answer?.read && (month === null || answer.added.length > 0) && answer.due.slice(0, 7) !== month;
  return (
    <div aria-live="polite">
      {last?.status === "pending" && <p className="hint">Lendo a fatura. Leva uns 2 minutos…</p>}
      {answer && <p className={answer.read ? "hint" : "warn"}>{statementText(answer)}</p>}
      {answer?.read && answer.added.length > 0 && (
        <div className="bank-lines">
          <ul>
            {answer.added.map((l, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two equal lines are two lines here.
              <li key={`${l.card}-${l.description}-${i}`}>
                <span className="text">
                  {bankText(merchantName(l.description))}
                  <small>{l.card}</small>
                </span>
                <span>{money(l.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {answer?.read && elsewhere && (
        <button type="button" className="text-link" onClick={() => onPick(answer.due.slice(0, 7))}>
          Ver {monthOf(answer.due.slice(0, 7))}
        </button>
      )}
      {last?.status === "error" && (
        <p className="warn">
          {last.error instanceof Unopened
            ? "Esse arquivo não abriu. Tente de novo."
            : reasonOf(last.error)}
        </p>
      )}
    </div>
  );
};

/**
 * The bank's own bill, as a PDF: its lines fill in what Open Finance left out (a credit, the
 * second of two equal purchases). Optional: the bill e-mailed to the Neko address is read alone.
 */
export const StatementUpload = ({
  month,
  onPick,
}: {
  month: string;
  onPick: (month: string) => void;
}) => {
  const read = useReadStatement();
  const pending = useLastStatement()?.status === "pending";
  return (
    <div className="statement">
      <label className="text-link">
        Ler a fatura do banco (PDF)
        <input
          type="file"
          accept="application/pdf"
          className="sr-only"
          // Not `disabled`: that would drop the focus while the read goes on.
          aria-disabled={pending}
          onClick={(e) => {
            if (pending) e.preventDefault();
          }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) read.mutate(file);
          }}
        />
      </label>
      <StatementStatus month={month} onPick={onPick} />
    </div>
  );
};
