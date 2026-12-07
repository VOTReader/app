-- VOTReader song votes (votes/README.md). Apply: npx wrangler@4 d1 execute votes --remote --file votes/schema.sql
CREATE TABLE IF NOT EXISTS votes (
  install TEXT NOT NULL,          -- per-install id: random on the web, hashed ANDROID_ID in the APK (song-votes.js)
  song    TEXT NOT NULL,          -- catalog id, 12 hex
  v       INTEGER NOT NULL,       -- 1 liked, 0 cleared (a thumbs-down is never sent)
  at      INTEGER NOT NULL,       -- the device's own time of the vote, ms
  iph     TEXT,                   -- salted network hash (IPv4 address, IPv6 /64), nulled after 30 days
  trh     TEXT,                   -- unused since lw-data-24.10 (always NULL): traits are free client fields
  counted INTEGER NOT NULL DEFAULT 1,   -- 0 = a like from a network whose like of the song already counts (30 days), or one that arrived over a week late
  PRIMARY KEY (install, song)
);
CREATE INDEX IF NOT EXISTS votes_song ON votes (song, iph, trh);
CREATE TABLE IF NOT EXISTS rate (
  iph  TEXT NOT NULL,
  hour INTEGER NOT NULL,
  n    INTEGER NOT NULL,
  PRIMARY KEY (iph, hour)
);
