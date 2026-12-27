# Review of lane/room-2 against BASE 3a6efe942

State of 2026-12-27, 14:50 UTC; the work stopped here before its end (section 4 says what has not run).
Covered: the 64 commits up to a51dab369 and the five after it (2728df206, b6468454a, 01dd4f569, 0000c67fe, a5dbb78aa; the last one only read).
`review/` below is /tmp/claude-0/s/624242455109/scratchpad/review. BASE is wt-base, LANE is wt-lane beside it, NOW is `review/wt-now` (0000c67fe, built by me). Every walk runs one script on both built copies and compares what the page shows and is named (DOM, roles, names, states), what is told, where the focus is and what is stored. Most differences were run again; not all of them, and not all with BASE against BASE as a control. Where I judged from the stored values, from what differs or from the code alone, the line in 1b says so.

## 1. Findings, worst first

RESULT: in every state the app itself can write, I found nothing a reader had that is gone. One page did not open any more in a state that only a foreign or damaged file brings (finding 1, from 01dd4f569, mended in a5dbb78aa). What follows after it is small; by "no caller" I mean that I searched every use in both copies.

1. MENDED IN a5dbb78aa (I read the mend, `(MONTHS[...] || '').slice(0, 3)`, and it holds by reading; I have not run it). LOSS, PROVEN, IN A STATE THE APP ITSELF NEVER WRITES. Commit 01dd4f569 (after a51dab369; not in a51dab369). One journal entry whose stored date is no date, and the whole Journal page does not open any more.
   What the reader had: the page Journal lists every entry; the one with the broken date says "undefined NaN, NaN · NaN:NaN PM", all the others are there and open. At 01dd4f569 and 0000c67fe: "Something went wrong. This page couldn't open." for the whole Journal, so no entry can be reached from it.
   Where: `src/data/journal-helpers.js:579`, `MONTHS[d.getMonth()].slice(0, 3)`: `MONTHS[NaN]` is undefined and `.slice` throws; BASE (line 574 f.) read the short name from a list of its own and only wrote "undefined". `shortDate` is also asked by the entry's own page, the card's menu, "Journal here" on a letter and the insert sheet.
   State: `created` of one entry in `vot-journal` is a word or a number written as text ("1798380000000"). The app writes numbers only, and the import does not check the field (`utils/import-validators.js` looks at the list, not at an entry's date), so it takes a backup file that something else wrote or changed.
   Proof: `node walks/baddate.mjs` (logs/q56.out): the two states above differ as told, the console of LANE says "Cannot read properties of undefined (reading 'slice')"; a date written as "2026-05-14T10:00:00Z" is the same in both. And `node fn/dates.mjs`: 54 of 477,513 answers differ, all of this one function.
   Sure of the difference; I know of no way a reader comes to such a date without a foreign file.

2. SMALL, PROVEN, NOT VISIBLE TO A READER AS FAR AS I CAN FIND. Commit 34 (a2e24d8). Words of a note that never got its record are thrown away by Remove in Saved answers, where BASE left them in storage.
   Where: LANE `src/ui/screens/AnswersSaved.jsx:56` calls `removeGroupsWithUndo` (`src/utils/annotation-undo.js:48`), which calls `NoteStore.remove` for every mark, with a note or not, and that clears the kept draft (`src/stores/note-store.js:136`). BASE `AnswersSaved.jsx:59` called `NoteStore.remove` only where the mark had a note.
   State: a highlight in an Answers topic; "Add note", words typed while the disk refuses the note's record (QuotaExceededError on `vot-notes`), the app closed; opened again; Answers > saved > options > Remove, then Undo.
   Proof: `node walks/anssaved.mjs norecord` (run twice, logs/q34.out and logs/q36.out): `vot-note-draft` after Remove and after Undo is `["Words I had not saved yet"]` on BASE, `[]` on LANE.
   Weight: in the same run BASE, with the draft still there, opens an EMPTY editor on "Add note": that button writes a new note record first, so the draft is older than the note and `noteDraftRecoverable` (`src/utils/note-draft.js:195`) calls it stale. So the words are not offered on BASE either; only the leftover entry differs. The other way back, `restoreUnsavedNotes`, needs a draft with its `lost` part, and then the note is put back at the start and has a record. BASE's own mark card always did what LANE now does here too. Sure of the storage difference, fairly sure that nobody can see it.

3. SMALL, BY READING. Commit 39 (3920e5f). "No room" is now also the answer to an error with code 22, or with "quota" in its words, where three places asked for less: web downloads (`src/utils/offline-audio-web.js:908`, asked for the name QuotaExceededError only), kept songs (`src/utils/song-keep.js:635`, the same), the copy an Undo of a restore needs (`src/utils/merge-undo.js:39`, name or code 22). A download that meets such an error waits for room instead of failing with a retry. I found no error on those paths that has the words and means something else.

4. SMALL, NO LOSS. Commit 60 (42aaf19). Eleven pictures inside buttons that have a name now carry aria-hidden="true" (ChapterBookmarkBtn, DownloadChooser twice, ProphecyCard, ThemeBtn twice, JournalEditorScreen twice, JournalViewerScreen twice, JournalRecordingSheet). What a screen reader says is the same: the button's name.

5. THEORETICAL. Commits 06 and 29 (b3024e6, 58b70e2). `src/ui/screens/AudioCollectionScreen.jsx:139`: BASE asked for the studies file each time the study of the page changed, LANE once for as long as the page stands. It would matter only where the file failed to load and the page goes from one study's recordings to another's without closing. I found no such way: a study's recordings are opened from the list of studies or from the study's own page, and a change of tab mounts the page anew (`src/app.jsx:694`, key by tab).

6. THEORETICAL. Commit 31 (906e56a). `src/ui/screens/ScriptureWebScreen.jsx:454`: with the web's menu open and its box not in the page, a press closes the menu on LANE and did nothing on BASE. The box is always drawn while the menu is open.

7. THEORETICAL. Commit 35 (4080f25). `src/ui/components/MenuRow.jsx:14`: the Share row of the ⋯ menu draws no second line where the page's title is empty; BASE drew an empty one. Every page with a Share row has a title.

8. THEORETICAL. Commit 43 (b98c9a0). `src/stores/notebook-store.js:67` finds a notebook by its name among those stored: one without an id, or two with the same name, would be taken in stored order. The app writes neither.

9. NOT A LOSS. Commit 47 (f117985). `src/ui/components/VerseLines.jsx:128` also hears touchstart as "the reader is here" (BASE: pointerdown, wheel, keydown). A finger sends pointerdown at the same moment.

10. NOT A LOSS. Commit 30 (e68c8f2). Progress, the Bible's and the studies' first pages and Links also draw again when a lazy file lands that they did not listen to before.

11. ORDER ONLY. Commit 34. The word bar takes the marks' copies for the Undo after it has let go of the chosen words, and the mark's card closes before the removal instead of after. The Undo brings the same marks back (undo walk).

12. THEORETICAL. Commits 07 and 49 (6b84bb3, 26200c1): `showUndoToast(…, null)` and `keyedBlock(root, null)` would throw where one old copy did not. No caller gives null.

## 1b. What was compared, how often, and every difference with my judgment

LOSS = a reader has less. CHANCE = a matter of the moment. WALK'S OWN = made by my script. S = the same in both.
From "backups" on, my walks compare BASE with 0000c67fe; the ones before it with a51dab369.

**The reader's own data**

- backup export: Your data, what Back up now writes: name, kind, every part, store, photo and memo. Runs: 1. S. The two files differ in 12 values that are the clock (export date, diagnostic times, one opening in the history, two places) and in the check sum of 4 bytes after them.
- backups (new since 14:42): each copy's own export added and put in place, with Undo; the oldest backup (v1) added. Runs: 1. S for 3 of the 4 own ones. "own export of LANE, added" and "v1, added" differ in the order of two rows of the history (Genesis 1 and a letter), once this way and once the other: CHANCE, run down: my kept library has a row stamped 619 ms after the moment my walks start their clock at, and opening the page writes a row at 600 to 641 ms. `joinByTime`, the merge and history-store.js are the same in both. Judged from the stored times and the code; the repeat with a control has not run.
- odd records (new since 14:42): a field gone, empty, of another kind, far too big, or a record twice, in 12 of the reader's stores; 48 pages that read them. Runs: 1. S: page, console and what is stored afterwards.
- baddate: one journal entry whose date is no date, 3 states. Runs: 1. LOSS in 2 of 3: finding 1, mended since.
- old states ls, db1, db9, broken: localStorage only (before the database), database versions 1 and 9, broken records: 12 pages each. Runs: 1. S page by page. One line differed: my copies told their build number: WALK'S OWN, mended; the run after the mend has not come yet.
- old states, 6 restores killed, landed, refused, failed: 9 pages each and what is stored. Runs: 1. S, the same line, WALK'S OWN.
- your data: Settings, Your data, phone and wide: sizes, parts, copies. Runs: 1. S.
- saved answers: list, options, remove, Undo; with notes; with a draft; with a note never recorded. Runs: 2. S for plain, noted, draft. norecord: finding 2, in both runs.
- notebooks: list, note, journal: made, made twice, renamed to a taken name, deleted, Undo. Runs: 1, list 2. S. One stop in both copies: WALK'S OWN, mended, run again.

**What a reader does**

- undo card, bar, lists, saved: marks, colors, notes, links, bookmarks taken away and brought back, what is said, how long it stands. Runs: 1. S but for the bar: `--sel-sheet-h` a few px: CHANCE (the bar is measured while it comes in; judged from what differs, not run again). card and lists stopped once in both: WALK'S OWN, mended, to be run again.
- said: what a screen reader is told: play refused, bookmark, mark, copy; and 7 more. Runs: 1. S for these 4; of the other 7, 5 stopped in both copies and 2 (a mark taken away, and its Undo) recorded next to nothing: WALK'S OWN, mended, to be run again.
- menus: the page menu, the gear, the pickers on home, letter, chapter, answers, journal; keys, press beside, focus back; phone and wide. Runs: 1. S but for one line of wide answers, once. NOT JUDGED YET: its repeat has not run.
- gestures: real touches: sheets pulled, swipes between pages, full screen, auto-scroll, tabs, home's order, holding, pinching, the queue. Runs: 1. S, all 10 parts. Differences in the first tries came from my script (a menu left open, a wrong page name): WALK'S OWN.
- search: recents, editions, orders, none, suggest, yours, open, fails, place. Runs: 1. S.
- record: a memo kept, thrown away, the microphone refused. Runs: 1. S.
- downloads: choose, a queue of 59, 29 failed, saved, everything, a collection. Runs: 2. S but for saved and everything: how many "Downloading N of M" lines fell into the time: CHANCE.
- songs: list, play, yours, people, search, letter, music. Runs: 2. letter once and play once, each S in the other run: the shuffle's order and the playing clock: CHANCE.
- studies, My Web, progress, marks, lib: reading, listening, links; the web's own list; marks also in WebKit. Runs: 1 to 2. S; in WebKit one line, the word bar's opacity in its fade: CHANCE (judged from what differs, not run again).

**Rare moments**

- missing: each lazy file refused, asked again, let through: letters 12 pages, Bible 5, Matthew 2, Answers 3, its meta file 2, studies 7, web 1, cites 1, read-along 2. Runs: 1. S, all 35.
- bundles: bundle-a, b, c, d, w and the style sheet not coming. Runs: 1. S to the reader. Without bundle-a LANE writes one more error to the console ("reading 'onIdle'"); the page is the same.
- asked (plain browser): 158 of the questions answered at build time, asked at their own moment on 68 pages. Runs: 1. No other answer.

**Sweeps**

- looks in WebKit, phone, dark: 68 pages, 21,815 elements: place, size, color, fonts. Runs: 1, four pages 3 times. 4 pages, at other places every time: a page caught while loading: CHANCE.
- every: every control of a page pressed once: page, focus, what is said, stores. Runs: pages 0 to 2. S, 53 controls.
- inside: what a page asks for and leaves behind (files, timers, listeners). Runs: pages 0 to 15. The search's own work after the start (timers of 0 and 100 ms, its files) falls to other pages; looked at alone it is of the same kinds and at the same moments in both: CHANCE.
- monkeys 1 and 11: a random reader, 11 and 7 areas. Runs: 1. CHANCE only (the clock, a shuffle).

## 2. Per commit (what I checked, whether it held)

"Read" = the whole patch read against BASE at least twice. "Asked" = the old and the new function given the same inputs in node (`review/fn/`). "Walk" = one script run on both built copies in Chrome, what the page shows, says and stores compared.

01 e3c5c9e  props no caller passes: HOLDS. An AST search and a grep of every JSX use in BASE (also the four `Tool`s and `ConnectionRow`, whose Open button and its CSS went): no caller gave any of them.
02 32d586b  declarations only: HOLDS.
03 1f916cc  numbers nobody reads: HOLDS. Every reader of `unitState` reads status/saved/count; `failed` turned into `none` is compared by no reader; `degree`, `keptPairs` read nowhere; the removed icon names asked for nowhere.
04 c780864  arguments nobody gives: HOLDS. No shortened function is called with, or handed on as a callback that gets, the dropped argument.
05 79defad  ⋯ menu and gear's sheet in one place: HOLDS. Menus walk on phone and wide (home, letter, chapter, answers, journal): opened, arrows, Tab, Escape, press beside, focus return. One line of wide answers differed once; its repeat has not run.
06 b3024e6  one way to ask for letters/Bible/studies: HOLDS. Same loaders, same moments; finding 5 (theoretical).
07 6b84bb3  one Undo toast: HOLDS. All callers read (words, id, how long it stands, what Undo does, what happens when it goes); undo walk; said walk for 4 of its 11 parts (the other 7 are to be run again); finding 12 (theoretical).
08 b28a92c  Play next / Add to Up next rows: HOLDS. Read; songs and queue menus in the walks.
09 9fcc225  an iPhone's Safari tab: HOLDS. Equal in every branch by reading.
10 c84dcf1  the recording a URL names: HOLDS. Asked; no letter-case difference.
11 804b9a7  the picker's collection by its label: HOLDS. Differs only for a collection without volKey; there is none.
12 81945a7  months' names, plans' version: HOLDS. Asked; same store, same subscription.
13 5cd2c85  comments only.
14 a9513fd  two unread inks: HOLDS. Read by nothing.
15 c5558c6  "N% read": HOLDS. Same source and the same rounding; asked.
16 8e0bf50  full-screen double tap: HOLDS. Same refs cleared at the same moments.
17 67c77c9  audio stores' dates: HOLDS. Asked.
18 582fa53  toast timers: HOLDS. Same three timers, same moments.
19 051e1aa  a verse block cut at its markers: HOLDS. 587 footnote values of the app and 160,000 made-up inputs, 0 different.
20 98e948c  "Show more" of the download queue: HOLDS. Read; downloads walk with 59 recordings in line and with 29 that failed.
21 046c62c  journal media on disk: HOLDS. Same count and sum.
22 ae8bf7d  a style no screen sets: HOLDS. No user in either copy.
23 7548281  the marks' colors as hex: HOLDS. The same eleven.
24 01e5510  comments only.
25 c7875a8  tests only.
26 360ff6b  lazy data files one kind of thing: HOLDS. Same loader, retry, notifying, forgetting. Walks: `missing` (the letters, the Bible, Matthew, Answers, its meta file, the studies, Scripture Web's data, the verse cites and the read-along times each refused, asked again, then let through: 35 pages, all the same) and `bundles` (each built file missing in turn).
27 75f6bc1  link target pickers: HOLDS. Props compared one by one; undo walk (links).
28 9872f78  comments only.
29 58b70e2  one hook for the studies: HOLDS. The eight old copies compared with the hook; studies walk (reading, listening, links, progress).
30 e68c8f2  store versions through one hook: HOLDS. Same stores or a superset (the chapter index always hears bookmarks, Links also hears Answers landing; finding 10).
31 906e56a  a press beside closes: HOLDS. The five old effects compared; one theoretical difference (finding 6).
32 cc1371b  the pieces of a mark: HOLDS. Read; marks walk.
33 66ccd1d  the book name of a link: HOLDS. Asked with every book.
34 a2e24d8  marks off with an Undo: HOLDS for the reader; finding 2 (a leftover in storage goes earlier), finding 11 (order only).
35 4080f25  MenuRow: HOLDS. Menus walk; finding 7 (theoretical).
36 dd4a330  the web card's buttons: HOLDS. Names, order and classes the same.
37 0f7c066  nearest threads to a tap: HOLDS. 15,400 taps, the same threads in the same order.
38 2c318d7  a held edition: HOLDS. Same hold and release; search walk with other editions.
39 3920e5f  one test for "the disk is full": HOLDS (a superset of every old test); finding 3.
40 0bd3bbc  React's short names per file: HOLDS. Free variables of every file checked; both built copies run.
41 9a994ba  the same for bundle-b: HOLDS, same check.
42 91997a9  one JSX factory: HOLDS, same check.
43 b98c9a0  which notebook has a name: HOLDS; finding 8 (theoretical). Notebooks walk: made, made twice in other capitals, renamed to a taken name, deleted, Undo.
44 486bec8  the words a mark is drawn as: HOLDS. 240,000 carets, 0 different.
45 5ed193e  months in one list: HOLDS. Asked.
46 9a97520  marks drawn on a block: HOLDS. Read; marks walk.
47 f117985  finger, wheel and key: HOLDS. Events and capture compared per user; only the verse lines hear one more (touchstart, finding 9).
48 24a7ebf  the tab on screen, whether in a plan: HOLDS. Same value in every branch.
49 26200c1  a block by its key: HOLDS. Would throw on a null key; no caller gives one (finding 12).
50 6880df5  settled guards: HOLDS. All 340 questions answered at build time (131 kinds, 111 names) asked of the running built page in four kinds of browser (plain, Android shell, old shell, iPhone), and 158 of them at their own moment on 68 pages of a third build that asks for real: no answer differs.
51 242d94e  opening page and letters: HOLDS. 15 collections, 858 pages, 2,619 questions, 0 different.
52 8c43992  tools only.
53 a4b4bcb  by name, not through window: HOLDS. The names are there when read; search walks.
54 8cca982  read once: HOLDS. The 112 names are all there at bundle-d's start, and nothing in the shipped code sets one of them again.
55 14cc0e8  backup checks in bundle-d: HOLDS. The same code, one place; restores of both copies' own exports, added and put in place, with Undo, and the oldest backup (v1) added; the other old backups have not run.
56 e8f9ea1  what Your Data measures: HOLDS. The 27 stores the same.
57 5105525  long lists in bundle-d: HOLDS. The same code.
58 616a119  long text, entry date, places in a note: HOLDS. The same code; no other user of the names that left the window.
59 dae2688  the journal's parts named: HOLDS by reading; notebooks, memos and the menus on the journal's pages the same; the journal's own walk has not run.
60 42aaf19  one frame for pictures: HOLDS. All 100 pictures drawn in node and compared: 68 the same, 32 differ only in how size or fill is written; finding 4.
61 f913c2c  tests only.
62 75d8453  Hebrew and Greek in bundle-d: HOLDS by reading: the same code; the words walk has not run.
63 59ac9d0  install offer: HOLDS. State only in one place on the window; by reading, the install walk has not run.
64 a51dab3  a type comment only.
65 2728df2  (after a51dab3) the word finder asks for the edition through window again: HOLDS. `src/search/index-builder.js` is byte for byte BASE's again; readable builds before and after differ in that one line; bundle-d 2,176,030 to 2,176,079 bytes as said.
66 b646845  ARCHITECTURE.md only.
67 01dd4f5  (after a51dab3) the months and a day in words in one place: finding 1 (a page that no longer opens, on a date that is none); else HOLDS. Asked: 477,513 questions in nine time zones (`review/fn/dates.mjs`), only `shortDate` of a broken date differs.
68 0000c67  (after a51dab3) a day's key in one place: HOLDS. The same script: plans' day, streaks' day, file names, the restore's stats, the notes' export, all the same, also at the first and last millisecond of 800 days in nine time zones.
69 a5dbb78  (after a51dab3) a date that is none does not shut the Journal: HOLDS by reading; it mends finding 1. The odd entry reads " NaN, NaN" where BASE wrote "undefined NaN, NaN"; nothing else changes.

## 3. What I did not or could not look at

- No real iPhone or Safari, no Android phone or real WebView, no Firefox. Driven: Chrome (headless, this machine's), at a phone's size with touch and at 1280 x 860 with a mouse; Playwright's WebKit 2359 at an iPhone's size for the walks named above; the Android shell, the old shell and an iPhone's Safari as stand-ins inside Chrome (`review/fx/shell.mjs`), so far for commit 50's questions only. Chrome 108 and Safari 16.4 themselves were not run: I only checked that LANE uses no newer syntax, lookbehind or browser API than BASE (`review/tools/syntax.mjs`).
- No real screen reader. I compared names, roles, states, live messages and where the focus is, not speech.
- No outside host was asked. Recordings, pictures, the songs' catalogue and the download relay were answered with a 404, with a made-up 20 to 40 s sound or with a made-up catalogue. So real buffering, real lengths, Range requests and the real relay are not covered.
- An update of an installed app has not been played by me yet (walk `update`, section 4). `dist/`, the asset integrity list and the cache version are made at landing and were left out, as asked.
- Not runnable on the read-only copies (they need git or a whole rebuild): check-bundle-budget, check-mark-anchors, check-block-ids, check-asset-integrity.
- Kotlin, index.html, the service worker, the manifest and the published text: the branch does not touch them (only checked that, by `git diff --stat`). In `src/data` it changes code only: `journal-helpers.js` and, after a51dab369, `plan-engine.js`.
- Speed: only on this machine, with other work running on it. How fast the first page stands has not been measured in turns yet; the bytes asked for at a cold start went from 996,197 to 986,574 (gzip).
- Of 441 changed functions, 129 have not been run by any walk of mine yet (`node tools/uncovered.mjs`, list in logs/uncovered.txt); those I know by reading only.

## 4. What is left (queued runs that have not run, in my order)

1. The reader's own data: the other old backups, added and put in place (`backups.mjs` v1 replace; v2, songs, weekly; cut, junk, newer, empty; first, nocrc, crc, counts); more odd records (`mangle.mjs 12-160`); an update of the installed app, also with a note half written, and back (`update.mjs`); the old states once more (`oldstates.mjs`); a second tab, a restore and an erase in it (`second.mjs`); 15 browser APIs taken away one by one (`without.mjs`); the install offer (`install.mjs`).
2. What a reader does: `player.mjs`, `journal.mjs`, `undo.mjs card,lists`, `words.mjs`, the 7 parts of `said.mjs`, `web.mjs` on phone and wide, `rotate.mjs`, `menus.mjs --wide --only=answers` twice (the one difference not judged yet), `firstrun.mjs` with the tour, `hosts.mjs`.
3. Chance: monkeys 21 to 29 (wide, light, Android, iPhone, full disk, flaky, old shell, empty); `asked.mjs` in 7 more kinds of browser.
4. Sweeps: `every.mjs 3-69`, `everypage.mjs` (studies, letters, Matthew, Bible), `inside.mjs 16-69`, WebKit `undo` and `menus`, `looks.mjs` in five dresses. These mostly repeat what is shown already.
5. Not in the queue: how fast the first page stands (`firstpage.mjs`, needs a quiet machine), `e2e-sw-refused` on both copies, a WebKit private window, the 129 changed functions no walk has run.

To go on: bring `review/wt-now` to the newest commit and build it there, then `review/queue.sh 58` (queue.txt stands ready from line 59). All of my scripts take LANE=<copy> for another lane build.
