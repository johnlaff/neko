import { type Cents, MAX_CHANGES, type Pace } from "@neko/engine";
import { useQuery } from "@tanstack/react-query";
import { Link, useBlocker, useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type ScenarioView, scenarioView } from "../../shared/screens.ts";
import { api, type ProjectionResponse } from "../api.ts";
import { BigMoney } from "../Figures.tsx";
import { Segments } from "../faturas/Segments.tsx";
import { capitalize, money, monthName, readAtLabel, roundMoney } from "../format.ts";
import { IconChevron, IconChevronLeft, IconClose } from "../icons.tsx";
import { Sheet } from "../Sheet.tsx";
import { SimChart } from "../SimChart.tsx";
import { ChangeSheet, KIND_ICON, useSettled } from "../sim/ChangeSheet.tsx";
import { amountOf, changesOf, type Row } from "../sim/changes.ts";
import {
  changeDetail,
  changeTitle,
  dayOf,
  effectText,
  KIND_HINT,
  KIND_LABEL,
  KIND_NOUN,
  type Kind,
  lowestLabel,
  monthLabel,
  monthOf,
  PACE_LABEL,
  PACE_LINE,
  PIX,
  paceText,
  paceTitle,
  premiseText,
} from "../simText.ts";
import { reducedMotion } from "../useMorph.ts";
import { WithProjection } from "../useProjection.tsx";

const KINDS = ["compra", "entrada", "saida"] as const;
/** One key adds each kind, as the tabs have theirs; never while typing a value. */
const KIND_KEY: Record<Kind, string> = { compra: "C", entrada: "E", saida: "S" };

/** Which of the chips on screen add the day to day: only those, so the text never names a missing one. */
const adders = (paces: readonly Pace[]) => {
  const on = paces.filter((k) => k !== "planilha").map((k) => PACE_LABEL[k]);
  if (on.length === 0) return [];
  return [`${on.join(" e ")} ${on.length > 1 ? "somam" : "soma"} esse gasto.`];
};

/** What the bills alone already take, in the months the day to day gets nothing. */
const PACE_ALL: Record<Pace, string> = {
  planilha: "",
  teto: "o teto todo",
  media: "a média toda",
};
/**
 * "em nov", "em nov e jan 2027" or "em 7 meses até jul 2027": the months a premise leaves bare,
 * short enough to read at a glance and never a count that reads as wrong arithmetic.
 */
const monthsSpan = (months: readonly string[], today: string) => {
  const first = months[0];
  const last = months.at(-1);
  if (!first || !last) return "";
  if (months.length === 1) return `em ${monthOf(first, today)}`;
  if (months.length === 2) return `em ${monthOf(first, today)} e ${monthOf(last, today)}`;
  return `em ${months.length} meses até ${monthOf(last, today)}`;
};

/**
 * " fresh" once `key` is no longer what the screen opened with: an answer's words fade in when a
 * change of yours brings new ones, never when the screen opens.
 */
const useFresh = (key: string) => {
  const [first] = useState(key);
  const [changed, setChanged] = useState(false);
  if (!changed && key !== first) setChanged(true);
  return changed || key !== first ? " fresh" : "";
};

/**
 * A line that comes and goes with the answer: it opens and closes by height, keeping its last
 * words while it closes, so what is under it glides instead of jumping.
 */
const Reveal = ({
  text,
  slot,
  id,
  className,
}: {
  text: string;
  /** The wrapper's own class, where the line keeps a place of its own in the panel. */
  slot?: string;
  id?: string;
  className: string;
}) => {
  const last = useRef(text);
  if (text) last.current = text;
  return (
    <div
      className={slot ? `reveal ${slot}` : "reveal"}
      data-open={text ? "" : undefined}
      aria-hidden={text ? undefined : true}
    >
      <p id={id} className={className}>
        {last.current}
      </p>
    </div>
  );
};

/** Back where Simular was opened from: its link on Mês takes the focus again. */
const refocusOpener = () => {
  let tries = 20;
  const look = () => {
    const el = document.querySelector<HTMLElement>('a[href="/simular"]');
    if (el) el.focus({ preventScroll: true });
    else if (--tries > 0) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};

/**
 * Simular: how the months ahead would look from today, on demand. The sheet keeps only what is
 * certain; here the spending of the day to day (at the ceiling, or as in the last months) and a
 * few what-ifs shift copies of its balances, as the method's own Ctrl+Z. Nothing is saved, and
 * leaving the screen forgets it all.
 */
export const Simular = () => {
  const navigate = useNavigate();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const title = useRef<HTMLHeadingElement>(null);
  // The bar holds a one-line answer while the real one is scrolled away.
  const [peek, setPeek] = useState<HTMLDivElement | null>(null);
  // Esc inside the screen stepped out to the title: one more leaves, and the bar says so.
  const [escaped, setEscaped] = useState(false);
  // Voltar pressed by that second Esc: the bar already asked, so the sheet does not ask again.
  const confirmed = useRef(false);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    return refocusOpener;
  }, []);
  const back = () => {
    confirmed.current = escaped;
    if (canGoBack) router.history.back();
    else navigate({ to: "/" });
  };
  return (
    <>
      <header className="sim-bar">
        <button
          type="button"
          className="soft round"
          onClick={back}
          aria-label="Voltar"
          aria-keyshortcuts="Escape"
          title="Voltar (Esc)"
        >
          <IconChevronLeft />
        </button>
        <h1 ref={title} tabIndex={-1} onBlur={() => setEscaped(false)}>
          Simular
        </h1>
        <span className="chip plain sim-tag">Nada é salvo</span>
        <div ref={setPeek} className="sim-peek-slot" />
      </header>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Esc inside the sandbox steps out to the title before it leaves, so one stray key never wipes the what-ifs */}
      <div
        className="sim-body"
        onKeyDown={(e) => {
          // Esc inside the leave sheet belongs to the sheet: it closes it and stays here.
          if (e.key !== "Escape" || e.defaultPrevented) return;
          if (e.target instanceof Element && e.target.closest("dialog")) return;
          e.preventDefault();
          setEscaped(true);
          title.current?.focus();
        }}
      >
        <WithProjection loading={<SimSkeleton />}>
          {(data) => <Settled data={data} peek={peek} escaped={escaped} confirmed={confirmed} />}
        </WithProjection>
      </div>
    </>
  );
};

/** The screen's own shape while it loads: the answer, the what-ifs, then the chart. */
const SimSkeleton = () => (
  <div className="skeleton sim-skeleton" aria-busy="true">
    <span className="sr-only">Carregando</span>
    <div className="panel">
      <i className="line short" />
      <i className="figure" />
      <i className="line" />
    </div>
    <div className="sk-row">
      <i className="pill" />
      <i className="pill" />
      <i className="pill" />
    </div>
    <div className="panel">
      <i className="block" />
    </div>
  </div>
);

/** Ajustes comes first: the ceiling decides where the answer starts, so it never flips. */
const Settled = ({
  data,
  peek,
  escaped,
  confirmed,
}: {
  data: ProjectionResponse;
  peek: HTMLElement | null;
  escaped: boolean;
  confirmed: RefObject<boolean>;
}) => {
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  // A retry of a failed read is pending again: the what-ifs stay on screen while it runs, and only
  // the very first read shows the skeleton. The count of errors survives the retry.
  const failedBefore = settings.errorUpdateCount > 0;
  if (settings.isPending && !failedBefore) return <SimSkeleton />;
  return (
    <Sandbox
      data={data}
      ceiling={(settings.data?.cycleBudget ?? null) as Cents | null}
      settingsFailed={
        settings.data === undefined && failedBefore
          ? { retrying: settings.isFetching, retry: () => void settings.refetch() }
          : null
      }
      peek={peek}
      escaped={escaped}
      confirmed={confirmed}
    />
  );
};

/** Ajustes could not be read: no ceiling to offer, the screen says why and tries again. */
interface SettingsFailed {
  readonly retrying: boolean;
  readonly retry: () => void;
}

const Sandbox = ({
  data,
  ceiling,
  settingsFailed,
  peek,
  escaped,
  confirmed,
}: {
  data: ProjectionResponse;
  ceiling: Cents | null;
  settingsFailed: SettingsFailed | null;
  peek: HTMLElement | null;
  /** Esc took the focus to the title: the bar warns what one more press does. */
  escaped: boolean;
  /** Voltar came from that second Esc, which the bar already warned about. */
  confirmed: RefObject<boolean>;
}) => {
  const p = data.projection;
  const [chosen, setChosen] = useState<Pace | null>(null);
  const [rows, setRows] = useState<readonly Row[]>([]);
  // Leaving with lines typed asks first, as on the phone: a stray tap on Voltar, a tab or the
  // browser's back never wipes them. Only the second Esc leaves at once: the bar already said
  // "Esc de novo sai e apaga as mudanças". A reload asks too, and only with lines typed.
  // Only what was typed counts: a line added and left empty loses nothing.
  const typed = useRef(0);
  typed.current = rows.filter((r) => r.typed.trim() !== "").length;
  const stay = useRef<HTMLButtonElement>(null);
  const leaveText = useId();
  const leaving = useBlocker({
    shouldBlockFn: () => typed.current > 0 && !confirmed.current,
    enableBeforeUnload: () => typed.current > 0,
    withResolver: true,
  });
  const next = useRef(0);
  /** The change the sheet is open for; null while it is closed. */
  const [open, setOpen] = useState<number | null>(null);
  const changesTitle = useRef<HTMLHeadingElement>(null);
  const [verdictEl, setVerdictEl] = useState<HTMLElement | null>(null);
  // Ajustes read again after "Tentar de novo": the keys land on the answer it changed.
  const retried = useRef(false);
  const failedNow = settingsFailed !== null;
  useEffect(() => {
    if (failedNow || !retried.current) return;
    retried.current = false;
    verdictEl?.focus();
  }, [failedNow, verdictEl]);
  const [verdictSeen, setVerdictSeen] = useState(true);
  // The row just taken out, and where it was, until the next change: one tap puts it back.
  const [removed, setRemoved] = useState<{ row: Row; at: number } | null>(null);
  useEffect(() => {
    if (!verdictEl || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (seen) => setVerdictSeen(seen.at(-1)?.isIntersecting ?? true),
      {
        rootMargin: "-72px 0px 0px 0px",
      },
    );
    io.observe(verdictEl);
    return () => io.disconnect();
  }, [verdictEl]);

  // The view leaves out what the engine refuses and says which; only a sheet with no months
  // ahead leaves nothing to answer. Asked twice: the sheet's last day decides what can be asked.
  const ask = (changes: readonly ReturnType<typeof changesOf>[number][]) => {
    try {
      return scenarioView(data, ceiling, {
        pace: chosen ?? undefined,
        changes: changes.map((a) => a.change),
      });
    } catch {
      return null;
    }
  };
  const lastDay = p.months.at(-1);
  const end = lastDay ? ask([])?.end : undefined;
  const asked = end ? changesOf(rows, p.today, end) : [];
  const r: ScenarioView | null = ask(asked);
  const refused = asked.filter((_, i) => r?.refused.includes(i));
  const used = asked.filter((_, i) => !r?.refused.includes(i));
  const effectOf = (key: number) => {
    const i = used.findIndex((a) => a.key === key);
    return i < 0 ? null : (r?.effects[i] ?? null);
  };
  const single = used.length === 1 ? used[0] : undefined;
  const premise = r ? premiseText(r) : "";
  const effect = r ? effectText(r, single?.kind ?? null) : "";
  const status = useSettled(
    r?.lowest
      ? [`${lowestLabel(r)}: ${money(r.lowest.balance)}.`, premise, effect]
          .filter(Boolean)
          .join(" ")
      : "",
  );
  // Only what is new fades in: another pace, or the red, never each digit typed.
  const answerKind = `${r?.pace ?? ""}${r?.firstNegative ? "-neg" : ""}`;
  const fresh = useFresh(answerKind);

  const add = (kind: Kind) => {
    const key = next.current++;
    setRemoved(null);
    // The newest on top: the sheet opens on it.
    setRows((rs) => [
      { key, kind, typed: "", count: 1, date: p.today, pay: r?.cards[0]?.name ?? PIX },
      ...rs,
    ]);
    setOpen(key);
  };
  const edit = (key: number, patch: Partial<Row>) => {
    setRemoved(null);
    setRows((rs) => rs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  };
  /** A change left without a value says nothing: it goes when the sheet closes. */
  const close = () => {
    setOpen(null);
    setRows((rs) => rs.filter((x) => x.typed.trim() !== ""));
  };
  const remove = (key: number) => {
    const i = rows.findIndex((x) => x.key === key);
    const row = rows[i];
    if (!row) return;
    const near = rows[i - 1] ?? rows[i + 1];
    // In the sheet the keys go to the change beside it; with none left, the sheet closes.
    if (open !== null) setOpen(near?.key ?? null);
    if (open === null || !near) requestAnimationFrame(() => changesTitle.current?.focus());
    setRemoved(row.typed.trim() === "" ? null : { row, at: i });
    setRows((rs) => rs.filter((x) => x.key !== key));
  };
  const undo = () => {
    if (!removed) return;
    const { row, at } = removed;
    setRemoved(null);
    setRows((rs) => [...rs.slice(0, at), row, ...rs.slice(at)]);
    requestAnimationFrame(() => document.getElementById(`sim-row-${row.key}`)?.focus());
  };

  if (!r?.lowest || r.days.length < 2)
    return (
      <p className="muted">
        Não há meses à frente na planilha. Crie a aba do próximo ano e volte aqui.
      </p>
    );
  const { lowest, saving } = r;
  const red = r.firstNegative;
  const same = r.days.every((d) => d.sim === d.sheet);
  const endMonth = r.months.at(-1);
  const scrollToAnswer = () =>
    document
      .getElementById("sim-answer")
      ?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });

  return (
    <>
      <p className="sr-only" role="status">
        {status}
        {escaped && typed.current > 0 ? " Esc de novo sai e apaga as mudanças." : ""}
      </p>
      {peek &&
        rows.length > 0 &&
        (escaped && typed.current > 0
          ? createPortal(
              <p className="sim-peek-hint">Esc de novo sai e apaga as mudanças.</p>,
              peek,
            )
          : !verdictSeen &&
            createPortal(
              <button type="button" className="sim-peek" onClick={scrollToAnswer}>
                <span className={red ? "neg" : undefined}>Menor saldo {money(lowest.balance)}</span>
                {r.effect && r.effect.lowest !== 0 && (
                  <span className="faint">
                    {money(Math.abs(r.effect.lowest))} {r.effect.lowest < 0 ? "a menos" : "a mais"}
                  </span>
                )}
                <span className="sr-only">: ver a resposta</span>
              </button>,
              peek,
            ))}

      {/* Dashed, as every line that is not in the sheet: a simulation never takes a coloured top. */}
      <section id="sim-answer" className="panel sim-answer" aria-labelledby="sim-verdict">
        <div className="sim-head">
          <h2 id="sim-verdict" ref={setVerdictEl} tabIndex={-1}>
            {lowestLabel(r)}
          </h2>
          <span className="chip plain">Simulação</span>
        </div>
        <BigMoney cents={lowest.balance} tone={lowest.balance < 0 ? "neg" : "plain"} />
        <div className="sim-why">
          <p className={`sim-premise swap${fresh}`} key={answerKind}>
            {premise}
          </p>
          <Reveal className="sim-delta" text={effect} />
        </div>
      </section>

      <section className="sim-changes" aria-labelledby="sim-changes">
        <h2 id="sim-changes" ref={changesTitle} tabIndex={-1}>
          E se…
        </h2>
        <div className="sim-tiles">
          {KINDS.map((k) => {
            const Icon = KIND_ICON[k];
            return (
              <button
                key={k}
                type="button"
                className="sim-tile"
                disabled={rows.length >= MAX_CHANGES}
                onClick={() => add(k)}
                aria-keyshortcuts={KIND_KEY[k]}
                title={`${KIND_LABEL[k]} (${KIND_KEY[k]})`}
              >
                <span className="row-icon" aria-hidden="true">
                  <Icon />
                </span>
                <strong>{KIND_LABEL[k]}</strong>
                <span>{KIND_HINT[k]}</span>
              </button>
            );
          })}
        </div>
        {rows.length > 0 && (
          <ul className="panel sim-rows">
            {rows.map((row) => {
              const Icon = KIND_ICON[row.kind];
              const valid = used.some((a) => a.key === row.key);
              const title = changeTitle(row.kind, amountOf(row.typed));
              return (
                <li key={row.key}>
                  <button
                    type="button"
                    id={`sim-row-${row.key}`}
                    className="sim-open"
                    onClick={() => setOpen(row.key)}
                  >
                    <span className="row-icon" aria-hidden="true">
                      <Icon />
                    </span>
                    <span className="alert-text">
                      <strong>{title}</strong>
                      <span>{changeDetail({ ...row, valid }, p.today)}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="icon"
                    aria-label={`Tirar ${title.charAt(0).toLowerCase()}${title.slice(1)}`}
                    onClick={() => remove(row.key)}
                  >
                    <IconClose />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {removed && (
          <p className="sim-undo" role="status">
            {KIND_LABEL[removed.row.kind]} removida.{" "}
            <button type="button" className="text-link" onClick={undo}>
              Desfazer
            </button>
          </p>
        )}
        {refused.length > 0 && (
          <p className="hint error" role="alert">
            {capitalize(
              [...new Set(refused.map((a) => KIND_NOUN[a.kind].toLowerCase()))].join(" e "),
            )}{" "}
            {refused.length > 1 ? "ficaram" : "ficou"} de fora da conta. Confira o valor e o dia.
          </p>
        )}
        {rows.length >= MAX_CHANGES && (
          <p className="hint">Até {MAX_CHANGES} mudanças de cada vez.</p>
        )}
      </section>

      <PacePicker
        r={r}
        settingsFailed={settingsFailed}
        onRetry={() => {
          retried.current = true;
          settingsFailed?.retry();
        }}
        onPick={setChosen}
      />

      <section className="panel sim-line" aria-label="Saldo dia a dia, simulado">
        <SimChart
          days={r.days}
          same={same}
          mark={red ?? lowest}
          fit={r.pace !== "planilha"}
          from={r.paceFrom}
          fromText={`${PACE_LINE[r.pace]} →`}
          simName={PACE_LINE[r.pace]}
          label={`Saldo de hoje até ${dayOf(r.end, p.today)}. ${lowestLabel(r)}: ${money(lowest.balance)}.`}
        />
        <dl className="figures">
          {endMonth && (
            <div>
              <dt>Fim de {monthLabel(endMonth.year, endMonth.month, p.today)}</dt>
              <dd className={endMonth.endSim < 0 ? "neg" : undefined}>{money(endMonth.endSim)}</dd>
            </div>
          )}
          <div>
            {/* "Hoje" goes in the label: alone under the figure it read as a date with no name. */}
            <dt>
              {saving && saving.date === p.today ? "Dá para guardar hoje" : "Dá para guardar"}
            </dt>
            <dd>{saving ? money(saving.amount) : "Nada"}</dd>
            {!(saving && saving.date === p.today) && (
              <dd className="fig-note">
                {saving
                  ? `Em ${dayOf(saving.date, p.today)}`
                  : r.full.length > 0
                    ? `As faturas usam ${r.pace === "teto" ? "o teto" : "a média"}`
                    : red
                      ? "O saldo fica negativo"
                      : "Sobra pouco no menor saldo"}
              </dd>
            )}
          </div>
        </dl>
        <MonthTable r={r} same={same} today={p.today} />
        <p className="hint">Planilha lida {readAtLabel(data.sheet.readAt)}.</p>
      </section>

      <ChangeSheet
        open={open}
        rows={rows}
        r={r}
        effectOf={effectOf}
        room={rows.length < MAX_CHANGES}
        onAdd={add}
        onEdit={edit}
        onRemove={remove}
        onClose={close}
      />
      <Sheet
        open={leaving.status === "blocked"}
        title="Sair e apagar as mudanças?"
        onClose={() => leaving.reset?.()}
        alert
        initialFocus={stay}
        describedBy={leaveText}
      >
        <p className="muted" id={leaveText}>
          Nada foi salvo. Ao sair,{" "}
          {typed.current === 1 ? "a mudança some" : `as ${typed.current} mudanças somem`}.
        </p>
        <div className="actions">
          <button ref={stay} type="button" onClick={() => leaving.reset?.()}>
            Continuar aqui
          </button>
          <button type="button" className="ghost danger" onClick={() => leaving.proceed?.()}>
            Sair e apagar
          </button>
        </div>
      </Sheet>
    </>
  );
};

/**
 * The premise next to the answer that depends on it: the spending of the day to day the months
 * ahead take, in one line, and how it is counted for whoever opens it.
 */
const PacePicker = ({
  r,
  settingsFailed,
  onRetry,
  onPick,
}: {
  r: ScenarioView;
  settingsFailed: SettingsFailed | null;
  onRetry: () => void;
  onPick: (p: Pace) => void;
}) => {
  const id = useId();
  const { today, pace, monthly, spends, full } = r;
  const now = Number(today.slice(5, 7));
  const { teto, media } = spends;
  const line = paceText(pace, monthly);
  // Where the bills alone already take the pace, the answer counts nothing else that month.
  const bare =
    monthly !== null && full.length > 0
      ? `${capitalize(monthsSpan(full, today))}, só as faturas já usam ${PACE_ALL[pace]}. O dia a dia desses meses fica fora da conta, então o real tende a ser pior.`
      : "";
  // One short idea a line, so the formula reads at a glance even open.
  const current = `${capitalize(monthName(now))} segue só a planilha.`;
  const how: string[] =
    pace === "planilha" || monthly === null
      ? [
          "Só entra o que já está lançado: salário, contas fixas, parcelas.",
          "Falta o gasto do dia a dia, então os meses parecem melhores do que vão ser.",
          ...adders(r.paces),
        ]
      : [
          pace === "teto"
            ? `Teto de ${roundMoney(monthly)} por mês em cartões e Pix, definido em Ajustes.`
            : `Média do diário real mais as faturas dos cartões, nos 3 últimos meses completos.`,
          `As faturas já lançadas saem desses ${roundMoney(monthly)}; o resto fica para o dia a dia.`,
          "Uma parcela que cabe não mexe no saldo: só deixa menos para o dia a dia.",
          current,
          ...(pace === "teto"
            ? media === null || media === monthly
              ? []
              : [
                  media > monthly
                    ? `A média dos últimos 3 meses foi ${roundMoney(media)}, acima do teto: a média é a conta mais cautelosa.`
                    : `A média dos últimos 3 meses foi ${roundMoney(media)}, abaixo do teto: o teto é a conta mais cautelosa.`,
                ]
            : teto === null || teto === monthly
              ? []
              : [
                  monthly > teto
                    ? `A média passa do teto de ${roundMoney(teto)}: é a conta mais cautelosa.`
                    : `A média fica abaixo do teto de ${roundMoney(teto)}: o teto é a conta mais cautelosa.`,
                ]),
        ];
  return (
    <section className="sim-pace" aria-label={paceTitle(today)}>
      {r.paces.length > 1 ? (
        <Segments
          legend={paceTitle(today)}
          headed
          options={r.paces.map((k) => ({ key: k, label: PACE_LABEL[k] }))}
          value={pace}
          onChange={onPick}
        />
      ) : (
        <h2>{paceTitle(today)}</h2>
      )}
      <p className="hint">{line}</p>
      <Reveal id={`${id}-bare`} className="hint sim-bare" text={bare} />
      {settingsFailed ? (
        <p className="hint">
          O teto de Ajustes não foi lido.{" "}
          <button
            type="button"
            className="text-link"
            // Still focusable while it runs, so the keys stay where they were if it fails again.
            aria-disabled={settingsFailed.retrying || undefined}
            onClick={() => {
              if (!settingsFailed.retrying) onRetry();
            }}
          >
            {settingsFailed.retrying ? "Tentando…" : "Tentar de novo"}
          </button>
        </p>
      ) : (
        // With the Diário previsto on, Ajustes has no Teto do mês to fill: the pointer would lead nowhere.
        teto === null &&
        r.canSpend?.mode !== "month" && (
          <p className="hint">
            Defina um teto em{" "}
            <Link to="/ajustes" search={{ p: "hoje" }}>
              Ajustes
            </Link>{" "}
            para simular com ele.
          </p>
        )
      )}
      <details className="formula sim-how">
        <summary>
          <IconChevron />
          Como é calculado
        </summary>
        {how.map((h) => (
          <p key={h}>{h}</p>
        ))}
      </details>
    </section>
  );
};

/** Every month's end, the chart in numbers: what a screen reader and a careful look read. */
const MonthTable = ({ r, same, today }: { r: ScenarioView; same: boolean; today: string }) => (
  <details className="formula sim-months">
    <summary>
      <IconChevron />
      Mês a mês
    </summary>
    <table>
      <thead>
        <tr>
          <th scope="col">Fim de</th>
          {!same && <th scope="col">Só a planilha</th>}
          <th scope="col">{same ? "Saldo" : "Simulação"}</th>
        </tr>
      </thead>
      <tbody>
        {r.months.map((m) => (
          <tr key={`${m.year}-${m.month}`}>
            <th scope="row">{capitalize(monthLabel(m.year, m.month, today))}</th>
            {!same && (
              <td className={m.endSheet < 0 ? "neg" : undefined}>{roundMoney(m.endSheet)}</td>
            )}
            <td className={m.endSim < 0 ? "neg" : undefined}>{roundMoney(m.endSim)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </details>
);
