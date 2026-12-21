import { useId, useState } from "react";
import type { SaldoView } from "../../shared/queue.ts";
import { CardAvatar } from "../CardAvatar.tsx";
import { BigMoney } from "../Figures.tsx";
import { money, signed } from "../format.ts";
import { IconRepeat } from "../icons.tsx";
import { LAUNCH } from "../learn.ts";
import { type Editable, EntrySheet } from "./EntryForm.tsx";
import { Card, type CardProps, More, useIgnore, useLeave } from "./Item.tsx";
import { useLaunch } from "./launch.tsx";
import { ItemHead } from "./parts.tsx";

/** The bank's logo, or a neutral mark when the Saldo sums up more than one. */
export const SaldoMark = ({ saldo }: { saldo: SaldoView }) =>
  saldo.brand ? (
    <CardAvatar name={saldo.brand} />
  ) : (
    <span className="avatar" aria-hidden="true">
      <IconRepeat />
    </span>
  );

/**
 * The last card of the deck when yesterday's Saldo is not the bank's: by how much, both balances,
 * and Conferir e lançar, which opens Lançar à mão with the difference on that day.
 */
export const SaldoCard = ({
  saldo,
  draft,
  stalled,
  data,
  writing,
  onGone,
  onBusy,
}: Omit<CardProps, "today"> & {
  saldo: SaldoView;
  draft: Editable;
  /** A bank not read for days: the difference may be old, so the button is no default. */
  stalled: boolean;
}) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const launch = useLaunch();
  const { leaving, leave } = useLeave(saldo.key, onGone, launch.reset);
  const ignore = useIgnore(saldo.key, saldo.title, leave);
  const busy = launch.isPending || ignore.isPending || leaving;
  const [over, under] = saldo.diff > 0 ? LAUNCH.bankMore : LAUNCH.bankLess;
  return (
    <Card
      id={id}
      leaving={leaving}
      busy={busy}
      error={open ? null : (launch.error ?? ignore.error)}
      onBusy={onBusy}
    >
      <ItemHead mark={<SaldoMark saldo={saldo} />} id={id} title={saldo.title} sub={saldo.sub} />
      <div className="q-figure">
        <p className="q-trend">{over}</p>
        <BigMoney cents={Math.abs(saldo.diff)} tone="plain" />
        <p className="q-trend">{under}</p>
      </div>
      <dl className="q-box">
        <div>
          <dt>No banco</dt>
          <dd>
            <strong>{money(saldo.bank)}</strong>
          </dd>
        </div>
        <div>
          <dt>Na planilha</dt>
          <dd>{money(saldo.sheet)}</dd>
        </div>
        {/* What the cards before this one will still move, so the three add up. */}
        {saldo.launching !== 0 && (
          <div>
            <dt>Ainda em Para lançar</dt>
            <dd>{signed(saldo.launching, saldo.launching < 0 ? "−" : "+")}</dd>
          </div>
        )}
      </dl>
      {saldo.stale.length > 0 && (
        <p className="hint">
          Sem atualizar hoje: {saldo.stale.join(", ")}. O saldo do banco pode estar velho.
        </p>
      )}
      <div className="q-actions">
        <button
          type="button"
          className={stalled ? "q-go soft" : "q-go"}
          aria-haspopup="dialog"
          data-check={stalled || undefined}
          disabled={!writing || busy}
          aria-describedby={id}
          onClick={() => {
            launch.reset();
            setOpen(true);
          }}
        >
          Conferir e lançar
        </button>
        <More name={id} href={null} disabled={busy} onIgnore={() => ignore.mutate()} />
      </div>
      <EntrySheet
        use={open ? { by: "saldo", draft, key: saldo.key } : null}
        data={data}
        today={data.projection.today}
        launch={launch}
        onClose={() => setOpen(false)}
        onDone={() => {
          setOpen(false);
          leave();
        }}
      />
    </Card>
  );
};
