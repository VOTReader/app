-- Messages to the maker of VOTReader (mail/README.md). Apply: npx wrangler@4 d1 execute mail --remote --file schema.sql
-- Nothing here says who wrote: no address, no hash of one, no id of a phone. `id` is made anew for each message.
CREATE TABLE IF NOT EXISTS messages (
  id     TEXT PRIMARY KEY,
  at     INTEGER NOT NULL,             -- when it arrived, ms
  words  TEXT NOT NULL,
  helps  TEXT NOT NULL,                -- JSON [[label, value], ...]: what the page showed and the writer left on
  answer TEXT NOT NULL,                -- where to answer, if the writer left one
  bytes  INTEGER NOT NULL,             -- the size of its pictures
  told   INTEGER NOT NULL DEFAULT 0,   -- 1 = it reached his Discord
  tries  INTEGER NOT NULL DEFAULT 0,
  done   INTEGER NOT NULL DEFAULT 0,   -- 1 = dealt with (mail.mjs done)
  note   TEXT NOT NULL DEFAULT ''      -- what was done about it, for himself and his agents
);
CREATE TABLE IF NOT EXISTS pictures (
  id   TEXT NOT NULL,
  n    INTEGER NOT NULL,
  jpeg BLOB NOT NULL,
  PRIMARY KEY (id, n)
);
CREATE TABLE IF NOT EXISTS setting (k TEXT PRIMARY KEY, v TEXT NOT NULL);
