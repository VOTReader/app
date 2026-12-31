// @ts-nocheck -- drives the REAL AudioPlayer singleton through a fake media element.
/* ReadAlongHighlight — the karaoke wash + its scrollTop-lease obligations.
   ─────────────────────────────────────────────────────────────────────────
   Driven against the REAL utils/audio-player.js singleton (same reasoning as
   AudioPlayerBar.test.jsx: the component's whole job is to mirror that store),
   with the two lazy-corpus globals it reads — AUDIO_MANIFEST and AUDIO_SYNC —
   installed on globalThis, which is the classic-script reality of
   src/data/audio-manifest.js and src/data/audio-sync.js.

   jsdom has neither the CSS Custom Highlight API nor layout, so:
     - CSS.highlights is a real Map and Highlight a recording stub, which is
       enough to assert WHETHER we painted and OVER WHAT;
     - the container and the Range are given explicit geometry, because the
       reading-band arithmetic is one of the things under test;
     - requestAnimationFrame is a hand-drained queue whose callbacks receive
       whatever timestamps the test chooses — the glide reads the frame
       timestamp exactly the way use-autoscroll's tick(ts) does, so no wall
       clock is involved and the assertions are exact.

   WHAT IT PINS. This component is the FIFTH writer of `.screen-scroll`'s
   scrollTop, so most of this file is the lease documented in
   hooks/use-autoscroll.js: no write while another writer is flagged, no
   write after the reader scrolls by hand, never browser-owned smooth
   scrolling, and no write at all when the follow half is switched off — while
   the PAINT, which owns nothing, keeps working through all of it. Plus the
   two pure helpers (fragment binary search, TreeWalker offset mapper) at
   their boundaries, including the one that silently returns null. */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';

import { AudioPlayer, trackUrl } from '../../utils/audio-player.js';
import { letterHlKey } from '../../utils/hl-keys.js';
import { ReadAlongHighlight, fragmentAt, rangeIn, offsetIn, fragmentAtPoint, toTheVoice } from './ReadAlongHighlight.jsx';
import { formatBOffsetMap, formatBDomText } from '../../utils/format-b-dom-text.js';
import { resetSyncLoadersForTests } from '../../utils/sync-loaders.js';

/** Mimics the bits of HTMLAudioElement the player touches (see audio-player.test.js). */
class FakeAudio extends EventTarget {
  constructor() {
    super();
    FakeAudio.last = this;
    this._src = '';
    this.currentTime = 0;
    this.duration = 0;
    this.paused = true;
    // HAVE_NOTHING until a load; getPreciseTime() reads the element only from
    // HAVE_METADATA on, and a fake that played with readyState undefined was
    // asserting about an element no browser produces.
    this.readyState = 0;
    this.preload = '';
    this.error = null;
    this.defaultPlaybackRate = 1;
    this.playbackRate = 1;
  }
  get src() { return this._src; }
  set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.playbackRate = this.defaultPlaybackRate; }
  // A playing element has data, so it has metadata (HAVE_ENOUGH_DATA = 4).
  play() { this.paused = false; this.readyState = 4; return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
  load() {}
  removeAttribute(name) { if (name === 'src') this._src = ''; }
}

const MANIFEST = { 'vol1:letter-a': [['idA', 'B']] };

/* Block 0's text is exactly 34 chars:
     "Sentence one. Sentence number two."
   so [0,14) is the first sentence and [14,34) the second. */
const BLOCK0 = 'Sentence one. Sentence number two.';
const BLOCK1 = 'Second block sentence.';
const SYNC = {
  'vol1:letter-a': [
    [2, 0, 0, 14, 0],
    [5, 0, 14, 34, 0],
    [10, 1, 0, 22, 0],
  ],
};

/* ── Fake CSS Custom Highlight API ──────────────────────────────────────── */
class FakeHighlight {
  constructor(...ranges) { this.ranges = ranges; }
}
let highlights;
const REAL_CSS = globalThis.CSS;

/* ── Hand-drained frame source ──────────────────────────────────────────── */
let rafSeq = 0;
let rafCbs;
const REAL_RAF = globalThis.requestAnimationFrame;
const REAL_CAF = globalThis.cancelAnimationFrame;
/** Run every frame callback queued right now, handing each `ts`. */
const frame = (ts) => {
  const due = [...rafCbs.values()];
  rafCbs.clear();
  act(() => { for (const cb of due) cb(ts); });
};
/** Past GLIDE_MS — the frame on which an uninterrupted glide lands. */
const GLIDE_END = 400;
/** Run a whole glide to completion. */
const runGlide = () => { frame(0); frame(GLIDE_END); };

/* ── Geometry jsdom cannot supply ───────────────────────────────────────── */
const BOX = { top: 0, bottom: 800, height: 800, left: 0, right: 400, width: 400, x: 0, y: 0 };
/** Well below the 25%–60% reading band (200–480px) → follow-scroll should fire. */
const RANGE_RECT = { top: 700, bottom: 724, height: 24, left: 0, right: 400, width: 400, x: 0, y: 700 };
/** Aim point is 35% down an 800px box = 280px, so a sentence at 700 is +420. */
const EXPECTED_SCROLL = 420;
const REAL_RANGE_RECT_FN = Range.prototype.getBoundingClientRect;

let scroller;

function Host({ readAlongOn = true, readAlongFollow = true, seekTo = null, seekOffset = null, nearIds = undefined }) {
  const mainRef = React.useRef(null);
  return (
    <div className="screen-scroll">
      <main className="letter-body" ref={mainRef}>
        <p data-hl-key={letterHlKey('letter-a', 0)}>{BLOCK0}</p>
        <p data-hl-key={letterHlKey('letter-a', 1)}>{BLOCK1}</p>
      </main>
      <ReadAlongHighlight
        volKey="vol1"
        letterId="letter-a"
        mainRef={mainRef}
        hlKeyFn={letterHlKey}
        readAlongOn={readAlongOn}
        readAlongFollow={readAlongFollow}
        seekTo={seekTo}
        seekOffset={seekOffset}
        nearIds={nearIds}
      />
    </div>
  );
}

/** Mount the host and give the container the geometry + a writable scrollTop. */
function mount(props) {
  const out = render(<Host {...props} />);
  scroller = out.container.querySelector('.screen-scroll');
  scroller.getBoundingClientRect = () => BOX;
  Object.defineProperty(scroller, 'scrollTop', { value: 0, writable: true, configurable: true });
  scroller.scrollBy = vi.fn();
  scroller.scrollTo = vi.fn();
  return out;
}

/** Start this letter's track (status 'loading' already counts as active). */
const play = () => act(() => {
  AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'A Letter' }, collectionLabel: 'Volume One' });
});

/** Move the player's clock — the same whole-second tick the bar re-renders on. */
const clockTo = (t) => act(() => {
  const el = FakeAudio.last;
  el.duration = 600;
  el.currentTime = t;
  el.dispatchEvent(new Event('timeupdate'));
});

/** The text currently washed, or null when nothing is painted. */
const painted = () => {
  const h = highlights.get('vot-reading');
  return h ? String(h.ranges[0]) : null;
};

beforeEach(() => {
  globalThis.Audio = FakeAudio;
  globalThis.AUDIO_MANIFEST = MANIFEST;
  globalThis.AUDIO_SYNC = SYNC;
  highlights = new Map();
  Object.defineProperty(globalThis, 'CSS', { value: { highlights }, writable: true, configurable: true });
  globalThis.Highlight = FakeHighlight;
  rafSeq = 0;
  rafCbs = new Map();
  globalThis.requestAnimationFrame = (cb) => { rafSeq += 1; rafCbs.set(rafSeq, cb); return rafSeq; };
  globalThis.cancelAnimationFrame = (id) => { rafCbs.delete(id); };
  Range.prototype.getBoundingClientRect = () => RANGE_RECT;
  document.body.className = '';
  localStorage.removeItem('vot-audio-pos');
  AudioPlayer.stop();
});

afterEach(() => {
  cleanup();
  AudioPlayer.stop();
  vi.restoreAllMocks();
  document.body.className = '';
  Object.defineProperty(globalThis, 'CSS', { value: REAL_CSS, writable: true, configurable: true });
  globalThis.requestAnimationFrame = REAL_RAF;
  globalThis.cancelAnimationFrame = REAL_CAF;
  if (REAL_RANGE_RECT_FN) Range.prototype.getBoundingClientRect = REAL_RANGE_RECT_FN;
  else delete Range.prototype.getBoundingClientRect;
  delete globalThis.Highlight;
  delete globalThis.AUDIO_MANIFEST;
  delete globalThis.AUDIO_SYNC;
  delete globalThis.AUDIO_ALTERNATES;
  delete globalThis.AUDIO_SYNC_ALT;
  delete globalThis.Audio;
  localStorage.removeItem('vot-audio-pos');
});

/* ═══════════════════════════════════════════════════════════════════════
   The paint
   ═══════════════════════════════════════════════════════════════════════ */
describe('ReadAlongHighlight — the sentence wash', () => {
  it('washes the sentence the voice is on, in the block that sentence lives in', () => {
    mount();
    play();
    clockTo(6);
    expect(painted()).toBe('Sentence number two.');

    clockTo(11);
    expect(painted()).toBe(BLOCK1);
  });

  it('paints nothing at all when Read-Along Highlight is off', () => {
    mount({ readAlongOn: false });
    play();
    clockTo(6);
    expect(painted()).toBeNull();
    expect(highlights.size).toBe(0);
  });

  it('paints nothing while the clock is still ahead of the first sentence', () => {
    mount();
    play();                       // clock at 0s; the first fragment starts at 2s
    expect(painted()).toBeNull();
    clockTo(3);
    expect(painted()).toBe('Sentence one. ');
  });

  it('clears the wash when playback stops, and again on unmount', () => {
    const view = mount();
    play();
    clockTo(6);
    expect(painted()).not.toBeNull();

    act(() => { AudioPlayer.stop(); });
    expect(painted()).toBeNull();

    play();
    clockTo(6);
    expect(painted()).not.toBeNull();
    view.unmount();
    expect(painted()).toBeNull();
  });

  it('paints nothing for a letter that has no alignment rows', () => {
    globalThis.AUDIO_SYNC = {};
    mount();
    play();
    clockTo(6);
    expect(painted()).toBeNull();
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   The precise clock — the requestAnimationFrame driver
   ─────────────────────────────────────────────────────────────────────────
   The store's clock only moves on whole SECONDS, so the wash is driven from
   AudioPlayer.getPreciseTime() (the element's live currentTime) on a frame
   loop. These tests move the ELEMENT without dispatching `timeupdate`, which
   is exactly the sub-second region the store cannot see — so a paint here can
   only have come from the frame loop.
   ═══════════════════════════════════════════════════════════════════════ */
describe('ReadAlongHighlight — the frame-driven clock', () => {
  /** Advance the element alone: no timeupdate, so the store never hears it. */
  const elementTo = (t) => { FakeAudio.last.currentTime = t; };

  it('paints once per fragment CHANGE, not once per frame', () => {
    mount({ readAlongFollow: false });
    play();
    const sets = vi.spyOn(highlights, 'set');

    elementTo(6);
    frame(0);
    expect(painted()).toBe('Sentence number two.');
    expect(sets).toHaveBeenCalledTimes(1);

    frame(16); frame(32); frame(48);            // same sentence, three more frames
    expect(sets).toHaveBeenCalledTimes(1);

    elementTo(9.9);                             // the lead carries it over the 10s row
    frame(64);
    expect(painted()).toBe(BLOCK1);
    expect(sets).toHaveBeenCalledTimes(2);
  });

  it('carries the one perceptual lead, so the wash arrives a beat early', () => {
    mount({ readAlongFollow: false });
    play();
    elementTo(4.9);                             // 0.1s BEFORE the 5s onset
    frame(0);
    expect(painted()).toBe('Sentence number two.');
  });

  it('follows the voice on a sub-second boundary the store tick cannot see', () => {
    mount({ readAlongFollow: false });
    play();
    clockTo(6);                                 // store + element agree at 6s
    expect(painted()).toBe('Sentence number two.');
    elementTo(9.87);                            // mid-second: floor(9.87) === 9, no tick
    frame(0);
    expect(painted()).toBe(BLOCK1);
  });

  it('stops asking for frames when playback pauses', () => {
    mount({ readAlongFollow: false });
    play();
    elementTo(6);
    frame(0);
    expect(rafCbs.size).toBe(1);                // the loop re-armed itself

    act(() => { AudioPlayer.toggle(); });        // pause
    expect(rafCbs.size).toBe(0);                // the pending frame was cancelled

    const sets = vi.spyOn(highlights, 'set');
    elementTo(11);
    frame(100);
    expect(sets).not.toHaveBeenCalled();
  });

  it('stops asking for frames on unmount', () => {
    const view = mount({ readAlongFollow: false });
    play();
    elementTo(6);
    frame(0);
    expect(rafCbs.size).toBe(1);
    view.unmount();
    expect(rafCbs.size).toBe(0);
  });
});

/* REVIEW-readers 7: the neighbour's wash (TABS5) ran its frame loop for ANY letter of the volume that was playing,
   60 document queries a second for a peek that is not drawn. Only the page's swipe neighbours have a peek. */
describe('ReadAlongHighlight — another letter of the volume is playing', () => {
  const playOther = () => {
    globalThis.AUDIO_MANIFEST = { ...MANIFEST, 'vol1:letter-z': [['idZ', 'B']] };
    globalThis.AUDIO_SYNC = { ...SYNC, 'vol1:letter-z': [[1, 0, 0, 10, 0], [4, 0, 10, 20, 0]] };
    act(() => { AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-z', title: 'Far Away' }, collectionLabel: 'Volume One' }); });
    clockTo(2);
  };
  it('asks for no frames when that letter is not a swipe neighbour', () => {
    mount({ readAlongFollow: false, nearIds: ['letter-b'] });
    playOther();
    frame(0);
    expect(rafCbs.size).toBe(0);
  });
  it('stands the page beside at the voice, but never while the pages move', () => {
    mount({ nearIds: ['letter-z'] });
    const view = document.createElement('div'); view.className = 'pager-viewport is-moving';
    view.innerHTML = '<div class="pager-page"><div class="screen-scroll"><p data-hl-key="letter:letter-z:0">' + 'A sentence, then another one. '.repeat(4) + '</p></div></div>';
    document.body.appendChild(view);
    const col = /** @type {HTMLElement} */ (view.querySelector('.screen-scroll'));
    col.getBoundingClientRect = () => /** @type {any} */ ({ top: 0, height: 800, bottom: 800 });
    const was = Range.prototype.getBoundingClientRect;
    Range.prototype.getBoundingClientRect = () => /** @type {any} */ ({ top: 1280, bottom: 1300, height: 20 });
    try {
      playOther();
      frame(0);
      expect(col.scrollTop).toBe(0);
      view.classList.remove('is-moving');
      frame(16);
      expect(col.scrollTop).toBe(1000);   // 1280 down to 0.35 of 800
    } finally { if (was) Range.prototype.getBoundingClientRect = was; else delete (/** @type {any} */ (Range.prototype)).getBoundingClientRect; view.remove(); }
  });
  it('keeps the frame clock for a neighbour (its peek shows the clause the turn will paint)', () => {
    mount({ readAlongFollow: false, nearIds: ['letter-z'] });
    playOther();
    frame(0);
    expect(rafCbs.size).toBe(1);
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   One timeline per RECORDING (the alternates guard)
   ═══════════════════════════════════════════════════════════════════════ */
describe('ReadAlongHighlight — alignment belongs to the asset, not the letter', () => {
  const ALT_ASSET = 'idAlt';

  /** Start reader T's separate reading of the same letter. */
  const playAlt = () => act(() => {
    AudioPlayer.playLetter({
      volKey: 'vol1', letter: { id: 'letter-a', title: 'A Letter' },
      collectionLabel: 'Volume One', reader: 'T',
    });
  });

  beforeEach(() => { globalThis.AUDIO_ALTERNATES = { 'vol1:letter-a': [['T', [[ALT_ASSET]]]] }; });

  it('paints NOTHING over an alternate rendition that has no timeline of its own', () => {
    mount();
    playAlt();
    expect(AudioPlayer.getState().queue[0].url).toContain(ALT_ASSET);
    clockTo(6);
    expect(painted()).toBeNull();               // the primary's timing is not this reading's
  });

  it('paints an aligned alternate from its own per-asset rows', () => {
    globalThis.AUDIO_SYNC_ALT = { [ALT_ASSET]: [[1, 0, 0, 14, 0], [4, 0, 14, 34, 0]] };
    mount();
    playAlt();
    clockTo(2);
    expect(painted()).toBe('Sentence one. ');
    clockTo(6);
    expect(painted()).toBe('Sentence number two.');
  });

  it('still paints the primary reading, which the manifest vouches for', () => {
    mount();
    play();
    clockTo(6);
    expect(painted()).toBe('Sentence number two.');
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   The PART playing (the queue lies about it)
   ─────────────────────────────────────────────────────────────────────────
   A multi-part letter's rows carry a part column, and the component paints
   only the rows of the part in the speakers. It used to read that part off
   the QUEUE — the count of same-key items sitting behind the current one —
   which two shipping paths make wrong: playCollection applies a
   startPartIndex by SLICING (element 0 IS part 2) and a restored bar rebuilds
   a queue of ONE. Both said part 0, so a letter started at part 2 painted
   part 1's timeline over it: confidently wrong, and silent — a real wash,
   moving, on the wrong sentences. Both parts here start at the same second,
   so nothing but the part index can decide which one paints.
   ═══════════════════════════════════════════════════════════════════════ */
describe('ReadAlongHighlight — the part playing comes from the asset', () => {
  const A1 = 'idA1';
  const A2 = 'idA2';

  beforeEach(() => {
    globalThis.AUDIO_MANIFEST = { 'vol1:letter-a': [[A1, 'B', 'Part 1'], [A2, 'B', 'Part 2']] };
    globalThis.AUDIO_SYNC = {
      'vol1:letter-a': [
        [2, 0, 0, 14, 0],    // part 1 → block 0's first sentence
        [2, 1, 0, 22, 1],    // part 2 → the whole second block
      ],
    };
  });

  it('paints part 2 when playCollection sliced the queue down to it', () => {
    mount();
    act(() => {
      AudioPlayer.playCollection({
        volKey: 'vol1',
        items: [{ id: 'letter-a', title: 'A Letter' }],
        collectionLabel: 'Volume One',
        startId: 'letter-a',
        startPartIndex: 1,
      });
    });
    const s = AudioPlayer.getState();
    expect(s.qi).toBe(0);                       // the queue cannot say "part 2"…
    expect(s.queue[0].url).toContain(A2);       // …but the asset can
    clockTo(6);
    expect(painted()).toBe(BLOCK1);
  });

  it('paints part 2 for a restored bar whose whole queue is that one part', () => {
    mount();
    act(() => {
      AudioPlayer.playTrack({
        key: 'vol1:letter-a', title: 'A Letter', sub: 'Volume One',
        url: trackUrl(A2), readerCode: 'B', partLabel: 'Part 2',
      });
    });
    expect(AudioPlayer.getState().queue.length).toBe(1);
    clockTo(6);
    expect(painted()).toBe(BLOCK1);
  });

  it('still paints part 1 when the letter is played from its beginning', () => {
    mount();
    play();
    expect(AudioPlayer.getState().queue[0].url).toContain(A1);
    clockTo(6);
    expect(painted()).toBe('Sentence one. ');
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   The scrollTop lease (hooks/use-autoscroll.js's writer contract)
   ═══════════════════════════════════════════════════════════════════════ */
describe('ReadAlongHighlight — follow-scroll obeys the scrollTop lease', () => {
  /** Advance to a new sentence, then run the glide it schedules. */
  const followOnce = () => { play(); clockTo(6); runGlide(); };

  it('glides the spoken sentence back into the reading band', () => {
    mount();
    followOnce();
    expect(scroller.scrollTop).toBeCloseTo(EXPECTED_SCROLL, 5);
  });

  it('leaves the page alone while the sentence is already inside the band', () => {
    mount();
    Range.prototype.getBoundingClientRect = () => ({ ...RANGE_RECT, top: 300, bottom: 324, y: 300 });
    followOnce();
    expect(scroller.scrollTop).toBe(0);
  });

  it('a sentence already inside the band stops the glide still on its way to the one before (two seeks in a row)', () => {
    mount();
    play();
    clockTo(6);
    frame(0);
    frame(130);                                      // mid-glide to the second sentence
    Range.prototype.getBoundingClientRect = () => ({ ...RANGE_RECT, top: 300, bottom: 324, y: 300 });
    clockTo(11);
    frame(140);
    const at = scroller.scrollTop;
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(EXPECTED_SCROLL);
    frame(GLIDE_END);
    expect(scroller.scrollTop).toBe(at);             // not carried on past the lit line
  });

  it('a passage taller than the room under a third of the page goes up until its end stands above the player', () => {
    mount();
    const bar = document.createElement('div'); bar.className = 'audio-bar';
    bar.getBoundingClientRect = () => ({ ...BOX, top: 720, height: 72 });
    document.body.appendChild(bar);
    try {
      Range.prototype.getBoundingClientRect = () => ({ ...RANGE_RECT, top: 700, bottom: 1200, height: 500 });
      followOnce();
      expect(700 - scroller.scrollTop + 500).toBe(712);   // its last line just above the player
    } finally { bar.remove(); }
  });

  it('one taller than the whole page begins at its top, under the title that stays there', () => {
    mount();
    const band = document.createElement('div'); band.className = 'mini-title';
    band.getBoundingClientRect = () => ({ ...BOX, bottom: 52, height: 52 });
    scroller.appendChild(band);
    Range.prototype.getBoundingClientRect = () => ({ ...RANGE_RECT, top: 700, bottom: 1700, height: 1000 });
    followOnce();
    expect(700 - scroller.scrollTop).toBe(60);
  });

  it('measures the band over the room the reader can see: scroll-padding-bottom is not reading room', () => {
    // The tour's docked card (2026-09-04) covers the bottom 400 px of the 800 px scroller and says so.
    mount();
    scroller.style.scrollPaddingBottom = '400px';
    expect(scroller.style.scrollPaddingBottom).toBe('400px');          // the manipulation took
    // A sentence at 300 is inside the 25–60 % band of 800 (200–480) but under the card: the band is
    // now 100–240 of the visible 400, so the sentence glides to 35 % of 400 = 140: +160.
    Range.prototype.getBoundingClientRect = () => ({ ...RANGE_RECT, top: 300, bottom: 324, y: 300 });
    followOnce();
    expect(scroller.scrollTop).toBeCloseTo(160, 5);
  });

  it('NEVER uses browser-owned smooth scrolling (it cannot be interrupted)', () => {
    mount();
    followOnce();
    expect(scroller.scrollBy).not.toHaveBeenCalled();
    expect(scroller.scrollTo).not.toHaveBeenCalled();
  });

  it('does not scroll when Follow the Voice is off — but still paints', () => {
    mount({ readAlongFollow: false });
    play();
    clockTo(6);
    runGlide();
    expect(painted()).toBe('Sentence number two.');
    expect(scroller.scrollTop).toBe(0);
  });

  it('does not scroll while the auto-scroll transport holds the lease', () => {
    mount();
    document.body.classList.add('autoscroll-running');
    followOnce();
    expect(painted()).toBe('Sentence number two.');   // the wash writes nothing, so it stays
    expect(scroller.scrollTop).toBe(0);
  });

  it('does not scroll while scroll-memory is restoring a saved position', () => {
    mount();
    document.body.classList.add('scroll-restoring');
    followOnce();
    expect(scroller.scrollTop).toBe(0);
  });

  it('pays the follow a restore stood down as soon as the restore ends, mid-sentence', () => {
    // ed1 (emulator 2026-10-05): a Bible chapter opened mid-verse restored its old
    // scroll under the first paint, and the lit verse stayed off screen until the
    // next verse, up to 15 s later.
    mount();
    document.body.classList.add('scroll-restoring');
    followOnce();
    expect(scroller.scrollTop).toBe(0);
    document.body.classList.remove('scroll-restoring');
    frame(0);                                         // the frame loop sees the lease gone
    runGlide();
    expect(painted()).toBe('Sentence number two.');
    expect(scroller.scrollTop).toBeCloseTo(EXPECTED_SCROLL, 5);
  });

  it('owes nothing to a reader who scrolled away themselves', () => {
    mount();
    play();
    clockTo(6);
    scroller.dispatchEvent(new Event('touchmove'));   // the reader's hand inside the grace
    runGlide();
    frame(0);
    runGlide();
    expect(scroller.scrollTop).toBe(0);
  });

  it('aborts a glide already in flight the moment auto-scroll takes the lease', () => {
    mount();
    play();
    clockTo(6);
    frame(0);
    frame(130);                                      // mid-glide
    const partway = scroller.scrollTop;
    expect(partway).toBeGreaterThan(0);
    expect(partway).toBeLessThan(EXPECTED_SCROLL);

    document.body.classList.add('autoscroll-running');
    frame(GLIDE_END);
    expect(scroller.scrollTop).toBe(partway);        // yielded, never landed
  });

  it('yields the lease when the container moves under it (an external write)', () => {
    mount();
    play();
    clockTo(6);
    frame(0);
    frame(130);
    scroller.scrollTop = 4000;                       // somebody else scrolled it
    frame(GLIDE_END);
    expect(scroller.scrollTop).toBe(4000);
  });

  /* cp1 sweep: a reader selecting a verse to highlight while the recording
     plays had the page glided away under the selection and its toolbar once
     the press's 4 s grace ran out. A live selection holds the page like the
     auto-scroll transport's hasSelection pause. */
  describe('a live text selection', () => {
    const origGetSelection = window.getSelection;
    /** @param {boolean} on */
    const selecting = (on) => {
      window.getSelection = () => /** @type {any} */ ({ isCollapsed: !on, rangeCount: on ? 1 : 0, toString: () => (on ? 'the Word' : '') });
    };
    afterEach(() => { window.getSelection = origGetSelection; });

    it('holds the page still — the wash still moves on', () => {
      mount();
      selecting(true);
      followOnce();
      expect(painted()).toBe('Sentence number two.');
      expect(scroller.scrollTop).toBe(0);
    });

    it('stops a glide already in flight the moment text is selected', () => {
      mount();
      play();
      clockTo(6);
      frame(0);
      frame(130);
      const partway = scroller.scrollTop;
      expect(partway).toBeGreaterThan(0);
      selecting(true);
      frame(GLIDE_END);
      expect(scroller.scrollTop).toBe(partway);
    });

    it('a collapsed selection (a caret, nothing selected) does not hold it', () => {
      mount();
      selecting(false);
      followOnce();
      expect(scroller.scrollTop).toBeCloseTo(EXPECTED_SCROLL, 5);
    });
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   User intent revokes the lease
   ═══════════════════════════════════════════════════════════════════════ */
describe('ReadAlongHighlight — a hand on the page suspends follow-scroll', () => {
  for (const evt of ['wheel', 'touchmove', 'pointerdown']) {
    it(`stands down for the suppression window after a ${evt}`, () => {
      const t0 = 1_700_000_000_000;
      const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
      mount();
      play();
      fireEvent(scroller, new Event(evt, { bubbles: true }));

      clockTo(6);
      runGlide();
      expect(scroller.scrollTop).toBe(0);            // suppressed

      nowSpy.mockReturnValue(t0 + 4100);             // window elapsed
      clockTo(11);
      runGlide();
      expect(scroller.scrollTop).toBeCloseTo(EXPECTED_SCROLL, 5);
    });
  }

  it('a press on Listen or Continue is no scroll: the page goes to the voice at once', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    mount();
    const pill = document.createElement('button');
    pill.className = 'hero-play-pill';
    const label = pill.appendChild(document.createElement('span'));
    scroller.appendChild(pill);
    fireEvent(scroller, new Event('touchmove', { bubbles: true }));   // the way up to the button
    fireEvent(label, new Event('pointerdown', { bubbles: true }));
    fireEvent.click(label);
    play();
    clockTo(6);
    runGlide();
    expect(scroller.scrollTop).toBeCloseTo(EXPECTED_SCROLL, 5);
  });

  it('cancels a glide already in flight when the reader grabs the page', () => {
    mount();
    play();
    clockTo(6);
    frame(0);
    frame(130);
    const partway = scroller.scrollTop;

    fireEvent(scroller, new Event('touchmove', { bubbles: true }));
    frame(GLIDE_END);                                // the cancelled frame never ran
    expect(scroller.scrollTop).toBe(partway);
  });
});

/* Back to the voice (player brief 3d, picture 17): a hand that scrolls the lit line off screen keeps the page where
   it put it, with a pill that brings the reader back. */
describe('ReadAlongHighlight — Back to the voice', () => {
  const ON = { ...RANGE_RECT, top: 300, bottom: 324, y: 300 };
  const BELOW = { ...RANGE_RECT, top: 1200, bottom: 1224, y: 1200 };
  const ABOVE = { ...RANGE_RECT, top: -400, bottom: -376, y: -400 };
  const rectIs = (r) => { Range.prototype.getBoundingClientRect = () => r; };
  const pill = () => document.querySelector('.voice-pill');
  /** The reader's thumb: a touchmove, then the scroll it makes, then the frame the scroll check waits for. */
  const handScroll = (r) => {
    fireEvent(scroller, new Event('touchmove', { bubbles: true }));
    rectIs(r);
    fireEvent(scroller, new Event('scroll'));
    frame(0);
  };

  it('a hand that leaves the lit line off screen raises the pill and holds the follow past the 4 s grace', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    expect(pill()).toBeNull();
    handScroll(BELOW);
    expect(pill().getAttribute('aria-label')).toBe('Back to the voice: the line being read is below');
    nowSpy.mockReturnValue(t0 + 9000);
    clockTo(6);
    runGlide();
    expect(scroller.scrollTop, 'the page stays where the reader put it').toBe(0);
    expect(pill()).toBeTruthy();
  });

  it.each([
    ['Page Down', () => fireEvent.keyDown(scroller, { key: 'PageDown' })],
    ['the first key, which hands the page the focus', () => fireEvent.focusIn(scroller)],
  ])('%s moves the page like a hand', (_label, hand) => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    nowSpy.mockReturnValue(t0 + 60000);
    hand();
    rectIs(ABOVE);
    fireEvent(scroller, new Event('scroll'));
    frame(0);
    expect(pill()).toBeTruthy();
    nowSpy.mockReturnValue(t0 + 69000);
    clockTo(6);
    runGlide();
    expect(scroller.scrollTop, 'the page stays where the reader put it').toBe(0);
  });

  it('the pill glides back to the lit line and lets the follow go on', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    handScroll(ABOVE);
    expect(pill().getAttribute('aria-label')).toMatch(/above$/);
    handScroll(BELOW);
    expect(pill().getAttribute('aria-label')).toMatch(/below$/);
    nowSpy.mockReturnValue(t0 + 1000);
    fireEvent.click(pill());
    expect(pill()).toBeNull();
    frame(0);      // the next frame repaints the lit line and starts the glide
    runGlide();
    expect(scroller.scrollTop).toBeCloseTo(1200 - 280, 5);
  });

  it('"Open the reading" in the player, on the page he has open, brings him to the voice', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    handScroll(BELOW);
    expect(pill()).not.toBeNull();
    fireEvent(window, new Event('vot:to-voice'));
    expect(pill()).toBeNull();
    frame(0);
    runGlide();
    expect(scroller.scrollTop).toBeCloseTo(1200 - 280, 5);
  });

  it('scrolling the lit line back into view lets go by itself', () => {
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    handScroll(BELOW);
    expect(pill()).toBeTruthy();
    handScroll(ON);
    expect(pill()).toBeNull();
  });

  it('with the auto-scroll button standing there too: the page stays, and the pill stands over the button', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    document.body.classList.add('autoscroll-on');
    handScroll(BELOW);
    expect(pill()).toBeTruthy();
    nowSpy.mockReturnValue(t0 + 9000);
    clockTo(6);
    runGlide();
    expect(scroller.scrollTop, 'the page stays where the reader put it').toBe(0);
    expect(pill()).toBeTruthy();
    document.body.classList.remove('autoscroll-on');
  });

  it('auto-scroll is the reader’s own scrolling: no pill while it runs, and where he stops it the page stays', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    nowSpy.mockReturnValue(t0 + 60000);    // no hand on the page for a minute
    document.body.classList.add('autoscroll-running');
    rectIs(ABOVE);
    fireEvent(scroller, new Event('scroll'));
    frame(0);
    expect(pill()).toBeNull();
    document.body.classList.remove('autoscroll-running');   // the pause button
    frame(0);
    expect(pill().getAttribute('aria-label'), 'at once, not with the next sentence').toMatch(/above$/);
    clockTo(6);
    runGlide();
    expect(scroller.scrollTop, 'the page stands where he stopped it').toBe(0);
  });

  it('the pill goes as auto-scroll starts, and comes back where that stops', () => {
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    handScroll(ABOVE);
    expect(pill()).toBeTruthy();
    document.body.classList.add('autoscroll-running');
    fireEvent(scroller, new Event('scroll'));
    frame(0);
    expect(pill()).toBeNull();
    document.body.classList.remove('autoscroll-running');
    frame(0);
    expect(pill()).toBeTruthy();
  });

  it('stopped with the voice in view, the follow goes on', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    nowSpy.mockReturnValue(t0 + 60000);
    document.body.classList.add('autoscroll-running');
    rectIs(BELOW);
    fireEvent(scroller, new Event('scroll'));
    frame(0);
    const LOW = { ...RANGE_RECT, top: 600, bottom: 624, y: 600 };   // on the screen, under the reading band
    rectIs(LOW);
    fireEvent(scroller, new Event('scroll'));
    frame(0);
    clockTo(6);
    document.body.classList.remove('autoscroll-running');
    frame(0);
    runGlide();
    expect(scroller.scrollTop).toBeCloseTo(600 - 280, 5);
    expect(pill()).toBeNull();
  });

  it('scrolled ahead while the title is read, before the first line is lit: the page stays, and the pill comes with that line', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(1);                            // the first line is read at 2 s
    handScroll(ABOVE);
    expect(pill()).toBeNull();
    nowSpy.mockReturnValue(t0 + 18000);
    clockTo(2);
    runGlide();
    expect(scroller.scrollTop, 'the page stays where the reader put it').toBe(0);
    expect(pill().getAttribute('aria-label')).toMatch(/above$/);
  });

  it('a small scroll while the title is read, the first line still on the screen: the follow goes on', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    const LOW = { ...RANGE_RECT, top: 600, bottom: 624, y: 600 };
    rectIs(LOW);
    mount();
    play();
    clockTo(1);
    handScroll(LOW);
    nowSpy.mockReturnValue(t0 + 18000);
    clockTo(2);
    runGlide();
    expect(scroller.scrollTop).toBeCloseTo(600 - 280, 5);
    expect(pill()).toBeNull();
  });

  it('large text or a phone on its side: a small scroll in the title, the first line further down: the page goes to it', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(BELOW);
    mount();
    play();
    clockTo(1);
    handScroll(BELOW);
    nowSpy.mockReturnValue(t0 + 18000);
    clockTo(2);
    runGlide();
    expect(scroller.scrollTop).toBeCloseTo(1200 - 280, 5);
    expect(pill()).toBeNull();
    handScroll(ABOVE);                     // and from there on it holds as ever
    expect(pill()).toBeTruthy();
  });

  it('the player closed and the letter begun again: a scroll in the title says nothing of the line lit before', () => {
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    act(() => { AudioPlayer.stop(); });
    play();
    clockTo(1);
    handScroll(ABOVE);
    expect(pill()).toBeNull();
    clockTo(2);
    expect(pill().getAttribute('aria-label')).toMatch(/above$/);
  });

  it('started again from the title, the line lit last time counts for nothing', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(11);
    clockTo(1);
    handScroll(ON);                        // where the old line stood is on the screen
    rectIs(ABOVE);                         // the first line is not
    nowSpy.mockReturnValue(t0 + 18000);
    clockTo(2);
    runGlide();
    expect(scroller.scrollTop).toBe(0);
    expect(pill().getAttribute('aria-label')).toMatch(/above$/);
  });

  it('never for the follow’s own scrolling', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    nowSpy.mockReturnValue(t0 + 9000);   // long after the hand: a scroll now is not the reader's
    rectIs(BELOW);
    fireEvent(scroller, new Event('scroll'));
    frame(0);
    expect(pill()).toBeNull();
  });

  // Its pill stands there as long as the setting is on, run or no run: a listener who looked elsewhere was pulled back.
  it('auto-scroll switched on and at rest leaves the reader where he scrolled to, with the way back', () => {
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    document.body.classList.add('autoscroll-on');
    handScroll(BELOW);
    const shown = pill();
    document.body.classList.remove('autoscroll-on');
    expect(shown).toBeTruthy();
  });

  // Find in the page went to its word, and at the next sentence the page was back at the voice, the word gone.
  it('Find taking the page to its word holds it there like a hand; the voice’s own glide under Find goes on', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    const find = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'find-pill' }));
    try {
      rectIs(BELOW);
      mount();
      play();
      clockTo(2);
      frame(0);
      fireEvent(scroller, new Event('scroll'));   // the glide's own
      frame(100);
      expect(pill()).toBeNull();
      frame(GLIDE_END);
      const read = scroller.scrollTop;
      expect(read).toBeCloseTo(1200 - 280, 5);
      nowSpy.mockReturnValue(t0 + 9000);
      rectIs(ABOVE);
      fireEvent(scroller, new Event('scroll'));   // Find's: no hand, no glide
      frame(0);
      expect(pill()).toBeTruthy();
      clockTo(6);
      runGlide();
      expect(scroller.scrollTop, 'the page stays at the word').toBe(read);
    } finally { find.remove(); }
  });

  // A word close to the line being read drifted off some 15 s later (12-27): the line was on the screen, so the page went on with it.
  it.each([
    ['stays in sight while its bar is open, close to the voice too; the pill gives the page back to the voice', false],
    ['and Done gives it back as well', true],
  ])('a word Find stands on %s', (_, done) => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    const find = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'find-pill' }));
    const line = (/** @type {number} */ s, /** @type {any} */ r) => { nowSpy.mockReturnValue(t0 + s * 1000); rectIs(r); clockTo(s); runGlide(); };
    const LOW = { ...RANGE_RECT, top: 600, bottom: 624, y: 600 };   // on the screen, under the reading band: the follow takes the page along
    try {
      rectIs(ON);
      mount();
      play();
      clockTo(2);
      fireEvent(scroller, new Event('vot:found'));
      fireEvent(scroller, new Event('scroll'));   // it moved a little, the line being read still in sight
      frame(0);
      if (done) find.remove();
      line(6, LOW);
      expect([scroller.scrollTop, pill()]).toEqual([done ? 600 - 280 : 0, null]);
      if (done) return;
      line(11, BELOW);
      expect([scroller.scrollTop, !!pill()]).toEqual([0, true]);
      fireEvent.click(pill());
      line(12, BELOW);
      expect(scroller.scrollTop, 'Find still open').toBeCloseTo(1200 - 280, 5);
      line(2.5, LOW);
      expect(scroller.scrollTop).toBeCloseTo(1200 - 280 + 600 - 280, 5);
    } finally { find.remove(); }
  });

  it('goes when the audio pauses', () => {
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    handScroll(BELOW);
    expect(pill()).toBeTruthy();
    act(() => { AudioPlayer.toggle(); });
    expect(pill()).toBeNull();
  });

  it('a pause keeps the hold: Play again leaves the page where the reader put it, and the pill comes back', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    handScroll(BELOW);
    expect(pill()).toBeTruthy();
    act(() => { AudioPlayer.toggle(); });   // pause to think
    expect(pill()).toBeNull();
    act(() => { AudioPlayer.toggle(); });   // and play on
    nowSpy.mockReturnValue(t0 + 9000);     // past the 4 s grace
    clockTo(6);
    runGlide();
    expect(scroller.scrollTop, 'the page stays where the reader put it').toBe(0);
    expect(pill() && pill().getAttribute('aria-label')).toMatch(/below$/);
  });

  /** Ahead of the voice he looks something up (a related verse, a footnote's passage): this page goes, and Back brings it again. */
  const lookUpAndBack = (/** @type {() => void} */ meanwhile = () => {}) => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    const page = mount();
    play();
    clockTo(2);
    handScroll(BELOW);
    page.unmount();
    nowSpy.mockReturnValue(t0 + 9000);
    meanwhile();
    mount();
    clockTo(6);
    runGlide();
  };

  it('back from something looked up while he read ahead: the page stays where he had it, and the pill stands', () => {
    lookUpAndBack();
    expect(scroller.scrollTop, 'the page stays where the reader put it').toBe(0);
    expect(pill() && pill().getAttribute('aria-label')).toMatch(/below$/);
  });

  it('but the reading opened from the player, or begun anew meanwhile, goes to the voice', () => {
    lookUpAndBack(toTheVoice);
    expect(scroller.scrollTop).toBeCloseTo(1200 - 280, 5);
    cleanup();
    lookUpAndBack(play);
    expect(scroller.scrollTop).toBeCloseTo(1200 - 280, 5);
    expect(pill()).toBeNull();
  });

  it('the voice brought onto the screen by a tap lets go at once, not after the hand window', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    handScroll(BELOW);
    expect(pill()).toBeTruthy();
    nowSpy.mockReturnValue(t0 + 9000);
    // a tap on a clause in view (or Listen from here): the finger marks the hand, the lit line is now on screen
    fireEvent(scroller, new Event('pointerdown', { bubbles: true }));
    rectIs(ON);
    clockTo(6);
    expect(pill()).toBeNull();
  });

  /** The app brings him to words he asked for (a link, a highlight, a search: utils/scroll-place.js announceLanding),
   *  gliding: in the first frames the page has hardly moved. */
  const landAt = (r) => {
    fireEvent(scroller, new Event('vot:landing'));
    fireEvent(scroller, new Event('scroll'));
    frame(0);
    rectIs(r);
    fireEvent(scroller, new Event('scroll'));
    frame(0);
  };

  it('words he opened by a link are his place, however long ago he touched the page', () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    fireEvent(scroller, new Event('pointerdown', { bubbles: true }));   // the link's icon
    nowSpy.mockReturnValue(t0 + 9000);                                    // its card read first, then "Open"
    landAt(ABOVE);
    expect(pill().getAttribute('aria-label')).toMatch(/above$/);
    clockTo(6);
    runGlide();
    expect(scroller.scrollTop, 'the page stays at the words').toBe(0);
    landAt(ON);
    expect(pill(), 'back at the voice, by a link too, it goes on as before').toBeNull();
  });

  it('Continue goes to the voice again after a link was read while the recording was paused; Pause leaves the page where it is', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    rectIs(ON);
    mount();
    play();
    clockTo(2);
    const button = document.createElement('button');
    button.className = 'hero-play-pill is-playing';
    scroller.appendChild(button);
    landAt(ABOVE);
    fireEvent.click(button);
    clockTo(4);
    expect(pill(), 'Pause asks for nothing').not.toBeNull();
    button.className = 'hero-play-pill';
    fireEvent.click(button);
    expect(pill()).toBeNull();
    clockTo(6);
    runGlide();
    expect(scroller.scrollTop).not.toBe(0);
  });

  it('so they are on a page opened while its recording plays, before the voice’s line is lit', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    play();
    rectIs(BELOW);
    mount();
    landAt(BELOW);
    clockTo(2);
    runGlide();
    expect(scroller.scrollTop, 'the page stays at the words').toBe(0);
    expect(pill()).toBeTruthy();
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   The pure helpers
   ═══════════════════════════════════════════════════════════════════════ */
describe('fragmentAt — binary search at the boundaries', () => {
  const frags = SYNC['vol1:letter-a'];

  it('returns -1 while the clock is still before the first fragment', () => {
    expect(fragmentAt(frags, 1.999)).toBe(-1);
    expect(fragmentAt(frags, -1000)).toBe(-1);
  });

  it('lands on the FIRST fragment exactly at its start and through its span', () => {
    expect(fragmentAt(frags, 2)).toBe(0);
    expect(fragmentAt(frags, 4.999)).toBe(0);
  });

  it('switches on the boundary itself, not one tick late', () => {
    expect(fragmentAt(frags, 5)).toBe(1);
    expect(fragmentAt(frags, 10)).toBe(2);
  });

  it('holds the LAST fragment for the whole tail of the track', () => {
    expect(fragmentAt(frags, 10.5)).toBe(2);
    expect(fragmentAt(frags, 99999)).toBe(2);
  });

  it('handles the degenerate sizes', () => {
    expect(fragmentAt([], 5)).toBe(-1);
    expect(fragmentAt([[3, 0, 0, 4, 0]], 2.999)).toBe(-1);
    expect(fragmentAt([[3, 0, 0, 4, 0]], 3)).toBe(0);
    expect(fragmentAt([[3, 0, 0, 4, 0]], 900)).toBe(0);
  });
});

describe('rangeIn — the TreeWalker offset mapper', () => {
  let host;
  beforeEach(() => {
    host = document.createElement('p');
    const em = document.createElement('em');
    em.textContent = 'Sentence number two.';
    host.append(document.createTextNode('Sentence one. '), em);
    document.body.append(host);
  });
  afterEach(() => { host.remove(); });

  it('maps offsets across element boundaries in the textContent domain', () => {
    expect(String(rangeIn(host, 0, 13))).toBe('Sentence one.');
    expect(String(rangeIn(host, 14, 34))).toBe('Sentence number two.');
  });

  it('returns null — never throws — when the range starts past the end of the text', () => {
    expect(() => rangeIn(host, 100, 120)).not.toThrow();
    expect(rangeIn(host, 100, 120)).toBeNull();
  });

  it('returns null when only the END runs past the text', () => {
    expect(rangeIn(host, 30, 900)).toBeNull();
  });

  it('returns null for an element with no text at all', () => {
    const empty = document.createElement('p');
    document.body.append(empty);
    expect(rangeIn(empty, 0, 5)).toBeNull();
    empty.remove();
  });

  it('a null mapping paints nothing rather than crashing the reading screen', () => {
    globalThis.AUDIO_SYNC = { 'vol1:letter-a': [[2, 0, 900, 999, 0]] };
    mount();
    expect(() => { play(); clockTo(6); }).not.toThrow();
    expect(painted()).toBeNull();
  });
});

/* ── Tap a clause, hear it ─────────────────────────────────────────────────
   The wash is a CSS Custom Highlight: no box, no events, so the tap is
   resolved from the POINT. jsdom has neither layout nor caretRangeFromPoint,
   so the caret API is stubbed to answer with a chosen (node, offset) — which
   is precisely the seam under test: everything AFTER the caret (offset
   mapping, fragment lookup, the guards, the seek) is real. */
describe('tap-to-seek', () => {
  /** Point the caret API at a character index inside a rendered block. */
  const caretAtChar = (blockIndex, charOffset) => {
    const block = document.querySelectorAll('[data-hl-key]')[blockIndex];
    const node = block.firstChild;
    document.caretRangeFromPoint = () => ({ startContainer: node, startOffset: charOffset });
  };
  const tapBody = (target) => {
    const el = target || document.querySelector('.letter-body');
    fireEvent.pointerDown(el, { clientX: 10, clientY: 10 });
    fireEvent.click(el, { clientX: 10, clientY: 10 });
  };

  it('offsetIn is the inverse of rangeIn', () => {
    mount();
    const block = document.querySelectorAll('[data-hl-key]')[0];
    const r = rangeIn(block, 14, 34);
    expect(offsetIn(block, r.startContainer, r.startOffset)).toBe(14);
  });

  it('a tap on the second clause seeks to its start', () => {
    mount(); play(); clockTo(2);
    caretAtChar(0, 20);                       // inside "Sentence number two."
    tapBody();
    expect(AudioPlayer.getState().time).toBe(5);
  });

  it('a tap on the first clause seeks back to it', () => {
    mount(); play(); clockTo(6);
    caretAtChar(0, 3);
    tapBody();
    expect(AudioPlayer.getState().time).toBe(2);
  });

  it('works while PAUSED and does not start playback', () => {
    mount(); play(); clockTo(2);
    act(() => AudioPlayer.toggle());
    const before = AudioPlayer.getState().status;
    caretAtChar(0, 20);
    tapBody();
    expect(AudioPlayer.getState().time).toBe(5);
    expect(AudioPlayer.getState().status).toBe(before);
  });

  it('never steals a real text selection', () => {
    mount(); play(); clockTo(2);
    caretAtChar(0, 20);
    const block = document.querySelectorAll('[data-hl-key]')[0];
    const sel = document.getSelection();
    const r = document.createRange();
    r.setStart(block.firstChild, 0); r.setEnd(block.firstChild, 8);
    sel.removeAllRanges(); sel.addRange(r);
    tapBody();
    expect(AudioPlayer.getState().time).toBe(2);
    sel.removeAllRanges();
  });

  it('ignores a drag or scroll gesture', () => {
    mount(); play(); clockTo(2);
    caretAtChar(0, 20);
    const el = document.querySelector('.letter-body');
    fireEvent.pointerDown(el, { clientX: 10, clientY: 10 });
    fireEvent.click(el, { clientX: 10, clientY: 240 });     // moved far
    expect(AudioPlayer.getState().time).toBe(2);
  });

  it('leaves footnote bubbles and links to their own handlers', () => {
    mount(); play(); clockTo(2);
    caretAtChar(0, 20);
    const block = document.querySelectorAll('[data-hl-key]')[0];
    const fn = document.createElement('span');
    fn.className = 'fn-ref';
    block.appendChild(fn);
    tapBody(fn);
    expect(AudioPlayer.getState().time).toBe(2);
  });

  /* The inline icons are bare <span onClick> with no role, and they stop
     propagation on the REACT synthetic event — which React dispatches from its
     root container, long after the native click has already bubbled past this
     component's native listener. So their stopPropagation cannot save them:
     the seek fires first. Only the selector can. */
  it.each(['verse-link-icon', 'hl-note-icon'])(
    'a tap on .%s does not seek the audio', (cls) => {
      mount(); play(); clockTo(2);
      caretAtChar(0, 20);
      const block = document.querySelectorAll('[data-hl-key]')[0];
      const icon = document.createElement('span');
      icon.className = cls;
      block.appendChild(icon);
      tapBody(icon);
      expect(AudioPlayer.getState().time).toBe(2);
    },
  );

  /* Sweep v44: a highlight or note MARK is an annotation's own tap target (SelectionToolbar's routeAnnotationTap
     opens the action chip, or the note). That listener sits on the document, so this component's native click on
     the reading body ran first and moved the audio as well: recolouring a highlight, or opening a note, while
     listening jumped the recording to that clause. The mark wraps the clause's own words, as the engine paints it. */
  it.each([['highlight', 'hl-mark hl-dom hl-yellow'], ['note', 'hl-mark hl-dom hl-blank hl-note']])(
    'a tap on a %s mark does not seek the audio (sweep v44)', (_kind, cls) => {
      mount(); play(); clockTo(2);
      const block = document.querySelectorAll('[data-hl-key]')[0];
      const clause = block.firstChild.splitText(14);           // "Sentence number two."
      const mark = document.createElement('mark');
      mark.className = cls;
      mark.setAttribute('data-group-id', 'g-1');
      clause.replaceWith(mark);
      mark.appendChild(clause);
      document.caretRangeFromPoint = () => ({ startContainer: clause, startOffset: 6 });
      tapBody(mark);
      expect(AudioPlayer.getState().time).toBe(2);
    },
  );

  // A dotted line stands under the whole verse for words marked in another Bible: the words here are not the mark's.
  it('a tap on a dotted line goes there, as on unmarked words', () => {
    mount(); play(); clockTo(2);
    const block = document.querySelectorAll('[data-hl-key]')[0];
    const clause = block.firstChild.splitText(14);
    const mark = document.createElement('mark');
    mark.className = 'hl-mark hl-underline hl-yellow hl-approx';
    clause.replaceWith(mark);
    mark.appendChild(clause);
    document.caretRangeFromPoint = () => ({ startContainer: clause, startOffset: 6 });
    tapBody(mark);
    expect(AudioPlayer.getState().time).not.toBe(2);
  });

  it('a tap in another block seeks to that block clause', () => {
    mount(); play(); clockTo(2);
    caretAtChar(1, 3);
    tapBody();
    expect(AudioPlayer.getState().time).toBe(10);
  });

  it('stays silent on text that shipped no timing', () => {
    mount();
    const main = document.querySelector('.letter-body');
    const block1Only = SYNC['vol1:letter-a'].filter((r) => r[1] === 1);
    caretAtChar(0, 3);                        // block 0 is absent from these rows
    expect(fragmentAtPoint(block1Only, main, 'letter-a', letterHlKey, 5, 5)).toBe(-1);
  });

  it('fragmentAtPoint reports -1 when the caret API is absent', () => {
    mount();
    delete document.caretRangeFromPoint;
    delete document.caretPositionFromPoint;
    const main = document.querySelector('.letter-body');
    expect(fragmentAtPoint(SYNC['vol1:letter-a'], main, 'letter-a', letterHlKey, 5, 5)).toBe(-1);
  });
});

/* A row can fail to resolve for reasons the data gate cannot see from disk: a
   block that this particular render did not emit, offsets past the rendered
   text, the Highlight constructor missing. Whatever the cause, the reader must
   be left with NO wash. Leaving the previous clause lit while the voice moves
   on is the worst of both worlds — it looks like a confident answer and it is
   wrong, and it persists until the next resolvable row. */
describe('an unresolvable row clears the wash instead of freezing it', () => {
  it('clears when the row names a block this letter does not render', () => {
    globalThis.AUDIO_SYNC = {
      'vol1:letter-a': [
        [2, 0, 0, 14, 0],
        [5, 9, 0, 10, 0],          // block 9 does not exist
      ],
    };
    mount(); play();
    clockTo(3);
    expect(painted()).toBe('Sentence one. ');
    clockTo(6);
    expect(painted()).toBeNull();
  });

  it('clears when the offsets run past the rendered text', () => {
    globalThis.AUDIO_SYNC = {
      'vol1:letter-a': [
        [2, 0, 0, 14, 0],
        [5, 0, 14, 999, 0],        // ce beyond BLOCK0's 34 characters
      ],
    };
    mount(); play();
    clockTo(3);
    expect(painted()).toBe('Sentence one. ');
    clockTo(6);
    expect(painted()).toBeNull();
  });
});

/* Bible read-along. Same component, three differences that matter: the rows
   come from a per-edition lazy table rather than AUDIO_SYNC, the "block index"
   column is a verse NUMBER (stable across translations where a positional
   index is not), and the unit is the whole verse — which is what lets KJV
   audio paint over NKJV text, the app's own default pairing. */
describe('ReadAlongHighlight — Bible chapters', () => {
  const VERSE1 = 'In the beginning was the Word, and the Word was with God.';
  const VERSE2 = 'The same was in the beginning with God.';
  const bibleKey = (bookId, n) => 'bible:' + bookId + ':1:' + n;

  function BibleHost({ chapter = 1, readAlongOn = true, volKey = 'bible-brm-kjv' }) {
    const mainRef = React.useRef(null);
    return (
      <div className="screen-scroll">
        <div className="chapter-body" ref={mainRef}>
          <span data-hl-key={bibleKey('john', 1)}>{VERSE1}</span>
          <span data-hl-key={bibleKey('john', 2)}>{VERSE2}</span>
        </div>
        <ReadAlongHighlight
          volKey={volKey}
          letterId="john"
          chapter={chapter}
          mainRef={mainRef}
          hlKeyFn={(bookId, n) => 'bible:' + bookId + ':' + chapter + ':' + n}
          readAlongOn={readAlongOn}
          readAlongFollow={false}
        />
      </div>
    );
  }

  const mountBible = (props) => {
    const out = render(<BibleHost {...props} />);
    scroller = out.container.querySelector('.screen-scroll');
    scroller.getBoundingClientRect = () => BOX;
    Object.defineProperty(scroller, 'scrollTop', { value: 0, writable: true, configurable: true });
    return out;
  };

  const playChapter = (n, volKey = 'bible-brm-kjv') => act(() => {
    AudioPlayer.playBibleBook({ volKey, bookId: 'john', label: 'KJV', chapterNum: n });
  });

  beforeEach(() => {
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-brm-kjv:john': [
        ['brm2_john_001', '', 'Chapter 1'],
        ['brm2_john_002', '', 'Chapter 2'],
        ['brm2_john_003', '', 'Chapter 3'],
      ],
    };
    globalThis.BIBLE_AUDIO_BOOKS = [['john', 'John']];
    // Integer centiseconds, positional by verse; 0 means "not proven".
    globalThis.BIBLE_SYNC_BRM_KJV = { john: { 1: [500, 1200] } };
  });
  afterEach(() => {
    delete globalThis.BIBLE_AUDIO_MANIFEST;
    delete globalThis.BIBLE_AUDIO_BOOKS;
    delete globalThis.BIBLE_SYNC_BRM_KJV;
  });

  it('paints the WHOLE verse the voice is reading', () => {
    mountBible(); playChapter(1);
    clockTo(6);
    expect(painted()).toBe(VERSE1);
    clockTo(13);
    expect(painted()).toBe(VERSE2);
  });

  it('paints nothing when the chapter playing is not the chapter on screen', () => {
    // A book queues its whole remaining run, so this is the ordinary case
    // after four minutes of listening — not an edge case.
    mountBible({ chapter: 1 }); playChapter(3);
    clockTo(6);
    expect(painted()).toBeNull();
  });

  it('paints nothing for a verse this translation does not render', () => {
    globalThis.BIBLE_SYNC_BRM_KJV = { john: { 1: [500, 1200, 1900] } };   // a verse 3 the page lacks
    mountBible(); playChapter(1);
    clockTo(20);
    expect(painted()).toBeNull();
  });

  it('skips a verse the belt could not prove rather than guessing', () => {
    globalThis.BIBLE_SYNC_BRM_KJV = { john: { 1: [0, 1200] } };           // verse 1 unproven
    mountBible(); playChapter(1);
    clockTo(6);
    expect(painted()).toBeNull();
    clockTo(13);
    expect(painted()).toBe(VERSE2);
  });

  it('honours the read-along setting', () => {
    mountBible({ readAlongOn: false }); playChapter(1);
    clockTo(6);
    expect(painted()).toBeNull();
  });

  it('never paints a letter timeline over a Bible chapter', () => {
    delete globalThis.BIBLE_SYNC_BRM_KJV;
    mountBible(); playChapter(1);
    clockTo(6);
    expect(painted()).toBeNull();
  });

  it('paints a WEB chapter off its own edition id, not a slice of the volKey', () => {
    // web-ebible is the edition whose id diverges from its volKey's tail
    // ('bible-web' slices to 'web', not 'web-ebible') — the case that proves
    // the lookup goes through the registry rather than a string op.
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-web:john': [
        ['web2_john_001', '', 'Chapter 1'],
        ['web2_john_002', '', 'Chapter 2'],
      ],
    };
    globalThis.BIBLE_SYNC_WEB_EBIBLE = { john: { 1: [500, 1200] } };
    mountBible({ volKey: 'bible-web' });
    playChapter(1, 'bible-web');
    clockTo(6);
    expect(painted()).toBe(VERSE1);
    delete globalThis.BIBLE_SYNC_WEB_EBIBLE;
  });

  it('never falls back to the volKey-sliced global name once an edition diverges from it', () => {
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-web:john': [['web2_john_001', '', 'Chapter 1']],
    };
    globalThis.BIBLE_SYNC_WEB = { john: { 1: [500, 1200] } };   // the WRONG (sliced) global name
    mountBible({ volKey: 'bible-web' });
    playChapter(1, 'bible-web');
    clockTo(6);
    expect(painted()).toBeNull();
    delete globalThis.BIBLE_SYNC_WEB;
  });

  /* The timings painted belong to the AUDIO PLAYING, never to the Settings
     edition (Architect, readalong-corpus-model §5.1 — with a correction to the
     symptom, measured here rather than derived).

     The volKey prop comes from settings.bibleAudio via screen-routes'
     bibleAudioProp; the recording comes from the queue, which the Listening
     Library and "Resume last" rebuild from immutable URLs that know nothing
     about the setting. So the reader can be listening to a BRM recording with
     Settings naming WEB.

     THE SYMPTOM IS SILENCE, NOT A WRONG PAINT. `key` is `volKey + ':' +
     letterId`, and `loaded` is `track.key === key` — so a track from another
     edition does not match, `loaded` is false, and the component paints
     NOTHING at all on a chapter whose timings are sitting in memory. Measured:
     with the SETTING's table loaded and the editions differing, today's tree
     paints null rather than the setting's verse. The edition is baked into an
     identity that is supposed to answer "is this the book being played".

     Three lines carry the same defect and all three move together, or the fix
     disagrees with itself: `loaded` (line 587), `loadBibleSync(volKey)` (the
     file it fetches), and `_syncFor` (the table it reads).

     Reader-visible the moment a reader plays a library recording from any
     edition but the selected one — and about to get much easier to reach, since
     WEB is chunk 1 of the alignment campaign and rides c47.

     Both tables give a DIFFERENT specific verse at the same instant, so the
     bite asserts a real row value rather than "not the other one". */
  const BOTH_EDITIONS = () => {
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-brm-kjv:john': [['brm2_john_001', '', 'Chapter 1']],
      'bible-web:john': [['web2_john_001', '', 'Chapter 1']],
    };
    globalThis.BIBLE_SYNC_BRM_KJV = { john: { 1: [500, 1200] } };   // v2 from 12s
    globalThis.BIBLE_SYNC_WEB_EBIBLE = { john: { 1: [500, 2500] } };  // v2 from 25s
  };

  it('paints the playing edition\u2019s timings, not the Settings edition\u2019s', () => {
    BOTH_EDITIONS();
    mountBible({ volKey: 'bible-web' });      // Settings says WEB
    playChapter(1, 'bible-brm-kjv');          // a BRM recording is playing
    clockTo(13);
    // BRM's belt has moved to verse 2 by 13s; WEB's has not (25s). Painting
    // VERSE1 here is the defect, and it is the wrong verse on the reader's
    // screen, not merely the wrong table.
    expect(painted()).toBe(VERSE2);
    delete globalThis.BIBLE_SYNC_WEB_EBIBLE;
  });

  it('paints nothing when the playing edition has no timings, rather than borrowing the setting\u2019s', () => {
    // PASSES ON MAIN, FOR THE WRONG REASON, and that is the whole point of
    // saying so here: today nothing paints because `loaded` is false, not
    // because the track's table is missing. After the fix `loaded` is true and
    // this is a real assertion about the absent table — the same green with a
    // different mechanism behind it. Its bite is arm B below.
    BOTH_EDITIONS();
    delete globalThis.BIBLE_SYNC_BRM_KJV;     // the TRACK's table is absent
    mountBible({ volKey: 'bible-web' });      // the SETTING's table is loaded
    playChapter(1, 'bible-brm-kjv');
    clockTo(13);
    expect(painted()).toBeNull();
    delete globalThis.BIBLE_SYNC_WEB_EBIBLE;
  });

  it('paints a library recording of this book from an edition the setting does not name', () => {
    // The reader-facing sentence: press Listen from the Listening Library on a
    // BRM recording while Settings says WEB, and the wash works. Today it is
    // simply dead. Same setup as the bite, asserted at the other verse so a
    // fix that pins one instant cannot satisfy both by accident.
    BOTH_EDITIONS();
    mountBible({ volKey: 'bible-web' });
    playChapter(1, 'bible-brm-kjv');
    clockTo(6);
    expect(painted()).toBe(VERSE1);
    delete globalThis.BIBLE_SYNC_WEB_EBIBLE;
  });

  it('control \u2014 setting and recording agree, so it paints and the row is real', () => {
    // Not optional. An instrument that paints nothing because it is broken
    // passes the absence arm for the wrong reason, and would pass the bite
    // arm too if the bite only asserted "not WEB's".
    BOTH_EDITIONS();
    mountBible({ volKey: 'bible-brm-kjv' });
    playChapter(1, 'bible-brm-kjv');
    clockTo(13);
    expect(painted()).toBe(VERSE2);
    clockTo(6);
    expect(painted()).toBe(VERSE1);
    delete globalThis.BIBLE_SYNC_WEB_EBIBLE;
  });
});

/* Format B (WTLB / The Blessed). Its timings are stored in the CORPUS offset
   domain because the rendered one is not stable -- markers are stripped, soft
   line breaks vanish, and a reference becomes either a footnote number or a
   parenthesised cite. offsetMapFn crosses that gap at paint time, once. Without
   it these entries could only wash a whole paragraph, which on the longest one
   is about four minutes of motionless gold. */
describe('ReadAlongHighlight — Format B paints through the offset projection', () => {
  const RAW = 'Blessed are those who **hear**,\nAnd keep My Commandments {{ref:Matthew 4:4}} always.\nSays The Lord.';
  const REFS = [{ ref: 'Matthew 4:4', trailing: false, num: 2 }];

  // Exactly the fragments tools/audio-fragments-lib.mjs emits for this text.
  const B_SYNC = {
    'wtlb1:entry-a': [
      [2, 0, 0, 31, 0],
      [5, 0, 32, 84, 0],
      [9, 0, 85, 99, 0],
    ],
  };

  function BHost({ footnotesMode = true }) {
    const mainRef = React.useRef(null);
    const dom = formatBDomText(RAW, { refs: REFS, footnotesMode });
    const map = React.useMemo(
      () => formatBOffsetMap(RAW, { refs: REFS, footnotesMode }).toDom,
      [footnotesMode],
    );
    return (
      <div className="screen-scroll">
        <main className="letter-body" ref={mainRef}>
          <p data-hl-key="wtlb:entry-a:0">{dom}</p>
        </main>
        <ReadAlongHighlight
          volKey="wtlb1"
          letterId="entry-a"
          mainRef={mainRef}
          hlKeyFn={(id, pi) => 'wtlb:' + id + ':' + pi}
          readAlongOn
          readAlongFollow={false}
          offsetMapFn={() => map}
        />
      </div>
    );
  }

  const mountB = (props) => {
    const out = render(<BHost {...props} />);
    scroller = out.container.querySelector('.screen-scroll');
    scroller.getBoundingClientRect = () => BOX;
    Object.defineProperty(scroller, 'scrollTop', { value: 0, writable: true, configurable: true });
    return out;
  };

  const playB = () => act(() => {
    AudioPlayer.playLetter({ volKey: 'wtlb1', letter: { id: 'entry-a', title: 'An Entry' }, collectionLabel: 'WTLB' });
  });

  beforeEach(() => {
    globalThis.AUDIO_MANIFEST = { 'wtlb1:entry-a': [['idB', 'B']] };
    globalThis.AUDIO_SYNC = B_SYNC;
  });

  it('paints a line whose corpus span contains stripped markers', () => {
    mountB(); playB();
    clockTo(3);
    expect(painted()).toBe('Blessed are those who hear,');
  });

  it('paints across a reference the renderer replaced with a number', () => {
    mountB({ footnotesMode: true }); playB();
    clockTo(6);
    expect(painted()).toBe('And keep My Commandments 2 always.');
  });

  it('paints the same line when the reference renders as a cite instead', () => {
    // Same shipped offsets, a different render: the projection absorbs it.
    mountB({ footnotesMode: false }); playB();
    clockTo(6);
    expect(painted()).toBe('And keep My Commandments (Matthew 4:4) always.');
  });

  it('paints the last line, which sits past two vanished line breaks', () => {
    mountB(); playB();
    clockTo(10);
    expect(painted()).toBe('Says The Lord.');
  });

  it('still honours the legacy whole-paragraph sentinel', () => {
    globalThis.AUDIO_SYNC = { 'wtlb1:entry-a': [[2, 0, -1, -1, 0]] };
    mountB(); playB();
    clockTo(3);
    expect(painted()).toBe(formatBDomText(RAW, { refs: REFS, footnotesMode: true }));
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   The lazy timings (c41)
   ═══════════════════════════════════════════════════════════════════════
   audio-sync.js left bundle-a-vot on 2026-09-01: the letter timings are
   their own src/data/ file, fetched through utils/sync-loaders.js the first
   time a letter recording is loaded with the wash on — the shape the Bible
   verse timings already used. These pin the contract the move rests on: the
   component ASKS for the file at the right moment and not otherwise, and
   the file's arrival is a render input (the c36 lesson — a global read once
   by a dep-less effect never repaints the first letter a reader listens to).

   The real loader module runs; only index.html's __makeLazyLoader factory is
   faked, recording what was asked for and handing back a corpus whose
   notify() the test can fire. */
describe('ReadAlongHighlight — the lazy timings', () => {
  let made;
  const installFactory = () => {
    made = [];
    globalThis.__makeLazyLoader = (name, path, finishFn) => {
      const listeners = new Set();
      let version = 0;
      const corpus = {
        loaded: false,
        error: false,
        subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
        getVersion() { return version; },
        notify() { this.loaded = true; version += 1; listeners.forEach((cb) => cb()); },
      };
      const l = { name, path, finishFn, corpus, load: vi.fn(() => Promise.resolve()) };
      made.push(l);
      return l;
    };
  };
  const loaderFor = (path) => made.find((l) => l.path === path) || null;
  const loadsOf = (path) => { const l = loaderFor(path); return l ? l.load.mock.calls.length : 0; };

  beforeEach(() => { resetSyncLoadersForTests(); installFactory(); });
  afterEach(() => { resetSyncLoadersForTests(); delete globalThis.__makeLazyLoader; });

  it('asks for audio-sync.js the moment this letter track is loaded with the wash on', () => {
    mount();
    expect(loadsOf('src/data/audio-sync.js')).toBe(0);      // mounting alone fetches nothing
    play();
    const l = loaderFor('src/data/audio-sync.js');
    expect(l).not.toBeNull();
    expect(l.name).toBe('audio-sync');
    expect(l.finishFn).toBeNull();
    expect(l.load).toHaveBeenCalled();
  });

  it('never asks while the wash is switched off — a reader who never wants it never pays', () => {
    mount({ readAlongOn: false });
    play();
    clockTo(3);
    expect(loadsOf('src/data/audio-sync.js')).toBe(0);
  });

  it('asks for the EDITION file, not the letter file, when a Bible chapter plays', () => {
    globalThis.BIBLE_AUDIO_MANIFEST = { 'bible-brm-kjv:john': [['brm2_john_001', '', 'Chapter 1']] };
    globalThis.BIBLE_AUDIO_BOOKS = [['john', 'John']];
    try {
      function BibleHost() {
        const mainRef = React.useRef(null);
        return (
          <div className="screen-scroll">
            <div className="chapter-body" ref={mainRef}>
              <span data-hl-key="bible:john:1:1">In the beginning was the Word.</span>
            </div>
            <ReadAlongHighlight
              volKey="bible-brm-kjv"
              letterId="john"
              chapter={1}
              mainRef={mainRef}
              hlKeyFn={(bookId, n) => 'bible:' + bookId + ':1:' + n}
              readAlongOn
              readAlongFollow={false}
            />
          </div>
        );
      }
      const out = render(<BibleHost />);
      scroller = out.container.querySelector('.screen-scroll');
      scroller.getBoundingClientRect = () => BOX;
      Object.defineProperty(scroller, 'scrollTop', { value: 0, writable: true, configurable: true });
      act(() => {
        AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'john', label: 'KJV', chapterNum: 1 });
      });
      expect(loadsOf('src/data/bible-sync-brm-kjv.js')).toBeGreaterThan(0);
      expect(loadsOf('src/data/audio-sync.js')).toBe(0);
    } finally {
      delete globalThis.BIBLE_AUDIO_MANIFEST;
      delete globalThis.BIBLE_AUDIO_BOOKS;
    }
  });

  it('paints when the file lands AFTER the track started — no remount, the arrival is a render input', () => {
    delete globalThis.AUDIO_SYNC;                             // the file has not arrived yet
    mount();
    play();
    clockTo(3);
    expect(painted()).toBeNull();                             // nothing to paint from
    const l = loaderFor('src/data/audio-sync.js');
    expect(l.load).toHaveBeenCalled();
    act(() => {
      globalThis.AUDIO_SYNC = SYNC;                           // the classic script ran…
      l.corpus.notify();                                      // …and the loader said so
    });
    expect(painted()).toBe('Sentence one. ');
  });
});

/* A LANDING SEEKS TO THE CLAUSE, NOT JUST THE BLOCK (2026-09-20, after the live look on
   "Chosen by God": a one-paragraph letter landed the voice on the paragraph's first
   clause while the eye was on the searched words at its foot). `seekOffset` is where
   in the block the landing text starts, in the rows' own domain; the fragment whose
   span holds it (or the last one before it) is the seek target. Without an offset,
   the block's first fragment — the verse case. */
describe('a link followed into the letter that is read aloud', () => {
  const linkTo = (/** @type {number} */ i, /** @type {number | null} */ from) => {
    const el = scroller.querySelector(`[data-hl-key="${letterHlKey('letter-a', i)}"]`);
    let words = null;
    if (from != null) { words = document.createRange(); words.setStart(el.firstChild, from); words.setEnd(el.firstChild, from + 5); }
    act(() => { el.dispatchEvent(new CustomEvent('vot:linked', { bubbles: true, detail: words })); });
    return AudioPlayer.getState();
  };
  it('takes the voice to its words, again and again, playing or paused', () => {
    mount();
    play(); clockTo(0.5);
    expect(linkTo(0, 14).time).toBe(5);
    expect(linkTo(1, null).time).toBe(10);
    expect(linkTo(0, 14).time).toBe(5);
    act(() => { AudioPlayer.toggle(); });
    const now = linkTo(1, 0);
    expect([now.time, now.status]).toEqual([10, 'paused']);
  });
  it('moves no voice that reads something else', () => {
    globalThis.AUDIO_MANIFEST = { ...MANIFEST, 'vol1:letter-b': [['idB', 'B']] };
    mount();
    act(() => { AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-b', title: 'Another' }, collectionLabel: 'Volume One' }); });
    clockTo(7);
    expect(linkTo(1, 0).time).toBe(7);
  });
});

describe('seekTo + seekOffset — the landing seeks to the clause that holds the words', () => {
  it('an offset inside the second clause of block 0 seeks to that clause, not the block start', () => {
    const out = mount({ seekTo: null });
    play(); clockTo(0.5);
    act(() => { out.rerender(<Host seekTo={letterHlKey('letter-a', 0)} seekOffset={20} />); });
    expect(AudioPlayer.getState().time).toBe(5);
  });
  it('no offset (a verse landing, or none known) seeks to the block\'s first fragment', () => {
    const out = mount({ seekTo: null });
    play(); clockTo(0.5);
    act(() => { out.rerender(<Host seekTo={letterHlKey('letter-a', 0)} seekOffset={null} />); });
    expect(AudioPlayer.getState().time).toBe(2);
  });
  it('an offset ahead of the block\'s first clause still lands on that first clause', () => {
    const out = mount({ seekTo: null });
    play(); clockTo(0.5);
    act(() => { out.rerender(<Host seekTo={letterHlKey('letter-a', 1)} seekOffset={0} />); });
    expect(AudioPlayer.getState().time).toBe(10);
  });
});
