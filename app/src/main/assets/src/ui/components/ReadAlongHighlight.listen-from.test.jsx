// @ts-nocheck — the ReadAlongHighlight harness (real AudioPlayer, fake media element).
/* LISTEN FROM HERE — the mechanism (listening item 7, 2026-09-22).
   ═══════════════════════════════════════════════════════════════════════
   A reader halfway down a long letter who wants to listen from the paragraph in front of them had to scroll
   to the hero, press Listen (the follow-scroll then takes the page to the start or the saved place), scroll
   back and tap. The live reading screen's ReadAlongHighlight now registers window.__votListenFrom while its
   host hands it `onListen` (the hero pill's own action, so only a unit with a recording offers it):
     has(hlKey)          - is this block part of the unit on screen?
     start(hlKey, off)   - play this unit from the clause holding `off` in that block: start it through the
                           host's own Listen if it is not the loaded track, seek once its timings land, resume
                           if it was paused; the follow-scroll stands down while the voice gets there (the
                           reader is already looking at the place).
   The selection toolbar's button (after the mockup round) is a caller of this; this file pins the mechanism. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import React from 'react';
import { AudioPlayer } from '../../utils/audio-player.js';
import { letterHlKey } from '../../utils/hl-keys.js';
import { listenFromTarget, startListenFrom } from '../../utils/listen-from.js';
import { ReadAlongHighlight } from './ReadAlongHighlight.jsx';

const plan = vi.hoisted(() => ({ listen: /** @type {any} */ (null) }));
vi.mock('../../utils/plan-mode.js', async (real) => ({ ...(await real()), listenInPlan: () => (plan.listen ? plan.listen() : false) }));

class FakeAudio extends EventTarget {
  constructor() {
    super();
    FakeAudio.last = this;
    this._src = ''; this.currentTime = 0; this.duration = 0; this.paused = true; this.readyState = 0;
    this.preload = ''; this.error = null; this.defaultPlaybackRate = 1; this.playbackRate = 1;
  }
  get src() { return this._src; }
  set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.playbackRate = this.defaultPlaybackRate; }
  play() { this.paused = false; this.readyState = 4; this.dispatchEvent(new Event('playing')); return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
  load() {}
  removeAttribute(name) { if (name === 'src') this._src = ''; }
}
class FakeHighlight { constructor(...ranges) { this.ranges = ranges; } }
const REAL_CSS = globalThis.CSS;
const REAL_RAF = globalThis.requestAnimationFrame;
const REAL_CAF = globalThis.cancelAnimationFrame;

const ID = 'a-long-letter';
const BLOCK0 = 'The first paragraph is here.';
const BLOCK1 = 'Second paragraph, first clause. Second paragraph, second clause.';   // clause 2 starts at offset 32
const MANIFEST = { ['one:' + ID]: [['idLong', 'B']] };
const SYNC = { ['one:' + ID]: [[12.0, 0, 0, 28, 0], [30.0, 1, 0, 31, 0], [36.5, 1, 32, 64, 0]] };

function Host({ withListen = true, onListenSpy, readAlongOn = true, refuse = false, partTwoOnly = false, id = ID }) {
  const mainRef = React.useRef(null);
  const onListen = React.useCallback(() => {
    if (onListenSpy) onListenSpy();
    if (refuse) return;   // offline with nothing saved: a toast, nothing loads
    if (partTwoOnly) {    // a host whose Listen queues from part 2 (W62's unreachable case)
      AudioPlayer.playCollection({ volKey: 'one', items: [{ id, title: 'A Long Letter' }], collectionLabel: 'Volume One', startId: id, startPartIndex: 1 });
      return;
    }
    AudioPlayer.playLetter({ volKey: 'one', letter: { id, title: 'A Long Letter' }, collectionLabel: 'Volume One' });
  }, [onListenSpy, refuse, partTwoOnly, id]);
  return (
    <div className="screen-scroll">
      <div className="letter-body" ref={mainRef}>
        <p data-hl-key={letterHlKey(id, 0)}>{BLOCK0}</p>
        <p data-hl-key={letterHlKey(id, 1)}>{BLOCK1}</p>
      </div>
      <ReadAlongHighlight volKey="one" letterId={id} mainRef={mainRef} hlKeyFn={letterHlKey}
        readAlongOn={readAlongOn} readAlongFollow={false} onListen={withListen ? onListen : undefined} />
    </div>
  );
}
const tick = (t) => act(() => { const el = FakeAudio.last; el.duration = 600; el.currentTime = t; el.dispatchEvent(new Event('timeupdate')); });
const LF = () => globalThis.__votListenFrom;

beforeEach(() => {
  globalThis.Audio = FakeAudio;
  globalThis.AUDIO_MANIFEST = MANIFEST;
  globalThis.AUDIO_SYNC = SYNC;
  Object.defineProperty(globalThis, 'CSS', { value: { highlights: new Map() }, writable: true, configurable: true });
  globalThis.Highlight = FakeHighlight;
  globalThis.requestAnimationFrame = () => 0;
  globalThis.cancelAnimationFrame = () => {};
  localStorage.removeItem('vot-audio-pos');
  AudioPlayer.stop();
});
afterEach(() => {
  cleanup();
  AudioPlayer.stop();
  Object.defineProperty(globalThis, 'CSS', { value: REAL_CSS, writable: true, configurable: true });
  globalThis.requestAnimationFrame = REAL_RAF;
  globalThis.cancelAnimationFrame = REAL_CAF;
  delete globalThis.Highlight; delete globalThis.Audio;
  delete globalThis.AUDIO_MANIFEST; delete globalThis.AUDIO_SYNC;
  localStorage.removeItem('vot-audio-pos');
});

describe('window.__votListenFrom: play the unit on screen from a chosen clause', () => {
  it('knows its own blocks, and only while the host offers a recording', () => {
    const view = render(<Host />);
    expect(LF().has(letterHlKey(ID, 1))).toBe(true);
    expect(LF().has('letter:some-other-letter:1')).toBe(false);
    view.unmount();
    expect(globalThis.__votListenFrom == null || !globalThis.__votListenFrom.has(letterHlKey(ID, 1))).toBe(true);
    render(<Host withListen={false} />);
    expect(globalThis.__votListenFrom == null || !globalThis.__votListenFrom.has(letterHlKey(ID, 1))).toBe(true);
  });

  it('nothing playing: starts the unit through the host\'s own Listen, then lands on the clause holding the offset', () => {
    const spy = vi.fn();
    render(<Host onListenSpy={spy} />);
    act(() => { expect(LF().start(letterHlKey(ID, 1), 40)).toBe(true); });
    expect(spy).toHaveBeenCalledTimes(1);
    // the track loaded inside start(); its timings were in memory, so the landing applied at once
    expect(AudioPlayer.getState().time, 'the second clause of paragraph 2').toBe(36.5);
  });

  it('inside a plan it starts the plan\'s day, not the page\'s own Listen, and lands on the same clause', () => {
    const spy = vi.fn();
    render(<Host onListenSpy={spy} />);
    plan.listen = vi.fn(() => { AudioPlayer.playLetter({ volKey: 'one', letter: { id: ID, title: 'A Long Letter' }, collectionLabel: 'Day 6' }); return true; });
    try {
      act(() => { LF().start(letterHlKey(ID, 1), 40); });
      expect(plan.listen).toHaveBeenCalledTimes(1);
      expect(spy).not.toHaveBeenCalled();
      expect(AudioPlayer.getState().time).toBe(36.5);
    } finally { plan.listen = null; }
  });

  it('the unit already playing: seeks straight there, the host\'s Listen is not called again', () => {
    const spy = vi.fn();
    render(<Host onListenSpy={spy} />);
    act(() => { AudioPlayer.playLetter({ volKey: 'one', letter: { id: ID, title: 'A Long Letter' }, collectionLabel: 'Volume One' }); });
    tick(13);
    act(() => { LF().start(letterHlKey(ID, 1), 3); });
    expect(spy).not.toHaveBeenCalled();
    expect(AudioPlayer.getState().time).toBe(30);
  });

  it('a start the host refused does not hijack a later plain Listen of this unit (n1-11)', () => {
    const spy = vi.fn();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    render(<Host onListenSpy={spy} refuse />);
    act(() => { LF().start(letterHlKey(ID, 1), 40); });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(AudioPlayer.getState().status).toBe('idle');
    now.mockReturnValue(1_000_000 + 60_000);   // a minute on, back online: the hero's plain Listen
    act(() => { AudioPlayer.playLetter({ volKey: 'one', letter: { id: ID, title: 'A Long Letter' }, collectionLabel: 'Volume One' }); });
    expect(AudioPlayer.getState().time, 'from the start, not the old landing').toBe(0);
    now.mockRestore();
  });

  it('paused on this unit: seeks and resumes', () => {
    render(<Host />);
    act(() => { AudioPlayer.playLetter({ volKey: 'one', letter: { id: ID, title: 'A Long Letter' }, collectionLabel: 'Volume One' }); });
    tick(13);
    act(() => { AudioPlayer.toggle(); });
    expect(AudioPlayer.getState().status).toBe('paused');
    act(() => { LF().start(letterHlKey(ID, 0), 0); });
    expect(AudioPlayer.getState().time).toBe(12);
    expect(AudioPlayer.getState().status).toBe('playing');
  });

  // A plan's "Listen from here to the end of the day" (utils/plan-mode.js): the day starts at the page's reading, and
  // the voice at the first line in view.
  describe('with no key: from the first block on screen, through what starts it', () => {
    const show = (...bottoms) => document.querySelectorAll('[data-hl-key]').forEach((el, i) => {
      el.getBoundingClientRect = () => ({ top: bottoms[i] - 40, bottom: bottoms[i], height: 40, left: 0, right: 300, width: 300 });
    });
    const day = () => AudioPlayer.playLetter({ volKey: 'one', letter: { id: ID, title: 'A Long Letter' }, collectionLabel: 'Volume One' });

    it('starts what it was given, not the page\'s own Listen, at the first block still in view', () => {
      const spy = vi.fn();
      render(<Host onListenSpy={spy} />);
      show(10, 300);                                   // the first paragraph's last line is all but gone
      act(() => { expect(startListenFrom({ hlKey: null, offset: null }, day)).toBe(true); });
      expect(spy).not.toHaveBeenCalled();
      expect(AudioPlayer.getState().time).toBe(30);
    });

    it('starts it even while this very recording plays: the queue is the day\'s from here on', () => {
      render(<Host />);
      act(() => { day(); });
      tick(13);
      show(-200, 300);
      const play = vi.fn(day);
      act(() => { startListenFrom({ hlKey: null, offset: null }, play); });
      expect(play).toHaveBeenCalledTimes(1);
      expect(AudioPlayer.getState().time).toBe(30);
    });

    it('a long paragraph begun above the screen: from the sentence its first line in view holds', () => {
      const real = Range.prototype.getBoundingClientRect;
      // thirty letters to a line of 20 px: the third line is the first in view
      Range.prototype.getBoundingClientRect = function () { const n = Math.ceil(this.toString().length / 30); return { top: -36, bottom: -36 + n * 20, height: n * 20, left: 0, right: 300, width: 300 }; };
      try {
        render(<Host />);
        show(-60, 64);
        document.querySelectorAll('[data-hl-key]')[1].getBoundingClientRect = () => ({ top: -36, bottom: 64, height: 100, left: 0, right: 300, width: 300 });
        act(() => { startListenFrom({ hlKey: null, offset: null }, day); });
        expect(AudioPlayer.getState().time).toBe(36.5);
      } finally { Range.prototype.getBoundingClientRect = real; }
    });

    it('at the top of the page the reading starts at its own beginning, not at a place kept from last time', () => {
      render(<Host />);
      show(80, 300);
      act(() => { startListenFrom({ hlKey: null, offset: null }, () => { day(); AudioPlayer.seek(200); }); });
      expect(AudioPlayer.getState().time).toBe(0);
    });

    it('a start that is refused leaves nothing waiting for the next Listen', () => {
      render(<Host />);
      show(-200, 300);
      act(() => { startListenFrom({ hlKey: null, offset: null }, () => false); });
      act(() => { day(); });
      expect(AudioPlayer.getState().time).toBe(0);
    });

    // At a letter's foot (its notes, Next) it read the letter he had just read again from its beginning (review of 12-24).
    it('below the last words: the last sentence of them, and the day goes on', () => {
      const real = Range.prototype.getBoundingClientRect;
      Range.prototype.getBoundingClientRect = () => ({ top: -240, bottom: -200, height: 40, left: 0, right: 300, width: 300 });
      try {
        render(<Host />);
        show(-400, -200);
        const play = vi.fn(day);
        act(() => { expect(startListenFrom({ hlKey: null, offset: null }, play)).toBe(true); });
        expect(play).toHaveBeenCalledTimes(1);
        expect(AudioPlayer.getState().time).toBe(36.5);
      } finally { Range.prototype.getBoundingClientRect = real; }
    });

    it('a page with no words to start at: says so, and the plan starts its day', () => {
      render(<Host />);
      document.querySelectorAll('[data-hl-key]').forEach((el) => el.removeAttribute('data-hl-key'));
      const play = vi.fn();
      expect(startListenFrom({ hlKey: null, offset: null }, play)).toBe(false);
      expect(play).not.toHaveBeenCalled();
    });
  });

  it('a block with no timed clause falls forward to the next timed one', () => {
    globalThis.AUDIO_SYNC = { ['one:' + ID]: [[30.0, 1, 0, 31, 0], [36.5, 1, 32, 64, 0]] };   // paragraph 1 untimed
    render(<Host />);
    act(() => { LF().start(letterHlKey(ID, 0), 5); });
    expect(AudioPlayer.getState().time).toBe(30);
  });

  /* Romans 16:25-27 on a page in the WEB: its recording reads them at the end of chapter 14, and 16 stops at 24. The chapter
     played from its top, or went on from where it was paused, without a word. */
  it('nothing from there on is read: says so, and a paused voice stays paused', () => {
    globalThis.AUDIO_SYNC = { ['one:' + ID]: [[12.0, 0, 0, 28, 0]] };
    render(<Host />);
    const said = () => { const t = document.getElementById('vot-listen-toast'), text = t && t.textContent; if (t) t.remove(); return text; };
    act(() => { LF().start(letterHlKey(ID, 1), 40); });
    expect(said()).toBe('Couldn’t start the recording here.');
    tick(13);
    act(() => { AudioPlayer.toggle(); });
    act(() => { LF().start(letterHlKey(ID, 1), 40); });
    expect(said()).toBe('Couldn’t start the recording here.');
    expect([AudioPlayer.getState().status, AudioPlayer.getState().time]).toEqual(['paused', 13]);
  });

  /* Sweep v23: the place is found in the timings, and with the read-along off they are never fetched. The toolbar
     still offered Listen from here; start() could only fall back to the host's plain Listen, so the voice began at
     the top (or the resume point), and on a unit already playing it restarted it. The waiting landing then lapsed
     with no word. Turning the read-along back on offers it again. */
  it('read-along off: the toolbar gets no Listen from here to offer (sweep v23)', () => {
    const spy = vi.fn();
    const view = render(<Host onListenSpy={spy} readAlongOn={false} />);
    const block = document.querySelector('[data-hl-key="' + letterHlKey(ID, 1) + '"]');
    const sel = document.getSelection();
    const r = document.createRange();
    r.setStart(block.firstChild, 40); r.setEnd(block.firstChild, 50);
    sel.removeAllRanges(); sel.addRange(r);
    try {
      expect(listenFromTarget(sel), 'nothing to offer with the timings unfetched').toBeNull();
      act(() => { expect(startListenFrom({ hlKey: letterHlKey(ID, 1), offset: 40 })).toBe(false); });
      expect(spy).not.toHaveBeenCalled();
      expect(AudioPlayer.getState().status).toBe('idle');
      view.rerender(<Host onListenSpy={spy} />);
      // 40 stands inside a word: the voice starts at that word's first letter (utils/reading-range.js).
      expect(listenFromTarget(sel), 'offered again with the read-along on').toEqual({ hlKey: letterHlKey(ID, 1), offset: 39 });
    } finally {
      sel.removeAllRanges();
    }
  });
});

/* Sweep W62 (2026-10-13): the timings in hand while a part plays are that part's alone, so a Listen from here on a
   block in the OTHER part found no clause (the bar just resumed) or fell forward to the playing part's next block (the
   wrong part). Four letters ship in parts (four:obey-god, one:christmas among them). */
describe('Listen from here in a multi-part letter lands in the part that holds the place (sweep W62)', () => {
  const twoParts = () => {
    globalThis.AUDIO_MANIFEST = { ['one:' + ID]: [['idLong1', 'B'], ['idLong2', 'B']] };
    globalThis.AUDIO_SYNC = { ['one:' + ID]: [[12.0, 0, 0, 28, 0], [3.0, 1, 0, 31, 1], [9.5, 1, 32, 64, 1]] };
  };
  const playLetter = () => act(() => { AudioPlayer.playLetter({ volKey: 'one', letter: { id: ID, title: 'A Long Letter' }, collectionLabel: 'Volume One' }); });
  const playing = () => { const s = AudioPlayer.getState(); return String((s.queue[s.qi] || {}).url || ''); };
  beforeEach(() => { document.getElementById('vot-listen-toast')?.remove(); });

  it('part 1 playing, the place in part 2: moves to part 2 and lands on the clause', () => {
    twoParts();
    const spy = vi.fn();
    render(<Host onListenSpy={spy} />);
    playLetter();
    tick(13);
    let ok;
    act(() => { ok = LF().start(letterHlKey(ID, 1), 40); });
    expect(ok).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    expect(playing()).toMatch(/idLong2/);
    expect(AudioPlayer.getState().time, 'the second clause, in part 2').toBe(9.5);
  });

  it('part 2 playing, the place in part 1: moves back to part 1, not to part 2\'s next block', () => {
    twoParts();
    render(<Host />);
    playLetter();
    tick(13);
    act(() => { AudioPlayer.playAt(1); });
    tick(4);
    expect(playing()).toMatch(/idLong2/);
    act(() => { LF().start(letterHlKey(ID, 0), 5); });
    expect(playing()).toMatch(/idLong1/);
    expect(AudioPlayer.getState().time).toBe(12);
  });

  it('nothing playing, the place in part 2: the host\'s Listen starts the letter, then it lands in part 2', () => {
    twoParts();
    const spy = vi.fn();
    render(<Host onListenSpy={spy} />);
    act(() => { LF().start(letterHlKey(ID, 1), 0); });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(playing()).toMatch(/idLong2/);
    expect(AudioPlayer.getState().time).toBe(3);
  });

  it('a queue that starts past the part (a part-2 start): the host\'s Listen rebuilds it, then it lands in part 1', () => {
    twoParts();
    const spy = vi.fn();
    render(<Host onListenSpy={spy} />);
    act(() => { AudioPlayer.playCollection({ volKey: 'one', items: [{ id: ID, title: 'A Long Letter' }], collectionLabel: 'Volume One', startId: ID, startPartIndex: 1 }); });
    tick(4);
    expect(AudioPlayer.getState().queue.some((t) => /idLong1/.test(t.url)), 'part 1 is not queued').toBe(false);
    act(() => { LF().start(letterHlKey(ID, 0), 0); });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(playing()).toMatch(/idLong1/);
    expect(AudioPlayer.getState().time).toBe(12);
  });

  it('a part even the host\'s Listen does not queue: one toast, no landing in the wrong part', () => {
    twoParts();
    const spy = vi.fn();
    render(<Host onListenSpy={spy} partTwoOnly />);
    act(() => { AudioPlayer.playCollection({ volKey: 'one', items: [{ id: ID, title: 'A Long Letter' }], collectionLabel: 'Volume One', startId: ID, startPartIndex: 1 }); });
    tick(4);
    act(() => { LF().start(letterHlKey(ID, 0), 0); });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(playing()).toMatch(/idLong2/);
    expect(AudioPlayer.getState().time, 'not part 2\'s next block (3.0)').not.toBe(3);
    expect(document.getElementById('vot-listen-toast')?.textContent).toBe('Couldn’t start the recording here.');
  });
});
