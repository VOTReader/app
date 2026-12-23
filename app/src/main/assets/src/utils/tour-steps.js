/* ═══════════════════════════════════════════════════════════════════════
   tour-steps — "Show me around": the stops, as data
   ═══════════════════════════════════════════════════════════════════════
   ES module, bundle-d (via tour-controller). Pure: no React, no DOM except
   findTarget(), so the copy and the order are unit-tested as plain data.

   A stop says WHERE it lives (`screen`), HOW the tour gets there (`enter`, a
   key on the nav the app attaches — see hooks/use-tour.js), WHAT it rings
   (`target`: a selector, and a text match where the control's position is
   not stable, like Home's reorderable tiles), and what NEXT does (`act`):
   'press' taps the ringed control for the reader AND STAYS on the stop with
   `after` as the card's words, so the reader sees what the press does (the
   words lighting up); the next Next moves on, and the tour stops the playback
   it started. 'highlightDemo' is the same shape for a stop that has no control
   to press: it paints the real highlight's colour on the ringed paragraph and
   stays, and the tour takes the colour back on every way out. A nav key
   navigates; null just moves on. The reader may also do the thing themselves —
   tap the ringed control, or raise the selection bar with a long press — and the
   overlay notices and moves on without acting twice.

   THE LISTENING STOPS (Corbin, 2026-09-12: "show users how to navigate through
   the media player at the bottom and change the audiobook version or for the
   letters the voice … and then dismiss it once again so they can listen to the
   text as it reads"). The tour ENDS on the Bible: the Bible stop presses
   Listen, the player stop opens the player from the bar and rings the voice
   row (`afterTarget`), the back-to-words stop closes it with ⌄, and the closing
   card sits over John 3 with the verses still lighting up — Done keeps the
   reading running, Skip stops it. Those three carry `listening: true`: the
   tour's playback is up there by construction (`enter: 'ensureListening'`
   starts John 3 if nothing of the tour's is playing), entering one keeps what
   plays, and leaving the span for any other stop stops it (tour-controller).
   `doneIf` names the fact that means "already done" for a press stop whose
   press has a visible result — the sheet open, the sheet gone — so a reader
   who did it themselves, or Back into a stop already in that state, is not
   asked to do it again.

   THE WORDS are the trailer's (Creative, 2026-09-04): "Tap Listen", "The
   words light up as they are read", "verse by verse", "a backup", "Export".
   bannedWord() keeps the jargon out; the test pins both.

   No Scripture is quoted here: the Bible stop shows whatever translation the
   reader chose, untouched.
   ═══════════════════════════════════════════════════════════════════════ */

import { byHand } from './device-word.js';

export const TOUR_WORDS = Object.freeze([
  'The Volumes of Truth', 'The Bible', 'Tap Listen',
  'The words light up as they are read', 'verse by verse', 'Journal', 'New Entry',
  'a backup', 'Export', 'Import', 'Your data',
  // The two words the real selection bar shows, so the reader recognises them under their finger.
  'Highlight', 'Note',
  // The two halves of the web, as the Home button and the screen's own control name them.
  'Scripture Web', 'My Web',
  // The listening sheet's own kicker, so the reader finds the voice row under the words the card used.
  'Listening now',
]);

/** Words an older reader should never have to decode. Matched whole, case-insensitive. */
const BANNED = ['tutorial', 'onboarding', 'coach mark', 'coachmark', 'modal', 'UI', 'UX', 'app bar', 'FAB', 'toggle', 'swipe', 'sync', 'config'];

/**
 * @typedef {Object} TourStep
 * @property {string} id
 * @property {number} number         0 for the welcome card, then 1.. — the array position, never typed
 * @property {string} screen         the screen the stop lives on
 * @property {string|null} enter     nav key the tour calls to get there
 * @property {{selector:string,text?:string}|null} target  the control to ring
 * @property {'press'|'highlightDemo'|string|null} act   what Next does before moving on
 * @property {string} eyebrow        'N of M · label' for a numbered stop, built from the position
 * @property {string} [label]        the eyebrow's words after the count ('The Letters'); none on the closing card
 * @property {string} title
 * @property {string} text
 * @property {string} [tip]
 * @property {string} [after]      what the card says once the ringed control has been pressed (Listen stops)
 * @property {string} [afterTitle] the card's title once it has been pressed (tr-after: "Hear it?")
 * @property {{selector:string,text?:string,or?:string}} [afterTarget]  the control ringed once pressed, where the press
 *                                 opened something (the player stop rings the voice row inside the sheet)
 * @property {boolean} [listening] the tour's playback is up on this stop by construction: entering keeps it,
 *                                 leaving the listening span stops it, the card docks (tour-controller / overlay)
 * @property {{selector:string,present:boolean}} [doneIf]  the press already happened when `selector` is
 *                                 (present) / is not (absent) on the page — the reader did it, or the stop is
 *                                 re-entered in that state; the overlay marks the stop pressed, acts nothing
 * @property {string} [seekKey]    AUDIO_SYNC key of the recording the press starts: the tour seeks to its
 *                                 first lit clause, so the words light up within a second of the press
 *                                 instead of after the recording's silent lead-in (26.75 s on "Chosen by
 *                                 God"; Corbin's device walk, 2026-09-04)
 * @property {string} primary        the primary button's label
 * @property {string} [settingsGroup] a Settings group the stop needs open
 */

/** THE GESTURE, IN ONE SENTENCE PAIR, OWNED HERE (journey F2.1, 2026-09-12). The highlight stop
    opens with these words and the first-run hint pill (AnnotationHint, bundle d) says exactly
    them, read through TourController.highlightWords() the way the stop count travels — so the
    pill can never drift from the stop it echoes, as its own copy did ("highlight, note, or
    bookmark" against "Highlight, or Note"). The second sentence names what the bar really holds
    (SelectionToolbar: the colours, then Note, Link, Copy, Share; n88, A06.8): it said "Highlight, or
    Note", and the bar has no Highlight button. */
export const HIGHLIGHT_GESTURE_WORDS = byHand('Press and hold any line for a moment.', 'Drag across any line with the mouse.') + ' Then tap a color to highlight it, or tap Note, Link, Copy or Share.';

/** THE FIRST LETTER (n114, A08.1): Volume One, Letter 1, "Chosen by God" (short, with a recording). The tour's
    letter stops open it, first run's Begin Reading opens it, and the tour is offered over it there. */
export const FIRST_LETTER = Object.freeze({ volKey: 'one', id: 'chosen-by-god', screen: 'vot-one-letter' });

/* THE COUNT IS WRITTEN ONCE (2026-09-10). A stop's `number` is its position in this array and
   its eyebrow's "N of M" is built from that; the word every sentence uses to count the stops
   ("thirteen stops, about three minutes" on the welcome card, the tour strip and the Settings Help
   note) is TOUR_STOPS_WORD below, and the minutes beside it are TOUR_MINUTES_WORD — typed here
   and nowhere else (the Home strip and the Help note read both through TourController). Until
   tonight all four were typed by hand, and the Home strip still said "six" after the highlight
   stop made it seven. Adding a stop is inserting one object here; nothing else moves. */
const STOPS = [
  {
    id: 'welcome', screen: 'home', enter: 'goHome', target: null, act: null,
    eyebrow: 'Show me around',
    title: 'Welcome to VOTReader',
    // The sentence is finished below, once the array knows how long it is.
    text: 'This is a short tour: {stops} stops, about {minutes} minutes. It points at the real buttons. You can leave at any time, and see it again from Settings.',
    primary: 'Start',
  },
  {
    id: 'letters', screen: 'home', enter: 'goHome',
    target: { selector: '.home-tile', text: 'The Volumes of Truth' }, act: 'openLetter',
    label: 'The Letters',
    title: 'The Letters live here',
    text: 'Tap a Volume, then a letter. Tap this card now, or tap Next and I will open one for you.',
    primary: 'Next',
  },
  {
    id: 'listen', screen: 'vot-one-letter', enter: 'openLetter',
    target: { selector: '.hero-play-pill' }, act: 'press', seekKey: 'one:chosen-by-god',
    label: 'Listen',
    title: 'Hear it read aloud',
    afterTitle: 'Hear it?',
    text: 'Tap Listen. The words light up as they are read, and the page follows along.',
    tip: 'Tap it now, or tap Next and I will do it for you.',
    after: 'The words light up as they are read, and the page follows along.',
    primary: 'Next',
  },
  /* HIGHLIGHTING GETS A STOP (Corbin, 2026-09-10). It used to be a clause in the closing
     card — "Hold on any text to highlight it or add a note" — which tells the reader a
     feature exists at the moment the tour stops showing them anything. This rides the letter
     screen the Listen stop already opened (same `screen`, same `enter`, so no navigation is
     added) and rings a PARAGRAPH rather than a control, because here the text is the thing
     being taught. `highlightDemo` paints the real highlight's colour on that paragraph and
     writes NOTHING: see tour-controller.js, where the paint and its removal live. Its card DOCKS
     like the Listen stops' — same rule (nothing sits over text the tour is showing something on)
     and the geometry insists too, a letter paragraph being most of a phone screen. */
  {
    id: 'highlight', screen: 'vot-one-letter', enter: 'openLetter',
    target: { selector: '.letter-para' }, act: 'highlightDemo',
    label: 'Highlight',
    title: 'Mark what speaks to you',
    text: HIGHLIGHT_GESTURE_WORDS + ' You find your highlights and notes in the Yours tab.',
    tip: 'Try it now, or tap Next and I will show you.',
    after: 'See the color? ' + byHand('Press and hold', 'Drag across') + ' any line to do this yourself, any time. Tap Next when you are ready.',
    primary: 'Next',
  },
  /* THE WEB GETS A STOP (Corbin, 2026-09-11: "add a stop about it to the tutorial … both the
     trailer and the tutorial should mention both halves of the scripture web"). It rings the
     Home button the same ask put back, so `enter` is goHome (the highlight stop leaves the tour
     on the letter; one navigation, as the journal and backup stops pay). The three sentences are
     the trailer slide's own (Creative's cut 8), so the app and the trailer agree, and they name
     both halves by their on-screen names. It sat after the Bible stop until 2026-09-13, when the
     Bible moved to the end so the tour could finish with the verses still being read. */
  /* The three tabs (2026-11-10): the web's one way in is Read > Explore, so the stop rings that card on Home. */
  {
    id: 'scripture-web', screen: 'home', enter: 'goHome',
    target: { selector: '.home-web', text: 'Scripture Web' }, act: null,
    label: 'The Scripture Web',
    title: 'See the Scriptures as a web',
    text: 'Where one verse points to another, a thread is drawn. Scripture Web shows the threads of the whole Bible. My Web shows the links you make yourself.',
    tip: 'Tap a thread to read both ends.',
    primary: 'Next',
  },
  /* SONGS OF THE LETTERS GET A STOP (ai-music L8, 2026-09-25): the Home card, after the listening stops. It sits
     after the Scripture Web stop, not straight after Listen, so the tour does not go Home and back to the letter
     for the highlight stop: it is the second of the Home stops that follow the letter stops. Rings the card; the words are the design's (README §3.10). */
  /* The three tabs (2026-11-10): Songs live in Listen, so the stop opens the Listen tab and rings its row. */
  {
    id: 'songs', screen: 'audio-library', enter: 'goListen',
    target: { selector: '.ui-door', text: 'Songs of the Letters' }, act: null,
    label: 'Songs of the Letters',
    title: 'Songs from the letters',
    text: 'Songs made by the flock from the letters. Tap to listen.',
    primary: 'Next',
  },
  {
    id: 'journal', screen: 'journal-home', enter: 'goJournalHub',
    target: { selector: '.jrn-fab-newentry, .jrn-hub .ui-empty .ui-btn' }, act: null,
    label: 'Journal',
    title: 'Keep your own notes in the Journal',
    text: 'Your Journal is in the Yours tab. Tap here to write an entry. It saves by itself as you write.',
    primary: 'Next',
  },
  /* READING PLANS GET A STOP (mw18 C8, the hub 2026-10-23): after the Journal, the other Yours stop, so the tour
     goes there with one navigation. Rings what there is to read on the start page (a reader with no plan lands on it), or the plan's own day. */
  {
    id: 'plans', screen: 'reading-plans', enter: 'goReadingPlans',
    target: { selector: '.pl-pick, .pl-today, .plans-screen .ui-row' }, act: null,
    label: 'Reading plans',
    title: 'Read a little each day',
    text: 'Reading plans are in the Yours tab. Choose what to read and how much a day. Each day’s reading then waits for you there.',
    primary: 'Next',
  },
  {
    id: 'backup', screen: 'settings', enter: 'openSettingsData', settingsGroup: 'data',
    target: { selector: '[data-settings-group="data"] button', text: 'Back up now' }, act: null,
    label: 'Your data',
    title: 'Keep a backup',
    text: 'Your notes stay on this phone. One tap on Back up now saves a backup file. Restore from a backup brings it back.',
    primary: 'Next',
  },
  /* SETTINGS GETS A STOP (Corbin, 2026-09-10: "a stop showing users they can toggle certain
     features on/off in settings"). It rides the Settings screen the backup stop already opened
     (same `screen`, same `enter`, so no navigation is added), opens the Reading group and rings
     the dice row — the same feature the reader met on Home — and names three features by the
     words the reader sees on screen. "toggle" is on the banned list; "switched on or off" is
     what the card says. */
  {
    id: 'settings', screen: 'settings', enter: 'openSettingsData', settingsGroup: 'reading',
    target: { selector: '[data-settings-group="reading"] .settings-row', text: 'Surprise me button' }, act: null,
    label: 'Settings',
    title: 'Make it yours',
    /* Corbin, 2026-09-11: say too that whole features go quiet here — "control many UI
       features (like disabling search, history, other icons, etc)". Search and History are the
       rows' own names; "the icons in the top bar" are one now, the Bookmark button. */
    /* n119 (A08.9): two short sentences, not one of fifty words; the names are the rows' own. */
    text: 'Most of what you have seen can be switched on or off here in Settings: the Surprise me button, the Continue button, Auto-scroll, Search, Tabs, History and the bookmark button. Turn off what you don’t use.',
    primary: 'Next',
  },
  /* THE TOUR ENDS ON THE BIBLE (Corbin, 2026-09-12, and the Tour Reviewer's reorder, accepted
     2026-09-13). The Bible stop presses Listen; the two stops after it teach the player over
     that same playback; the closing card sits over the verses still lighting up. Its `enter`
     is openBible from wherever the tour was (Settings, going forward) — and its card says so. */
  {
    id: 'bible', screen: 'bible-ch', enter: 'openBible',
    target: { selector: '.hero-play-pill' }, act: 'press',
    label: 'The Bible',
    title: 'The Bible too, verse by verse',
    text: 'I opened John 3 for you: Read › The Bible › New Testament › John › 3. Tap Listen and the verses light up one by one as they are read.',
    after: 'Hear it? Each verse lights up as it is read. Tap Next when you are ready.',
    primary: 'Next',
  },
  /* THE PLAYER (Corbin, 2026-09-12). The bar's own "Open listening controls" button is the
     ring; the press opens the full player, and the ring moves to its Voice tile — the
     recordings of the Bible here, a letter's readers on a letter — or, on a recording with one voice, to
     the transport (first on-screen match of the comma selector). `doneIf`: the sheet
     already open (the reader tapped the bar, or Back from the next stop) is the press done. */
  {
    id: 'player', screen: 'bible-ch', enter: 'ensureListening', listening: true,
    target: { selector: '.audio-bar-summary' }, act: 'press',
    afterTarget: { selector: '.np-tool-voice:not(:disabled)', or: '.audio-manager-transport' },
    doneIf: { selector: '.audio-manager-sheet', present: true },
    label: 'The Player',
    title: 'Whatever is playing lives here',
    text: 'The bar at the bottom shows what is being read. Tap it to open the player.',
    tip: 'Tap it now, or tap Next and I will open it for you.',
    // Five lines of a docked card on a phone: 162 characters (tour-steps.test.js, measured 2026-09-13).
    // Leads with the teaching (the Tour Reviewer's D6): where a card is cut, the cut line must not be this one.
    after: 'Voice changes who reads: the chapter starts again in it, and the rest follow. Pause, skip or slow it here too. Tap Next when you are ready.',
    primary: 'Next',
  },
  /* BACK TO THE WORDS. The player's ⌄ (a real 48 px button, class sheet-handle-back) is the ring; the press
     closes the player and the reading is the brightest thing on the screen again. `doneIf`: no
     sheet on the page — the reader closed it by ⌄, by the backdrop or by Back, or Back arrived
     here from the closing card — is the press done. Nothing here the reader can try inside the
     tour and fail: the dim panes leave only ⌄ open. */
  {
    id: 'back-to-words', screen: 'bible-ch', enter: 'ensureListening', listening: true,
    target: { selector: '.audio-manager-sheet .sheet-handle-back' }, act: 'press',
    doneIf: { selector: '.audio-manager-sheet', present: false },
    label: 'Back to the Words',
    title: 'Close the player, keep listening',
    text: 'Tap the arrow at the top of the player to put it away. The reading continues.',
    tip: 'Tap it now, or tap Next and I will do it for you.',
    // The letters' half of Corbin's ask lives here: the same row switches a letter's reader.
    after: 'You are back with the words, and they keep lighting up as they are read. Tap Next when you are ready.',
    primary: 'Next',
  },
  /* The closing card docks over John 3 with the verses still being read: Done leaves the
     playback running (tour-controller end(keepAudio)); Skip, Escape and Android Back stop it
     like every other exit. `listening` docks the card and keeps the column open above it. */
  {
    id: 'done', screen: 'bible-ch', enter: 'ensureListening', listening: true, target: null, act: null,
    title: "That's the tour",
    // Highlighting used to be taught here, in passing. It has its own stop now, so teaching it
    // again on the way out would repeat it at the one moment nothing can be shown.
    // n120 (A08.11): Done keeps John 3 playing, so the card says so and where to pause it.
    text: 'John 3 keeps playing; pause it from the bar at the bottom. You can see this tour again from Settings. Enjoy your reading.',
    primary: 'Done',
  },
];

// The numbered stops: everything after the welcome card, the closing card included (its eyebrow reads "N of N").
const NUMBERED = STOPS.length - 1;
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen'];
/** The stop count as the word the sentences use ("thirteen stops, about three minutes"; n284). */
export const TOUR_STOPS_WORD = WORDS[NUMBERED] || String(NUMBERED);
/** The minutes the same sentences promise (the Orchestrator, 2026-09-13, for eleven stops; still honest at thirteen quick ones). */
export const TOUR_MINUTES_WORD = 'three';

/** @type {ReadonlyArray<TourStep>} */
export const TOUR_STEPS = Object.freeze(STOPS.map((s, i) => Object.freeze({
  ...s,
  number: i,
  eyebrow: i === 0 ? s.eyebrow : `${i} of ${NUMBERED}${s.label ? ' · ' + s.label : ''}`,
  text: i === 0 ? s.text.replace('{stops}', TOUR_STOPS_WORD).replace('{minutes}', TOUR_MINUTES_WORD) : s.text,
})));

export function stepCount() { return TOUR_STEPS.length; }
export function nextIndex(i) { return Math.min(TOUR_STEPS.length - 1, i + 1); }
export function prevIndex(i) { return Math.max(0, i - 1); }

/** The first banned word found in `text`, or null. */
export function bannedWord(text) {
  const t = String(text || '');
  for (const w of BANNED) {
    const re = new RegExp('(^|[^A-Za-z])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^A-Za-z]|$)', w === w.toUpperCase() ? '' : 'i');
    if (re.test(t)) return w;
  }
  return null;
}

/**
 * The control a stop rings: the first match that is actually on screen. The
 * pager keeps a copy of the neighbouring letters parked off-screen, so a bare
 * querySelector would ring a Listen pill the reader cannot see.
 * `or` is looked for only when the first selector finds nothing (a list with a
 * comma would take whichever comes first on the page).
 * @param {{target: {selector:string, text?:string, or?:string}|null}} step
 * @param {Document|Element} [root]
 * @returns {Element|null}
 */
export function findTarget(step, root) {
  const t = step && step.target;
  if (!t || !t.selector) return null;
  const doc = root || (typeof document !== 'undefined' ? document : null);
  if (!doc) return null;
  const vw = (typeof window !== 'undefined' && window.innerWidth) || 100000;
  const want = t.text ? String(t.text).toLowerCase() : null;
  for (const el of [t.selector, t.or].flatMap((s) => (s ? [...doc.querySelectorAll(s)] : []))) {
    if (want && !(el.textContent || '').toLowerCase().includes(want)) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.right <= 0 || r.left >= vw) continue;
    return el;
  }
  return null;
}
