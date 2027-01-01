# Architecture

How VOTReader is put together, where each part lives, and the rules that no single file can tell you. A module's own
header is the contract for that module: this file says which header to read, and holds what reaches across modules.
Paths are relative to the repository root; `assets/` is short for `app/src/main/assets/`, and `src/` for
`assets/src/`. Sizes, counts and line numbers drift with every commit, so none is quoted here as a fact to rely on:
measure.

| Also read | for |
|---|---|
| `docs/APP-MAP.md` | every place of the app: address, screen id, file |
| `docs/FEATURE-MAP.md` | every feature: where it is, and its file |
| `README.md` | the front door, and the bundle map |
| `CONTRIBUTING.md` | worktrees, build, tests, landing |
| `CLAUDE.md` | product rules, the permanent data rules, settled calls |
| `BRIDGES.md` | every `window.__*` name that joins two bundles |
| `docs/DATA-FORMATS.md` | the shapes of the texts |
| `docs/AUDIO-MANAGER.md` | the Listening Library, songs, kept recordings |

Contents: [1 The system](#1-the-system) · [2 Modules and bundles](#2-modules-and-bundles) · [3 Lazy
corpora](#3-lazy-corpora) · [4 Stores](#4-stores) · [5 Navigation](#5-navigation) · [6 Collections and
references](#6-collections-and-references) · [7 Annotations](#7-annotations) · [8 Footnotes and the
text](#8-footnotes-and-the-text) · [9 Scrolling and reading](#9-scrolling-and-reading) · [10 Audio
subsystem](#10-audio-subsystem) · [11 Read-along](#11-read-along) · [12 Service
worker](#12-service-worker-and-offline) · [13 Build, ship, test](#13-build-ship-test) · [14 CSS](#14-css) · [15
Pitfalls](#15-pitfalls) · [16 Held and open](#16-held-and-open)

---

## 1. The system

One JavaScript/React codebase under `assets/` ships two ways: as a PWA on GitHub Pages
(https://votreader.github.io/app/) and inside a thin Kotlin WebView shell
(`app/src/main/java/com/votreader/sacredui/`), installed as an APK. There is no account, and no server holds reader
data. The texts are static JavaScript files. Everything a reader writes (marks, notes, journal, progress) stays in
the device's IndexedDB and localStorage; the full backup is the file he exports himself (Settings, "Your Data").
Recordings stream from immutable GitHub Release assets.

```
             ┌──────────────────────── assets/index.html ─────────────────────────┐
  cold boot  │ app.min.css (render-blocking) → bundle-a → bundle-b → bundle-c → d │
             │ inline boot scripts: data constants, __makeLazyLoader, CSP-hashed  │
             └──────────────┬─────────────────────────────────────────────────────┘
                            │ on demand, data only
            corpora: bundle-a-bible / -matthew / -vot
            + src/data/*.js fetched raw (Answers, translations, read-along timings)
                            │
   App() (src/app.jsx) → hooks → stores (CachedStore) → IndexedDB "votreader" + localStorage
                            │
   PWA: service-worker.js caches all of it             APK: WebView + AndroidBridge (Kotlin)
```

## 2. Modules and bundles

| Directory | Holds | Ships in |
|---|---|---|
| `src/app.jsx` | `function App()`, the composition root (keep it under 800 lines; no check does) | bundle-d |
| `src/ui/screen-routes.jsx` | `buildScreenRoutes(deps)`: the one table every screen is dispatched from | bundle-d |
| `src/ui/screens/`, `components/`, `sheets/`, `pager/` | screens, shared parts, bottom sheets, the page-turning engine | bundle-d |
| `src/hooks/` | App's hooks: navigation, tabs, scrolling, read tracking | mostly bundle-b |
| `src/stores/` | everything kept on the device (section 4) | bundle-b |
| `src/renderer/` | marks, notes and links painted onto text (section 7) | bundle-c |
| `src/search/` | the MiniSearch engine, query parsing, ranking | bundle-d and the worker, bundle-w |
| `src/utils/` | pure helpers, backup, the audio player, the platform bridge | b and d |
| `src/data/` | the texts, and `scripture-resolution.js` (section 6) | bundle-a*, or fetched raw |

`npm run build` makes the corpus bundles with `tools/build.py` and the module bundles with esbuild, from
`src/stores/_entry-b.js`, `src/renderer/_entry.js` and `src/ui/_entry-d.js`. README.md "The bundle map" says what
each holds.

- **Bundles share through `window`, not through imports.** esbuild compiles each bundle by itself, so a module
  imported by two bundles exists twice, with two copies of its state. State that must be one goes onto `window` by
  an `_entry-*.js` and is read there as a bare global at call time. `tools/gen-eslint-globals.py` writes the lint
  and type list that makes this legal; `BRIDGES.md` holds the contracts; `tools/check-bundle-state.js` refuses new
  module state that b, c or d would each have a copy of.
- **`--target=chrome108` is a hard contract** (CLAUDE.md, Permanent Rule 6): esbuild lowers syntax, never a runtime
  API.
- **Every module is in a bundle, and none imports in a circle:** `npm run check -- structure`
  (`tools/structure.mjs`).
- **The order of App's hooks** is in the comment "HOOK CALL-ORDER DAG" in `src/app.jsx`, and only there.
  `useAndroidBack` comes last, after every `go*` helper. A function passed to a hook must be stable, or the hook
  must keep it in a ref (`useRefMirror`): a handler wired once sees the first render's values otherwise.

## 3. Lazy corpora

Three loaders hang off `window`, made by `__makeLazyLoader(name, path, finishFn, requiredGlobals)` in `index.html`:
`__bibleCorpus`, `__matthewCorpus` and `__votCorpus`. Answers, the timings and the recordings' lengths use the same
factory from `src/utils/sync-loaders.js`. A file that loaded without defining its globals did not run, so that load
counts as failed and the page offers to try again.

- **A loader tells only asynchronously and may be called again at will.** `_corpusView` in `screen-routes.jsx`
  starts a load during render, and only these two properties make that safe.
- **The rule for effects.** `useLazyBundles` subscribes App to every corpus, so whatever is read **during render**
  is right as soon as the corpus lands. An **effect with a dependency list** that reads a corpus (directly, or
  through `_findLetter`, `getStudyById`, `findEntryContext`, `_allBooks`, `_matthew`) is not: it runs once, finds
  nothing, and never runs again, because a corpus arriving changes none of its dependencies. So such an effect has
  no dependency list (`use-nav-history-tracking.js`), or takes something resolved in render as a dependency
  (`studyArmKey` in `use-reading-position-nav.js`), or retries by itself. Visits to chapters were once missing from
  History for this.
- **The path of a raw data file is a literal inside a `__makeLazyLoader(...)` call under `src/`.** The web publish
  (`tools/list-runtime-src-assets.js`), the APK check (`tools/check-apk-assets.js`) and the corpus fingerprint read
  the files to ship from those literals. A template string, or the call moved to `index.html`, and the file silently
  stops shipping.
- **Data stays lazy.** The corpora are some 7.6 MB. Loaded at the start they cost Home 301 ms and took its memory
  from 3.5 to 14.6 MB (measured 2026-10-13, on a desktop; a phone parses several times slower). Home warms one
  corpus as the reader comes near its card.
- **The Bible is one file,** so the first chapter waits for all 66 books: 11.4 s on Lighthouse's slow phone in
  September 2026. One file a book, the one asked for first, was proposed and not done: every bare `BOOKS[…]` would
  have to bear a corpus that is half there.
- **Code is not split** (Corbin's ruling, 2026-10-13). The former screen bundles e to h saved about 60 ms on Android
  and cost, in four months, screens stuck on "Loading…", mixed builds when a new service worker took over, and an 8
  s stall. On the S22 a cold start went from 468 to 472 ms when they were folded into bundle-d. An old page that
  still asks for one is reloaded (`RETIRED_SCREEN_FILE` in `service-worker.js`).

## 4. Stores

```
 UI event → hook → store method (src/stores/*-store.js)
          → CachedStore (cached-store.js): the copy in memory, written through
          → IDBAdapter (idb-adapter.js): IndexedDB "votreader", one object store per key
          → StorageHealth (src/utils/storage-health.js) hears of a full or failing disk
```

Read the headers of `cached-store.js`, `idb-adapter.js` and `store-merge.js` before touching anything here. What
they say in short:

- **Nothing written before hydration is lost or wins.** A store is `pending`, then `loaded` or `degraded`. Changes
  made meanwhile wait, and are put on top of what the disk holds. "The cache wins" is how data was once lost.
- **Every change calls `_save()` and `_bump()`.** Without the second, an open screen shows old numbers.
- **The database only grows.** A version adds object stores behind `objectStoreNames.contains()` and never rewrites
  what is there. A database from a newer build is recognised (`IDBAdapter.isVersionError`) and left alone.
- **Every write is committed explicitly, one at a time, big values in pieces** (`idb-chunks.js`). Android's WebView
  threw the whole database away when it was killed with writes still open.
- **A connection the browser ended** (an iPhone does it to an app in the background) is opened again through
  `storage-door.js`, and only the same database is taken back, never a new or an empty one.
- **Two windows merge, three ways.** `base` is what this window last had in common with the disk. What one side
  changed goes to that side; what both changed goes to the newer `updated`; what one deleted and the other left
  alone is gone; what one deleted and the other edited stays. `_saveMerged` writes exactly the snapshot that becomes
  the next `base`: written from the live cache, later edits would reach the disk and not the ancestor, and totals
  would count twice. What the reader made himself (marks, links, notes, bookmarks, journal, plans) shows in the other
  window at once: `other-tabs.js` says which store was saved, `_takeIn` reads and merges it, but never while a note or
  an entry is being written there.
- **`vot-state` merges field by field** (`mergeStateStore`). A session field (theme, a single setting, the strip of
  tabs as one unit) goes to the window that changed it; two strips of tabs are never merged into one. The maps that
  grow (`readItems` and the last-read places) are merged with `base`, so an unmarked page stays unmarked, and a
  count is the higher of the two. Theme, text size and font are also written to localStorage **at once, before the
  merge**, because `index.html` reads them before anything is drawn.
- **Last writer wins on purpose** in stores that hold one choice (Garden page, the order of Home and the Library,
  the default note style, the link sheet's recent list) and in the two audio stores.
- **Leaving a page** is no time for IndexedDB: `use-persisted-state.js` (its header has the rules) also leaves a
  record in sessionStorage that the next start takes first.

**A new store that keeps a reader's data** is registered in all of these, or it loses data silently with every test
green:

1. `STORE_NAMES` and `DB_VERSION` in `idb-adapter.js`: without them it hydrates `degraded` and queues its writes for
   ever;
2. the import and the `window` name in `src/stores/_entry-b.js`;
3. its shape in `STORE_SHAPES`, or its name in `FLAG_PARTS` (`src/utils/import-validators.js`): these make
   `BACKUP_PARTS`, which restore and the size shown in Settings go by;
4. the export list in `src/utils/backup-flow.js` (`replaceAll`, unless its own writer takes another shape);
5. a row in `src/utils/backup-roundtrip-matrix.test.js`, which fails for a store no backup carries.

Only `meta` (bookkeeping, and a copy of note drafts) and `offline-songs` (bytes that can be fetched again) are left
out of the backup, by name, in that test.

**Elsewhere:** the database `vot-journal-media` (photos and voice memos, `journal-media-store.js`; in Chrome also one
of the same name in the storage bucket `vot-copies`, which outlives Chrome's clearing of a nearly full phone: new ones
go there, and `src/utils/media-move.js` moves the older ones, once `src/stores/kept-step.js` says so), the database
`vot-thumbs` (pictures of tabs) and the cache `vot-search-index` (the built search index, `src/search/cache.js`).
The last two can be thrown away at any time.

**Backup:** `src/utils/backup.js` and the streaming container `VOTBACK1` (`backup-container.js`; `backup-android.js`
and `StorageManager.kt` in the phone app), with a check that changes nothing in `backup-verify.js`. Media passes one
file at a time, because a whole backup in memory kills a small phone. Backups of every older format still import.
Corbin's measure (2026-06-02): a reader may use the Journal for years and keep "GBs of data — as much as their
device can store", and export and import stay "impeccable and easy". So a cap is never the cure for a memory fault:
stream instead. The walk `restore` brings one back on a new phone and on a full one. Android's own Google backup is
described in CLAUDE.md.

## 5. Navigation

The places themselves, and where a new one is wired in: `docs/APP-MAP.md`. This is how a reader moves between them.

**Tabs.** Every tab keeps its own screen, place, scroll positions and way back; a component reads them by
`tabField('screen')` and so on (`use-tabs.js`; opening, closing and switching in `use-tab-actions.js`). They persist
in `vot-state`.

**Back** is one router: `use-android-back.js`, whose header lists the order. The hardware key and the browser's Back
both call it. In Chrome on a phone `use-back-watch.js` holds Back where the browser would leave the app.

- **An open sheet closes first.** A new sheet registers with `useModalRegistry({ id, dismiss, active })` and never
  listens for Escape itself: two listeners would close two sheets with one press.
- **Escape closes, and never leaves a page** (same file): the sheet on top, else the player beside the page. Only the
  Garden's pictures and the Scripture Web, which fill the window, are left by it.
- **On a window with room** the open player stands beside the page, which goes on (`beside` in the registry;
  `AudioManagerSheet.jsx`), and a menu drops from what was pressed (`near.js`). What asks or takes words stands in the
  middle.
- **Three things bring a reader back where he was, and there is not to be a fourth.** `navOrigin` (`use-nav.js`) is
  where a page of the app was opened from (Settings, History, the pages of Yours and Listen), with up to eight such
  pages behind it; `navOriginLabel` (`src/utils/tabs.js`) names it on ‹. `fromLetterStack`
  (`use-from-letter-stack.js`) is the stack of ways back, for every jump from one text to another. `notesReturnCtx`
  (`src/utils/nav-handoff.js`) only restores which tab and notebook the Notes page showed. Do not join them.
  One-shot data between two screens goes through `navHandoff`, whose header lists the slots.

**The way back** (`use-from-letter-stack.js`; `pushFromLetter` is its only writer):

- An entry holds where he was and `destSnapshot`, where the jump led: seven fields (`screen`, `bookId`,
  `chapterNum`, `letterId`, `studyId`, `studyChapterId`, `journalEntryId`). In it `null` and `undefined` both mean
  "any" (`!= null`): a strict test once took away the pill of the commonest jump.
- **The pill goes by `backHint`, Back by `backActive`.** An entry pushed `silent` (from History, which is itself the
  list of places) shows no pill and is still where Back leads.
- **One pill a screen, at most,** and only where the jump led (17.18; Corbin, of "Back to My Notes"). A page turn
  carries the way back along for up to 20 pages (`wayAfterTurn`), at the head of the page and no longer pinned. Any
  other way out drops it.
- **The ‹ of a reading page** follows the same rule as Back (`_navBack` in `screen-routes.jsx`): the search results,
  then the way back, then Home for a page Surprise me picked; with none of them it goes up to the contents. The line
  over the title is always the way up.
- **A detour keeps it.** Search, the Scripture Web and writing in a journal entry hold their own way back, and the
  entry under them waits.
- **Something looked at from the middle of a page is an aside:** Continue reading stays on the page he was reading
  until he turns a page there or has been three minutes on it; a hit of Search, until he scrolls or has stayed eight
  seconds (`use-reading-position-nav.js`).
- `openInAppLetter` is for a link that knows the letter it stands in, `navigateToLink` for any other endpoint. Both
  push. Nothing else may take a reader from one text to another, or the way back is missing.

**Turning pages** (`src/ui/pager/`; the headers of `ReaderPager.jsx` and `page-engine.js`). One strip holds the page
being read and the ones before and after it, and one engine moves it, for a finger, Next, the keys, the autoscroll
and the voice alike.

- The page that slides in is the page that stays, the same nodes. What is drawn on a page beside must be what it
  shows when it is read.
- A page beside is `inert`. Whatever is global (the lit words, the scroll position, a read mark, `data-hl-key`
  queries) must leave it out.
- A page is a containing block (`contain: strict`): a fixed sheet or pill opened from one is portaled to `<body>`.
- `will-change` stands on the strip only while it moves. Kept at rest, Chrome left text drawn a fraction of a pixel
  off, and soft.
- **Where a page opens:** turned to, at its top, unless he was on it in the last twelve hours; picked or opened by a
  link, where he left it; a page he had read to its end, at its top. Back, another tab, a new start, Continue
  reading, History and Yours always return to the exact place.

**The reading order** (`src/utils/reading-order.js`) is the only place that says what comes before or after a page:
the Bible, then the website's own order. It is built from `COLLECTIONS` and `src/data/reading-index.js`, which the
build writes, so no letter carries its neighbours. A place in a list of its own (a plan's day) asks
`reading-list.js` instead, and the engine does not know the difference.

**Plans** (`plan-mode.js`, `plan-now.js`, `src/data/plan-engine.js`). A plan is "a self-contained container"
(Corbin): reading in it writes no Continue reading and no History row, and keeps places of its own. Reading
elsewhere counts only if the plan says so; else it is offered. A reading is checked off when its end has been on
screen, never by opening it. Stored plans only ever gain fields: the 36 states an older app could have written are
in `src/stores/plan-runs-31a76523e.fixture.json`. The recordings have one Matthew and the app two pages of it
(`matthew-plain` in the Bible, `matthew` in the Study Bible): `recordedBookId` in `audio-track.js`.

**Pictures of tabs** (`page-picture.js`, `tab-pictures.js`, `TabStage.jsx`) are the page's own markup, laid out
again small in a shadow root, and not a photograph: theme, text size and font are those of the moment it is drawn. A
class that styles a screen from `<body>` must be known to them (`PAGE_CLASSES`).

**Addresses** (`page-names.js`, `use-page-address.js`; the walk `addresses`). Every page has one short name without
a `/`. Nothing of the reader's own is ever in an address. The place on a page is written only when he turns to the
browser, because Chrome lists every address as a page. Cloudflare's beacon hears that somebody came and never which
page. The app's own reloads that must not come back call `leaveAddress` first.

**The top bar** is `LibraryNav` (`src/ui/components/LibraryNav.jsx`), a plain function that returns a fragment and
so may hold no hook. Selectors and measurements hang on it, and none fails loudly:

- the two classes of the back button (`nav-home`, `nav-back-icon`), and the titles "Home" and "Search", which
  `app.css` selects on for the layout and for the reader's choice of what the bar shows;
- its sizes stand once more in px in the chrome-pin block at the end of `app.css`, or they grow with Text Size;
- a class on `<body>` that styles the bar belongs in `PAGE_CLASSES` (`page-picture.js`), or a tab's picture is drawn
  without it;
- its height is measured by `near.js` and `passage-pick.js`;
- `TopBar.jsx` adds the Continue, Tabs and ⋯ buttons itself.

Search puts its box in the bar's right half, and the Garden's pictures have a bar of their own; both are meant so.

**Search and the link sheet are one search:** `search-run.js` asks and `search-answer.jsx` draws the answer for
both. `docs/SEARCH-MAINTENANCE.md` has the rest.

## 6. Collections and references

`src/data/scripture-resolution.js` holds `COLLECTIONS`, one row for each of the collections, and the maps made from
it (`COL_BY_KEY`, `COL_BY_CARD`, `COL_BY_LETTER_SC`, `COL_BY_INDEX_SC`, `COL_BY_SEARCH_ID`, `COL_BY_READ_KEY`). No
other file may branch on a collection's name where a field of the row would say it.

| Field | What it is |
|---|---|
| `volKey` | the collection's key everywhere in the code (`one`, `wtlb1`) |
| `cardId` | its card on Home and in the Library; `null` for Answers, which the totals and the audio library then leave out |
| `readKey` | the first part of its read marks: **stored data, never changed** |
| `globalName`, `prefaceGlobal` | the globals of its data file |
| `letterScreen`, `indexScreen` | its two screens |
| `label`, `registryLabel` | its name, and the name footnote links use for it (`collection` in the data) |
| `searchVolId`, `surpriseType` | its ids in search and in Surprise me |
| `kind` | how it is drawn: `letter`, `wtlb`, `blessed`, `holy-days` |

- **A new collection:** its data file and its row, standing where it is read; then `node tools/collection-lists.js`
  names each hand-made list that still lacks it.
- **Answers Only God Can Give** is `kind: 'wtlb'`, so its topics share the key space `wtlb:<id>:<n>` and no topic
  may have the id of an entry there. Its data is a raw file of its own, and its `indexScreen` is a landing,
  `answers-home`, which Back must name before the general rule for index screens.
- **`parseRefStr` reads one reference and returns one object**, and search ranks by it; do not make it return a
  list. **`splitCompoundRef` is the one splitter** for "Daniel 9:27; 11:31" (the book carries on) and "Exodus 20:12,
  21:17" (the chapter too, unless the part names its own). Its `index` lets a caller rebuild the original string
  letter for letter. That matters: a journal entry's marks count along that text.

## 7. Annotations

**What is stored** (`annotation-store.js`, `note-store.js`, `link-store.js`; the shapes are in their headers):

- `vot-annotations`: `hlKey → [{ id, groupId, kind, color, start, end, text, created, updated }]`. `start` and `end`
  count characters in the block's **drawn** text. A mark over several blocks is one segment in each, all with one
  `groupId`, which every segment has. Changing or removing always means the whole group.
- `vot-notes`: one record for each `groupId`, with the words, the notebooks (`notebookIds`, `[]` for "Not in a
  notebook") and every `hlKey` it touches.
- `vot-links`: two endpoints, `a` and `b`.
- `kind` is `highlight`, `underline` or `squiggle` (`src/utils/mark-kinds.js`: ask `isMarkKind`, or a new kind is
  missing from every count), or `note` in older records. Having a note is a second thing, told by `vot-notes`;
  `color: 'blank'` is a note with no visible mark. The old colour name `cyan` is still drawn, as teal.

**Keys** (`src/utils/hl-keys.js`): `bible:<book>:<chapter>:<verse>`, `study:<chapter>:<block>`, and
`letter|wtlb|blessed|holy-days:<id>:<block>`. They stand in readers' data for good. A change to the text, its blocks
or its ids that moves them takes readers' marks off their words: see `docs/DATA-FORMATS.md` and `anchor-resolve.js`.

**Two ways to draw** (the header of `src/renderer/annotation-engine.jsx`), which must give the same picture,
character for character:

1. `HighlightableText`, React, for a text that is one plain string: the verses of the Bible and the studies;
2. `applyDOMHighlights`, `applyDOMLinks` and `applyNoteIcons`, straight on the page after React has drawn, for a
   block of mixed parts (`[data-hl-dom]`: letters, entries, the journal). `StaticSubtree` keeps React off those
   blocks. These passes must never touch a mark or an icon React owns.

- Marks overlap freely, cut into pieces where the set changes and nested by where they start. Choosing exactly the
  words of a mark recolours it; anything else is laid on top.
- A note has one icon, at the end of its last piece, however many blocks it spans. Two notes that end at the same
  character share one, with a number. The icon keeps the last word beside it: a space before it would put it alone
  on the next line. A link's icon stands at the end of the linked words, not of the paragraph.
- A choice is widened to whole words, with a sentence's close (`chosenWords` in `selection-word.js`).
- **Printed lines of a poem** (`VerseLines.jsx`) are layout only: the characters of a verse stay as they are.
- **Two Bibles side by side** (`TwoBibles.jsx`): the second one's verses carry the same keys. What goes through a page's
  verses in order leaves `.is-beside` out (`BLOCKS`, `page-line.js`); what looks a chosen verse up by its key asks
  `inSecond` (`mark-keys.js`). A choice is in one of the two.
- An action over several blocks reaches only `readingBlocksIn(range)` (`reading-range.js`): never an icon, which
  carries a key too, and never a page beside.

**Choosing words.** `selection-drag.js` (a handle being dragged), `google-bar.js` (Google's bar over the foot of the
page) and `SelectionToolbar.jsx`. Their headers record what was measured on real phones; read them before changing a
line. What decides most of it:

| | a mouse | Chrome on Android | iPhone and iPad |
|---|---|---|---|
| what the page hears of a drag | the pointer | nothing until the `contextmenu` at the lift | nothing, not even the lift |
| may the page set the end meanwhile | yes | no: it ends the browser's drag | yes |
| which end moves | the focus | the focus | either |

- Firefox on Android sends `contextmenu` before it has chosen the word: cancel it, and no word is chosen.
- On an iPhone nothing may take the focus while words are chosen: Safari drops the choice.
- Safari takes a point on an absolutely placed pseudo-element of an inline box for a point of the whole paragraph,
  so a tap area in the running text is a child element (`.fn-tap`), never `::after`.
- The toolbar rises only once the choice and the page are still.

**Copy, Share and links.** `passage-copy.js` is the one writer of copied text, `site-link.js` makes the website's
address, `passage-link.js` the app's, `share-ending.js` decides which stands under what. Corbin's rule (2026-12-29):
Share sends the app's link with the words highlighted, "copy pasting should still simply point to TVOT proper". A
link never carries anything of the reader's own. A passage too long for a picture card (80 words) is refused, never
cut.

## 8. Footnotes and the text

- **One card** (`NoteCard.jsx`) shows every footnote and every reference in the text. The page stays live behind it,
  so it has no backdrop and no focus trap. `note-view.js` and `note-links.js` say what it reads, `use-note-place.js`
  where it stands.
- **The words of a cite are written into the letter** (its `nkjv`), or for an entry into its `scriptures` or
  `WTLB_SCRIPTURES`. They are not looked up: what the letter cites is what is shown, in the edition the cite names.
  Only a reference that has no words of its own is read from the Bible (`lookupVersesFromBooks`).
- **A verse number is gold** (`.verse-sup`, `var(--gold)`). A white one is a fault in the data (below), never a
  matter for CSS.
- **Broken text is mended in the data, not in the renderer.** The renderer's few guards (stray superscript digits
  taken out, a space between two segments that have none) are no reason to leave data as it is.

What goes wrong in transcribed text, and the mend:

| | What a reader sees | The cause | The mend |
|---|---|---|---|
| D1 | the verse twice in the card | the whole verse stands in `ref` | `ref` is the citation alone; the words go into `nkjv` |
| D2 | verse numbers white, in the line | the numbers are not in the form `9. text 10. text` | that form: number, period, one space, no bracketed remark between |
| D3 | `[1]` in the text | a footnote's mark left as text | split the segment and set `{ "t": "fn", "v": "1" }` |
| D4 | a card with no words | `nkjv` lacks the key with its tag, `"John 14:6 (CJB)"` | add exactly that key, with that translation's words |
| D5 | each number twice | superscripts and `N.` mixed | only `N. text` |
| D6 | one number repeated | a verse cut into parts, each numbered | one number a verse |
| D7 | "Corinthians 7:32" without its "1" | the key and the `ref` differ | the same string in both |
| D8 | words run into a reference | no space before `{{ref:` or `{{nav:` | put it in |
| D9 | two references as one | a compound not separated | `"Isaiah 40:13 — words \| Romans 11:34 — words"` |
| D10 | a number and a link for one note | the note stands in the data twice | keep one |

## 9. Scrolling and reading

**The lease.** `.screen-scroll`'s `scrollTop` has five writers: the reader's finger, the scroll memory putting a
place back, the pager placing a page beside, the autoscroll, and read-along following the voice. **At most one
writes at a time.** Every pause and every yield is that one rule. Read the block in `src/hooks/use-autoscroll.js`'s
header before adding a sixth; `ReadAlongHighlight.jsx` states its side of it, and the two must agree.

**Scroll memory** (`use-scroll-memory.js`). The place lives in a ref while he reads and reaches the tab only when he
leaves, because a state write at every pause drew the whole app again. Settling on a page is never a reason for a
render.

**Autoscroll** (`use-autoscroll.js`, `AutoScrollControl.jsx`):

- Speed is lines a minute, never pixels: Text Size goes from 80 to 300 %.
- It writes `scrollTop` itself, frame by frame. `scrollTo({ behavior: 'smooth' })` belongs to the browser, and the
  lease could not be given back. It reads first and then writes: a read after the write forces a layout at every
  frame.
- A scroll it did not make is taken in, not read as the reader's wish: Chrome moves the page when something above it
  changes height. Only touches, keys and the wheel pause it.
- The end is the `.reading-end` sentinel, not the foot of the page, which lies behind the footnotes.
- The words-a-minute reading is measured or not shown, and never measured on the frame path, for measuring forces a
  layout.
- The countdown before the next page runs from when it began (`dwellStartedAt`), so changing it meanwhile counts
  right.
- A phone left in a pocket stops: after twenty pages and thirty minutes without a touch.

**"Read"** (`use-read-tracker.js`): at least 90 % of the words have been on screen, and the time spent is what those
words need at 600 a minute, from 8 s to 5 minutes.

- It measures the blocks twice a second. Do not make that an `IntersectionObserver`: one never reports a block
  taller than two screens, and it loses its blocks when a view is drawn anew.
- Pace is sampled when the page is left, not when it counts as read: that moment is 600 a minute by definition.
- What was read of an unfinished page (`progress` in `reading-stats-store.js`) is recorded and **never moves the
  page**. Where a page opens is the scroll memory's alone (owner, 2026-08-04).
- `readItems` holds counts; an old `true` is 1. A recording heard to its end counts as read (section 10).
- jsdom has no layout, so only the walk shows that this works: `npm run walks -- read`.
- `src/utils/word-count.js` is the one count of a text's words, used by the app and by the check that no text lost
  any.

## 10. Audio subsystem

One queue, one sounding element. `src/utils/audio-player.js` is the public face and its header lists the modules in
`src/utils/audio-player/`, bottom to top; none imports one above it.

```
 Listen · Listening Library · mini-player
        │
 audio-player.js → audio-player/engine.js       owns the one media element
        ├── web: a real <audio>, and the Media Session (media-session.js)
        └── APK: native-audio.js, a stand-in with the same properties and events
                 ▼ AndroidBridge.audio*
            NativeAudio.kt, NativeAudioController.kt (Media3 MediaController)
                 ▼
            PlaybackService.kt: ExoPlayer in a MediaSessionService (lock screen, Bluetooth, car)
                 events come back as window.__votNativeAudio(json)
```

Why native: Android 17 mutes an app in the background unless a media service runs, and the WebView's `<audio>` lost
that service at every chapter's end. The page tells native the next recordings ahead (`audioUpcoming`), so the seam
is ExoPlayer's.

**The trust boundary (§23.1).** `src/utils/audio-track.js` decides what may be played or stored: an address under
one of `RELEASE_PREFIXES` with a plain `.mp3` name, or a song of exactly one pattern. Widening that list is the one
change that could turn the app into a player for anything on the web. Saved tracks, places and imports all pass it.

- An asset's name says which release it is in (`bibleAudioAssetUrl`). One release holds at most 1,000 files and a
  Bible has 1,189 chapters, hence two for each. A name without a stamp is an old whole-book recording: its address
  must stay as it is, or a reader's saved recordings stop playing.
- Not Google Drive: it refuses any request a web page makes for a file.

**Manifests.** `src/data/audio-manifest.js` (letters, in bundle-a-vot) and `src/data/bible-audio-manifest.js`
(Bibles, in bundle-a) are generated. Both are globals that may not be there yet, so the player reads them when it is
called, never when it is loaded. `BIBLE_AUDIO_EDITIONS` is the one list of recorded Bibles. Its **key** names the
timing file (`web-ebible`); its `volKey` (`bible-web`) names everything else; go from one to the other only by
`bibleSyncEditionFor` and `bibleSyncGlobalFor`.

**The queue** (`queue.js`):

- It goes forward only: nothing behind the place he started from is in it (owner, 2026-08-09). A chapter queues its
  book (Corbin, the same day), and the next book follows when that ends.
- What "chapter 5" means depends on the shape the manifest gives (a recording for each chapter, or one for the
  book), never on an edition's name.
- Another reader's voice is put in for the first letter **before** the part is chosen, or "Part 2" starts at Part 1.
  Two readings are never mixed.
- Every seek that waits for a recording to load goes through `_seekOnMetadata`. It sets the clock at once: whatever
  reads the clock before the sound comes would otherwise store 0 as his place.

**Places** (`persist.js`, `audio-positions-store.js`): one for each recording, by its address, 200 at most, oldest
touched first out. Under 30 s nothing is stored, as nothing would resume there, and skipping through a book would
push real places out. It resumes from 30 s to 97 %, a few seconds earlier. **A place belongs to the recording being
left,** so whatever moves the queue calls `_rememberOutgoingPosition()` first. One heard to its end is forgotten.

**Counting** (`credit.js`): a play is what somebody chose to put on, never a track the queue came to; a completion
is a whole recording heard. A letter counts when its last part ends, a Bible chapter each by itself.
`__votAudioListened` carries it to the read marks. "Recently played" follows plays, so an evening of Genesis does
not push everything else off it.

**The next recording is loaded ahead and held** in a second element that then plays it (`prefetch.js`, whose header
has the measurements). Do not let it go and count on the HTTP cache: GitHub's signed addresses change within
minutes, so the copy is never found again. Safari lets an element sound only after a tap has reached it. An old
whole-book recording is never loaded ahead: it is a download of up to 260 MB.

**Pause and play are not a toggle.** A headset, a car or a watch sends "pause" whatever the state is; only the
notification's own button toggles.

## 11. Read-along

While a recording plays, the clause being read is lit and the page follows.
`src/ui/components/ReadAlongHighlight.jsx` does both; its header is the contract.

- **Where the offsets count is everything.** They are made months before by `tools/batch-align.py` and are used on
  the page today. So the text they count in is defined once, in `src/utils/segment-dom-text.js`, which both the page
  and the tools call. Once two copies differed by a space for each segment, and 292 blocks lit the wrong words for
  months with every check green. Between two lines of a poem there is no character at all.
- **Entries (Format B)** count in the text of the data file, because what is drawn of it changes with settings;
  `format-b-dom-text.js` translates when painting.
- **Bibles** have one time for each verse, in hundredths of a second, and so fit any translation. `0` means "not
  known": nothing is lit. Only the chapter that is playing is lit.
- `AUDIO_SYNC` is by letter, `AUDIO_SYNC_ALT` by recording. **Another reading without times of its own lights
  nothing**; it never borrows the first one's.
- Lighting uses the CSS Custom Highlight API and changes no node, so marks, the selection and the read tracker do
  not notice. Whatever cannot be resolved clears the light: none is better than the last clause still lit.
- It gives way to the autoscroll and to a place being put back, and to the reader's own hand.
- A file of timings that changed is a changed corpus (section 12).

What each check sees: `tools/check-audio-sync.js`, that every span begins and ends with a word, and nothing about
time; `src/utils/reader-text.test.jsx`, that the text counted in is the text drawn; the walk `readalong`, that words
light with the voice in a real browser.

## 12. Service worker and offline

The header of `assets/service-worker.js` is the design. `src/utils/sw-register.js` registers it.

- **Three caches.** CORE is made anew with each `CACHE_VERSION`. CORPUS stays until `CORPUS_VERSION` changes,
  because that costs every reader about 11 MB. SONGS holds the songs' catalogue, covers and words.
- **Neither number is typed.** `tools/sync-sw-version.js` makes `CACHE_VERSION` from the contents; `npm run built`,
  which a ship runs, raises `CORPUS_VERSION` once for an update whose texts changed, and
  `tools/check-corpus-version.js` checks it.
- **An install whose bytes do not match `ASSET_INTEGRITY` is refused,** and that is the feature: Pages serves
  unhashed names through a cache, and half an update is worse than none.
- **An update** takes over at once, and `sw-register.js` picks a moment for the reload the reader does not see.
- **`"id": "./"` in `manifest.json` is the installed app's identity and never changes.** With another one a browser
  takes it for a different app, offers it a second time, and the one on a reader's home screen no longer follows the
  manifest. Because the id stands there, `start_url` and `scope` may change.
- **CSP:** `script-src` is locked to the hashes of `index.html`'s inline scripts. The build writes them. A wrong one
  is a black screen.
- The phone app loads the same files from its own assets; `tools/check-apk-assets.js` checks that none is left out.

## 13. Build, ship, test

CONTRIBUTING.md has the whole flow. In short: `npm ci`; `npm run build` to look at your work; `npm run check` for
whatever your change can touch; `npm run ship` puts your commits onto main, built once and tested once;
`npm run ship live` publishes them too. GitHub only publishes (`.github/workflows/deploy-web.yml`).
`npm run check:live` says which build readers have. Android: `./gradlew :app:testDebugUnitTest :app:lintDebug`, JDK
21; the flavours are in `app/build.gradle.kts`.

| Tests | Where | Run by |
|---|---|---|
| units and components | `*.test.js`, `*.test.jsx` beside the source, jsdom | `npm test` |
| the service worker and the loaders | `assets/*.test.js` | `npm test` |
| the tools | `tools/*.test.js` | `npm test` |
| search quality, each bench with its floor | `tools/search-bench.mjs`, `tools/search-bench/` | `npm run bench`, all five at once |
| the app in a real browser | `tools/e2e-*.mjs`, listed in `tools/walks.mjs` | `npm run walks -- NAME` |
| Kotlin | `app/src/test/kotlin/com/votreader/sacredui/` | gradle |
| Python tools | `test_*.py` at the root | `python -m unittest` |

jsdom has no layout, no painting and no real touch. What the app looks like, where it scrolls and what a finger does
is proved by a walk. A hidden page draws nothing either, so a walk keeps its page in front.

## 14. CSS

- **One scale of type.** Every `font-size` names a step declared at `:root` in `assets/app.css`. `--fs-N` is `rem`
  and grows with Text Size: all text. `--fsc-N` is the same step in px and does not: bars, floating controls and
  icons (owner: "must NOT expand icons"). The number is the size in px at 100 %. `--fs-10` is the floor, for many
  readers are old. A size that is missing is added as a step, never written as a literal: it would stay small when
  he makes his text larger, and no check finds it. Meant exceptions: `em` for what follows the words it stands in,
  and the `clamp()` headings.
- **Rows of reading text** take their height times `--lh-k` (Line spacing, `line-spacing.js`) and never stand closer
  than 1.56: a highlight in Source Serif 4 is that high, and two would lie on each other.
- **Large text** is the class `vot-large-text` on `<html>` (`largeTextFrom` in `use-settings.js`: from 150 % on a 360 px
  phone), and Text Size goes to 300 %, which is twelve letters a line there. A name, a head or a button stops growing at
  a share of the screen (`min(…, 10vw)`) so its longest word fits; the reading text never does, and a word as long as its
  line parts at a syllable. `node tools/e2e-pages.mjs --scale 3`, and the same of `e2e-sheets.mjs`, show what breaks.
- **The chrome-pin block is the last in `app.css`** and must stay so: it wins by its place.
- **A property that was never declared deletes its rule.** `border: 1px solid var(--nope)` draws no border at all.
  Thirteen borders and two focus rings were missing that way; `npm run check -- css-names` names such a reference.
  `var(--name, fallback)` is allowed.
- **No `backdrop-filter` on anything that lies over text that scrolls:** it cost frames and blurred the text.
- `esbuild` writes the `-webkit-` prefixes, `app.css` does not.
- A sheet or pill over the page asks for room through `--dock-sys` and its siblings, so the player, the tab bar and
  the pills never cover each other.

## 15. Pitfalls

- Edit sources, never `dist/`. A commit of yours holds no built file.
- After editing many places of a text run `check_balance.py`. Ranges have an ASCII hyphen and strings ASCII quotes
  (CLAUDE.md, Permanent Rules).
- A new `window.__*` name goes into `BRIDGES.md` in the same commit.
- No blob over 1 MB is ever read whole into memory (Permanent Rule 5).
- No usage statistics, no keys, no accounts (CLAUDE.md, "User policies", which also names the one exception).
- A page that fails to draw shows `ErrorBoundary`'s page with a way out, not a blank one; a fault before React
  starts is a black screen, and CLAUDE.md "App failed to load?" says where to look.

## 16. Held and open

Nothing here is begun without Corbin's word. The numbers are those of the old backlog; any other that a comment in
the code cites ("BACKLOG [n]") is finished.

| | What | How it stands |
|---|---|---|
| [21] | **A quiet sign on a letter that he read but skimmed in the middle.** Held for Corbin, who asked to be reminded of it (CLAUDE.md, "Settled calls") | cannot be drawn yet on a letter that counts as read: the parts that were read (`ReadingStatsStore.progress[key].c`) are kept only while a letter is unfinished, the last 50, and deleted when it counts as read, is marked by hand or is heard to its end. Building it begins with keeping them. By itself a letter counts only at 90 % of its words, so the sign is for those marked by hand or heard. Subtle, and never a reproach |
| [19] | the searches Corbin himself makes, as fixed test questions | needs ten to fifteen of them from Corbin; they join `src/search/asked.test.js` |
| [20] | a walk through the app with the phone in hand | needs Corbin's time |
| [22] | a computer's voice where a letter has no recording, or one without timings | first decide whether such a voice is wanted at all beside these readings, and whether it counts as reading. It would drive `ReadAlongHighlight`, not a second painter |
| [24] | a look back over the year | everything it needs is kept already (`reading-stats-store.js`, `reading-streak-store.js`, `journal-stats-store.js`) |

**Taken out on Corbin's word, not to be built again:** the Year view of Holy Days (2026-07-29, "take away year
view"), the backup reminder with its "Last export" line (2026-08-04), and the milestones (2026-10-05); the two
statistics stores still carry `milestonesUnlocked`, unread, so that old backups come back unchanged.
