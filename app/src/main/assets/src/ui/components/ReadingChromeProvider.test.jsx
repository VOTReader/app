// @ts-nocheck — free-var globals stubbed; only render-affecting props passed
/* ReadingChromeProvider — the config boundary for the floating reading chrome.
   ─────────────────────────────────────────────────────────────────
   App owns the settings; the reading dot and the auto-scroll pill consume
   them through here. Everything the pill trusts is clamped at this seam, so
   a corrupt or out-of-range persisted value (a hand-edited backup, a older
   build's preset, a stray string) can never reach the transport. */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { ReadingChromeProvider, clampEndDwell } from './ReadingChromeProvider.jsx';
import { AutoScrollContext } from './AutoScrollControl.jsx';
import { OfflineEditions } from '../../utils/offline-editions.js';
import { saveShown, shownTranslations, tellShown } from '../../data/translations.js';
import { translationLines } from '../../../../../../../tools/translation-lines.js';

let seen;
const Probe = () => { seen = React.useContext(AutoScrollContext); return null; };

beforeEach(() => { seen = null; });
afterEach(() => cleanup());

const provide = (settings, updateSetting = () => {}) => render(
  <ReadingChromeProvider screen="bible-ch" dotEnabled={false} onGo={() => {}} settings={settings} updateSetting={updateSetting}>
    <Probe />
  </ReadingChromeProvider>
);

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

  it('treats keepScreenOn as opt-OUT so the wake lock release restores the user’s own preference', () => {
    provide({ autoScroll: true });
    expect(seen.keepScreenOnPref).toBe(true);
    provide({ autoScroll: true, keepScreenOn: false });
    expect(seen.keepScreenOnPref).toBe(false);
  });
});
