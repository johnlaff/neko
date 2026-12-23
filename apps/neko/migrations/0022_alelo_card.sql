-- The owner's meal and food vouchers (specs/012-alelo), as last read on Alelo's own site by the phone:
-- one row a card. Only what the page shows; no name, password, cookie or whole number of a card.
CREATE TABLE alelo_card (
  kind TEXT NOT NULL CHECK (kind IN ('refeicao', 'alimentacao')),
  last4 TEXT NOT NULL,
  -- When it was read (ISO, UTC): the cards of the last reading are the ones on screen.
  at TEXT NOT NULL,
  -- Cents, as every amount here.
  balance INTEGER NOT NULL,
  -- What Alelo suggests spending a day; null when it suggests nothing.
  daily INTEGER,
  -- The days of the last benefit and of the next one; null while Alelo has not said it.
  latest TEXT,
  next TEXT,
  -- The statement, newest first: [{date, who, amount}]. Alelo shows four months, so each reading is
  -- joined to what was already here (packages/engine/src/vouchers.ts).
  moves TEXT NOT NULL,
  PRIMARY KEY (kind, last4)
);
