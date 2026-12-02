/* tour-controller — the one object that runs the tour.
   ──────────────────────────────────────────────────────
   RED first (review-tutorial, 2026-09-04). Locks down:
     A) start() makes the tour active at the welcome card, ready at once
        (the overlay ships in bundle-d since lz1), and runs the stop's
        `enter` through the nav the app attached.
     B) next() performs the stop's act (press the target / navigate) and
        moves on; targetPressed() moves on WITHOUT acting again (the reader
        already tapped the control); back() re-enters the previous stop;
        Next on the closing card finishes.
     C) skip() and finish() both end the tour and record the durable
        flag; "Maybe later" on the prompt is session-only.
     D) shouldPrompt(): Home only, after About, never once the flag is set,
        never while the tour runs, and not again this session after Maybe
        later.
     E) subscribe/getVersion notify on every state change (React reads it
        with useSyncExternalStore like every other store).
*/
import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TourController, TOUR_LATER_MS } from './tour-controller.js';
import { modalRegistry } from '../hooks/use-modal-registry.js';
import { TourDoneFlagStore, AboutSeenFlagStore } from '../stores/app-flag-stores.js';

const nav = () => ({ goHome: vi.fn(), goLibrary: vi.fn(), goListen: vi.fn(), openLetter: vi.fn(), openBible: vi.fn(), goJournalHub: vi.fn(), openSettingsData: vi.fn() });

beforeEach(() => {
  localStorage.clear();
  TourDoneFlagStore._resetForTests({ forceLoaded: true });
  AboutSeenFlagStore._resetForTests({ forceLoaded: true });
  TourController._resetForTests();
  document.body.innerHTML = '';
  delete /** @type {any} */ (window).__loadScreensE;
});

describe('TourController — the words bundles d and e reach only through here', () => {
  it('hands out the highlight gesture words the hint pill says (F2.1), the same string tour-steps owns', async () => {
    const steps = await import('./tour-steps.js');
    expect(typeof TourController.highlightWords, 'TourController.highlightWords must exist').toBe('function');
    expect(TourController.highlightWords()).toBe(steps.HIGHLIGHT_GESTURE_WORDS);
    expect(TourController.stopsWord()).toBe(steps.TOUR_STOPS_WORD);      // the sibling it mirrors
    expect(TourController.minutesWord()).toBe(steps.TOUR_MINUTES_WORD);  // and the minutes beside it
  });
});

describe('TourController — start', () => {
  it('starts inactive; start() activates at the welcome card and notifies', () => {
    const cb = vi.fn();
    TourController.subscribe(cb);
    expect(TourController.getState().active).toBe(false);
    const v0 = TourController.getVersion();
    TourController.attachNav(nav());
    TourController.start('prompt');
    const s = TourController.getState();
    expect(s.active).toBe(true);
    expect(s.index).toBe(0);
    expect(s.step.id).toBe('welcome');
    expect(s.from).toBe('prompt');
    expect(TourController.getVersion()).toBeGreaterThan(v0);
    expect(cb).toHaveBeenCalled();
  });

  it('is ready at once and asks no loader: the overlay ships in bundle-d (lz1)', () => {
    const w = /** @type {any} */ (window);   // the retired loader's name, which tsc refuses uncast
    w.__loadScreensE = vi.fn(() => new Promise(() => {}));
    TourController.attachNav(nav());
    TourController.start('settings');
    expect(TourController.getState().ready).toBe(true);
    expect(w.__loadScreensE).not.toHaveBeenCalled();
  });

  it('runs the welcome stop\'s enter (go Home) so a tour started from Settings begins on Home', () => {
    const n = nav();
    TourController.attachNav(n);
    TourController.start('settings');
    expect(n.goHome).toHaveBeenCalledTimes(1);
  });
});

describe('TourController — moving', () => {
  it('next() from welcome goes to the letters stop (still Home, no act)', () => {
    const n = nav();
    TourController.attachNav(n);
    TourController.start('prompt');
    TourController.next();
    expect(TourController.getState().step.id).toBe('letters');
    expect(n.openLetter).not.toHaveBeenCalled();
  });

  it('next() on the letters stop opens a letter for the reader, then the listen stop is current', () => {
    const n = nav();
    TourController.attachNav(n);
    TourController.start('prompt');
    TourController.next(); TourController.next();
    expect(n.openLetter).toHaveBeenCalledTimes(1);
    expect(TourController.getState().step.id).toBe('listen');
  });

  it('targetPressed() on the letters stop still opens the letter (the tile only reaches the Volumes index)', () => {
    const n = nav();
    TourController.attachNav(n);
    TourController.start('prompt');
    TourController.next();
    TourController.targetPressed();          // the reader tapped the tile
    expect(n.openLetter).toHaveBeenCalledTimes(1);   // the listen stop's enter, not the act
    expect(TourController.getState().step.id).toBe('listen');
  });

  it('targetPressed() on a press stop never clicks the control a second time', () => {
    document.body.innerHTML = '<button class="hero-play-pill">Listen</button>';
    const pill = document.querySelector('.hero-play-pill');
    pill.getBoundingClientRect = () => /** @type {any} */ ({ x: 133, y: 271, width: 94, height: 25, left: 133, right: 227, top: 271, bottom: 296 });
    const onClick = vi.fn();
    pill.addEventListener('click', onClick);
    const n = nav();
    TourController.attachNav(n);
    TourController.start('prompt');
    TourController.next(); TourController.next();     // → listen
    TourController.targetPressed();                   // the reader pressed Listen: the stop stays, marked pressed
    expect(onClick).not.toHaveBeenCalled();
    expect(TourController.getState().step.id).toBe('listen');
    expect(TourController.getState().pressed).toBe(true);
    // Three stops on, through the highlight demonstration, and the pill is still not clicked.
    TourController.next();                            // → highlight
    TourController.next(); TourController.next();      // demonstrate, stay; then → scripture-web
    expect(onClick).not.toHaveBeenCalled();
    expect(TourController.getState().step.id).toBe('scripture-web');
    expect(n.goHome).toHaveBeenCalledTimes(3);        // the welcome card's enter, the letters stop's, and this stop's (Read > Explore)
  });

  it('next() on a press stop clicks the visible target once, then moves on', () => {
    document.body.innerHTML = '<button class="hero-play-pill">Listen</button>';
    const pill = document.querySelector('.hero-play-pill');
    pill.getBoundingClientRect = () => /** @type {any} */ ({ x: 133, y: 271, width: 94, height: 25, left: 133, right: 227, top: 271, bottom: 296 });
    const onClick = vi.fn();
    pill.addEventListener('click', onClick);
    const n = nav();
    TourController.attachNav(n);
    TourController.start('prompt');
    TourController.next(); TourController.next();     // → listen
    TourController.next();                            // press Listen, stay
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(TourController.getState().step.id).toBe('listen');
    TourController.next();                            // → highlight
    TourController.next(); TourController.next();      // demonstrate, stay; then → scripture-web
    expect(onClick).toHaveBeenCalledTimes(1);         // once, and only on the stop that asked for it
    expect(TourController.getState().step.id).toBe('scripture-web');
    // Six stops on (songs joined the Home stops 2026-09-25, plans 2026-10-23), at the Bible stop, the pill on this page is pressed again — and only then.
    for (let i = 0; i < 6; i++) TourController.next();
    expect(TourController.getState().step.id).toBe('bible');
    expect(n.openBible).toHaveBeenCalledTimes(1);     // the bible stop's enter
    expect(onClick).toHaveBeenCalledTimes(1);
    TourController.next();
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('back() re-enters the previous stop', () => {
    const n = nav();
    TourController.attachNav(n);
    TourController.start('prompt');
    // welcome → letters → listen (press, stay) → highlight (demonstrate, stay) → scripture-web.
    // A count is the wrong unit here — the press-style stops take two next()s each — so the walk
    // is asserted at its destination rather than trusted.
    for (let i = 0; i < 6; i++) TourController.next();
    expect(TourController.getState().step.id).toBe('scripture-web');
    const entered = n.openLetter.mock.calls.length;
    TourController.back();
    expect(TourController.getState().step.id).toBe('highlight');
    // Re-entering means the stop's own `enter` runs again, which is what keeps the picture matching
    // the words. Measured as a delta so it does not encode how many stops share openLetter.
    expect(n.openLetter.mock.calls.length).toBe(entered + 1);
  });

  it('back() on the welcome card stays put', () => {
    TourController.attachNav(nav());
    TourController.start('prompt');
    TourController.back();
    expect(TourController.getState().index).toBe(0);
  });

  it('next() on the closing card finishes and records the flag', () => {
    TourController.attachNav(nav());
    TourController.start('prompt');
    // Every stop takes one Next, the three that stay (press / highlightDemo) take two; the walk
    // is bounded so a tour that never reaches the closing card fails here rather than spinning.
    for (let i = 0; i < 40 && TourController.getState().step.id !== 'done'; i++) TourController.next();
    expect(TourController.getState().step.id).toBe('done');
    TourController.next();
    expect(TourController.getState().active).toBe(false);
    expect(TourDoneFlagStore.is()).toBe(true);
  });
});

describe('TourController — leaving', () => {
  it('skip() ends the tour and records the durable flag', () => {
    TourController.attachNav(nav());
    TourController.start('prompt');
    TourController.skip();
    expect(TourController.getState().active).toBe(false);
    expect(TourDoneFlagStore.is()).toBe(true);
  });

  it('dismissPrompt("later") is never the durable flag; dismissPrompt("never") is', () => {
    TourController.dismissPrompt('later');
    expect(TourDoneFlagStore.is()).toBe(false);
    expect(TourController.getState().promptDismissed).toBe(true);
    TourController._resetForTests();
    TourController.dismissPrompt('never');
    expect(TourDoneFlagStore.is()).toBe(true);
  });

  /* 2026-09-25: "Maybe later" was session-only, and a PWA reload is a new launch, so the offer
     came straight back (a UX walk ranked it the #3 friction). It now snoozes for three days. */
  it('"Maybe later" survives a relaunch for three days, then the offer returns', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-09-25T02:00:00Z'));
      AboutSeenFlagStore.set();
      TourController.dismissPrompt('later');
      TourController._resetForTests();                       // the reload: a fresh launch, same storage
      expect(TourController.shouldPrompt({ screen: 'home' }), 'a reload keeps the snooze').toBe(false);
      vi.setSystemTime(new Date(Date.now() + TOUR_LATER_MS - 1000));
      expect(TourController.shouldPrompt({ screen: 'home' })).toBe(false);
      vi.setSystemTime(new Date(Date.now() + 2000));
      expect(TourController.shouldPrompt({ screen: 'home' }), 'three days on, it offers again').toBe(true);
    } finally { vi.useRealTimers(); }
  });
});

describe('TourController — shouldPrompt', () => {
  it('prompts on Home after About, and nowhere else', () => {
    AboutSeenFlagStore.set();
    expect(TourController.shouldPrompt({ screen: 'home' })).toBe(true);
    expect(TourController.shouldPrompt({ screen: 'settings' })).toBe(false);
  });
  it('no longer prompts over the first letter (the UI pass, U §4: the offer is a card at the end of the Read tab)', () => {
    AboutSeenFlagStore.set();
    const first = TourController.firstLetter();
    expect(first).toEqual({ volKey: 'one', id: 'chosen-by-god', screen: 'vot-one-letter' });
    expect(TourController.shouldPrompt({ screen: first.screen, letterId: first.id })).toBe(false);
    expect(TourController.shouldPrompt({ screen: first.screen, letterId: 'the-wide-path' })).toBe(false);
    expect(TourController.shouldPrompt({ screen: 'wtlb-entry', letterId: first.id })).toBe(false);
  });
  it('never before About is seen, never after the flag, never while running, not after Maybe later', () => {
    expect(TourController.shouldPrompt({ screen: 'home' })).toBe(false);
    AboutSeenFlagStore.set();
    TourController.dismissPrompt('later');
    expect(TourController.shouldPrompt({ screen: 'home' })).toBe(false);
    TourController._resetForTests();
    TourDoneFlagStore.set();
    expect(TourController.shouldPrompt({ screen: 'home' })).toBe(false);
    TourDoneFlagStore.clear();
    TourController.attachNav(nav());
    TourController.start('prompt');
    expect(TourController.shouldPrompt({ screen: 'home' })).toBe(false);
  });
});

/* Device run (emulator-5554, 2026-09-04): the tour pressed Listen and moved on at once, so the
   reader never saw the words light up, and the playback it started ran on into the Journal and
   Settings, where the player bar hid the New Entry button under the ring. The rule now: a Listen
   stop stays until the reader has heard it, and the tour ends what the tour started. */
describe('TourController — a Listen stop stays, and the tour ends what it started', () => {
  const pill = () => {
    document.body.innerHTML = '<button class="hero-play-pill">Listen</button>';
    const el = /** @type {HTMLElement} */ (document.querySelector('.hero-play-pill'));
    el.getBoundingClientRect = () => /** @type {any} */ ({ x: 133, y: 271, width: 94, height: 25, left: 133, right: 227, top: 271, bottom: 296 });
    return el;
  };
  const toListen = () => { TourController.attachNav(nav()); TourController.start('prompt'); TourController.next(); TourController.next(); };
  let audio;
  beforeEach(() => { audio = { stop: vi.fn(), syncKeepAlive: vi.fn() }; /** @type {any} */ (globalThis).AudioPlayer = audio; });

  it('ending the tour asks the player to raise the keep-alive edge it held back', () => {
    TourController.attachNav(nav()); TourController.start('settings');
    TourController.skip();
    expect(audio.syncKeepAlive).toHaveBeenCalledTimes(1);
  });

  it('next() on a Listen stop presses the control and STAYS, marked pressed; the second next() moves on', () => {
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    toListen();
    expect(TourController.getState().step.id).toBe('listen');
    TourController.next();
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(TourController.getState().step.id).toBe('listen');
    expect(TourController.getState().pressed).toBe(true);
    TourController.next();
    expect(TourController.getState().step.id).toBe('highlight');
    expect(TourController.getState().pressed).toBe(false);
    expect(clicks).toHaveBeenCalledTimes(1);
  });

  // Sweep mw12: with the ringed control gone the overlay says 'I could not find it on this screen. Press Next
  // to go on.', but Next stayed, marked the stop pressed and swapped in the after-words ('Hear it?') over
  // nothing playing; a second Next was needed. The overlay now tells the controller (targetMissing).
  it('next() on a Listen stop the overlay could not find moves on, as the card promises', () => {
    document.body.innerHTML = '';
    toListen();
    expect(TourController.getState().step.id).toBe('listen');
    TourController.targetMissing(true);                              // the overlay waited and gave up
    TourController.next();
    expect(TourController.getState().step.id).toBe('highlight');
    expect(TourController.getState().pressed).toBe(false);
  });

  it('next() on the highlight stop the overlay could not find moves on too', () => {
    const el = pill(); el.addEventListener('click', () => {});
    toListen(); TourController.next(); TourController.next();      // listen pressed, then on to highlight
    expect(TourController.getState().step.id).toBe('highlight');
    TourController.targetMissing(true);
    TourController.next();
    expect(TourController.getState().step.id).not.toBe('highlight');
    expect(TourController.getState().pressed).toBe(false);
  });

  it('an early Next, before the overlay has given up on the control, still stays on the stop', () => {
    document.body.innerHTML = '';
    toListen();
    TourController.next();
    expect(TourController.getState().step.id).toBe('listen');
    expect(TourController.getState().pressed).toBe(true);
  });

  it("the overlay's 'missing' belongs to one stop: the next stop starts with it cleared", () => {
    document.body.innerHTML = '';
    TourController.attachNav(nav()); TourController.start('prompt'); TourController.next();
    TourController.targetMissing(true);
    TourController.next();                                           // on to the Listen stop
    expect(TourController.getState().step.id).toBe('listen');
    TourController.next();                                           // nothing said about THIS stop yet: stays
    expect(TourController.getState().step.id).toBe('listen');
  });

  it("the reader's own tap on the ringed Listen also stays, marked pressed", () => {
    pill(); toListen();
    TourController.targetPressed();
    expect(TourController.getState().step.id).toBe('listen');
    expect(TourController.getState().pressed).toBe(true);
  });

  it('leaving a pressed Listen stop stops the playback the tour started: next, back, skip', () => {
    pill(); toListen();
    TourController.next(); expect(audio.stop).not.toHaveBeenCalled();   // pressed: still playing, on purpose
    TourController.next(); expect(audio.stop).toHaveBeenCalledTimes(1);  // → bible: stopped
    TourController.back(); expect(audio.stop).toHaveBeenCalledTimes(1);  // nothing was started at bible
    TourController.next(); TourController.back(); expect(audio.stop).toHaveBeenCalledTimes(2);
    TourController.next(); TourController.next();                          // → listen, press again
    TourController.skip(); expect(audio.stop).toHaveBeenCalledTimes(3);
  });

  it('playback the READER started before the tour is never stopped by it', () => {
    // Settings › Help › Show me around while a letter plays: the tour pressed nothing, so it
    // owns nothing. (If a press at a Listen stop then REPLACES the reader's track, that
    // replacement is the press itself, and leaving the stop stops the tour's track; the reader's
    // was already gone, so there is nothing left to protect.) Only a press at a Listen stop (the tour's or the reader's tap on the ringed
    // control) makes the playback the tour's to end.
    pill();
    TourController.attachNav(nav()); TourController.start('settings');
    TourController.next();                 // letters
    TourController.back(); TourController.next();
    TourController.skip();
    expect(audio.stop).not.toHaveBeenCalled();
    TourController.start('settings'); TourController.next(); TourController.next();   // listen, not pressed
    TourController.next();                 // pressed: the tour now owns it
    TourController.skip();
    expect(audio.stop).toHaveBeenCalledTimes(1);
  });

  it('a stop the tour did not press is left alone', () => {
    pill(); toListen();
    TourController.next(); TourController.next();   // press Listen, → highlight: stopped once
    TourController.next(); TourController.next();   // demonstrate, → scripture-web: the demonstration starts no audio
    expect(audio.stop).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 6; i++) TourController.next();                    // songs, journal, plans, backup, settings → bible
    expect(TourController.getState().step.id).toBe('bible');
    expect(audio.stop).toHaveBeenCalledTimes(1);
  });
});

/* THE LISTENING SPAN (Corbin, 2026-09-12; the reorder of 2026-09-13). The tour ends over the Bible:
   the Bible stop presses Listen, the player stop and the back-to-words stop teach the player over that
   playback, and the closing card sits over the verses. So the playback the Bible press started is KEPT
   while the tour moves inside the span (bible → player → back-to-words → done) and STOPPED — with the
   sheet closed — when the tour leaves the span for any other stop (Back to the Bible stop, which presses
   Listen afresh and would otherwise pause it) or ends by Skip, Escape or Android Back. Only Done keeps
   it: the reader is left listening. */
describe('TourController — the listening span keeps the Bible playback, and the tour ends it by every door but Done', () => {
  const bibleScreen = () => {
    document.body.innerHTML = '<button class="hero-play-pill">Listen</button>';
    const el = /** @type {HTMLElement} */ (document.querySelector('.hero-play-pill'));
    el.getBoundingClientRect = () => /** @type {any} */ ({ x: 133, y: 271, width: 94, height: 25, left: 133, right: 227, top: 271, bottom: 296 });
    return el;
  };
  /** The listening sheet as AudioManagerSheet puts it on the modal registry while it renders (hooks-1). */
  const sheetOpen = () => {
    document.body.insertAdjacentHTML('beforeend', '<div class="audio-manager-sheet"><button class="sheet-handle-back">‹</button></div>');
    const close = vi.fn(() => { const s = document.querySelector('.audio-manager-sheet'); if (s) s.remove(); modalRegistry.unregister('audio-manager-sheet'); });
    modalRegistry.register({ id: 'audio-manager-sheet', dismiss: close });
    return close;
  };
  /** Walk to the Bible stop from the start (every earlier stop pressed by the reader, so nothing plays yet). */
  const toBible = () => {
    TourController.attachNav(nav());
    TourController.start('settings');
    for (let i = 0; i < 20 && TourController.getState().step.id !== 'bible'; i++) TourController.targetPressed();
    expect(TourController.getState().step.id).toBe('bible');
    audio.stop.mockClear();
  };
  let audio;
  beforeEach(() => {
    audio = { stop: vi.fn(), syncKeepAlive: vi.fn(), getState: vi.fn(() => ({ status: 'playing', queue: [{ key: 'bible-brm-kjv:john' }], qi: 0 })) };
    /** @type {any} */ (globalThis).AudioPlayer = audio;
  });
  afterEach(() => { delete /** @type {any} */ (window).__closeSheet; modalRegistry.unregister('audio-manager-sheet'); });

  it('leaving the pressed Bible stop for the player stop keeps the playback; so does moving on to back-to-words and to the closing card', () => {
    bibleScreen(); toBible();
    TourController.next();                                   // press Listen: playing, the tour's
    expect(TourController.getState().pressed).toBe(true);
    TourController.next();                                   // → player
    expect(TourController.getState().step.id).toBe('player');
    expect(audio.stop).not.toHaveBeenCalled();
    TourController.next(); TourController.next();            // press the bar (nothing here to click), → back-to-words
    expect(TourController.getState().step.id).toBe('back-to-words');
    TourController.next(); TourController.next();            // press ‹ (nothing here), → done
    expect(TourController.getState().step.id).toBe('done');
    expect(audio.stop).not.toHaveBeenCalled();
  });

  it('Done on the closing card ends the tour and LEAVES the reading running; the flag is recorded', () => {
    bibleScreen(); toBible();
    TourController.next(); TourController.next(); TourController.next(); TourController.next(); TourController.next(); TourController.next();
    expect(TourController.getState().step.id).toBe('done');
    TourController.next();                                   // Done
    expect(TourController.getState().active).toBe(false);
    expect(audio.stop).not.toHaveBeenCalled();
    expect(TourDoneFlagStore.is()).toBe(true);
    expect(audio.syncKeepAlive).toHaveBeenCalledTimes(1);
  });

  it('Skip from inside the span stops the playback and closes the sheet the player stop opened', () => {
    bibleScreen(); toBible();
    TourController.next(); TourController.next();            // playing, → player
    const close = sheetOpen();                               // the press opened the sheet
    TourController.next();                                   // press the bar: pressed
    TourController.skip();
    expect(audio.stop).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.audio-manager-sheet')).toBeNull();
  });

  it('Skip from the closing card stops it too (only Done keeps it)', () => {
    bibleScreen(); toBible();
    for (let i = 0; i < 6; i++) TourController.next();
    expect(TourController.getState().step.id).toBe('done');
    TourController.skip();
    expect(audio.stop).toHaveBeenCalledTimes(1);
  });

  it('Back from the player stop to the Bible stop stops the playback — the Bible stop presses Listen afresh', () => {
    bibleScreen(); toBible();
    TourController.next(); TourController.next();            // playing, → player
    const close = sheetOpen();
    TourController.back();
    expect(TourController.getState().step.id).toBe('bible');
    expect(TourController.getState().pressed).toBe(false);
    expect(audio.stop).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('Back from the closing card to back-to-words, and from there to the player stop, keeps it (inside the span)', () => {
    bibleScreen(); toBible();
    for (let i = 0; i < 6; i++) TourController.next();
    expect(TourController.getState().step.id).toBe('done');
    TourController.back(); expect(TourController.getState().step.id).toBe('back-to-words');
    TourController.back(); expect(TourController.getState().step.id).toBe('player');
    expect(audio.stop).not.toHaveBeenCalled();
  });

  it('a sheet left open outside the span is closed by Skip as well (the reader opened it; the tour tidies)', () => {
    TourController.attachNav(nav()); TourController.start('settings'); TourController.next();   // letters
    const close = sheetOpen();
    TourController.skip();
    expect(close).toHaveBeenCalledTimes(1);
    expect(audio.stop).not.toHaveBeenCalled();               // the tour pressed nothing: not its playback
  });

  it('a sheet open over the player holds the legacy slot; the tour still closes the player itself (hooks-1)', () => {
    TourController.attachNav(nav()); TourController.start('settings'); TourController.next();
    const close = sheetOpen();
    const speedSheet = vi.fn(); /** @type {any} */ (window).__closeSheet = speedSheet;
    TourController.skip();
    expect(close).toHaveBeenCalledTimes(1);
    expect(speedSheet).not.toHaveBeenCalled();
  });

  it('a Settings select sheet is not the listening sheet: with no .audio-manager-sheet on the page, __closeSheet is left alone', () => {
    TourController.attachNav(nav()); TourController.start('settings'); TourController.next();
    const close = vi.fn(); /** @type {any} */ (window).__closeSheet = close;
    TourController.skip();
    expect(close).not.toHaveBeenCalled();
  });
});

/* ensureListening's second half. The listening stops' `enter` (hooks/use-tour.js) opens John 3 and asks
   the controller to press the Bible screen's own Listen pill — the very press the Bible stop makes —
   unless the tour's book is already up. The pill may mount a frame after the screen is asked for, so
   the press waits for it (bounded), and it is FENCED like next()'s own press: the overlay's listener on
   the pill must not read it as the reader's tap. */
describe('TourController.pressListenIfIdle — the listening span starts John 3 when nothing of the tour\'s is up', () => {
  const pill = () => {
    document.body.innerHTML = '<button class="hero-play-pill">Listen</button>';
    const el = /** @type {HTMLElement} */ (document.querySelector('.hero-play-pill'));
    el.getBoundingClientRect = () => /** @type {any} */ ({ x: 133, y: 271, width: 94, height: 25, left: 133, right: 227, top: 271, bottom: 296 });
    return el;
  };
  const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
  let audio, state;
  beforeEach(() => {
    state = { status: 'idle', queue: [], qi: 0 };
    audio = { stop: vi.fn(), syncKeepAlive: vi.fn(), getState: vi.fn(() => state) };
    /** @type {any} */ (globalThis).AudioPlayer = audio;
  });

  it('presses the pill once when nothing plays, and reports isPressing() during the click (the fence)', async () => {
    const el = pill();
    const seen = [];
    el.addEventListener('click', () => seen.push(TourController.isPressing()));
    TourController.pressListenIfIdle('john');
    expect(seen).toEqual([]);                                // the press waits for a frame: the screen may be mounting
    await frame(); await frame();
    expect(seen).toEqual([true]);
    await frame(); await frame();
    expect(seen).toEqual([true]);                            // once
  });

  it('presses nothing when the tour\'s book is already up — playing, paused or loading', async () => {
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    for (const status of ['playing', 'paused', 'loading']) {
      state = { status, queue: [{ key: 'bible-wop-nkjv:john' }], qi: 0 };
      TourController.pressListenIfIdle('john');
      await frame(); await frame();
    }
    expect(clicks).not.toHaveBeenCalled();
  });

  it('a letter, or another book, playing is not the tour\'s: the pill is pressed (the press replaces it, as the Bible stop\'s does)', async () => {
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    state = { status: 'playing', queue: [{ key: 'one:chosen-by-god' }], qi: 0 };
    TourController.pressListenIfIdle('john');
    await frame(); await frame();
    state = { status: 'playing', queue: [{ key: 'bible-brm-kjv:genesis' }], qi: 0 };
    TourController.pressListenIfIdle('john');
    await frame(); await frame();
    expect(clicks).toHaveBeenCalledTimes(2);
  });

  it('waits for a pill that mounts late, and gives up quietly after the wait', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      TourController.pressListenIfIdle('john');
      await frame(); await frame();                          // no pill yet
      const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
      await frame(); await frame();
      expect(clicks).toHaveBeenCalledTimes(1);
      // And a press still waiting past the bound presses nothing that appears later.
      document.body.innerHTML = '';
      TourController.pressListenIfIdle('john');
      vi.setSystemTime(Date.now() + 4000);
      await frame(); await frame();
      const late = pill(); const lateClicks = vi.fn(); late.addEventListener('click', lateClicks);
      await frame(); await frame();
      expect(lateClicks).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it('leaving the span cancels a press still waiting (Back to the Bible stop must not press Listen twice)', async () => {
    TourController.attachNav(nav()); TourController.start('settings');
    for (let i = 0; i < 20 && TourController.getState().step.id !== 'player'; i++) TourController.targetPressed();
    expect(TourController.getState().step.id).toBe('player');
    TourController.pressListenIfIdle('john');                // waiting: no pill on the page
    TourController.back();                                   // → bible, outside the span
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    await frame(); await frame();
    expect(clicks).not.toHaveBeenCalled();
  });
});

/* Corbin's device walk (2026-09-04): he pressed Listen on the tour's word and nothing lit up, because
   "Chosen by God" opens with 26.75 s of lead-in before its first clause. The press now seeks into the
   first lit clause, from AUDIO_SYNC, once the player knows the track's duration. */
describe('TourController — the letter Listen stop seeks to the first lit clause', () => {
  const pill = () => { document.body.innerHTML = '<button class="hero-play-pill">Listen</button>'; };
  const toListen = () => { TourController.attachNav(nav()); TourController.start('prompt'); TourController.next(); TourController.next(); };
  let audio, listeners, state;
  beforeEach(() => {
    listeners = new Set();
    state = { time: 0, duration: 0 };
    audio = {
      stop: vi.fn(), syncKeepAlive: vi.fn(), seek: vi.fn(),
      getState: () => state,
      subscribe: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    };
    /** @type {any} */ (globalThis).AudioPlayer = audio;
    /** @type {any} */ (globalThis).AUDIO_SYNC = { 'one:chosen-by-god': [[26.75, 0, 0, 34, 0], [29.96, 0, 35, 84, 0]] };
  });
  afterEach(() => { delete (/** @type {any} */ (globalThis)).AUDIO_SYNC; });
  const notify = () => { for (const cb of [...listeners]) cb(); };

  it('seeks 0.4 s into the first clause once the duration is known, and only once', () => {
    pill(); toListen();
    TourController.next();                              // press
    expect(audio.seek).not.toHaveBeenCalled();          // no metadata yet: a seek now would be discarded
    state = { time: 0, duration: 312.4 }; notify();
    expect(audio.seek).toHaveBeenCalledTimes(1);
    expect(audio.seek.mock.calls[0][0]).toBeCloseTo(27.15, 5);
    state = { time: 27, duration: 312.4 }; notify();
    expect(audio.seek).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);                     // unsubscribed after the seek
  });

  it('does not rewind a resumed recording that is already past the first clause', () => {
    pill(); toListen();
    TourController.next();
    state = { time: 140, duration: 312.4 }; notify();
    expect(audio.seek).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });

  it('without timing rows there is nothing to seek to, and no guess is made', () => {
    delete (/** @type {any} */ (globalThis)).AUDIO_SYNC;
    pill(); toListen();
    TourController.next();
    state = { time: 0, duration: 312.4 }; notify();
    expect(audio.seek).not.toHaveBeenCalled();
  });

  it('the Bible stop has no seek key: John 3 starts where it starts', () => {
    pill(); toListen();
    TourController.next(); TourController.next();      // press Listen, → highlight
    TourController.next(); TourController.next();      // demonstrate, → scripture-web
    for (let i = 0; i < 6; i++) TourController.next(); // songs, journal, plans, backup, settings → bible
    expect(TourController.getState().step.id).toBe('bible');
    TourController.next();                              // press
    state = { time: 0, duration: 200 }; notify();
    expect(audio.seek).not.toHaveBeenCalled();
  });
});


describe('TourController — Skip goes back where the tour began (0610)', () => {
  const toReader = () => { for (let i = 0; i < 6 && TourController.getState().step.enter !== 'openLetter'; i++) TourController.next(); };
  it('started from the Home strip: Skip at a reader stop lands on Home, not the reader', () => {
    const n = nav();
    TourController.attachNav(n);
    TourController.start('prompt');
    toReader();
    expect(TourController.getState().step.enter).toBe('openLetter');
    n.goHome.mockClear();
    TourController.skip();
    expect(TourController.getState().active).toBe(false);
    expect(n.goHome).toHaveBeenCalledTimes(1);
    expect(n.openSettingsData).not.toHaveBeenCalled();
  });
  it('started from Settings: Skip goes back to Settings', () => {
    const n = nav();
    TourController.attachNav(n);
    TourController.start('settings');
    toReader();
    TourController.skip();
    expect(n.openSettingsData).toHaveBeenCalledTimes(1);
  });
  it('Done on the closing card stays where the tour ends (no going back)', () => {
    const n = nav();
    TourController.attachNav(n);
    TourController.start('settings');
    const calls = () => Object.values(n).map((f) => f.mock.calls.length).join(',');
    let atLast = null;
    for (let i = 0; i < 80 && TourController.getState().active; i++) {
      const st = TourController.getState();
      if (st.step.id === 'done') atLast = calls();
      TourController.next();
    }
    expect(TourController.getState().active).toBe(false);
    expect(atLast).not.toBeNull();
    expect(calls()).toBe(atLast);                      // Done itself goes nowhere
  });
});

/* tests-9 item 3 (2026-12-02): the guards and the edges the first 49 tests never
   reached — the inactive no-ops, the bare-host guards (no player, no document,
   no rAF), the listen-wait's cancel paths, the seek's unsubscribe/timeout
   edges, and the highlight demo with nothing, or nothing usable, to paint. */
describe('TourController — tests-9 item 3: guards, bare hosts, and the waits', () => {
  const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
  const pill = () => {
    document.body.innerHTML = '<button class="hero-play-pill">Listen</button>';
    const el = /** @type {HTMLElement} */ (document.querySelector('.hero-play-pill'));
    el.getBoundingClientRect = () => /** @type {any} */ ({ x: 133, y: 271, width: 94, height: 25, left: 133, right: 227, top: 271, bottom: 296 });
    return el;
  };
  const para = () => {
    document.body.innerHTML = '<p class="letter-para">Chosen by God, and called.</p>';
    const el = /** @type {HTMLElement} */ (document.querySelector('.letter-para'));
    el.getBoundingClientRect = () => /** @type {any} */ ({ x: 10, y: 10, width: 300, height: 20, left: 10, right: 310, top: 10, bottom: 30 });
    return el;
  };
  const toListen = () => { TourController.attachNav(nav()); TourController.start('prompt'); TourController.next(); TourController.next(); };
  const toDone = () => {
    TourController.attachNav(nav());
    TourController.start('prompt');
    for (let i = 0; i < 40 && TourController.getState().step.id !== 'done'; i++) TourController.next();
    expect(TourController.getState().step.id).toBe('done');
  };
  let audio, seekListeners, listenState;
  beforeEach(() => {
    seekListeners = new Set();
    listenState = { time: 0, duration: 0 };
    audio = {
      stop: vi.fn(), syncKeepAlive: vi.fn(), seek: vi.fn(),
      getState: () => listenState,
      subscribe: (cb) => { seekListeners.add(cb); return () => seekListeners.delete(cb); },
    };
    /** @type {any} */ (globalThis).AudioPlayer = audio;
    /** @type {any} */ (globalThis).AUDIO_SYNC = { 'one:chosen-by-god': [[26.75, 0, 0, 34, 0], [29.96, 0, 35, 84, 0]] };
  });
  afterEach(() => {
    delete /** @type {any} */ (globalThis).AUDIO_SYNC;
    delete /** @type {any} */ (globalThis).AudioPlayer;
  });
  const notifySeek = () => { for (const cb of [...seekListeners]) cb(); };

  it('next(), targetPressed() and skip() are no-ops before the tour starts', () => {
    TourController.next();
    expect(TourController.getState().active).toBe(false);
    expect(TourController.getState().index).toBe(0);
    TourController.targetPressed();
    expect(TourController.getState().active).toBe(false);
    TourController.skip();
    expect(TourController.getState().active).toBe(false);
    expect(TourDoneFlagStore.is()).toBe(false);
  });

  it('finish() is a no-op before the tour starts, and ends it once started', () => {
    TourController.finish();
    expect(TourController.getState().active).toBe(false);
    expect(TourDoneFlagStore.is()).toBe(false);
    TourController.attachNav(nav()); TourController.start('prompt');
    TourController.finish();
    expect(TourController.getState().active).toBe(false);
    expect(TourDoneFlagStore.is()).toBe(true);
  });

  it('start() with no `from` records none; attachNav() with none attaches an empty nav', () => {
    TourController.attachNav(/** @type {any} */ (undefined));
    TourController.start(/** @type {any} */ (undefined));
    const s = TourController.getState();
    expect(s.active).toBe(true);
    expect(s.from).toBeNull();
    expect(s.index).toBe(0);
    TourController.attachNav(/** @type {any} */ (null));
    TourController.next();   // the letters stop's enter finds no nav to call
    expect(TourController.getState().step.id).toBe('letters');
  });

  it('peek() names the stop ahead, or null past the end', () => {
    TourController.attachNav(nav()); TourController.start('prompt');
    const pDefault = TourController.peek(/** @type {any} */ (undefined));
    expect(pDefault && pDefault.id).toBe('letters');
    const pZero = TourController.peek(0);
    expect(pZero && pZero.id).toBe('letters');
    const pTwo = TourController.peek(2);
    expect(pTwo && pTwo.id).toBe('listen');
    toDone();
    expect(TourController.peek(/** @type {any} */ (undefined))).toBeNull();
    expect(TourController.peek(5)).toBeNull();
  });

  it('shouldPrompt() stays silent once the done flag is set, even with About seen and no snooze', () => {
    AboutSeenFlagStore.set();
    TourDoneFlagStore.set();
    expect(TourController.shouldPrompt({ screen: 'home' })).toBe(false);
    TourDoneFlagStore.clear();
    expect(TourController.shouldPrompt({ screen: 'home' })).toBe(true);
  });

  it('skip() with no way back still ends the tour quietly', () => {
    TourController.attachNav({});
    TourController.start('prompt');
    TourController.skip();
    expect(TourController.getState().active).toBe(false);
    expect(TourDoneFlagStore.is()).toBe(true);
    TourController.attachNav({});
    TourController.start('settings');
    TourController.skip();
    expect(TourController.getState().active).toBe(false);
  });

  it('targetPressed() on the closing card finishes the tour', () => {
    toDone();
    TourController.targetPressed();
    expect(TourController.getState().active).toBe(false);
    expect(TourDoneFlagStore.is()).toBe(true);
  });

  it('the highlight stop with no paragraph on screen paints nothing and still moves on', () => {
    document.body.innerHTML = '';
    toListen();
    TourController.next(); TourController.next();      // press Listen, → highlight
    expect(TourController.getState().step.id).toBe('highlight');
    TourController.next();                              // demonstrate: no .letter-para
    expect(TourController.getState().pressed).toBe(true);
    expect(document.querySelector('.tour-hl-demo')).toBeNull();
  });

  it('the highlight stop with a paragraph whose classList is gone paints nothing', () => {
    const el = para();
    Object.defineProperty(el, 'classList', { value: undefined, configurable: true });
    toListen();
    TourController.next(); TourController.next();      // press Listen, → highlight
    TourController.next();                              // demonstrate: el, but no classList
    expect(TourController.getState().pressed).toBe(true);
  });

  it('the highlight stop whose paint throws is best-effort: the tour goes on', () => {
    let threw = false;
    const el = para();
    Object.defineProperty(el, 'classList', { value: { add: () => { threw = true; throw new Error('boom'); }, remove: () => {} }, configurable: true });
    toListen();
    TourController.next(); TourController.next();      // press Listen, → highlight
    TourController.next();                              // demonstrate: add throws, caught
    expect(threw).toBe(true);
    expect(TourController.getState().pressed).toBe(true);
  });

  it('presses nothing when there is no player at all, or the player has no state to read', () => {
    delete /** @type {any} */ (globalThis).AudioPlayer;
    TourController.pressListenIfIdle('john');
    /** @type {any} */ (globalThis).AudioPlayer = {};
    TourController.pressListenIfIdle('john');
    /** @type {any} */ (globalThis).AudioPlayer = audio;
    expect(TourController.isPressing()).toBe(false);
  });

  it('presses nothing when the frame loop itself is gone', async () => {
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    try {
      vi.stubGlobal('requestAnimationFrame', undefined);
      TourController.pressListenIfIdle('john');
    } finally { vi.unstubAllGlobals(); }
    await frame(); await frame();
    expect(clicks).not.toHaveBeenCalled();
  });

  it('a second pressListenIfIdle cancels the first wait: one pill, one click', async () => {
    listenState = { status: 'idle', queue: [], qi: 0 };
    TourController.pressListenIfIdle('john');
    TourController.pressListenIfIdle('john');
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    await frame(); await frame(); await frame(); await frame();
    expect(clicks).toHaveBeenCalledTimes(1);
  });

  it('a state with no queue to read is not the tour\'s book: the pill is pressed', async () => {
    listenState = { status: 'playing', queue: undefined, qi: 0 };
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    TourController.pressListenIfIdle('john');
    await frame(); await frame();
    expect(clicks).toHaveBeenCalledTimes(1);
  });

  it('a player that answers null for its state is not the tour\'s book either', async () => {
    audio.getState = () => null;
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    TourController.pressListenIfIdle('john');
    await frame(); await frame();
    expect(clicks).toHaveBeenCalledTimes(1);
  });

  it('a tick that finds the book up after all presses nothing', async () => {
    listenState = { status: 'idle', queue: [], qi: 0 };
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    TourController.pressListenIfIdle('john');
    listenState = { status: 'playing', queue: [{ key: 'bible-brm-kjv:john' }], qi: 0 };
    await frame(); await frame();
    expect(clicks).not.toHaveBeenCalled();
  });

  it('a tick cancelled mid-wait presses nothing', async () => {
    listenState = { status: 'idle', queue: [], qi: 0 };
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    TourController.pressListenIfIdle('john');
    try {
      vi.stubGlobal('cancelAnimationFrame', () => {});
      TourController._resetForTests();
    } finally { vi.unstubAllGlobals(); }
    await frame(); await frame();
    expect(clicks).not.toHaveBeenCalled();
  });

  it('a seek whose subscriber never unsubscribes does not seek twice', () => {
    audio.subscribe = (cb) => { seekListeners.add(cb); };
    pill(); toListen();
    TourController.next();
    expect(audio.seek).not.toHaveBeenCalled();
    listenState = { time: 0, duration: 312.4 }; notifySeek();
    expect(audio.seek).toHaveBeenCalledTimes(1);
    listenState = { time: 27, duration: 312.4 }; notifySeek();
    expect(audio.seek).toHaveBeenCalledTimes(1);
  });

  it('a player with no getState to read never seeks, and never guesses', () => {
    delete audio.getState;
    pill(); toListen();
    TourController.next();
    listenState = { time: 0, duration: 312.4 }; notifySeek();
    expect(audio.seek).not.toHaveBeenCalled();
  });

  it('a seek still waiting after ten seconds gives up and unsubscribes', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      pill(); toListen();
      TourController.next();
      expect(audio.seek).not.toHaveBeenCalled();
      vi.setSystemTime(Date.now() + 11000);
      listenState = { time: 0, duration: 0 }; notifySeek();
      expect(audio.seek).not.toHaveBeenCalled();
      expect(seekListeners.size).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it('a subscribe that throws ends the seek quietly, with nothing sought', () => {
    audio.subscribe = () => { throw new Error('boom'); };
    pill(); toListen();
    TourController.next();
    listenState = { time: 0, duration: 312.4 }; notifySeek();
    expect(audio.seek).not.toHaveBeenCalled();
    expect(seekListeners.size).toBe(0);
  });

  it('Done on the closing card cancels a press still waiting for the pill', async () => {
    listenState = { status: 'idle', queue: [], qi: 0 };
    toDone();
    TourController.pressListenIfIdle('john');
    TourController.next();
    expect(TourController.getState().active).toBe(false);
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    await frame(); await frame();
    expect(clicks).not.toHaveBeenCalled();
  });

  it('_resetForTests cancels a listen wait and a seek wait both', async () => {
    listenState = { status: 'idle', queue: [], qi: 0 };
    TourController.pressListenIfIdle('john');
    toListen();
    TourController.next();
    expect(seekListeners.size).toBe(1);
    TourController._resetForTests();
    expect(seekListeners.size).toBe(0);
    const el = pill(); const clicks = vi.fn(); el.addEventListener('click', clicks);
    await frame(); await frame();
    expect(clicks).not.toHaveBeenCalled();
  });
});
