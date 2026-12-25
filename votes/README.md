# Song votes (sync sy4)

Live at `https://votes.votreader.workers.dev` (Corbin's Cloudflare account, `workers_dev`, D1 database `votes`).
Corbin 2026-10-22 23:0x (DECISIONS): 👍/👎 per song, one vote, changeable; 👎 is private; a Popular tab from 👍 that
needs real agreement, plus All-time loved and New; no play counts; votes send when online, even with the app closed.

    POST /v1/vote     {install, song, v: 1|0, at}  -> 204   (traits a client sends are ignored)
    GET  /v1/tallies  -> {generated, songs: {<id>: [liked, liked in the last 30 days]}}

- Only 👍 is ever sent. 👎 lowers a song in that device's own shuffle and stays on the device; turning a 👍 into a 👎
  or clearing it sends `v: 0`.
- A vote is an upsert keyed by (install, song) and carries the device's own time: a retry or a late older vote never
  changes a count, so the app's outbox resends freely.
- One counted like per song per network in 30 days (`NETWORK_LIKES`): a network is the IPv4 address or the IPv6 /64.
  Another install's like of it from that network is kept uncounted; a like that counts is never taken back by another
  install's. So two people liking one song on one home or church Wi-Fi count once a month (the price of a client
  that makes up install ids and screen traits counting once). A like that arrives more than a week after the time it
  claims (`LATE_MS`) is kept uncounted, so backdated likes cannot free their network early: at most one counted like
  per song per network in 23 days, whatever the likes claim. The network hash is nulled after 30 days (daily cron),
  a clear (`v: 0`) is deleted after 90 (a vote older than that is refused), rate rows after 2.
  The raw address is never stored. 120 votes an hour per network.
- CORS: `https://votreader.github.io` and the APK's `https://appassets.androidplatform.net` only.
- No logs or analytics of its own (`[observability] enabled = false`).

`D:\FlockSync\songs_publish.py` reads `/v1/tallies` on each run and writes `votes.json` beside `catalog.json` on
votreader.github.io/songs. Since 2026-12-24 the app shows no list of what is loved or popular and no longer asks for it;
builds from before that still do.

Operate (from this folder; wrangler is logged in on Corbin's PC):

```
npx wrangler@4 d1 execute votes --remote --file schema.sql   # once, and after a schema change
npx wrangler@4 secret put SALT                               # once: a long random string; changing it resets the soft dedupe
npx wrangler@4 deploy                                        # after editing src/
npx vitest run votes/                                        # from the repo root: the Worker's tests
curl -s https://votes.votreader.workers.dev/v1/tallies
```
