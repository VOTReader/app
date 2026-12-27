To change before it is sent (2026-12-27): 81 findings now, 59 mended, 16 open, 4 cured elsewhere, 2 dropped, 55 commits; take the six lines from NOTES.md.
17 is not new, main does it too. 21 opens at the top when the file comes late (D10). 31 is web-panel.jsx:425. 53: only on short screens, only when filters are cleared, 15 to 66 ms. 66: the sizes in NOTES.md, point 13. 70 is cured in lane/web d725d48a1, not dropped.
To add: B15 36349ff06, B16 a876d1261, C10 efc98341a, and the open B17, B18, C11, C12, D9, D10.

**Studies:** ready, with my mends. As the wave came, no: a copied study note ran its words together (41).
**Answers:** ready, with my mends. As it came, no: three things were worse than on main (3, 15, 45).
**The Bible:** ready, with my mends. The wave brought no fault of its own here.
**Letters:** ready, with my mends. As it came, no: what a reader read on after an Undo was not kept (12).
**Scripture Web:** ready, with my mends. As it came, no: "Show all" undid itself, Back forgot the card, and the keyboard died (28, 29, 30, 32).
**The Continue button:** ready, with my mends. As it came, no: it went to another page than every other Continue (18 to 21).

The mends are on GitHub in `lane/review-wave-d`, 52 commits on the wave as you gave it (34d9a26). Nothing is merged and there is no pull request.

## Every fault, worst first

72 findings: 56 mended, 3 cured in another lane, 10 open, 3 dropped. "New" means the wave brought it; all others are on main too. Both engines unless said. Files are under `app/src/main/assets/src/`, lines are those of the wave as it came.

**The place lost, or wrong words read**

1. A page opened by a link or from Search forgets how far he read. John 3:16 by a link, read on to 3:30, open Settings, History or the web, Back: 3:16 again. `hooks/use-scroll-memory.js:709`. Mended f9dc89c66.
2. A letter or chapter opened by a link never marks itself read, though read to its end. Safari's engine every time; Chrome on a slow phone, or when he touches the first words. `hooks/use-read-tracker.js:176`. Mended 9a9fea04c.
3. New, worse than main: on a slow line a search result in Answers stops 8,000 to 23,000 px short of its words. Search "pride goes before a fall", Regarding Pride, its details coming a second after the tap. `ui/components/AnswersParts.jsx:128`. Mended 341d80efe.
4. A double tap on a footnote number low on the page shuts its note, or lands on "Scripture Web" and leaves the page. `hooks/use-note-place.js:188`. Mended 742f18d13.
5. With the KJV chosen and its file still coming, the web's card keeps its verse in the NKJV for the whole visit while the list under it turns to the KJV. `ui/scripture-web/web-panel.jsx:456`, `goto.jsx:293`. Mended f8359154d.
6. In the same moment, or with no signal, Search's card "John 3:16" shows the NKJV's words and says KJV. `ui/screens/search-model.js:28`. Mended d40489789.
7. And "Share this path" sends the NKJV's words headed "John 3:16 (KJV)". `ui/scripture-web/path-view.jsx:143`. Mended c4c70aa45.
8. The Odds Chart shows wrong figures at large text: "6,028,797,018,963,968" for 36,028,797,018,963,968 (360 px, 180 %). `app.css:2453`. Mended 3b3d87bf5.
9. With a topic folded, a shared passage and a row of Yours open on hidden words: the page stands at its top or its end. `hooks/use-dom-annotation-sync.js:141`. Mended 57ce45741.
10. A prophecy searched by its name opens at another one, 20 of 137. "descendant of Jacob" opens at Abraham's. `ui/components/FindInUnit.jsx:199`. Mended ed46361ab.
11. A search result the page cannot place stays where the page was last left, its words 9,000 px below. "Both Mary and Joseph were descendants of David", Section Three left half-way. `ui/components/FindInUnit.jsx:619`. Mended c46cd7a07.
12. New: after Undo on a letter opened again at its end, what he reads on is not kept. The contents say "4 min read" where main says "18% read · 3 min left". `hooks/use-read-tracker.js:188`. Mended c9107ed12.
13. Undo of "Mark as read" does not hold. Read a letter through, tap Mark as read, Undo: 2 to 7 seconds later it marks itself read again. `hooks/use-read-tracker.js:309`. Mended c9107ed12.
14. A double tap on Undo marks the letter read again. `ui/components/ReadingEndRow.jsx:32`. Mended 3312d3dbe.
15. New: Saved answers opens a long mark in its middle, its first line up to 2,658 px above the screen. `utils/landing-mark.js:143`. Mended b1f1a9149.
16. A page left on its last screen, before its last line, opens at its top from the Continue in the Bible and the Volumes. `hooks/use-scroll-memory.js:742`. Mended 14689ab69.
17. New: Continue opens the page after a finished one on its last line, if he had read it before. `hooks/use-scroll-memory.js:742`. Mended 14689ab69.
18. New, the Continue button: with The Wide Path just read, every Continue says The Seventh Day and the button The Wide Path. `hooks/use-reading-position-nav.js:370`. Mended cc624ef26.
19. New, the button: Back from the page it opened goes to that page's contents, not where he pressed. Same place, same commit.
20. New, the button: on a study's own contents page it names that page and does nothing. Same place, same commit.
21. New, the button: after a cold start with the studies' file still coming it has no name and a tap opens nothing. Same place, same commit.
22. Closing the player loses the verse. Psalm 119 in the NET, verse 105, Listen from here, close: 445 px off, 1,114 at 180 %. `ui/screens/BibleChapterView.jsx:67`. Mended b547f16eb.
23. A topic opened from a search result cannot be folded, also after a reload. `ui/components/AnswersTopic.jsx:405`. Cured in lane/wave-c, 1bba15232; I tried it joined and it is right.
24. With sections folded, Find leaves every section it passed open for good. `ui/components/FindInUnit.jsx:398`. Mended 02447b307.
25. The Fold switch loses the line he reads, by 9,743 px at 1280 and 14,303 on a phone. `ui/components/AnswersTopic.jsx:526`. Mended 31b86f866.
26. In Safari's engine a tall passage in Answers still begins behind the running head, 8 of 12 openings. `ui/components/AnswersTopic.jsx:452`. Mended 5d27fbc77.
27. New: one source of 1,653 opens worse than on main. Come Out and Fight Against Me, paragraph 10, to "I Will Defend My People, Israel": 1,187 px down. `utils/highlight.jsx:118`. Mended 41c4a885d.

**Scripture Web**

28. New: "Show all" undoes itself. Filter Nearby, John 3:16, Show all, open "Cited in the Volumes", Show 3 more, tap a row: 13 of 48 again and the row stays shut. `ui/scripture-web/web-panel.jsx:306`. Mended 8b6a0abf2.
29. New: Back from the reader, "Show all" and the open row are gone. `ui/screens/ScriptureWebScreen.jsx:628`. Mended 14580e449.
30. New: the keyboard is dead after Filters is opened from its pill and closed with Escape (1280). `ui/screens/ScriptureWebScreen.jsx:825`. Mended 44b325dff.
31. A shared link to a card, 1280, Safari's engine: no key does anything until a click. `ui/scripture-web/web-panel.jsx:97`. Mended 59d2cd88f.
32. New for prophecies: [ and ] do nothing on a passage's card (John 3:16-18, Matthew 1:22-23). `ui/scripture-web/goto.jsx:359`. Mended a541ccbf6.
33. Search's "See it in the Scripture Web" for John 3:16-18 opens John 3:16 alone, 48 connections, not 104. `ui/components/SrchCard.jsx:297`. Mended c2d1e0a97.
34. New: where the phone cannot draw the web, the row "Matthew 1:22-23" opens verse 22 alone. `ui/screens/ScriptureWebScreen.jsx:667`. Mended 60edcbd84.
35. New: a passage's link sent on with its colon as %3A opens the Bible page, not the card. `hooks/use-shared-passage-link.js:64`. Mended 06f9c5a5d.
36. New: going back by the row "you came from here" shrinks the passage he left to its first verse. `ui/scripture-web/use-journey.js:394`. Mended 5173c7520.
37. New: from a passage's second verse, the next card forgets the verse he came from, and a filter can hide its row. `ui/scripture-web/web-panel.jsx:475`. Mended ff92a10bd.
38. Back from the reader, a letter's card and the path's list have shut the row he had open. `ui/scripture-web/web-panel.jsx:130`. Mended a1e68ba72.
39. After "Strongest", the pill's × says "Filters cleared" and keeps 48,016 of 63,418 lines out, at every later visit. `ui/scripture-web/web-filters.jsx:148`. Mended f09ab1482.
40. With two windows, one that only took up the old path overwrites what the other walked on. `ui/screens/ScriptureWebScreen.jsx:405`. Mended 300785ccb and 520494f7c.

**Marks, copies, lists**

41. New: Copy and Share of a mark on a Matthew study note run its words together, "16:18The word". `utils/passage-copy.js:598`. Mended d3b790bdb.
42. A mark on a study note's first words takes the verse number along, "18The word". `renderer/annotation-engine.jsx:120`. Mended a7b5831ef.
43. A link made on a study note is named by its key, "Matthew 16:panel-s0". `hooks/use-link-picker-orchestration.js:70`. Mended b2fe10be4.
44. A chart does not zoom at the finger: 150 to 169 px off. `ui/sheets/AnswersSheets.jsx:234`. Mended e1617b2ad.
45. New: a link pasted in a note runs off the screen in Saved answers, 278 px in Chrome, 799 in Safari's engine at 180 %. `app.css:8403`. Mended 256f1633c.
46. New: words typed in Answers before its search is ready: after a result and Back the list has another order, his row elsewhere. `ui/screens/AnswersHome.jsx:440`. Mended 24eeb5e25.
47. A friend's link into the very page he is reading loses his place there: "Back to Psalm 119" moves nothing, and Continue opens at the link's verse. `hooks/use-navigate-to-link.js:263`. **Open:** the app keeps one place per page and tab; a second one touches three parts.
48. On lane/way (9eec53b2a) the same case ends at the chapter's top. **Open,** for that lane.
49. On today's main without this wave, a double tap on a footnote number that stays in place shuts its note, at 3 of 10 heights: main took its guards out. **Open,** gone once this wave is in (183e31b69).

**Looks**

50. The web slides sideways for a moment as "Your path" opens from its pill. `app.css:6392`. Mended b2a5ea1d4.
51. On a small phone (390x664, 360x640) with a filter on, the web's key covers the book names. `ui/screens/ScriptureWebScreen.jsx:647`. Mended 777c97059.
52. At 360 px with a card open and zoomed in, the web's credit lies on the ruler. Same cause, same commit.
53. When Filters closes, two cues stand over Go to and Filters for a sixth of a second. `app.css:7460`. Mended e78410bfd.
54. At 180 % the way back reads "The Scripture …" though its line has room. `app.css:2931`. Mended d71be6e3c.
55. Phone sideways: a lit footnote number stays half under its card. `hooks/use-note-place.js:144`. Mended e9f9f3441.
56. At 180 % on 360 px "Righteousness" breaks in its middle in three topics (The Messiah and two more). `ui/components/AnswersTopic.jsx:295`. Mended 6e75c12b9.
57. The last card of a topic in Saved answers has no bottom line. `app.css:8402`. Mended 8c5ef9624.
58. "Show fewer" touches the date line under it. `app.css:7783`. Mended ba1878b2d.
59. The Odds Chart's bookmark says its name twice. `utils/bookmark-source.js:152`. Mended 52801044b.
60. A link's chain sign on a study note shows only in the layout it was made in. `renderer/dom-links.js:66`. **Open here:** main's 900a97819 cures it once the two are one tree.
61. "41:37-45" breaks after its hyphen in Matthew 24's references. **Open,** a trifle.
62. At 320 px and 180 % the title loses a word beside the Continue button. **Open:** nothing to cut without a redesign.

**Tests and tools, nothing a reader meets**

63. Three bookmark tests were red, and with them every run. Mended 8f2276fe0.
64. The contrast walk, a CI gate, is red on the first-visit tour in light. Cured in lane/review-wave, 0934e2781.
65. The reading-chain walk is red by its own expectations. Cured in lane/review-wave, 22d40777d.
66. With every lane joined, bundle-b.js was 314 bytes over its ceiling. **Open,** for whoever joins them.
67. The page-turn walk depends on the machine's speed; main fails it too. **Open.**
68. The myweb-colour walk is red with the same three lines on main. **Open.**
69. The myweb-r2 walk runs out of time with the same five complaints on main. **Open.**
70. Plus and minus in My Web push your own link off the side. Dropped: a link has two ends, and My Web's view is left where the reader put it.
71. Back along the path passes over letters' and chapters' cards. Dropped: the code and a test say a stop is a verse.
72. A random reader ended on an empty page. Dropped: it had left the app by Back.
