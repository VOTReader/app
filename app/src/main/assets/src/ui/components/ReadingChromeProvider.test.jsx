// @ts-nocheck — free-var globals stubbed; only render-affecting props passed
/* ReadingChromeProvider — the config boundary for the floating reading chrome.
   ─────────────────────────────────────────────────────────────────
   App owns the settings; the reading dot and the auto-scroll pill consume
   them through here. Everything the pill trusts is clamped at this seam, so
   a corrupt or out-of-range persisted value (a hand-edited backup, a older
   build's preset, a stray string) can never reach the transport. */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { ReadingChromeProvider, clampEndDwell } from './ReadingChromeProvider.jsx';
import { AutoScrollContext } from './AutoScrollControl.jsx';
import { OfflineEditions } from '../../utils/offline-editions.js';
import { saveShown, shownTranslations, tellShown } from '../../data/translations.js';
import { translationLines } from '../../../../../../../tools/translation-lines.js';
import { ResumeReadingNavBtn } from './ResumeReadingNavBtn.jsx';

let seen;
const Probe = () => { seen = React.useContext(AutoScrollContext); return null; };

beforeEach(() => { seen = null; });
afterEach(() => cleanup());

const provide = (settings, updateSetting = () => {}) => render(
  <ReadingChromeProvider screen="bible-ch" settings={settings} updateSetting={updateSetting}>
    <Probe />
  </ReadingChromeProvider>
);

// 2026-12-27: the button went by the page read last, the cards by the History. After a letter read to its end the card in
// Volumes said "The Seventh Day" and the button over it "The Wide Path"; on a study's contents page it named that page itself.
describe('the Continue button of the top bar goes on with what every Continue does', () => {
  const wide = { type: 'letter', letterId: 'the-wide-path', letterTitle: 'The Wide Path', volumeScreen: 'vot-index' };
  const mount = (/** @type {any} */ props) => render(
    <ReadingChromeProvider screen="vot-index" settings={{ showReadingDot: true }} {...props}><ResumeReadingNavBtn /></ReadingChromeProvider>
  ).container.querySelector('.reading-dot-nav');

  it('names the page he is in, and opens its row', () => {
    const onContinue = vi.fn();
    const btn = mount({ history: [wide], onContinue });
    expect(btn.getAttribute('aria-label')).toBe('Continue reading: The Wide Path');
    fireEvent.click(btn);
    expect(onContinue).toHaveBeenCalledWith(wide);
  });

  it('the page after it, once he has read it to its end', () => {
    const onContinue = vi.fn();
    const btn = mount({ history: [{ ...wide, done: true }], onContinue });
    expect(btn.getAttribute('aria-label')).toBe('Continue reading: The Seventh Day');
    fireEvent.click(btn);
    expect(onContinue).toHaveBeenCalledWith(expect.objectContaining({ type: 'letter', letterId: 'the-seventh-day', volumeScreen: 'vot-index' }));
  });

  it('with History off, the page he read last', () => {
    const onContinue = vi.fn();
    const btn = mount({ settings: { showReadingDot: true, historyEnabled: false }, history: [wide], onContinue, lastRead: () => ({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 3 }) });
    expect(btn.getAttribute('aria-label')).toBe('Continue reading: Genesis 3');
    fireEvent.click(btn);
    expect(onContinue).toHaveBeenCalledWith(expect.objectContaining({ type: 'chapter', bookId: 'genesis', chapterNum: 3 }));
  });

  it('is not there with the switch off, or with nothing read', () => {
    expect(mount({ settings: {}, history: [wide] })).toBeNull();
    cleanup();
    expect(mount({ history: [] })).toBeNull();
    cleanup();
    expect(mount({ settings: { showReadingDot: true, historyEnabled: false }, lastRead: () => null })).toBeNull();
  });
});

describe('clampEndDwell', () => {
  it('accepts the whole slider range, including no pause at all', () => {
    expect(clampEndDwell(0)).toBe(0);
    expect(clampEndDwell(2500)).toBe(2500);
    expect(clampEndDwell(15000)).toBe(15000);
  });

  it('keeps every legacy preset value valid', () => {
    // The dwell shipped as a 4-option select before it became a slider; those
    // stored values must survive the upgrade untouched.
    for (const v of ['1500', '2500', '4000', '6000']) {
      expect(clampEndDwell(v)).toBe(parseInt(v, 10));
    }
  });

  it('clamps out-of-range and falls back on junk', () => {
    expect(clampEndDwell(-5000)).toBe(0);
    expect(clampEndDwell(999999)).toBe(15000);
    expect(clampEndDwell('abc')).toBe(2500);
    expect(clampEndDwell(undefined)).toBe(2500);
  });
});

describe('the translations in the reader’s lists', () => {
  beforeEach(() => { vi.stubGlobal('TRANSLATION_OPTIONS', translationLines()); });
  afterEach(() => { tellShown(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

  it('are his before anything under here is drawn, follow him, and are saved as a setting', () => {
    const updateSetting = vi.fn(), drawn = [];
    const List = () => { drawn.push(shownTranslations().join()); return null; };
    const at = (settings) => <ReadingChromeProvider screen="home" onGo={() => {}} settings={settings} updateSetting={updateSetting}><List /></ReadingChromeProvider>;
    const { rerender } = render(at({ translation: 'nkjv', shownTranslations: ['kjv'] }));
    rerender(at({ translation: 'kjv', shownTranslations: ['kjv'] }));
    rerender(at({ translation: 'nkjv' }));
    expect(drawn).toEqual(['nkjv,kjv', 'kjv', translationLines().map((o) => o.id).join()]);
    saveShown(['nkjv', 'kjv']);
    expect(updateSetting.mock.calls).toEqual([['shownTranslations', ['nkjv', 'kjv']]]);
  });

  it('five seconds after the start, once, what is in none of them is looked for on the phone', () => {
    vi.useFakeTimers();
    const tidy = vi.spyOn(OfflineEditions, 'tidyAtStart').mockImplementation(() => {});
    const { rerender, unmount } = provide({ shownTranslations: ['nkjv', 'kjv'] });
    vi.advanceTimersByTime(4900);
    expect(tidy).not.toHaveBeenCalled();
    rerender(<ReadingChromeProvider screen="home" onGo={() => {}} settings={{ shownTranslations: ['nkjv'] }} updateSetting={() => {}} />);
    vi.advanceTimersByTime(60000);
    expect(tidy.mock.calls, 'with the list the app opened on').toEqual([[['nkjv', 'kjv']]]);
    unmount();
    provide({}).unmount();
    vi.advanceTimersByTime(60000);
    expect(tidy).toHaveBeenCalledTimes(1);
  });
});

describe('auto-scroll config handed to the pill', () => {
  it('passes the reader’s settings through, clamped', () => {
    provide({ autoScroll: true, autoScrollLpm: '22', autoScrollNext: true, autoScrollEndMs: '4000' });
    expect(seen.enabled).toBe(true);
    expect(seen.speedLpm).toBe(22);
    expect(seen.autoNext).toBe(true);
    expect(seen.endDwellMs).toBe(4000);
  });

  it('tells it what the text is set in: with another size or font its lines break anew', () => {
    const set = [{ fontScale: '1', fontStyle: 'serif' }, { fontScale: '1.8', fontStyle: 'serif' }, { fontScale: '1.8', fontStyle: 'sans' }]
      .map((s) => { provide(s); return seen.type; });
    expect(new Set(set).size).toBe(3);
  });

  it('clamps a corrupt persisted speed rather than handing it to the transport', () => {
    provide({ autoScroll: true, autoScrollLpm: '9999', autoScrollEndMs: '-1' });
    expect(seen.speedLpm).toBe(40);
    expect(seen.endDwellMs).toBe(0);
  });

  it('defaults to OFF with sane values when nothing is persisted', () => {
    provide({});
    expect(seen.enabled).toBe(false);
    expect(seen.speedLpm).toBe(16);
    expect(seen.autoNext).toBe(false);
    expect(seen.endDwellMs).toBe(2500);
  });

  it('survives a missing settings object entirely', () => {
    expect(() => provide(null)).not.toThrow();
    expect(seen.enabled).toBe(false);
  });

  it('gives the pill a write-back for BOTH knobs, each clamped at this seam', () => {
    // The dwell one is what makes the countdown adjustable without a trip to
    // Settings; clamping here means the pill's stepper cannot persist junk.
    const updateSetting = vi.fn();
    provide({ autoScroll: true, autoScrollNext: true, autoScrollEndMs: '2500' }, updateSetting);
    seen.onSpeedChange(24);
    expect(updateSetting).toHaveBeenCalledWith('autoScrollLpm', '24');
    seen.onDwellChange(4000);
    expect(updateSetting).toHaveBeenCalledWith('autoScrollEndMs', '4000');
    seen.onDwellChange(99999);
    expect(updateSetting).toHaveBeenCalledWith('autoScrollEndMs', '15000');
    seen.onDwellChange(-1);
    expect(updateSetting).toHaveBeenCalledWith('autoScrollEndMs', '0');
  });
});
