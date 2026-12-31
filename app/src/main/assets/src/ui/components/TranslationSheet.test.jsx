// @ts-nocheck: the app's own list, and stubs of the caches
/* The sheet "Bible translation", with everything under it that is the app's: the settings (use-settings), the provider that
   tells the lists what the reader chose, the pill that opens it, the toast with Undo. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { useSettings } from '../../hooks/use-settings.js';
import { ReadingChromeProvider } from './ReadingChromeProvider.jsx';
import { TranslationPill } from './TranslationPill.jsx';
import { OfflineEditions, editionCodes } from '../../utils/offline-editions.js';
import { tellShown } from '../../data/translations.js';
import { _resetToasts, hideToast } from '../../utils/toast.js';
import { translationLines } from '../../../../../../../tools/translation-lines.js';

/** The app's own list and four more: one that is recommended and three that no new reader begins with, whatever line comes or goes. */
const LINES = [...translationLines(), ...['xa', 'xb', 'xc', 'xd'].map((id) => ({ id, label: id.toUpperCase(), desc: 'A Bible — made up', recommended: id === 'xa' }))];
const ALL = LINES.map((o) => o.label), label = (id) => LINES.find((o) => o.id === id).label;
const SET = LINES.filter((o) => o.recommended && !o.lang).map((o) => o.label), MORE = ['xb', 'xc', 'xd'];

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
const start = (saved = null) => { render(<App saved={saved} />); open(); };
const open = () => fireEvent.click(screen.getByRole('button', { name: /^Bible translation: / }));
const press = (name) => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));
const chip = (name) => within(screen.getByRole('dialog')).getByRole('switch', { name });
const lit = () => screen.getAllByRole('switch').filter((c) => c.getAttribute('aria-checked') === 'true').map((c) => c.textContent);
const codes = () => [...document.querySelectorAll('.select-sheet-option-code')].map((c) => c.textContent);
const row = (id) => [...document.querySelectorAll('.select-sheet-option')].find((r) => r.querySelector('.select-sheet-option-code').textContent === label(id));
const checked = () => screen.getAllByRole('checkbox').filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.querySelector('.select-sheet-option-code').textContent);
const toast = () => { const t = document.getElementById('vot-toast-translations'); return t && t.classList.contains('show') ? t.textContent : ''; };
const close = () => press('Close');

beforeEach(() => {
  globalThis.GARDEN_DEFAULT_TIER = 2;
  globalThis.ReactDOM = ReactDOM;
  modalRegistry._reset();
  vi.stubGlobal('TRANSLATION_OPTIONS', LINES);
  OfflineEditions._reset();
});
afterEach(() => { cleanup(); _resetToasts(); modalRegistry._reset(); tellShown(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('the translations in the list', () => {
  it('a new reader finds the recommended ones, and beside that word how many there are', () => {
    start();
    expect(codes()).toEqual(SET);
    expect(screen.getAllByRole('switch').map((c) => c.textContent)).toEqual(['Recommended', 'All ' + ALL.length]);
    expect(lit()).toEqual(['Recommended']);
  });

  it('where the app has the recommended ones and no more, they are all of them, and only that is said', () => {
    const few = LINES.filter((o) => o.recommended && !o.lang);
    vi.stubGlobal('TRANSLATION_OPTIONS', few);
    start();
    expect([codes(), screen.getAllByRole('switch').map((c) => c.textContent), lit()]).toEqual([SET, ['All ' + few.length], ['All ' + few.length]]);
  });

  it('a reader from before finds all of them, as they were', () => {
    start({ translation: MORE[0] });
    expect(codes()).toEqual(ALL);
    expect(lit()).toEqual(['All ' + ALL.length]);
    expect(row(MORE[0]).getAttribute('aria-checked')).toBe('true');
    close();
    expect([toast(), 'shownTranslations' in settings], 'looking changes nothing').toEqual(['', false]);
  });

  it('one tap takes the recommended set, one tap all of them, and a second tap gives back what was there', () => {
    start({ translation: 'nkjv', shownTranslations: ['nkjv', MORE[0]] });
    expect([codes(), lit()]).toEqual([['NKJV', label(MORE[0])], []]);
    fireEvent.click(chip('Recommended'));
    expect([codes(), lit(), editionCodes().map(label)]).toEqual([SET, ['Recommended'], SET.slice(1)]);
    fireEvent.click(chip('All ' + ALL.length));
    expect([codes(), lit(), settings.shownTranslations]).toEqual([ALL, ['All ' + ALL.length], 'all']);
    fireEvent.click(chip('All ' + ALL.length));
    expect([codes(), lit()]).toEqual([['NKJV', label(MORE[0])], []]);
  });

  it('one that is only an Old Testament goes and comes like any other, and never stands alone', () => {
    const ot = { id: 'xo', label: 'XO', desc: 'An Old Testament — made up', ot: true, recommended: true };
    vi.stubGlobal('TRANSLATION_OPTIONS', [...LINES, ot]);
    start({ translation: 'xo' });
    const row = (code) => [...document.querySelectorAll('.select-sheet-option')].find((r) => r.querySelector('.select-sheet-option-code').textContent === code), tap = (code) => fireEvent.click(row(code));
    press('Edit');
    expect(checked()).toEqual([...ALL, 'XO']);
    for (const code of ALL) tap(code);
    expect([checked(), settings.shownTranslations], 'the one he reads, and a whole one').toEqual([['NKJV', 'XO'], ['nkjv', 'xo']]);
    expect([row('NKJV').getAttribute('aria-disabled'), row('XA').getAttribute('aria-disabled')]).toEqual(['true', null]);
    tap('XA');
    expect(row('NKJV').getAttribute('aria-disabled'), 'with another whole one it may go').toBe(null);
    tap('NKJV');
    expect(settings.shownTranslations).toEqual(['xa', 'xo']);
    press('Done');
    tap('XA');
    open();
    press('Edit');
    tap('XO');
    expect(checked()).toEqual(['XA']);
    tap('XO');
    expect(checked()).toEqual(['XA', 'XO']);
  });

  it('a library that names no translation is read in the NKJV, which stays in the list', () => {
    start({ translation: null, shownTranslations: [MORE[0]] });
    expect(codes()).toEqual(['NKJV', label(MORE[0])]);
  });

  it('the one he reads stays in it, whatever he taps', () => {
    start({ translation: MORE[1] });
    fireEvent.click(chip('Recommended'));
    expect(codes()).toEqual(ALL.filter((c) => SET.includes(c) || c === label(MORE[1])));
    expect(lit()).toEqual(['Recommended']);
    press('Edit');
    expect(row(MORE[1]).getAttribute('aria-disabled')).toBe('true');
    expect(row(MORE[1]).textContent).toContain('Reading now');
    fireEvent.click(row(MORE[1]));
    expect(checked()).toContain(label(MORE[1]));
    press('Done');
    fireEvent.click(row('nkjv'));
    open();
    expect(codes(), 'and when he reads another').toContain(label(MORE[1]));
    expect(lit()).toEqual([]);
  });

  it('Edit puts a check at every translation there is: a tap takes one out or puts it back, and the sheet stays', () => {
    start();
    press('Edit');
    expect(codes()).toEqual(ALL);
    expect(checked()).toEqual(SET);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByRole('group', { name: 'Bible translation' })).toBeTruthy();
    fireEvent.click(row('xa'));
    fireEvent.click(row(MORE[0]));
    const mine = ALL.filter((c) => c === label(MORE[0]) || (SET.includes(c) && c !== 'XA'));
    expect(checked()).toEqual(mine);
    expect(lit()).toEqual([]);
    press('Done');
    expect(codes()).toEqual(mine);
    expect(settings.shownTranslations.map(label)).toEqual(mine);
    expect(screen.getAllByRole('radio')).toHaveLength(mine.length);
  });

  it('the arrows go from check to check as they go from one translation to the next', () => {
    start();
    press('Edit');
    row('nkjv').focus();
    fireEvent.keyDown(row('nkjv'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getAllByRole('checkbox')[1]);
    fireEvent.keyDown(document.activeElement, { key: 'End' });
    expect(document.activeElement).toBe(screen.getAllByRole('checkbox').at(-1));
  });

  it('Back and Escape leave the checks first, then the sheet; the next time it opens on the list', () => {
    start();
    press('Edit');
    row('xa').focus();
    act(() => modalRegistry.peek().dismiss('back'));
    expect(screen.getAllByRole('radio')).toHaveLength(SET.length);
    expect(document.activeElement.textContent, 'and a keyboard and a voice are not left on nothing').toBe('Edit');
    act(() => modalRegistry.peek().dismiss('escape'));
    expect(screen.queryByRole('dialog')).toBeNull();
    open();
    press('Edit');
    close();
    expect(screen.queryByRole('dialog')).toBeNull();
    open();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

describe('what closing it says', () => {
  const after = (saved, ...taps) => {
    start(saved);
    press('Edit');
    for (const id of taps) fireEvent.click(row(id));
    close();
    const said = toast();
    cleanup(); _resetToasts();
    return said;
  };

  it('is what changed, with Undo; nothing when nothing did', () => {
    expect(after({ translation: 'nkjv' }, MORE[0])).toBe(label(MORE[0]) + ' removedUndo');
    expect(after({ translation: 'nkjv' }, MORE[0], MORE[1])).toBe('2 translations removedUndo');
    expect(after(null, MORE[0])).toBe(label(MORE[0]) + ' addedUndo');
    expect(after(null, MORE[0], MORE[1], MORE[2])).toBe('3 translations addedUndo');
    expect(after(null, MORE[0], 'xa')).toBe('Translations changedUndo');
    expect(after(null, MORE[0], MORE[0])).toBe('');
  });

  it('Undo gives back the list as it was when the sheet opened, and leaves the translation he picked meanwhile', () => {
    start({ translation: 'nkjv', shownTranslations: ['nkjv', 'xa', MORE[0]] });
    fireEvent.click(chip('Recommended'));
    fireEvent.click(row('xa'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect([settings.translation, settings.shownTranslations.map(label)]).toEqual(['xa', ['NKJV', 'XA', label(MORE[0])]]);
    expect(toast()).toBe('');
  });

  it('Undo, with the sheet open again under it, is what the sheet shows and goes on from', () => {
    start({ translation: 'nkjv' });
    fireEvent.click(chip('Recommended'));
    close();
    open();
    expect(codes()).toEqual(SET);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect([codes(), lit()]).toEqual([ALL, ['All ' + ALL.length]]);
    press('Edit');
    fireEvent.click(row(MORE[0]));
    expect(settings.shownTranslations.map(label)).toEqual(ALL.filter((c) => c !== label(MORE[0])));
    close();
    expect(toast(), 'and what this visit changed is that one').toBe(label(MORE[0]) + ' removedUndo');
  });

  it('Undo takes back that visit alone: what he puts in before he presses it stays', () => {
    start({ translation: 'nkjv', shownTranslations: ['nkjv', 'xa', MORE[0]] });
    press('Edit');
    fireEvent.click(row(MORE[0]));
    close();
    open();
    press('Edit');
    fireEvent.click(row(MORE[1]));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(settings.shownTranslations.map(label)).toEqual(['NKJV', 'XA', label(MORE[0]), label(MORE[1])]);
  });

  it('Undo for a reader who had all of them is all of them, those to come too', () => {
    start({ translation: 'nkjv' });
    fireEvent.click(chip('Recommended'));
    close();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(settings.shownTranslations).toBe('all');
  });
});

describe('what he put away leaves the phone', () => {
  let tidy;
  beforeEach(() => { vi.useFakeTimers(); tidy = vi.spyOn(OfflineEditions, 'tidy').mockImplementation(async () => { tidied = editionCodes(); }); });
  let tidied;
  const later = (ms) => act(() => { vi.advanceTimersByTime(ms); });

  it('once Undo is over, not before', () => {
    start({ translation: 'nkjv' });
    fireEvent.click(chip('Recommended'));
    close();
    later(4000);
    expect([toast() !== '', tidy.mock.calls.length]).toEqual([true, 0]);
    later(2000);
    expect([toast(), tidy.mock.calls]).toEqual(['', [[]]]);
    expect(tidied.map(label)).toEqual(SET.slice(1));
  });

  it('and never what an Undo gave back', () => {
    start({ translation: 'nkjv' });
    fireEvent.click(chip('Recommended'));
    close();
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Undo' })); });
    later(30000);
    expect(tidy).not.toHaveBeenCalled();
  });

  it('a second change within the first one’s Undo waits for its own', () => {
    start({ translation: 'nkjv' });
    fireEvent.click(chip('Recommended'));
    close();
    later(3000);
    open(); press('Edit'); fireEvent.click(row('xa')); close();
    later(4000);
    expect([toast(), tidy.mock.calls.length]).toEqual(['XA removedUndo', 0]);
    later(2000);
    expect(tidy).toHaveBeenCalledTimes(1);
    expect(tidied.map(label)).toEqual(SET.slice(1).filter((c) => c !== 'XA'));
    act(() => hideToast('vot-toast-translations'));
  });
});
