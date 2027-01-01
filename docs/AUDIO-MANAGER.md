# Listening Library and audio manager

VOTReader has one audio engine. The Listening Library, mini-player, expanded
listening controls, collection buttons, and journal audio all coordinate around
that engine rather than creating independent `<audio>` elements or queues.

## What a reader can do

- Start a letter, section, or collection from its existing **Listen** / **Play
  All** controls.
- Open the mini-player's title area for the expanded listening desk.
- Seek, skip 15 seconds, use previous/next, select a speed from 0.75x to 2x
  (0.75 / 1 / 1.25 / 1.5 / 1.75 / 2), and arm a 15/30/60 minute sleep timer or
  stop at the end of the current recording.
- Restart the current recording. Previous is a real control at every position:
  past three seconds, and at the HEAD of the queue at any position, it seeks to
  zero rather than stepping to a track that isn't there. A queue of one
  therefore keeps the control and labels it "Restart"; next is hidden (bar) and
  disabled (desk) when there is nothing to advance to.
- See where they are in the queue: the bar's sub-line and the desk's head carry
  "N of M", counted within the QUEUE — not within the book or collection.
- Switch the VOICE of whatever is playing, from the desk's **Voice** row. A
  letter with more than one complete reading offers a chip per reader; a Bible
  chapter offers a chip per recorded edition (short labels — `KJV · BRM`,
  `NKJV · Dramatized`, `WEB`), and only for editions that actually ship that
  book. **The new voice goes on from the same words** (12-22;
  `audio-player/voice-place.js`): the read-along's timings place every clause
  of a letter's text, and every verse of a chapter, in both recordings, so the
  switch starts at the beginning of the sentence or verse being read. A reading
  with no timings is placed by the share heard, ten seconds early. The place
  moves with the voice, and what comes next takes the voice too: the letters
  after it wherever that reader recorded them (`reader` in the source
  descriptor, saved with it), the chapters after it in that edition. What was
  heard stays in the list, and a queue the listener made keeps its shape. A
  recording with only one voice shows no row. Switching Bible edition also moves
  `settings.bibleAudio`, so the Listen pills on chapter indexes follow the
  choice instead of snapping back; a letter's voice does not move the Letter
  Voice setting. Only when a switch cannot be made in place does the queue
  rebuild, and one the listener made asks first.
- Set a DEFAULT voice for the Letters in **Settings → Reading → Letter Voice**.
  `auto` (the default) uses each recording's primary reading; a reader code
  starts every letter that reader has recorded in their voice, and letters they
  never read keep the primary one. An explicit choice — a hero Listen with a
  reader, a desk chip — always outranks it, and "Play all" is untouched: the
  preference picks a START, not a whole queue.
- Save recordings, reopen recently played recordings, remove one recent row
  with its ×, and clear the whole recent history from **Volumes → Listening
  Library**. The hub's now-playing card carries the same transport rules as the
  mini-player (prev is a Restart on a queue of one; next is absent there) and
  the same real scrubber.
- Leave any recording and come back to it later. Every recording keeps its own
  place, so starting a second one does not forget the first; library rows say
  how much of a recording is left, and "Resume last" resumes for real.
- Carry on past it. A saved or recently-played row is a PLACE in the corpus,
  not an island: starting one rebuilds the queue around it — a Bible chapter
  gets its book from that chapter forward, a letter gets its collection from
  that letter forward, on the exact reading and part the row names. Only a
  recording no manifest carries any more (a legacy whole-book Bible asset, a
  retired recording) plays alone, which is the one case where a queue of one
  is the truth rather than a dead end four minutes long. Every branch still
  consults the resume map, so the position the row promises is kept.
- Earn credit for listening to Scripture. A Bible chapter heard to its end
  marks that chapter read in the SAME ledger the reader writes to
  (`v1:<bookId>:<chapter>`) and feeds the reading streak, exactly as a
  finished letter has since 2026-08-09. Every shipped edition is per-chapter,
  so each track is one whole recording: the completion counter and the read
  credit both move per CHAPTER, whatever shape the queue happens to be in.
  A whole-book recording names no single chapter, so it counts as finished
  without claiming any chapter read.
- Inspect and edit the WHOLE queue — heard, playing, and still ahead. Played
  rows are dimmed but tappable, so a chapter can be heard again without
  rebuilding the queue; the playing row is a marker with no controls at all
  (the desk's own transport owns play/pause) and stays protected from
  destructive queue actions; upcoming rows still move earlier/later, leave, or
  clear as a block. What the listener adds (Play next, Add to Up next) stands
  ahead of the rest of the book or volume, in the order he added it; the track
  says so (`added`), over a restart too. With a per-chapter Bible edition this list IS the chapter
  picker, so the desk centres the playing row when it opens.
- Reach any position in a very long queue. A book queues up to 150 chapters, so
  the desk renders a WINDOW of current ± 40 rows with "Show N earlier / later"
  expanders (`QUEUE_WINDOW_MIN` / `QUEUE_PAGE` in `AudioManagerSheet.jsx`).
  Deliberately paged and dumb — no virtual scroller, nothing to go wrong when
  the queue is edited underneath it. Anything shorter than ~80 rows renders
  whole, with no expanders to discover. The window and its centring follow
  playback while the desk is open, and each expander announces what it revealed
  through a polite live region.
- Tell the recordings apart. A per-chapter Bible track is titled by its CHAPTER
  ("Psalms 117"), not by its book, so desk rows, library shelves, the
  mini-player and the system media card all name one recording rather than 150
  identical ones; the chapter still rides the part label beside it. The media
  card's second line names the EDITION for a Bible chapter, since those tracks
  carry no reader.
- Start a Bible chapter from the Listening Library itself: a book row in a
  Bible edition discloses its chapters (rendered only while open) and each one
  starts the book from there, and the Text affordance opens the book in the
  reader — the same destination rule every other row uses.
- Open the source text for saved/recent letter recordings when the corpus key
  still resolves.

Audio streams by default, and a listener can keep recordings on the phone
(listening item 8, `utils/offline-audio.js`): the Android app saves them in
its own OfflineAudioStore and answers the `<audio>` element's requests from
disk; the PWA saves them through the relay Worker into Cache Storage and the
service worker plays them back (`offline-audio-web.js`). Songs are kept the
same way through `utils/song-keep.js` (the `offline-songs` IDB store on the
web). A saved recording plays, seeks and reads along with no signal, and the
player's offline gate refuses only what is not on the phone. There is no
arbitrary remote URL loader and no second media player. One refinement: when the
current track is fully buffered on a healthy connection, a second, detached element
loads the next queued recording and holds it (`_maybePrefetchNext` in
`audio-player/prefetch.js`). At the seam that element plays it and the one that has
played loads the recording after, so the next letter starts at once, and starts with
no signal when it had come in whole. Save-Data or 2g-class connections disable it;
Safari loads ahead but starts each recording in the one element.

**A lost connection is waited for** (`audio-player/wait.js`, 12-22). When what is playing or starting cannot be
reached, because a request failed, the next recording is not on the phone, or a recording ran dry for 20 s, the
player stays a live session: `status` is `loading`, `waiting` is true, the bar, the full player and the lock
screen's card say "Waiting for a connection". It tries again at `online` and on a clock (3 s growing to 30 s,
because a phone with no usable signal still says it is online), and plays from the same place. Sound, a pause, a
stop, a new start or a sleep timer's end is the end of the wait; after ten minutes it becomes an ordinary pause with
"Try again", so nothing starts speaking in a pocket an hour later. In Chrome on Android the seam's silent recording
holds the media session meanwhile (as it does from every start to its first sound: `audio-player/seam.js`), and a wait
never plays over another app that took the sound; back on the page, it goes on. A Listen tapped with
no connection for something not on the phone is still refused with a notice, before anything changes.

## Ownership and module boundaries

| Responsibility | Owner |
| --- | --- |
| Track URL policy, persisted track normalization, and the two display registries (`BIBLE_AUDIO_EDITIONS`, `AUDIO_READERS`) | `app/src/main/assets/src/utils/audio-track.js` |
| Playback, Media Session, durable position, queue editing, sleep timer, and audio arbitration | `app/src/main/assets/src/utils/audio-player.js` (the public face: typedefs, the `AudioPlayer` object, the boot) and `app/src/main/assets/src/utils/audio-player/*.js` (the player, one concern a module; the map is in audio-player.js's header) |
| Saved recordings, recent history, speed preference, and lifetime play count | `app/src/main/assets/src/stores/audio-library-store.js` |
| Per-recording resume points (URL → position) | `app/src/main/assets/src/stores/audio-positions-store.js` |
| Compact transport and expanded listening desk | `app/src/main/assets/src/ui/components/AudioPlayerBar.jsx`, `AudioManagerSheet.jsx` |
| The one scrubber both of those render | `app/src/main/assets/src/ui/components/AudioSeekSlider.jsx` |
| Saved/recent/browse screen | `app/src/main/assets/src/ui/screens/AudioLibraryScreen.jsx` |
| IDB registration, import validation, and Settings backup mapping | `idb-adapter.js`, `import-validators.js`, `SettingsScreen.jsx` |

Two module-private descriptors are mirrored into the player's public state
because the desk has to DESCRIBE them: `sourceMode` (how the queue was built —
`custom` means edited by hand or a lone recording, which is what a voice switch
warns about) and `restoring` (the bar is a boot placeholder whose real queue has
not been rebuilt yet, so the desk says "Resuming…" instead of claiming "1
recording" and a Restart-labelled prev). Each has ONE writer beside its
descriptor, so the mirror cannot drift from the fact.

Two settings reach the player, and neither is read from React state inside it:
`settings.letterReader` is PUSHED in by `AudioPlayer.setPreferredReader(...)`
from `buildScreenRoutes` (idempotent, once per render), and the desk's Bible
voice chips write `settings.bibleAudio` back out through the
`window.__setBibleAudioEdition` bridge that the same factory installs beside
`window.__openAudioText`. Both directions are guarded by the registries, so an
unknown reader code or edition id changes nothing.

The player is in bundle D while `AudioLibraryStore` and `AudioPositionsStore`
are in bundle B. D must use the `globalThis.AudioLibraryStore` /
`globalThis.AudioPositionsStore` bridges at call time; importing a B store's
source from D would make esbuild emit a second, divergent cached-store
singleton. Both bridges are fail-quiet: a missing or throwing store changes
nothing about playback.

## Trust and persistence rules

Only immutable VOT release assets are accepted:

```text
https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/<asset>.mp3
```

plus the other frozen release tags in `RELEASE_PREFIXES`, and ONE exact pattern
for the Songs of the Letters shard sites (not a prefix):

```text
^https://votreader\.github\.io/songs-\d+/[0-9a-f]{12}\.mp3$
```

**The songs play at one level** (`audio-player/level.js`): the catalog says how loud each is (`lu`, LUFS), and one over
-14.5 is turned down to it before its first sound; the sleep fade falls from there. Readings are left alone, the APK and
an iPhone play the songs as they are.

A recording on `audio-v1` is its sound and nothing in front of it. The letters came with their volume's artwork in the
ID3 tag, 4.35 MB that a browser and ExoPlayer read to the end before the first word (28 s at 1.5 Mbit/s, measured
2026-12-22, and again for every letter merely opened, by the prewarm). `tools/mirror-audio-release.py` leaves the tag
off what it uploads; `tools/slim-audio-release.py` takes it off what is there, same name, same sound: a night's run,
whose header has the order. The recordings as they were stay in `D:/VOTReader-audio-originals`, and `--put-back` brings
them back. A copy saved before is the same recording when its size without its own tag is the release's (`_tagBytes`,
`tagBytes`). A download half done when its file is replaced starts over: GitHub answers a Range whatever `If-Range`
says, so the phone app compares size and ETag, and the web app fetches past the browser's cache (`no-store`).

`normalizeAudioTrack()` applies that policy to every stored or imported track.
An imported favorite cannot turn VOTReader into a generic remote-media loader.
Display strings are also bounded and copied before use.

`vot-audio-library` is an IndexedDB-backed metadata record:

```js
{ v: 1, saved: [], recent: [], rate: 1, plays: 0, completions: 0, songSaved: [], songRecent: [] }
```

- `songSaved` (<= 500) and `songRecent` (<= 30) are song IDS, newest first,
  additive to v1. Songs never touch `saved`, `recent`, `plays` or
  `completions`.

- Saved recordings are capped at 100; recent recordings at 30. `removeRecent(url)`
  drops one recent row by its immutable release URL — an in-place mutator like
  `clearRecent`, so no persisted shape and no schema version moves.
- The recent shelf and the lifetime play counter both record a listening
  DECISION, never a track boundary: `recordPlayed` and `countPlay` fire
  together from the player's four user-initiated entry points and from nowhere
  else. Auto-advance, next/prev, `playAt` and the boot-resume rebuild all start
  tracks nobody asked for individually — and with only 30 rows, one evening of
  Genesis used to flush every letter off the shelf and repoint "Resume last" at
  a chapter the listener never chose.
- A run has a second row, the recording it has come to (`recordPlace`, 12-22), so Continue listening offers the
  place a run was stopped in rather than its first recording, heard to the end. The one row moves along with the
  run and stays behind only for a recording left part-way: an evening of Genesis is two rows.
- `places` (12-22) keeps, by volKey, the recording the listening has come to in each volume, Bible edition or study,
  and `heard` once it played to its end; the 30-row shelf cannot say it for a volume left weeks ago. A volume's Listen
  page has one gold button: "Continue Letter 4" where it was begun, "Pause" while it plays, "Play all" when nothing was
  played there or the last recording was heard. `AudioPlayer.goesOnWith(place)` answers which recording that is: the
  place itself, or the next part, chapter or letter after one heard out. "Clear recently played" leaves the places, as
  it leaves the clocks in `vot-audio-positions`. An older record has no `places` and answers from its shelf.
- A check on a row there means read or heard to its end (the same marks as the volume's contents page). What is on the
  phone is said in words, and not at all once the whole volume is there: its Download button says so.
- Both lists deduplicate by immutable release URL and retain the newest event.
- The record participates in Settings export/import. Nested contents are
  normalized again on import, not merely trusted because the outer backup had
  the right shape.
- The playback resume record is separate localStorage state (`vot-audio-pos`).
  Version 2 can preserve an edited custom queue; version 1 records remain
  readable for existing installs. It is ONE slot — the last thing that was
  playing — and it is what puts the bar back on screen at boot.
- Play picks up a few words before the pause (`rewindAfter` in `audio-track.js`, `_pickUp` in
  `engine.js`): nothing after a short one, 5 s after a minute, 20 s after an hour, 30 s after a sleep timer's end
  (its last 20 s were faded out). The bar a restart left does the same. A song, a repeated passage and a place chosen
  while paused go on exactly where they are.
- Sleep timers are intentionally session-only. Restarting an app must not wake
  it later merely to pause a recording. That applies to BOTH modes: the minute
  countdown and the end-of-track flag. The two replace each other — one sleep
  arming at a time, one Clear that disarms whichever is live.
- "End of track" is never clock math. Playback rate and buffering both move
  when a recording actually finishes, so a computed deadline would be wrong;
  the flag is read by the element's `ended` event, BEFORE the queue advances.
  It pauses exactly like the countdown (queue and resume snapshot survive) and
  clears itself, so the next boundary advances normally. Holding no deadline is
  also why it survives a pause and resume for free.

`vot-audio-positions` (IndexedDB v10) is the per-recording memory beside that
one slot:

```js
{ v: 1, positions: { '<release url>': { t, d, at } } }
```

- `t` seconds in, `d` the length (0 when it was never known), `at` the last
  touch in epoch ms. Every value is clamped; every key must pass
  `isVotAudioUrl`, so an imported map can no more name an arbitrary URL than an
  imported favorite can.
- Capped at 200 recordings, least-recently-touched first. Key order IS the LRU
  order — writes delete before re-inserting — so pruning costs no sort, and an
  oversized import truncates to the freshest 200.
- The record participates in Settings export/import, and is re-normalized on
  the way in.

**Resume policy** (`AUDIO_RESUME_*` in `audio-track.js`, shared so the library
rows describe exactly the judgment the player acts on): a recording resumes
when at least 30 s in and below 97 % of its length, five seconds before where
it was left. A recording heard to its end is forgotten, not resumed. Closing
the player with ✕ discards the boot snapshot but KEEPS the positions map.

The 30 s floor governs the WRITE path too, uniformly, forced boundaries
included: a position under it can never be resumed from, so storing one records
a row that means exactly what having no row means while spending a slot of the
200-entry LRU — skipping through a book used to file a dead row per chapter
passed and evict the real places. Writes are otherwise throttled to at most one
a second and always land at a boundary: a track change, a stop, and a NEW queue
replacing the old one. The outgoing track's clock is written BEFORE the queue
index moves, or the position would be filed under the recording just starting.

## Songs of The Volumes of Truth (2026-09-24; "Songs of the Letters" until 2026-12-31)

The flock's songs ride this same player. `utils/song-catalog.js` (bundle-d,
the `SongCatalog` global for lazy screens) holds the host, the catalog lookups and
THE queue order (`songQueue`), which a fresh `AudioPlayer.playSongs(...)` and the
boot rebuild both call.

- A song is a Track keyed `song:<id>`; its URL is derived from `{ id, sh }`.
  Cover, lyrics, letter and duration are looked up by id, never carried on the Track.
- `playSongs({ ids | filter, startId, shuffle, seed, label })` sets the source to
  `mode: 'songs'` with a COMPACT descriptor (filter + seed + start, or an explicit
  ids list). The boot snapshot of a 900-song shuffle is well under 2 KB; an
  explicit list persists at most 50 ids, from the playing song forward. An edited
  songs queue stays a songs descriptor (its ids), never a `custom` queue.
- Songs are gated OUT of: `__votAudioListened` (read credit, streaks), the lifetime
  play and completion counters, the recent shelf (they have their own), the
  per-recording resume map (songs start at 0), and the reading speed (songs play
  at 1x; `setPlaybackRate` during a song stores the READING speed for the next
  reading). A songs queue never auto-continues into letters.
- `setShuffle(on)` and `setRepeat('off' | 'one' | 'all')` govern songs queues only;
  any queue that is not songs resets repeat, so a letter never loops. Shuffle
  REORDERS a queue and never changes which songs are in it; "one version per
  family" (what "Shuffle all songs" plays) is its own descriptor flag,
  `playSongs({ onePerFamily })`, defaulting to `shuffle`.
- **A song's page is its player (12-24, `ui/components/SongPlayer.jsx`).** The full player (AudioManagerSheet) draws it for
  a `song:` track; a reading keeps Now Playing. Sideways is another version (`versionsOf(family)`, person by person),
  Next is another song. The words stand on the letter's own lines (`utils/song-words.js`), and a change of version goes
  on at the line being sung: `switchSongVersion(id, { at })`, `at` from `sameLine`, 0 where the other has no such line
  or either's times are not proved (`lyr` 2). `holdSong(id, { ids | filter, label })` puts one version on the bar,
  silent, for a link.
- The media card's artist line is `Songs of The Volumes of Truth · <version>`, and the web
  `MediaMetadata` carries the song's 512 px cover.
- The catalog is published by the songs sites, not shipped in the app:
  `SongCatalog.load()` fetches `https://votreader.github.io/songs/catalog.json`
  network-first once per launch, keeps the last good copy in IDB (`meta` /
  `songs-catalog`, outside the backup), and refuses an unknown schema major
  (the old copy stays). It is never a `src/data` corpus file, so it never moves
  `CORPUS_VERSION`.
- What the songs sing is a file beside it, `words.json` (730 KB: `{ schema, id, words: { <family>: "line\nline" } }`), and the
  catalog's `words` is the id of the one that goes with it. `utils/song-lines.js` (`SongLines`) asks for it when a line is first
  typed in Songs' Find, or in Search when no text says the line, keeps it in `meta` / `songs-words`, and asks again only when the
  catalog names another. A song is found by the typed words in a row, or, where none has them so, by all of them in a line or two.
- CSP names `https://votreader.github.io` in `media-src`, `img-src` and
  `connect-src` (it is `'self'` in the PWA, not in the APK). The service worker
  lets `/songs-<n>/` mp3s pass straight through and serves `/songs/catalog.json`,
  `/songs/thumbs/` and `/songs/lyrics/` stale-while-revalidate from its own
  unversioned `vot-songs-v1` bucket.
- **The verbatim gate (Corbin 2026-09-25).** A song whose catalog row has `vs: true`
  sings the letter's or the scripture's own words; anything else (an interpretation,
  a song not judged yet, a row of an older catalog without `vs`) does not. Only
  verbatim songs get the letter page's ♪ HEAR IT SUNG and a row in its SONGS FROM
  THIS LETTER card (`songsForLetter(key, { verbatim: true })`: each family's `vfeat`
  first; the card's "All N ›" opens the `sung:<key>` list). The song's page names the
  letter alone over a song of its words, "Inspired by Volume Three · 1" over an
  interpretation (utils/song-people.js `songFromLine`). Every other surface (hub,
  shelves, the song page's "More from this letter" and the `letter:<key>`
  list) still lists every song.
- **Songs (12-24)** is one page of covers and one page for every list behind it
  (`ui/screens/SongsFront.jsx`, `SongsList.jsx`, `SongsDownload.jsx`; the switch is
  `AudioSongsScreen.jsx`). `utils/song-places.js` says which lists there are, what each
  holds and in what order, how it narrows and which cover it wears; a list is its
  frame's `v` (`utils/songs-route.js`). A tap on a song is `playSongs` and
  `requestFullPlayer()` (`ui/components/SongRows.jsx` openSong), and a list plays one
  version of each song.

### Kept on this phone (K1, 2026-09-25)

`utils/song-keep.js` (bundle-d, the `SongKeep` global) keeps songs for listening with no
signal; the controls are `ui/components/SongKeepParts.jsx`.
- **Web:** the page fetches the mp3 itself (the song sites are its own origin), checks the
  bytes against the catalog's `b`, hashes them (SHA-256), writes `{ id, blob, bytes, sha256,
  keptAt }` to the `offline-songs` IDB store (v12, `stores/offline-songs-store.js`), reads it
  back and hashes the stored copy; a mismatch deletes it and tries once more. One song at a
  time. A kept song plays from `URL.createObjectURL(blob)`, one URL alive at a time, revoked
  when the track moves on (`_srcFor` in the player). No service worker is involved.
- **Android app:** ExoPlayer cannot read a `blob:` URL, so songs go to the native
  `OfflineAudioStore` beside the downloaded readings (it accepts exactly the song URL
  pattern, file `songs-<n>__<id>.mp3`); ExoPlayer and the WebView read the file under the
  song's own URL. `OfflineAudio.items()`/`totalBytes()`/Remove all leave songs out;
  `songItems()` lists them. A file whose size is not the catalog's is removed and fetched once more.
- Sizes come from the catalog, never `storage.estimate()`; a batch that cannot fit is
  refused first ("Not enough room: needs 380 MB, 212 MB free."). The first keep calls
  `navigator.storage.persist()`. An iPhone Safari tab (not on the Home Screen) is told to add
  the app instead (Safari clears a site's storage after about a week unused).
- Offline, a song stands for the first of its versions in that list that is kept (`leadNow` in
  `utils/song-places.js`): rows, Play all, Shuffle and "Hear it sung" play that one.
- Offline, a kept song plays; one that is not kept shows "Not on this phone" on the bar for
  3 s (paused), then the next kept song plays; with no kept song ahead a song says "This song
  isn't on this phone. Songs you keep play without internet." with "Kept songs ›" (K3; a
  reading keeps the readings' notice). Kept rows carry a quiet ⤓ "On this phone"; Download, or
  Remove from this phone, is in the ⋯ of a song's page. There a version that cannot play is dim.
- A song goes on Recently played when it first really plays ('playing'), not at the tap: an
  offline skip over a song that never played does not file it (K3, device check 09-25).
- The bytes never ride the backup (`backup-roundtrip-matrix.test.js` exempts `offline-songs` by name); the
  ids do, as `songKept` in `vot-audio-library`, so after a restore the Kept list offers
  "Download your N songs again (X MB)".

## One-audio policy

`AudioPlayer` owns one detached `Audio` element. Before it starts, it pauses
other document `<audio>` elements. A capture-phase document `play` listener
does the converse: when a journal memo or another app-owned DOM audio element
starts, it pauses VOT playback, including the loading state. This prevents
memo recording/playback and streamed VOT audio from overlapping.

The Media Session integration publishes title, reader, album, playback state,
position, rate, seek, ∓15 second seeks, stop, previous, and next where the host
supports those APIs. Each `setActionHandler` call is isolated, because the
method throws on actions a given host does not implement and one unsupported
action must not skip the rest. Previous/next are registered ONLY while the
queue holds more than one recording, and are re-decided on every queue-shape
change — track starts and queue edits alike — so a lone saved recording never
shows dead skip buttons. In practice this reaches desktop Chrome only: the web
MediaSession is inert inside the Android WebView, where every recording plays
through the native player (`PlaybackService`, m3), whose own session feeds the
system card. The WebView keep-alive (`AudioKeepAliveService`,
`setAudioNowPlaying`) and the `vot.audioEngine='html'` way back were retired
together (audio2-2 + audio2-3, 2026-11-26); `setAudioActive()` stays on the
bridge, only setting the ViewModel flag and asking for notifications.

## Extension rules

1. Add a new persistent audio field only through `audio-track.js`,
   `audio-library-store.js`, or `audio-positions-store.js`, with an import
   normalizer and bounded data shape.
2. Add an IDB store only with a schema-version bump and a matching
   `idb-adapter.test.js` expectation. Include it in the backup/import mapping
   when it is reader-owned data.
3. Add transport behavior to `AudioPlayer`, then render it from the manager.
   Do not keep parallel queue state in React components.
4. Keep the queue's current item immutable under editing controls. If a future
   feature needs deleting the active item, design an explicit stop/confirm
   flow instead of weakening `removeUpcoming()`. The desk renders the whole
   queue now, so this is enforced twice on purpose: the playing row renders no
   controls, AND `removeUpcoming`/`moveUpcoming` still refuse any index at or
   below `qi`.
5. Keep bundle boundaries intact: pure helper modules can be shared directly;
   bundle-B stores are reached from bundle D by the runtime bridge.
6. Seek from `AudioSeekSlider` on every surface that shows a position — the
   mini-player, the desk, and the Listening Library hub — not from a second
   `<input type="range">` and not from a painted progress div. A
   commit-per-drag-pixel scrubber writes a durable position per pixel; the
   shared slider previews locally and commits once on release (and immediately
   for the keyboard, which is the a11y half of that contract).

## Verification

Focused checks for this module:

```powershell
npm.cmd run test -- app/src/main/assets/src/utils/audio-player.test.js app/src/main/assets/src/utils/audio-listening.test.js app/src/main/assets/src/stores/records.test.js app/src/main/assets/src/stores/idb-adapter.test.js
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

`utils/audio-player.test.js` and its neighbours drive the REAL player singleton through a fake
media element, so the whole-queue picker (played/current/upcoming row states,
re-picking a played recording, the centring scroll), the long-queue window and
its expanders, and both voice shapes (reader chips restarting the letter into
the s4 album queue; edition chips restarting the SAME chapter and moving
`settings.bibleAudio`) are proven as behavior rather than wiring.

The player tests cover loading-state pause safety, trusted direct playback,
the default-reader preference (applied, one-line fallback to the primary,
outranked by an explicit reader, and never applied to "Play all"),
sleep-timer pause behavior (both modes), head-of-queue restart, custom-queue
persistence/restore, audio arbitration, Media Session position reporting and
queue-shape-dependent action registration, and the durable-resume rules (the
30 s floor, the 97 % tail, the 5 s nudge, forget-on-ended, outgoing-track
attribution, and the write throttle). Store tests cover caps, deduplication,
LRU eviction, backup-import normalization, and URL rejection.

`backup-roundtrip-matrix.test.js` is the canary for the registration legs: it
names a store the database declares and the backup does not carry, and takes
each one through Export, a wiped device and Import.
