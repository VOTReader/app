# window.__ Bridges — Registry

Imperative escape hatches between the esbuild bundles (b: stores and hooks,
c: the renderer, d: the screens, sheets and `App()` from `src/app.jsx`), the
inline scripts left in `index.html`, and the Kotlin host. The bundles are
separate IIFEs, so module state does not cross between them; a bridge does.
A bridge is a property on `window` whose name starts with `__` (and the
back press's `handleAndroidBack`), set by one side and consumed by the other.

**Why this file exists.** The compiler checks a bridge's name and
nothing else. `npm run typecheck` refuses a `window.__x` read that
nothing sets: the generated `interface Window` in
`tools/globals.generated.d.ts` names every property the page, the
Kotlin host or a tool puts on `window` and has no index signature, so
`window.__gohome` for `window.__goHome` fails the commit. (A read
through a cast, `/** @type {any} */ (window)`, or in a `@ts-nocheck`
file is not checked.) What a bridge takes, returns and when it is
bound is written only here — without this inventory, the next session
that adds or removes a bridge has no way to verify both sides match.

**Discipline.** When you add a bridge, add an entry here. When you
remove one, delete the entry. When you rename one, update both
ends *and* this file in the same commit. Grep this file by name
before touching either side. `tools/check-bridges.mjs` (run by
smoke-lite) fails when a bridge the code sets or Kotlin calls is not
listed here, when an entry here is no longer set or called by anything,
or when a Setter line names a file that does not exist;
`tools/kt-events-check.mjs` fails when Kotlin calls a page function
the page never defines.

**Format.** One subsection per bridge. The **Setter** line is the
authoritative file/line where the assignment happens; **Cleanup**
is the restore-form (or "none" if it's a stable lifetime); **Consumers**
lists every place that reads/calls it. Line numbers drift; the file is
what the gate checks.

---

## 1. Sheet orchestration (10 — seven in `src/hooks/use-sheet-orchestration.js`, three in `src/hooks/use-link-picker-orchestration.js`)

These are all `useEffect`-bound, all cleaned up via `delete window.__X`,
all assigned exactly once each in their hook. `useSheetOrchestration` calls
`useLinkPickerOrchestration`, and each hook's header comment enumerates its
own bridges — this section mirrors them for greppability.

### `__openNote`
- **Setter:** `src/hooks/use-sheet-orchestration.js:133` — `() => { window.__openNote = openNoteSheet; return () => { delete window.__openNote; }; }`
- **Cleanup:** `delete window.__openNote` on hook teardown
- **Consumers:** `renderer/annotation-engine.jsx:280,579` (tap on a note icon), `ui/sheets/SelectionToolbar.jsx:647,671` (tap on a note icon or a note mark), `ui/screens/HighlightsScreen.jsx` (⋯ on a highlight that holds a note)

### `__openLinkPickerForTarget`
- **Setter:** `src/hooks/use-link-picker-orchestration.js:114`
- **Cleanup:** `delete window.__openLinkPickerForTarget` on teardown (:117)
- **Consumers:** `utils/journal-link-picker.js:8,12` (calls it), `ui/sheets/JournalInsertSheet.jsx:48,49` (checks it before Insert > card/excerpt link)

### `__openLinkSidebar`
- **Setter:** `src/hooks/use-link-picker-orchestration.js:121` — `delete` on cleanup
- **Consumers:** `renderer/dom-links.js:167` (inline link-icon tap)

### `__showAnnChip`
- **Setter:** `src/hooks/use-sheet-orchestration.js:134` — `delete` on cleanup
- **Consumers:** `ui/sheets/SelectionToolbar.jsx:676` (tap on a highlight/underline/squiggle mark that has no note), `ui/screens/HighlightsScreen.jsx` (⋯ on its row)

### `__showMultiNote`
- **Setter:** `src/hooks/use-sheet-orchestration.js:135` — `delete` on cleanup
- **Consumers:** `renderer/annotation-engine.jsx:279,577` (a merged note icon over more than one group), `ui/sheets/SelectionToolbar.jsx:646,670` (a merged icon, or overlapping note marks under the tap)

### `__openBookmarkPopover`
- **Setter:** `src/hooks/use-sheet-orchestration.js:136` — `delete` on cleanup
- **Signature:** `(id)`, any record of the page's bookmark (BookmarkStore.get)
- **Consumers:** `ui/components/ChapterBookmarkBtn.jsx` (a tap on the lit ribbon, and the plan bar's Bookmark options)

### `__bookmarkEdit`
- **Setter:** `src/hooks/use-sheet-orchestration.js:153` — has a follow-up call at :226 on the same hook
- **Consumers:** `ui/sheets/BookmarkPopover.jsx` (Edit)

---

## 2. Sheets and Android Back: the modal registry (no window slot)

Retired 2026-12-02 (hooks-1): the `window.__closeSheet` slot, where each
sheet saved the previous closer and put its own. Every sheet that used it
was already in the modal registry (`hooks/use-modal-registry.js`), either
by its own `useModalRegistry` call (PlayerSheet, SelectSheet, ActionSheet,
ChoiceSheet, the scripture sheets in ChapterView / LetterView /
WtlbEntryView) or through its host (`AppShellSheets.jsx`: LinkSidebar,
LinkPicker, VersePickerScreen, LetterExcerptPickerScreen,
BookmarkCreateSheet; `AppShellOverlays.jsx`: TabActionSheet).

- **Consumer:** `src/hooks/use-android-back.js` dismisses
  `modalRegistry.peek()` (the topmost open modal) and consumes the press;
  the web Escape dispatcher reads the same registry.
- **Why no window slot:** there is one registry, in bundle-b, handed to
  bundle-d as a global by `stores/_entry-b.js` (`modalRegistry`,
  `useModalRegistry`), so Back needs no per-sheet `window` handler. A new sheet registers with `useModalRegistry({ id,
  dismiss, active })`; nothing writes a back slot.

### `__screenBack` (screen-internal back interceptor)
- **Setter:** a screen, ONLY while Back has something to do inside it: `hooks/use-inner-back.js` (the inner pages of About, Settings, Reading plans and Notes, each a step of the browser's Back too, `noteInner`; the Garden with its bars put away), and the same effect written out in `AnswersHome.jsx` (`window.__screenBack = fn`; cleanup `if (window.__screenBack === fn) window.__screenBack = null`).
- **Consumer:** `src/hooks/use-android-back.js` — called right after the sheet / tabs-overlay checks and BEFORE per-screen routing; returns `"true"`-path when it consumed the press, so an internal navigation level (e.g. a drilled notebook → Notebooks list) is unwound before Back leaves the screen instead of skipping out to the parent.
- **Why a window slot:** the back router lives in bundle-b and the screen state in bundle-d; bundles don't share module state, so the interceptor rides on `window`, like `handleAndroidBack`.

---

## 3. Navigation glue (set by `App()` in `src/app.jsx`, its `useSearch` hook, and `buildScreenRoutes` in `src/ui/screen-routes.jsx`)

### `__goHome`
- **Setter:** `src/app.jsx:552` (a mount-only effect; assigns `goHome` from useNav)
- **Cleanup:** `delete window.__goHome` at unmount (:553)
- **Consumers:** `ui/components/HomeBtn.jsx:9`, `ui/components/FootnoteListSection.jsx:71`

### `__goSearch`
- **Setter:** `src/hooks/use-search.js:381` (useEffect with no deps, cleanup `= null` at :383)
- **Cleanup:** `window.__goSearch = null` on effect re-run
- **Consumers:** `ui/sheets/SelectionToolbar.jsx:1475` (Search-selection action), `hooks/use-desktop-keyboard.js` (`/`, and Ctrl/Cmd+F where the page has nothing of its own to find in)
- **Search switched off** (product-3): the setter leaves it `null`, so the keys find no way in.

### `__searchOff`
- **Setter:** `src/hooks/use-search.js` (the same effect as `__goSearch`): `true` while Settings' Search switch is off; cleanup sets `false`
- **Consumers:** `ui/sheets/SelectionToolbar.jsx` (drops its Search tile)

### `__songsBack`
- **Setter:** `ui/screen-routes.jsx` (`buildScreenRoutes`, reassigned every build: the Songs screen's Back while `screen === 'audio-library-songs'`, else `null`)
- **Cleanup:** the next build overwrites it (null off the Songs screen)
- **Consumers:** `hooks/use-android-back.js` (the `audio-library-songs` arm: pop one Songs frame from `audioColKey`, else leave by the navOrigin; `true` when the frame was no step for the browser's Back, `songsDepth`)

### `__journalEditorBack`
- **Setter:** `ui/screen-routes.jsx` (`buildScreenRoutes`, reassigned every build: the journal editor's Back while `screen === 'journal-editor'`, else `null`; the same function is the editor's Done)
- **Cleanup:** the next build overwrites it (null off the editor)
- **Consumers:** `hooks/use-android-back.js` (the `journal-editor` arm: a plan day's note returns to its plan, a new entry to the Journal list, else the entry's read-only view)

### `__openSongs`
- **Setter:** `ui/screen-routes.jsx` (`buildScreenRoutes`, reassigned every build: `(frames, label) => _openSongs(frames, { screen, letterId, label })`; on the Songs screen itself the frames go on top of its stack instead, so Back returns to the list, and a frame equal to the one already on top is dropped, W2-03; an empty label names the page it was opened from, W-03)
- **Cleanup:** none — the next build overwrites it
- **Consumers:** `ui/components/LetterSongs.jsx` (a letter page's SONGS FROM THIS LETTER card opens a song or the letter's verbatim songs, the `sung:<key>` list; Back returns to that letter, the back pill naming it); `ui/screens/SettingsScreen.jsx` (K1: Listening → "Songs kept on this phone · Manage ›" opens the Kept list; Back returns to Settings); `ui/components/SongPlayer.jsx` (a name on the song's page opens that person's songs); `utils/audio-player.js` (K3: the offline "This song isn't on this phone" toast's "Kept songs ›" opens the Kept list)

### `__openScriptureWeb`
- **Setter:** `ui/screen-routes.jsx` (`buildScreenRoutes`, reassigned every build like `__openSongs`: `(start, opts) => boolean`). `start` is the Scripture Web's start prop (CONTRACTS.md section 8 of the w3 rebuild: `{ verse: { bookId, chapter, verse } }`, `{ book, chapter? }`, `{ letterKey }`), or `'this-letter'` for the page's own letter, entry or study chapter (`activeVolKey/activeLetter.id`, or `study:<studyId>/<studyChapterId>`; none on Hidden Manna). It writes the navHandoff slot `webStart`, makes the page the navOrigin (chaining the one there), and opens `scripture-web`; the web's route hands `webStart` to the screen as `start` while the web is up, and every build on another screen clears it, so the web opened later from the Library opens where it was. `opts.check` answers whether there is a door here without going. `opts.mine` (no start) writes the navHandoff slot `webMine` instead, so the web opens in My Web (the reader's own links); a link's id there opens it on that link's card. Returns false when there is nothing to open, and for a letter while the web's panel has no letter mode (`ui/scripture-web/use-web-selection.js` `PANEL_MODES.letter`, false until the panel stream lands it), so the letter door stays hidden rather than open the web at its old place
- **Cleanup:** none — the next build overwrites it
- **Consumers:** `ui/sheets/SelectionToolbar.jsx` ("Scriptures it quotes" on a letter, entry or study chapter; a verse's door is "See it in the Scripture Web", under its related verses in `ui/sheets/VerseSheet.jsx`); `utils/web-doors.js` (the note card's "Scripture Web", its reference read by `utils/scripture-web/ref-parse.js` `webStartOfRef`); `ui/sheets/LinkSidebar.jsx` ("Links here": each link's My Web, `(null, { mine: true })`); `hooks/use-shared-passage-link.js` (a link with `&web=`)

---

## 4. Reading-state bridges

### `__hlDomV`
- **Setter:** `markedWordsDrawn()` in `src/renderer/mark-keys.js`, for keyed words drawn after their page: an Answers
  topic, when its body's keyed paragraphs mount (the sidecar landed, or 300 ms passed) and again when they are replaced
  decorated or folded (`AnswersTopic.jsx`, `WtlbEntryView.jsx`); Matthew's study notes, when their view changes or a
  verse's notes open (`ChapterView.jsx`); and `src/hooks/use-from-letter-stack.js`, for a link to a passage of the page the
  reader is on. It bumps the counter, then dispatches a `vot-hl-dom` event on window.
- **Cleanup:** none (a monotonic counter)
- **Consumers:** `src/hooks/use-dom-annotation-sync.js` (useSyncExternalStore on the event; the counter
  joins the pass's load signals, so the reader's marks are painted on the new paragraphs, and a jump waiting
  for its mark is made)

### `__activeNoteGroup`
- **Setter:** `src/hooks/use-dom-annotation-sync.js:306` — rewritten whenever `noteSheetTarget` changes, mirrors its `groupId`
- **Cleanup:** none (always reflects current state — nulled when no sheet open)
- **Consumers:** `renderer/annotation-engine.jsx:682` (`applyActiveNoteState` lights the open note's marks and icon)

### `__onReadingComplete`
- **Setter:** `src/hooks/useMarkAsRead.js:72` — useEffect while the active reading
  view's `markAsReadEnabled` holds (inert peek clones pass `enabled=false` and
  never claim it); cleaned to `null` on unmount.
- **Cleanup:** `window.__onReadingComplete = null`
- **Consumers:** `src/hooks/use-read-tracker.js` — the read DETECTOR (2026-08-03;
  the old ScreenLayout scroll≥90% trigger is deleted). The bridge doubles as the
  detector's ARM flag (`:211` — a screen with no bridge costs one property check
  per 500 ms) and the completion sink (`:268` — fired ONCE per screen visit with
  `{ words, activeMs, coverage }`; `useReadProgress.markRead` turns that payload
  into the count-valued readItems increment + the ReadingStatsStore record).

### `__readTrackerMeta`
- **Setter:** `src/hooks/useMarkAsRead.js:77` — set alongside `__onReadingComplete`
  to `{ key: readTrackKey, read }` (the SAME `v1:<bid>:<cid>` key `markRead` writes, so
  a completion's ReadingStatsStore record clears exactly the frontier this visit
  accumulated; `read`: he has read the page before, so its end standing on the screen
  begins no new reading); nulled with the bridge at `:78`.
- **Cleanup:** `window.__readTrackerMeta = null`
- **Consumers:** `src/hooks/use-read-tracker.js:163,215` — snapshotted into a
  local on first armed sweep (cleanup ordering: the view's effect cleanup may
  null the global before the tracker's cleanup flushes the final frontier).

### `__readClaimed`
- **Setter:** `src/hooks/useMarkAsRead.js` (`useReadProgress`): the read key of the page on screen, once a mark made
  by hand (`markRead` with no payload) or a recording heard to its end (`credit`) has finished it (`claimVisit`); its
  `unmarkRead` nulls it.
  `src/utils/plan-mode.js` (`saidNotRead`): the key of the page on screen when the reader says it is not read ("Undo"
  beside "Read", or its check in a plan taken off), so the read detector does not mark it again on this visit.
- **Cleanup:** `window.__readClaimed = null`, by the read tracker when its visit ends
- **Consumers:** `src/hooks/use-read-tracker.js` (`flushProgress`): while the claim names this visit's key no frontier
  is written, so the page's way out does not put "48% read" back over a letter just marked as read (2026-12-27).

### `__votListenFrom`
- **Setter:** `src/ui/components/ReadAlongHighlight.jsx` (the "LISTEN FROM HERE" effect) — the live
  (non-inert) read-along pane, while its host offers a recording (`onListen`), sets
  `{ has(hlKey), start(hlKey, offset, play) }` (Listen from here 2026-09-22). No `hlKey`: from the first block on
  screen; `play` starts the recording in place of the host's Listen, and `false` from it means it was refused.
- **Cleanup:** identity-guarded: nulled on unmount only if it is still this pane's entry.
- **Consumers:** `src/utils/listen-from.js` (`pane()`), which `src/ui/sheets/SelectionToolbar.jsx` uses
  for the selection toolbar's "Listen from here" button and `src/ui/components/PlanMode.jsx` for "Listen from here to
  the end of the day".

(`__onDwellCommit` — DELETED 2026-08-03. It had no callers since the 07-19
position-is-immediate change; use-reading-dwell.test.js carries a tombstone
asserting it stays gone. The identity-guarded-cleanup pattern it pioneered
lives on in `__flushPersistState` below.)

---

## 5. Pending-after-nav data slots

These are not function handlers — they're one-shot data fields a navigation
writes just before a screen change, for the destination view to read on mount.

**Migrated to `navHandoff` (D2 — see `src/utils/nav-handoff.js`, the canonical
registry).** The five live one-shot slots — `pendingHighlight`,
`pendingScrollHlKey`, `pendingSearchQuery`, `pendingOpenNote`, `notesReturnCtx`
— are no longer raw `window.__*` properties. They go through the typed
`navHandoff.set / take / peek / clear` API; that module's header documents each
slot's shape, writer, and reader, so this file no longer hand-tracks them (the
old per-slot line numbers had drifted). The backing store is a window-held Map
(`window.__navHandoffSlots`) so writers in bundle-b and readers in bundle-d
share it. (`__pendingLinkExcerpt` was removed in D2 — write-only dead code.)

---

## 6. Android-bridge handlers (Kotlin → JS callbacks)

Set by the JS side BEFORE invoking a Kotlin bridge that fires a
callback. The Kotlin side calls `webView.evaluateJavascript("window.__foo(...)")`.

### `__onNativeRecordingComplete`
- **Setter:** `src/ui/sheets/JournalRecordingSheet.jsx` — set on recording-sheet mount
- **Cleanup:** `delete window.__onNativeRecordingComplete` on save/cancel
- **Consumer:** `MainActivity.kt`'s `postNativeComplete()` (called when native MediaRecorder finishes)

### `__onMicPermissionResult`
- **Setter:** `src/ui/sheets/JournalRecordingSheet.jsx` — set during permission flow (`src/utils/platform-bridge.js` names it as its callback)
- **Cleanup:** `delete` on every exit path
- **Consumer:** `MainActivity.kt`'s `micPermissionLauncher` / `micPrepLauncher` (permission grant result); on the web `platform-bridge.js` itself,
  with the browser's name for what went wrong as a second argument (`NotAllowedError`, `NotFoundError`, `NotReadableError`)

---

## 7. Sheet-internal handlers

### `__hideSelectionToolbar`
- **Setter:** `src/ui/sheets/SelectionToolbar.jsx` — useEffect, cleaned to `null`
- **Cleanup:** `window.__hideSelectionToolbar = null`
- **Consumers:** `src/hooks/use-sheet-orchestration.js` — called by the auto-dismiss-on-nav-change effect

---

## 8. Data shadows (read-only after init)

### `__ALL_BOOKS`
- **Setter:** `index.html:1458` — `window.__ALL_BOOKS = ALL_BOOKS`
- **Cleanup:** none — stable for the page lifetime
- **Consumer:** `src/data/scripture-resolution.js:96` (parseScriptureRef cross-cluster reference)

### `__NAV_INDEX`
- **Setter:** `src/utils/nav-index.js:181` — cached build, lazy-init on first call to `buildNavIndex`
- **Cleanup:** none — cache for the page lifetime
- **Consumer:** `src/utils/nav-index.js:15` (cache read)

---

## 9. Instrumentation / smoke

### `__votResourceErrs`
- **Setter:** `index.html:45` — `window.__votResourceErrs = []` at startup
- **Mutator:** an inline `addEventListener('error', ...)` that pushes failed `<script>` / `<link>` / `<img>` URLs into the array
- **Consumer:** `tools/smoke.js` reads it during the harness run (`report.resourceErrors.total`)

---

## 10. Latent / dead bridges

### Tombstone: `__openScriptureSheet` — **RESOLVED 2026-07-12 (dead-UI sweep) — bridge removed, consumer rewired**
- **Setter:** never existed — every reference was a `typeof window.__openScriptureSheet === 'function'` guard
- **Consumer (rewired):** `JournalViewerScreen` — the guard made the tap on an inline journal `{{ref:Book C:V}}` gold link a silent no-op
- **Resolution (2026-07-12):** the open action item on this bridge was settled by removing the bridge path, not by wiring a setter. Journals have no per-entry scriptures dict to feed a sheet, so `onScriptureRef` (`src/ui/screens/JournalViewerScreen.jsx` ~:550) now navigates straight to the verse instead: `parseRefStr` → `findBook` → `onNavigateToLink({type:'bible', bookId, chapter, verse[, verseEnd]})`, firing `window.__loadBibleCorpus()` with a 40×250ms retry when the lazy Bible corpus isn't resolvable yet. Verified 2026-07-22: no setter and no guarded consumer remain in `src/` — the name survives only in a historical comment at that callsite and in the regression test `JournalViewerScreen.menu.test.jsx` ("inline {{ref:}} links actually navigate (dead-UI sweep 2026-07-12)"). Entry kept as a tombstone so those surviving references stay greppable; no live bridge.

---

## 11. Persistence / export

### `__flushPersistState`
- **Setter:** `src/hooks/use-persisted-state.js` (mount effect, contract 5) — `window.__flushPersistState = flush`, the SAME flush used by the visibilitychange/pagehide/beforeunload/unmount listeners.
- **Cleanup:** `if (window.__flushPersistState === flush) window.__flushPersistState = null` on hook teardown (only clears if still mine — the identity-guarded-cleanup pattern).
- **Consumer:** `src/ui/screens/SettingsScreen.jsx` (`_exportV3Web` / `_exportV3Android`) — guarded `if (typeof window.__flushPersistState === 'function') window.__flushPersistState();` immediately before `buildV3Manifest(...)`.
- **Why it exists (U1 + persist-debounce race):** the v3/v2 export reads vot-state STRAIGHT FROM IDB after a `whenSaved()` barrier, but a union still inside the 250 ms persist debounce window has not initiated a `StateStore.set`, so the barrier cannot cover it — a change made within 250 ms of tapping Export would be missing from the ONLY backup. Flushing synchronously first lets the existing barrier await the flushed write. A window bridge (not a module import) because bundle-b (hook) and bundle-d (SettingsScreen) are separate esbuild IIFEs — module-scope registrations do not cross the boundary (same rationale as `navHandoff`). No-op when nothing is pending; clears the pending timer so no duplicate trailing write follows.

### `__persistPatches`
- **Setter:** `src/hooks/use-scroll-memory.js` (Effect 2, mounted once) — `(window.__persistPatches ||= {}).scroll = livePatch`: a function that folds the reader's place, still only in the hook's ref, into a union's active tab (only while uncommitted, only for the tab the hook last rendered, never with the tabs overview open). The object is a registry keyed by name; any hook may add its own key.
- **Cleanup:** `if (patches.scroll === livePatch) delete patches.scroll` on unmount (identity-guarded).
- **Consumer:** `src/hooks/use-persisted-state.js` `withRegisteredPatches` (header item 10) — applied to EVERY union written (the store write and the leave record), never to `latestRef`, so the next flush builds on React's own tab objects.
- **Why it exists (heart-3, 2026-12-02):** a scroll pause no longer writes tab state (no App render per pause), so between commit points the place lives in a ref. The throttled disk write (an empty `__flushPersistState` patch, at most every 3 s while reading) and any unrelated write (a read mark, the dwell) must carry that place, not the older one in React state. A window registry, not a module export, for the same reason as `__flushPersistState`: hooks reach it across bundles.

---

## 12. Lazy corpus/screen bundle loaders (data-shadow pattern, mirrors §8)

`index.html`'s dynamic-import IIFEs install one `{corpus, load}` pair per lazy
chunk on `window`; every consumer checks `typeof window.__xCorpus !== 'undefined'`
before touching it (undefined until the chunk resolves) and calls
`__loadXCorpus()` to kick the fetch. No cleanup — page-lifetime globals, same
lifetime rule as §8.

- `__votCorpus` / `__loadVotCorpus` — `index.html:268-269`. Consumers:
  `screen-routes.jsx`, `use-navigate-to-link.js`, `use-surprise.js`,
  `progress-stats.js`, `search/engine.js` (init loads every corpus before it builds the index),
  `scripture-web/use-personal-web.js` (My Web rebuilds its Volumes rail on the version), and
  every VOT-rendering `*Home.jsx`/`*Screen.jsx`.
- `__matthewCorpus` / `__loadMatthewCorpus` — `index.html:265-266`. Consumers:
  `screen-routes.jsx`, `use-navigate-to-link.js`, `use-surprise.js`,
  `ScripturesHome.jsx`, `StudiesHome.jsx`, `MyProgressScreen.jsx`, `search/engine.js`.
- `__bibleCorpus` / `__loadBibleCorpus` — `index.html:262` (same IIFE).
  Consumers: `screen-routes.jsx`, `use-lazy-bundles.js`,
  `use-dom-annotation-sync.js`, `ScripturesHome.jsx`, `SettingsScreen.jsx`,
  `MyProgressScreen.jsx`, `search/engine.js`.
- `__votOtherCorpus` — an array of `./`-relative paths. Written only by the line the service worker appends to
  another build's corpus file (`service-worker.js` `otherBuildCopy`), so it runs as that file's last line. Readers:
  `search/cache.js` (an index built from such a file is never kept) and `index.html`'s `__makeLazyLoader` (a new mark
  during a load means another build's copy ran to its end, so it counts as run although a global this build names
  may be missing; sweep v009).
- The four screen loaders `__screensE`..`__screensH` / `__loadScreensE`..`H` were retired on 2026-10-13 (lz1):
  their screens ship in bundle-d. The service worker answers an old page's request for a retired
  `bundle-[e-h].js` with a one-time reload onto the new build.
- `__loadBibleSync(<key>)` — per-edition audio-sync loader, called from each
  `data/bible-sync-*.js` header the first time that edition's recording
  plays. A function bridge only, not a data shadow.

## 13. Known gaps (swept 2026-09-22, not yet at this file's usual depth)

A registry sweep this pass (grep `window\.__` across `src/` + `index.html`,
non-test) found bridges outside the sections above. Listed here — setter
location only — so this file stays honest about what it hasn't fully
catalogued yet, rather than silently incomplete:

- `__votController0`, `__votSwTookOver` — `index.html:110`, `sw-register.js:70` (service-worker takeover flag)
- `__historyReady` — `use-history-sync.js:171` (back-nav gate)
- `__scrollEl`, `__scrollLiftPending` — `ScreenLayout.jsx` (the column of the screen on show; a finger lifting from a scroll)
- `__nativeTapAnnotation` — `SelectionToolbar.jsx` (Android native-tap routing: a mark's chip, a verse chosen)
- `__votAudioListened` — `useMarkAsRead.js:243` (audio completion → read credit; a 4th argument names the plan whose Listen it was heard in); `hooks/use-one-read-mark.js` puts itself in front of it, so a letter that stands twice counts in both places
- `__votMediaCommand` — `audio-player.js:416` (system transport taps back in)
- `__votUpdateToastResume` — `audio-player.js:2774`, `update-toast.js` (SW-update prompt resume ordering)
- `__onTrimMemory` — `stores/_entry-b.js:307` (Android memory-pressure signal)
- `__onExportComplete` — `copy-share.js`, `notes-export.js`; `__onV3ExportReady`, `__onV3ImportReady` — `backup-flow.js` (export/import completion callbacks; JsEvent ExportComplete / V3ExportReady / V3ImportReady)
- `__NAV_INDEX_SIG` — `nav-index.js:217` (cache-invalidation sibling of `__NAV_INDEX`, §8)
- `__votNativeMemoRecovery` — `native-memo-recovery.js:25` (MED 4: the served memos a recording sheet is taking in, and the boot recovery's run, shared by the module's two bundled copies, b and d)

Next docs pass: give each the full Setter/Cleanup/Consumers treatment used above.

## 14. Shared module state (1 — owned by `src/utils/shared-state.js`)

### `__turnPage`
- **Setter:** `src/utils/page-turn.js` (bundle-d, at load): `turnPage('next' | 'prev')`, the one way a page turns. True when a page turned.
- **Cleanup:** none (page lifetime).
- **Consumers:** the hooks of bundle-b that move the reader on (`use-desktop-keyboard.js`, `use-audio-follow.js`); bundle-d imports the function.

### `__openInPlace`
- **Setter:** `src/utils/page-turn.js` (bundle-d, at load): `openInPlace(nav)` brings the reader to the page these nav fields show, in place: by a turn when it is the page beside this one, else at once, the way back carried along. True when it moved.
- **Cleanup:** none (page lifetime).
- **Consumers:** `use-audio-follow.js` (bundle-b): the page turns with the recording.

### `__votShared`
- **Setter:** `src/utils/shared-state.js` — `sharedState(name, make)` creates `window.__votShared` (a null-prototype object) on first call and `window.__votShared[name] = make()` once per name.
- **Cleanup:** none (page lifetime; a reload starts fresh, as module state did). In tests, `vitest.setup.js` drops it on every `vi.resetModules()`, so a re-imported module starts fresh as before.
- **Consumers:** every copy of a module that holds state and is bundled into two bundles (b and d build separate esbuild entries, so each carries its own copy): `utils/toast.js` (`toast`: timers, onHide, stacking order), `utils/answers-from-search.js` (`answers-from-search`: the words Search carried to Answers), `utils/diagnostic-log.js` (`diagnostic-log`: the buffer Export JSON reads; d's copy comes in through idb-chunks for thumb-store). `tools/check-bundle-state.js` refuses any other module-scope state in a module shared across b/c/d.

---

## 14. Registered 2026-11-26 (heart-7 + arch-10)

`tools/check-bridges.mjs` found these live and unlisted. Line numbers are left out on purpose: they drift every commit, and the gate checks the file.

### Kotlin → page entry points

The Kotlin host calls these through `JsBridge.callOptional` (`window.__x && window.__x(…)`, so a name the page never defines is a silent no-op) or `callWithResult`. `tools/kt-events-check.mjs` proves each one has a receiver in the page. `handleAndroidBack` (the back press, `src/hooks/use-android-back.js`) and the section 6 callbacks are the others.

### `__onNativeRecordingPaused`
- **Setter:** `src/ui/sheets/JournalRecordingSheet.jsx` — set while a memo records; the phone paused it as the app left the screen (sweep W14), so the sheet shows Paused and Resume carries on
- **Called by:** NativeAudioRecorder / MainActivity via JsBridge.callOptional (JsEvent.NativeRecordingPaused); on the web `utils/platform-bridge.js`, when the browser mutes the microphone (a call, the lock)

### `__votOfflineAudio`
- **Setter:** `src/utils/offline-audio.js` — `_install()`: one JSON event from OfflineAudioStore (queued, progress, done, failed, removed, sizes…), mirrored into the downloads store
- **Called by:** OfflineAudioStore via JsBridge.callOptional; `utils/offline-audio-web.js` reuses the receiver on the web (JsEvent.OfflineAudio)

### `__votNativeAudio`
- **Setter:** `src/utils/native-audio.js` — the native player's events (m3: state, tick, transition, error), turned into the events an `<audio>` would fire
- **Called by:** NativeAudioController via JsBridge.callOptional (JsEvent.NativeAudio)

### `__votPlanReminderOpen`
- **Setter:** `src/utils/plan-reminder.js` — a reading-plan reminder tapped while the page runs (rp-s1); a cold start reads AppInterface.planReminderOpened instead
- **Called by:** MainActivity via JsBridge.callOptional (JsEvent.PlanReminderOpen)

### `__votOpenSharedPassage`
- **Setter:** `src/hooks/use-shared-passage-link.js` — `installSharedPassageHook`: opens a shared passage link in the running page; returns false when it cannot, so Kotlin reloads instead
- **Called by:** SharedLink.openInPageJs, evaluated by MainActivity.callWithResult (callWithResult)

### Page globals

### `__lent`
- **Setter:** `tools/esbuild-lent.mjs`, at the end of bundle-b (build:b): one object with the names bundle-d uses of the modules its list `LENT` holds
- **Cleanup:** none (stable for the page's life)
- **Consumers:** `dist/bundle-d.js`, as it starts: build:d turns its imports of those modules into reads of this, so each stands once in the app. Never read it by hand: import the module.

### `__votFirst`
- **Setter:** `index.html`'s head — only for a `?p=` link on a first visit by the web: `{ key, page }`, `page` a promise of `first/<kind>/<id>.json` (`{ html }`, written at the deploy by `tools/first-words.mjs`) or null
- **Consumers:** `index.html`'s opening script, which shows it over the app until the app stands on the same words

### `__votAsk`, `__votPage`
- **Setter:** `index.html`'s head, from the address: `__votAsk` is what a page's own name asks for (`?page=the-wide-path#3`), as a link's `?` does; `__votPage` (`the-wide-path#3`) is the page the address named where the page was loaded again
- **Consumers:** `src/utils/opening.js` (`askedFor`), `src/hooks/use-page-address.js`: it turns `__votAsk` into a passage's ask, empties it once the app stands on it, and reads `__votPage` once

### `__votHush`, the event `vot:names`
- **Setter:** `index.html`'s last script: true for the moment Cloudflare's beacon runs, with the app's own address in place of the page's; the event says it is over
- **Consumers:** `src/hooks/use-page-address.js` writes no name meanwhile

### `__cfBeacon`
- **Setter:** Cloudflare's own script; `index.html`'s last script sets it to null once the visit is counted, so nothing is sent as he leaves
- **Consumers:** Cloudflare's script

### `__votOpening`
- **Setter:** `index.html` — only where the address asks for something (`?p=`, `?songs=`, `?garden=`, `?plan=`, or a page by its name): the page over the app until it stands on what is asked for. `{ el, kind: 'p' | 'songs' | 'garden' | 'plan' | 'page', after: [], words, held, moved, said, wait(), say(text, button, onTap, under), close() }`; `el` is null once it has gone; `said` is what went wrong, said again under words that come after it; `words` is the column of the page `__votFirst` brought, once it shows, `held`/`moved` the reader's finger on it and its last scroll
- **Consumers:** `src/utils/opening.js` (the only reader: `openingUp`, `whenOpened`, `landOpening`, `failOpening`, `closeOpening`, `settleAddress`); `index.html`'s mount script closes it when the app did not arrive

### `__finishBibleInit`
- **Setter:** `index.html` — runs after bundle-a-bible lands (the lazy loader's finish hook): rebuilds BIBLE_BOOK_LIST and OT_BOOK_IDS
- **Consumers:** `__makeLazyLoader` (index.html); `src/utils/nav-index.js`

### `__finishVotInit`
- **Setter:** `index.html` — runs after bundle-a-vot (and the Answers corpus) lands: links WTLB entries and prefaces, rebuilds VOT_LETTER_REGISTRY
- **Consumers:** `__makeLazyLoader`; `src/utils/sync-loaders.js`; `src/utils/answers-links.js`; `src/ui/screen-routes.jsx`

### `__answersLoader`
- **Setter:** `src/utils/sync-loaders.js` — the Answers corpus's `{corpus, load}` pair, made once by `__makeLazyLoader` and shared by every copy of the module
- **Consumers:** `src/utils/sync-loaders.js` itself (a second copy reuses it)

### `__answersCorpus`
- **Setter:** `src/utils/sync-loaders.js` — the Answers corpus object (loaded / error / subscribe), as §12's other corpora
- **Consumers:** `src/hooks/use-dom-annotation-sync.js`, `src/hooks/use-lazy-bundles.js`, `src/ui/screen-routes.jsx`

### `__loadAnswersCorpus`
- **Setter:** `src/utils/sync-loaders.js` — kicks the Answers corpus load, as §12's loaders
- **Consumers:** `src/search/engine.js`, `src/ui/screen-routes.jsx`, `src/utils/note-links.js`, `src/ui/screens/HomeScreen.jsx`, `src/ui/screens/MyProgressScreen.jsx`, `src/ui/sheets/LinkPicker.jsx`

### `__answersTitles`
- **Setter:** `src/utils/answers-links.js` — the Answers topic titles, so findEntryContext names a topic while the corpus is still unloaded
- **Consumers:** `src/data/scripture-resolution.js` (`findEntryContext`, bundle-b)

### `__freezePersistState`
- **Setter:** `src/hooks/use-persisted-state.js` — `freeze(true)` drops any pending write before an import or Delete all replaces the stored state, `freeze(false)` lets go (contract 7; §11's sibling of `__flushPersistState`)
- **Consumers:** `src/utils/backup-flow.js`, `src/utils/data-safety.js`

### `__openAudioText`
- **Setter:** `src/ui/screen-routes.jsx` — `(track, picked = false)`, reassigned every build: opens the text of a track with the current screen as the back pill. A look, which leaves the reader's own place where it was; `picked` true when the text was chosen there to be read (Read with music)
- **Consumers:** `src/ui/components/AudioManagerSheet.jsx`, `src/ui/components/SongParts.jsx`, `src/ui/components/SongPlayer.jsx`, `src/ui/screens/ReadWithMusic.jsx`, `src/hooks/use-audio-follow.js`

### `__setBibleAudioEdition`
- **Setter:** `src/ui/screen-routes.jsx` — sets the Bible recording edition, guarded on the registry and on bibleAudioOffered
- **Consumers:** `src/ui/components/AudioManagerSheet.jsx`

### `__openDownloads`
- **Setter:** `src/ui/screen-routes.jsx` — opens the Downloads tree at a collection or edition (downloads brief D3b); Back returns to the page it came from
- **Consumers:** `src/ui/screens/AudioCollectionScreen.jsx`, `src/ui/screens/SettingsScreen.jsx`

### `__openGarden`, `__openPlan`, `__openPage`
- **Setter:** `src/ui/screen-routes.jsx` — `(page) => boolean` opens A Return to The Garden at a page; `(value) => boolean` opens Start a reading plan with the plan and the pace of a link (`src/utils/plan-link.js` `planOfLink`); `(name) => boolean` opens a page that is not for reading by its address (`src/utils/page-names.js`). False: the app has no such page or plan
- **Consumers:** `src/hooks/use-shared-songs-link.js` (`?garden=`, `?plan=`, `?page=`)

### `appWillBeReplaced`
- **Setter:** `src/components/HydrationGate.jsx`, through bundle-b — true while an App stands that will be drawn anew once the last store is in
- **Consumers:** `src/hooks/use-page-address.js` (bundle-d, which must not take the gate along)

### `__votOpenYourData`
- **Setter:** `src/utils/your-data-link.js` — a flag: show Settings with Your Data open on the next Settings mount; the value `'move'` opens "Move to a new phone" there too (the welcome page's "I have used VOTReader before")
- **Consumers:** `src/utils/your-data-link.js` (`takeYourDataAsk`, read by SettingsScreen)

### `__votAudioArbiter`
- **Setter:** `src/utils/audio-player/media-session.js` — the one page-wide media arbiter (another `<audio>` playing pauses the player), installed once per page
- **Consumers:** `src/utils/audio-player.js` (removed on retire)

### `__votAudioPlayerRetire`
- **Setter:** `src/utils/audio-player.js` — unhooks this copy of the player's window listeners, so a second copy of the module (a takeover) does not double them
- **Consumers:** the next copy of `src/utils/audio-player.js`

### `__votInstallSlot`
- **Setter:** `src/utils/install-offer.js` — the deferred install prompt and its subscribers, one per page whatever copy of the module asks
- **Consumers:** `src/utils/install-offer.js`

### `__votUnasked`
- **Setter:** `src/utils/unasked.js` — what spoke unasked this session, whether the welcome ran, which surfaces are due; one per page whatever bundle's copy of the module asks
- **Consumers:** `src/utils/unasked.js`

### `__votInstallCapture`
- **Setter:** `src/utils/install-offer.js` — marks that beforeinstallprompt is already captured on this window
- **Consumers:** `src/utils/install-offer.js` (`attachInstallCapture`)

### `__votLibraryPageId`
- **Setter:** `src/utils/other-tabs.js` — this page's id for the other-tabs protocol, shared by every copy of the module
- **Consumers:** `src/utils/other-tabs.js`

### `__votPageMenu`
- **Setter:** `src/utils/page-menu.js` — the stack of page-menu item lists the mounted screens offer
- **Consumers:** `src/utils/page-menu.js`

### `__navHandoffSlots`
- **Setter:** `src/utils/nav-handoff.js` — the one Map behind navHandoff's one-shot slots (replaced the old `window.__x = null` hand-offs)
- **Consumers:** `src/utils/nav-handoff.js`

### `__studyMoved`
- **Setter:** `src/utils/study-mark-moves.js`, as the Bible studies' data lands — `(key, at)` -> `[key, at]`: where character `at` of a passage stands now, by `moved` in bible-studies.js; what did not move comes back as it was
- **Consumers:** `src/utils/scroll-place.js` (a reading place kept by an old key)

### `__studyPlace`
- **Setter:** `src/utils/study-mark-moves.js`, as the Bible studies' data lands — an endpoint whose passage has another key now, with that key and its chapter; any other endpoint as it is
- **Consumers:** `src/hooks/use-navigate-to-link.js` (a shared link, a passage in a journal entry)

### `__swCam`
- **Setter:** `src/ui/screens/ScriptureWebScreen.jsx` — walk-only: the camera and view
- **Consumers:** the Scripture Web walks (tools/)

---

## Cross-references

- **Hook DAG** for App()-level hooks: the comment block at the App()
  hook-call site in `index.html` (single source of truth for hook
  call order). Bridges from those hooks are listed above by setter.
- **Smoke harness:** `tools/smoke.js`'s `EXPECTED_GLOBALS` list covers
  free-variable globals (vendor + stores + components etc.), not the
  `window.__` bridges. A future smoke extension could add an
  `EXPECTED_BRIDGES` table that runs `typeof window.__X === 'function'`
  after App() mounts; that's a separate task (Q2.x or later).
- **For Android bridges in `MainActivity.kt`:** the Kotlin side has
  a parallel list of `@JavascriptInterface` methods (the JS → Kotlin
  direction). The `window.__on*Result` / `__on*Complete` callbacks in
  section 6 are the return direction for those.
