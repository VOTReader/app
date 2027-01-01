/* ═══════════════════════════════════════════════════════════════════════
   navHandoff — typed, discoverable cross-component navigation hand-off slots
   ═══════════════════════════════════════════════════════════════════════
   D-bucket D2. Replaces the scattered `window.__pending*` / `__*ReturnCtx`
   mutable data-slot channels with ONE place that documents every channel,
   its shape, its writer, and its reader — so the cross-component coupling is
   discoverable (grep `navHandoff.set('pendingHighlight'`) instead of an
   untyped magic string sprinkled across hooks + screens.

   These are NOT the function bridges (window.__goHome, window.__openNote,
   etc., still documented in BRIDGES.md) — only the one-shot DATA hand-offs a
   navigation writes just before a screen change for the destination to read
   on mount.

   ── WHY a window-backed Map (cross-bundle safety) ──────────────────────────
   Writers live in bundle-b (hooks) and bundle-d (screens / app.jsx /
   screen-routes); readers span both. esbuild compiles those bundles as
   SEPARATE IIFEs, so each gets its own copy of this module — a module-private
   Map would NOT be shared, and a hand-off written in bundle-b would be invisible
   in bundle-d. The original `window.__pending*` slots used `window` precisely
   to bridge that gap. So the backing store stays on the global
   (`window.__navHandoffSlots`): every bundle's copy of `navHandoff` reads and
   writes the SAME Map. Importing `{ navHandoff }` and using `window.navHandoff`
   are therefore interchangeable.

   ── Channels (the canonical registry) ──────────────────────────────────────
     pendingHighlight   {excerpt, letterId} | null
        writer: use-tap-through (tap a letter-link / cross-ref excerpt)
        reader: LetterView / WtlbEntryView (peek on render; scroll+flash)
        cleared by: goHome / use-nav / use-from-letter-stack / use-android-back
     pendingScrollHlKey string | null
        writer: use-navigate-to-link (navigate to a linked annotation)
        reader: use-dom-annotation-sync (peek → scrollIntoView the mark; it
                clears the slot once the mark is found, so a corpus still
                loading keeps it, or when the reader leaves that page first)
        cleared by: use-nav (goHome)
     pendingScrollText  string (the marked words, when the opener knows them) | null
        writer: use-navigate-to-link, beside pendingScrollHlKey
        reader: use-dom-annotation-sync (a block taller than the screen lands on these words)
        cleared by: with pendingScrollHlKey
     pendingScrollAt    number | null
        writer: use-navigate-to-link, for a link's end: where in its passage the words begin; -1 for the whole of it
        reader: use-dom-annotation-sync (take, with pendingScrollFlash)
     pendingSearchQuery string | null
        writer: SelectionToolbar (Search action on a selection); VerseSheet (a Hebrew or Greek word's number)
        reader: use-search (take → pre-fill the search box once)
     pendingSearchSheet the verse's sheet Search is opened from, as 'vot:verse-sheet' takes it | null
        writer: VerseSheet
        reader: use-search (take → Back from Search opens it again)
     pendingOpenNote    string (groupId) | null
        writer: NotesIndexScreen (tap-through to a note's source)
        reader: use-dom-annotation-sync (take → open the NoteSheet)
     notesReturnCtx     {tab, drilledNbId, anew?: true, backPill?: {title, origin?} | null} | null
        writer: NotesIndexScreen / screen-routes (drill into a notebook)
        reader: NotesIndexScreen (peek on render; clear on mount)
     webStart           the Scripture Web's start ({verse} | {book, chapter?} | {letterKey}) | null
        writer: screen-routes window.__openScriptureWeb (a door from the reader)
        reader: screen-routes' scripture-web route (peek on render: the screen's start prop)
        cleared by: the screen once it has it, so that the web in another tab does not; screen-routes, on every
                build while another screen is up
     webMine            true | string (a link's id: My Web opens on its card) | null
        writer: screen-routes (__openScriptureWeb's opts.mine; Yours > Links)
        reader: ScriptureWebScreen (peek + clear as it opens)
     pendingScrollRange the words a shared link was made of (SentWords, utils/passage-link.js) | null
        writer: use-shared-passage-link
        reader: use-dom-annotation-sync (take, with pendingScrollFlash: they are lit until he taps, not saved)
        cleared by: with pendingScrollHlKey
     pendingScrollFlash string (the pendingScrollHlKey to flash) | null
        writer: use-shared-passage-link (a shared letter passage, U07.6); use-navigate-to-link (a link's end, meta.lit)
        reader: use-dom-annotation-sync (take when the scroll finds the block: the line beside it, and the words of pendingScrollText)
     reopenFootnote     {page, note} | null
        writer: use-from-letter-stack / use-android-back (Back from a page opened
                out of a note's card: its push carried sourceNote, share-fn).
                page is the PAGE's id, as LetterView's letter.id: a Bible
                study chapter's own id there (reopenFootnoteOf)
        reader: useNoteReopen, on the three pages with notes (peek on mount; opens that card again, then clears)
     openAtTop          string (the screen's scroll key: 'home') | null
        writer: TabBar (the Read tab) / HomeBtn, just before they go Home; Settings' About and What you can do
        reader: use-scroll-memory (take on every change of screen: that screen opens at its top, not at its place);
                use-new-tab-click (take: Home opened in a tab behind)
     journalNewEntry    string (the entry's id) | null
        writer: use-journal-mutations (New entry, U03.6) / screen-routes (an entry gone on with from its page)
        reader: screen-routes' journal-editor route (take on Back: the list it was made from, not its read-only view)
     journalWriteOn     string (the entry's id) | null
        writer: screen-routes ("Write in your journal" on a page that has an entry begun there today)
        reader: JournalEditorScreen (take on mount: the caret stands after its last words)

   (Removed in D2: `pendingLinkExcerpt` — it was write-only dead code, set by
   use-navigate-to-link with no reader anywhere.)
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * The shared backing store. Held on the global so every bundle's module copy
 * sees the same Map (see header). Lazily created.
 * @returns {Map<string, any>}
 */
function _slots() {
  const g = /** @type {any} */ ((typeof window !== 'undefined') ? window : globalThis);
  if (!g.__navHandoffSlots) g.__navHandoffSlots = new Map();
  return g.__navHandoffSlots;
}

export const navHandoff = {
  /**
   * Stash a one-shot hand-off value for the destination screen to read.
   * Setting `null`/`undefined` is allowed and read back as `null` (matches the
   * old `window.__x = null` convention).
   * @param {string} key
   * @param {any} value
   * @returns {void}
   */
  set(key, value) { _slots().set(key, value); },

  /**
   * Read AND clear a slot in one step (the one-shot consume). Returns `null`
   * when absent. Use this where the old code did
   * `const v = window.__x; window.__x = null;`.
   * @param {string} key
   * @returns {any}
   */
  take(key) {
    const s = _slots();
    const v = s.has(key) ? s.get(key) : null;
    s.delete(key);
    return v;
  },

  /**
   * Read a slot WITHOUT clearing it (the value survives for later reads /
   * an explicit clear). Returns `null` when absent. Use where the old code
   * read `window.__x` on render and a separate site did the `= null`.
   * @param {string} key
   * @returns {any}
   */
  peek(key) {
    const s = _slots();
    return s.has(key) ? s.get(key) : null;
  },

  /**
   * Drop a slot (the old `window.__x = null`). Idempotent.
   * @param {string} key
   * @returns {void}
   */
  clear(key) { _slots().delete(key); },

  /**
   * True iff the slot currently holds a value (even `null`). Mostly for tests.
   * @param {string} key
   * @returns {boolean}
   */
  has(key) { return _slots().has(key); },

  /** TEST-ONLY: wipe every slot for isolation between cases. */
  _resetForTests() { _slots().clear(); },
};
