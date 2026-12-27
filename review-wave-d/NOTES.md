# The review of wave D: where it stands, 2026-12-27 14:50 UTC

`lane/review-wave-d` = efc98341a: 55 commits on the wave as given (34d9a26), all pushed, all finished and tested. No mend is half done.
`lane/review-wave-d-open` = the same with this folder, and one half-done commit, 204a5fad1: five cures the reviewer tried, on the source, without tests. Not for main.

- `NOTES.md` this page, the same as my last answer in the chat
- `record.md` all 81 findings with cause, script and state; what was tried and found right; what was not reached; where my mends meet other lanes'
- `draft-last-message.md` the last message in the form asked for (written at 52 commits and 72 findings; what is still to be changed in it stands at its head)
- `refute/` the 70 claims given to the reviewer, its report, its scripts
- `drive/` the scripts that show each fault. They expect the scratchpad path of this machine (`SP` in `drive/lib.mjs`) and a preview server for each build (`PORTS` there)
- `kit/` the scripts for the last run: `final.sh` (a clean tree with its build committed), `gates.sh` (CI's gates), `ci-walks.sh` (CI's 29 walks, two at a time, about 35 min), `push-next.sh`

## How each part stands

Judged on the build with all 55 commits.

- **Studies:** ready with my mends. As the wave came, no: a copied study note ran its words together (d3b790bdb).
- **Answers:** not yet. A question typed in the first seconds after a cold start stays at "Nothing in Answers" (open point 1; the wave brought it, main shows the topics once the keyboard is put away). Else ready with my mends.
- **The Bible:** ready with my mends. The wave brought no fault of its own here.
- **Letters:** ready with my mends. As it came, no: what was read on after an Undo was not kept (c9107ed12).
- **Scripture Web:** ready with my mends. As it came, no: "Show all" undid itself, Back forgot the card, the keyboard died (8b6a0abf2, 14580e449, 44b325dff).
- **The Continue button:** ready with my mends. As it came, no: it went to another page than every other Continue (cc624ef26). It is off unless a reader turns it on.

81 findings: 59 mended in the 55 commits below, 16 open, 4 cured in another lane, 2 dropped. A fresh reviewer went at the list as it stood at 50 commits: no mended fault was shown to be none, each mend's test went red without its mend, but three of my mends have a hole of their own (open points 3, 4 and 9), and it met two new faults (1 and 2).

## 1. The commits, in order, and what each mends

1. `8f2276fe0` Three bookmark tests that were red here and on the wave below run again. Nothing in the app.
2. `14689ab69` Continue opened a page left on its last screen at its top, and the page after a finished one on its last line. Now where it was left, and at its top.
3. `cc624ef26` The Continue button goes where every other Continue goes, Back returns to where it was pressed, and it is no longer empty after a cold start or dead on a study's contents page. With the file late it opens at the top: open point 2.
4. `02447b307` Answers: Find left every folded section it passed open for good.
5. `d3b790bdb` A copied or shared mark on a Matthew study note ran its words together ("16:18The word").
6. `a7b5831ef` A mark on a study note's first words took the verse number along.
7. `ed46361ab` A prophecy searched by its name opened at another one (20 of 137).
8. `c46cd7a07` A search result the page cannot place stayed where the page was last left, its words 9,000 px away.
9. `3b3d87bf5` Odds Chart: at large text the long figures lost their first digits. One can still break inside a group of three: open point 9.
10. `b2fe10be4` A link made on a study note was named "Matthew 16:panel-s0".
11. `742f18d13` A double tap on a footnote number low on the page shut its note, or opened Scripture Web.
12. `e9f9f3441` Phone sideways: the lit footnote number stood half under its card.
13. `3312d3dbe` A double tap on Undo marked the letter read again.
14. `c9107ed12` After Undo a letter marked itself read again, and what was read on after it was not kept. On a short page Undo still does not hold: open point 3.
15. `9a9fea04c` A page opened by a link never marked itself read.
16. `b547f16eb` Closing the player lost the verse (Psalm 119:105 in the NET: 445 px, 1,114 at 180 %).
17. `8b6a0abf2` Web: "Show all" undid itself after "Show 3 more".
18. `14580e449` Web: Back from the reader forgot "Show all", the open row and the order.
19. `44b325dff` Web at 1280: the keyboard was dead once Filters, opened from its pill, was closed.
20. `341d80efe` Answers on a slow line: a search result stopped 8,000 to 23,000 px short of its words.
21. `b1f1a9149` Saved answers opened a long highlight in its middle.
22. `5d27fbc77` Safari's engine: a passage somebody was led to began behind the running head.
23. `256f1633c` A web address in a note ran off the screen in Saved answers.
24. `41c4a885d` One source of 1,653 opened at an earlier line that begins the same way.
25. `57ce45741` A shared passage, or a row of Yours, in a folded topic opened on hidden words.
26. `31b86f866` The Fold sections switch lost the line being read (9,743 px at 1280, 14,303 on a phone).
27. `e1617b2ad` A chart zoomed 150 to 169 px beside the finger.
28. `24eeb5e25` Words typed before Answers' search was ready: after a result and Back the list stood in another order. An empty list it keeps too, which is new: open point 4.
29. `8c5ef9624` The last card of a topic in Saved answers had no bottom line.
30. `ba1878b2d` "Show fewer" touched the date line under it.
31. `6e75c12b9` 180 % on 360 px: "Righteousness" broke in its middle (The Messiah and two more topics).
32. `ff92a10bd` Web: from a passage's second verse, the next card forgot which verse one came from.
33. `5173c7520` Web: going back by the marked row shrank the passage to its first verse.
34. `a541ccbf6` Web: [ and ] were dead on a passage's card and stood still on a chapter's.
35. `59d2cd88f` Web in Safari's engine at 1280: a shared card had no keyboard until a click.
36. `60edcbd84` Where the web cannot be drawn, a passage's row opened its first verse alone.
37. `f9dc89c66` A page opened by a link or from Search forgot how far it was read, after Settings, History or the web.
38. `06f9c5a5d` A passage's link sent on with %3A for its colon opened the Bible page, not the card.
39. `c2d1e0a97` Search's "See it in the Scripture Web" of John 3:16-18 opened verse 16 alone (48 connections, not 104).
40. `c4c70aa45` "Share this path" sent the NKJV's words under another Bible's name.
41. `a1e68ba72` Web: a letter's card and the path's list had shut the open row after the reader.
42. `f09ab1482` Web: "Clear the filters" after Strongest kept 48,016 of 63,418 lines out for good.
43. `f8359154d` Web: with the KJV still loading, a card kept its verse in the NKJV for the whole visit.
44. `300785ccb` Web in two windows: one that only took up the old path wrote over what the other had walked on.
45. `520494f7c` The hole 44 still had: a window put away in between.
46. `777c97059` Web on small phones: the key covered the book names, and the credit lay on the ruler.
47. `d71be6e3c` At 180 % the way back read "The Scripture …" though its line had room.
48. `b2a5ea1d4` The web slid sideways as "Your path" opened.
49. `e78410bfd` Two cues stood over Go to and Filters for a sixth of a second as Filters closed.
50. `50f833d9c` A wrong commit number in a test's comment.
51. `52801044b` The Odds Chart's bookmark said its name twice.
52. `d40489789` With the KJV still loading, or no signal, Search's card showed the NKJV's words and said KJV.
53. `a876d1261` A folded topic opened again stood 17 paragraphs away until its details came; since my own 31b86f866 it stayed wrong.
54. `36349ff06` A passage somebody was sent was folded away when the topic's details came late, and the gold line beside it went, folded or not.
55. `efc98341a` Study notes switched off deep in a long note threw the page to the chapter's first verse.

Three pushed messages name a commit wrongly (pushed history is not rewritten): 742f18d13 says 183e31b67 and means 183e31b69; 60edcbd84 says 192a5e6e7 and means 192a5e6c3; c2d1e0a97 says 67c7709ee and means 67c7709a5.

## 2. Findings that stand in no commit

Files are under `app/src/main/assets/src/`; scripts under `drive/` on the open branch.

**Open, a reader meets them, worst first**

1. **A question typed in the first four or five seconds after a cold start stays at "Nothing in Answers"** (B18; brought by the wave's 29a8fffa4, not on main). Open the app, Answers, type "what happens when we die" at once: still nothing after 25 s. Enter once more helps. Should show 8 topics. The search engine is asked once per words: `ui/screens/AnswersHome.jsx:442`.
2. **The reading place is lost when the letters' or studies' file comes late** (D10, main too). Read The Wide Path down to 900, start the app anew with the file held back more than 1.5 s, Continue: it opens at the top. The same without holding anything back, on a slow phone at 10 Mbit. Continue once more, before scrolling, is right. `hooks/use-scroll-memory.js:242` and `:311` give up after 90 frames, those with only "Loading…" counted.
3. **After Undo a short page still marks itself read** (D9; a hole in my c9107ed12, on main Undo does not hold at all). "As God Is Three Aspects", to its end, Mark as read, Undo, wait 20 s, scroll up: read again 1.5 s later. `hooks/use-read-tracker.js:290` to `:329` go on counting at the end.
4. **Back to words the box had nothing for says "Nothing in Answers"** (B17; brought by my own 24eeb5e25). As in 1, then tap the closest topic and go Back. `ui/screens/AnswersHome.jsx:443`.
5. **A link into the very page being read loses the place there** (D7, main too). Open `?p=bible:psalms:119:1`, read to about 1,500 px, open `?p=bible:psalms:119:105`: "Back to Psalm 119" moves nothing, and Home's Continue opens at verse 105. One place per page and tab: `hooks/use-navigate-to-link.js:263`. Not small. `letters/links-back.mjs`.
6. **The same on lane/way** (G3, at 9eec53b2a) ends at the chapter's top. For that lane.
7. **The phone turned on its side deep in a long study note** (C11, main too). `?p=study:matthew-16:1`, menu, Study notes, In the text, scroll into the long note under verse 27, turn: the words are five screens on (290 to 2,205 px); turned back they are exact. With the notes at the end it is less than a screen, but turning back does not bring it home (seen on my build only). A place in a note is kept by the next verse, however far below: captureAnchor in `utils/scroll-place.js`. Idea, nothing written: for the turn, hold the line by its own text, as `utils/keep-line.js` does. `studies/s73-innote.mjs`.
8. **Today's main without this wave** (G2, at 6a9f4dc7b): a double tap on a footnote number that stays in place shuts its note, at 3 of 10 heights. Main took its guards out; this wave's 183e31b69 has to come along. `letters/fn-double.mjs`.
9. **A figure in the Odds Chart breaks inside a group of three** at 390 px and 180 % (C12): "36,028,797,018,963,9" and "68" under it. `app.css:2454`. lane/studies has a better rule in 0ec31e36a.
10. **A link's chain sign on a Matthew study note** shows only in the layout it was made in (C7, main too): make the link with the notes in the text, switch to "At the end". `renderer/dom-links.js:66`. main's 900a97819 cures it once the two are one tree.
11. **"41:37-45" breaks after its hyphen** in the references of Matthew 24's notes (C9, main too). A trifle.
12. **At 320 px and 180 % the scrolled title loses a word beside the Continue button** (A7, only with that setting on). Nothing to cut without a redesign.

For 1, 2, 3, 4 and 9 the reviewer tried a cure each. They are the commit 204a5fad1 on `lane/review-wave-d-open`, on the source itself. Missing there: a test for each, my own look at each, and for 1 Safari's engine to its end and a tap in the moment the list changes; the Back of 4 and the look of 9 were not tried with them.

**Open, tools only**

13. `bundle-b.js` when the lanes are joined (F7): lane/answers 413,014, lane/studies 412,825 and lane/way 412,266 bytes are over the ceiling of 411,600 by themselves; mine is 411,325. For whoever joins them.
14. `tools/e2e-page-turn.mjs`, "a second swipe during the slide", depends on the machine's speed; main failed 3 of 4 too (F4).
15. `tools/e2e-myweb-colour.mjs` is red with the same three lines on main (F5).
16. `tools/e2e-myweb-r2.mjs` runs out of time with the same five complaints on main (F6).

**Cured in another lane, not here**

- A topic opened from a search result cannot be folded, also after a reload (B7): lane/wave-c 1bba15232 and lane/answers 6f2143831; seen right where the lanes are joined.
- Plus and minus in My Web push one end of your own link off the screen, its card still open (E7): lane/web d725d48a1. I had dropped it; the reviewer showed my reason wrong.
- The contrast walk, a CI gate, is red on the first-visit tour in light (F2): lane/review-wave 0934e2781.
- The reading-chain walk is red by its own expectations (F3): lane/review-wave 22d40777d.

No commit carries `dist/`, as you asked: whoever lands them builds once.

## 3. Tried and dropped

- Back along the web's path passes over letters' and chapters' cards (E18): the code and a test say a stop is a verse. The reviewer agrees.
- A random reader's "empty page" (F8): it had left the app by Back. Not yet looked at by the reviewer.
- With sections folded, somebody who has read on by hand before the topic's details come sees their section fold, its name at the top: left so, the Fold switch does the same.
- Forty smaller things looked at and settled as no fault: `record.md`, section H.

## 4. What ran, and on what

- On the first 50 commits: the whole suite (18,729 passed, 5 skipped, 0 failed), typecheck, eslint, smoke:ci, all 25 steps of CI's gates, all 29 of CI's walks and benches, every one green; the contrast walk with the tool of 0934e2781 (6,404 measured, 0 failures).
- On 51 to 55: typecheck, eslint, the bundle budget (no ceiling raised) and the tests around each change (the largest round 11,217). One long test ran into its time limit under my own parallel runs and passed alone. Each was seen in Chrome's and Safari's engine. **Not yet run on them:** the whole suite in one go, smoke:ci, CI's gates, the walks.
- What was tried by hand and found right: `record.md`, section I.

## 5. Not reached

Real phones, a real phone's keyboard, Android's back gesture, TalkBack and VoiceOver, the oldest engines (Chrome 108, Safari 16.4); in Safari's engine: real finger scrolling, a letter's other versions, the reading paths that take three minutes, part of Answers' sources; listening and read-along in the studies beyond CI's own walk; the web in two in-app tabs beyond what the record names.

## 6. When the lanes are joined

My commits laid on the newer lanes one by one clash in places. Mended there too, so either may stand: 02447b307, 57ce45741, 31b86f866, 8c5ef9624 (lane/answers); a7b5831ef, 3b3d87bf5, e1617b2ad (lane/studies); 9a9fea04c, e9f9f3441 (lane/letter-2); f9dc89c66 and the Back of cc624ef26 (lane/way); 44b325dff, f09ab1482, ff92a10bd, a541ccbf6, 06f9c5a5d, a1e68ba72 (lane/web); b2fe10be4, c2d1e0a97, and in part 742f18d13 and 3312d3dbe (main). Everything else is still at fault on the lane that works there, so it is needed; commit by commit in `record.md`, section K. 51 to 55 have not been held against the newer lanes yet.

## 7. The next steps, in order

1. **The very next:** open points 1 and 4, both in `ui/screens/AnswersHome.jsx:442` and `:443`. A red test for each (words typed before the search engine is ready; Back to them), then the cure from 204a5fad1, seen in both engines, with a tap in the moment the list changes. One commit each on `lane/review-wave-d`.
2. In the same way point 3 (`hooks/use-read-tracker.js:299`), 2 (`hooks/use-scroll-memory.js:311`) and 9 (`app.css:2453`).
3. The seven claims the reviewer did not come to: F8 first, then A7, C8, C9, F4, F5, F6.
4. Hold 51 to 55 against the newer lanes, as section 6 does for the others.
5. On the last head, once: the whole suite, typecheck, eslint, smoke:ci, CI's gates, the contrast walk, the 29 walks (`kit/`).
6. The last message in the form asked for, from `record.md` and `draft-last-message.md`.
