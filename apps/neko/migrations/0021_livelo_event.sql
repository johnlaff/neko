-- What Livelo said about the owner's points (specs/011-pontos): its official balance, points that
-- came in, exchanges and what expires next, each from one e-mail (inbox.ts) or one reading. The
-- balance is worked out from these rows on every read (packages/engine/src/points.ts), never kept.
CREATE TABLE livelo_event (
  -- The e-mail's Message-ID, so the same e-mail sent twice counts once.
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('saldo', 'credito', 'troca', 'devolucao', 'vencimento')),
  -- When Livelo said it (ISO, UTC): the order of the events.
  at TEXT NOT NULL,
  -- The day it is about; for 'vencimento', the day the points expire.
  date TEXT NOT NULL,
  -- The card's bank or the partner; null when it is Livelo itself.
  who TEXT,
  -- Never negative: the kind says the direction.
  points INTEGER NOT NULL CHECK (points >= 0),
  -- Only in 'saldo'.
  balance INTEGER
);
