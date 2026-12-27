# Report on the 70 claims

Builds: d is 34d9a26 (port 8101), main is dd061e055 (8102), fix is 50f833d9c (8104). "Browser" means I saw it there, with the engine named. "Code" means I only read it. Screens were 390x780 unless I say otherwise.

**In short.** I could not show any mended fault to be no fault at all. Six points in section 1 are wrong in part, among them the reason for dropping E7. Three mends have a hole of their own: D2, B11 and C5. I met two new faults that readers meet (a question typed early in Answers, and a reading place lost when a file comes late), and one thing for whoever lands the work. Seven claims I did not reach.

## 1. REFUTED or WRONG IN PART

**A2. "New since 40" is wrong: main does it too.**
Steps: leave The Seventh Day on its last line, mark The Wide Path as read, tap Continue on Home. Main opens The Seventh Day at 2,266 of 2,266, as d does. Browser: main in Chromium and WebKit, d in Chromium. The fault and the mend are right: fix opens it at 0 (WebKit).

**A6. Cured only in half.**
The button now has its name and opens the study once the file is in, but at the top instead of where he left it: left at 900, opened at 0. Browser: fix, both engines. The cause is not the button but new fault 2 below.

**A1 and A3 to A7. They leave out that the bar's Continue button is off by default.**
`showReadingDot: false` in /tmp/claude-0/s/119878012434/scratchpad/fix/app/src/main/assets/src/hooks/use-settings.js:212 (code). Every reader meets only A2 and the card half of A1.

**E7. The reason for dropping it does not hold.**
It says neither end of a link is the verse being read. But the rule for + and - already keeps "a verse, or a thread's nearer one" in view: /tmp/claude-0/s/119878012434/scratchpad/fix/app/src/main/assets/src/ui/scripture-web/use-web-keys.js:145-149 (code). `frameFound` (/tmp/claude-0/s/119878012434/scratchpad/fix/app/src/main/assets/src/ui/scripture-web/use-web-selection.js:386) is about opening a card, not about zooming.
Steps: on My Web open your own link's card and press + three times. One end of the link is off the screen with its card still open. Browser: fix, both engines. lane/web has mended it in d725d48a1.

**E23. Smaller than said.**
I saw it only on short screens, and only when filters are cleared: at 360x640 for 66 ms in Chromium and 15 ms in WebKit, at 390x664 for 43 and 51 ms. At 390x780 d shows nothing. Browser, both engines. The mend is right: none on fix.

**F7. The number is out of date.**
The joined build (411,914 bytes) holds only four of these mends. All of them together add 359 bytes to bundle-b.js. Three lanes are over the 411,600 ceiling by themselves: lane/answers 413,014, lane/studies 412,825, lane/way 412,266. File sizes measured, no browser.

## 2. A MEND AT FAULT

**D2, c9107ed12. After Undo a short page still marks itself as read.**
- Steps: open "As God Is Three Aspects" (180 words), go to its end, Mark as read, Undo, stay there 20 s, go up about 500 px. It is marked as read 1.5 s later in Chromium, 1.2 s in WebKit.
- "Envy" in Words To Live By (81 words), 12 s at the end, then to its top: marked 0.15 s later in both engines. After only 2 s at the end: 5 s later (Chromium). All browser, on fix.
- It should stay not read: the commit's message promises that the count begins anew once the end is off the screen.
- Cause: /tmp/claude-0/s/119878012434/scratchpad/fix/app/src/main/assets/src/hooks/use-read-tracker.js goes on adding time (line 290) and crediting paragraphs (303-326) while he stands at the end. Line 299 only sets `begun`, and line 329 then marks the page on what was counted meanwhile.
- Smallest cure, tried: at line 299, when `begun` turns true after an Undo, set the paragraphs' credits, `creditedWords`, `activeMs` and `reportedCount` back to nothing. Both pages then stayed not read for the 6 s I watched, in both engines.

**B11, 24eeb5e25. It keeps the box's early list also when that list is empty.**
- Steps: type "what happens when we die" before the search engine is ready ("Nothing in Answers"), tap the closest topic, then Back. Fix still says "Nothing in Answers" (WebKit). d shows the engine's 8 topics there (Chromium).
- Cause: /tmp/claude-0/s/119878012434/scratchpad/fix/app/src/main/assets/src/ui/screens/AnswersHome.jsx:443 keeps the words as answered by the box, and line 442 then does not ask the engine.
- Smallest cure: keep `byBox` only when the box had rows. It is in my build, but I did not try this Back there.

**C5, 3b3d87bf5. No digit is cut any more, but a figure breaks inside a group of three.**
- Steps: the Odds Chart at 390 px and text at 180 %. "36,028,797,018,963,9" has "68" under it, and "1,125,899,906,842,62" has "4". Browser: fix, 6 rows in Chromium; 19 rows in WebKit at 360 px and 240 %.
- Picture: /tmp/claude-0/s/119878012434/scratchpad/refute/shots/c5-fix-390-1.8--fix-chromium-390-180.png
- Cause: `overflow-wrap:anywhere` in /tmp/claude-0/s/119878012434/scratchpad/fix/app/src/main/assets/app.css:2454.
- Smallest cure: what lane/studies has in 0ec31e36a, `container-type:inline-size` on the row and `font-size:min(1em, 8cqw)` on the figure. Read only; I did not look at it in a browser.

## 3. NEW

**1. A question typed soon after a cold start stays at "Nothing in Answers". On d and fix, not on main.**
- Steps: open the app, go to Answers, type "what happens when we die" within the first four or five seconds.
- What happens: "Nothing in Answers for ..." stays, also after 25 s and with the keyboard put away. Pressing Enter too early does not help; Enter once more, or other words, does. Browser: d and fix in Chromium (full speed, and slowed 2 and 4 times), fix also in WebKit.
- What should happen: the 8 topics. Main shows them at the latest when the keyboard is put away (Chromium; I did not follow main in WebKit).
- Cause: 29a8fffa4 asks the engine once per words, /tmp/claude-0/s/119878012434/scratchpad/fix/app/src/main/assets/src/ui/screens/AnswersHome.jsx:442.
- Cure, tried: while the box has no rows, wait for `VotSearchMini.init({ background: true })` and ask again. Chromium then had the 8 topics 1.5 s after typing. WebKit was at "Searching…" by then, and I did not see its answer. The closest topics shown meanwhile are replaced when the answer comes, so a tap at that very moment could miss; I did not test that.

**2. The reading place is lost when the letters' or studies' file comes late. On main, d and fix.**
- Steps: read The Wide Path down to 900, go Home, open the app anew with the letters' file held back, tap Continue. If the file comes up to 0.8 s after the tap, it opens at 900. If it comes after 1.5 s or 3 s, it opens at 0. Browser: fix in WebKit, main in Chromium. The same on a reload of the letter, and for studies by Continue.
- With nothing held back it also happens on a 10 Mbit line with the processor slowed 4 times: 0 on main, d and fix (Chromium). It is right at 25 Mbit, at full speed, and when the app's files are already kept on the phone (fix, Chromium). So I expect it on a first opening or after an update, not every day.
- What should happen: it opens at 900. The place is not gone: Continue once more, before he scrolls, opens at 900. Bible chapters are right.
- Cause: /tmp/claude-0/s/119878012434/scratchpad/fix/app/src/main/assets/src/hooks/use-scroll-memory.js:242 and 311. It gives up after 90 frames (about 1.5 s) and counts the frames in which only "Loading…" stands there.
- Cure, tried: do not count while `.sc-sheet-loading` stands in the page. It then opened at 900 with the file 0.8, 3 and 8 s late in Chromium, and 1.5, 3 and 8 s late in WebKit.

**3. None of the mends' commits carries the built files.**
`git diff 34d9a26 HEAD -- app/src/main/assets/dist app/src/main/assets/service-worker.js` is empty in fix; the rebuilt files lie there uncommitted. CI compares dist with a rebuild (/tmp/claude-0/s/119878012434/scratchpad/fix/.github/workflows/ci.yml:22 and 323-334), so a landing needs one build commit. Code and git only.

My cures for D2, B11, C5 and new faults 1 and 2 lie uncommitted in my worktree /tmp/claude-0/s/119878012434/scratchpad/refute/wt. The test files of the read tracker, the scroll memory (two) and the Answers landing pass with them (203 tests), and bundle-b.js is then 411,172 bytes. I did not run C5's own test against its cure, and I wrote no new tests.

## 4. STANDS

I ran every mend's tests without the mend, in my own worktree, and each went red. E9's (b2a5ea1d4) is only a pattern on the CSS text. On fix all 38 changed test files pass (1,434 tests), and the bundle budget is green.

Unless I say otherwise I saw the fault in a browser on d in Chromium, and saw it gone on fix in WebKit.

- **A:** A1, A2, A3, A4, A5. Six kinds of page left on their last screen open there again on fix (three in each engine).
- **B:** B1, B2, B3 and B9 (fix in both engines), B4, B5, B6 (d in WebKit), B8, B10, B11 when the box had rows, B12 (pictures), B13, B14.
- **B7:** still at fault on fix (WebKit), right in the joined build (Chromium), as the claim says.
- **C:** C1, C3 (five more names: 4 of 5 wrong on d, 5 of 5 right on fix), C4 (fault seen on main in Chromium), C5 as to the cut digits, C6.
- **C2:** test, and the mend's assumption looked through in all 28 Matthew chapters.
- **C7:** true on d and fix; its reason is true (code).
- **D:** D1 (fault on d and main in Chromium, fix right in both engines), D2 as the claim describes it (not marked again within 30 s on fix), D3, D4, D5 (fault on d and main in WebKit, and on d in slowed Chromium; an ordinary reading still marks itself on fix in both engines), D6, D8.
- **D7:** true on main (Chromium) and fix (WebKit): left at 9,000, the link opens at 960, Continue then opens at 960. I got "Back to Read" and did not see "Back to Psalm 119" itself.
- **E:** E1, E2 (fix in Chromium), E3, E4, E5, E6, E9, E10, E11, E12, E13, E14, E15, E16, E17, E19, E21, E22 (d in WebKit), and E23's mend.
- **E8 and E20:** compared in pictures: the credit on the ruler and the key on the book names on d, both clear on fix. No endless redrawing at rest.
- **E18:** the reason stands. Code only.
- **F1:** test only, red without and green with.
- **F2 and F3:** the two commits exist on lane/review-wave and change only the two tools. Code only.
- **G1:** true on main (Chromium) and fix (WebKit).

## 5. NOT LOOKED AT

A7, C8, C9, F4, F5, F6, F8. I would take F8 next: if its reason is wrong, an empty page is worse than anything else in this list.

## What I left behind

- My server (port 8119) is stopped and no browser of mine is running.
- My worktree /tmp/claude-0/s/119878012434/scratchpad/refute/wt is still there, because you asked me to leave my files. To remove it, delete the link `node_modules` in it first, then `git worktree remove --force`.
- My early runs of the testers' scripts wrote over some of their pictures in /tmp/claude-0/s/119878012434/scratchpad/shots/ (names beginning letters-linkread, letters-listen2, answers-q14h, perhaps some of the studies') and added some of mine (e17b, d8-cov).
- I edited nothing in /home/user/app or in fix. Git's own note of my worktree stands in the shared .git until it is removed.
