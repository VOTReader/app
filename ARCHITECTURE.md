# ARCHITECTURE.md — System reference

Deep dives into annotation, navigation, state management, and rendering. Read when working on those systems. For the current briefing, see CLAUDE.md. For commit history, see HISTORY.md.

---

## Current-systems addendum (2026-08-10 refresh — [18], audio added)

The sections below this one predate several landed systems. This addendum is the CURRENT index of them; each system's full contract lives in its module header (the file IS the deep doc — read it before editing).

- **Search = MiniSearch only** (`src/search/`, bundle-d, `window.VotSearchMini`): BM25 + fuzzy + synonyms + word forms (`word-forms.js`, query side: a typed word reaches its family, the index stays unstemmed) + one word for every spelling of it (`tokenize.js`, both sides) + a line as any translation has it (`wordings.js` in the worker, `other-bibles.js`) + warm IDB cache; Classic/FlexSearch retired 2026-07-02. Query parse (refs/commands) in `query-parse.js`; golden-quality suite `src/search/golden.test.js`. One search fills every tab (`corpus: 'all'`, `allWords: true`, 400 hits PER COLLECTION by `perVolume`; the engine names the capped ones), and `page-order.js` says what is shown: All has the first five texts, the Bible's and the Volumes' apart and at least two of each that has any; a side's tab is all of its texts, best first or in the website's order. `suggest.js` offers the thing itself from its first letters (titles, stories, passages, books, known lines, and the app's own pages from `ui/screens/search-places.js`), and `seen.js` lifts what this device has opened or marked. When something else than the typed words was searched the answer carries `asked` and the page says so: a question's topic (`ask.js`), the letters' own word for an everyday one (`search-words.json` `everyday`). What a verse is worth, and which verses are a topic's, is a table (`worth.js`, `search-worth.json`: openbible.info, CC-BY); a Bible story is found whole (`passages.js`); `lacks` names the typed words a side never says. What each of these does and how it was measured: docs/SEARCH-MAINTENANCE.md. A letter-shaped card lists every other place its text matches (`snippet.js morePlaces`), each tap landing on its own passage (`placeStart` → `excerptAnchor`); a card found by its words alone quotes the place its tap opens (`snippet.js landingSpot`, the rule `matchExcerpt` lands by), and the pill never moves the page off it, even where the passage holds none of the words (`vot-find-passage` marks it). A unit opened from search carries `find: { terms, label }` on its landing, and `ui/components/FindInUnit.jsx` marks every place in the rendered text (`::highlight(vot-find)` / `vot-find-current`, places from `findPlaces`) with a pill that steps between them, one reader-initiated `scrollTo` per step. A typo the engine corrects is reported (`corrections`) and said on screen; it waits for the word's own forms first. Book order is a CLIENT view in `utils/search.js` ([8]): verses by book, a collection's letters/entries/topics by number. Ranking (`ranking.js`, search audit 2026-09-27): a body scores as BM25 as published (`BM25_PARAMS`, d = 0) and its title apart (`engine searchUnit`), with MiniSearch's BM25+ floor only for a keyword search (`KEYWORD_*`: two words that are not stop words, four in all); a graded phrase boost (`nearPhrase`); a title typed whole, in part or misremembered (`titleMatch`); the original before its reprint for a passage or a quoted phrase (`REPRINT_KINDS`: Answers, Holy Days, Bible studies). Typos: a swapped pair is one slip (`slipRank`), a name the text writes in parts is found typed whole (`splitCompound`), a corrected query re-runs as that query, and nothing is guessed under a card. A quote no text holds as typed is aligned word by word against the candidates (`align.js`, search200 B4), a swapped word earning part credit when it is a form, a register word (shall/will), a `SYNONYM_MAP` word or a pair in the substitution lexicon: WordNet 3.1's synonyms and close kinds within the corpus vocabulary (`search-lexicon.json`, built by `tools/build-wordnet-lex.mjs`; fetched beside the index and integrity-checked by the SW; B7). A query some text holds as typed never reaches it. References: book names a slip off before a chapter (`nearBookToken`), passage names in one shape (`passageKey`), letters in any order and punctuation (`parseLetterRef`); a letter card opens a letter that exists (`letterRefCards`). `tools/e2e-search.mjs` (CI) runs the queries readers type against the built corpus.
- **8 bundles**: a (react + boot data), a-bible / a-matthew / a-vot (lazy corpora), b (stores/hooks/bridge), c (renderer), d (every screen, sheet and util: the lazy e-h folded back in by lz1, 2026-10-13), w (the search worker, fetched on first search); plus `dist/app.min.css`. The byte ceilings are in `tools/check-bundle-budget.js`. `--target=chrome108` mandatory (Permanent Rule 6). Entry files (`_entry-b/-d` etc.) Object.assign every export onto window — bare-name globals + the 460-entry generated eslint/tsc globals.
- **Backup v3 streaming container** (`VOTBACK1`, `utils/backup-container.js` + `utils/backup-android.js` + Kotlin `StorageManager`): manifest frame + per-media frames + trailing manifest CRC-32; GB-scale bounded memory on both platforms. Read-only **Verify a Backup** in Settings runs the whole read path without applying ([15]).
- **Modal registry + focus traps** (`hooks/use-modal-registry.js`, `hooks/use-focus-trap.js`): Escape is dispatched ONLY by the app-level W1.5(c) dispatcher via the registry's z-ordered stack; Tab is contained per-dialog by useFocusTrap (topmost-trap-wins stack, focus restore on close) ([13]).
- **The reader is one strip of real pages** (`ui/pager/`, §18.19): the page before and the page after are the app's own screens, mounted inert beside the page being read, and the page that slides in is the page landed on. What stands beside a page gates on entry SHAPE, not resolution (the Holy Days mixed-format lesson).
- **Tab pictures** (`utils/page-picture.js`, `utils/tab-pictures.js`, `ui/components/TabStage.jsx`): a card shows the whole screen its tab was left on, bars included. It is the page's own markup, cut to what stood on the glass, laid out again by the app's stylesheet inside a document of its own (a shadow root) and scaled down. It is taken as the Tabs overview opens and kept under the tab's id (IndexedDB `vot-thumbs`, 2-30 KB each); theme, text size and font are read when it is drawn. TabStage draws the page of a tab whose picture is missing or no longer fits off screen, all but the pages `canDrawInBackground` leaves out. Tabs also carry `customTitle` + `pinned` ([7]; pinned survive bulk closes).
- **Android frame pacing**: MainActivity votes the WebView at panel peak refresh (View + window votes, API 35+); Battery Saver's system 60 Hz cap outranks them by design. `backdrop-filter` is banned on chrome that overlays live scrolling content (alpha-bumped instead).
- **Theme**: dark-first `:root` tokens, `body.light` full swap, `body.amoled` True-Black surface modifier on dark ([10], `settings.trueBlack`, boot pre-paint applies all classes).
- **Auto-scroll reading transport** (`hooks/use-autoscroll.js` + `ui/components/AutoScrollControl.jsx`): lines/min over a MEASURED line height, the scrollTop lease, `.reading-end` reading-zone stop, dwell + auto-advance via the pager's own boundary policy. Full map in **§20**.
- **Reading-measurement engine** (2026-08-03: `utils/word-count.js` + `hooks/use-read-tracker.js` + `stores/reading-stats-store.js`): ONE word-count definition shared by app + the corpus baseline gate; the geometry-sweep read detector (NOT IntersectionObserver — deliberate, see **§21**); count-valued readItems; ReadingStatsStore ledger (IDB v8) + per-item frontiers (recording-only since 2026-08-04 — **scroll-position resume owns reopening**; the frontier jump was retired). Full map in **§21**.
- **One shared top-nav**: `ui/components/LibraryNav.jsx` renders every screen's nav (2026-07-30; SearchScreen + GardenView are the two documented exceptions). Full map, and its selector/measurement couplings, in **§18.10b**.
- **Milestones: removed 2026-10-05** (Corbin: "Gut milestones for now, I hate it"). The screen, the Library tile, My Progress's strip, the unlock toasts and `utils/achievements.js` are gone; streaks and reading progress stay. Both stats stores keep `milestonesUnlocked` in their defaults and `replaceAll` (never read or written now) so old backups import and export unchanged; `LibraryOrderStore.get()` drops a saved `'milestones'` id in place.
- **Audio subsystem** (2026-08-05 → 08-10: `utils/audio-player.js` (the public face; the player is `utils/audio-player/*.js`, one concern a module, since 2026-09-26) + `utils/audio-track.js` + two generated manifests + `AudioPositionsStore`/`AudioLibraryStore` + the native card): 729 letter recordings and three per-chapter Bible editions (1,189 chapters each) stream from immutable GitHub Release assets behind ONE frozen prefix list; forward-only queues, book-scoped Bible queues, durable per-recording resume, listening that earns read credit. Full map in **§23**.

---

## Tab state machine

`index.html` was a pre-compiled (Babel-output `React.createElement`) single-file React app. Today `function App()` lives in `app/src/main/assets/src/app.jsx` (extracted Q2.7-1, converted to JSX Q2.7-2). Screen state is held per-tab in a tab state machine.

- **App()** at `app/src/main/assets/src/app.jsx` — **~798 lines**, held at **≤800 by the P11 canary gate** (`tools/check-app-size.js`), after the P6–P11 hook-extraction phases. Composes **~33 extracted hooks** (`src/hooks/`) + the render tree + nav-helper glue. (CQ1: counts drift — verify against the file, don't trust the number.)
- **Per-tab fields** via `tabField('screen')` — each tab maintains independent `screen`, `letterId`, `bookId`, `chapterNum`, `studyId`, `studyChapterId`, scroll positions, etc.
- **`tabs` + `activeTabIdx`** arrays — multi-tab in-app browsing.
- **`fromLetterStack`** per tab — drives **back-pill** navigation. Capped at 50 entries (was unbounded — caught in audit item 40).
- **Source screen restore** in `handleAndroidBack` — pops `fromLetterStack` and restores the popped entry's captured position.

### Back-pill (System 1 — the canonical one)

Owned by `hooks/use-from-letter-stack.js`. **That module header is the contract; this is the map.** Current as of 2026-07-30/31 — the pill now renders on every reading/destination screen EXCEPT History (agent design: History is itself the list of past jumps, and system Back still returns there).

- CSS class: `.back-hint-pill`, inside a `position: sticky` `.back-hint-row`. **One pill maximum per screen** — two sticky rows double-cover the content.
- **SEVEN tracked position fields**, both in a pushed entry's `source*` capture and in its `destSnapshot`: `screen`, `bookId`, `chapterNum`, `letterId`, `studyId`, `studyChapterId`, and (added 07-30) **`journalEntryId`**. `journalEntryId` is App()-local `useState`, not a tabField, but is threaded identically.
- **`destSnapshot`** records the expected destination at PUSH time. The pill renders only while every non-nullish snapshot field still matches current state, and a prune effect pops a stale top entry. `!= null` (not `=== undefined`) is the don't-care test — push paths explicitly null out unused fields, and old persisted tabs deserialize without `journalEntryId` at all; both must mean "don't care".
- **`backHint` vs `backActive` are NOT the same thing** (07-30 split). An entry pushed with **`silent: true`** suppresses the PILL but stays a live back target — History pushes these, because the owner does not want a pill on links tapped from History, but hardware back must still return there. So: `backHint` = the `{title, volumeLabel}` the pill renders (null for silent entries), `backActive` = "a live top entry exists, silent or not". **Hardware back keys off `backActive`. The pill keys off `backHint`.** Wiring one to the other reintroduces the bug.
- `tapThroughBack()` pops the top and restores its captured position; it also clears the `pendingHighlight` nav-handoff slot.
- **`pushFromLetter` is the only writer.** `openInAppLetter` / `goToLetterFromMatthew` / the deferred `_navToLinkRef.current` body all call it. Legacy pushes without a `destSnapshot` keep the multi-level letter→letter behavior.
- **journal-viewer** (`JournalViewerScreen`): the arrow, the pill and hardware back all go to the live `backHint`, else to the journal hub. A card in one entry that opens another is a tap-through like any other (`journalEntryId` is a tracked field), so the way back is the tab's own and outlives a reload. Writing in the entry (`journal-editor`) is a detour: the entry's way back waits for Save or Back.

### The two pill systems (both live — know which one you are in)

1. **`fromLetterStack` / `backHint`** — THE canonical cross-screen back pill, above. Any new tap-through goes here.
2. **`notesReturnCtx`** (`utils/nav-handoff.js`, set by NotesIndexScreen / screen-routes, consumed by NotesIndexScreen on mount) — a one-shot handoff that restores the notes hub's `{tab, drilledNbId}` and its own `backPill` label when you come back. Also a satellite: it restores UI STATE, it is not a nav stack.

System 2 is deliberate and stays. Do not "unify" it into System 1 — but do not add a third. (The journal had a private entry-to-entry stack, `__journalBackStack`, until 12-23: in memory only, so a reload lost it, and one for all tabs.)

---

## P6 extraction workflow (proven + hardened through P6d–P6g — follow this exactly)

This is the canonical workflow for any future App() decomposition or hook extraction. P6 completed all 15 hooks with zero regressions using this discipline.

1. **Recon** — (a) map the target's lines; (b) classify every `useEffect` single-vs-mixed concern; (c) **for any function/callback threaded as a hook param, verify it is a `useCallback` (stable identity), not a plain function recreated each render** — a plain function as a param re-fires the consuming hook's effects every render; check stability, not just presence; (d) **assess SPLIT feasibility — explicitly answer "can this extraction be two smaller commits? If yes, name the two clusters and their boundary. If no, explain why not." Force the decision; don't let a wide diff slide as one commit by default**; (e) if the target carries `window.__*` bridges, enumerate EVERY bridge by name.

2. **Brief** — write the HARD hook signature (input/output type sigs, not just line ranges) + DO NOT MOVE callsite list + invariants. Tell the coding agent: *"Follow the structure of `src/hooks/use-nav-history-tracking.js` — named `export function`, destructured params object, no default export, `React.*`-prefixed hooks, header comment with OWNS/DOES NOT OWN/PARAMS/RETURNS/STORAGE."* **TWO MANDATORY brief contents added after P6g retro:** (i) **The targeted test scenario is WRITTEN INTO THE BRIEF here — before the agent codes — not discovered after smoke.** A specific scenario ("open X → trigger Y → navigate away → confirm Z"), not a vague intent. (ii) If the hook carries `window.__*` bridges, the brief contains the **exhaustive named checklist** with each bridge's **expected cleanup form spelled out literally** — e.g. `window.__openNote = null`, not just "`__openNote` has a cleanup" — so the Step 4 diff review is a mechanical name-by-name match.

3. **Code** — coding agent (or direct) writes the hook + edits App().

4. **Diff review** — 2-min read of `git diff` BEFORE smoke. Agents drop lines / mis-thread params in ways smoke won't catch. For bridge hooks, check each `window.__*` cleanup against the brief's checklist by name.

5. **Verify** — `npm run build` + smoke harness, then **run the targeted test that Step 2 already specified.** (It is pre-written, not improvised here — improvising the test at verify time invites hand-waving.) Snapshot/restore any localStorage / IndexedDB the test touches. Examples that earned their place: P6d "enable tabs → navigate → confirm thumbnail captured to IndexedDB" (caught `tabsEnabled` threading, invisible to smoke since the walk runs tabs-off); P6e "scroll → navigate away → back → confirm restored" + "fresh screen → confirm scroll-to-top" (both branches); P6f "shortened dwellMs → commit fires" + "navigate away before dwell → commit cancelled" (both paths); P6g "toggle theme → body.light" + "toggle a setting → its body class" (both dep-array halves).

6. **Commit** — one hook = one commit. Record the new `App()` line count in the message.

### P6 hardening principles

- **Bare `let`/`const` over `export let`/`export const`** for truly module-private mutable state — strict-mode is satisfied by the binding alone.

- **Composition-level sink pattern** (named P6g): when a fused `useEffect` has two concerns with DIFFERENT dep surfaces — one causally owned by the hook, one a cross-cutting sink touching many subsystems — SPLIT it. The owned concern moves into the hook; the cross-cutting sink STAYS in App() until every one of its deps is itself a hook return, then it consolidates into its own hook. Don't give a domain hook custody of state it doesn't own.

- **Agent-cutoff recovery**: if a coding agent is interrupted, Edit/Write are atomic so no file is half-written — `git diff` each target file, confirm each is syntactically whole (`node --check` for hook files; build + smoke for the whole), and the only loss is the agent's text report, which you reconstruct from the diff.

- **DIFF REVIEW IS THE PRIMARY REGRESSION CATCH — not a formality, not just "Step 4".** It reads as one item in the numbered workflow; it carries more weight than that. Across P6d–P6h the 2-minute read of the actual `git diff` BEFORE running anything caught a missing return key and three leaky `window.__*` bridges — the exact class of regression smoke **cannot** see (smoke only walks tabs-off; recon misses things by nature). Recon and smoke are necessary but neither is the catch point. The diff read is. Never skip it, never rush it, never run the build/smoke first and treat the diff as a rubber-stamp afterward. Read the diff cold, line by line, against the brief.

- **EXPECT ONE PRE-EXISTING-BUG DISCOVERY PER EXTRACTION.** Every hook P6d–P6h surfaced exactly one latent bug the extraction merely *exposed* — leaky bridges, a missing return key, the BookmarkPopover prop mismatch, the bookmark icon absent from `HighlightableText` views. This is not coincidence: surgical extraction forces reading code closely enough to see what was always broken. Posture: expect the discovery, document it cleanly, fix it in a SEPARATE commit if it's out of the extraction's scope, and keep the extraction commit pure. The workflow produces clarity as a side effect of discipline — that is what makes the run trustworthy.

- **DEAD CODE GETS ITS OWN COMMIT BEFORE THE EXTRACTION.** When recon surfaces dead code in the target region — a function defined but never called, a state variable written but never read — remove it in its own commit first, then extract. Bundling the removal into the extraction commit makes the diff unreadable and makes it impossible for a future reader to tell whether the code was removed *because* of the extraction or because it was pre-existing rot. Clean the site before you build on it. Example: `popFromLetter` (defined-but-never-called, removed at `309194e`) before the P6i extraction (`80eed25`).

### Post-P6 hook call-order DAG

The authoritative call-order graph — 13 App()-level hooks, numbered, each annotated with its hook dependencies — is the comment block at the App() hook-call site in `app/src/main/assets/src/app.jsx` (originally committed at `eb2de5d` in index.html, then carried over to app.jsx during Q2.7-1). **That comment is the single source of truth.** It is deliberately NOT duplicated here: a maintained second copy is exactly what drifts. The true tail is `… → useTabActions → usePersistedState → useNavigateToLink → useAndroidBack` (useAndroidBack is HARD-LAST — it must follow every `go*` nav helper, and `goStudiesHome` is defined deep in App()). Do NOT reorder hook calls without consulting the app.jsx graph.

---

## Section 17 — Annotation System (Highlights, Underlines, Notes, Links)

Major rewrite 2026-05-09: kind-aware annotations, distinct note visuals, tap-to-act chip with inline confirm, read+edit NoteSheet. Library/notebooks/multi-note disambiguation landed in subsequent commits (see §17.13 + §17.14).

### 17.1 Architecture overview

Today the annotation layer lives in modules (extracted P1):

- **Storage layer** (`src/stores/`): `AnnotationStore` on `vot-annotations` (aliased as `HighlightStore` for back-compat), `NoteStore` on `vot-notes`, `LinkStore` on `vot-links`. Migration `migrateAnnotations()` runs once on first load and rewrites old `vot-highlights` data into the new schema.
- **HighlightableText** (`src/renderer/annotation-engine.jsx`): React component that renders plain-text strings with kind-aware `<mark>` wrappers based on character offsets. Computes per-group first/last segment so notes get a left ribbon and a trailing icon exactly once per group.
- **A poem's lines** (`src/ui/components/VerseLines.jsx`, `lines-<edition>.json`): layout only, and only where the reader asked for it (Settings > Reading > Poetry in lines, `settings.poemLines`, off at first); else a verse runs on, and just a Psalm's title and who speaks stand on a row of their own. `HighlightableText` cuts a verse where its printed lines begin as well as at its marks, and `lines.arrange` puts a `span.vl` before each line: it holds the space that parts the two (a copy keeps it) and its `::after` is the break and the outdent. Everything stays inline in the one `[data-hl-key]`, so offsets, ranges, taps and TalkBack's stops are those of a paragraph. The file is asked for ahead of the edition's text (`_entry-d.js`) and kept offline (CORE_ASSETS); a chapter keeps the layout it was drawn with, so late lines never move the verse being read.
- **applyDOMHighlights()** (`src/renderer/annotation-engine.jsx`): post-React DOM walker that wraps annotated ranges in any `[data-hl-key][data-hl-dom]` container. Same kind-aware logic as `HighlightableText` for `LetterView`/`WtlbEntryView`.
- **SelectionToolbar** (`src/ui/sheets/SelectionToolbar.jsx`): floating popup; appears when user selects text inside a `[data-hl-key]` element.
- **AnnotationActionChip** (`src/ui/sheets/AnnotationActionChip.jsx`, replaces old `HlRemoveMenu`): floating chip that appears when user TAPS an existing highlight or underline mark. Buttons: ✕ Remove · 🎨 Color · 📝 Note (convert). Tap ✕ → chip morphs in place to an inline confirm strip ("Remove this highlight?" · Cancel · Yes, remove). Tap 🎨 → chip swaps to a 10-color row. Tap 📝 → flips kind to 'note' + opens NoteSheet edit mode. Outside-tap dismisses entirely. **Notes do NOT use this chip** — tap on a note routes directly to NoteSheet read mode.
- **NoteSheet** (`src/ui/sheets/NoteSheet.jsx`): bottom sheet for the full note experience. Two modes: `read` (default) and `edit`. Read mode shows the anchored quote, the note body (or a "tap ⋯ → Edit to add one" empty state), and a `⋯` menu with Edit · Change color · Add to notebook · Share · Delete. Delete uses the same inline-confirm pattern as the chip. Edit mode shows a textarea + Cancel/Save.
- **LinkIcon, LinkSidebar, LinkPicker**: link system — scoped per `hlKey`, persisted to `vot-links`.

### 17.2 Storage models

```js
// vot-annotations  (segment records — the rendering anchors)
{
  "<hlKey>": [
    {
      id,                 // segment id (one per container span)
      groupId,            // shared by ALL segments of a logical annotation; ALWAYS present
      kind,               // 'highlight' | 'underline' | 'note'
      color,              // one of HL_COLORS (yellow|green|pink|red|orange|blue|purple|teal|brown|gray)
      start, end,         // char offsets within the container
      text,               // captured text of THIS segment
      created, updated
    }
  ]
}
// hlKey examples:
//   bible:proverbs:2:1                     (Bible verse)
//   letter:the-wide-path:7                  (LetterView block index)
//   wtlb:matters-of-the-heart:0             (WTLB paragraph index)
//   study:matthew-22:11                     (Matthew SB verse)
// Single-segment annotations have groupId === id.
// Multi-paragraph / multi-verse selections produce N segments sharing one groupId.

// vot-notes  (note bodies — first-class records keyed by groupId)
{
  "<groupId>": {
    groupId,
    notebookIds: [],      // [] = Uncategorized; multi-membership supported
    body,                 // the user's note text (may be '' for fresh notes)
    color,                // matches the segments' color
    fullText,             // joined text across all segments (for indexing / display)
    keys: [...],          // every hlKey the note touches (for navigation)
    created, updated
  }
}

// vot-links
[
  {
    id, created,
    a: { type:'bible', key, bookId, chapter, verse, label, preview },
    b: { type:'bible', key, bookId, chapter, verse, label, preview }
  }
]

// vot-ann-migrated  ('1' once one-time migration of vot-highlights → vot-annotations + vot-notes has run)
// vot-highlights  (legacy — left in place after migration as a backup; safe to remove after a few release cycles)
```

### 17.3 Three kinds — visual + behavioral matrix

| Kind | Mark visual (default) | Mark visual (active) | End-of-span affordance | Tap behavior |
|---|---|---|---|---|
| **highlight** | Solid color band (`.hl-{color}`) over text | (same — always shown) | None | Action chip (Remove · Color · Note) |
| **underline** | Colored solid bottom border (`.hl-underline.hl-{color}`), no background | (same) | None | Action chip (Remove · Color · Note) |
| **note** | **Plain text** — `.hl-note:not(.is-active)` strips background, border, padding, AND text-decoration via `!important`. The text reads completely unadorned. | **Wavy underline** in the note's color — `.hl-note.is-active` sets `text-decoration-line: underline; text-decoration-style: wavy; text-decoration-thickness: 1.6px`. The wavy style is intentionally chosen to read as "annotation" and is visually distinct from highlight (solid bg) and underline (solid bottom border). | A single 📝 icon at the end of the WHOLE group (one per group, not per container) | Opens NoteSheet (read mode) directly |

The trailing icon is rendered by `applyNoteIcons()` — a global post-render walker. It strips every existing `.hl-note-icon` and re-inserts exactly one icon per group, anchored to the GLOBAL last `mark.hl-note[data-group-id]` in document order. Called from the same post-render effect that runs `applyDOMHighlights()` and `applyDOMLinks()`.

The active-state lookup is driven by `applyActiveNoteState()` (called from the post-render effect and when `noteSheetTarget` changes). It reads `window.__activeNoteGroup`, strips any prior `.is-active`, then adds `.is-active` to every `mark.hl-note[data-group-id="…"]` and `.hl-note-icon[data-group-id="…"]` matching the open note. Multi-paragraph notes light up across all containers simultaneously.

**Why wavy and not tint+ribbon (the original design)?** First feedback round: tint + ribbon on every paragraph of a multi-paragraph note read as cluttered and didn't fit the app aesthetic (gold/cream/dark literary feel). Wavy underline is a single, restrained signal that universally reads as "annotation" and sits visually parallel to the existing solid-underline kind without being mistaken for it. The per-color rules use `!important` because the `text-decoration` shorthand expansion in the base `.hl-note.is-active` rule sets `text-decoration-color: currentColor`, which would otherwise win the cascade despite the more-specific `.hl-note.is-active.hl-{color}` selector.

**One icon, not N.** The end-of-span 📝 icon must appear EXACTLY ONCE per note group, no matter how many paragraphs/verses the note spans. Per-container emission (the original design) put one icon in each touching container, which read as multiple separate notes. The fix: HighlightableText and applyDOMHighlights no longer emit any icons; `applyNoteIcons()` does it globally after every render.

**Icon color follows note color.** `applyNoteIcons()` parses the `hl-{color}` class off the last segment's mark and copies it onto the icon span. CSS rules `.hl-note-icon.hl-{color} svg { stroke: <hex>; }` set the stroke per color — except for `hl-yellow`, which has NO override so it falls back to the default `var(--gold)`.

### 17.4 Two rendering strategies

| Strategy | Used by | How |
|---|---|---|
| **HighlightableText (React)** | `BibleChapterView` (Bible verses), `ChapterView` (Matthew study) — anywhere the text is a single plain string | Component takes `{text, hlKey, hlTick}`, splits into segments using stored `start/end` offsets, renders one `<mark class="hl-mark hl-{kind} hl-{color}">` per segment + a trailing `.hl-note-icon` after note last-segments |
| **DOM-based overlay** | `LetterView` (mixed segment children), `WtlbEntryView` (paragraphs with inline patterns) | Container gets `data-hl-key={key}` + `data-hl-dom={true}`. After React renders, `applyDOMHighlights()` walks `[data-hl-dom]` containers, computes char offsets via `TreeWalker`, splits text nodes, wraps in `<mark class="hl-mark hl-dom hl-{kind?} hl-{color}">` and emits a trailing `.hl-note-icon` after note last-segments |

The DOM overlay re-runs on every `hlTick` change. Existing `mark.hl-dom` AND `.hl-note-icon` elements are stripped before re-applying.

For **multi-container** annotations (one groupId, segments in different containers), each container renders its own first-segment ribbon and last-segment 📝 icon. Tap any icon or any segment → opens the same shared note (groupId routing). Removal always operates on the whole group via `AnnotationStore.removeGroup(groupId)` + `NoteStore.remove(groupId)`.

### 17.5 Per-view integration map

| View | Container | hlKey format |
|---|---|---|
| BibleChapterView | `<HighlightableText>` per verse | `bible:{bookId}:{chapter}:{verse}` |
| ChapterView (Matthew) | `<HighlightableText>` per verse | `study:matthew-{chapter}:{verse}` |
| LetterView blocks | `<p data-hl-key="letter:{id}:{bi}" data-hl-dom>` | `letter:{letterId}:{blockIndex}` |
| WtlbEntryView paragraphs | `<p data-hl-key="wtlb:{id}:{pi}" data-hl-dom>` | `wtlb:{entryId}:{paragraphIndex}` |

### 17.6 Tap routing (in SelectionToolbar's pointer lifecycle)

On `pointerup` (collapsed selection — i.e. a tap, not a drag-select):
1. If target is `.hl-note-icon` → call `window.__openNote(groupId)` (read mode).
2. If target is inside `mark.hl-mark[data-kind="note"]` → call `window.__openNote(groupId)` (read mode).
3. If target is inside any other `mark.hl-mark` → call `window.__showAnnChip(x, y, hlKey, groupId)` (action chip).
4. Otherwise → `computeAndShow()` for normal selection toolbar.

Same routing applies to `contextmenu` (Android long-press / right-click).

### 17.7 SelectionToolbar UX (top-of-selection, NEW selections)

```
┌─────────────────────────────────────────┐
│ [A] [A̲] │ ⓞ ⓞ ⓞ ⓞ ⓞ ⓞ ✕            >  │   ← style + colors (scrollable)
│ ─────────────────────────────────────── │
│ [📝]  [🔗]  [📋]  [↗]  [🔍]               │   ← actions
│ NOTE  LINK  COPY SHARE SEARCH            │
└─────────────────────────────────────────┘
```

- **Style toggle**: "A" highlight, "A̲" underline.
- **Color circles**: 10 saturated colors. Tap → creates a new annotation of `kind=activeStyle` (highlight/underline) with that color, removing any overlapping groups first.
- **Note button**: bypasses style; either converts an existing covering group to `kind:'note'` or creates a new note-kind annotation. Always opens NoteSheet edit mode after.

### 17.8 Action handlers

- **Note** (`handleNote`): finds any covering group; converts it OR creates a fresh note-kind group. Builds/refreshes the `NoteStore` record from the segments. Opens NoteSheet with `startInEditMode=true`.
- **Link** / **Copy** / **Share** / **Search**: unchanged from the previous design.
- **Action chip → Remove**: in-chip confirm step → `AnnotationStore.removeGroup(groupId)` + `NoteStore.remove(groupId)`.
- **Action chip → Color**: swaps to color row; tap a color → `AnnotationStore.recolorGroup(groupId, c)` + `NoteStore.update(groupId, { color: c })` (note color stays in sync).
- **Action chip → Note**: `AnnotationStore.convertGroup(groupId, 'note')` + `NoteStore.set(groupId, …)` + opens NoteSheet edit mode.

### 17.7b LinkPicker — full navigation picker

The picker is a full-height bottom sheet that handles ALL nav targets across the app, modeled after the LDS Gospel Library "Link" screen.

**Components near `bookCategory()`:**

- **`buildNavIndex()`** — lazily builds (and caches on `window.__NAV_INDEX`) a flat list of every navigable target across the app. Total ~1969 items across:
  - Bible book chapters (every book × chapter combo, ~1189 entries)
  - Volume One–Seven letters (each `LETTERS_V*` array)
  - Letters from Timothy / to the Flock / Lord's Rebuke
  - Words To Live By Part One / Part Two entries
  - The Blessed sections, Holy Days entries
  - Matthew Study Bible chapters
  - Each item has: `kind`, `label`, `category`

- **`refToNavItem(ref, whole)`** and **`contentDocToNavItem(doc)`** — what a tap on a search result becomes: a place typed by its name (a verse, a range, a chapter, a letter), or a document of the index.
- **`navItemToEndpoint(item)`** — converts a nav-index item into a link-store endpoint object.
- **`navItemPreview(item)`** — fetches verse text for Bible/study chapter previews.

**Its search is Search's own** (18.13): "Eph 6:5", "v2 l5", "love chapter" and a line from the middle of a letter all answer as on the Search page, in the same cards.

**`RecentNavStore`** — localStorage-backed `vot-recent-nav`. Caps at 30 entries, dedupes by kind+id, sorted newest-first. The picker shows the top 20 in its "Recent" section when the search input is empty.

**LinkPicker refinement flow:**
1. User picks a target from search results, Browse or Recent → `createLinkTo(item, place)`; `place` is the words the search found it by (`utils/found-place.js`)
2. If target is a Bible/study chapter without a specific verse → opens `VersePickerScreen` (tap verse to select, tap again to extend range)
3. If target is a letter/WTLB/Blessed/Holy Days entry → opens `LetterExcerptPickerScreen` (renders entry body as plain text blocks; opens at `place` with its sentence chosen, `utils/excerpt-choice.js`; the user links it, or selects other words). LinkPicker stays mounted under both screens (`covered`), so Back finds the results as they were
4. On confirm, `persistLink()` creates a `LinkStore` entry with both endpoints and deduplicates

### 17.7c Highlight color palette

```
yellow → #ffd700  (the OG highlighter)
green  → #76ff03  (lime/highlighter green)
pink   → #ff4081  (hot pink)
red    → #f44336  (classic red)
orange → #ff9100  (bright orange)
blue   → #2196f3  (vivid blue)
purple → #ba68c8  (vivid purple)
teal   → #00bcd4  (was previously called 'cyan')
brown  → #8d6e63  (subtle, low-emphasis)
gray   → #9e9e9e  (subtle, low-emphasis)
```

**Back-compat:** The old palette used `'cyan'` (value `#4dd0e1`). Old saved highlights with `color: 'cyan'` still render — `.hl-cyan` and `.hl-underline.hl-cyan` rules are kept as compat shims (rendering the new teal value).

### 17.7d Dragging a selection's end (`ui/sheets/selection-drag.js`)

The browser draws the handles and moves the end; this file keeps the end in the reading column and rolls the column gently (60 to 320 px/s) while the end is held at its top or bottom edge. What the page hears, and may do, differs:

| | a mouse | Chrome on Android | an iPhone or iPad |
|---|---|---|---|
| the finger or pointer | `pointermove` | nothing until the `contextmenu` at the lift | nothing at all, the lift neither |
| may the page set the end meanwhile | yes | no: it ends the browser's drag | yes: each move starts from the selection as it stands |
| which end moves | the focus | the focus (dragging the start turns the selection round) | either: anchor and focus are the first and the last end (`draggedEnd`) |
| over the top bar | the end goes to the top line that shows | the column reaches up under the bar for as long (`reach`, `--sel-under`), so there are words under the finger | the end goes to the top line that shows |
| the browser's own scroll | undone | undone if it is a leap | undone, and read: its size says where the finger is (`fingerFrom`), its silence that it has lifted |

Firefox on Android is in no column: its handles are a part of the page to it, and it finds the words and scrolls by itself. The controller only marks the drag and ends it `NO_MENU_LEASE_MS` after the end last moved (no lift is told). It sends `contextmenu` BEFORE it chooses the held word: cancelled, it chooses none, and words the page chooses, or a focus that moves, cost the handles. So the toolbar leaves that event alone there, and the sheet leaves the focus (162, 2026-12-27).

Two traps, both Safari's: a point on an absolutely placed pseudo-element of an INLINE box counts as a point of the whole paragraph, so a mark in the running text has its tap area in a child element (`.fn-tap`), never in `::after`; and a caret at the end of a wrapped line has no box (`caretBox` takes the letter beside it).

`npm run e2e:select` drags a handle as an iPhone does (`tools/select-driver.mjs`), in Chrome or, with `SELECT_WEBKIT`, in Safari's engine.

### 17.7e Selection-toolbar lifecycle

The toolbar uses a `dragRef` + `pointerdown`/`pointerup`/`touchend`/`contextmenu`/`selectionchange` lifecycle (rewritten in the cp1 sweep, 2026-09-26):
- `pointerdown` → `dragRef.current = true`, hide the toolbar, and drop a raise still pending from the previous lift.
- `pointerup` / `touchend` → 150 ms later, raise once the selection's own scroller is still (`STILL_MS` 100 ms without a scroll event from it, capped at 1.5 s): a finger scroll ends in a fling, and a toolbar raised mid-fling rode the text off the screen.
- `contextmenu` (Android long-press and handle-drag stop, desktop right-click) → raise now and suppress the native menu, when either end of the selection is in a reading block.
- `selectionchange`: collapsed → hide (after 150 ms, so a tap on the toolbar can land). Changed under a RAISED toolbar (a handle drag, Shift+arrows) → `.is-adjusting` fades it out of the way and it re-raises `SETTLE_MS` (350 ms) after the selection settles; the raised selection's own late `selectionchange` (a long-press dispatches `contextmenu` first) is not a change. Pointer up and no toolbar → debounce-raise.
- `copy` (Ctrl+C, the Android WebView / Chrome menu, the iOS callout) → the Copy button's text, below.

Result: the toolbar appears once the selection and the page have settled, never over the lines a handle is being dragged into, and never riding a fling.

**Copy / Share text (cp1, `utils/passage-copy.js`).** `passageCopy(range)` is the one serializer: a verse per line with its gutter number and a space ("37 On the last day"; a single verse is numbered only when its number was selected), a letter's paragraphs a blank line apart, a poem's lines (`<div>` or WTLB `<br>`) a line apart, `ANNOTATION_CHROME` and headings left out, then the reference line (`passageReference`: "John 7:37-39 (NKJV)" with the translation Settings shows, Matthew's `matthew-plain` included; "Matthew 5:3-5 (Study Bible)" for the study's own corrected text, which Settings does not change; "The Wide Path (Volume Two)"; the journal none, and its copy is left to the browser). It is ALWAYS there for reading text: the note card, a letter's footnote list and the Answers Ten Commandments sheet declare theirs (`data-copy-ref`, "(NKJV)" unless the reference names its own), and a reading page declares its own name for words outside its verse blocks (`data-copy-key` on the chapter body / letter page: a heading copies as "John 7 (NKJV)"; on a letter's note in the Matthew study: its words copy as that letter's). **The link (cp2, `utils/site-link.js`)**: under the reference, a copy of the Volumes of Truth carries its address on thevolumesoftruth.com, a MediaWiki that names each letter's page by the letter's title, so no list of links ships. The address is the title (`SITE_ALIASES` for the three the site spells differently), a compilation entry's section on its one page (Words To Live By Part One / Two, The Blessed; `wikiAnchor` writes MediaWiki 1.32's legacy ids, "Come.2C_Love_Awaits_You"; a Holy Days entry taken from WTLB goes to its section there), a Letter Study's page, or the Matthew Study Bible's page (a `HUB_PAGES` page with its PDF, so no quote). Then, for a link at the words themselves (Settings › Sharing, one switch for Share and one for Copy; `linkAtWords()` in `utils/share-ending.js`), the words as a text fragment (`#:~:text=first four words,last four words`, from the first and last lines; a line never crosses a paragraph, poem line, footnote bubble or verse number, a word the selection cuts is dropped, and a line of marks alone is skipped): Chrome, Edge, Safari and Firefox open on the passage and highlight it, and words not found open the page (or section) as a plain link would. An Answers passage names and links the letter its "~ [From …]" line credits (`answers-contents.js` `passageSource`; the source line, dividers and headings are never quoted); words across passages name the topic and link its answersonlygodcangive.com page. The Bible has no page there: verses keep their reference alone. `tools/site-pages.json` (from `tools/fetch-site-pages.py`) is the site's page list and compilation anchors; `site-link.test.js` resolves every letter, preface, entry, study and Answers source line against it, so a title the site lacks fails the build. By default a copy's link names the letter alone (a compilation entry, its section), and Share sends the same words and reference (verse numbers too) with the app's link at the words (Corbin 2026-12-29: "the shared to person gets the app and the highlighted portion", "copy pasting should still simply point to TVOT proper"). The app's link (`utils/passage-link.js`) names the first block (`?p=`), the words picked by where they begin, how many letters they have and what those add up to (`&r=4-18-swiz`: found again in a text corrected since, and not lit where they are others by now), the last block of several (`&e=`) and the Bible they were picked in when it is not the NKJV (`&t=bsb`): the chapter opens in that Bible for the visit, and the words stay lit until a tap (`landing-mark.js` `keepLanding`; a line down the margin where the browser has no CSS highlights). For a passage with both, a tap on Share opens a row above the actions (Corbin 2026-12-27: "they pop up when you tap share"; until then a hold did): [Website link] [App link], the one Settings › Sharing names first, [With title and date] and [Cancel]; the row sits above the actions, so a lifting finger never lands on a choice. With nothing to choose the tap shares. In the Android app Share (a passage's, a note's) opens the phone's own share sheet (sh1: the WebView has no `navigator.share`, so `utils/copy-share.js` asks `PlatformBridge.shareText` first, which is `AppInterface.shareText`, an `ACTION_SEND` chooser); a text it refuses (empty, or over `AppInterface.MAX_SHARE_CHARS`, 100,000 characters) is copied instead, as on a browser with no share sheet. **Share as a card (AOGCG O6, `ui/sheets/AnswersCardSheet.jsx`).** On a passage of an Answers topic the toolbar adds a Share as a card row (the Answer of the day has a share button too): the passage verbatim (80 words at most by the daily pool's count; a longer one is refused with "Choose a shorter passage", never cut), its citation and date (`answers-extras.js`: the source line that closes the passage and the header that dates it, as a search hit names them) and answersonlygodcangive.com, drawn on a 1080 x 1350 canvas in the reader's serif in one of three themes (Parchment, Ink, Night). `copy-share.js shareCanvasImage` sends the PNG: in the Android app through `PlatformBridge.shareImage` (`AppInterface.shareImage`, base64, at most `MAX_SHARE_IMAGE_CHARS`; `MainActivity.launchImageShareSheet` writes it to `cache/shared/answer-card.png` and offers it through the non-exported `FileProvider` of `res/xml/share_paths.xml`, read access granted for that one share), on the web through `navigator.share({ files })` where the browser can share files, and otherwise as a download (`saveToFile`, the app's one download path). Nothing is fetched and nothing leaves the device unless the reader shares it. The top bar's ⋯ menu (`MoreMenu.jsx`) opens with **Copy website link** on a reading page the site has: `pageSiteLink()` reads the page's own `data-copy-key` (never a swipe preview's) when the menu opens and copies that page's address, no quote (an Answers topic's answersonlygodcangive.com page); a refused clipboard shows it in `CopyFallbackSheet` (`what="link"`). All of it is built from data in the app, so Copy, Share and Copy website link work offline; only opening a website link needs a connection (the app link opens the installed APK, which claims `votreader.github.io`). Every multi-block action (highlight, note, remove, copy) reaches only `readingBlocksIn(range)`: never an annotation icon's key and never the inert `.pager-peek` clones a select-all also spans.

### 17.7e Every page's own address (`utils/page-names.js`, `hooks/use-page-address.js`)

`votreader.github.io/app/the-wide-path#3`, `…/john-3#16`, `…/more-than-a-man-ch2#2-ot-2` (the card of a prophecy), `…/settings`. Corbin, 12-29: "I want all pages to have their own URL, short URL, like TVOT proper does, and also studies and where you're actually at on that study".

- **The names** are one table, both ways: a reading page has the name its links have (`passage-link.js`), every other page one of its own. One name without a `/`, because every file of the app is asked for beside `index.html`. Two letters have the name of a book and of a study, so those are `book-of-revelation` and `grace-and-the-law-study`. Nothing of the reader's own is in a name: an entry is `journal`, a search `search`.
- **Written** when he comes to a page, into the entry `use-history-sync.js` made. The place on it is written only when he turns to the browser (the page's `blur`), because Chrome's history lists every address a page ever had; it goes again when its passage has left the screen. A link that carried words, a song or a plan keeps its address while he is at them.
- **Opened**: `index.html`'s head reads the name (`__votAsk`), and it is asked for as a link is. On the website a first visit gets the small file at that name (`tools/link-pages.mjs`: every page has one, `404.html` takes the rest) and after that the worker answers with the app, with no signal too.
- **Loaded again** it is the page its address names, also where another window has moved the place the app comes back to. The app's own reloads that must not come back leave the address first (`leaveAddress`: a page that keeps failing, a library put in or cleared). Not asked while a library the browser threw away is being put back.
- **Never** in the phone app, while the tour shows its pages, nor on a local server without the worker. **Cloudflare's beacon hears of a visit and of no page**: `index.html`'s last script gives it the app's own address for the moment it runs, and takes away what would send again at the end; a page the app goes on to hears only the site (`<meta name="referrer">`), and where a reader came from who came by a link is what its small file heard (`vot-from`). `tools/e2e-addresses.mjs` walks all of it.

### 17.7f Google's search bar (`ui/sheets/google-bar.js`)

Google's own Chrome on Android lays a bar ("Touch to Search", 70 px at every width and text size) over the foot of the page after a hold and after a handle's lift. The page is told nothing of it (no event, no measure changes; Chrome 158 and 159, 2026-12-26), so it is inferred, from `navigator.userAgentData` and from the `contextmenu` that ends a hold or a drag with 1 to 1000 characters chosen.

- **Room** (the setting `googleBar`, on when unset): made in that `contextmenu`, before the sheet rises. `--google-sheet` is more foot on the selection sheet alone, as a transparent bottom border, so its rows never scroll under the bar; it lies over all the rest. Words that raise no sheet (a footnote's card, a heading) and a window where the sheet stands by its words use `--google-bar` instead, a part of `--dock-sys`: card, player, tab bar and bottom sheets all go up. Never both. Taken back when a finger that came down since scrolls the page, when the words are let go, and at a tap in the room itself (a touch on the bar never reaches the page, so there is none).
- **Off**: Chrome has no bar for words in editable text. While words are chosen the column is `-webkit-user-modify: read-write` with `inputmode="none"`, every `beforeinput` is refused, and it holds the focus for 300 ms before the sheet has it. The file's header says what else was tried and failed.
- **Chrome widens the held word itself** ("born" to "born again", about 0.3 s after the hold) for a reader who once pressed its "Include". `selection-drag.js` takes the first change after a hold for that (`fresh`): the sheet and the page stay.

### 17.9 CSS classes

```css
/* Highlights */
.hl-mark              /* base mark wrapper */
.hl-blue/purple/red/orange/green/cyan    /* solid fills */
body.light .hl-blue/...                   /* light-mode variants */
.hl-underline         /* removes background, applies text-decoration: underline */
.hl-underline.hl-blue { text-decoration-color: #4fc3f7; }   /* per-color */

/* Selection toolbar */
.sel-toolbar          /* container */
.sel-toolbar-row      /* horizontal flex row */
.sel-style-btn        /* "A" buttons (.active when current style) */
.sel-style-btn-underline   /* underlined "A" variant */
.sel-toolbar-divider  /* vertical 1px separator */
.sel-toolbar-colors   /* color row (overflow-x: auto) */
.sel-color-btn        /* circles (.active when current selection matches) */
.sel-color-underline  /* shows as ring instead of fill */
.sel-color-clear      /* ✕ remove button */
.sel-toolbar-actions  /* 5-column grid for action buttons */
.sel-action-btn       /* one action button */

/* Link icon next to verse */
.verse-link-icon      /* the small chain icon */
.inline-link-icon     /* 13×13 chain SVG, gold tint — injected by applyDOMLinks */

/* Link sidebar */
.link-sidebar-overlay /* dim backdrop */
.link-sidebar         /* right-side panel */
.link-sidebar-header  /* close X + title row */
.link-sidebar-date    /* date row */
.link-sidebar-body    /* card list */
.link-card            /* one card */
.link-card-header     /* ref + chain icon row */
.link-card-ref        /* reference label */
.link-card-chain      /* chain icon SVG */
.link-card-cat        /* category subtitle */
.link-card-preview    /* verse text */
.link-card-remove     /* "Remove link" */

/* Link picker bottom sheet */
.link-picker-overlay  /* backdrop */
.link-picker-sheet    /* sheet */
.link-picker-input    /* ref input */
.link-picker-suggestions  /* dropdown */
.link-picker-btn      /* "Create Link" CTA */

/* Note kind — distinct from highlight/underline */
.hl-note                            /* base */
.hl-note:not(.is-active)            /* strips bg, border, padding, decoration via !important */
.hl-note.is-active                  /* wavy underline — applied to ALL segments of the open note's group */
.hl-note.is-active.hl-{color}       /* per-color text-decoration-color (!important) */
.hl-note-icon                       /* 14px 📝 SVG; tappable; one per group (added by applyNoteIcons) */
.hl-note-icon.is-active             /* brightens while the parent note is open */
.hl-note-icon-badge::after          /* small gold count badge for multi-note merge */

/* Annotation action chip (replaces hl-remove-menu) */
.ann-chip                  /* container — appears on tap */
.ann-chip-btn              /* main 3-button row (Remove · Color · Note) */
.ann-chip-confirm          /* inline confirm strip in place */
.ann-chip-confirm-q        /* "Remove this highlight?" question */
.ann-chip-confirm-cancel
.ann-chip-confirm-yes
.ann-chip-colors           /* color-picker mode: 10 circles + back arrow */
.ann-chip-color-btn[data-color="…"]   /* one circle */
.ann-chip-back             /* "‹" back to main mode */

/* Note sheet */
.note-sheet-overlay
.note-sheet
.note-sheet-header         /* color dot + title + ⋯ menu button */
.note-sheet-color-dot
.note-sheet-title
.note-sheet-menu-btn       /* the ⋯ button */
.note-sheet-anchor         /* italic quote of the anchored text */
.note-sheet-body           /* read-mode body display */
.note-sheet-empty          /* "No note text yet…" placeholder */
.note-sheet-textarea       /* edit-mode input */
.note-sheet-footer         /* Cancel/Save in edit mode; Edit in read mode */
.note-sheet-save
.note-sheet-secondary
.note-sheet-menu           /* dropdown panel under the header */
.note-sheet-menu-item      /* one menu button */
.note-sheet-menu-item.danger     /* Delete note */
.note-sheet-menu-colors    /* color sub-panel inside ⋯ menu */
```

### 17.13 Library, Notes index, Notebooks, Multi-note popover

**Library** is a top-level destination, accessible from the home screen as the 6th nav tile (between Studies and Settings). It hosts four sub-spaces; Notes is active, Bookmarks landed too.

`HomeScreen.ITEMS_BY_ID.library` and `DEFAULT_ORDER` were extended; `App.handleSelect` routes `id === 'library'` → `goLibrary()` which sets `screen='library'` (with `setNavOrigin` so the back arrow returns to wherever the user came from — usually home).

**NotesIndexScreen** lives at `screen='notes-index'` and is the user's primary review surface. Includes:
- A header with "My Notes" title and a count.
- A pill-style search input that matches against note body, anchored quote, AND source label (substring, case-insensitive).
- Filter chips: All · Uncategorized · one chip per notebook. Tap to focus; All resets.
- A sort menu popover anchored under the "Sort: Recent ▾" button: Recent · Source · Color.
- A list of `NoteRow`s with: color swatch · source label (Cinzel gold) · relative date · 2-line body preview · 1-line italic anchored quote · subtle Cinzel notebook chips (first 2 + `+N` overflow).
- Empty states: "No Notes Yet" with a hint pointing the user to long-press text in any chapter, OR "No Matches" when filter/search excludes everything.

Tapping a row navigates to the source chapter via `navigateToLink(…)` and stashes the groupId for the destination to consume; `use-dom-annotation-sync` takes it and opens the NoteSheet on arrival, once the marks have rendered. **`window.__pendingOpenNote` is STALE (corrected 07-31)** — the stash is a `utils/nav-handoff.js` slot named `pendingOpenNote`, alongside `notesReturnCtx` / `pendingHighlight` / `pendingScrollHlKey` / `pendingSearchQuery`; the ad-hoc `window.__*` globals were consolidated into that one registry (its module header documents every slot's writer/reader/clearer — read it before adding one).

**Per-segment row taps (07-30).** A note can span several chapters, and the row used to be one tap target that navigated to the first key only. `noteSourceSegments(note)` (in `utils/note-source.js`) now returns one `{label, nav}` per chapter group, and `NoteRow` renders each as its own tap target. Both it and `noteSourceLabel` are built on the same `_chapterGroups()` grouping, so **a row's label and its tap targets can never drift apart**. Each segment's `nav` carries `verse` and, when the group spans more than one verse, **`verseEnd`** — so arriving flashes the whole range rather than the first verse.

**NotebookStore** is a list-based store on `vot-notebooks` (`{ list: [{ id, name, sortIndex, created, updated }] }`). Notebooks have NO color (kept simple per user direction); the color belongs to the note. CRUD: `add(name)`, `rename(id, name)`, `remove(id)` (cascades via `NoteStore.pruneNotebook(id)`), `list()`, `get(id)`.

**`NoteStore.toggleNotebook(groupId, notebookId)`** flips a notebook's membership on a note. **Multi-membership is supported** — a note can live in 0, 1, or many notebooks. The `notebookIds: []` array on each note record is the source of truth.

**Source label generation** is handled by `noteSourceLabel(note)` and `noteSourceNav(note)` near `bookCategory()`:
- Bible/study keys (`bible:proverbs:2:1` etc.) → "Proverbs 2:1-3" via `_verseRangeLabel` which compresses sorted verse numbers into ranges with commas.
- Letter/WTLB/Blessed/Holy-Days keys → letter title via `findEntryContext()`.

**Multi-note overlap support**:
- `applyHighlight` (highlight/underline create path) still removes overlapping groups (recolor semantics).
- `handleNote` (note-create path): only converts an OVERLAPPING NON-NOTE group (highlight/underline → note). When the overlap is itself a note, it creates a NEW stacked note alongside.
- `applyNoteIcons` MERGES icons that share an insertion point. When multiple groups share an anchor it renders a single `.hl-note-icon.hl-note-icon-badge` with `data-count="N"` and `data-group-ids="g1,g2,…"`. The CSS `.hl-note-icon-badge::after` adds a small gold count badge.
- `MultiNotePopover` (the app's sheet, ActionSheet) lists each note: color dot, body preview, relative date, notebook names. Tap a row → opens that note's sheet.
- Tap routing in SelectionToolbar:
  - Tap on a `.hl-note-icon` reads `data-group-ids`. >1 → call `__showMultiNote(groupIds, x, y)`. 1 → `__openNote(groupId)`.
  - Tap on a `mark.hl-note` queries `document.elementsFromPoint(x, y)` to find ALL note marks at the tap point. >1 distinct groupIds → popover. Otherwise direct open.

### 17.14 Overlap rendering — sweep-line refactor

`HighlightableText` (Bible verses + Matthew study) supports overlapping annotations of ANY kind (highlight, underline, note can stack in any combination) via **sweep-line segmentation**:

1. Collect every annotation's clamped `start`/`end` plus `0` and `text.length` into a sorted boundary list.
2. Each adjacent pair of boundaries defines a SEGMENT in which the set of active annotations is constant.
3. For each segment, render a chain of NESTED `<mark>` elements — one per active annotation. Order: outermost = earliest start (id tiebreak); innermost = latest start. CSS cascade then does the right thing: a highlight's background paints first, an underline's solid bottom border paints over it, and a note's wavy underline paints on top of both.

Multiple `<mark>` elements may now exist for a single annotation (one per segment the annotation spans). `applyNoteIcons` keys by `data-group-id` and keeps the LAST mark per group in document order — so each group still emits exactly ONE icon (at the rightmost segment that contains it).

`first-segment` and `last-segment` classes are now computed against the segment index, not the annotation index.

**applyHighlight relaxation**: the recolor flow used to remove ANY overlapping group when a new highlight/underline was created. It now removes only EXACT-RANGE matches. This preserves the "select same text, pick new color → recolor" UX, while allowing partial overlaps to STACK. A user can layer:
- Big yellow highlight on a verse (0–30)
- A red highlight on words 5–10 inside that verse
- A blue underline on word 12–14
- A green note on words 6–8

All four coexist.

**Icon merge by character offset**: `applyNoteIcons` merge key is `hlKey + ':' + charEnd` (where `charEnd` comes from `Range.toString().length` after `setEndAfter(mark)`). When two notes end at the same character position — even if their last marks are NESTED in different DOM levels — they share one icon with a `data-count="N"` badge.

### 17.15 Word-boundary snap + icon-wrap fix

**Problem 1**: When a user's selection ended mid-word, the icon insertion sat BEFORE the wrap-point space, causing the line to break between the noted text and the icon.

**Problem 2**: Even after fixing the icon position, the mark element ending mid-word caused mid-word line breaks because adjacent inline elements form a soft-wrap opportunity at the element boundary.

**Fix 1 (icon insertion)** in `applyNoteIcons` — when the icon's insertion point is `beforeNode` and the preceding text ends with a regular space, MOVE that space from the preceding text to the leading edge of the tail. The wrap point now sits AFTER the icon.

```js
const prev = ip.node.previousSibling;
if (prev && prev.nodeType === 3 && / $/.test(prev.nodeValue)) {
  prev.nodeValue = prev.nodeValue.replace(/ $/, '');
  ip.node.nodeValue = ' ' + ip.node.nodeValue;
}
```

**Fix 2 (word-boundary snap at the data layer)** — `snapRangeToWords(text, start, end)` expands a selection range outward until both endpoints land on word boundaries. Applied at every annotation creation site, through `chosenWords` (`ui/sheets/selection-word.js`), which keeps a whole sentence's close with it: the period, and the quotation mark or bracket beside it when the opening one is chosen too. Marks kept before 2026-12-23 end at the last word (its `bare`), and are matched by it. This matches the convention of every major reader app (Kindle, Apple Books, LDS Gospel Library).

```js
function snapRangeToWords(text, start, end) {
  const isWord = (c) => !!c && /[\w’'-]/.test(c);
  while (start > 0 && isWord(text[start - 1]) && isWord(text[start])) start--;
  while (end < text.length && isWord(text[end - 1]) && isWord(text[end])) end++;
  return { start, end };
}
```

### 17.16 Back-pill on Bible/Matthew + Notebook Manager

**1. Tap-through back-pill on Bible chapter destinations.** `BibleChapterView` and `ChapterView` now accept `backHint` and `onTapThroughBack` props. New `tapThroughBack()` helper in App pops the top of `fromLetterStack` (via `fromLetterRef.current` — `tabField` setters' updater functions run async) and restores state. *(Since 07-30 this is no longer a Bible/Matthew special case — the pill renders on every destination screen except History, and `tapThroughBack` now lives in `useFromLetterStack`. See "Back-pill (System 1)" at the top of this file.)*

**2. Notebook management from the Notes index.** ~~`NotebookManagerSheet`~~ **— STALE, corrected 07-31: no such component exists.** Notebook CRUD lives inline in `NotesIndexScreen` instead: the Notebooks tab's card grid carries the `+ New Notebook` inline form, and rename/delete are inline controls in the drilled-in header (see §17.17). `NotebookPickerSheet` is real and unchanged — checkbox rows toggling membership for one specific note.

### 17.17 Notes hub restructure — tabs + notebook cards + drilled view

The Notes hub is a tabbed two-screen layout:

**Notebooks tab** (default landing) shows a card grid:
- First card always: **Uncategorized** ("Default" eyebrow, dashed border).
- One card per user notebook (gold name, "Notebook" eyebrow, count).
- Last card: **+ New Notebook** (dashed, gold-dim) — tap → inline `[name input] [Cancel] [Create]` form.
- Tap any card → drills into that notebook's notes.

**Drilled-in view** *(header restructured 07-30 — the name used to share one row with the actions and got crushed at high `--font-scale`, and the hub's "My Notes" header stacked on top of it)*:
- **Two rows.** `.nb-drilled-titlerow` = `‹` back arrow + `h1.nb-drilled-title` (the notebook name) + `.nb-drilled-count`. `.nb-drilled-actions` sits on its own row below: **Share** (only when the notebook has notes) · **Rename** · **Color** · **Delete** — the last three are user-notebook-only, so Uncategorized shows Share alone. Rename mode swaps the whole action row for Save / Cancel. The hub's "My Notes" header is suppressed while drilled (`!drilledNbId`) — rendering both stacked two headers on top of each other. Action targets are **44px**, not the old 24px.
- Rename: inline text input replaces the title; Enter/blur commits, Esc cancels.
- Delete: inline confirm strip ("Notes will move to Uncategorized") → cascades.
- Sort toggle button: "Newest first ↓" / "Oldest first ↑" — single-click toggle.
- Rows: full NoteRow components.

**All Notes tab**: flat chronological list of every note. Single sort toggle: "Newest first ↓" / "Oldest first ↑".

**State machine** in `NotesIndexScreen`:
- `tab`: `'notebooks' | 'all-notes'`
- `drilledNbId`: `null | 'uncategorized' | <notebookId>`
- `newNbInline`, `newNbName`: inline +New form state.
- `renaming`, `renameValue`, `confirmDeleteNb`: inline rename/delete state in drilled view.

**`NoteRow` is a top-level component** so it can be shared across the drilled view and All Notes tab.

### 17.18 Single-shot back-pill

User feedback: the "Back to My Notes" pill persisted after the user navigated to a different chapter. It should only show on the IMMEDIATE destination of the tap-through and disappear the moment the user moves on.

Fix: each entry pushed by `_navToLinkRef.current` records a **`destSnapshot`** — the expected destination, computed from the endpoint type BEFORE the state changes happen. **Seven fields since 07-30**: `{screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId}`.

Two consumers:
1. **`backHint` computation** — when the top stack entry has a `destSnapshot`, the pill renders ONLY if every snapshot field matches the current state.
2. **Prune effect** — a useEffect that pops the entry if `destSnapshot` doesn't match the current state. Keeps the stack clean.

**A page turn carries it (12-22).** Following a link and turning two pages lost the way back, so the turn now moves the top entry to the new page itself (`wayAfterTurn` in `utils/reading-list.js`; the swipe neighbour is drawn with it, `ui/pager/beside.js`). What the feedback above asked for still holds: on a turned page the row stands at the head and goes up with the page (`turned`, `.back-hint-row.at-head`), pinned only on the page the link opened; more than `WAY_KEPT` (20) turns on, it stays behind; and any other way out (an index, Home, a picked chapter) prunes it as before.

**The ‹ of every reading page goes the same way (12-23).** `_navBack` in `ui/screen-routes.jsx` is the one rule, in the order the phone's Back keeps: the search results; the live entry (the arrow pops it, as the pill does); Home, for a page Surprise me picked. With none of them it is null and the page goes up to its own contents, where the line over its title always leads (`onHome`, `HeroPlace`). It used to climb to the contents whatever had opened the page.

Legacy push paths (like `openInAppLetter` used by letter→letter footnote tap-throughs) don't set `destSnapshot`, so they keep the existing multi-level back behavior — only paths that opt in get single-shot semantics.

**Two corrections landed 07-30, both worth knowing before touching `_destMatches`:**

- **The nullish test is `!= null`, not `=== undefined`.** Push paths explicitly null out the fields they don't constrain, so a strict-undefined check treated an explicit `null` as a real constraint, compared it against live state, failed, and **silently pruned the pill in the primary cross-screen flow** (Notes index → Bible/Study → the expected "Back to My Notes"). Both `null` and `undefined` must mean "don't care" — which also covers old persisted tabs deserializing without `journalEntryId` at all.
- **The journal branch's snapshot used to contradict itself**, so a notes→journal pill was pruned on the very frame it arrived. Fixed alongside adding `journalEntryId` as the 7th field.

**`silent: true`** (History's push flag) is separate from `destSnapshot` and does NOT prune anything: it suppresses the pill while leaving the entry a live back target. See "Back-pill (System 1)" at the top of this file for the `backHint`/`backActive` split it forced.

### 17.11b Default-vs-active note rendering

Three rounds of feedback shaped the final note rendering:

**Round 1**: Notes always showed faint tint + ribbon → too busy, didn't fit the app aesthetic.
**Round 2**: Default plain text + tint-on-active was OK, but the active-state still looked too much like a faint highlight. User asked for active-state to be visually distinct from BOTH highlight and underline. Also: a multi-paragraph note was rendering one trailing icon per container.

**Final rendering rules**:
- **Inactive**: `.hl-note:not(.is-active)` strips background, border-left, padding-left, AND text-decoration with `!important`. Text reads completely plain.
- **Active**: `.hl-note.is-active` applies a wavy underline.
- **One icon per group**: `applyNoteIcons()` is a post-render DOM walker (now exported from `src/renderer/annotation-engine.jsx`).
- **Sheet stacking**: NoteSheet returns a single `<div class="note-sheet-overlay">` whose CHILD is `<div class="note-sheet">`. The overlay's flex layout (align-items: flex-end) positions the sheet, and the sheet's `e.stopPropagation()` prevents the overlay's click-to-close from firing through it.

---

## Section 18 — Architectural refactor (COLLECTIONS, CachedStore, NavButtons, boundaryConfig, etc.)

Major code-quality pass on 2026-05-09: eliminated ~200 lines of duplicate branching, extracted shared patterns, unified scripture reference parsing, fixed a UX bug in history cards.

### 18.1 COLLECTIONS registry (`src/data/scripture-resolution.js`)

Single source of truth for all 15 content collections. Replaces 150+ duplicate if/else/switch branches scattered across navigation, back-routing, search, last-read tracking, and data loading.

```js
const COLLECTIONS = [
  { volKey: 'one', cardId: 'volume-one', readKey: 'volume-one', globalName: 'LETTERS_V1',
    prefaceGlobal: 'LETTERS_V1_PREFACE', letterScreen: 'vot-one-letter',
    indexScreen: 'vot-one-index', label: 'Volume One', registryLabel: 'Volume One',
    searchVolId: 'v1', kind: 'letter', surpriseType: 'vot-one' },
  // ... 14 more entries (all volumes, Timothy, Flock, Rebuke, WTLB 1/2, Blessed, Holy Days, Answers)
];
```

**Answers Only God Can Give (row added 2026-09-22).** `volKey: 'answers'`, `kind: 'wtlb'` (its topics are Format B and render in WtlbEntryView, so highlights/bookmarks/links reuse the WTLB paths; `answers-shelves.test.js` pins that no topic id collides with a WTLB/Blessed/Holy Days id, since `wtlb:<id>:<n>` is a shared highlight namespace), `cardId: null` (no Library/Volumes tile, so achievements' public-letter total and the audio library ignore it), `surpriseType: null`, not in `READING_CHAIN` (the reading order puts it last by name, 18.17). Its data is NOT in a corpus bundle: `src/data/answers.js` is a lazy raw file created by `utils/sync-loaders.js` (finish hook `__finishVotInit`, published as `window.__answersCorpus` / `__loadAnswersCorpus`, subscribed by `useLazyBundles`). Its `indexScreen` is `answers-home`, the landing reached from the Home card — so use-android-back and tabs.js name `answers-home` BEFORE their generic index-screen rules. The landing's two shelves live in `utils/answers-shelves.js`: the Ten Commandments (the site's own filing, `entry.group`) and nine subjects (the app's own grouping). A letter's `relatedTopics` rows resolve through `utils/answers-links.js`: the topic's own id, or one of the site's other names (`utils/answers-url-index.js`, generated with the corpus by `tools/fetch-answers.py`).

**Derived lookup maps (O(1) access):**
- `COL_BY_KEY` — volKey → collection (`COL_BY_KEY.get('three')`)
- `COL_BY_CARD` — cardId → collection (home card routing)
- `COL_BY_LETTER_SC` — letterScreen → collection (back handler)
- `COL_BY_INDEX_SC` — indexScreen → collection (back handler, history card labels)
- `COL_BY_SEARCH_ID` — searchVolId → collection (search result routing)
- `COL_BY_READ_KEY` — readKey → collection (mark-as-read system)
- `LETTER_SCREEN_SET` — Set of all letter screens (derived from COLLECTIONS)

**Helper functions:**
- `colLetters(col)` — get the letter array from window[col.globalName]
- `colPreface(col)` — get the preface entry if it exists
- `colLetterArr(col)` — safe array version of colLetters
- `goColIdx(volKey)` — navigate to a collection's index screen

**Fields per collection:**

| Field | Purpose | Example |
|---|---|---|
| `volKey` | Internal key | `'one'`, `'wtlb1'` |
| `cardId` | Home screen card id | `'volume-one'`, null for Answers |
| `readKey` | localStorage mark-as-read key | `'volume-one'`, `'wtlb-one'` |
| `globalName` | window global with letter data | `'LETTERS_V1'`, `'WTLB_ONE'` |
| `prefaceGlobal` | window global with preface entry | `'LETTERS_V1_PREFACE'` or null |
| `letterScreen` | Screen state for reading | `'vot-one-letter'`, `'wtlb-one-entry'` |
| `indexScreen` | Screen state for letter list | `'vot-one-index'` or null |
| `label` | Display label | `'Volume One'` |
| `registryLabel` | VOT_LETTER_REGISTRY label (for tap-through) | `'Volume One'` |
| `searchVolId` | Search engine volume id | `'v1'` |
| `kind` | Collection type | `'letter'`, `'wtlb'`, `'blessed'`, `'holy-days'` |
| `surpriseType` | Surprise/random button pool id | `'vot-one'` or null |

### 18.2 CachedStore factory (`src/stores/cached-store.js`)

Extracted shared localStorage cache pattern from HighlightStore, LinkStore, and RecentNavStore.

```js
function CachedStore(storageKey, defaultVal) {
  return { _cache: null, _load() {...}, _save() {...}, raw() {...} };
}
const HighlightStore = Object.assign(CachedStore('vot-highlights', {}), { get, all, add, update, remove, removeAllForKey });
const LinkStore = Object.assign(CachedStore('vot-links', []), { getForKeyPrefix, all, add, remove });
const RecentNavStore = Object.assign(CachedStore('vot-recent-nav', []), { list, add });
```

### 18.3 Scripture reference primitives

Five shared functions replace duplicate ref-parsing codepaths:

- **`_allBooks()`** — canonical accessor for book data
- **`_matthew()`** — canonical accessor for Matthew Study Bible data. Returns the MATTHEW object or null.
- **`_studies()`** — canonical accessor for Bible Studies array. Returns the array or `[]`.
- **`parseRefStr(str)`** — parses "Book Chapter:Verse-End (Tag)" into `{rawBook, chapter, verse, verseEnd, tag}`.
- **`findBook(rawName)`** — case-insensitive book-name-to-id resolver with plural tolerance ("Psalm" → "psalms"), abbreviation matching ("Eph" → "ephesians"), and id matching.

Used by: `parseScriptureRef`, `lookupVersesFromBooks`, `resolveVerseText`, `buildNavIndex`, `navItemPreview`, `findEntryContext`, `VOT_LETTER_REGISTRY`, `MATTHEW_CHAIN_ENTRY`.

**`splitCompoundRef(refStr)` (added 2026-07-30)** — THE shared splitter for compound references. `parseRefStr` handles ONE reference; a great many cites in the corpus are compounds, and before this they rendered as a single tap target that navigated to the first passage (or, for `the-blessed.js`'s `{{ref:}}` chips, to nothing at all — silent dead taps). Returns `{ref, index, parsed}[]`, where `ref` is a canonical self-contained string and `index` is the part's ordinal among the source's `;`/`,`-delimited chunks.

- Semicolon split, with **book carry-forward**: `"Daniel 9:27; 11:31; 12:11"` → 3 parts, segments 2..N inheriting `Daniel`.
- Comma expansion: `"Matthew 5:3-4, 7"` → 2 parts.
- **Chapter-qualified comma tails**: a tail inherits the book AND the chapter *unless it names its own* — `"Exodus 20:12, 21:17"` is two different chapters. Found by auditing all 23 compound cites in `matthew.js`, not guessed.
- Cross-chapter ranges (`"Revelation 21:1-22:5"`) navigate to the START.
- Dash normalization (Permanent Rule 1) runs FIRST, and is 1-char→1-char so chunk ordinals still line up with the raw string.
- Chunks that parse to nothing are dropped individually — the rest of the compound still works.

`index` is what lets a renderer rebuild the ORIGINAL string character-for-character (separators and all) while making each chunk its own tap target. **That is load-bearing, not cosmetic**: journal blocks are annotatable and highlight offsets walk that text, so a re-render that changed even one character would shift every annotation on the entry.

**`parseRefStr` was deliberately NOT changed to return an array.** Its single-object shape is a pinned contract (4 `toEqual` tests) and it is the search-ranking choke point — `nav-index.js` gives its hits a 1000-point boost. The split belongs at the callers, in ONE place, which is what `splitCompoundRef` is. Consumers: the note card (`NoteCard.jsx`, `use-go-to-ref.js`), the journal `{{ref:}}` chips. `lookupVersesFromBooks` is untouched for the same reason.

### 18.4 Consolidated navigation

- **14 `goVotXxxIdx` functions → 1 `goColIdx(volKey)`**
- **`VOL_SCREEN_MAP` (14-entry map in goToLastRead) → `COL_BY_KEY.get(volKey).letterScreen`**
- **`_volLabels` (8-entry map in HistoryEntryCard) → `COL_BY_INDEX_SC.get(entry.volumeScreen).label`**

### 18.5 Last-read state consolidation

Three separate state variables (`lastReadLetter`, `lastReadLetterV1`, `lastReadLetterMap`) consolidated into one unified `lastReadLetterMap` with backward-compatible migration from old localStorage keys.

### 18.6 sharedViewProps pattern

Common props passed to every LetterView and WtlbEntryView extracted into a reusable object:
```js
sharedViewProps = {
  onSearch, onSettings, onHistory, theme, onThemeChange, surpriseAnchor,
  onInAppLink, backHint, hlTick, onLinkOpen, onBack, markAsReadEnabled
};
// Usage: React.createElement(LetterView, Object.assign({}, sharedViewProps, { letter, volumeLabel, ... }))
```
All 17 render blocks converted. Bug fix: the bible-study-chapter LetterView was missing `onSettings` and `onHistory` props; adding sharedViewProps fixed that gap.

### 18.7 UX fix: history card titles

`HistoryEntryCard` was computing `title` (the actual letter/chapter title) but displaying `fallback` ("Letter 5" / "Chapter 12") in the card. Fixed to show `title || fallback`.

### 18.8 Refactoring summary

| Change | Lines eliminated | Risk |
|---|---|---|
| COLLECTIONS registry | ~150 (14 if-branches × ~10 code paths) | Low — derived maps + helpers |
| CachedStore factory | ~40 (duplicate _cache/_load/_save) | Low — Object.assign preserves methods |
| goColIdx consolidation | ~13 (14 functions → 1) | Low — pure setScreen wrappers |
| parseRefStr + findBook | ~50 (3 duplicate regex + book-matching blocks) | Low — shared by existing callers |
| _allBooks() dedup | ~8 (5 inline copies → 1 function) | Low — identical semantics |
| sharedViewProps | ~150 total (17 blocks × ~9 lines each) | Low — Object.assign spread |
| History title fix | 0 (bug fix) | Low — uses existing data |
| NavButtons extraction | ~240 (24 usages × ~10 lines each) | Low — pure presentational component |
| colReadNavProps + colIdxProps | ~120 (30 blocks × ~4 lines each) | Low — derived from COLLECTIONS registry |
| _goFirst/_goLast boundary maps | ~30 (29 named consts → 10-line loop) | Low — identical semantics via COLLECTIONS |
| _findLetter helper | ~8 (10 inline .find() → 1 helper) | Low — identical semantics |
| History recording loop | ~25 (13 if-else branches → 3 lines) | Low — COL_BY_LETTER_SC lookup |
| History consumption + WTLB_SCREEN_MAP removal | ~5 (6 lines → 3 + deleted map) | Low — COL_BY_INDEX_SC lookup |
| _idxNav() extraction | ~42 (14 index screens × 3 lines each) | Low — identical nav bar fragment |
| IIFE elimination (WTLB1/2, Blessed) | ~18 (3 IIFEs × 6 lines wrapping) | Low — _findLetter pre-resolves |
| _navToChapter extraction | ~12 (4 identical closures → 1) | Low — pure handler dedup |
| colLetterArr in index screens | ~4 (2 typeof safety checks) | Low — colLetterArr is equivalent |
| HD/HM IIFE simplification | ~6 (entry lookup + null guard) | Low — pre-resolved variable |
| getScrollKey COLLECTIONS dispatch | ~4 (hardcoded screen list → kind lookup) | Low — COL_BY_LETTER_SC |
| Reading-dot exclude list | ~1 (21-item array → LETTER_SCREEN_SET + 6) | Low — set + short array |
| _matthew() + _studies() helpers | ~20 (5 duplicate typeof guards → 2 helpers) | Low — identical semantics |
| typeof guard elimination (VolumesHome + Settings) | ~6 (6 typeof guards → colLetterArr()) | Low — colLetterArr has typeof safety |
| VOT_LETTER_REGISTRY typeof cleanup | ~3 (2 typeof guards → colLetterArr + _studies) | Low — identical semantics |
| buildNavIndex MATTHEW accessor | ~2 (window.MATTHEW → _matthew()) | Low — same semantics |
| Dead code: WtlbTextLine removed | ~11 lines | Low — superseded by renderTextWithScripRefs |
| CSS debris: duplicate .hl-underline rules | ~2 lines | Low — stale palette-transition leftovers |
| ErrorBoundary class component | +12 lines (new) | Low — wraps App, catches render errors |
| Inline link icons via applyDOMLinks | +60 lines (new function + CSS) | Low — replaces per-paragraph icon with per-range icon |
| Underline highlight skip-ink fix | +1 CSS line | Low — fixes descender clipping in y/g/p/q/j |

### 18.10 NavButtons component

Extracted presentational component (`src/ui/components/NavButtons.jsx`) rendering the 4-button nav cluster: settings gear, history clock, search magnifier, ThemeBtn. Used across 24 screens.

**Props:**
- `onSettings`, `onHistory`, `onSearch` — click handlers
- `theme`, `onThemeChange` — passed through to `ThemeBtn`
- `reading` (optional) — when truthy, adds `nav-history-reading` CSS class to the history button (reading-mode styling)

**Intentionally left inline (2 screens):** *(superseded 2026-07-30 — NavButtons gained a per-icon `hide` array, so these two screens now go through LibraryNav like everything else, passing `hide={['history']}` / `hide={['settings']}`.)*
- `HistoryScreen` renders settings + search + theme but NO history button
- `SettingsScreen` renders history + search + theme but NO settings button

### 18.10b LibraryNav — THE top-nav module (2026-07-30)

`ui/components/LibraryNav.jsx`. Before this, **19 hand-rolled nav implementations** across 54 routes; the back arrow was only enlarged on the ones that happened to spell the class list right. Two separate bugs came out of that, and both were structural rather than cosmetic:

1. **LetterView's `nav-volume`.** Its back button carried `nav-volume` alongside `nav-back-icon`. `.nav-volume` sat AFTER `.nav-back-icon` at equal specificity — in the main block AND again in the px chrome-pin block at the end of app.css — so it **lost the cascade** and shrank the arrow to 11.52px on 13 screens. `.nav-volume` is **deleted**, with a tombstone comment at app.css:549. Do not reintroduce it.
2. **`_idxNav` never adopted the icon back at all.** The 2026-07-14 icon-back change simply never reached the 14 index screens.

**Call convention: a plain FUNCTION returning a fragment** — `LibraryNav({…})`, never `<LibraryNav …/>`. Every call site and several test stubs depend on that, which also means **it must never hold hooks**.

**Options (all optional):** `onBack`, `backLabel` (destination NAME → title `"← X"` / aria `"Back to X"`), `backTitle` (legacy raw string; `backLabel` wins), `hideBack`, `showHome` (default true), `onHomeBefore`, `leftExtras` / `rightExtras`, `arrows` (`{onPrev, onNext, prevDisabled, nextDisabled, prevTitle, nextTitle, prevLabel, nextLabel}`), `reading`, `chapterBookmark` (`{hlKey, label}`), `hide` (`['settings'|'history'|'search'|'theme']`), plus the `onSettings`/`onHistory`/`onSearch`/`theme`/`onThemeChange` passthroughs.

**The two documented exceptions — both deliberate, both commented at their call site:**
- **SearchScreen** — the search input row REPLACES the whole right half of the nav (no Home, no icon cluster), and app.css:319 already exempts it via `:not(:has(~ .srch-input-row))`.
- **GardenView** — the one screen that bypasses `ScreenLayout` entirely for immersive `.garden-top-bar` chrome. Adopting the shared nav would be a rewrite, not a consolidation.

**LOAD-BEARING COUPLINGS — check every one of these before changing this module's markup.** They are all selector- or measurement-based, so none of them fails loudly:
- The back button keeps **BOTH** classes: `nav-home` (the right-cluster `margin-right: auto` anchor, app.css:318-319) and `nav-back-icon` (the 2.1rem glyph, app.css:544 + the px pin at the end of the file).
- **`HomeBtn`'s `title="Home"` is a selector**, not a tooltip — app.css:318 anchors the right cluster off `[title="Home"]`.
- **NavButtons' title strings** `"Settings"` / `"History"` / `"Search"` are what the Settings visibility toggles select on (`body.no-search` / `body.no-history` / `body:not(.history-in-nav)`, app.css:320-338). Renaming a title silently breaks a user setting.
- The **chrome-pin block** at the end of app.css restates `.nav-home` and `.nav-back-icon` sizes in **px** so nav chrome does not scale with `--font-scale`. Any new nav size must be restated there or it will grow with the text slider.
- **A tab picture holds the bars too** (`utils/page-picture.js`): the cards show this nav as it stood when the tab was left. Two body classes that style it, `nav-tabbed` and `tabbar-on`, are kept with the picture by name (`PAGE_CLASSES`): a new class of that kind belongs there, or the cards draw the nav without it.
- **`.top-nav`'s height is measured at runtime** by `ui/components/near.js` (`barFoot`: where a card beside the chosen words may stand) and `utils/passage-pick.js` (which verse is the first in sight). Changing the nav's height silently changes both.
- `ScreenLayout` appends `ResumeReadingNavBtn` + `TabsNavBtn` itself — **LibraryNav must never render either**, or every screen gets duplicates.

### 18.11 colReadNavProps + colIdxProps

Two helpers defined inside `App()` that derive read-tracking and navigation props from `COLLECTIONS` via `COL_BY_KEY`, eliminating all hardcoded `readKey` strings from render blocks.

**`colReadNavProps(volKey, clearSurprise)`** — returns 5 props for letter/entry screens:
- `onMarkRead: () => markRead(rk, letterId)` — rk from `COL_BY_KEY.get(volKey).readKey`
- `onUnmark: () => unmarkRead(rk, letterId)`
- `isRead: (id) => isRead(rk, id)`
- `onNavigate: (id) => { if (clearSurprise) setSurpriseAnchor(null); setLetterId(id); setActiveReadKey(...); }`
- `onHome: () => goColIdx(volKey)`

**`colIdxProps(volKey)`** — returns 5 props for index screens:
- `onSelect: (id) => { setLetterId(id); setActiveReadKey(...); setScreen(col.letterScreen); }`
- `onSelectPreface`: same function if `col.prefaceGlobal` exists, else `undefined`
- `currentLetter`: reading-dot indicator based on `activeReadKey` match
- `isRead: (id) => isRead(col.readKey, id)`
- `markAsReadEnabled: settings.markAsRead`

**Coverage:** 16 letter/entry render blocks + 14 index render blocks = 30 total. Bible-study chapters use `studyReadKey(study.slug)` (dynamic per study) and are excluded.

### 18.13 LinkPicker / navigation search architecture

**One search, two boxes.** `VotSearchMini` (MiniSearch, bundle-d `src/search/`) answers the Search page and the link sheet alike, through the same modules: `ui/screens/search-run.js` asks (the options, the wait for the index, what is offered while one types), `ui/screens/search-answer.jsx` makes the answer into cards. SearchScreen adds what only a page of its own has (songs, the reader's own notes, commands, kinds and orders); LinkPicker adds what a tap becomes. Until 2026-12-27 the picker matched titles and references by a second engine of its own (`searchNavIndex`), and found less.

**buildNavIndex derives from COLLECTIONS**. Bible chapters, Bible Studies, and Matthew Study remain as separate loops (not in COLLECTIONS).

**Key functions:**
- `buildNavIndex()`: builds flat navigable-item list, cached on `window.__NAV_INDEX`
- `navItemToEndpoint(item)`: converts nav item → link endpoint object
- `buildSourceEndpoint(sourceKey, ...)`: converts hlKey → link source endpoint
- `persistLink(source, target)`: dedup + store
- `findEntryContext(id, kindHint)`: centralized entry lookup across all COLLECTIONS + Bible Studies

### 18.14 IIFE elimination + _navToChapter + colLetterArr

Pre-resolved entry variables:
```js
const wtlb1Entry = _findLetter('wtlb1');
const wtlb2Entry = _findLetter('wtlb2');
const blessedEntry = _findLetter('blessed');
const hdEntry = _findLetter('holydays');
```

`_findLetter(volKey)` already handles `colLetterArr` safety, so these replace verbose `typeof X !== 'undefined' ? X : []).find(...)` patterns inside IIFEs.

**IIFEs eliminated (3):** WTLB1, WTLB2, and Blessed entry screens.

**IIFE simplified (1):** Holy Days still needs its IIFE (type dispatch + boundary vars), but its entry lookup line is removed.

**`_navToChapter`:** shared handler extracted from 4 identical inline closures in WtlbEntryView render blocks.

**`getScrollKey` COLLECTIONS dispatch:** replaced 4 lines of hardcoded screen-string checks with `COL_BY_LETTER_SC.get(scr)` + kind-based prefix derivation. Maps `kind` to scroll-key prefix: `letter` → `letter-`, `wtlb` → `wtlb-`, `blessed` → `blessed-`, `holy-days` → `holyday-`.

**Reading-dot exclude list:** replaced 21-item hardcoded array with `LETTER_SCREEN_SET.has(screen)` + 6-item short array.

### 18.15 Global accessor helpers

**typeof guard elimination:** All remaining `typeof X !== 'undefined'` guards for globals covered by COLLECTIONS (`WTLB_ONE`, `WTLB_TWO`, `THE_BLESSED`, `HOLY_DAYS`) replaced with `colLetterArr(COL_BY_KEY.get(volKey))` which has typeof safety built in.

**Result:** Zero raw `typeof WTLB_*`, `typeof THE_BLESSED`, `typeof HOLY_DAYS`, `typeof BIBLE_STUDIES`, or `window.MATTHEW` references remain outside the helper definitions themselves.

### 18.17 The reading order (`utils/reading-order.js`, 2026-12-22)

One order, Genesis 1 to the last page of Answers, and the only place that says what comes before or after a page. Next,
Previous, the swipe, the arrow keys and what a page's end cards say all ask it.

- **Nothing in it is a hand-made list of pages.** The Bible is its table of books (`data/canon-books.js`); the rest is
  `data/reading-index.js`, which `npm run build` writes from the data files first of all (`tools/gen-reading-index.mjs`).
  A letter added to its file, or a collection added to `COLLECTIONS` (with a `cardId`), has its place with no other edit.
- **The order is the site's own**: each index page of thevolumesoftruth.com ends in "Proceed to ...", and those links make
  one line. `COLLECTIONS` stands in it, and `READING_CHAIN` is read from `COLLECTIONS`, so listening and reading agree.
- **The Garden is one page of the line**, its door (`ui/screens/GardenDoor.jsx`); its pictures stand behind it with their
  own neighbours.
- **It works before the text files have loaded**: names and neighbours come from the index (29 KB in bundle-d).
- **A new collection** is told what it still lacks by `tools/collection-lists.js`: it finds every hand-written list of the
  collections and names, with file and line, the ones that forgot it.
- **Gates**: `reading-order.test.js` (every page of the corpus is in the order once and reachable both ways),
  `registry-order.corpus.test.js`, `validate:data` (no neighbour written by hand), and by hand
  `node tools/e2e-reading-chain.mjs`, which presses Next in Chrome from Genesis 1 to the end and Previous all the way back.

It replaced `boundaryConfig`, `use-reading-chain-nav.js`, `bible-chapter-edges.js`, the studies' `CHAIN_ORDER` and the
`prevLetter` / `nextLetter` fields in the data.

### 18.18 Inline link icons + underline descender fix

**Inline link icons:** Previously, when a passage in a letter/WTLB block contained one or more cross-reference links, a single chain icon appeared at the END of the entire paragraph. This was confusing — users couldn't tell WHICH text was linked.

Fix: replaced per-paragraph icon with per-range icons via DOM injection. New module-scope `applyDOMLinks()` walks every `[data-hl-key][data-hl-dom]` container, looks up links via `LinkStore.getForKeyPrefix(blockKey)`, parses each endpoint's `:start-end` suffix, and injects an inline `<span class="inline-link-icon">` at exactly the end-character position of each linked range. Pattern mirrors `applyDOMHighlights()`.

**Useful runtime gotcha:** RAF (`requestAnimationFrame`) intermittently failed to fire the apply-DOM-effects callback in this preview environment; switched to `setTimeout(0)` for reliability:
```js
useEffect(() => {
  const t = setTimeout(() => { applyDOMHighlights(); applyDOMLinks(); }, 0);
  return () => clearTimeout(t);
}, [hlTick, screen, letterId]);
```

**Underline descender fix:** Underline-style highlights were visually skipping through letters with descenders (y, g, p, q, j). Two-line CSS fix at `.hl-underline`:
```css
text-underline-offset: 3px;        /* was 2px — push line below baseline */
text-decoration-skip-ink: none;    /* don't auto-skip through descenders */
```

### 18.19 The page-turning engine (`ui/pager/`, 2026-12-22)

Corbin: a swipe and Next "use two different images ... It's like a different engine". There is one engine now, and one picture.

- **`ReaderPager.jsx`** is mounted by App for every reading screen and kept from Genesis 1 to the last page. It holds a strip of whole
  pages, each drawn by the app's own routes: the page being read, and the pages before and after it, mounted inert at an idle moment
  (or at once, when a tap or a finger comes sooner). The bar above them is one bar (`reader-frame.jsx`): a page names its parts
  through `page-context.js`, and a reading list (a plan's day) may bring a bar of its own.
- **`page-engine.js`** alone moves the strip, by a Web Animation on its transform, and knows no React. The finger, Next, the
  arrow keys, the autoscroll and the voice reading on all go through `turnPage` / `openInPlace` (`utils/page-turn.js`) into it.
  `page-motion.js` is the curve and the release rule; `page-window.js` says which pages are mounted, and where.
- **The app hears of a turn two frames into the slide**: one patch on the tab (`utils/reading-list.js` `turnPatch`). The nodes
  that slid in are the nodes that stay; nothing is drawn a second time. A change that did not come from a turn (a link, Back, a tab)
  starts a new strip.
- **Where a page opens**: turned to, at its top, unless the reader was on it earlier in this sitting, then where he left it. A sitting is 12 hours, told by `at` on the saved place (every write of `mergeScrollPosition` stamps it), so it outlives the app being closed. Picked from its contents or a search, or opened by a link in another page, where he left it. In all of these a page he had read to its end (`atTextEnd`: its last line was on screen) opens at its top; the page just turned from still stands on the strip as he left it. Back, another tab, the app opened again, Continue reading, History and Yours return to a page: always exactly where he left it. A tab closed takes the place it stands at with it (`withLivePlace`, asked by every close in `use-tab-actions.js`), so Undo opens it there: scrolling reaches the tab only as he leaves the page. What was read in a closed tab stays known: its places go to a tab that stays (`withPlacesOf`, the tab's `placesLeft`), and a page that is read, opened any way but Back, another tab or the app opened again, opens where he was in it last in whichever tab (`lastPlace`). A tab with another id on screen is a switch, never a page turned within one (`tabSwitched`).
- **A link followed from the middle of a page is an aside**: the way back is pushed `midway` unless the page's last line has been on the screen, and until he turns a page from there the page it opened leaves "Continue reading" (Home, the places' own, the nav's reading marker) on the page he was reading (`aside`: `hooks/use-from-letter-stack.js`, `continueEntry` in `HomeScreen.jsx`). Three minutes on it and it is the page he is on; once he has read it, Continue (Home, the places' own) is back on the page he left, while the nav's marker stays: it names the last page he was on, read or not. It has its History row like any visit. A hit of Search is an aside too until he scrolls on it or stays eight seconds (`searchLook`, `hooks/use-reading-position-nav.js`); a look that became reading writes over its own row.
- **The focus goes along**: when the page left behind held it, the new page's heading takes it once the strip rests.
- **The strip asks for `will-change` only while it moves.** Kept at rest, it froze text that Chrome had drawn part-way through a
  slide, a fraction of a pixel off, and the page stayed soft to read.
- **A page is a containing block** (`contain: strict`): a `position: fixed` sheet or pill opened from one is portaled to `<body>`.

The gate, by hand: `node tools/e2e-page-turn.mjs` (add `--theme light`) films every kind of neighbour by swipe and by Next, and holds
each to one rule: nothing appears, jumps or changes after the page has landed.

### 18.20 Reading plans (2026-12-22)

Corbin: a plan is "a self-contained container while they are reading", and it is plain whether his other reading counts.

- **A plan's day is a reading list** (`utils/plan-mode.js` `planDayList`; the contract heads `utils/reading-list.js`). The tab holds
  its name, `plan:<runId>:<day>`, and the page it is on. Swipe, Next, Listen and the voice go through the day's readings, then the
  day's own last page, then tomorrow. A link opened from there is a side trip: the plan's bar stays and offers the way back.
- **Nothing of it touches the reader's own reading**: no Continue reading, no History row, and a saved place of its own for each page.
  Only a Search leaves the plan; what it opens is ordinary reading.
- **A reading is checked off when its end has been on screen** or its page is turned from there, never by opening it. Reading done
  elsewhere counts only when the plan says so; otherwise the plan remembers it and offers "Count it".
- **The view is `utils/plan-now.js`**: every word and date a page shows comes from there. The dates are computed by
  `data/plan-engine.js`, what a plan may hold is in `data/plan-catalog.js` and `plan-builder.js`, the pages are
  `ui/screens/Plan*.jsx` and `ui/components/Plan*.jsx`, and where the reader stands among them is `utils/plan-nav.js`
  (kept in the tab's `plansAt`, so a reload, a dropped page or another tab comes back to the same page).
- **The list is the first page as soon as there is a plan**, running, paused or ended; with none it is the start page. A plan opened
  on Home is a stack of its own, so Back is Home. Pause, Continue, Stop, Start again and Delete are one press each, with Undo
  (`utils/plan-runs.js`); only Delete asks first.
- **Old plans load unchanged.** New fields on a stored plan are additive; the 36 states an older app could have written are frozen
  in `stores/plan-runs-31a76523e.fixture.json`.
- **The recordings have one Matthew, the app two pages of it** (the Bible's `matthew-plain`, the Study Bible's `matthew`):
  `utils/audio-track.js` `recordedBookId` names the recording's.

The gate, by hand: `npm run e2e:plans` lives with a plan for weeks and checks after each case that the reader's own reading has not moved.

### 18.16 ErrorBoundary

Class component wrapping `<App>` at the root render call. Catches unhandled render errors (from malformed data, missing globals, etc.) and shows a "Something went wrong" screen with the error message and a "Reload App" button — instead of the previous behavior of a blank white/black screen.

```js
class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(err) { return { error: err }; }
  render() { /* gold-themed error UI with reload button */ }
}
// root.render(createElement(ErrorBoundary, null, createElement(App, null)));
```

Uses the app's gold color scheme (`#e0c97f`) so the error screen feels in-brand rather than jarring.

---

## Section 20 — Auto-scroll reading transport

Landed 07-21/22, extended 07-30. Two modules, plus a settings block. **Read `hooks/use-autoscroll.js`'s header before touching any of it** — the model is argued there at length; this section is the map.

### 20.1 The transport (`hooks/use-autoscroll.js`)

**It is a TRANSPORT, not an animation.** It owns the reading container's `scrollTop` over time, competes with the user for that same property, and must yield instantly and losslessly. Both ways an autoscroller feels bad — it fights the finger, or it moves in visible steps — are controller problems, not CSS problems.

Structure mirrors the page engine (§18.19): a **pure controller factory** (`createAutoScroll`) driven by injected I/O (element accessor, frame source, clock, metrics, navigation), so it unit-tests with a manual clock and no DOM. `useAutoScroll` is the thin React wrapper that owns the listeners and the browser-side I/O only.

**THE SCROLLTOP LEASE.** Five writers touch this container's `scrollTop`: the user's finger, `use-scroll-memory`'s `startRestore` (up to 90 rAF attempts, flagged by `body.scroll-restoring`), the reader placing a page beside before it can be seen (never the page being read), and this controller; read-along's follow is the fifth (§23.11). **At most one may write at a time.** Every pause rule is that one invariant applied to a different revoker — which is why the restore interlock, the pointer yield and the external-nav stop are the same mechanism rather than three special cases.

**Speed is stored in LINES per minute, never px/second.** The app has a continuous 80–300% text-size slider; a px/s speed would silently change reading pace by up to 3.75× when the reader resizes text. `measureLineHeight(el)` probes `[data-hl-key]` — the annotation engine's marker, carried by body text on all four reading screens — and takes the line height that most of the text in the page's first twenty blocks has, not the first one's: a letter's header, or the question over an answer, stands there in small lines of its own, and a table under one sentence. A verse's notes opened under it (`.inline-notes`) are left out. Where `getComputedStyle` says `normal` (a poem's block has no line height, its lines have) the block's first line is asked, and the font size is the last resort. Range `MIN_LPM 4` … `MAX_LPM 40`, default 16, via `clampLpm`.

**Motion model:** rAF + a float position accumulator written straight to `scrollTop` (`scrollTo({behavior:'smooth'})` is browser-owned and uninterruptible; `scrollBy()` on an interval quantizes and visibly steps). **Read-first, then write** — reading `scrollTop` back after writing is a forced sync layout 60×/s on the same thread that owns the scroll. `dt` is clamped (`MAX_DT`): a dropped frame must LOSE motion, never bank it. Constant velocity in the steady state; easing lives only in the ramps and the end brake.

**Drift absorb is NOT a pause signal.** Chrome's scroll anchoring rewrites `scrollTop` whenever content above the viewport reflows (lazy images, `content-visibility` resolving, note icons injecting). That is a legitimate external write to absorb, not user intent — conflating them would fire spurious pauses on exactly the screens carrying the most annotations. **Pointer events own pause; scroll deltas own resync only** (`DRIFT_PX` sits clear of device-pixel snapping, which is measurable at 1/DPR). The metrics are taken anew with it: when the phone is turned the scroll memory puts the page at its line in the resize itself, and that line can stand below the END of the old layout.

**End of page = the `.reading-end` sentinel, not `scrollHeight`.** The sentinel sits at the end of BODY text, before the footnote list, the ornament divider and the chain-nav cards — scrolling to `scrollHeight` would grind through a Format A letter's whole footnote apparatus before advancing. `computeEndTarget` rests it at `END_STOP_FRACTION` (2/3) down the viewport, because people read around the MIDDLE of the screen; clamped to the true scroll max, so a short page just bottoms out. Play pressed where the text ends goes on to the bottom (`startMetrics`, `again`), unless the page turns by itself and has no footnotes to read.

**Auto-advance turns the page as a swipe does** (`turnPage('next')`, `utils/page-turn.js`): the same slide, onto the page already waiting beside, in the same order, over a book's or a volume's edge too (Corbin 2026-09-24). `canTurn` is false at the end of the list being read, and on the last page of a plan's day (`plan-end`): the run stops there, as listening does, and tomorrow is the reader's own turn. After an advance the controller waits until the strip is at rest (`.pager-viewport.is-moving`) and `body.scroll-restoring` is off, then resyncs from wherever the page stands.

**Dwell + `rearmDwell()` (07-30).** `armDwell()` sets `advanceAt = dwellStartedAt + the pause set` — measured from **`dwellStartedAt`, not from now**, which is what makes a mid-countdown edit land on the deadline the new setting describes instead of double-counting time already sat. `rearmDwell()` is the entry point the pill's ± stepper drives (a no-op unless `state === 'enddwell'`); without it, `reachedEnd` had already baked the old value into a timer and the edit would silently apply only to the NEXT page. `clampEndDwell` (0–15s) lives in this module rather than with the provider that used to own it, so the pill can clamp its own stepper without importing its parent (a cycle).

**The title passes in its own time (12-31).** At a line's pace a title that fills the screen (a phone on its side, large text) kept the first line away for 9 to 35 s. Until that line stands at mid-screen (`titleEnd`) the run takes the time the title's words take at the speed set, 4 s at the least, and eases into the reading pace (`speedHere`); where the text opens higher up, as on most screens, nothing differs.

**Runaway guards** (a phone in a pocket must not read the whole Bible): a page begun at its top is not over before the words on its first screen can have been read (`firstScreen`: counted as full lines of 14 words, so some 220 a minute at the usual 16 lines and more or less with the speed set; 4 s at the least), so a poem that fits a tablet's screen is not turned at once, and the run holds the screen awake meanwhile; after twenty pages in a row and 30 minutes, both without a touch anywhere (`ASLEEP_PAGES`, `ASLEEP_MS`), the page being read is the last: it is read to its end and not turned (12-31; it was 20 pages, some 6 minutes of short entries).

**Escape ends a run first (12-31).** The first press stops it, also one that only waits; the next is Back as everywhere (`escape()`, heard on its way down, before `use-android-back.js`). An open sheet and full screen close before either.

**A touch on the page leaves the run owed.** Any touch, click, key or wheel inside `viewRef` pauses it as `'touch'`, and it goes on `RESUME_IDLE_MS` (1.2 s) after the last of what the touch began: the lift, the glide of a flick (`moved()`: every scroll of an owed page), and the end of whatever it opened (a note, a verse's sheet, the words chosen and their toolbar), however long that took. `look()` asks again whenever `modalRegistry`, the selection or the phone's share sheet (`watchShareSheet`, `utils/copy-share.js`) changes. There is no list of sheets: a menu or a sheet opened from the bar or the player is waited for the same way. Only Find, which moves the page itself, ends the run (`'modal'`). So do the pause button (`'user'`), another page (`'nav'`), leaving the app (`'hidden'`), and a voice started meanwhile (`'voice'`: read-along's own follow gives way to `body.autoscroll-running`). What comes over a running page by itself, and words chosen without touching it, are waited for as a touch is. A note's card may lift the page past the end of the text (`pageLifted()`, `hooks/use-note-place.js`): that counts as the end, not as a wish to read the footnotes. The note card beside the page on a wide window is open but covers nothing (`pageCovered()`, same file, which the desktop keys ask too): play runs with it standing there, until a tap, which may open something else (the wheel, the keys that scroll and the page's own scrollbar open nothing). A key that scrolls, pressed with the focus still on the pill, reaches the run through the focus `use-desktop-keyboard.js` hands the page.

States: `idle | running | paused | enddwell | ended | advancing`. Side effects on the active states: `body.autoscroll-running` and `PlatformBridge.holdScreenOn`, which adds its hold to the reader's own `keepScreenOn` setting, so neither drops the other.

### 20.2 The pill (`ui/components/AutoScrollControl.jsx`)

Rendered once by `ReaderPager`, for whichever page is being read. **Portaled to `<body>`**, because a `position: fixed` element inside a page of the strip would stop at that page and move with it (same fix as the note card). `body.autoscroll-on` marks the app as carrying the pill: its lane in the bottom dock is open (`--dock-transport`, app.css), and what stands above it (find, "Back to the voice", a toast) rises by it; distinct from `body.autoscroll-running`, which says that the page moves.

**Controls:** speed − / play-pause / + / (when auto-continue is on) a timer button that toggles the **dwell row**, plus a readout. During `enddwell` the whole row is replaced by ± around the live countdown plus Cancel — so the dwell row is suppressed then (`showDwellRow` requires `state !== 'enddwell'`), otherwise the ± would be duplicated along with their accessible names. Dwell step is 500ms, the same grain the Settings slider offers, so the two writers agree on which values exist. The readout has the room of its longest words whatever it says (`.ascroll-readout`, app.css), so the row never shifts and a second tap on the same spot meets the same button; a change of speed shows the pace for 2 s over the time left. **Idle fade**: after ~3s of uninterrupted motion the pill drops to a whisper; any touch or key restores it for as long again, and it stays while the keyboard's focus stands on it.

**MEASURED words/min — `measureWordsPerLine(el)`.** The Settings screen used to show `lpm × 9` as an estimated wpm. That guess is **deleted**. The pill shows `lines/min × measured words per line`, and the lines a minute alone while the page yields no measurement — a made-up rate is worse than none.

It is the words per line of the WAY the page goes: the words of every keyed block and of every verse's notes opened in the text, times the line height the speed is reckoned with, over the distance from the top of the first block to the foot of the last. The room between paragraphs, stanzas and verses counts, as it does in the time the page takes, and no line has to be counted (a letter's block reports one box however many lines it wraps to, a verse's inline span one per line). Two things are skipped: the note **icon**, which the annotation engine also gives a `data-hl-key` (no words), and what is not laid out (no height, yet all of its text).

**It forces synchronous layout, so it must never run on the frame path** (the 2026-07-28 responsiveness lesson). Once per page, again as a run starts and stops (a page's text may come after the pill), and when the lines break anew (the phone turned, another text size or font), in `requestIdleCallback` (timeout 1500, `setTimeout(0)` fallback) — which also keeps the forced layout clear of the post-advance scroll restore's own ~1.5s frame loop — and only while the button is on.

### 20.3 Settings keys

Read in `ui/components/ReadingChromeProvider.jsx`, which builds the `AutoScrollContext` value: `autoScroll` (master enable) · `autoScrollLpm` (speed, clamped by `clampLpm`) · `autoScrollNext` (auto-continue; also gates whether the dwell knob exists at all) · `autoScrollEndMs` (dwell, clamped by `clampEndDwell`). Config is app-wide and arrives via context; per-screen wiring (the scroll container ref, the pager) arrives as props.

---

## Section 21 — Reading-measurement engine (2026-08-03)

Three modules, three bundle homes; module headers are the deep docs (read them
before editing — this section is the map, not the contract):

- `utils/word-count.js` (bundle-d): `countItemWords` — the SINGLE definition of
  "how many words is this item" (Format A/B/C/Matthew; body text only; memoized).
  `tools/validate-schemas.js` imports the SAME shipped module for the word-count
  baseline gate (`tools/word-count-baseline.json`, per-item; `--update-wordcounts`
  regenerates), so app and gate cannot disagree. The gate exists to catch
  eaten/duplicated corpus content BETWEEN full faithfulness audits.
- `hooks/use-read-tracker.js` (bundle-b; called as a bare global from
  ScreenLayout on every screen): the detector.
  **READ ⇔ coverage ≥90% by words AND visibility-honest activeMs ≥
  clamp(words×100ms, 8s, 300s).** Segments are the `[data-hl-key]` blocks every
  reading view already stamps (the same attribute the annotation engine §17 and
  `measureWordsPerLine` trust), counted in pieces of about 40 words: a paragraph
  taller than the screen counts only as far as it was scrolled through (Corbin
  2026-12-27). Credit = 800ms continuous meaningful visibility. What an earlier
  sitting read counts too: the visit begins with the item's stored frontier, and
  only the rest has to be read, and its time spent.
  ┌─ WHY A GEOMETRY SWEEP, NOT IntersectionObserver ─────────────────────┐
  │ IO with practical thresholds structurally cannot credit a block      │
  │ taller than ~2 viewports (long poetry; ALL of Text Size 300%), and   │
  │ element-keyed IO state dies when a view re-renders content under the │
  │ same placeKey (the BibleChapterView headings toggle). The 2 Hz       │
  │ batched gBCR sweep + credit keyed by hl-key STRING fixes both.       │
  │ Do not "optimize" this back to IO.                                   │
  └──────────────────────────────────────────────────────────────────────┘
  Bridges: `__onReadingComplete` (arm flag + completion sink, once per
  placeKey visit) + `__readTrackerMeta` (frontier key) — see BRIDGES.md; the
  per-view inert guards keep peek clones from ever claiming either.
- `stores/reading-stats-store.js` (bundle-b): `vot-reading-stats`, **IDB v8**.
  Ledger (words/time/completions/rereads/wordsByDay) + wpm samples (median;
  sampled at VISIT END, never the completion instant — that instant is pinned
  to the 600wpm floor by construction) + per-item frontiers (credited segment
  indices; LRU 50; cleared on completion). **Frontiers are RECORDING-ONLY as
  of 2026-08-04**: the frontier jump that used to move the viewport to the
  first unread paragraph was retired by owner call — `use-scroll-memory`'s
  saved position owns reopening, full stop. The data still accumulates for the
  reading record and the held skim indicator (BACKLOG [21]). ★ Adding ANY new
  CachedStore requires
  `IDBAdapter.STORE_NAMES` + a DB version bump, or it hydrates `'degraded'`
  and queues writes silently forever — with a 100%-green unit suite. ★
- readItems is COUNT-valued (`useMarkAsRead.js`; legacy `true` reads as 1, no
  migration). Detector completions increment + feed the ledger + record the
  reading DAY (streak coherence); manual toggles set the first mark only.
- Consumers: MyProgress (Words Read / Reading Pace / Re-reads / 14-day bars),
  `~N min` index chips, count-aware `✓ ×N` read marks.
- **Verification rule:** jsdom has no layout and a non-compositing page
  (hidden tab, undisplayed Browser pane) delivers no geometry/IO — the ONLY
  faithful end-to-end check is `npm run e2e:read`
  (`tools/e2e-read-detector.mjs`, headless compositing Chromium). This drove
  out the IDB-registration P0 the unit suite could not see.
- Deliberately absent: skim indicator (owner-HELD, BACKLOG [21]);
  TTS/year-in-review/etc. (BACKLOG [22]–[26]); milestones came and were removed 2026-10-05.

---

## Section 22 — Read-along (audio-synced sentence wash)

While a recorded track is playing, the clause being read gets a soft gold wash and the page follows it. ONE component serves three surfaces (letters, WTLB-shaped entries, Bible chapters) off three generated corpora, behind two settings. Module header is the deep doc — this is the map.

**Data.** `src/data/audio-sync.js`, generated by `tools/batch-align.py` (DO NOT EDIT the output). Its OWN lazy file since **c41** (2026-09-01): it left bundle-a-vot because every reader who opened any letter was parsing ~400 KB of timings whether or not they ever pressed Play, and the bundle sat 140 KB from its ceiling. Fetched by `utils/sync-loaders.js` (`loadAudioSync()`, on index.html's `__makeLazyLoader`) the first time a letter recording is LOADED with the wash on; the module's `audioSyncStore` version is how the component learns it landed (the arrival must be a render input, or the first letter a reader listens to never paints). Classic-script `var AUDIO_SYNC`, so once loaded it is a window global like `AUDIO_MANIFEST`. **The path literal lives in that module and nowhere else:** the deploy (`tools/list-runtime-src-assets.js`) and the APK gate (`tools/check-apk-assets.js`) derive what ships by scanning `src/` — never index.html — for `src/data/` literals and `__makeLazyLoader(…)` calls, and `tools/check-corpus-version.js` unions that same scan into the corpus fingerprint, so a regenerated file always forces a CORPUS_VERSION bump. Served from the STABLE corpus cache (the SW's `isCorpusData` route, cache-on-use), deliberately not precached: audio streams online-only, so read-along cannot run offline.

```
AUDIO_SYNC["volKey:letterId"] = [[startSec, blockIndex, charStart, charEnd, partIndex], …]
AUDIO_SYNC_ALT[assetId]       = same shape, one timeline per alternate rendition
```
Sorted by `startSec`. `AUDIO_SYNC_ALT` is keyed by release ASSET because a letter can have several complete readings with different pacing; an alternate with no timeline of its own paints **nothing** rather than borrowing the primary's clock.

**THE OFFSET DOMAIN IS THE WHOLE GAME.** `charStart`/`charEnd` index the block's rendered `textContent`, and that string is defined in exactly one place — `utils/segment-dom-text.js`, which `ui/components/Segments.jsx` renders through and `tools/audio-fragments-lib.mjs` measures through. When those two disagreed by one character per segment boundary, the wash slid into the previous clause and resnapped at each block; 292 blocks shipped that way for months because **every gate checked that the row's BLOCK existed and none checked what the offsets selected inside it** (owner report 2026-08-12, closed 2026-08-26). Three consumers, one definition: the extractor that feeds the aligner, `tools/check-audio-sync.js`, and the QA renderer `tools/hone-sample.mjs` — which was itself rendering the drift until it was pointed at the shared library.

Poetry blocks need `lineBounds`: consecutive lines are separate `<div>`s whose `textContent` concatenates with **no separator**, so a legal span boundary there joins two word characters. Any boundary check that does not know this false-positives on every poetry line in the corpus.

**Format B** (WTLB One/Two, The Blessed, paragraph-shaped Holy Days entries) stores offsets in the **CORPUS** domain instead, because its rendered text is not its corpus text and the rendered one moves: emphasis markers are stripped, every soft line break renders as a `<br/>` contributing nothing (67.7% of paragraphs), a reference becomes either a footnote number or a parenthesised cite, and a nav link renders the book's TITLE — "Songofsolomon" until the lazy Bible corpus lands, "Song of Solomon" after. `utils/format-b-dom-text.js` projects corpus offsets onto whatever is rendered, once, at paint time, via the component's `offsetMapFn` prop. `charStart === charEnd === -1` remains as a legacy whole-paragraph sentinel.

**Bible** read-along is per-edition and verse-level: `src/data/bible-sync-<edition>.js` = `BIBLE_SYNC_<EDITION>[bookId][chapter]` — a positional array of integer CENTISECONDS, one slot per verse, `0` meaning "not proven, do not paint". `<edition>`/`<EDITION>` is the `BIBLE_AUDIO_EDITIONS` registry id (the aligner's own spelling, e.g. `web-ebible`) — **never** the `volKey` (`bible-web`): the two coincide for `brm-kjv`/`wop-nkjv` and diverge for WEB, which is why the filename and global are resolved through `bibleSyncEditionFor`/`bibleSyncGlobalFor` (`audio-track.js`) rather than sliced off the volKey (read-along-2, 2026-09-03 — a WEB file requested as `bible-sync-web.js` would have 404'd silently). ~184 KB per edition for all 31,102 verses, fetched by `utils/sync-loaders.js` (`loadBibleSync(volKey)`, which performs that same translation before building the path; also published as `window.__loadBibleSync` for the harnesses; it lived in index.html until c41 and shipped only by accident of translations.js's `bible-` prefix) only while a Bible recording is actually playing with the wash on. The unit is the WHOLE VERSE, and that is what makes it translation-proof: the app's own default pairs `brm-kjv` audio with NKJV text, and verse 5 is verse 5 in either — where character offsets would have to chase the restored-name editions' +6 characters per Name. `BibleChapterView` mounts the component with the verse NUMBER in the block-index column (stable across translations where a positional index is not) and requires the chapter on screen to be the chapter playing, since a book queues its whole remaining run.

**Unproven units still paint** (agent design, serving Corbin's 2026-08-26 ask that the highlight follow what is playing). A clause the belt could not prove used to be dropped, so the wash skipped a sentence and resumed — which reads as the feature being broken. `_alignlib._interpolate_runs` now spreads a RUN of them across the gap between proven neighbours, weighted by token count; the previous per-row midpoint gave k consecutive misses the same timestamp, leaving k−1 unreachable. UNSPOKEN units — words the recording verifiably does not contain — are still never painted and consume none of the gap.

**Coverage** drifts every alignment run; ask the gate (`npm run check:audio-sync`) rather than trusting a number written here. Everything unaligned plays with no wash: the component finds no rows for the key and paints nothing. `tools/audio-sync-stale.allow` is the register of items still carrying pre-fix offsets — it may only shrink, and the gate FAILS if it names a key that has since started passing.

**The component** — `ui/components/ReadAlongHighlight.jsx` (bundle-d), mounted by `LetterView`, `WtlbEntryView` and `BibleChapterView` on the LIVE pane only (`!inert`: a page beside must not fight over the one global `::highlight` registration, nor write the live container's scrollTop). Renders `null`; it is an effect bundle. It subscribes to the `AudioPlayer` store, binary-searches the fragment for the current clock (with a 0.15 s lead — the eye should beat the ear), builds a `Range` over the block's text nodes with a TreeWalker, and registers it as `::highlight(vot-reading)` through the **CSS Custom Highlight API** (Chrome 105+; the floor is 108). **No DOM mutation** — annotations, selection and the read detector are untouched. Every give-up path CLEARS the wash: a row whose block is missing or whose offsets no longer resolve leaves the reader with nothing rather than the previous clause still lit while the voice moves on.

**Tap a clause to hear it.** The wash is a decoration with no box and no events, so a tap resolves from the POINT: caret → block → `textContent` offset → the fragment whose span holds it → `AudioPlayer.seek`. The exclusion selector must list the inline icons by class (`.verse-link-icon`, `.hl-note-icon`) as well as links and buttons: those are bare `<span onClick>` with no role, and their `stopPropagation` runs on the React synthetic event — dispatched from React's root long after the native click has already reached this component's native listener.

**It is the FIFTH scrollTop writer**, and §20.1's lease is the reason most of the file exists:
- **Stands down while another writer is flagged** — `body.autoscroll-running` or `body.scroll-restoring`. Checked before starting, and again on every frame of an in-flight glide.
- **User intent revokes it** — a `wheel` / `touchmove` / `pointerdown` on `.screen-scroll` (capture + passive, same as the transport's own yield listeners) suspends follow-scroll for 4s and cancels any glide. Recorded as a **ref timestamp**: a yield must never re-render the reading screen mid-playback. Once the lit line is off the screen by his own hand the follow is held until he brings it back or taps "Back to the voice". A run of auto-scroll is his own scrolling too: where he stops it is his place, and so is where he goes before the first line is lit.
- **The motion is ours.** It originally shipped `scrollBy({behavior:'smooth'})` — the exact thing use-autoscroll's header rejects by name, because browser-owned smooth scrolling is uninterruptible and the lease can never be handed back. It is now a short (260 ms) rAF glide, every frame a plain `scrollTop =` assignment, read-first against the last value we WROTE (`DRIFT_PX 1.5`, same device-pixel reasoning), aborting on any other writer. `prefers-reduced-motion` collapses it to one assignment. The target keeps the spoken sentence inside the 25%–60% band, aimed at 35% down the container.
- The container is resolved with `closest('.screen-scroll')` from the body ref, never a document query, so a peek's cloned container can't be mistaken for the live one.

**Settings** (`hooks/use-settings.js`, both default **ON**, in Settings → **Reading**): `readAlongHighlight` gates the paint — and with it everything, since there is nothing to follow — and `readAlongFollow` gates only the scroll, so a reader can keep the wash without the motion. They reach the two reading views through `sharedViewProps` (`readAlongOn` / `readAlongFollow`), the way every other settings-driven reading behaviour does.

**How this is defended, in four layers** — each catches a class the others structurally cannot:

1. **`ReadAlongHighlight.test.jsx`** drives the real `AudioPlayer` through a fake media element with a hand-drained frame source, so the glide's timestamps are exact. The lease rules, both settings gates, the binary search at its boundaries, the mapper's silent `null`, the clear-on-unresolvable paths, the Bible key path and the Format B projection are each RED-proven. What it CANNOT see: it uses a hand-written fixture and a clock the test sets, so a timeline uniformly offset by three seconds passes every assertion in the file.
2. **`tools/check-audio-sync.js`** (pre-commit + CI, ~150 ms) asserts every shipped span starts and ends on a word boundary in the CURRENT domain. Deliberately not membership in a regenerated fragment set: correct-but-coarser rows from an older extractor would fail that at 66% and demand a GPU re-align of data that is already right, and a gate asking for that gets bypassed. What it CANNOT see: anything about time.
3. **`tools/e2e-readalong.mjs`** plays real audio in a real browser and asserts the comparison whose absence let the 2026-08-12 drift ship — `blockEl.textContent === segmentsDomText(...)`, the offline domain against the browser's. It serves cached bytes under the real release URL (CSP judges the URL, so it must not change) honouring Range requests, seeks row-by-row while paused rather than playing twenty minutes, and proves the wash RENDERS by reading back its own screenshot — every other layer passes in a world where `::highlight(vot-reading)` was deleted from the stylesheet.
4. **`tools/smoke.js`'s Read-along wiring** step checks the contract in the real app without playing anything, and now checks the offsets too rather than only that the block exists.

`format-b-dom-text.test.js` is the Format B analogue of layer 2 and 3 combined: it renders every Format B paragraph in the corpus through a real `WtlbEntryView` in both footnote modes and demands the projection match exactly, then proves every extractor fragment, projected onto that render, selects a whole-word run of its own words.

---

## Section 23 — Audio subsystem (streaming letters + recorded Bible)

~4,200 lines across the player, the trust boundary, two IDB stores, two generated manifests and a native bridge. This is the reference map; each module header is still the deep doc for its own file. Line anchors are as of 2026-08-10 — verify with `grep -n` before trusting one.

### 23.1 The trust boundary — what a URL is allowed to be

Every played or persisted track points at an immutable GitHub Release asset, and `utils/audio-track.js` owns the whole rule. **`RELEASE_PREFIXES`** (`audio-track.js:45`) is a frozen eight-entry list — `audio-v1` (letters), `audio-bible-v1` (the retired whole-book Bible tracks), and the OT/NT tag PAIRS for the three per-chapter editions (`audio-wop-v1/v2`, `audio-brm-v1/v2`, `audio-web-v1/v2`). A release caps at 1,000 assets and each edition is 1,189 chapters, which is why an edition needs two tags at all.

`isVotAudioUrl()` (`:178`) is the only membership test: prefix match against that list, then `ASSET_NAME` (`^[A-Za-z0-9_-]+\.mp3$`) on the remainder — so `…/audio-bible-v1/../escape.mp3` and `…/x.ogg` both fail. It gates `normalizeAudioTrack()` (`:197`, the import/restore boundary for saved recordings), `AudioPositionsStore`'s key check, and the player's own restore path. Widening this list is the one change in the subsystem that can turn the app into a generic remote loader.

**Routing** is `bibleAudioAssetUrl()` (`:158`): the asset NAME picks the tag. `wop1_`/`wop2_`, `brm1_`/`brm2_`, `web1_`/`web2_` prefixes route to that edition's OT/NT release; everything else falls through to `audio-bible-v1`. The fall-through is load-bearing — legacy whole-book ids look like `brm-kjv_genesis`, which shares three characters with `brm1_` and must NOT be captured, or every saved recording's URL would change and stop resolving. Letters use the simpler `audioAssetUrl()` (`:141`) against `audio-v1`. The player picks between them per volKey: `_isBibleVol` / `_mapFor` / `_assetUrlFor` (`audio-player/core.js`) are the three lines where the two corpora diverge.

**Why GitHub Releases at all:** Drive was the original host and 403s every request carrying `Sec-Fetch-Site: cross-site` (anti-hotlinking — curl passes only because it sends no sec-fetch headers). Never retarget back. R2 is the documented contingency.

### 23.2 The manifests — two generated corpora, one expanded by loop

**Letters** — `src/data/audio-manifest.js` (generated by `tools/gen-audio-manifest.mjs`), rides **bundle-a-vot** with the VOT corpus: `AUDIO_MANIFEST["volKey:letterId"] = [[assetId, readerCode, partLabel?], …]`, plus `AUDIO_SECTIONS` (WTLB range compilations) and `AUDIO_ALTERNATES` (the ~42 letters with a second complete reading). All three are classic-script `var` globals read at CALL time through `_manifest()`/`_sections()`/`_alternates()` (`audio-player/core.js`) — never at import time, because they are lazy.

**Bible** — `src/data/bible-audio-manifest.js` (generated by `tools/gen-bible-audio-manifest.mjs`), rides **bundle-a** (critical path, ~4 KB minified) so Settings, the boot restore and `matthew-idx` work before the Bible corpus loads. Three globals:

- `BIBLE_AUDIO_BOOKS` — canonical 66-book order, `[appBookId, title]`, titles taken from `books.js` so the audio book ids ARE the corpus book ids by construction (this is what lets the read-credit bridge write into the reader's own key space).
- `BIBLE_AUDIO_MANIFEST` — declared EMPTY at `bible-audio-manifest.js:86` and filled by the **expansion IIFE** at `:155-241`: a `[bookId, testament, chapterCount]` table × a three-entry editions table `[['bible-brm-kjv','brm'], ['bible-wop-nkjv','wop'], ['bible-web','web']]`, emitting `<prefix><testament>_<bookId>_<NNN>` asset names with a `Chapter N` partLabel. 2,378 rows generated from ~1 KB of source instead of written out. A fourth edition of the same shape is ONE entry in that editions array plus a registry entry plus two prefixes.
- `BIBLE_AUDIO_CHAPTERS` (`:87`) — `"volKey:bookId" → [sec, …]` chapter-start offsets into the RETIRED whole-book BRM track (1,189 rows, every boundary independently belt-verified). It survives as **resume-migration data**: a snapshot saved before the per-chapter switch holds a book-relative clock, and this index is what turns it into (chapter, offset-within-chapter). Retire after the next release.

**Registry** — `BIBLE_AUDIO_EDITIONS` (`audio-track.js:61`) maps a `settings.bibleAudio` value to `{ label, short, translation, volKey }`; `bibleAudioEdition()` (`:121`) resolves it with a `hasOwnProperty` guard (settings values are import-restorable, so `'toString'` must not resolve). It lives in `audio-track.js`, not the lazy manifest, so Settings can list editions before any corpus lands, and is published on `globalThis` for the classic-globals Settings screen (`:116`). Every `volKey` starts `bible-`, which is the single prefix test the player branches on. The registry KEY — never `volKey` — is what names the shipped sync file and its global (§22 above): `bibleSyncEditionFor(volKey)` / `bibleSyncGlobalFor(volKey)` are the only sanctioned translation between the two, and `audio-track.editions.test.js` gates the id set and each `volKey` against `tools/batch-align-bible.py`'s own `EDITIONS` so the two lists cannot drift apart again.

### 23.3 playBibleBook — branching on SHAPE, never on edition id

`playBibleBook()` (`audio-player/queue.js`) takes `{ volKey, bookId, label, chapterNum, noResume }` and does two things:

1. **Scope is THE BOOK** (Corbin 2026-08-09: "playing one bible chapter should not queue the entire bible, only the book"): `items` is filtered to the one book, so a chapter tap queues that book's remaining chapters, never the rest of the Bible up front. Since w-audio-continue (2026-09-11) the queue extends into the next book of the same edition as the last chapter ends (`_extendQueue`).
2. **Shape decides how "chapter N" is honored.** `perChapter = parts.length > 1` (`:900`). Per-chapter → the chapter is a queue POSITION, passed as `startPartIndex` (`:904`, clamped inside the book). Whole-book → one part per book, so the chapter is a SEEK: `bibleChapterStart()` (`:923`) reads `BIBLE_AUDIO_CHAPTERS` and `_seekOnMetadata()` arms it (`:911`).

The branch is on the SHAPE the manifest declares, never on an edition id, which is why WEB joined as a third voice with no player change at all. `bibleChapterStart` returns 0 for chapter 1, an unknown book or an uncovered row — an index gap degrades to "start at the book", never to a wrong offset.

Consumers: the hero Listen pill on `ChapterIndex` (book index — no chapter named, so the book starts at chapter 1), `BibleChapterView` and `MatthewChapterView`/`ChapterView` (chapter named), the desk's edition chips (`AudioManagerSheet.jsx:123`, always with `noResume`), and `AudioCollectionScreen`'s per-book chapter disclosure.

### 23.4 The forward-only horizon

`playCollection()` (`audio-player/queue.js`) is the album engine both corpora share, and its contract is **forward-only** (owner directive 2026-08-09): `startId` slices the built queue at the chosen item, so nothing behind it is ever queued and `prev()` simply clamps at the start. A reader stepping backward past where they began is disorienting; the horizon persists, so it survives a reboot too.

Three refinements sit on top, applied in this order inside the `startKey` block:

- **`startReader`** swaps the START item for another reader's complete rendition (`:1665-1679`) — the rest of the collection keeps the manifest's primary reading. Renditions are never interleaved.
- **`startPartIndex`** advances the horizon INTO the start item's parts (`:1682-1687`) — same rule, chapter/part-grained. It is applied **after** the voice swap (2026-08-10): the older order let the rendition swap re-grow the parts the index had just trimmed, so "Part 2, read by Timothy" rebuilt as Part 1.
- **`noResume`** suppresses the durable resume for this start. A voice switch that has to rebuild the queue uses it: a remembered position from a DIFFERENT recording's pacing would drop the listener mid-sentence. The usual switch is made in place and goes on from the same words (`switchVoiceInPlace`, `audio-player/voice-place.js`).

`_rememberOutgoingPosition()` fires first (`:1692`): a new queue replacing the old one is a boundary like a track change, or the outgoing recording loses up to the throttle window.

`_tracksFor()` (`:999`) is what expands a manifest row into Tracks, and owns one display rule: a per-chapter Bible book (`_isBibleVol && parts.length > 1`) titles each track by its CHAPTER ("Psalms 117") while keeping the `Chapter N` partLabel — 150 rows that all read "Psalms" named nothing. `displayPartLabel()` (`audio-track.js:236`) then suppresses the resulting echo on the bar and the desk head, and only there.

### 23.5 The `loadedmetadata` seek contract

`_seekOnMetadata(at)` (`audio-player/engine.js`) is the ONE deferred-seek primitive: a `currentTime` assignment before `loadedmetadata` is ignored or throws, so every seek that must survive a `src` assignment goes through it, `{ once: true }`. Boot restore, durable resume, the whole-book chapter offset and the whole-book→per-chapter migration all use it.

Ordering matters and is deliberate: `playBibleBook` arms the resume seek first (inside `playCollection`) and then adds its own chapter seek SECOND, so the chapter the reader actually tapped wins the assignment over a remembered position. `noResume` is the only way to skip the first.

### 23.6 `vot-audio-positions` — durable per-recording resume (IDB v10)

`stores/audio-positions-store.js`. The player's `vot-audio-pos` localStorage snapshot is ONE slot (it remembers the last thing playing); this store is the per-recording memory beside it.

- **Shape**: `url → { t, d, at }` — seconds in, length, last-touch epoch. Three numbers, no media.
- **Keys are URLs**, re-checked through `isVotAudioUrl` on every read and write (`_url()`, `:71`), so no arbitrary address can enter the map.
- **LRU capped at `MAX_AUDIO_POSITIONS = 200`** (`:21`) by last touch. **Key insertion order IS the LRU order** — writes delete before re-inserting — so pruning costs no sort and an oversized import truncates to the FRESHEST 200 rather than an arbitrary 200.
- Clocks are clamped to `MAX_POSITION_SECONDS` (100 h) and rounded to a tenth of a second, the player's own resolution.

**Write rules** (`audio-player/persist.js` `_rememberPosition`): a ≥1/s throttle with a `force` bypass at deliberate boundaries, and a **uniform 30 s floor** (`AUDIO_RESUME_MIN_SEC`) applied on the WRITE path since 2026-08-10 — including the forced stop/pause writes. A position under 30 s can never resume, so storing one files a row that means exactly what no row means while spending an LRU slot; skipping chapters through a book used to file a dead row per chapter and evict the real places the listener left. The same test covers a zero clock, which matters because `_start()` sets `_state.time = 0` before metadata lands.

**Attribution (R8)**: the position belongs to the track being LEFT, so every transport move that mutates `_state.qi` calls `_rememberOutgoingPosition()` (`:1195`) FIRST. A track heard to its end is FORGOTTEN — `_forgetPosition` (`:1200`) deletes it pre-advance and `_finishedUrl` flags the URL so the advance cannot write the ending clock back in. `stop()` writes before clearing live state: the ✕ ends the session, not the memory.

**Read rules** (`_resumeAt`, `:1224`, thresholds shared from `audio-track.js:258-263` so library rows describe exactly what a tap will do): resume when `t ≥ 30` and `t < 0.97 × d`, seeking to `t − 5` (rewind-on-resume). `d = 0` (metadata never arrived) resumes on the clock alone. **Emergent and pinned as correct**: a recording shorter than ~31 s can never resume, since the two tests together require `d > 30 / 0.97`.

**Migration**: `_migrateWholeBookResume()` (`:1381`) converts a pre-switch whole-book snapshot — an `audio-bible-v1` URL with a clock measured against the WHOLE BOOK — into the right chapter track plus an offset inside it, using `BIBLE_AUDIO_CHAPTERS`.

**The seven registration legs** every user-data store must land together (`user-data-parity.test.js` is the canary that makes a miss go RED): `STORE_NAMES` and the `DB_VERSION` bump in `stores/idb-adapter.js`; `idb-adapter.test.js`; the `_entry-b.js` import + window map; `STORE_SHAPES` in `utils/import-validators.js`; SettingsScreen's export entry (`method: 'replaceAll'` unless the store's own writer takes a different shape); and `USER_DATA_STORES` in `utils/user-data-size.js`, which is the restore's own list since 2026-12-27 (`BACKUP_PARTS` in `utils/import-validators.js`: every shape, and the flag stores in `FLAG_PARTS`), so a store that is given its shape there counts in the size too. The parity test exists because `vot-audio-library` (v9) shipped with leg 6 missing for a release.

**The parity test is FOUR-way since C2-D [D2]** (2026-08-10). Its first three legs read each other — the export map, the "Your Data" list, and the import shapes — which means a store *all three* never heard of stays invisible in a fully green suite. That is not hypothetical: `vot-library-order` (v4), `vot-note-default` (v3) and `vot-ann-hint-dismissed` (v7) had been in the schema for months, in the app's write path the whole time, and in no backup list at all — the reader's Library tile arrangement, the note style+colour every new note inherits, and a dismissed coach-mark simply died with the device. Leg 4 starts from `IDBAdapter.STORE_NAMES` and asserts both directions against what the backup touches, with **`meta` the single exempt name, pinned by exact match** (it holds migration bookkeeping, the storage-growth series, the song votes and a copy of the note drafts, and is deliberately outside `USER_DATA_STORES` so the series cannot inflate the number it trends). The burden is now the right way round: a new store is the reader's to keep unless its author says, in that test, why it is not.

**`vot-state` is a cross-tab MERGE store since C2-D [D4]**, and the only one whose merge is field-discriminating (`mergeStateStore`, `stores/store-merge.js`). Session fields — `tabs`, `activeTabIdx`, `theme`, `settings`, `activeReadKey` — stay last-writer-wins on purpose: a stomped write costs nothing durable, because the losing tab still holds its own copy and `usePersistedState` reflushes the whole union on its next tick, and merging two tab strips would resurrect closed tabs and invent an arrangement neither window had. The accumulating maps — `readItems`, `lastReadChapters`, `lastReadLetterMap` — are merged, because for them a stomped write is permanent: `readItems` is the marked-as-read ledger behind My Progress, the reading streak and the 84 achievements. All three go through `mergeMapByKey` **with `base`**, so `unmarkRead` / `clearReadForBook` / `clearAllProgress` are honored rather than resurrected by a sibling's stale copy; read counts resolve to the higher of the two (they only climb, and two tabs crediting one chapter must not double it). **Consequence for `cached-store.js`:** the boot-script `lsShim` write now sits ABOVE the merge/blind split in `_save` — it used to live inside the blind branch, after the merge path's early `return`, on the comment "no merge store uses lsShim". vot-state is now both, and it stays a *synchronous* write so a theme flip followed immediately by a tab close cannot reopen into the old theme.

**The merge is three-way for real, and the history and tallies merge too (dl1-dl3, 2026-11-04).** A record both copies hold goes to the side that changed it since `base`; only when both did does the newer `updated` win (a tie to theirs). It used to be newer-wins outright, and in ONE tab `theirs` is this tab's own last save, so an edit stamped no later than it (a device clock set back, two saves in one millisecond) was reverted at its own save, in memory and on disk (`clock-step-back.test.js`). `vot-history`, `vot-reading-stats`, `vot-reading-streak` and `vot-journal-stats` saved blind until dl2; they merge now (`mergeHistoryStore`, `mergeReadingStatsStore`, `mergeReadingStreakStore`, `mergeJournalStatsStore`): a visit either tab added stays and one either tab removed goes, a total is the stored figure plus what this tab added since `base`, and a streak joins a stale tab's restart to the run the other tab kept up. With no `base` each keeps this tab's copy (a total merged without its ancestor would count the stored copy twice). That arithmetic needs the invariant dl3 made true: **`_saveMerged` writes exactly the snapshot that becomes the next `base`**. It used to hand the put the live `_cache`, which waits in the adapter's write queue while stores edit it in place, so the disk got edits the ancestor lacked (`two-tab-tallies.test.js`). The rest of the matrix, store by store (quota, a reload mid-save, two tabs) is `stores/store-safety-matrix.test.js`; the Export/Import round trip is `utils/backup-roundtrip-matrix.test.js`. Still last-writer-wins on purpose: a store that holds one choice (garden page, home and library order, note default, prophecy-card states, the link picker's recent list) and the two audio stores (the audio lane's).

### 23.7 `vot-audio-library` — the Listening Library's metadata (IDB v9)

`stores/audio-library-store.js`. Small metadata only — saved recordings (cap 100), a bounded recent list (cap 30), the playback-rate preference, and two monotonic lifetime counters. No media bytes, no arbitrary URL field; every track in or out passes `normalizeAudioTrack`.

**`plays` vs `completions` are deliberately two counters** because starting a recording and finishing one are different acts and My Progress shows both:

- `countPlay()` (`:239`) — lifetime recordings STARTED. Never called from `_start()`, which also runs for auto-advance, next/prev, `playAt` and the boot-resume rebuild; counting starts there would credit a whole queue to one tap on Play All.
- `countCompletion()` (`:264`) — recordings heard to their END, fired from `_countCompletion()` (`audio-player/credit.js`) at the same moment the read credit is granted, so it counts WHOLE recordings (a multi-part letter counts once, when its last part ends).
- On restore, `plays` takes a conservative lower bound from `recent.length` when the field is absent (`:136`); `completions` gets NO inference — a pre-counter library holds no evidence about what ever reached its last second, and an invented number would be a lie about the reader's own listening.

**Recents policy (post-C2-A/W1)**: `recordPlayed()` (`:218`) moved out of `_start()` and onto `_countPlay()`'s four user-initiated entry points (`audio-player/credit.js`). It had fired on every auto-advance, so one Genesis evening flushed all 30 rows AND repointed "Resume last" at a chapter nobody chose. The shelf answers *what did I put on* — a decision, not a track boundary. The two counters are isolated inside `_countPlay` in nested try/catch: a failing shelf write must not cost the play count, and neither may stand between a tap and audio.

**Continuation (C2-A/A1)**: a shelf row or "Resume last" is one Track, and used to play as a queue of ONE. `_locateTrack()` (`:1569`) now finds that recording in the LIVE manifests by its immutable URL and `playTrack()` (`:1768`) rebuilds around it — a Bible chapter gets its book from that chapter forward, a letter its collection forward on the exact rendition and part the row names. Only a URL no manifest carries any more (a legacy whole-book asset, a retired recording, a range compilation) still plays alone.

### 23.8 The read-credit bridge

A recording played to its end counts like a read (owner directive 2026-08-09). `_notifyListened()` (`audio-player/credit.js`) fires from `'ended'` BEFORE `next()` advances; range-compilation sections carry `key: null` and never notify. **Two completion grains, because the corpus has two:**

- a LETTER is one recording that may be split across parts, so it scores when its LAST part ends — the same-key guard against the following track is what waits for it;
- a BIBLE CHAPTER is a whole recording of its own. Every shipped edition is per-chapter and a book's chapters all share one key, so the letter guard credited a 50-chapter book exactly once, and only when the queue happened to hold the whole book. Bible tracks therefore notify **per track**, independent of queue shape, carrying the chapter parsed from `partLabel` (`_chapterOfTrack`, `:672`).

The App side is `window.__votAudioListened(volKey, itemId, chapterNum, planRun?)` in `hooks/useMarkAsRead.js:243` — a fail-quiet window bridge, never an import across bundles. A `bible-*` volKey resolves into the SAME chapter key space `BibleChapterView`'s own mark-as-read writes (`v1:<bookId>:<chapter>`), so a listened chapter checks its index card, counts toward the Scripture-chapter milestones and records a reading day for the streak. A whole-book legacy recording names no chapter: it counts as finished in the Listening Library but claims no chapter read. Letters resolve through `COL_BY_KEY`'s `readKey`, which has no `bible-*` entry — that mismatch was the whole defect.

### 23.9 The native media card

Android only, and the JS player stays the single source of playback truth in both directions.

**Out** — `_syncNative()` (`audio-player/media-session.js`) pushes `(title, artist, isPlaying, position, duration, rate)` through `AndroidBridge.setAudioNowPlaying` (`AppInterface.kt:150`) to `AudioKeepAliveService`'s `MediaSessionCompat` + MediaStyle notification. It is **edge-driven**: called from `_mediaSession`, `_syncMediaSessionState` and the transport edges, and deliberately NOT from `_syncMediaSessionPosition`, which runs at 1 Hz off `timeupdate` (the call site says so). The card's second line is `_cardArtist()`: a Bible chapter names its EDITION, because those tracks carry no reader and all three editions would otherwise read "The Volumes of Truth" alike.

**Back** — the service's `commandSink` (`AudioKeepAliveService.kt:360`, wired in `MainActivity.kt:506`) forwards `(cmd, posMs)` over `JsBridge` as `window.__votMediaCommand` (`JsEvent.kt:56`), received by `_installNativeTransport()` (`audio-player/media-session.js`). `pause` goes through `pauseIfPlaying()` and `play` resumes only when paused; only the notification's own button sends `toggle` (v02-audio-02, 2026-09-24: the platform MediaSession sends onPause for a media key, the Assistant, Wear or a car head unit whatever the state, so the old everything-through-`toggle()` started playback on a Pause while paused). A bad command can never crash the player.

Pause keeps the card alive (keep-alive releases only on idle; the paused notification detaches from the FGS so it is swipeable, and swiping stops the service). Separately, `_setAudioActive()` (`:226`) is the keep-alive edge that lets the WebView keep playing with the screen off.

### 23.9b `offline-songs` — songs kept on this phone (IDB v12)

`stores/offline-songs-store.js` (bundle-b, the `OfflineSongsStore` global): `id → { id, blob, bytes, sha256, keptAt }`, written only by `utils/song-keep.js` (docs/AUDIO-MANAGER.md, "Kept on this phone"). It is the one store besides `meta` that the backup skips, on purpose: it holds BYTES (up to gigabytes) the reader can fetch again. The seven legs, as landed: STORE_NAMES + DB_VERSION 12; `idb-adapter.test.js` (a Blob round trip); `_entry-b.js` import + window map; no STORE_SHAPES entry (nothing restores into it; the comment says so); no SettingsScreen export entry (comment beside `vot-audio-library`, whose record carries `songKept`, the list that does travel); not in `USER_DATA_STORES` (comment); `user-data-parity.test.js` exempts it by exact name beside `meta` and pins that `songKept` rides `vot-audio-library`. In the Android app the bytes live in the native OfflineAudioStore instead (ExoPlayer cannot read a `blob:`); this store stays empty there.

### 23.10 Prefetch, and what it must never warm

`_maybePrefetchNext()` (`audio-player/prefetch.js`) loads the next queued recording that needs the network into a second, detached element and **holds it there** — skipped on Save-Data / 2g / a poor connection or while the current track is still filling. At the seam `_start` takes that element (`_takeAhead`) as the player's `_el`, and the one that has played loads the recording after it; `_listen` attaches the engine's listeners to both and hears only `_el`. Do not go back to letting go of it and trusting the HTTP cache: GitHub redirects to a signed address that changes every one to three minutes and is the cache's key, so a letter's length later the copy is never found (9.9 s to the first sound, against 0.27 s from the held element, 2026-12-23). Safari lets an element sound only once a tap has reached it (`_needsTap`), so there a tap while the player is up readies the spare with an empty `load()` (`_readySpare`), only a readied element loads ahead, and one that is refused all the same (`NotAllowedError`) gives way to the element that has played (`_takeBack`). Offline, a held recording that came in whole counts as on the phone (`_unreachable`). The one hard exclusion is a prefix test for `AUDIO_BIBLE_RELEASE_PREFIX`: whole-book tracks are 30–260 MB, so loading one ahead is a full audiobook download. Every shipped edition is per-chapter and loads like a letter.

### 23.11 Where audio touches the reading surface

Read-along's follow-scroll is the **fifth** sanctioned writer of `.screen-scroll`'s `scrollTop`, and the lease it obeys is documented in two places that must stay in agreement: the block in `hooks/use-autoscroll.js:18-31` (which enumerates all five) and `ui/components/ReadAlongHighlight.jsx:23-54` (which states the three ways follow-scroll yields). Full map in **§22**; the transport itself in **§20.1**. At most one writer may write at a time — read both blocks before adding a sixth.

---

## Section 19 — Deep-dive audit & fixes (2026-05-09)

Comprehensive 5-agent parallel audit of the entire app: data formats, renderer code quality, CSS, navigation/state, and cross-cutting concerns. Found 48 issues across 5 severity tiers.

### 19.1 Bugs fixed (items 1-5)

| # | Bug | Fix |
|---|---|---|
| 1 | `.link-sidebar-overlay` referenced `selSheetBackdropIn` but keyframes are named `selectSheetBackdropIn` — fade-in animation was silently broken | Changed animation name to `selectSheetBackdropIn` |
| 2 | Garden view used `var(--font-cinzel)` and `var(--font-garamond)` which were never defined in `:root` — garden elements got browser default font instead of Cinzel/EB Garamond | Added `--font-cinzel` and `--font-garamond` to `:root` CSS variables |
| 3 | `wtlb-one-entry`, `wtlb-two-entry`, `blessed-entry`, `holy-days-entry` screens had no startup validation — app could reload to blank screen if `vot-state` saved one of these with stale `letterId`. Also: `garden-view` with null `gardenPage` was unvalidated | Extracted `_validateTabState()` function, applied to both legacy single-tab state AND each tab in multi-tab `saved.tabs[]` array |
| 4 | `WtlbEntryView` had its own `wtlb-scroll-${id}` localStorage scroll system racing with the App-level `tab.scrollPositions` system | Removed WtlbEntryView's independent scroll persistence entirely |
| 5 | `navigateToLink` (LinkSidebar card tap) bypassed `fromLetterStack` — navigating via cross-reference link produced no back-pill, Android back went to volume index instead of source letter | Refactored `navigateToLink` to use a ref-based deferred pattern: stable `useCallback` shell reads `_navToLinkRef.current` |

### 19.2 Architectural improvement: _validateTabState

The startup validation was previously inline in `saved = useMemo(...)` and only ran on the legacy single-tab `s` object. Multi-tab users could have invalid tab states that bypassed validation entirely.

New `_validateTabState(s)` function runs on both `s` (legacy) and each `s.tabs[i]` (multi-tab). Covers all 44 screen states.

### 19.3 Full audit findings inventory (items 6-48)

**Fixed (2026-05-09, second pass):**

| # | Issue | Fix |
|---|---|---|
| 8 | Two independent OT book-set definitions | `bookCategory()` now falls back to `OT_BOOK_IDS` (derived from `BIBLE_BOOK_LIST`) when available; inline Set kept as early-load fallback |
| 9 | `bookCategory()` rebuilt Set on every call | Hoisted `_OT_BOOKS_INLINE` to module scope |
| 10 | `tabField()` created new setter references every render | Cached setters via `_tabSetters` ref + `_uatRef` for stable identity |
| 11 | `useEffect` without dependency array (`__onDwellCommit`) | Added `[commitDwellNow]` dependency |
| 12 | `__closeSheet` stacking fragile in 3 components | ChapterView, WtlbEntryView, LetterView all converted to save/restore pattern |
| 13 | `navOrigin` missing `studyId`/`studyChapterId` | Added both fields to goSettings/goHistory capture and goNavOrigin restore |
| 15 | `__onReadingComplete` duplicated in 4 views | Extracted `useMarkAsRead(enabled, callback)` hook; 4 call sites replaced |
| 18 | Dead code `matthewTile = null` + 4 render sites | Removed variable and all 4 createElement wrappers in ScripturesHome |
| 19 | `findBook()` name collision (module-scope vs describeTab local) | Renamed local lambda to `resolveBook` in describeTab |
| 21 | Unused search exports (SYNONYM_MAP, SYNONYM_GROUPS, stemWord, phoneticKey) | Removed from search-data.js exports |
| 22 | `parseInt` without radix | Added `, 10` to all 11 occurrences across parseRefStr, buildSourceEndpoint, findEntryContext, parseRefRanges, renderLine |
| 23 | Silent empty `catch` in CachedStore._save | Added `console.warn('localStorage write failed for', storageKey, e)` |
| 24 | Duplicate `.section-block`/`.section-heading` CSS rules | Removed first set; kept canonical set in Bible reader section |
| 25 | Empty CSS rule blocks | Commented out `.letter-list-item`, `.letter-body`, `.search-screen` |
| 26 | Unused `@keyframes` | Removed `fadeUp`, `fadeIn`, `homeHeroIn`, `homeOrnIn` (confirmed zero CSS/JS references) |
| 27 | Unused CSS variables `--bg4`, `--study-bg` | Removed from both `:root` and `body.light` |
| 28 | `--gold-border-faint` referenced but never defined | Simplified to `var(--gold-border)` |
| 30 | Raw hex colors | Defined `--link-blue` (#6cb4dc dark / #4a90b8 light) and `--accent-pink` (#f48fb1 dark / #c2185b light) CSS variables; replaced 7 hex usages. Also replaced 3× `#e6dece` → `var(--bg3)` and 1× `#ede7d8` → `var(--bg2)` in body.light rules |
| 40 | `fromLetterStack` unbounded growth | Added 50-entry cap in `pushFromLetter` |

**Reviewed, deferred with rationale:**

| # | Issue | Rationale for deferring |
|---|---|---|
| 6 | `LETTERS` naming in volume-two.js | COLLECTIONS registry handles via `globalName: 'LETTERS'`. Rename touches data file + all references — large mechanical change, no functional bug |
| 14 | InlineNotes/StudyPanels ~90% identical | Different CSS class prefixes + StudyPanels has group wrappers with titles |
| 16 | Bottom-nav card duplication | Differ in data shape (entry.id vs chapter.num, boundary label variants) |
| 17 | Scripture sheet duplication | 98% similar but verse lookup strategy differs (pre-computed vs IIFE) |
| 20 | Stale Unicode superscript stripping | Harmless defensive code. Guards against data regressions |
| 29 | ~50 distinct font-size values | Informational. Consolidation = large CSS refactor with visual regression risk |
| 31 | `transition: all` on 30 elements | Changing to explicit properties risks visual regressions |
| 32 | z-index gaps (600→8000) | Intentional separation between content layers and overlay layers |
| 33 | `!important` flags (~34 declarations) | Each has legitimate specificity reason. The 4 stripping rules on `.hl-note:not(.is-active)` are the best candidates for future cleanup via `:where()` or `@layer` |
| 34 | Quoting style split (V2 unquoted vs JSON-quoted) | Cosmetic. No functional impact |
| 35 | Trailing commas in bible-lsv.js / bible-ylt.js | Valid JS. 4.7MB files each. Cosmetic only |
| 36 | Minified vs pretty-printed | Informational |
| 37 | Missing videoMusicUrl in some collections | Data completeness issue. Some letters genuinely lack video music URLs on the live site |
| 38 | `seeAlso` used exactly once | Informational. Working correctly |
| 39 | `metaAddendum` two linking patterns | Both patterns (`metaAddendumLink` + `metaAddendumInternal`) serve different purposes. Working correctly |
| 41 | No focus traps on modals/sheets | Accessibility improvement. Complex to implement across all modal/sheet components |
| 42 | Limited keyboard navigation | Accessibility improvement. Complex |
| 43 | Three `setInterval` polls for scroll container | Polls wait for `__scrollEl` global (set by React ref callback). Polls are cheap (300ms, single ref comparison) |
| 44 | `-webkit-overflow-scrolling: touch` deprecated | Harmless. Removing could break momentum scrolling on older iOS WebViews |
| 45 | React 18.2.0 one minor behind | Upgrade carries risk for zero functional gain in this app |
| 46 | Hidden Manna not in search token map | Intentional by design. The claim was aspirational until 2026-09-03 (search-1): the index builder folded Hidden Manna's titles and bodies into the full-text index, and the SRCH_GROUP_META row rendered them under a "Hidden Manna" heading in Search's default All view — only the filter chips hid it. The builder now emits nothing for it, `MS_INDEX_VERSION` m2→m3 discards every cached index that still holds it, and index-builder.test.js pins the absence with the corpus loaded |
| 47 | 17 `window.*` globals | These are the React↔imperative bridge for Android WebView back handler, scroll container, and inter-component communication |
| 48 | Magic timeout values | Informational. Named constants would help readability but change no behavior |

### 19.4 Key architectural insights from the audit

**One search engine:** `VotSearchMini` (MiniSearch, bundle-d) answers the Search page and the link sheet (18.13), its suggestions while typing with it (`search/suggest.js`, the names in the same index).

**`navigateToLink` vs `openInAppLetter`:** Both navigate to letters, but from different UX flows. `openInAppLetter` handles footnote tap-throughs (knows the source letter title for back-pill label). `navigateToLink` handles cross-reference link card taps (source may be Bible, study, or letter — no guaranteed source title). Both now push onto `fromLetterStack`.

**Event listener cleanup is solid** — all addEventListener/removeEventListener pairs are properly balanced. No memory leaks from event listeners.

**Accessibility is reasonable** — proper `aria-label` usage, semantic `<button>` elements, good color contrast (10.5:1 dark, 5.2:1 light). Main gaps: no focus traps on modals, limited keyboard navigation beyond browser defaults.

---

## Lazy corpora — the contract, the one race class, and why it stays (2026-08-04; code half reversed 2026-10-13)

Three lazy loaders hang off `window`: `__bibleCorpus`/`__loadBibleCorpus` (BOOKS), `__matthewCorpus` (MATTHEW), `__votCorpus` (the letter corpora). Each is idempotent and **async-notify-only** — it never bumps state synchronously, which is what makes the render-phase kick inside `_corpusView` safe. (The four screen loaders `__screensE`..`__screensH` were retired on 2026-10-13, lz1: that code ships in bundle-d now.)

**The rule.** `useLazyBundles` subscribes App() to all three versions, so anything read **during render** self-heals when a corpus lands. The one shape that does NOT self-heal is an **effect that reads a corpus and has a dependency array not containing a corpus signal**: it fires once, finds the global absent, returns, and never runs again — a corpus arriving changes none of its deps. That is precisely how Bible/Matthew/study visits were being dropped from History before this session.

So: **any effect that reads a lazy corpus (directly, or through `_findLetter` / `getStudyById` / `findEntryContext` / `_allBooks` / `_matthew`) must either have no dependency array or carry its own retry.** As of 2026-08-04 exactly three effects read one: `use-android-back.js` (dep-less; registers a handler that reads at event time), `use-nav-history-tracking.js` (dep-less + a `recordedKeyRef` fire-once guard), and `use-reading-position-nav.js`'s arm effect. That one later gained place deps and stopped self-healing (a study chapter restored before BIBLE_STUDIES landed was never armed), so since sweep v14 (2026-10-15) it no longer reads the corpus itself: the study's read key is resolved during render and carried as a dep (`studyArmKey`), which is its corpus signal. No `useMemo`/`useState` initializer captures a corpus. `SearchScreen` `Promise.all`s all three corpora before `E.init()`, so the index can never be built against a partial corpus.

**Is lazy loading still warranted?** Measured, not assumed (desktop Chrome, local server; the timings are the 08-04 build's, the sizes are 2026-10-14's):

| | bytes | starts at |
|---|---|---|
| boot path: bundle-a + b + c + d | **1,834 KB raw / 566 KB gzip** since lz1 (960 KB on 08-04, 1,156 KB just before lz1) | 29–53 ms → **DOMContentLoaded 65 ms** (08-04, at 960 KB) |
| `bundle-a-vot` | 2,208 KB | 79 ms (after interactive) |
| `bundle-a-bible` | 4,878 KB | 123 ms (after interactive) |
| `bundle-a-matthew` | 533 KB | only when a Matthew surface asks |

**Data: keep it lazy.** Laziness removes ~7.6 MB from the first-paint path while still delivering the corpora within ~60 ms of interactive — and a mid-range Android WebView parses JS several times slower than this desktop measurement, which is the environment the boot budget actually exists for (the Q8 work that created these bundles took bundle-a from 11.7 MB to ~816 KB). Home no longer pre-warms the Bible corpus on open (it did on 08-04): it warms one corpus only as the reader approaches that card (`warmDestination`), and Surprise loads them on its tap, so a session that never heads for the Bible never parses it. Making the corpora eager loses everywhere: the 2026-10-13 experiment put Home at +301 ms and the heap at Home from 3.5 to 14.6 MB. The translations (32.9 MB) and the meaning-search model (~70 MB) could not load at boot anyway.

**Code: not split any more (2026-10-13, Corbin's ruling; D:/AgentBackbone/reports/lazy-loading-2026-10-13/memo.md).** The screen bundles e–h (Settings, Search + MiniSearch, Garden, the tour, the Scripture Web, the Personal Study / journal / Studies / Matthew screens, the Listening Library) and their four `screens-*.min.css` sheets were folded into bundle-d and app.min.css. Splitting them bought ~60 ms on Android and cost, in four months, one shipped bug (Notes, Bookmarks, History and the Listening Library stuck on "Loading…"), two mixed-build races on a service-worker takeover, an 8 s stall on a hung stylesheet and red mains from the CSS split tool. The phone gate before the merge (S22, daily build, `am start -W` TotalTime to the first painted frame, 10 cold starts per side interleaved): cold boot to Home 468 → 472 ms, relaunch into a saved reader tab 433.5 → 443.5 ms (limit was +150 ms). The PWA pays once: 229 KB gzip more before Home on a first visit. An old page that asks the new service worker for a retired `bundle-[e-h].js` gets a one-time reload onto the new build (`RETIRED_SCREEN_FILE` in service-worker.js), so a tab open across the deploy never shows "Couldn't load".

## Section 6 — Critical rendering paths

### 6.1 Footnote tap behavior

- **The number.** `Segments` draws an `fn` segment as a raised gold numeral (`.fn-ref`, no ring, no height of its own); its `::after` is what a finger lands on.
- **The card.** A tap opens `NoteCard` (`src/ui/components/NoteCard.jsx`), the one card for every footnote number, inline reference (letters, WTLB, The Blessed, Holy Days, Answers, Matthew's study notes). The page stays live behind it: no backdrop, no focus trap. A tap on the words puts it away and does nothing else; a tap on another number shows that one; scrolling the number out of sight, a selection, Escape, Back or a drag down close it. `hooks/use-note-place.js` owns that and glides the page when the card would cover the number.
- **What it says** comes from `utils/note-view.js` (the reference's heading, its passages, a pointer's words) and `utils/note-links.js` (`noteFace`: verse, letter, topic, study, web page or plain words). A reference inside a prose note opens over it, with a Back.
- **Its actions**: Read chapter (`hooks/use-go-to-ref.js`, retries while the lazy Bible lands), Compare (`EditionCompare`), Scripture Web (`utils/web-doors.js`), Read letter / entry, Open topic / study, Open the web page, In the text / Back to list.
- **The list** (`FootnoteListSection`): each note's number, name and first lines (`--fold`; a note that would hide less than three more stands whole). A tap opens it where it stands, with the card's own words and actions (`NoteParts.jsx`, shared by both); its name folds it again; "Expand all" does every one. What was opened stays open while the app runs. "In the text" shows the number with its card, whose "Back to list" returns.
- From 1420 px (`useRailMode`) the card stands beside the page and stays until it is closed.

### 6.2 NKJV scripture text resolution

- Primary: per-letter `nkjv` dict on the letter object (`nkjv?.[fn.ref]`)
- WTLB fallback: per-entry `entry.scriptures` first, then global `WTLB_SCRIPTURES` (from `wtlb-scriptures.js`)
- Fallback for Bible chapters: `lookupVersesFromBooks(ref)` walks `ALL_BOOKS` to find verse text
- **PRINCIPLE per user**: footnote NKJV text should be **hardcoded into the letter's `nkjv` dict**. Only translation-tagged refs (e.g. "Psalm 113:7 (ASV)") should depart from NKJV. **No lookup scripts.**

### 6.3 Verse-number gold "inlay" (`<sup class="verse-sup">`)

- Created in `VerseWithNumbers` (`src/ui/components/VerseWithNumbers.jsx`).
- ✅ Multi-verse path (`splitIntoVerses` succeeds): emits `<sup class="verse-sup">N</sup>` followed by text
- ⚠️ Single-verse fallback: just emits `<span>{cleaned}</span>` — no gold inlay
- ⚠️ Strategy 1 fallback (sentence-boundary split): never wraps superscripts in gold

### 6.4 Cross-letter navigation

- Next and Previous — `pageEnds(place)` in `utils/reading-order.js` (18.17). No letter carries its neighbours.
- `metaAddendum` — three branches: `metaAddendumLink` / `metaAddendumInternal` / `metaAddendumUrl`
- `relatedTopics` — links to answersonlygodcangive.com or in-app
- `addendum` "Also Read" card
- All tap-through must go through `openInAppLetter` so the back-pill is wired

### 6.5 Audio/video links

- `audioUrl` → "♪ Audio Recording"
- `soundcloudUrl` → "♪ Listen on SoundCloud"
- `videos[]` → ▶ each label
- `videoVoiceUrl` → ▶ {videoVoiceLabel || "Video (with voice over)"}
- `videoMusicUrl` → ▶ "Video (excerpts set to music)"
- "YouTube channel" under a letter with a video, or as the letter's `channel` says (docs/DATA-FORMATS.md)
- An entry of Words To Live By and a contents page (`contents-links.js`) draw the same rows: `LetterWebLinks`, `RelatedGroups`

### 6.6 BUG TAXONOMY — data-corruption patterns (D1–D10)

The user's first batch of screenshots revealed these *categories* of data corruption. **The fix is in the data, not the renderer** (per user: "fix the foundational data so that isn't even a thing anymore"). All historical instances have been fixed (see HISTORY §14); these patterns remain documented because they CAN recur when adding new content. Agents adding or auditing data files must look for and repair these patterns.

| # | Pattern | Visible symptom | Root cause | Repair |
|---|---|---|---|---|
| **D1** | Ref string contains the entire verse text | The note card shows the full verse twice, once in its heading, once as its body | `"ref": "Book X:Y NKJV (corrected): 13 ...verse text..."` with the same long key in `nkjv` dict | Strip ref to just the citation; put verse text only in the `nkjv` dict value |
| **D2** | Verse numbers render in white italic, not gold sup | "9. 10. 11. 12. 13." appear as plain inline body text (cream italic) | Source `nkjv` value uses unusual prefix or has bracketed editorial note, so Strategy 0 marker regex `(?:^|(?<=\s))(N)\.\s+` fails → falls through to Strategy 1 sentence split which never wraps in `<sup>` | Reformat the nkjv value to clean `"9. text 10. text..."` form (decimal dot, single space, no editorial brackets between markers) |
| **D3** | Defunct `[N]` rendering as plain bracketed body text | "I AM COME [1] - I have come..." with `[1]` in regular cream | Source segment is `{ "t": "text", "v": "I AM COME [1] - ..." }` — bracket markers were never converted into `{ "t": "fn", "v": "1" }` segments | Split the text segment, insert `{ "t": "fn", "v": "N" }` segment, ensure preceding/following text has correct spacing |
| **D4** | Translation-tagged ref shows label only, no verse text | Footnote header says "John 14:6 (CJB)" with empty body | `"ref": "John 14:6 (CJB)"` exists in `footnotes` but the `nkjv` dict has key `"John 14:6"` (no tag), or has no key at all | Add `nkjv` entry keyed exactly as `"John 14:6 (CJB)"` with the CJB translation text. **Tagged refs MUST use that translation's text**, not NKJV |
| **D5** | Doubled verse markers in scripture text | `²⁰20. ²¹"I do not pray... 22. ²²And the glory..."` — both Unicode superscripts AND text `N. ` markers | Source nkjv value was concatenated from two formats (bolls.life Unicode + a manual fix that added `N. `) | Use ONE format: `"13. text 14. text 15. text"` (decimal dot, no Unicode supers). Strip all Unicode `⁰-⁹` from nkjv values |
| **D6** | Doubled superscript without text duplication | `³² text. ³³ text. ³³ text.` — same verse number rendered twice in superscript | Source nkjv value has a verse split into multiple parts each prefixed with the same superscript | Merge each verse's parts into one segment so each verse number appears once |
| **D7** | Ref/cite parser glitch | Eyebrow shows "SCRIPTURE REFERENCE · 19:12 1" / Title shows "Corinthians 7:32-35" (the leading "1 " was eaten) | A `{{ref:1 Corinthians 7:32-35}}` got chunked at "1 " somewhere upstream; the data may have a stray leading "1 " or the ref dict key is wrong | Verify ref keys are EXACT match between footnotes' `ref` and the `nkjv` dict key; use `"1 Corinthians 7:32-35"` consistently |
| **D8** | Glued text near refs | "Shouldeverruntogether[Matt 4:4]" — no space between body and ref | WTLB / Blessed source text is `"...together{{ref:Matt 4:4}}..."` with no space before `{{ref:` | Add a single space before `{{ref:` and `{{nav:` tokens during the sweep |
| **D9** | Compound refs not split | `"Isaiah 40:13; Romans 11:34"` shown as one long unsplit chunk | Compound refs should be pipe-separated with em-dash: `"Isaiah 40:13 — verse text \| Romans 11:34 — verse text"` | Reformat compound nkjv values; if multiple separate footnotes are wanted, split into separate `"1": {ref:...}, "2": {ref:...}` entries |
| **D10** | Mixed footnote affordances | Same footnote shows BOTH a numbered gold bubble AND a plain inline link | Source data has the same ref both as a `{type:"note", link:..., url:...}` and as a numbered scripture footnote | Pick ONE: scripture footnote (bubble) OR cross-reference note (a number whose card opens with `seeAlso` link). Never both for the same content |

### 6.7 Renderer guardrails (defensive only)

- Unicode-superscript strip in scripture rendering: `replace(/^[⁰¹²³⁴⁵⁶⁷⁸⁹]+\s*/, "")`. Harmless defense; rely on data being clean.
- `Segments` collision guard injects a leading space for Volumes (Format A). WTLB/Blessed (Format B) has no equivalent; fix at data level.
- The `ann.style` defensive fallback guards were removed in P5f (one-shot annotation migration makes them unreachable).

---

## Type scale (2026-08-04) — one ladder, one setting

Every font-size in the app names a token from a single 13-step ladder declared once in `app.css :root`. Before this, 590 declarations across 15 files used **103 distinct hand-picked values** — ten of them between 8.8px and 10.9px, in two unrelated families (decimal in `app.css`, 16ths-based in the injected journal styles). A reader who raised Text Size for a letter still met 8.8px type in Settings.

| family | form | scales with Text Size? | use |
|---|---|---|---|
| `--fs-10` … `--fs-48` | rem | **yes** (root `--font-scale`) | all content + UI type |
| `--fsc-10` … `--fsc-48` | px | no | nav / floating chrome + glyph icons |

Steps: 10, 11, 12, 13, 14, 15, 16, 18, 20, 24, 30, 36, 48. **The number is the px size at scale 1**, so ordering is obvious in a diff. `--fs-16` is the body/reading anchor. **`--fs-10` is a hard floor** — nothing renders below 10px at scale 1 (the owner's audience is older readers; that floor was the one snap that moved type *up*).

- **`--fsc-N` are the chrome twins of `--fs-N`.** The chrome-pin block at the END of `app.css` re-states nav/floating chrome in px so Text Size can't balloon the top nav or the ‹ › pagers (owner: "must NOT expand icons"). That block used to restate hand-computed decimals (`0.56rem` here, `8.96px` there) which could silently drift; both sides now name the same step.
- **Exceptions, deliberate:** `em` font-sizes (verse sups, the external-link ↗ marker, inline refs — parent-relative BY DESIGN so they follow whatever they sit in) and the three `clamp()` fluid headings (ends are tokens; the vw term between them is the point).
- **Enforced:** `tools/check-type-scale.js` (npm `check:type-scale`, pre-commit + CI) fails on any literal rem/px font-size outside the ladder's own declaration. Need a size that doesn't exist? Add the step — and its `--fsc-` twin — in `:root`.

## Every custom property must be declared (2026-08-10, C2-D [D8])

An undeclared `var()` does not degrade — it **deletes the declaration**. The reference resolves to the guaranteed-invalid value, the whole declaration becomes invalid at computed-value time, and every longhand falls to `unset`; for `border-style` that is `none`. `border: 1px solid var(--border)` therefore computes to `none 0px`, not to a default colour.

That shipped. **`--border` was referenced 13 times** — `app.css` ×4, `styles/journal-styles.js` ×6, `HighlightsScreen.jsx` ×3 — and declared nowhere, so none of those borders had ever painted (probed live in the preview before the fix). Two were worse than cosmetic: `.hlx-search` and `.jrn-search` declare their focus ring as a *border-colour* change, and a border that does not exist cannot change colour, so both search boxes had **no focus indicator at all**; the unselected Highlights type chips read as bare text rather than chips. It is now declared beside `--gold-border` as the quiet neutral twin — `rgba(200,164,86,0.16)` dark (the hairline the audio-library cards and shelf rows already draw) and `rgba(110,98,76,0.18)` light (the picker header/footer's).

**`tools/check-css-tokens.js`** (npm `check:css-tokens`, pre-commit + CI) generalizes what `check-type-scale.js` did for `--fs-*` only: any `var(--name)` **with no fallback** whose name is never declared fails the build, naming every reference site. Three things count as declaring it — a `--name:` anywhere in the scanned tree (including JS-injected stylesheets and `index.html`), or a `style.setProperty('--name', …)` call, which is **discovered rather than allowlisted** (`--font-scale`, `--keyboard-height`, `--card-ar`, `--inset-top`, `--inset-bottom` all arrive that way and needed no listing). `var(--name, fallback)` is deliberately not flagged: a fallback IS the author saying what absence means, and it keeps the declaration valid. Block comments are blanked before scanning, so prose naming a token is not a violation.

## CSS variables reference

- `--fs-10` … `--fs-48` / `--fsc-10` … `--fsc-48` (the type scale — see above; never inline a literal font-size)
- `--gold`, `--gold-bright`, `--gold-dim`, `--gold-border`, `--gold-faint`, `--gold-glow`
- `--border` (the quiet neutral hairline — cards/pills/inputs that want an edge without announcing it; `--gold-border` is the loud one)
- `--cream-dim`, `--bg`, `--bg3`
- `--tap-ref`, `--tap-ref-sub`, `--tap-ref-active` (inline scripture ref colors)
- `--link-blue` (#6cb4dc dark / #4a90b8 light)
- `--accent-pink` (#f48fb1 dark / #c2185b light)
- `--font-cinzel`, `--font-garamond`
- `--inset-top` (injected by Android `MainActivity.injectInsets()`)

Verse numbers MUST be `var(--gold)`. Body text is `--cream-dim`.
