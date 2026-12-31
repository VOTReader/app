# Songs pass: notes to go on from (2026-12-27, about 15:00 UTC)

**2026-12-31: finished.** The table is `songs-catalog-findings.tsv` (its line times are the files in `times-words/`), four pictures before and after are in `pictures/`, the app's commits are on `lane/songs-pass-2`. The rest of this file says how things stood on 12-27; the end of `record.md` says what became of each open point.

What is missing on this branch: the rest of the listening, the finished table, the seven open points in the app, the
last checks, the pictures. Nothing here is meant for main. Finished code is on `lane/songs-pass` (head c55ae70, 20
commits on 8711c6a).

## What lies here

| File | What it is |
|---|---|
| `record.md` | every finding in the order it was made: F.. the app (F01-F59), C.. the catalog (C01-C25), N.. numbers, each with its state |
| `songs-catalog-findings.tsv` | the finished table of the catalog's mistakes: 336 lines, 313 sure, 23 doubtful, held against catalog 2026-12-30.2299.2 |
| `times-words/<id>.json` | 199 words files ready to be published in place of the catalog's: right words, a time for every line |
| `lost-report.md` | what the one helper found when it tried to get lost (its R1-R16; in the record as F40-F56) |
| `heard.tar.xz` | what the listening programs wrote down (502 songs small.en, 35 small, 31 turbo) and the comparison of all 2,280 recordings with each other |
| `catalog.tar.xz` | the catalog 2026-12-26.2280.3 with its 2,074 words files, as everything here was measured; the sorter's `sorted.json` |
| `scripts.tar.xz` | the walks, the checks (`judge/`), the listening (`asr/`), the helper's walks (`lost/`) |

## On a new machine

1. `git fetch origin lane/songs-pass lane/songs-pass-open lane/morning && git switch -c lane/songs-pass origin/lane/songs-pass`, then the brief's own set-up.
2. Unpack into a scratch folder: `for a in scripts heard catalog; do git show origin/lane/songs-pass-open:songs-pass/$a.tar.xz | tar -xJ -C $S; done`; put `times-words/`, `notes/record.md` beside them.
3. The scripts name the old folder `/tmp/claude-0/s/350173258659/scratchpad`: replace it in all of them where the new one is called otherwise.
4. Listening: a venv with faster-whisper 1.2.1, `asr/getmodel.py small.en` (and `turbo`, `small`), `asr/fetch.sh` for the mp3s (822 were here, only those still to hear are needed).
5. Pictures "before": build lane/morning at 8711c6a into a folder and serve it with `tools/preview-server.py 8091 <folder>`; "after": `now.sh` (8092).

## How a commit is made here

eslint on the changed files; `quiet.sh bash both.sh` (65 song and player test files, the build with its ceilings, the
typecheck; read the counts in `log-tests.txt`); `before.sh TEST-FILES` (the new tests must fail on the commit before);
`commit.sh MESSAGE FILES` (leaves `dist/` out); `git push origin HEAD:refs/heads/lane/songs-pass --no-verify`.

## 1. Pushed on `lane/songs-pass` (this is the first report, so all twenty)

| Commit | What it mends |
|---|---|
| `c00374c` | How much of its text each song sings, and where that part begins: measured and stored (`pt`) |
| `7b70cf6` | Every recording of a letter's own words is a version of one song, in one order, the whole letter first; Next brings exactly what can be chosen |
| `0c210b4` | A song's page shows everyone who sings the letter, whatever each calls it, and says "Part of the letter" |
| `3b05579` | Under a letter stands one card with every version (it went by title and counted short) |
| `c389a66` | A recording without words no longer leads as if it sang the whole letter |
| `3dcc40e` | A sung line that begins with the letter's first words is laid at its own place, not at the letter's head |
| `cbe00fa` | Lines a version sings are bright and can be tapped; those it leaves out are quiet, and a tap says so |
| `304979f` | Times worked out from the sound for songs published without them (first part) |
| `467583f` | The song's page says "Next: …"; a tap opens Up next |
| `c83a052` | In every list the whole letter comes first, and a part says ", in part" |
| `42fceda` | A verse sung twice goes on at the same time round in another version |
| `0a0a5d5` | A second change of version while the first still loads keeps its place (it fell back to 0:00) |
| `7285c0c` | In Safari's engine the player stood at "loading" while it sounded |
| `db51bd1` | The line a version goes on at is lit at once; a tap on a line no longer cuts its first word |
| `0b2534c` | A walk among the versions in both engines (`npm run e2e:songs`), a warning step in CI |
| `270f5ee` | With no signal Next goes at once to the version the page names (it stopped on one that was not on the phone) |
| `a553032` | With the phone on its side the number of versions is no longer cut off |
| `a96fb6e` | The full table of worked-out times: 49 songs have every line, 150 more the lines inside a long one |
| `1518c8e` | The `offset` in a words file is read; those songs' lines stood about 0.4 s early |
| `c55ae70` | "Sung by several" has one card for each letter with everyone who sings it (36, was 30); numbers match the page behind them; a person's page counts only theirs; rows that read alike say their length |

At `c55ae70`, which holds all twenty, the song and player tests (65 files, 1,500 tests), the build with its ceilings,
typecheck and eslint pass, and its new tests fail on the commit before. The git hooks were skipped (`--no-verify`). Not
run yet: the whole test run, `smoke:ci`, `npm run gates`. The browser walks last ran at `a553032`; of `c55ae70` only the
lists were looked at, in Chrome at 390.

## 2. In no commit yet: the app

1. **A version chosen on a song's page never comes onto Recently played** (F45). See: Songs, Sung by several, play a card, swipe to another version, listen; Your songs, Recently played has only the first. Cause: `switchSongVersion` (`utils/audio-player/songs.js`) never calls `_countPlay`.
2. **After a restart the song's page has no "Next: …"**, though Next works (F56). See: play from Sung by several, close the app, open it, open the small player. Probably because the list is built only at the first Play.
3. **One song under two names** (F53). The page says "Come, Love Awaits You"; the small player, Up next and Recently played say "Ven, El Amor Te Espera (…)". Likewise "I AM COME" and "I AM COME (take 2)", "Healing by Faith" and "Healing By Faith".
4. **The gold line at the top of a song's page** ("THE LORD'S WORD ONLY") tells the kind of song and is read as the list that plays; nothing names the list (F54). See: any song played from a person's page.
5. **"Hear it sung" on a letter does not say how many sing it** (F55). See: Come, Love Awaits You (19) beside A Pillar of Strength (1).
6. **A tap on the person already playing, in the row under the cover, does nothing** (F49). See: Come, Love Awaits You, "keeljerry69, 6 versions". It could open the versions.
7. **From a Spanish or read-aloud version nothing near the cover leads to the English sung ones** (F51); they stand under the words. To look at on the new build, with the search's "3 versions" for EscrituraModerna.
8. Seen and not looked into: with no signal and nothing on the phone, Saved keeps Play all and the download button live (F57); in one walk a letter opened by its link right after the first page had a Back labelled "Back to Settings" (F58); whether `cr` is always a string or null, which "Next: …" relies on (F59).

## 3. In no commit yet: the catalog

All in `songs-catalog-findings.tsv`, a line for each song with how it is known: 336 lines, 313 sure, 23 doubtful.

- **Cut off in the middle, sure (3):** `2d3c00f49697` I Am The Amen (8:00.0, stops at word 705 of 914), `31756f69405b` My God, my God, You are Holy! (657 of 1,171), `598bb15fccc7` Untitled (430 of 1,171).
- **One recording shown twice, sure (9):** a nameless copy without times beside the named one: `9d21ef2b7951`, `0b3d95439082`, `cef999a773f0`, `24a0ef97e7a2`, `23a2357fecc1`, `959465e1f142`, `a5784f7a4303`, `1a4a5fca437a`, `f18481ab387d`. Five hidden songs name no double though it is there: `367bac265955`, `70da8a2863fa`, `8308345e485b`, `c8ef1918e833`, `ddf1f5fe4864`. Of the 378 doubles the catalog names 373 are proved by the sound, the other five are other mixes of the one named.
- **Songwriter and times missing that their hidden double has, sure (3):** `3ec73208aec6`, `74f94491cd91`, `d1f466064d85`.
- **Letter missing, sure (11):** eight Spanish translations, and three songs that sing two entries and name one (`dabe84124a1d`, `5de8a286290a`, `a428d7d12961`). No song stands under a wrong letter.
- **Words written down by ear, sure (20):** "I am here" for "I am He", "sun" for "Son". The recordings sing the letter's own words; the right ones are in `times-words/`. `1c8e2e3ff254` has no words file at all.
- **Line times wrong, sure:** `6d9e521a88ab` from 1:10 on, `c9b8d720e76c` three lines; four stand early as a whole: `41928875b747` 1.9 s, `ed620a9bf28f` 0.85, `0f609ad04bae` 0.75, `5b7c92ef7535` 0.64. An `offset` would mend the last three, but only for app versions from `1518c8e` on.
- **Times missing or impossible, sure:** 142 songs have one published line that holds several of the letter's, 48 have no times at all, others begin before 0:00.
- **Doubtful (22):** five whose music breaks off after the last word, four hidden though they are no double (three of them the only song of their letter), one plain reading called sung, eight about the letter named, three nameless ones that look like a known person's, one about its words.
- **For whoever publishes the catalog:** copy the new field `pt` from the sorter's `sorted.json` onto each song, as with `w`, `k`, `g`.

## 4. Tried and dropped

- The right times for songs whose published ones are wrong, kept in the app: the source is to be mended, not covered over.
- Capping a long line's inner times by the singer's pace: no better; only heard times help.
- An extra word on versions that read alike on the song's page: 11 pairs in 1,298 songs.
- "Hear it sung" for Spanish, read-aloud or partly quoting songs: Corbin's ruling is verbatim only.
- "Play all" playing every version on a person's page: one of each is the rule on every list.
- Eight songs heard with fewer words than published: the small listening program had skipped them, the larger one heard them.
- A song without a letter that sings one: looked for among all 1,224 other songs with words, none.
- "Next version" and "Next song" as two names for a screen reader: left as it is.

## 5. Not done yet

- The helper's pictures (`lost/shots`, 21 MB) are not on this branch; its scripts make them again.
- Listening: about 60 songs (partly in a letter's words, or published without words), six for the larger program, and pieces of six songs (listed at the end of `record.md`). The programs still run here; on a new machine they go on with what is missing.
- The seven points of section 2, each a commit of its own.
- Checks over everything: whole test run, `smoke:ci`, `npm run gates`, the walks in both engines at 360, 390, 1280 with a mouse, 180 % text and light, since `c55ae70`.
- The finished table as `songs-catalog-findings.tsv`, the words files and four pictures before and after, in a last commit of its own; then the final report with every finding.

## 6. The very next step

Call `_countPlay()` at the end of `switchSongVersion` in `utils/audio-player/songs.js`, with a test in
`utils/audio-player.songs.test.js` (a version switched to is recorded once it plays, and Next records nothing), run the
checks, commit as number 21. Then points 2 and 3 of section 2.
