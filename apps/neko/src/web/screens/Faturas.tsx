import { normalizeName } from "@neko/engine";
import { Link, useCanGoBack, useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { paintOf } from "../../shared/institutions.ts";
import {
  type BuyGroup,
  type InvoiceMonthView,
  type InvoicesView,
  invoicesView,
} from "../../shared/screens.ts";
import { Board } from "../Board.tsx";
import { BrandMark } from "../BrandMark.tsx";
import { CardAvatar } from "../CardAvatar.tsx";
import { BigMoney, Columns, paintStyle } from "../Figures.tsx";
import { BankCard } from "../faturas/BankCard.tsx";
import { CardBill } from "../faturas/CardBill.tsx";
import { Parcels } from "../faturas/Parcels.tsx";
import { Person } from "../faturas/Person.tsx";
import { Points } from "../faturas/Points.tsx";
import { nameOf, Review, Subscriptions } from "../faturas/Subscriptions.tsx";
import { type FaturasSearch, faturasPage } from "../faturas/search.ts";
import {
  cardLine,
  monthOf,
  NO_POINTS,
  NO_VOUCHERS,
  plural,
  pointsExpiring,
  pointsText,
  shortMonth,
  vouchersLine,
} from "../faturas/text.ts";
import { Vouchers } from "../faturas/Vouchers.tsx";
import { capitalize, days, money, shortDate } from "../format.ts";
import {
  IconAlert,
  IconCard,
  IconChevron,
  IconGift,
  IconMeal,
  IconMonth,
  IconRepeat,
} from "../icons.tsx";
import { CARDS_COME_FROM } from "../learn.ts";
import { Masthead } from "../Masthead.tsx";
import { PersonAvatar } from "../PersonAvatar.tsx";
import { Sheet } from "../Sheet.tsx";
import { Skeleton, WithProjection } from "../useProjection.tsx";

/** What was opened last from the month's bills: the keys go back to it with the way back. */
let opened: string | null = null;
const opens = (id: string) => ({ id, onClick: () => (opened = id) });

/** A row that opens a page: what it is, a line about it, and the way in. */
const NavRow = ({
  id,
  icon,
  title,
  sub,
  search,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  sub: ReactNode;
  search: FaturasSearch;
}) => (
  <li>
    <Link className="nav-row" to="/faturas" search={search} {...opens(id)}>
      {icon}
      <span className="nav-row-text">
        <b>{title}</b>
        <span>{sub}</span>
      </span>
      <IconChevron />
    </Link>
  </li>
);

const Round = ({ warn = false, children }: { warn?: boolean; children: ReactNode }) => (
  <span className={warn ? "round-icon warn" : "round-icon"} aria-hidden="true">
    {children}
  </span>
);

/** Cards to buy with today: how long each gives to pay, longest first. */
const BuyLine = ({ g }: { g: BuyGroup }) => (
  <li className="bill">
    <CardAvatar name={g.cards[0] ?? ""} />
    <span className="name">{g.cards.join(", ")}</span>
    <span className="value">Paga em {days(g.payInDays)}</span>
    <span className="meta">
      Vence {shortDate(g.due)} · Melhor dia {g.estimated ? "≈ " : ""}
      {shortDate(g.bestDate)}
    </span>
  </li>
);

const BuyToday = ({ groups }: { groups: readonly BuyGroup[] }) => {
  const [open, setOpen] = useState(false);
  const [best] = groups;
  if (!best) return null;
  return (
    <li>
      <button
        type="button"
        className="nav-row"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Round>
          <IconCard />
        </Round>
        <span className="nav-row-text">
          <b>Comprar hoje</b>
          <span>
            {best.cards.join(", ")}: paga em {days(best.payInDays)}
          </span>
        </span>
        <IconChevron />
      </button>
      <Sheet open={open} title="Comprar hoje" onClose={() => setOpen(false)}>
        <p className="muted">O cartão com mais prazo para pagar vem primeiro.</p>
        <ul className="rows lead">
          {groups.map((g) => (
            <BuyLine key={`${g.due}-${g.cards.join()}`} g={g} />
          ))}
        </ul>
        {groups.some((g) => g.estimated) && (
          <p className="hint">
            Dias com ≈ são estimados.{" "}
            <Link className="text-link" to="/ajustes" search={{ p: "cartoes" }}>
              Corrigir em Ajustes
            </Link>
          </p>
        )}
      </Sheet>
    </li>
  );
};

/** The month's bills as cards, one beside the other; the dots say how many and which is in front. */
const Wallet = ({ m, today }: { m: InvoiceMonthView; today: string }) => {
  const list = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  const onScroll = () => {
    const el = list.current;
    if (!el) return;
    // The end of the row is the last card's, whatever still peeks beside it.
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    const step = (el.scrollWidth - el.clientWidth) / Math.max(1, m.cards.length - 1);
    setAt(end ? m.cards.length - 1 : step > 0 ? Math.round(el.scrollLeft / step) : 0);
  };
  return (
    <div className="wallet">
      <ul ref={list} onScroll={onScroll} className={m.cards.length === 1 ? "only" : undefined}>
        {m.cards.map((c) => (
          <li key={c.card}>
            <Link
              to="/faturas"
              search={{ m: m.key, cartao: c.card }}
              {...opens(`f-c-${c.card}`)}
              // By Tab, the whole card comes to the front, as it does by touch.
              onFocus={(e) =>
                e.currentTarget.scrollIntoView({ inline: "nearest", block: "nearest" })
              }
              aria-label={`${c.card}, ${cardLine(c, today)}, ${money(c.amount)}${c.last4 ? `, final ${c.last4}` : ""}: abrir a fatura`}
            >
              <BankCard c={c} line={cardLine(c, today)} />
            </Link>
          </li>
        ))}
      </ul>
      {m.cards.length > 1 && (
        <p className="wallet-dots" aria-hidden="true">
          {m.cards.map((c, i) => (
            <i key={c.card} className={i === at ? "on" : undefined} />
          ))}
        </p>
      )}
    </div>
  );
};

/** Faturas itself: what leaves the account in a month, each bill as its card, and the months. */
const Bills = ({
  v,
  m,
  onPick,
}: {
  v: InvoicesView;
  m: InvoiceMonthView;
  onPick: (month: string) => void;
}) => {
  // Back from a page: the keys return to what opened it, unless they are already somewhere.
  useEffect(() => {
    const id = opened;
    opened = null;
    if (id && (!document.activeElement || document.activeElement === document.body))
      document.getElementById(id)?.focus({ preventScroll: true });
  }, []);
  const billed = m.cards.filter((c) => c.amount > 0);
  const wrong = m.cards.filter((c) => c.bank?.disagrees);
  const [first] = wrong;
  const gap = first?.bank?.gap ?? 0;
  const subs = v.subscriptions;
  const again = subs?.items.find((r) => r.again !== null);
  const own = v.parcels?.sides.find((s) => s.person === null);
  const links = (v.parcels ||
    subs ||
    v.points ||
    v.vouchers ||
    m.owed.length > 0 ||
    v.buyToday.length > 0) && (
    <ul className="panel nav-rows">
      {v.parcels && (
        <NavRow
          id="f-parcelas"
          icon={
            <Round>
              <IconMonth />
            </Round>
          }
          title="Parcelas"
          sub={
            own
              ? // What its page says on top: the next bills to pay, whatever month is on screen.
                `${plural(own.count, "compra", "compras")} · ${money(own.now)} em ${monthOf(v.parcels.month)}`
              : `${plural(
                  v.parcels.sides.reduce((n, s) => n + s.count, 0),
                  "compra",
                  "compras",
                )} de outra pessoa`
          }
          search={{ m: m.key, parcelas: true }}
        />
      )}
      {subs && (
        <NavRow
          id="f-assinaturas"
          icon={
            <Round warn={again !== undefined}>
              <IconRepeat />
            </Round>
          }
          title="Assinaturas"
          sub={
            again
              ? `${nameOf(again)} cobrou de novo`
              : subs.items.length === 0
                ? "Nenhuma na lista"
                : `${plural(subs.items.length, "ativa", "ativas")} · ${money(subs.total)} por mês`
          }
          search={{ m: m.key, assinaturas: true }}
        />
      )}
      {v.points && (
        <NavRow
          id="f-pontos"
          icon={
            <Round warn={v.points.expiry?.soon === true}>
              <IconGift />
            </Round>
          }
          title="Pontos Livelo"
          sub={
            v.points.expiry?.soon ? pointsExpiring(v.points.expiry) : pointsText(v.points.balance)
          }
          search={{ m: m.key, pontos: true }}
        />
      )}
      {v.vouchers && (
        <NavRow
          id="f-alelo"
          icon={
            <Round warn={v.vouchers.late !== ""}>
              <IconMeal />
            </Round>
          }
          title="Alelo"
          sub={vouchersLine(v.vouchers)}
          search={{ m: m.key, alelo: true }}
        />
      )}
      {m.owed.map((o) => (
        <NavRow
          key={o.person}
          id={`f-p-${o.person}`}
          icon={<PersonAvatar name={o.person} />}
          title={o.person}
          sub={`${money(o.total)} nas faturas de ${monthOf(m.key)}`}
          search={{ m: m.key, pessoa: o.person }}
        />
      ))}
      <BuyToday groups={v.buyToday} />
    </ul>
  );
  return (
    <Board
      panels={{
        bills: (
          <div className="bills">
            <h2>
              {m.past ? "Saíram da conta" : "Saem da conta"} em {monthOf(m.key)}
            </h2>
            <BigMoney cents={m.total} tone="plain" />
            {billed.length > 1 && (
              <div className="bank-share" aria-hidden="true">
                {billed.map((c) => (
                  <i
                    key={c.card}
                    className="paint"
                    style={{ ...paintStyle(paintOf(c.card), true), flexGrow: c.amount }}
                  />
                ))}
              </div>
            )}
            {m.cards.length === 0 ? (
              <p className="muted">Nenhuma fatura neste mês.</p>
            ) : (
              <Wallet key={m.key} m={m} today={v.today} />
            )}
            {first && (
              // Para lançar has the change for each one: nothing is written without a tap.
              <Link className="panel nav-row nav-notice" to="/" hash="h-queue">
                <Round warn>
                  <IconAlert />
                </Round>
                <span className="nav-row-text">
                  <b>
                    {wrong.length === 1
                      ? `${first.card}: o banco tem ${money(Math.abs(gap))} a ${gap > 0 ? "mais" : "menos"}`
                      : `${wrong.length} cartões não batem com o banco`}
                  </b>
                  <span>Corrigir em Para lançar</span>
                </span>
                <IconChevron />
              </Link>
            )}
          </div>
        ),
        months: (
          <section className="panel">
            <div className="panel-head">
              <h2>Por mês</h2>
              {v.average !== null && <span className="meta">Média {money(v.average)}</span>}
            </div>
            <Columns
              className="bill-columns"
              label="Faturas de todos os cartões, por mês de vencimento"
              selected={m.key}
              onSelect={onPick}
              guide={v.average}
              items={v.months.map((x) => ({
                key: x.key,
                label: shortMonth(x.key),
                value: x.total,
                description: `${capitalize(monthOf(x.key))}: ${money(x.total)}${x.future ? ", já na planilha" : ""}`,
                tone: x.future ? (x.key === m.key ? "outline" : "faint") : undefined,
                parts: x.future
                  ? undefined
                  : x.cards
                      .filter((c) => c.amount > 0)
                      .map((c) => ({ key: c.card, value: c.amount, paint: paintOf(c.card) })),
              }))}
            />
            {v.months.some((x) => x.future) && (
              <p className="columns-key">
                <span>
                  <span className="swatch ahead" aria-hidden="true" />
                  Meses à frente: o que a planilha já tem
                </span>
              </p>
            )}
          </section>
        ),
        links,
      }}
      // Wide screens: the month's bills beside the months and what else there is.
      two={[["bills"], ["months", "links"]]}
    />
  );
};

/** A page that is not there any more (the month moved on, the mark was taken off). */
const Gone = ({ text }: { text: string }) => (
  <section className="panel">
    <p className="muted">{text}</p>
  </section>
);

const titleOf = (s: FaturasSearch) =>
  s.pontos
    ? "Pontos Livelo"
    : s.alelo
      ? "Alelo"
      : s.parcelas
        ? "Parcelas"
        : s.revisar
          ? "Revisar"
          : s.assinaturas
            ? "Assinaturas"
            : (s.cartao ?? s.pessoa ?? "Faturas");

/** Where the way back leads when the step before was not Faturas (a link, a notification). */
const parentOf = (s: FaturasSearch): FaturasSearch => ({
  ...(s.m ? { m: s.m } : {}),
  ...(s.parcelas && s.cartao ? { cartao: s.cartao } : {}),
  ...(s.revisar ? { assinaturas: true } : {}),
});

/** A page over the month's bills, with its own head: a card's bill, a person, the points, VR and VA. */
const Over = ({ search }: { search: FaturasSearch }) => {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const navigate = useNavigate({ from: "/faturas" });
  const title = titleOf(search);
  const onBack = () =>
    canGoBack ? router.history.back() : navigate({ search: parentOf(search), replace: true });
  const setPicked = (m: string) =>
    navigate({ search: (s: FaturasSearch) => ({ ...s, m }), replace: true, viewTransition: false });
  const head = (sub?: string, right?: ReactNode) => (
    <Masthead page={{ title, sub, right, onBack }} />
  );
  return (
    <WithProjection
      loading={
        <>
          {head()}
          <Skeleton />
        </>
      }
      failed={(error) => (
        <>
          {head()}
          {error}
        </>
      )}
    >
      {(r) => {
        const v = invoicesView(r);
        const gone = (text: string) => (
          <>
            {head()}
            <Gone text={text} />
          </>
        );
        if (search.pontos) {
          if (!v.points) return gone(NO_POINTS);
          return (
            <>
              {head()}
              <Points view={v.points} today={v.today} />
            </>
          );
        }
        if (search.alelo) {
          if (!v.vouchers) return gone(NO_VOUCHERS);
          return (
            <>
              {head()}
              <Vouchers view={v.vouchers} />
            </>
          );
        }
        const m = v.months.find((x) => x.key === (search.m ?? v.current)) ?? v.months.at(-1);
        if (!m) return gone(CARDS_COME_FROM);
        const same = (a: string, b: string) => normalizeName(a) === normalizeName(b);
        if (search.parcelas) {
          if (!v.parcels) return gone("Nenhuma parcela nas faturas.");
          return (
            <>
              {head()}
              <Parcels view={v.parcels} people={v.people} />
            </>
          );
        }
        if (search.revisar) {
          if (!v.subscriptions?.items.length) return gone("Nenhuma assinatura para revisar.");
          return (
            <Review
              subs={v.subscriptions}
              head={(right) => head(undefined, right)}
              onBack={onBack}
            />
          );
        }
        if (search.assinaturas) {
          if (!v.subscriptions) return gone("Nenhuma assinatura nos seus cartões.");
          return (
            <>
              {head()}
              <Subscriptions subs={v.subscriptions} month={m.key} people={v.people} />
            </>
          );
        }
        if (search.cartao) {
          const c = m.cards.find((x) => same(x.card, search.cartao ?? ""));
          if (!c) return gone(`${search.cartao} não tem fatura em ${monthOf(m.key)}.`);
          return (
            <CardBill
              key={`${c.card}|${m.key}`}
              c={c}
              month={m.key}
              today={v.today}
              readAt={v.bank?.syncedAt ?? null}
              head={head}
              onPickMonth={setPicked}
              people={v.people}
            />
          );
        }
        const o = m.owed.find((x) => same(x.person, search.pessoa ?? ""));
        if (!o) return gone(`Nada de ${search.pessoa} nas faturas de ${monthOf(m.key)}.`);
        return (
          <>
            {head()}
            <Person o={o} month={m.key} people={v.people} />
          </>
        );
      }}
    </WithProjection>
  );
};

export const Faturas = () => {
  // The month and what is open over it live in the URL: back closes it, reload keeps it.
  const search = useSearch({ from: "/faturas" });
  const navigate = useNavigate({ from: "/faturas" });
  if (faturasPage(search)) return <Over search={search} />;
  return (
    <WithProjection>
      {(r) => {
        const v = invoicesView(r);
        const m = v.months.find((x) => x.key === (search.m ?? v.current)) ?? v.months.at(-1);
        if (!v.hasCards || !m)
          return (
            <section className="page-head empty-cards">
              <BrandMark width={64} className="quiet-mark" />
              <h2>Nenhuma fatura</h2>
              <p className="muted">{CARDS_COME_FROM}</p>
            </section>
          );
        return (
          <Bills
            v={v}
            m={m}
            onPick={(key) =>
              navigate({
                search: (s: FaturasSearch) => ({ ...s, m: key }),
                replace: true,
                viewTransition: false,
              })
            }
          />
        );
      }}
    </WithProjection>
  );
};
