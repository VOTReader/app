/* AutoScrollControl — the hands-free reading transport's on-screen pill.
   ─────────────────────────────────────────────────────────────────
   The controller's own contract is pinned in hooks/use-autoscroll.test.js
   against a manual clock. This suite covers what the COMPONENT owes:
   render gating, the portal (a fixed pill inside the pages would be
   carried off by their slide), the speed controls, and the
   body-class handshake that lets colliding chrome + thumbnail capture
   stand down. */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { AutoScrollControl, AutoScrollContext, measureWordsPerLine } from './AutoScrollControl.jsx';

// ReactDOM is a runtime global in the app (bundle-a UMD); bare test hosts
// must supply it before the portal renders.
/** @type {any} */ (globalThis).ReactDOM = ReactDOM;

function makeCfg(overrides = {}) {
  return {
    enabled: true,
    speedLpm: 16,
    autoNext: false,
    endDwellMs: 2500,
    onSpeedChange: vi.fn(),
    onDwellChange: vi.fn(),
    ...overrides,
  };
}


const LH = 20; // px per line in the fixture

/**
 * jsdom does not lay text out (every box is zero-sized), so the honest
 * words/line measurement finds nothing to measure. The harness owns this DOM:
 * stub the geometry here rather than teaching production code to pretend.
 *
 * Each entry is [text, visual lines, lines of room under it], one under the other.
 */
function paintSpans(el, spans) {
  let y = -300;   // the page is scrolled
  el.textContent = '';
  for (const [text, lines, room = 0] of spans) {
    const node = document.createElement('p');
    node.setAttribute('data-hl-key', 'k' + el.children.length);
    node.textContent = text;
    node.style.lineHeight = LH + 'px';
    const top = y;
    node.getBoundingClientRect = () => /** @type {any} */ ({ height: lines * LH, top, bottom: top + lines * LH, left: 0, width: 100 });
    y += (lines + room) * LH;
    el.appendChild(node);
  }
}

function mount(cfg, props = {}) {
  const { spans, ...rest } = props;
  const scrollRef = { current: document.createElement('div') };
  document.body.appendChild(scrollRef.current);
  if (spans) paintSpans(scrollRef.current, spans);
  const utils = render(
    <AutoScrollContext.Provider value={cfg}>
      <AutoScrollControl scrollRef={scrollRef} viewRef={scrollRef} canTurn placeKey="psalms-23" {...rest} />
    </AutoScrollContext.Provider>
  );
  return { ...utils, scrollRef };
}

beforeEach(() => {
  if (!window.matchMedia) {
    /** @type {any} */ (window).matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  }
});
afterEach(() => {
  cleanup();
  document.body.className = '';
  vi.restoreAllMocks();
});

describe('render gating', () => {
  it('renders nothing until the reader turns it on in Settings', () => {
    mount(makeCfg({ enabled: false }));
    expect(document.querySelector('.ascroll-pill')).toBeNull();
  });

  it('renders the pill when enabled on a reading screen', () => {
    mount(makeCfg());
    expect(document.querySelector('.ascroll-pill')).not.toBeNull();
    expect(screen.getByLabelText('Start auto-scroll')).toBeTruthy();
  });
});

describe('portal', () => {
  it('mounts to <body>, NOT inside the reader', () => {
    // A position:fixed element inside the strip of pages stands on the strip and slides off with it.
    const { container } = mount(makeCfg());
    const pill = document.querySelector('.ascroll-pill');
    expect(pill).not.toBeNull();
    expect(container.contains(pill)).toBe(false);
    expect(pill.parentElement).toBe(document.body);
  });

  it('leaves no orphaned node behind on unmount', () => {
    const { unmount } = mount(makeCfg());
    expect(document.querySelector('.ascroll-pill')).not.toBeNull();
    unmount();
    expect(document.querySelector('.ascroll-pill')).toBeNull();
  });
});

describe('speed controls', () => {
  it('the ± buttons adjust speed without leaving the page', () => {
    const cfg = makeCfg({ speedLpm: 16 });
    mount(cfg);
    fireEvent.click(screen.getByLabelText('Faster'));
    expect(cfg.onSpeedChange).toHaveBeenCalledWith(18);
    fireEvent.click(screen.getByLabelText('Slower'));
    expect(cfg.onSpeedChange).toHaveBeenCalledWith(14);
  });

  it('clamps at both ends rather than running off the scale', () => {
    const fast = makeCfg({ speedLpm: 40 });
    mount(fast);
    expect(/** @type {any} */ (screen.getByLabelText('Faster')).disabled).toBe(true);
    cleanup();
    const slow = makeCfg({ speedLpm: 4 });
    mount(slow);
    expect(/** @type {any} */ (screen.getByLabelText('Slower')).disabled).toBe(true);
  });

  it('shows the speed in lines a minute while paused — the unit that survives text resizing', () => {
    // No laid-out text on this page, so no measured rate to add (below).
    mount(makeCfg({ speedLpm: 22 }));
    expect(screen.getByRole('status').textContent).toBe('22 lines a minute');
  });
});

/* ─────────────────────────────────────────────────────────────────────
   MEASURED words/min. The old ≈wpm figure in Settings multiplied by a
   hardcoded 9 words per line and admitted in a comment that it was a
   guess. The honest number needs the page, so it lives here.
   ───────────────────────────────────────────────────────────────────── */
describe('measured reading rate', () => {
  it('counts the words over the way the page goes: the room between two paragraphs takes its time too', () => {
    const el = document.createElement('div');
    paintSpans(el, [['one two three four', 2, 1], ['five six', 1]]);
    expect(measureWordsPerLine(el)).toBe(1.5); // 6 words / 4 lines
  });

  it('counts a verse\'s notes whole, opened under it: most of their words have no key', () => {
    const el = document.createElement('div');
    paintSpans(el, [['one two three four', 2], ['x', 1], ['five six', 1]]);
    const notes = /** @type {any} */ (el.children[1]);
    notes.className = 'inline-notes';
    notes.removeAttribute('data-hl-key');
    notes.innerHTML = '<div data-hl-key="v0">a keyed note</div> <button>and one to tap</button>';
    expect(measureWordsPerLine(el)).toBe(13 / 4);
  });

  it('counts a study\'s headings: they are read too, and have no key', () => {
    const el = document.createElement('div');
    paintSpans(el, [['one two three four', 2], ['Crucified and placed in the tomb', 1], ['five six', 1]]);
    const head = /** @type {any} */ (el.children[1]);
    head.className = 'study-heading';
    head.removeAttribute('data-hl-key');
    expect(measureWordsPerLine(el)).toBe(12 / 4);
  });

  it('ignores the note icon and anything the page has not laid out', () => {
    const el = document.createElement('div');
    paintSpans(el, [
      ['one two three four', 2],
      ['', 1],                       // the note ICON also carries data-hl-key
      ['off screen entirely here', 0],
    ]);
    expect(measureWordsPerLine(el)).toBe(2);
  });

  it('reports nothing rather than a fabricated rate on an unmeasurable page', () => {
    expect(measureWordsPerLine(document.createElement('div'))).toBe(0);
    expect(measureWordsPerLine(null)).toBe(0);
  });

  it('[27] leads with wpm on the pill once the page has been measured — the user tunes to a wpm target', async () => {
    // 8 words over 2 lines = 4 words/line; at 20 lines/min that is 80 wpm.
    // Pace is something people know in words a minute; lines/min stays the
    // stored unit (it survives text resizing) and shows only until then.
    mount(makeCfg({ speedLpm: 20 }), { spans: [['a b c d e f g h', 2]] });
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe('About 80 words a minute');
    });
  });

  it('re-derives it from the same measurement when the speed changes', async () => {
    const { rerender, scrollRef } = mount(makeCfg({ speedLpm: 20 }), { spans: [['a b c d e f g h', 2]] });
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('About 80 words'));
    rerender(
      <AutoScrollContext.Provider value={makeCfg({ speedLpm: 30 })}>
        <AutoScrollControl scrollRef={scrollRef} viewRef={scrollRef} canTurn placeKey="psalms-23" />
      </AutoScrollContext.Provider>
    );
    expect(screen.getByRole('status').textContent).toBe('About 120 words a minute');
  });

  it('measures again when the lines break anew: the phone turned, another text size or font', async () => {
    const says = (n) => waitFor(() => expect(screen.getByRole('status').textContent).toBe('About ' + n + ' words a minute'));
    const { rerender, scrollRef } = mount(makeCfg({ speedLpm: 20, type: '1serif' }), { spans: [['a b c d e f g h', 2]] });
    await says(80);
    paintSpans(scrollRef.current, [['a b c d e f g h', 1]]);
    fireEvent(window, new Event('resize'));
    await says(160);
    paintSpans(scrollRef.current, [['a b c d e f g h', 4]]);
    rerender(
      <AutoScrollContext.Provider value={makeCfg({ speedLpm: 20, type: '1.8serif' })}>
        <AutoScrollControl scrollRef={scrollRef} viewRef={scrollRef} canTurn placeKey="psalms-23" />
      </AutoScrollContext.Provider>
    );
    await says(40);
  });

  it('and on the next page; once gone it hears no more of the window', async () => {
    const says = (n) => waitFor(() => expect(screen.getByRole('status').textContent).toBe('About ' + n + ' words a minute'));
    const cfg = makeCfg({ speedLpm: 20 });
    const { rerender, unmount, scrollRef } = mount(cfg, { spans: [['a b c d e f g h', 2]] });
    await says(80);
    paintSpans(scrollRef.current, [['a b c d e f g h', 1]]);
    rerender(
      <AutoScrollContext.Provider value={cfg}>
        <AutoScrollControl scrollRef={scrollRef} viewRef={scrollRef} canTurn placeKey="psalms-24" />
      </AutoScrollContext.Provider>
    );
    await says(160);
    unmount();
    const asked = vi.spyOn(scrollRef.current, 'querySelectorAll');
    fireEvent(window, new Event('resize'));
    await new Promise((r) => setTimeout(r, 50));
    expect(asked).not.toHaveBeenCalled();
  });

  it('measures again as the page starts: its text may have come after the pill', async () => {
    const { scrollRef } = mount(makeCfg({ speedLpm: 20 }), { spans: [] });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByRole('status').textContent).toBe('20 lines a minute');
    Object.defineProperty(scrollRef.current, 'scrollHeight', { value: 90000 });
    paintSpans(scrollRef.current, [['a b c d e f g h', 2]]);
    fireEvent.click(screen.getByLabelText('Start auto-scroll'));
    await new Promise((r) => setTimeout(r, 50));
    fireEvent.click(screen.getByLabelText('Pause auto-scroll'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('About 80 words a minute'));
  });

  it('measures nothing for a reader who has the pill switched off', async () => {
    const { scrollRef } = mount(makeCfg({ enabled: false }));
    const asked = vi.spyOn(scrollRef.current, 'querySelectorAll');
    fireEvent(window, new Event('resize'));
    await new Promise((r) => setTimeout(r, 50));
    expect(asked).not.toHaveBeenCalled();
  });
});

describe('idle fade', () => {
  afterEach(() => { vi.useRealTimers(); });

  it.each([['a press', (el) => fireEvent.pointerDown(el)], ['a key', (el) => fireEvent.keyDown(el, { key: 'Tab' })]])('fades while the page runs, comes back at %s on the pill, and fades again', (_label, hand) => {
    vi.useFakeTimers();
    const { scrollRef } = mount(makeCfg());
    Object.defineProperty(scrollRef.current, 'scrollHeight', { value: 90000 });
    const wait = (ms) => act(() => { vi.advanceTimersByTime(ms); });
    const dim = () => document.querySelector('.ascroll-pill').classList.contains('is-dim');
    fireEvent.click(screen.getByLabelText('Start auto-scroll'));
    wait(2900);
    expect(dim()).toBe(false);
    wait(200);
    expect(dim()).toBe(true);
    hand(screen.getByLabelText('Faster'));
    expect(dim()).toBe(false);
    wait(3100);
    expect(dim()).toBe(true);
    fireEvent.click(screen.getByLabelText('Pause auto-scroll'));
    wait(1000);
    expect(dim()).toBe(false);
  });
});

/* ─────────────────────────────────────────────────────────────────────
   The dwell knob. The moment you want to change the auto-continue pause
   is the moment the countdown is on screen — which is the worst possible
   moment to send the reader to Settings.
   ───────────────────────────────────────────────────────────────────── */
describe('dwell control', () => {
  const TIMER = 'Adjust the pause before the next page';

  it('offers no timer button when nothing ever waits', () => {
    mount(makeCfg({ autoNext: false }));
    expect(screen.queryByLabelText(TIMER)).toBeNull();
  });

  it('keeps the second row off the pill until it is asked for', () => {
    mount(makeCfg({ autoNext: true }));
    expect(screen.queryByLabelText('Longer pause before the next page')).toBeNull();
    fireEvent.click(screen.getByLabelText(TIMER));
    expect(screen.getByLabelText('Longer pause before the next page')).toBeTruthy();
    expect(document.querySelector('.ascroll-dwell-value').textContent).toBe('2.5s');
    fireEvent.click(screen.getByLabelText(TIMER));
    expect(screen.queryByLabelText('Longer pause before the next page')).toBeNull();
  });

  it('steps in half seconds and reads 0 the way Settings does', () => {
    const cfg = makeCfg({ autoNext: true, endDwellMs: 500 });
    mount(cfg);
    fireEvent.click(screen.getByLabelText(TIMER));
    fireEvent.click(screen.getByLabelText('Longer pause before the next page'));
    expect(cfg.onDwellChange).toHaveBeenCalledWith(1000);
    fireEvent.click(screen.getByLabelText('Shorter pause before the next page'));
    expect(cfg.onDwellChange).toHaveBeenCalledWith(0);
    cleanup();
    mount(makeCfg({ autoNext: true, endDwellMs: 0 }));
    fireEvent.click(screen.getByLabelText(TIMER));
    expect(document.querySelector('.ascroll-dwell-value').textContent).toBe('None');
  });

  it('clamps at both ends instead of writing an impossible dwell', () => {
    mount(makeCfg({ autoNext: true, endDwellMs: 0 }));
    fireEvent.click(screen.getByLabelText(TIMER));
    expect(/** @type {any} */ (screen.getByLabelText('Shorter pause before the next page')).disabled).toBe(true);
    cleanup();
    mount(makeCfg({ autoNext: true, endDwellMs: 15000 }));
    fireEvent.click(screen.getByLabelText(TIMER));
    expect(/** @type {any} */ (screen.getByLabelText('Longer pause before the next page')).disabled).toBe(true);
  });

  it('hides the row again if auto-continue is switched off underneath it', () => {
    const { rerender, scrollRef } = mount(makeCfg({ autoNext: true }));
    fireEvent.click(screen.getByLabelText(TIMER));
    expect(screen.getByLabelText('Longer pause before the next page')).toBeTruthy();
    rerender(
      <AutoScrollContext.Provider value={makeCfg({ autoNext: false })}>
        <AutoScrollControl scrollRef={scrollRef} viewRef={scrollRef} canTurn placeKey="psalms-23" />
      </AutoScrollContext.Provider>
    );
    expect(screen.queryByLabelText('Longer pause before the next page')).toBeNull();
  });
});

describe('body-class handshake', () => {
  it('marks autoscroll-on while mounted so colliding chrome stands down', () => {
    const { unmount } = mount(makeCfg());
    expect(document.body.classList.contains('autoscroll-on')).toBe(true);
    unmount();
    expect(document.body.classList.contains('autoscroll-on')).toBe(false);
  });

  it('does not mark it when disabled', () => {
    mount(makeCfg({ enabled: false }));
    expect(document.body.classList.contains('autoscroll-on')).toBe(false);
  });
});

/** Frames that carry a page's four seconds past in no time. Not by setTimeout: on Windows eighty of those take over a second. */
function hurry() {
  let t = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => /** @type {any} */ (globalThis.setImmediate(() => cb(t += 50))));
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => globalThis.clearImmediate(/** @type {any} */ (id)));
}

describe('dwell control during the countdown', () => {
  // peek('next') must resolve to a real screen or the controller stops at the
  // boundary instead of arming a dwell.
  const NEXT_PAGER = { peek: () => ({ kind: 'screen' }), onNext: vi.fn(), onPrev: vi.fn() };

  it('puts ± beside the countdown so the pause can be tuned while it runs', async () => {
    // An empty jsdom container is zero-height, so the transport stands at "the
    // end of the text" from its first frame on — which is exactly the state under
    // test. The controller-side re-arm is pinned in use-autoscroll.test.js.
    hurry();
    const cfg = makeCfg({ autoNext: true, endDwellMs: 2500 });
    mount(cfg, { pager: NEXT_PAGER });
    fireEvent.click(screen.getByLabelText('Start auto-scroll'));
    await waitFor(() => expect(screen.getByLabelText('Stay on this page')).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Longer pause before the next page'));
    expect(cfg.onDwellChange).toHaveBeenCalledWith(3000);
    fireEvent.click(screen.getByLabelText('Shorter pause before the next page'));
    expect(cfg.onDwellChange).toHaveBeenCalledWith(2000);
  });

  it('keeps the focus on the button that stops it, and hands it back', async () => {
    hurry();
    mount(makeCfg({ autoNext: true, endDwellMs: 2500 }), { pager: NEXT_PAGER });
    const play = screen.getByLabelText('Start auto-scroll');
    play.focus();
    fireEvent.click(play);
    await waitFor(() => expect(screen.getByLabelText('Stay on this page')).toBeTruthy());
    expect(document.activeElement).toBe(screen.getByLabelText('Stay on this page'));
    fireEvent.click(/** @type {any} */ (document.activeElement));
    expect(document.activeElement).toBe(screen.getByLabelText('Start auto-scroll'));
  });
});

/* as1 (Corbin 2026-09-24, improvement sweep v01-06): auto-scroll carries on into the next book or volume the way a
   swipe does. A swipe commits a boundary card (use-pager-gesture: instantCommit), so auto-next turns it too, and
   when the page it turns to is another screen the run goes on there. */
describe('auto-next across a book or volume edge', () => {
  const BOUNDARY = { kind: 'boundary', eyebrow: 'Next book', title: 'Volume One' };

  it('counts down to the next page at a boundary card, as a swipe would turn it', async () => {
    hurry();
    const pager = { peek: () => BOUNDARY, onNext: vi.fn(), onPrev: vi.fn() };
    mount(makeCfg({ autoNext: true, endDwellMs: 2500 }), { canTurn: !!pager.peek() });
    fireEvent.click(screen.getByLabelText('Start auto-scroll'));
    await waitFor(() => expect(screen.getByLabelText('Stay on this page')).toBeTruthy());
  });

});

describe('accessibility', () => {
  it('every control carries a name, and the toggle reports its state', () => {
    mount(makeCfg({ autoNext: true }));
    const toggle = screen.getByLabelText('Start auto-scroll');
    expect(toggle.hasAttribute('aria-pressed')).toBe(false);   // Start or Pause: the name says it
    expect(screen.getByLabelText('Faster')).toBeTruthy();
    expect(screen.getByLabelText('Slower')).toBeTruthy();
    const timer = screen.getByLabelText('Adjust the pause before the next page');
    expect(timer.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(timer);
    expect(timer.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByLabelText('Shorter pause before the next page')).toBeTruthy();
    expect(screen.getByLabelText('Longer pause before the next page')).toBeTruthy();
    // Speed changes are announced politely rather than on every frame.
    expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite');
  });

  // Sweep low (mw10): while running, the readout is the 'N min left' countdown, which the polite region
  // re-announced each minute and every 5 s in the last minute.
  it('the running countdown is not announced; the pace is', () => {
    mount(makeCfg());
    const readout = document.querySelector('.ascroll-readout');
    expect(readout.getAttribute('aria-live')).toBe('polite');   // stopped: the pace, announced
    fireEvent.click(screen.getByLabelText('Start auto-scroll'));
    expect(readout.getAttribute('aria-live')).toBe('off');      // running: the countdown, not announced
  });

  it('a change of speed says the new pace also while the page runs, then the time left again', () => {
    vi.useFakeTimers();
    try {
      const { rerender, scrollRef } = mount(makeCfg({ autoNext: true }));
      const readout = document.querySelector('.ascroll-readout');
      fireEvent.click(screen.getByLabelText('Start auto-scroll'));
      expect(readout.textContent).not.toMatch(/a minute/);
      fireEvent.click(screen.getByLabelText('Faster'));
      rerender(
        <AutoScrollContext.Provider value={makeCfg({ autoNext: true, speedLpm: 18 })}>
          <AutoScrollControl scrollRef={scrollRef} viewRef={scrollRef} canTurn placeKey="psalms-23" />
        </AutoScrollContext.Provider>
      );
      expect(readout.textContent).toBe('18 lines a minute');
      expect(readout.getAttribute('aria-live')).toBe('polite');
      act(() => { vi.advanceTimersByTime(2100); });
      expect(readout.textContent).not.toMatch(/a minute/);
      expect(readout.getAttribute('aria-live')).toBe('off');
    } finally { vi.useRealTimers(); }
  });
});
