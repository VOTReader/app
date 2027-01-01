// @ts-nocheck -- the real settings and the real sheet, over four translations made up
/* Which translations stand in his list: what he picks is kept, Undo gives back what was there, and what he put away leaves the phone. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { ReadingChromeProvider } from './ReadingChromeProvider.jsx';
import { TranslationPill } from './TranslationPill.jsx';
import { useSettings } from '../../hooks/use-settings.js';
import { OfflineEditions, editionCodes } from '../../utils/offline-editions.js';
import { tellShown } from '../../data/translations.js';
import { _resetToasts } from '../../utils/toast.js';
import { tap } from '../test-utils.js';

const OPEN = /^bible translation: /i, RECOMMENDED = /^recommended/i, EDIT = /^edit/i, CLOSE = /^close/i, UNDO = /^undo$/i, UNDO_IS_OVER = 6000;
const made = (id, recommended) => ({ id, label: id.toUpperCase(), desc: 'A Bible', recommended });
let settings;

function App({ saved }) {
  const s = useSettings({ savedSettings: saved, theme: 'dark' });
  settings = s.settings;
  return (
    <ReadingChromeProvider screen="scriptures" settings={s.settings} updateSetting={s.updateSetting} nav={{}}>
      <TranslationPill translation={s.settings.translation} onTranslation={(v) => s.updateSetting('translation', v)} />
    </ReadingChromeProvider>
  );
}
const start = (saved) => { render(<App saved={{ translation: 'nkjv', ...saved }} />); tap(OPEN); };
const list = () => settings.shownTranslations, later = (ms) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => {
  vi.useFakeTimers(); modalRegistry._reset(); _resetToasts(); OfflineEditions._reset();
  Object.assign(globalThis, { ReactDOM, GARDEN_DEFAULT_TIER: 2, TRANSLATION_OPTIONS: [made('nkjv', true), made('xa', true), made('xb'), made('xc')] });
});
afterEach(() => { cleanup(); _resetToasts(); modalRegistry._reset(); tellShown(); vi.useRealTimers(); vi.restoreAllMocks(); for (const k of ['ReactDOM', 'GARDEN_DEFAULT_TIER', 'TRANSLATION_OPTIONS']) delete globalThis[k]; });

describe('his list of translations', () => {
  it('holds what he puts in and not what he takes out; the one he reads stays in it, whatever he taps', () => {
    start({ translation: 'xb', shownTranslations: ['nkjv', 'xa', 'xb'] });
    tap(EDIT); tap(/^xc/i); tap(/^xa/i); tap(/^xb/i);
    expect(list()).toEqual(['nkjv', 'xb', 'xc']);
    tap(RECOMMENDED);
    expect(list()).toContain('xb');
  });

  it.each([
    ['gives back the list, and leaves the translation he picked meanwhile', ['nkjv', 'xa', 'xb'], () => { tap(RECOMMENDED); tap(/^xa/i); }, ['nkjv', 'xa', 'xb'], 'xa'],
    ['is all of them where he had all, those to come too', 'all', () => { tap(RECOMMENDED); tap(CLOSE); }, 'all', 'nkjv'],
    ['takes back that visit alone, not what he puts in before he presses it', ['nkjv', 'xa'], () => { tap(EDIT); tap(/^xa/i); tap(CLOSE); tap(OPEN); tap(EDIT); tap(/^xc/i); }, ['nkjv', 'xa', 'xc'], 'nkjv'],
  ])('Undo %s', (_what, before, visit, after, reads) => {
    start({ shownTranslations: before });
    visit(); tap(UNDO);
    expect([list(), settings.translation]).toEqual([after, reads]);
  });

  it('what he put away leaves the phone once Undo is over, and not when he pressed it', () => {
    const left = []; vi.spyOn(OfflineEditions, 'tidy').mockImplementation(async () => { left.push(editionCodes()); });
    start({ shownTranslations: 'all' });
    tap(RECOMMENDED); tap(CLOSE); later(1000); tap(UNDO); later(UNDO_IS_OVER);
    expect(left).toEqual([]);
    tap(OPEN); tap(RECOMMENDED); tap(CLOSE); later(1000);
    expect(left).toEqual([]);
    later(UNDO_IS_OVER);
    expect(left).toEqual([['xa']]);
  });
});
