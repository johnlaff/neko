-- Previous conversations with Mia (specs/004-mia, "Conversas"). A conversation is the session at
-- Anthropic already kept in mia2_session; from here on it also has what its row in the list shows.
-- Sessions from before have no title: their words were never kept here, only at Anthropic.
ALTER TABLE mia2_session ADD COLUMN title TEXT;
-- Her routine that began it: 'semana' or 'mes'; null for one the owner began.
ALTER TABLE mia2_session ADD COLUMN kind TEXT;
-- 'neg' when the month a routine closed ended below zero.
ALTER TABLE mia2_session ADD COLUMN tone TEXT;
-- The memory store the session holds; '' for one begun with "Lembrar entre conversas" off, null for
-- one from before this column, which held the store of its time.
ALTER TABLE mia2_session ADD COLUMN memory_store TEXT;

-- One question and her answer, as the phone showed them.
CREATE TABLE mia2_turn (
  session TEXT NOT NULL,
  n INTEGER NOT NULL,
  question TEXT NOT NULL,
  -- A picture went with the question. The picture itself is never kept here.
  photo INTEGER NOT NULL DEFAULT 0,
  -- shared/types.ts `Mia2Parte[]` and `Mia2Fonte[]`, as JSON.
  parts TEXT NOT NULL,
  sources TEXT NOT NULL,
  -- How it ended when it did not simply end: 'parou', 'cheia', 'falhou'.
  ended TEXT,
  at TEXT NOT NULL,
  PRIMARY KEY (session, n)
);

-- Gostei / Não gostei: which answer and why, never its words or amounts.
CREATE TABLE mia2_rating (
  session TEXT NOT NULL,
  n INTEGER NOT NULL,
  good INTEGER NOT NULL,
  reason TEXT,
  at TEXT NOT NULL,
  PRIMARY KEY (session, n)
);

-- "Ouvir": her voice for an answer, so hearing it again costs nothing, and the characters each
-- month spoke, against the monthly cap.
CREATE TABLE mia2_voice (
  session TEXT NOT NULL,
  n INTEGER NOT NULL,
  audio BLOB NOT NULL,
  PRIMARY KEY (session, n)
);
CREATE TABLE mia2_voice_use (
  month TEXT PRIMARY KEY,
  chars INTEGER NOT NULL
);

-- What each question being answered may still spend, in US cents, held against the month's cap until
-- its real cost is booked, so two at once cannot both take the last of the month.
CREATE TABLE mia2_hold (
  id TEXT PRIMARY KEY,
  cents INTEGER NOT NULL,
  at TEXT NOT NULL
);
