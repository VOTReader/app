# lane/kept-media-open: what is not done yet (2026-12-27, 15:00 UTC)

The journal's photos and voice notes in a place that Chrome's clearing leaves alone. This branch is `lane/kept-media`
(its commits up to 3b42828b) put on `lane/evening` 95906865, with four commits that are only here: c3bb6521, 6c58aad0,
19d7be27, ec0d2e40. **Missing: the mends of A12 to A16 and B23 below, and the whole test run and the walks on this joined state.**
This file, and the archive beside it, never go to `main`: drop the last commits that hold them before landing.

## How to go on
1. `git fetch origin lane/evening lane/kept-media lane/kept-media-open`. If `lane/evening` moved, rebase this branch on it. Four of
   its commits went out in the evening's update in another form (371b4bbe, 2ed0754d, e67128a4, 01bead38): where they meet, the
   evening's form stands.
2. Mend A12 to A16 (a design for each is below). bundle-b of `lane/kept-media` has 103 bytes left; here there is room (382,572 of
   the evening's build), so do it here.
3. Whole run (`kit/whole.sh`), walks (a) and (b) on two builds (`kit/joinbuild.sh`: switch false and true), the refuters' scripts,
   `npm run -s smoke:ci`, `npm run gates`.
4. Push to `lane/evening` without force, `NEW_ONES_KEPT = false`, dist left out.

## Open findings, with a design
**A12. The mark in localStorage can be lost.** On a really full disk Chromium throws localStorage of all sites away, `vot-media-kept`
with it (gone after 200 s with five other sites open, not after 75 s with three). Second update: one more hour in which new ones go to the old place. Second update taken
back: list, delete, a backup and markLinked do not ask the kept place until a photo of it was looked at (stand-in: 11 bad of 240
lives, 5 deleted ones back, 6 "missing" while the bucket refused).
See it: `refA/l26-markgone.mjs 200` (NEWROOT = a build with the switch on); bare: `refA/l25-lsfull.mjs 70 3 400`.
Design: the database in the bucket is the proof, the mark only a note of it. (1) `startMediaMove` (bundle-d, 8 s after every start,
nobody waits for it): no mark, and `(await keptBucket()).indexedDB.databases()` names `vot-journal-media`: set the mark to '1'
(ripe). Never open the database for this, that would make it. (2) `home()` asks the same before `begin()`. (3) `begin()` in a try: a
full localStorage must not turn a photo that was found into an error. `refA/cure2.patch` is another form of (2), tried once, held. (4) `find()` without a mark: null only where the browser has
no buckets at all (Safari, Firefox, the phone app); where it has them and one refuses or does not answer, the error, as with a mark.

**A13. One recording that cannot be read stops every backup, for good** (older builds too; a power cut leaves such a one).
See it: `refA/l14b-backup.mjs new` and `old`: "Couldn't save the backup. Try again.", no file.
Design: `buildV3Manifest` reads the last byte of each blob (`blob.slice(-1).arrayBuffer()`, under the deadline). One that refuses is
left out and counted; the toast says it with words there are already (`_mediaNotSaved`: "1 photo or voice note couldn't be saved"),
the export counts as 'partial' and still resets the reminder. Second half: a Merge treats an id that cannot be read here as not on
this phone, so the file's good one lands (not in the list Undo deletes).

**A14. In the first update a voice note cannot be read when the power goes within about 2 s after Save** (older build the same).
See it: `refA/batt2.mjs new 1 5 0.5,1.5,2.5` on a build with the switch off: unreadable at 0.7 and 1.7 s.
Design: `ask()` in journal-media-store.js writes `durability: 'strict'` at the old place too, but only where the browser has storage
buckets and is not the phone app, so Safari, Firefox and the app stay as they are. Tried by refuter A: 8 of 8 whole.

**A15. A recording under way when Chrome clears is lost at Finish, wherever it goes to the old place** (first update, older build, no
grant): "Couldn't save the voice note. Try again." never works, for the old place refuses the new, empty database until the page is
loaded again, and the page waits for the sheet. Into the kept place it holds (15 of 15, on e67128a, before there was a switch).
See it: `refA/l7d2.mjs 7000 10300 0` (KIND=old for the older build): 3 of 3.
Design: a put, and only a put, may make the database anew after `ended` (`place()`, onupgradeneeded). From then on that place says
nothing of what it lacks: a get finds or rejects, never null; list, ids and delete reject as they do today, until the page is loaded.
The take has its mark and `draftFor`, so the entry or the Journal offers it after the reload.

**A16. Second update: an entry newer than the newest automatic copy goes with the clearing (known); its media stand for good and are
offered nowhere.** See it: `refA/l13-between.mjs new`, `refA/l16-early.mjs new 1000,3000 crashed`.
Design: when the sweep keeps something for the first time because of '*' (use-journal-media-sweep.js, heldLongEnough), a recording
gets its `unlinked` mark back, and the Journal offers it (Recover / Discard). To weigh: one he deleted whose bytes were still waiting
for the sweep would be offered too. Photos have no such offer; they stay unseen.

**B23. After a Replace in one tab, an entry comes back that the backup did not have**, when another tab stood in its editor: that tab keeps
a draft at its reload and the next start puts it back. Older build the same. See it: `refB/c26.mjs new replace idle|before|after`
(3 of 3 on 42a44c13). Design: after a Replace or Delete all in another tab a draft is put back only if its entry still exists or
something was typed after the change. Look first at what 9de26db3, 654d1f49 and 9010ca62 on `lane/evening` do already for Delete all
(`refB/c10.mjs`, `c11.mjs`), and run c26 on this branch.

**Not traced:** refuter A's life with seed 322 on the first update (`refA/rlife.mjs 322`, STEP1=1): a photo and a voice note missing after a
full disk and a reload, without a clearing by the script. It fits Chromium's own clearing at no byte free, which the first
update does not guard against.

**Only read, to look at:** B20's mend (b1be025f) compares the two recordings when the backup is staged, not when it lands
(`commitStaged`). An older tab that sleeps answers 1, not 2, so its recording is still offered here (76fde692). dropMedia and the
sweep hold the journal's save lock while they wait for the old place, which may never answer after a clearing. A photo whose
place takes longer than 8 s to open stays an empty frame until the entry is opened again.
B22 has a design now: a time on each `gone` mark, and the mover obeys only those younger than 10 minutes (`refB/g1.patch`, not tested).

Left on purpose: A3 rest (a delete in the first 4 ms of a page's very first use of the store), A7 (Delete all my data, killed within
25 ms of the tap: all is back), B22 (a photo deleted and brought back through the old place moves at the second start only).
Open, not ours: A9 (a transaction begun between Chrome's forced close and its event never ends), F5, F11, F13's rest, F14, B16.
Thought through, not reproduced: a tab whose list of entries is stale, that opens the editor after another tab's clean-up, can bring
a part back without its photo.

## State of the tests on this branch
- Build: both positions of the switch fit the bundle ceilings (f44ae7bb).
- Typecheck clean, eslint of the changed files clean (19d7be27).
- Whole run (19,678 tests, three parts): 87 red at first. 6 were this lane's own tests (ec0d2e40, 3c32013d). 2 are red on bare `lane/evening`
  95906865 too: `StudyFigure.test.jsx` (-299.99999999999994 against -300) and `tools/check-ui-words.test.js` (it takes the codes in
  `utils/song-times-table.js` for a long sentence). The other 79 were this machine's: the old dist put back in the middle of the
  run (service worker, stamp-worker) and time-outs of 20 s under load. All eight files repeated on a fresh build at 3c32013d:
  358 of 360 green, only those 2 red. Typecheck and lint of the whole tree: clean.
- Walks (a), (b), refuters' scripts, smoke:ci, gates, w1 to w14, random lives: NOT yet run on this branch. They were on `lane/kept-media`.
  Walk (b) at b1be025f: bucket well, moved, slow, refusing, never answering: 5 of 5 all good. Walk (a) at c03eb240: 4 of 4 the same as the older build.

## The archive (`scripts.tar.xz`)
RECORD.md is the log of the whole job. `steps/` walks (a) `s1.mjs <old|one> <''|refuse|never|slow>` and (b) `s2.mjs "" <''|moved|slow|refuse|never>`
(STEP1, STEP2, OLDROOT name the builds); `walk/` w1 to w14 and `rand.mjs` (OLDROOT, NEWROOT); `kit/` commit, build and run scripts;
`mineB/`, `refA/`, `refB/` the refuters' scripts, with their notes. `refA-notes.md` and `refB-notes.md`: what each
script shows and what they had still planned. Paths in them point into the scratch folder of that machine:
unpack, then replace `/tmp/claude-0/s/413768683802/scratchpad` by the new folder.
