# The prune list (12-31)

Nothing is deleted. This is the list for the clean-up after this wave; the branch is not for main. Docs were read at 1496b5ac0, code at main 604e093d8.

**The whole of it, worst first**

| | What | Saves | Risk |
|---|---|---|---|
| 1 | `docs/history`, `docs/archive`, `HISTORY.md`: 1.47 MB no reader, test or script opens (one script rewrites one line of `HISTORY.md`) | 1.47 MB | the letter sync stops if `HISTORY.md` goes before `tools/site-sync/derive.mjs:150` is changed |
| 2 | Comments: 46 % of the app's own code, 1.2 MB of it history; 154 of them point to files that don't exist | about 1.2 MB of source | a warning lost with a story |
| 3 | `ARCHITECTURE.md`, `BRIDGES.md`, the overview: 235 KB, much of it untrue (45 of 51 line numbers checked in `BRIDGES.md` are wrong) | 193 KB | a rule that stands nowhere else |
| 4 | 15 walks and probes nobody runs; three are worth putting into CI, twelve go | 248 KB | little |
| 5 | Finished plans and reports in the root, `docs/perf`, `docs/mockups`, `SMOKE.md`, `OCR-MISSION.md`, five copies of a writing style | 257 KB | none |
| 6 | The finished PDF and Spanish-site comparisons with their tests | 160 KB | none for a reader; Corbin said yes to it on 12-31, for the clean-up after this wave (C4) |
| 7 | One-time audio jobs | 63 KB | ask the align lane |
| 8 | Tests that read the source for words, the frozen old plan engine | 73 KB | little |
| 9 | Code nobody calls, a journal index nobody reads, things written twice | small in bytes, worth it for the next one who changes them | one commit each |

Part A is the docs, Part B the code, tests and tools. What to do before what stands at the end of each. The scripts and their full output are in `scripts/`.

## Part A: the docs

Read at commit 1496b5ac0. Nothing was changed. No tests or builds were run. "Untrue" means the code was opened and says something else. KB = 1,000 bytes. "Size after" is an estimate.

**Total: 2259 KB now, about 219 KB after (90 % less).**

| Doc | KB now | Verdict | KB after | Who reads it |
|---|---|---|---|---|
| docs/history/ (7 files) | 855.1 | DELETE | 0 | no code or test; other docs only |
| docs/archive/ (10 files) | 513.5 | DELETE | 0 | comments in about 20 source files; nothing opens it |
| ARCHITECTURE.md | 177.6 | REWRITE, merged with the overview | 28 | docs-facts test, check-app-size message, 6 source comments |
| HISTORY.md | 102.1 | DELETE after a code change | 0 | site-sync/derive.mjs rewrites it and stops without it |
| journal-scaffolding.html | 66.2 | DELETE | 0 | nobody |
| FABLE5-BACKLOG.txt | 46.3 | DELETE, keep 5 open lines | 0 | 4 source comments |
| BRIDGES.md | 39.7 | SHRINK | 14 | check-bridges, gen-eslint-globals.py, docs-facts test |
| BACKUP-STREAMING-PLAN.txt | 29.8 | DELETE | 0 | comments in 14 source files |
| docs/AUDIO-MANAGER.md | 30.8 | SHRINK, the one audio doc | 8 | 1 source comment |
| docs/OCR-PIPELINE.md | 27.2 | SHRINK | 5 | 1 tool comment |
| OCR-MISSION.md | 4.4 | DELETE | 0 | 1 tool comment |
| docs/ARCHITECTURE-OVERVIEW.md | 17.9 | MERGE into ARCHITECTURE.md | 0 | other docs only |
| docs/FILE-STRUCTURE.md | 8.3 | DELETE | 0 | docs-facts test, check-app-size message |
| docs/perf/lighthouse-2026-09.md | 12.1 | DELETE | 0 | 1 test comment |
| docs/mockups/ (one PNG) | 79.0 | DELETE | 0 | nobody in code |
| VOTREADER-REVIEW-NOTES.md | 10.5 | DELETE | 0 | nobody in code |
| tools/SMOKE.md | 4.9 | DELETE | 0 | no code |
| CLAUDE.md | 19.5 | SHRINK | 11 | every agent session; docs-facts test |
| CONTRIBUTING.md | 22.2 | SHRINK a little | 15 | docs-facts test |
| README.md | 9.6 | SHRINK | 4 | docs-facts test |
| AGENTS.md | 1.3 | SHRINK to a pointer | 0.4 | other agent programs, by themselves |
| 5 "caveman" copies | 3.5 | DELETE | 0 | other agent programs, by themselves |
| VENDORED-LIBS.md | 5.7 | SHRINK | 2.5 | docs-facts test (hashes) |
| tools/n1-smoke-walk.md | 12.4 | SHRINK | 5 | 3 Kotlin/Gradle comments |
| docs/SEARCH-MAINTENANCE.md | 22.2 | SHRINK | 10 | 3 source comments |
| docs/DATA-FORMATS.md | 24.5 | KEEP, trim | 19 | site-sync/derive.mjs rewrites its count table |
| docs/WORDS.md | 9.4 | KEEP | 9.4 | comments of the UI-words check |
| docs/PLAY.md | 7.2 | SHRINK | 4 | build.gradle.kts and play-bundle.ps1 comments |
| 3 dead search-bench briefs | 12.3 | DELETE | 0 | nobody |
| Other search-bench prose (6) | 64.8 | KEEP | 64.8 | bench tools name them |
| Small READMEs (mail, votes, relay, tools) (8) | 19.3 | KEEP | 19.3 | whoever works in that folder |

Not counted: requirements files, test fixtures, licences, privacy.html, offline.html, index.html.

### What a script counted

Over all these docs, old logs included. Some "misses" are honest: a history names things that are gone, and some paths live outside the repo.

- File paths: 3,472 checked, 303 point at nothing.
- `file:line` references: 384 checked, 32 point past the end of the file. Many more land on the wrong line (see BRIDGES.md).
- Names of functions and variables: 3,771 checked, 329 are nowhere in the code.
- `npm run` commands: 152 checked, all exist.
- Copying word for word is rare: usually 0 to 5 % of four-word runs are shared between two docs, 16 % at most (FILE-STRUCTURE.md with CLAUDE.md). The docs tell the same thing again in other words, so the copies drift apart.

### Do these first, or something breaks

1. **HISTORY.md:** `tools/site-sync/derive.mjs:150` adds a line to it and throws `StepFailed` if it finds no `- cN->cN` line. Deleting the file stops the letter sync. Take that line out, and its text at `derive.mjs:148`, in `tools/built.mjs`, and at `service-worker.js:52`.
2. **docs/FILE-STRUCTURE.md:** `tools/docs-facts.test.js:31` opens it, so the test fails when it is gone. The same test wants "b/c/d/w" at least twice over CLAUDE.md and this file. CLAUDE.md has it exactly twice today; a shorter CLAUDE.md needs the test relaxed.
3. **ARCHITECTURE.md:** `docs-facts.test.js:49` wants its line "**N bundles**: a (...), b (...)" to match `dist/`. `check-app-size.js` prints 'ARCHITECTURE.md "P6 extraction workflow"' and docs/FILE-STRUCTURE.md; `check-app-size.test.js:63` checks the first.
4. **CONTRIBUTING.md:** `docs-facts.test.js:54-63` checks its esbuild sentences against package.json.
5. **docs/DATA-FORMATS.md:** `derive.mjs` rewrites its count table and stops when a row is missing.
6. **BRIDGES.md:** every bridge name, its heading and its Setter path must stay (`tools/check-bridges.mjs`, `tools/gen-eslint-globals.py`).
7. **CONTRIBUTING.md:319-323** tells every agent to write each landing into HISTORY.md and docs/history, and to move finished plans to docs/archive. CLAUDE.md:13 says the same. Change both, or the pile grows back.

Comments that name a deleted plan break nothing. Do not touch the ones in `bible-rkjv.js` and `bible-rnkjv.js`: they are corpus files, and a changed byte costs every reader a new download.

### ARCHITECTURE.md (177.6 KB)

**Untrue**
- :162-178, "Three kinds" of mark, a note is plain text and shows a wavy underline when active (again at :555). The kinds are highlight, underline and squiggle (`utils/mark-kinds.js:15`). A note takes any style; an open one gets a faint gold wash (`app.css`, `.hl-note.is-active`).
- :222, a colour tap removes overlapping groups first. Only a mark on exactly the same words is recoloured (`SelectionToolbar.jsx`, about :1384). The doc says so itself at :455.
- :318-405, a CSS listing. Of its 62 class names 28 are not in `app.css`, and 17 are nowhere in the app: `sel-toolbar-divider`, `link-card-header`, `link-picker-input`, `ann-chip-confirm`, `note-sheet-footer`, `note-sheet-menu-item` and others.
- :408-410, Library is the 6th home tile, with `DEFAULT_ORDER`. The tabs are Read, Listen, Yours (docs/WORDS.md:15); `DEFAULT_ORDER` is gone.
- :415, a filter chip "Uncategorized". It is "Not in a notebook" (`data/notebook-label.js:7`).
- :615, CachedStore is a localStorage cache. It is localStorage or IndexedDB (`stores/cached-store.js:2`).
- :728-742, anchors `app.css:318` and `:319` for the nav. Those lines are font-face rules now.
- :750, `colReadNavProps` is defined in App(). It is in `ui/screen-routes.jsx`.
- :1174, `useMarkAsRead.js:243`. It is at :273. Of 18 such references in this doc, 10 are wrong.
- :1200-1284, an audit of 9 May 2026 told as if current. It lists "No focus traps" as open (:1265); `useFocusTrap` is in about 30 files.
- :1398-1410, a variable list with `--link-blue`, `--font-cinzel` and `--font-garamond`. None is declared anywhere.
- :1352, "see HISTORY §14". HISTORY.md has no such section.
- :31, App() is "~798 lines". It is 743.

**Said twice:** the audio part (26 KB) with docs/AUDIO-MANAGER.md; autoscroll with the header of `use-autoscroll.js` (36 % of its wording); the bundle list with README.md; the big map with docs/ARCHITECTURE-OVERVIEW.md.

**Read by:** see "Do these first", 3. Six source files name a section in a comment.

**Shrink to 28 KB,** starting from the overview, which is the better text. Keep: the back pill and tab rules, lazy corpora contract, who may write scrollTop, the nav's selector couplings, character offsets for marks and read-along, the audio trust boundary, the seven places a new store must be registered, the kinds of data corruption, type-scale and token rules. Before cutting a section, check that its rules stand in the module's header; I did not check each one.

**What could break:** only the two tests above. The real risk is losing a rule that stands nowhere else.

### docs/history/ (855 KB) and HISTORY.md (102 KB)

**Untrue**
- HISTORY.md:10, details go "to the Detailed session log below". There is none below; it moved to docs/history.
- `service-worker.js:52` says every version bump's full note is in HISTORY.md. The bumps to c75, c94, c95 and c96 have no line there: `tools/built.mjs` bumps the number without writing one.
- CLAUDE.md:27 calls the index "every landed phase". It has 126 entries; the log has 6,972 commits.
- docs/history/2026-07.md holds 214 names no longer in the code, and entries from May to July.

**Said twice:** the git log is seven times as long (6,061 KB of messages). Of 799 commit hashes cited in docs/history, 785 are in it. Only 5 to 21 % of the folder's four-word runs are in the log, so the folder is a retelling, not a copy: some detail would be lost from the working tree. It stays readable with `git show 604e093d8:docs/history/2026-07.md`.

**Read by:** no code or test reads docs/history. HISTORY.md: `derive.mjs` only.

**Shrink to** nothing. The settled calls worth keeping are already in CLAUDE.md:27.

**What could break:** the letter sync, unless `derive.mjs` changes first.

### docs/archive/ (514 KB)

Closed plans, by its own README. No tool or test opens them. Source comments name RESTORED-NAMES-PLAN (5 files), PLAN.txt (7), UX-BATCH (5) and AUDIT-PLAN (3). The other five have no reader in code.

**Move first:** `tools/gen-restored-nt.mjs` sends the reader to RESTORED-NAMES-PLAN for the full rules on the restored Name. Put those rules (about 3 KB) in its header. **What could break:** nothing.

### BRIDGES.md (39.7 KB)

**Untrue**
- Line numbers under the bridge headings: 51 checked, 45 wrong (12 of 15 setters, 33 of 36 users). Six are past the end of the file: :52 and :57 (`use-link-picker-orchestration.js:114` and `:121`, 98 lines), :259 (`index.html:1458`, 949 lines), :348-349 (`audio-player.js:416` and `:2774`, 287 lines), :350 (`_entry-b.js:307`, 266 lines).
- :515, the hook order is in `index.html`. It is in `src/app.jsx:54`.

Also: two sections are numbered 14 (:357, :376); §10 (:279) is a tombstone for a bridge removed in July; §13 (:336) is a "known gaps" list left from September.

**Read by:** the bridge check, the generator of the known names, docs-facts test.

**Shrink to 14 KB:** for each bridge its name, setter file, arguments and clean-up. No line numbers and no list of users, which a search gives. **What could break:** the bridge check, if a heading or Setter path goes.

### CLAUDE.md (19.5 KB, loaded into every session)

Mostly true. Its landing section was brought up to date on 27 December and matches the tools.

**Untrue**
- :19, CORPUS_VERSION "needs a manual bump". `tools/built.mjs` sets it once per update (`corpusVersion`); CONTRIBUTING.md:173 says so too.
- :15, the byte budget is checked at pre-commit. `tools/commit-checks.mjs:5-6` leaves it to CI.
- :38, the Play Store "would also require Timothy's permission first". docs/PLAY.md:3 says he gave it on 5 October.

**Said twice:** preview, hooks and setup (:108) with README.md and CONTRIBUTING.md §2; landing with CONTRIBUTING.md §5; "keep this file short" (:13) in a file of 19.5 KB.

**Shrink to 11 KB:** keep the policies, permanent rules, editing principles, black-screen table, the landing lines and a short doc map. Shorten the APK (:18), backup (:35) and adb paragraphs to the rule each holds. Move the rest to CONTRIBUTING.md. **What could break:** the "b/c/d/w" count.

### CONTRIBUTING.md (22.2 KB)

The best of the root docs: its stack, hook and CI parts match the tools.

**Untrue or at odds with itself**
- :274, bump CORPUS_VERSION by hand; :173 says the build does it.
- :24-25, "you land with `git push origin HEAD:main`"; :220 says `npm run stack ship` is the way in.
- :324, "No counts in docs"; :291 has one ("33 of them").

**Shrink to 15 KB,** as the only place for setup, build, tests and landing. **What could break:** the esbuild sentences are tested.

### README.md (9.6 KB) and the agent files (about 5 KB)

- README.md:121, the export "is the only backup". Its own line 13 names Google backup, and CLAUDE.md:35 says it is on.
- Its quick start, bundle map and product rules stand elsewhere too. Shrink to 4 KB: what the app is, links, layout, bundle map. The docs-facts test forbids it to say that every push deploys.
- AGENTS.md says "Do not duplicate", then holds a "caveman" writing style. Five other files hold the same style; two are byte for byte the same (`.github/copilot-instructions.md`, `.opencode/AGENTS.md`). Keep the pointer, drop the rest. What could break: those programs lose the style, nothing else.

### Finished plans and old reports in the root (153 KB)

- **journal-scaffolding.html (66 KB):** a mock-up. No file names it. Delete.
- **FABLE5-BACKLOG.txt (46 KB):** of July; nearly all of it is done by its own log. Still open there: [19] fixed search questions from the owner, [20] a walk on a device, [21] the skim indicator (held for Corbin, also in CLAUDE.md:27), [22] read-aloud voice, [24] year in review. Move those five lines to the board, then delete.
- **BACKUP-STREAMING-PLAN.txt (30 KB):** complete by its own words, yet it opens with the old design as the current one. The file format is written out in the header of `utils/backup-container.js`. Delete; 14 files name it in comments only.
- **VOTREADER-REVIEW-NOTES.md (10.5 KB):** "CLOSED 2026-08-04" (:3). Of its 15 line references 7 are wrong. Delete.

### docs/ARCHITECTURE-OVERVIEW.md (17.9 KB)

The best short map, but **untrue** in places:
- :82 and :235, every source change ships with its rebuilt `dist/`. A commit builds nothing; built files come once per update (`commit-checks.mjs:4-5`, CLAUDE.md:81).
- :180, CORPUS_VERSION is bumped by hand (see above).
- :199, the build splits the CSS. `build:css` is one esbuild call (package.json:15).
- :224, `lazy-css-loader.test.js` does not exist.
- :241, "No analytics". `index.html:66-72` allows Cloudflare Web Analytics.
- :126, "three back-pill systems". ARCHITECTURE.md:49 says two.

**Shrink to:** fix these and make it the new ARCHITECTURE.md. **What could break:** nothing reads it.

### docs/FILE-STRUCTURE.md (8.3 KB)

**Untrue:** :38 "8 bundles" and :72 "9 bundles"; its sizes are of 1 September by its own words; its Kotlin list names 10 files of 26. **Said twice:** README.md has the layout, and :72 is an older copy of CLAUDE.md:15. Delete; `ls` is better. **What could break:** docs-facts test (see above).

### docs/AUDIO-MANAGER.md (30.8 KB)

**Untrue:** :199, saved songs are capped at 500; the cap is 5,000 (`stores/audio-library-store.js:26-30`). :232, `_stepBack` in the engine; that name is gone. :282, `catalog-schema.md`, which is not in the repo. **Said twice:** ARCHITECTURE.md §23. **Read by:** one comment. **Shrink to 8 KB** as the only audio doc: trust boundary, queue and resume rules, what is saved. Drop the list of features. Nothing breaks.

### docs/OCR-PIPELINE.md (27.2 KB) and OCR-MISSION.md (4.4 KB)

The mission ended in August and points to files on the owner's PC. Delete it. The pipeline doc is mostly a log of 17 verdicts; keep the commands, the validators and "What the parser learned", about 5 KB. Each is named in one tool comment. Nothing breaks.

### docs/SEARCH-MAINTENANCE.md (22.2 KB)

Useful and mostly right. It says any corpus edit needs a bump by hand (see above). Much of it is a dated diary of measurements. Keep the benches, how to judge a change, how to rebuild the meaning pack, and one line for each thing that failed: 10 KB. Keep those lines; they stop agents from trying the same again.

### docs/DATA-FORMATS.md (24.5 KB)

Keep. The letter counts I recounted from the data files are right. **Untrue:** :314 "see HISTORY §14.5/14.7" (no such section); :229 a line in HISTORY.md for each CORPUS_VERSION. Trim to 19 KB. **What could break:** the count table (see "Do these first").

### Small ones

- **VENDORED-LIBS.md:** its section on React says package.json pins 19.x, so tests and app differ. package.json:98-99 pins 18.2.0, the same as the app. Cut that section, keep the tested table, the steps to regenerate and the credits: 2.5 KB.
- **tools/SMOKE.md:** :9 "No automated tests, no build step", both false; :19 says to serve with `python -m http.server`, which CLAUDE.md:108 forbids. Delete.
- **tools/n1-smoke-walk.md:** :42 installs from `app/build/outputs`, which CLAUDE.md:18 says is not where the APK is on the owner's PC. :54 says `adb uninstall`, with no word there that this wipes the journal. Fix both, 5 KB.
- **docs/perf/lighthouse-2026-09.md:** its fixes name parts that are gone (`html2canvas`, `GoToRefButton`, `split-lazy-css`). Delete.
- **docs/mockups/ (79 KB PNG):** only one line of docs/history names it. Delete.
- **docs/PLAY.md:** parked until Corbin raises it. Keep the build steps and what only he can do, 4 KB.
- **docs/WORDS.md, the small READMEs, search-bench `errata.md` and `judgment.md`:** keep. `freeze-tri.mjs` parses files in the format of `judgment.md`.
- **Three search-bench briefs** (`rater-brief.md`, `tri/brief-misremembered.md`, `tri/brief-title.md`): prompts of finished work, named nowhere. Delete.

### A good order

1. Delete what nothing reads: docs/history, docs/archive, the four root files, lighthouse, the PNG, SMOKE.md, OCR-MISSION.md, the caveman copies, three briefs. About 1.6 MB, no code change.
2. In the same change, fix CLAUDE.md:13 and CONTRIBUTING.md:319-323.
3. Change `derive.mjs` and `docs-facts.test.js`; delete HISTORY.md and FILE-STRUCTURE.md.
4. Fix the untrue lines in what stays. Small and quick.
5. Merge the architecture docs, then BRIDGES.md and audio. This needs reading, not only cutting.

## Part B: code, tests, tools

Measured on main 604e093d8. "Shipped" means: in `app/src/main/assets/src` without tests. Bytes are source bytes.
The scripts that found these lie in `prune/scripts/`; run them again before deleting, the numbers move.

### B1. Worst first, in one table

| # | What | Where | How I know | Saves | What could break |
|---|---|---|---|---|---|
| C1 | **Comments are 46 % of the app's own code** (4.08 MB of 8.82 MB, data files left out). 2,180 of them (1.23 MB) tell history: dates, job codes ("W2.6", "v01-02", "ds3"), "used to", "extracted from". git holds all of that. | everywhere; worst: `search/engine.js` 111 KB of 225, `stores/cached-store.js` 57 of 85, `service-worker.js` 53 of 123, `ui/screen-routes.jsx` 49 of 113, `utils/backup-flow.js` 47 of 102, `ReadAlongHighlight.jsx` 45 of 79, `SelectionToolbar.jsx` 46 of 115 | `scripts/dup.mjs`, `scripts/comments.py` | about 1.2 MB of source, nothing in the bundles (esbuild strips them). Every search and every agent reads less | nothing at run time. A comment that warns (why a line must not be "simplified") is worth more than its bytes: keep the reason in one line, drop the story. By hand, file by file, never by a pattern |
| C2 | **Comments that point to files that don't exist**: 50 names, 154 places. Lane notes that never were in the repo: `CONTRACTS.md` 25, `catalog-schema.md` 12, `PICKS.md` 10, `REPORT.md` 7, `refactor.md` 5, `pairs.md` 5. A test file since split: `app-css.test.js` 8 | e.g. `ui/screen-routes.jsx:847`, `service-worker.js:1619`, `app.css:2894`, `app.css:414`, `search/query-parse.js:51` | `scripts/comments.py` (a few of the 50 are fine: `robots.txt`, `evil.txt`, `build-sha.txt` and `main-ci-watch.py` are real things elsewhere) | small in bytes; it is the plain "lying" part | nothing |
| C3 | **15 browser walks and probes nobody runs**, 297 KB with their helpers: not in `tools/walks.mjs`, no npm script, no CI job, not in the PC's own job folder | the seven for the Scripture Web, 192 KB: `e2e-myweb.mjs`, `-r2`, `-colour`, `e2e-sw-chrome`, `-goto`, `-legend`, `sw-ink-readback`; and 105 KB: `e2e-tour`, `e2e-update-siblings`, `e2e-looks-faces`, `measure-cold-index`, `perf-first-paint`, `perf-scroll-pause`, `perf-store-write`, `leak-walk` | read against `WALKS`, `package.json`, `.github/workflows`, `D:/Swarm/tools`. Run on 12-31: `e2e-sw-goto` and `e2e-sw-legend` pass; `e2e-tour` is red ("tabs changed": it compares a tab's stored place, which since 12-27 also says when it was left; the tour itself is fine). `e2e-myweb-r2` and `e2e-myweb-colour` were red on 12-27, `e2e-update-siblings.mjs:55` waits for words the app no longer says, `leak-walk/walk.js:62` presses a button only offered after noon | 248 KB (the three kept are 49) | the Scripture Web's go-to and legend have no walk in CI. So: put `e2e-sw-goto` and `e2e-sw-legend` into `WALKS`, mend the one comparison in `e2e-tour` and put it there too (it plays the whole first-run tour, nothing else does), delete the rest |
| C4 | **The PDF and Spanish-site comparisons**: a finished audit of the text against Timothy's PDFs | `tools/vot-pdf-*` (6), `msb-pdf-diff.py`, `vot-app-vs-pdf.py`, `vot-es-*` (4), with eight `test_vot_*`/`test_msb_*` files at the root | only their own tests and `docs/OCR-PIPELINE.md` name them; new letters come from the website by `tools/site-sync/` | 160 KB (80 tools, 81 tests), and PyMuPDF from the checks' installs | if a letter is ever checked against a PDF again they come back out of git. Corbin said yes on 12-31 |
| C5 | **Exports only tests read**: 60 or so. The ones that are whole functions, not a test's handle: `monthCells` 2,615 B (`data/plan-engine.js:723`), `linkPath` 1,149 (`rail-renderer.js:419`), `countAnchored` 450 and `visibleArcs` 365 and `pickArc` 107 (`utils/scripture-web/pick.js:400, 274, 97`), `placeRailLabels` 428 (`rail-labels.js:30`), `twinHits` 412 (`kjv-twin.js:367`), `lengthText` 304 (`plan-now.js:73`), `centreEmphasis` 242 (`web-frame.js:275`), `joinFootnoteNote` 202 (`footnote-note.js:170`), `loadAnswers` 134 (`sync-loaders.js:176`), `answersPlainOf` 119 (`answers-topic.js:315`), `notesSearcher` 111 (`notes-index.js:111`), `bestMatch` 94 (`snippet.js:335`) | see left | `scripts/code.mjs` (every import and name in shipped code), then each name looked up in the entry files by hand. The bundler already leaves them out: `monthCells`, `markDay`, `linkPath`, `countAnchored`, `visibleArcs` do not stand in `dist/bundle-d.js` | about 8 KB of source and the tests that hold them | two kinds must stay: what the **build tools and benches** call (`encodeKjvTwin`, `formatLexicon`, `parseLexicon`, `pageOrder`, `shortTimes`, `shortPart`, `picksTracks`: looked up, left out of this row), and a plain twin of a shader or a faster routine that a test compares with (`arcPointAt`, `flyOverWidth`, `placeRailLabels`, `spanHalfWidth`): those prove something |
| C6 | **Plan engine: five moves with no button** (`markDay`, `markOn`, `creditRead`, `spreadOut`, `changeWeekdays`), said so in the file's own head (line 25) | `data/plan-engine.js:949, 1040, 1057, 1111, 1117` | as C5 | 1.5 KB, and the tests of a thing no reader can do | 12 test files build their plans with `markDay`: it moves into a test helper |
| C7 | **The journal's index of verses is written at every save and read by nothing** | `stores/journal-index-store.js`; written from `journal-store.js:578, 784, 803, 816`; its only reader, `entriesReferencing` (:50), has no caller | grep of every `JournalIndexStore.` in shipped code | one store write per journal save, the module, its tests | it is stored data. Stop writing it, leave the store and the key in the database, raise no version, and keep taking it from old backups in silence. Or use it: "entries on this verse" is a thing a reader might want. Decide that first |
| C8 | **The same small thing written again** (see B2) | | | | |
| C9 | **Tests that read the source for words** (Corbin 12-27: not written any more; these were left) | see B3 | | about 25 KB, and the 48 KB old engine | |
| C10 | **One-time audio jobs that are done** | `tools/louder-audio-release.py` 12,650 B, `mirror-bible-audio-release.py` 4,187, `mirror-wop-release.py` 4,439, `flock-audio-sync.py` 13,279, `restamp-bible-belts.py` 5,673 with its 13.6 KB test, `extract-occasion-lines.py` 2,211 with its 7.1 KB test | no script, no CI job and nothing in `D:/Swarm/tools` calls them. The PC's `audio_rewatch.py` calls `mirror-audio-release.py`, `slim-audio-release.py`, `batch-align*.py`, `gen-audio-*`: **those stay** | 63 KB | `batch-align-bible.py` and `test_requirements.py` name two of them in passing. Ask the align lane |
| C11 | **Scripts of package.json no doc or job names**: `e2e:sw-refused`, `e2e:textzoom:android` and its five variants, `measure:s22`, `lint:fix`, `test:watch` | `package.json` | names compared with CI, gates, walks and the main docs | seven lines | the six `textzoom:android` lines are the same walk with Android's fonts and other sizes: one line that takes the size does what six do. Their baselines in `tools/` stay |
| C12 | **Style variables nothing reads**: `--accent-pink`, `--find-now`, `--fs-28`, `--fsc-19`, `--fsc-26`, `--fsc-28`, `--fsc-36`, `--fsc-48`, `--gold-glow`, `--ok`; `--danger` and `--sw-safe-left` are read by a test only | `app.css` | `scripts/css.py`, then each looked up. Not dead, though they look it: `--nb-*` (built by name in `NoteRow.jsx:125`), the `vot-note-*` and `inline-vot-*` classes (built in `votNoteParts`) | under 1 KB, in the file the first paint waits for | nothing. `--danger`'s contrast test tests a colour no element has |
| C13 | **Dead bits** | `@keyframes jrnPulseRec` (`styles/journal-styles.js:221`), whose test at `journal-styles.test.js:295` says itself that nothing uses it; `JournalStore.setPinned` (`journal-store.js:620`); `StorageHealth.assess`; `catalogVersion` (`song-catalog.js:1309`); `OfflineAudioStore.reasonNow` (`OfflineAudioStore.kt:513`, called by nothing, no test either); `readUriAsBase64` (`StorageManager.kt:47`), `sizeBytes` and `cacheNameFor` (`GardenImageCache.kt:379, 153`), tests only | grep | under 3 KB | nothing found |
| C14 | **About 40 `_reset…ForTests` helpers ship to readers**, and names set on `window` only for tests and tools (`HighlightStore`, `hasAnyPendingStores`, `segmentsDomText`, `formatBDomText`, `formatBOffsetMap`, `__loadAudioSync`, `__loadBibleSync`) | `_entry-d.js:239-292`, `_entry-b.js:178` | `scripts/code.mjs` | about 3 KB in the bundles | the walks read some of these from the page. Low worth: leave unless a file is open anyway |

### B2. The same thing written twice or more

| What | Copies | Keep |
|---|---|---|
| Cut a line at a word | `utils/cut-at-word.js:18`, `data/journal-helpers.js:140`, `ui/components/SrchCard.jsx:37`. All three cut a little differently: only the first two spare an emoji, and only the first and third drop a dangling comma | `utils/cut-at-word.js`; the third can split an emoji in a badge |
| "14:52" | `AudioSeekSlider.jsx:40` (`formatClock`), `PlayerSheets.jsx:47`, `JournalRecordingSheet.jsx:943`, `data/journal-helpers.js:281` (that one rounds, the others floor: one memo can show two lengths) | `formatClock` in a `utils/` module |
| "Reduce motion?" | `utils/reduced-motion.js` has it; asked again by hand in `TabBar.jsx:45`, `DayStrip.jsx:40`, `TabSwitcher.jsx:62`, `ReaderPager.jsx:66`, `use-autoscroll.js:833` | `prefersReducedMotion()`. `use-web-renderer.js:359` keeps the query itself to listen to it: leave |
| Escape a word for a pattern | `search/snippet.js:819`, `search/engine.js:2253`, `utils/footnote-note.js:43`, `utils/answers-search.js:116` | one line in `utils/` |
| Local day as "2026-12-31" | `data/plan-engine.js:104` and `utils/day-words.js:31`, two more by hand in `PlanDays.jsx:63` | `day-words.js`; the engine's is on UTC days on purpose, look before joining |
| Phone or iPad? | `utils/ipad.js:8`, `utils/install-offer.js:62`, `utils/song-files.js:40`, `InstallCard.jsx:236` and `:506` (the last two the same line in one file) | one module; each asks a little differently, so read what each is for before joining |
| Land on a verse | `ChapterView.jsx:46-104` and `BibleChapterView.jsx:189-225`: the same effect, comment and all | a hook. Real worth, real care: it moves the page under a reader |
| `typeof X !== 'undefined' && X` for things that are always there | 107 places; most: `BIBLE_STUDIES` 22, `PlatformBridge` 22, `BOOKS` 19, `NoteStore` 13, `JournalStore` 13, `COLLECTIONS` 13 | an import. Where a big text file loads late (`BOOKS`, `BIBLE_STUDIES`, `MATTHEW`) the guard is right |
| In the tools | the walks' own start-up, press and wait code: 382 tokens twice in `perf-first-paint` and `perf-scroll-pause`, 304 twice in `e2e-restore-top` and `e2e-update-reload`, 189 three times in `e2e-device-writes`, `e2e-storage-full`, `e2e-update-pushes`; 60 more in `scripts/dup.txt` | `tools/e2e-walk-lib` is there already |
| In the tests | one search set-up of 43 tokens in 28 `search/align-*` files and 15 others; 202 copies in all | a helper beside them. Little worth |

### B3. Tests

1,148 files, 14 MB, 17,843 tests, green in CI. The number itself is not the trouble: the whole of it runs in about three minutes. What proves nothing:

- **Read the source for words, prove nothing about the app. Delete:** `ui/sheets/safari-gate-callers.test.jsx`; the first half of `utils/undo-wiring.test.js` (its second half runs ESLint for real: keep); the part that reads `app.css` (lines 176-192) in `ui/scripture-web/guide-words.test.jsx`; the `jrnPulseRec` test (`journal-styles.test.js:295`); `styles/app-css.answers-tablets.test.js` (a walk on a wide page proves it better; `e2e:contrast` and `e2e:textzoom` open such pages).
- **Read files, but hold a true fact two files must agree on. Keep:** `answers-meta`, `bundle-membership`, `bundle-a-search-data`, `toast-css`, `vot-glyphs`, `bible-study-rows`, `react-version`, `manifest-facts`, `build-targets`, `android-version-name`, `semantic-units-hashes`, `app-css.contrast` (it computes), `sw-chrome-light` (it computes), `app-css.reduced-motion`, `app-css.match-cost`.
- **In between:** `tools/deploy-workflow.test.js` (14 KB, ten matches on the workflow's text): it pins wording, and every honest change of the workflow turns it red. Keep the "a re-run never publishes" and "one deploy at a time" cases, drop the rest. `utils/privacy-page.test.js`: keep; what the privacy page says must stay true. `tools/docs-facts.test.js`: shrink with the docs it guards (Part A).
- **Overlap by round:** `plan-engine` has nine test files, one per repair round, and a frozen copy of the old engine (`data/__fixtures__/plan-engine-03d0ea090.js`, 48 KB) that `base-diff` compares with. Its question ("does the new engine keep an old plan's days?") was answered when the new engine shipped. Drop the fixture and `plan-engine.base-diff.test.js`, keep `plan-engine.upgrade.test.js`, which opens stored plans. **What could break:** nothing in the app; an old plan's days would then be held by `upgrade` alone, so read that one first.
- **21 test groups skip themselves** when a Bible edition isn't in the app. That is right (the editions differ by build), but a skipped one says nothing in CI: worth one look that CI has the files.

### B4. What looks dead and is not

`tools/semantic-units.hashes` (880 KB, read by the meaning pack's build and its test), `build-semantic.py`, `build-slips`, `build-real-words`, `build-wordnet-lex`, `wordnet-pairs`, `build-search-worth`, `gen-vot-glyphs`, `gen-audio-lengths.py`, `regen-*` (the Bible editions' builders, run by hand once an edition changes), `mirror-audio-release.py`, `slim-audio-release.py` (the PC's hourly audio job), `play-bundle.ps1` (docs/PLAY.md), `clock-sweep`, `e2e-device-writes` (needs an emulator, nothing else tests a full disk on Android), `e2e-page-turn` and `e2e-reading-chain` (by hand, ARCHITECTURE.md says when; `e2e-page-turn-lib` is used by the plans walk). No module of the app is an orphan (699 checked). Every method the Android side offers is called by the web side.

### B5. In what order

1. C2 and B3's deletions: no risk, an hour of one agent.
2. C3 after two walks are tried for CI; C10 after a word from the align lane; C4 with its tests (Corbin's yes, 12-31).
3. B2 row by row, one commit each; the rounding of a memo's length and the emoji cut are the only two a reader could ever see.
4. C7 after the choice "use it or stop it".
5. C1 last and slowly: only in files that are open for another reason, or one agent per big file with the whole test run after.
