# Backups the app's old builds wrote (lw-data-11, 2026-12-02)

Every file here was written by the app's own exporter at its own commit, on a seeded library (no reader's
data): a scratch copy of that commit (`gen/mk.sh`), the seed through that commit's own store writers, and
its Export run as it shipped (`gen/gen-v1.jsx.txt`, `gen/gen-idb.jsx.txt`; `gen/gen.sh <commit> <file> [screen|flow|snapshot|session]`;
`BK=` and `OUTDIR=` move the scratch copies and the output).
Nothing is written by hand. `app/src/main/assets/src/utils/backup-old-files.test.js` runs each through today's
Check a backup, Replace and Merge (the snapshots through the boot Restore) and counts every record in and out.

The seed: 3 highlights/notes, 1 note in a notebook, 2 bookmarks, 1 link, 2 journal entries (one with a photo and
a voice note, one in a journal notebook), history, recent places, settings, and every later store the commit had
(plans, streak, stats, audio, flags), and from lw-data-17 the songs shelf (a starred song, two kept songs, a kept
playlist) and Liked Songs (one up vote, one down vote, through song-votes.js setSongVote) where the commit has them.

| File | Format | Written by | Opens on main | What it never carried |
|---|---|---|---|---|
| v1-bea5877d6.json | v1 JSON: every store a localStorage string under `data` (stamp 1) | bea5877d6, 2026-05-27 (v1 since 40d8c4740, 05-10) | Check, Replace, Merge: yes | photos and voice notes (their own database even then); every store added after 05-27 |
| v2-ef8834b90.json | v2 JSON: stores + base64 media | ef8834b90, 2026-06-02 (v2 since 15da427e5, 05-27) | yes | stores added after 06-02 (plans, streak, stats, audio, Garden page, library order, note default, two flags) |
| v3-33cbc23d3-first.votbak | v3 container, no checksum | 33cbc23d3, 2026-06-02 | yes | as v2 |
| v3-a1b87380e-nocrc.votbak | v3, the last without a checksum | a1b87380e, 2026-07-22 | yes | plans, stats, audio, library order, note default, two flags |
| v3-7bcef9e66-crc.votbak | v3 with checksum, counts before countsVersion | 7bcef9e66, 2026-09-25 | yes | the plan runs store (10-22) |
| v3-ea11d0f33-counts1.votbak | v3, countsVersion 1 | ea11d0f33, 2026-11-04 | yes | song playlists and kept songs (11-27), Liked Songs (11-26) |
| v3-97bda7084-songs.votbak | v3, countsVersion 1, with song playlists and kept songs in vot-audio-library and Liked Songs as top-level `meta` | 97bda7084, 2026-12-03 (live until 12-03 night) | yes (Liked Songs checked too) | the `sessionOnly` mark (lw-engine-19, 12-03) |
| weekly-02424434d.json, weekly-ea11d0f33.json | weekly copy in Downloads/VOTReader: v2 JSON, `weeklyCopy` | 02424434d 10-05, ea11d0f33 11-04 | yes | photos and voice notes (by design: Export carries them) |
| snapshot-02424434d.json, snapshot-ea11d0f33.json | automatic snapshot (OPFS on the web, SnapshotStore.kt on the phone: the same string), stamp 3 JSON | 02424434d 10-05, ea11d0f33 11-04 | Restore: yes (a reader never picks one: Import refuses a stamp-3 JSON, Restore reads it) | photos and voice notes (by design) |

On a Merge, the phone's own setup stays the phone's (Home and Library order, note default, Garden page, prophecy
cards) and the journal index is rebuilt from the merged journal (backup-merge.js rules 9 and 11): those are not
compared on a Merge.

Today's file on older builds (lw-data-17): `gen/gen.sh 9dac09be4 <file> flow|session` writes today's backup (`session`:
Back up now while the browser refuses the database, so today's writer marks the file `sessionOnly`), and
`gen/read17.sh <commit> <file> check|replace fresh|seeded` opens it in that build's own Settings flow
(`gen/gen-read17.jsx.txt`). Results: D:/Swarm/lanes/lw-data/out/lw-data-17-formats.md.
