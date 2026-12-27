# The claims (each: what a reader is said to meet, whether main shows it too, the cause, the state)
d = the wave as it came (34d9a26), main = origin/main, fix = the wave with the mends (50f833d9c)

## A. Continue button and Continue (mine)
A1 A page left on its last screen opened at its top from the bar's Continue button and from the Volumes/Bible card. main: card the same. MENDED 14689ab69
A2 Continue on the page after a finished one opened it on its last line if it had been read before (new since 40). MENDED 14689ab69
A3 Back from the page the button opened went to its contents, not to where he was. MENDED cc624ef26
A4 After The Wide Path is marked read, Home says The Seventh Day, the button The Wide Path (joint of 40 and 62). MENDED cc624ef26
A5 On a study's own contents page the button named that page and did nothing. MENDED cc624ef26
A6 Cold start with the studies' file still coming: button without a name, a tap opened nothing. MENDED cc624ef26
A7 At 320 px with text at 180 % the scrolled title loses a word beside the Continue button. OPEN (minor; nothing to cut without a redesign)

## B. Answers (B1 mine; B2-B13 the tester's report, each to be checked by me)
B1 With sections folded, Find opened each section it passed and left all open for good. MENDED 02447b307
B2 A search hit stops far short of its passage when the topic's details arrive during the glide (slow line; Search "pride goes before a fall" > Regarding Pride: 14,302 to 21,734 px above, 6 of 6). 14 meant to cure main's fault (main stops 1,472 px past the passage, once 23,359 short). AnswersParts.jsx:128 keepReadersLine writes scrollTop and cancels the landing's smooth scroll. drive/answers/q14h.mjs MENDED 341d80efe | section links on a slow line checked too: right in both engines (main 11,227 and 22,440 px away): drive/answers/seclate.mjs
B3 Saved answers opens a long mark in its middle (first line 2,658 px above the screen; at 180 % a mark of 400 letters is enough). BROUGHT BY 30. landing-mark.js:143 centres the whole mark. drive/answers/q17.mjs MENDED b1f1a9149
B4 A link pasted in a note runs off the screen in Saved answers (278 px at 390, 799 px WebKit 180 %). BROUGHT BY 22 (main shows no note there). app.css:8405. drive/answers/q22u.mjs, q22l.mjs MENDED 256f1633c (that a note's lines run together there, and a long one stands whole, is Yours' way too: no fault)
B5 With Fold on, shared links and rows of Yours open on hidden words: the page stands at its top, all folded, or at its end. 15's message says a shared passage is cured; main the same (Chromium). use-dom-annotation-sync.js:141-158. drive/answers/q15a.mjs, q15b.mjs MENDED 57ce45741
B6 In Safari's engine a tall passage still begins behind the running head (first line at 77-83, head to 109/121; 8 of 12 openings). 16 loses a race; main always. AnswersTopic.jsx:452 against landing-mark.js:132. drive/answers/q16.mjs MENDED 5d27fbc77
B7 A topic opened from a search result cannot be folded, also after a reload; folded before, Continue opens at its end with his passage folded away. main the same. AnswersTopic.jsx:405 (!findOn outlives Done). drive/answers/q23d.mjs, q23f.mjs CURED ELSEWHERE (lane/wave-c 1bba15232: seen where the lanes are joined, both cases right)
B8 The Fold switch loses the line being read (1280: section 6 > 17; off: 9,743 px, 390: 14,303 px). main the same. AnswersTopic.jsx:526. drive/answers/fold3.mjs, fold4.mjs MENDED 31b86f866
B9 A chart does not zoom at the finger (150-169 px off at 390, 144 at 1280), an empty band up to 141 px above or below. main the same. ChartViewer in AnswersSheets.jsx, offset from the sheet, not the stage. drive/answers/q19f.mjs The hint under the stage went with the first zoom and moved the chart another 14 px. MENDED e1617b2ad
B10 One source of 1,653 opens worse than on main (Come Out and Fight Against Me, paragraph 10 > "I Will Defend My People, Israel": 1,187 px down on a 780 px screen; main 570). BROUGHT BY 21/31. highlight.jsx:118-124. drive/answers/door.mjs MENDED 41c4a885d (2,301 landings compared: 3 cured, none worse)
B11 Words typed before the search engine is ready keep the box's order; after a result and Back the engine's order stands there and his row is elsewhere. BROUGHT BY 24/32. AnswersHome.jsx:440. drive/answers/q32.mjs MENDED 24eeb5e25
B12 The last card of a topic in Saved answers has no bottom line. main the same. MENDED 8c5ef9624 | looked at in four pictures (shots/b12-sheet.png): the line is whole in both engines, dark, light, 180 %
B13 In a folded topic an open section's "Show fewer" touches the date line under it. main the same. MENDED ba1878b2d
B14 (mine) At 180 % on 360 px the lines the site sets in (The Messiah, The Father and The Son are One, The Coming of The Lord: 14 paragraphs) kept 96 px of margin and "Righteousness" broke in its middle. main the same. AnswersTopic.jsx:295. MENDED 6e75c12b9

## C. Studies (tester, each checked by me)
C1 Copy/Share of a mark on a Matthew study note runs its words together ("16:18The word"), loses a closing mark over 11:13-14, 11:23. BROUGHT BY 01 (f604552). MENDED d3b790bdb
C2 A mark on a study note's first words takes the verse number along ("18The word"). main the same. MENDED a7b5831ef
C3 A prophecy searched by its name opens at another prophecy (20 of 137). main the same. MENDED ed46361ab
C4 A result the page cannot place stays where the chapter was last left, its words 9,000 px below. main the same. MENDED c46cd7a07
C5 Odds Chart shows wrong figures at large text (first digits cut). main the same. MENDED 3b3d87bf5
C6 A link made on a study note is named by its key ("Matthew 16:panel-s0") in the picker, the list of links, the card, the web. main the same. MENDED b2fe10be4
C7 That link's chain sign shows only in the layout it was made in (renderer/dom-links.js:66). main the same. OPEN (the sign opens a list by one key; needs the list to take several: not small)
C8 The Odds Chart's bookmark row says its title twice. main the same. OPEN (trifle)
C9 "41:37-45" breaks after its hyphen in Matthew 24's references. main the same. OPEN (trifle)

## D. Bible and letters (tester; to be checked by me)
D1 Double tap on a footnote number low on the page shuts its card, or leaves the page (Scripture Web); 36 cured only numbers that stay. main the same. MENDED 742f18d13
D2 Undo of Mark as read does not hold: a letter read through, marked by hand a moment before it marks itself, then undone, marks itself read again after 2-7 s (use-read-tracker.js:309). main the same. MENDED c9107ed12
D3 Double tap on Undo marks the page read again (ReadingEndRow.jsx:32). main the same; 34 guarded the other direction. MENDED 3312d3dbe
D4 After Undo on a letter opened again at its end, what he reads on is not kept ("4 min read" where main says "18% read · 3 min left") (use-read-tracker.js:188). BROUGHT BY 39. MENDED c9107ed12
D5 A letter or chapter opened by a link never counts as read by itself: WebKit on every such page, Chromium with the processor slowed 4x or when the first words are moved (use-read-tracker.js:176, the whole page counted once more while the cover keeps it inert; I saw it on 10 of 12 pages opened by address). main the same. MENDED 9a9fea04c
D6 Stopping a recording loses the place when the chapter's words go back to his own Bible (Psalm 119 in the NET, verse 105: 445 px, at 180 % 1,114 px) (BibleChapterView.jsx:67). main the same. MENDED b547f16eb
D7 A link into the very page he is reading loses his place there: "Back to Psalm 119" moves nothing, and Home's Continue opens at the link's verse (use-navigate-to-link.js:263, a page has one place per tab). main the same. OPEN (needs a second place kept through three hooks: not small)
D8 Phone sideways: the lit footnote number stayed half under its card when the verse has four lines or more. main the same. MENDED e9f9f3441 (at 780x360 with text at 180 % the card itself reaches the title: no room, as before)

## E. Scripture Web (E1-E9 first report, 43-60; E10-E21 second report, 63-75; each to be checked by me)
E1 "Show all" comes undone by itself: filter Nearby, Go to John 3:16 (13 of 48), Show all, open "Cited in the Volumes", Show 3 more, tap the row Genesis 22:12: the list falls back to 13 and the row does not open. BROUGHT BY 54. web-panel.jsx:306 against :485/:525 (one name `all` for both), 506 closes the row. script drive/weba/f1.mjs MENDED 8b6a0abf2
E2 Back from the reader the card's "Show all" and its open row are gone (main comes back to 48 with the row open). BROUGHT BY 54. ScriptureWebScreen.jsx:628 return point does not carry what is set on the card; "Bible order" is lost the same way on main too. script drive/weba/f2.mjs, v4.mjs MENDED 14580e449
E3 Keyboard dead after Filters is opened from its pill (1280, Tab to the pill, Enter, Escape: focus on the body, + and arrows do nothing). BROUGHT BY 55. ScriptureWebScreen.jsx:825 pill removed while the sheet is open; use-focus-trap.js:204 has nothing to give focus back to. script drive/weba/h3.mjs MENDED 44b325dff (the path's pill had the same, on main too)
E4 An older window can still write over a newer path: tap "Where you left off" in B, walk on in A and put it away, put B away: A's last verse gone. Moving along the path counts as walking (ScriptureWebScreen.jsx:405). main always overwrites, so no worse. script drive/weba/k3.mjs MENDED 300785ccb and 520494f7c (the first had a hole of its own, found by k1.mjs)
E5 With another Bible chosen, the card opened before that Bible's file has come keeps its verse in the NKJV for the whole visit while its list turns. main the same; 50 gave the Go to rows the same gap until you type. web-panel.jsx:456, goto.jsx:293. scripts drive/weba/g6.mjs, g7.mjs MENDED f8359154d (on main one quick opening in three showed it too: a card in two Bibles)
E6 After "Strongest", the pill's x says "Filters cleared" but leaves Strength at Strong (15,402 of 63,418 shown). main the same. web-filters.jsx:148 does not reset it as :224 does. MENDED f09ab1482 (worse than noted: 48,016 of 63,418 lines stay out at every later visit, no pill says so; main same; drive/webb/e6.mjs)
E7 58 (plus/minus keep the verse) does not reach My Web: with your own link's card open, three + push most of the link off the side. main the same. use-web-keys.js:147 DROPPED: a link has two ends and neither is the verse being read; My Web's camera is left where the reader put it on purpose (use-web-selection.js frameFound: My Web's cards stay where the reader put them); main the same (drive/weba/e7.mjs)
E8 Upright at 360 with a card open and zoomed in, the credit lies on the ruler. main the same. app.css:7458; picture shots/weba-credit-ruler--d-chromium-360.png MENDED 777c97059
E9 WebKit only: the web jumps left while the "Your path" panel slides in, then settles. main the same. MENDED b2a5ea1d4 (worse than noted: in Chrome's engine too, each time Your path opens from its pill; drive/weba/e9b.mjs)
E10 The line he came by is forgotten on a passage's card: John 3:16-18 > "Luke 19:10, from 3:17": "John 3:17" no longer says "you came from here", and with Old to New the row vanishes. BROUGHT BY 64 with 63. web-panel.jsx:475-484, use-journey.js:258 know a stop by its first verse only. drive/webb/p2b.mjs MENDED ff92a10bd
E11 The keys [ and ] are dead on a passage's card (1280, John 3:16-18, or Matthew 1:22-23 from Isaiah 7:14): "No connections here with these filters". BROUGHT BY 63 for prophecies; typed passages failed on main. goto.jsx:359-368. drive/webb/y1.mjs, y2.mjs MENDED a541ccbf6 (a chapter's card stood still at one row, main too)
E12 Where the web cannot be drawn (WebGL refused), a passage's row opens only its first verse in the reader. BROUGHT BY 63; 69 missed this door. ScriptureWebScreen.jsx:667. drive/webb/x2.mjs MENDED 60edcbd84
E13 Going back by the marked row shrinks the stop: Isaiah 7:14 > Matthew 1:22-23 > Matthew 8:17 > its row "Matthew 1:22, you came from here" gives Matthew 1:22 (6, not 41). BROUGHT BY 63 (typed passages on main too). use-journey.js:394. drive/webb/w7.mjs MENDED 5173c7520
E14 web=verses%3A3 opens the Bible page, not the card. BROUGHT BY 66. use-shared-passage-link.js:64. drive/webb/l2.mjs MENDED 06f9c5a5d
E15 Search's door to the web opens a passage's first verse (John 3:16-18: 48 connections, not 104). Left over from 67; main the same. SrchCard.jsx:297. drive/webb/d6.mjs MENDED c2d1e0a97
E16 With KJV chosen but its file not loaded, Share this path heads NKJV words "John 3:16 (KJV)". Left over from 74; main the same. path-view.jsx:143-144. drive/webb/s3.mjs MENDED c4c70aa45
E17 The web loses the reader's place in a chapter opened by a link, Search or the web's door: read on to 3:30, a door to the web, Back: the page stands at 3:16. main the same. use-scroll-memory.js:709. drive/webb/w11.mjs MENDED f9dc89c66 (not the web's door alone: Settings, History and every other room of the app, and letters opened from Search as well; both engines, main too)
E18 Letters' and chapters' cards are passed over by Back along the path. main the same (the code says a stop is a verse). drive/webb/w2.mjs DROPPED: decided in the code and held by a test: a stop of the path is a verse (use-journey.js:7, goto.jsx:535, contracts.test.jsx:151); main the same
E19 Some cards forget their place after the reader (a letter from "Cited in the Volumes", a verse from a letter's card or the path). main the same. web-panel.jsx:130. drive/webb/o7.mjs, o8.mjs MENDED a1e68ba72 (cited letters and a chapter's card already by 14580e449)
E20 With a filter on, the key covers the book names on short screens (390x664, 360x640). main the same. legend-fit.js:30. shots/webb-h4b-sheet.png MENDED 777c97059
E21 At 360 with text at 180 % the way back reads "The Scripture …" though there is room. main the same. app.css:2931. shots/webb-v2-sheet-all.png MENDED d71be6e3c
E22 (mine) A shared link to a card on the web, 1280 with a keyboard, Safari's engine: the focus is on the body, and arrows, + -, [ ], Enter and Escape do nothing until a click. main the same. web-panel.jsx mount effect: focus() on a page still inert under the opening page (index.html:223). drive/webb/y5.mjs, y7.mjs MENDED 59d2cd88f
E23 (mine) On a phone, when Filters closes or its filters are cleared, "cited in the Volumes" and "prophecy fulfilled" stand over Go to and Filters for up to 157 ms. main the same. app.css .sw-chip's transition over .sw-cues-1/2/off. drive/webb/e23.mjs MENDED e78410bfd

## F. Tests, gates and walks (nothing a reader meets)
F1 3 red tests in BookmarksScreen.meta.test.jsx (relativeDate), red on wave-b too. MENDED 8f2276fe0 (the other reviewer's 2ac62f9db taken over)
F2 contrast walk red, a CI gate: 50 failures on the tour's 3 stops, light only, from commits under this wave. CURED ELSEWHERE lane/review-wave 0934e2781 (with that tool my build is green: 192 stops, 0 failures)
F3 reading-chain walk red by its own expectations, on main too. CURED ELSEWHERE lane/review-wave 22d40777d
F4 page-turn walk, "a second swipe during the slide", depends on the machine's speed (main failed 3 of 4 too). OPEN (the walk's own)
F5 myweb-colour walk exit 1 with the same three lines on main. OPEN (the walk's own, as main)
F6 myweb-r2 walk runs into its time limit with the same five complaints on main. OPEN (as main)
F7 All lanes joined, bundle-b.js is 411,914 bytes, 314 over its ceiling of 411,600. OPEN (for whoever joins them; not of these lanes)
F8 The random reader's "empty page" = leaving the app by Back. DROPPED (not a fault)

## G. Found on the way, outside the subject
G1 Search with the KJV (or another Bible) chosen and its file not there yet: the card "John 3:16" shows the NKJV's words and says KJV under them; it turns by itself when the file comes, but offline without it it stays so. main the same. ui/screens/search-model.js refWords (wordsOf names the edition without asking whether it is loaded). drive/cont/late.mjs OPEN (Search is judged by others)
