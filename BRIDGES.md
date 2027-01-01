# Bridges: the `window.__*` names

The bundles b (stores and hooks), c (the renderer) and d (screens, sheets and `App()`) are separate IIFEs and share
no module state; `index.html`'s inline scripts and the Kotlin shell stand outside all three. Where one of them needs
something of another, it is a property on `window` whose name begins with `__` (and the back press's
`handleAndroidBack`). This file says what each takes, gives back, when it is there, and why it exists. Who calls it:
`grep -rn __name app/src/main/assets/src`.

**Rules.**

- A bridge that is added, renamed or removed changes here in the same commit.
- Check before you call (`typeof window.__x === 'function'`): most are there only while something is mounted.
- Clean up, and only your own: `if (window.__x === mine) window.__x = null`. A newcomer's effect may run before the
  old one's cleanup.
- State that several bundles' copies of one module must share goes through `sharedState` (`__votShared`), not
  through a new name.
- **Headings are read by tools.** `tools/gen-eslint-globals.py` puts each `###` heading's name into the types, where
  a name nothing sets fails the typecheck (`window.__gohome` for `window.__goHome`); `npm run check -- structure`
  fails when Kotlin calls a function the page never defines. Paths are from `app/src/main/assets/`.

---

## 1. Sheets

Set by `use-sheet-orchestration.js` and `use-link-picker-orchestration.js` while App is mounted, and deleted with
it. They let a tap in text that React does not own (the renderer's marks and icons) open a sheet of App's.

### `__openNote`
- **Setter:** `src/hooks/use-sheet-orchestration.js`. `(groupId, startInEditMode, freshGroup)` opens the note of a
  group of marks.

### `__showAnnChip`
- **Setter:** `src/hooks/use-sheet-orchestration.js`. `(x, y, hlKey, groupId)`: the menu of a mark that has no note.

### `__showMultiNote`
- **Setter:** `src/hooks/use-sheet-orchestration.js`. `(groupIds, x, y)`: which note, where one icon or one tap
  stands for several.

### `__openBookmarkPopover`
- **Setter:** `src/hooks/use-sheet-orchestration.js`. `(id)`: any record of the page's bookmark
  (`BookmarkStore.get`).

### `__bookmarkEdit`
- **Setter:** `src/hooks/use-sheet-orchestration.js`. `(bookmarkId)` opens the bookmark's name for editing.

### `__openLinkPickerForTarget`
- **Setter:** `src/hooks/use-link-picker-orchestration.js`. Opens the link sheet and hands what was picked to the
  caller; through `utils/journal-link-picker.js`.

### `__openLinkSidebar`
- **Setter:** `src/hooks/use-link-picker-orchestration.js`. The links of a passage, from a tap on its icon.

### `__hideSelectionToolbar`
- **Setter:** `src/ui/sheets/SelectionToolbar.jsx`. Called when the page changes.

### `__activeNoteGroup`
- **Setter:** `src/hooks/use-dom-annotation-sync.js`. The `groupId` of the note that is open, else null; the
  renderer lights its marks.

### `__hlDomV`
- **Setter:** `src/renderer/mark-keys.js` (`markedWordsDrawn()`). A counter that only grows, with a `vot-hl-dom`
  event: keyed words were drawn **after** their page (an Answers topic's body, Matthew's study notes, a link into
  the page he is on), so the marks are painted once more and a jump that waited for its mark is made.

---

## 2. Back

A sheet needs no bridge here: it registers with `useModalRegistry({ id, dismiss, active, beside })`, and Back and
Escape dismiss the topmost (ARCHITECTURE.md, "Navigation").

### `handleAndroidBack`
- **Setter:** `src/hooks/use-android-back.js`. Kotlin calls it for the system's Back and reads its answer: `"true"`
  when the app used the press. Escape and the browser's Back go through it too.

### `__screenBack`
- **Setter:** `src/hooks/use-inner-back.js`, and `src/ui/screens/AnswersHome.jsx`. `() => boolean`, **only while
  Back has something to do inside the screen** (a drilled notebook, the Garden with its bars put away). Asked after
  the sheets and before the screen's own way back; true when it used the press. Cleared only if it is still this
  screen's.

### `__songsBack`
- **Setter:** `src/ui/screen-routes.jsx`, set anew at every build: the Songs screen's Back while it is on show, else
  null. `true` when the frame it left was no step for the browser's Back.

### `__journalEditorBack`
- **Setter:** `src/ui/screen-routes.jsx`, set anew at every build: the journal editor's Back (its Done too), else
  null. A plan day's note returns to the plan, a new entry to the list, any other to its page.

### `__historyReady`
- **Setter:** `src/hooks/use-history-sync.js`. True once the first screen is in the browser's history; before that
  nothing is pushed.

---

## 3. Going somewhere

Those of `src/ui/screen-routes.jsx` are set anew at every build, so they close over the current page, and need no
clean-up. Each makes the page on show the way back.

### `__goHome`
- **Setter:** `src/app.jsx`. Deleted when App goes.

### `__goSearch`
- **Setter:** `src/hooks/use-search.js`. Opens Search, with words if given. **Null while Search is switched off in
  Settings**, so the keys find no way in.

### `__searchOff`
- **Setter:** `src/hooks/use-search.js`. True while Search is switched off: the toolbar drops its tile.

### `__openSongs`
- **Setter:** `src/ui/screen-routes.jsx`. `(frames, label)`. On the Songs screen itself the frames go on top of its
  own stack, and one equal to the topmost is dropped. An empty label names the page it came from.

### `__openScriptureWeb`
- **Setter:** `src/ui/screen-routes.jsx`. `(start, opts) => boolean`. `start`:
  `{ verse: { bookId, chapter, verse } }`, `{ book, chapter? }`, `{ letterKey }`, or `'this-letter'` for the page on
  show. `opts.check` only asks whether there is a door; `opts.mine` (no start; `true` or a link's id) opens the
  reader's own links; `opts.sheet` is the verse's sheet it was opened from (`asLeft` in `VerseSheet.jsx`): one Back
  brings that sheet, or an open footnote card, up again. False when there is nothing to open: the caller hides its
  button. The hand-off is the
  `webStart` / `webMine` slot, cleared by a build on any other screen, so the Web opened later from the Library
  stands where it was.

### `__openAudioText`
- **Setter:** `src/ui/screen-routes.jsx`. `(track, picked = false)`: the text of a recording. It is a look, and
  leaves Continue reading alone, unless `picked`: the text was chosen to be read (Read with music).

### `__setBibleAudioEdition`
- **Setter:** `src/ui/screen-routes.jsx`. Chooses the recording of the Bible; only one that is offered.

### `__openDownloads`
- **Setter:** `src/ui/screen-routes.jsx`. The Downloads tree, at a collection or an edition.

### `__openGarden`
- **Setter:** `src/ui/screen-routes.jsx`. `(page) => boolean`, for `?garden=`. False here and in the next two: the
  app has no such thing, and the link says so.

### `__openPlan`
- **Setter:** `src/ui/screen-routes.jsx`. `(value) => boolean`, for `?plan=`: Start a reading plan, filled in from a
  link (`planOfLink`).

### `__openPage`
- **Setter:** `src/ui/screen-routes.jsx`. `(name) => boolean`, for `?page=`: a page that is not for reading, by its
  address (`page-names.js`); Songs and Reading plans at their first page.

### `__turnPage`
- **Setter:** `src/utils/page-turn.js`. `('next' | 'prev') => boolean`: **the one way a page turns**. For bundle-b's
  hooks (the keys, the recording); bundle-d imports it.

### `__openInPlace`
- **Setter:** `src/utils/page-turn.js`. `(nav) => boolean`: brings him to that page where he is, by a turn if it is
  the next one, and carries the way back along. The page turns with the recording this way.

### `__navHandoffSlots`
- **Setter:** `src/utils/nav-handoff.js`. The Map behind `navHandoff`, for data one screen leaves for the next.
  Never touch it: use `navHandoff.set / take / peek / clear`, and name a new slot in that file's header.

---

## 4. Reading

### `__onReadingComplete`
- **Setter:** `src/hooks/useMarkAsRead.js`, while the page on show can be read (never by a page beside). Called once
  a visit by `use-read-tracker.js` with `{ words, activeMs, coverage }`. **It is also the detector's switch:** a
  screen without it costs nothing.

### `__readTrackerMeta`
- **Setter:** `src/hooks/useMarkAsRead.js`, with the one above: `{ key, read }`. `key` is the very key the read mark
  is written under, so finishing clears the record of how far he was; `read`: he has read it before. The tracker
  copies it when it starts, as it may be gone when it ends.

### `__readClaimed`
- **Setter:** `src/hooks/useMarkAsRead.js` and `src/utils/plan-mode.js`. The key of the page on show once it was
  marked by hand, heard to its end, or said not to be read: on this visit the tracker then writes no "48% read" over
  it and does not mark it again. The tracker clears it at the end of the visit.

### `__votAudioListened`
- **Setter:** `src/hooks/useMarkAsRead.js`. `(volKey, itemId, chapter, planRun?)`: a recording was heard to its end,
  so it counts as read; `planRun` is the plan whose Listen it was. `use-one-read-mark.js` puts itself in front, so a
  letter that stands in two collections counts in both.

### `__votListenFrom`
- **Setter:** `src/ui/components/ReadAlongHighlight.jsx`, the live page, while there is a recording:
  `{ has(hlKey), start(hlKey, offset, play) }`. Without a key it starts at the first block on the screen; `play`
  replaces the host's own Listen; false: refused. Used through `utils/listen-from.js`.

### `__scrollEl`
- **Setter:** `src/ui/components/ScreenLayout.jsx`. The column of the screen on show. **Not a property of window**
  but a `let` in `index.html`: assign and read it by its bare name.

### `__scrollLiftPending`
- **Setter:** `src/ui/components/ScreenLayout.jsx`. True for a moment after a finger lifts from a scroll, so that
  the lift is not taken for a tap.

### `__studyMoved`
- **Setter:** `src/utils/study-mark-moves.js`, once the studies are there. `(key, at) => [key, at]`: where a
  character of a passage stands now that the studies' text was corrected; anything else comes back as it was.

### `__studyPlace`
- **Setter:** `src/utils/study-mark-moves.js`. The same for the end of a link.

---

## 5. The texts

Each corpus is a pair from `__makeLazyLoader`: an object (`loaded`, `error`, `subscribe`) and a function that starts
the load, may be called again at will and returns a promise. ARCHITECTURE.md, "Lazy corpora", has the rule for
effects that read one.

### `__makeLazyLoader`
- **Setter:** `index.html`. `(name, path, finishFn, requiredGlobals)`. The path must be a literal: the publish finds
  the files by it.

### `__bibleCorpus`
- **Setter:** `index.html`; `__loadBibleCorpus` starts it. `src/ui/components/VerseLines.jsx` wraps that one, so
  that the lines of the poems come along.

### `__matthewCorpus`
- **Setter:** `index.html`; `__loadMatthewCorpus` starts it.

### `__votCorpus`
- **Setter:** `index.html`; `__loadVotCorpus` starts it.

### `__answersCorpus`
- **Setter:** `src/utils/sync-loaders.js`. Answers.

### `__loadAnswersCorpus`
- **Setter:** `src/utils/sync-loaders.js`. Starts it.

### `__answersLoader`
- **Setter:** `src/utils/sync-loaders.js`. The pair itself, so that the module's second copy uses the same one.

### `__answersTitles`
- **Setter:** `src/utils/answers-links.js`. The topics' titles, so that one can be named before the corpus is there.

### `__finishBibleInit`
- **Setter:** `index.html`. Runs when the Bible has landed: the list of books and what hangs on it.

### `__finishVotInit`
- **Setter:** `index.html`. Runs when the Volumes, or Answers, have landed: links the entries and prefaces and
  builds the register of letters again.

### `__votOtherCorpus`
- **Setter:** the line `service-worker.js` (`otherBuildCopy`) puts at the end of a corpus file of **another build**,
  the only one at hand. Paths. `search/cache.js` keeps no index built from one; the loader counts such a file as
  run, though a global this build asks for may be missing.

### `__ALL_BOOKS`
- **Setter:** `src/utils/active-content.js`. Every book there is, the Study Bible's Matthew among them;
  `_allBooks()` reads it.

### `__NAV_INDEX`
- **Setter:** `src/utils/nav-index.js`. The index of places for the link sheet, built when first asked for.

### `__NAV_INDEX_SIG`
- **Setter:** `src/utils/nav-index.js`. What it was built from: another signature, another build.

---

## 6. Saving

### `__flushPersistState`
- **Setter:** `src/hooks/use-persisted-state.js`. Writes now what waits out its 250 ms. An export calls it before it
  reads the database: a change made a moment before would otherwise be missing from the backup, and no barrier could
  know of it. Does nothing when nothing waits.

### `__persistPatches`
- **Setter:** `src/hooks/use-scroll-memory.js` (`.scroll`); any hook may add a key of its own. Each is a function
  that puts something not yet in React's state into **every union that is written**, never into the state itself.
  The reading place lives in a ref while he scrolls, so that a pause does not draw the app; a save for any other
  reason must carry it all the same.

### `__freezePersistState`
- **Setter:** `src/hooks/use-persisted-state.js`. `(true)` drops what waits and writes nothing more, before an
  import or Delete all replaces everything; `(false)` lets go.

### `__onTrimMemory`
- **Setter:** `src/stores/_entry-b.js`. Android is short of memory: the journal's object URLs and the Garden's pages
  are let go.

---

## 7. Kotlin calls the page

Through `JsBridge.callOptional` (a name that is not there is silently passed over) or `callWithResult`; the names
are in `JsEvent.kt`. Besides these, `handleAndroidBack` and `__onTrimMemory` above.

### `__onExportComplete`
- **Setter:** `src/utils/copy-share.js` and `src/utils/notes-export.js`, for one file at a time. `'ok'`, or why not.
  Set **before** the native call, and null again when it has come.

### `__onV3ExportReady`
- **Setter:** `src/utils/backup-flow.js`. Android's picker for the backup file has answered. Set before the call,
  null after.

### `__onV3ImportReady`
- **Setter:** `src/utils/backup-flow.js`. The same for the file to restore or to check.

### `__onMicPermissionResult`
- **Setter:** `src/ui/sheets/JournalRecordingSheet.jsx`, while it asks. On the web `platform-bridge.js` calls it,
  with the browser's name for what went wrong as its second argument.

### `__onNativeRecordingComplete`
- **Setter:** `src/ui/sheets/JournalRecordingSheet.jsx`, while it is open. The recorded memo.

### `__onNativeRecordingPaused`
- **Setter:** `src/ui/sheets/JournalRecordingSheet.jsx`. The phone paused the memo as the app left the screen; on
  the web, the browser muted the microphone.

### `__nativeTapAnnotation`
- **Setter:** `src/ui/sheets/SelectionToolbar.jsx`. `(x, y)` in CSS pixels: a tap on a mark, which the WebView's own
  selection layer swallows. An icon gets its click anyway, and is passed over.

### `__votMediaCommand`
- **Setter:** `src/utils/audio-player/media-session.js`. `(command, positionMs)`: next, previous and the like from
  the lock screen, a headset or a car. Play and pause each mean what they say, never "toggle".

### `__votNativeAudio`
- **Setter:** `src/utils/native-audio.js`. The native player's events as JSON, made into those an `<audio>` would
  fire.

### `__votOfflineAudio`
- **Setter:** `src/utils/offline-audio.js`. One JSON event for each step of a download. `offline-audio-web.js` uses
  the same receiver.

### `__votPlanReminderOpen`
- **Setter:** `src/utils/plan-reminder.js`. A reminder was tapped while the page runs; a cold start asks
  `planReminderOpened` instead.

### `__votOpenSharedPassage`
- **Setter:** `src/hooks/use-shared-passage-link.js`. Opens a passage link in the running page. False: it cannot,
  and Kotlin loads the page anew.

---

## 8. Opening the app

### `__votOpening`
- **Setter:** `index.html`, only when the address asks for something: the page that stands over the app until the
  app stands on it.
  `{ el, kind, after, words, held, moved, said, wait(), say(text, button, onTap, under), close() }`; `el` is null
  once it is gone. Only `src/utils/opening.js` reads it.

### `__votFirst`
- **Setter:** `index.html`, for a `?p=` link on a first visit: `{ key, page }`, the words of the page
  (`first/<kind>/<id>.json`, written at the publish by `tools/first-words.mjs`), shown before the app is there.

### `__votAsk`
- **Setter:** `index.html`. What a page's own name in the address asks for, as a link's `?` would.
  `use-page-address.js` empties it once the app stands there.

### `__votPage`
- **Setter:** `index.html`. The page the address named when the page was **loaded again**; read once.

### `__votHush`
- **Setter:** `index.html`. True while Cloudflare's beacon runs with the app's bare address in place of the page's:
  no name is written meanwhile. The event `vot:names` says it is over.

### `__cfBeacon`
- **Setter:** Cloudflare's script. `index.html` sets it to null once the visit is counted, so that nothing is sent
  as he leaves.

### `__votOpenYourData`
- **Setter:** `src/utils/your-data-link.js`. The next Settings opens with Your Data; `'move'`: with "Move to a new
  phone". Taken once.

### `appWillBeReplaced`
- **Setter:** `src/components/HydrationGate.jsx`, through bundle-b. True while an App stands that will be drawn anew
  when the last store is in; `use-page-address.js` waits for it.

---

## 9. The service worker and updates

### `__votController0`
- **Setter:** `index.html`, before anything else: the worker that had the page when it opened, or null.
  `sw-register.js` tells a first visit from an update by it.

### `__votSwTookOver`
- **Setter:** `src/utils/sw-register.js`, and the line `service-worker.js` answers an old page with. A new build has
  taken over and the page is about to be loaded again: whoever would load or offer something waits.

### `__votUpdateToastResume`
- **Setter:** `src/utils/update-toast.js`. After such a reload the browser refused to play on: the toast about the
  update then offers it. The two may come in either order, and it stays one toast.

### `__votInstallSlot`
- **Setter:** `src/utils/install-offer.js`. The browser's offer to install, and who waits for it; one for the page.

### `__votInstallCapture`
- **Setter:** `src/utils/install-offer.js`. That the offer is already being caught.

---

## 10. One for the page

A module in two bundles is there twice. What must be one is kept here.

### `__votShared`
- **Setter:** `src/utils/shared-state.js`. `sharedState(name, make)` keeps `make()`'s result under the name, once
  for the page. `tools/check-bundle-state.js` refuses any other state at the top of a module that several bundles
  hold. `vitest.setup.js` drops it at `vi.resetModules()`.

### `__lent`
- **Setter:** `tools/esbuild-lent.mjs`, at the end of bundle-b: what bundle-d uses of the modules in its list
  `LENT`. Never read it by hand: import the module, and the build does the rest.

### `__votAudioArbiter`
- **Setter:** `src/utils/audio-player/media-session.js`. Another `<audio>` that starts pauses the player.

### `__votAudioPlayerRetire`
- **Setter:** `src/utils/audio-player.js`. Takes this copy's listeners off the window; the next copy calls it.

### `__votUnasked`
- **Setter:** `src/utils/unasked.js`. What the app has said unasked in this session, and what is still due.

### `__votLibraryPageId`
- **Setter:** `src/utils/other-tabs.js`. This window's id among the app's other windows.

### `__votPageMenu`
- **Setter:** `src/utils/page-menu.js`. The stack of items the mounted screens offer in the page's menu.

### `__votNativeMemoRecovery`
- **Setter:** `src/utils/native-memo-recovery.js`. Which memos are being taken in just now, so that the start's
  recovery and an open recording sheet never take the same one.

---

## 11. For tools

### `__votResourceErrs`
- **Setter:** `index.html`. The files that did not load. Nothing reads it now.

### `__swCam`
- **Setter:** `src/ui/screens/ScriptureWebScreen.jsx`. The Scripture Web's camera, for its walks.
