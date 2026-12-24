/* update-hold (ds2): the app-update reload waits while a note, a voice memo or a backup is open. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { holdUpdateReload, updateHolds, remountHolds, whenUpdateUnheld, _resetForTests, readerIsTyping, TYPING_IDLE_MS, TYPING_RECHECK_MS, UPDATE_PAUSE_MS } from './update-hold.js';

beforeEach(() => _resetForTests());

describe('the update hold', () => {
  it('names what holds it, and runs the waiters only when the LAST hold lets go', () => {
    const fn = vi.fn();
    whenUpdateUnheld(fn);
    expect(fn).toHaveBeenCalledTimes(1);              // nothing held: at once
    const releaseNote = holdUpdateReload('note');
    const releaseMemo = holdUpdateReload('recording');
    expect(updateHolds()).toEqual(['note', 'recording']);
    whenUpdateUnheld(fn);
    releaseNote();
    expect(fn).toHaveBeenCalledTimes(1);
    releaseNote();                                    // twice is harmless: it does not free the memo's hold
    expect(updateHolds()).toEqual(['recording']);
    releaseMemo();
    expect(fn).toHaveBeenCalledTimes(2);
    expect(updateHolds()).toEqual([]);
    releaseMemo();
    expect(fn).toHaveBeenCalledTimes(2);              // a waiter runs once
  });

  // id-datasafe 80: the journal editor holds the late-load remount, never the update reload.
  it('a remountOnly hold stops the remount but not the reload', () => {
    const fn = vi.fn();
    const releaseJournal = holdUpdateReload('journal', { remountOnly: true });
    expect(updateHolds()).toEqual([]);
    expect(remountHolds()).toEqual(['journal']);
    whenUpdateUnheld(fn);
    expect(fn).toHaveBeenCalledTimes(1);              // the reload is not held by it
    const releaseNote = holdUpdateReload('note');
    expect(remountHolds()).toEqual(['journal', 'note']);
    whenUpdateUnheld(fn);
    releaseJournal();
    expect(fn).toHaveBeenCalledTimes(1);              // the note still holds the reload
    releaseNote();
    expect(fn).toHaveBeenCalledTimes(2);
    expect(remountHolds()).toEqual([]);
  });

  it('a waiter that throws does not stop the next', () => {
    const release = holdUpdateReload('backup');
    const after = vi.fn();
    whenUpdateUnheld(() => { throw new Error('x'); });
    whenUpdateUnheld(after);
    release();
    expect(after).toHaveBeenCalledTimes(1);
  });
});

// 2026-12-23: an update reloaded the page between two words of a journal entry, and dropped a name typed in a sheet.
describe('the keys hold it too', () => {
  beforeEach(() => { vi.useFakeTimers(); document.body.innerHTML = '<textarea id="page"></textarea><input type="checkbox" id="box"><div role="dialog"><input id="name"></div>'; });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });
  const type = (id, value) => {
    const el = /** @type {any} */ (document.getElementById(id));
    el.focus(); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true }));
    return el;
  };

  // Corbin 11-20: a reader in the middle of something does not make an update wait. So never between two letters, and
  // no longer than the first short pause, though the field keeps the focus.
  it('on a page: until the field is left, or the first short pause', () => {
    const fn = vi.fn();
    const el = type('page', 'a word');
    expect(updateHolds()).toEqual(['typing']);
    whenUpdateUnheld(fn);
    vi.advanceTimersByTime(UPDATE_PAUSE_MS - 2000);
    type('page', 'a word more');
    vi.advanceTimersByTime(UPDATE_PAUSE_MS - 2000);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000 + TYPING_RECHECK_MS);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(updateHolds()).toEqual([]);
    expect(readerIsTyping(), 'the late-load remount waits longer').toBe(true);
    vi.advanceTimersByTime(TYPING_IDLE_MS);
    expect(readerIsTyping()).toBe(false);
    type('page', 'again');
    whenUpdateUnheld(fn);
    el.blur();
    vi.advanceTimersByTime(TYPING_RECHECK_MS);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('in a sheet: as long as there are words in its field, the phone\'s Done or not; a box ticked holds nothing', () => {
    const el = type('name', 'My noteb');
    vi.advanceTimersByTime(TYPING_IDLE_MS * 10);
    expect(updateHolds()).toEqual(['typing']);
    el.blur();
    expect(updateHolds(), 'the keyboard is down, the name is not saved').toEqual(['typing']);
    el.value = '';
    expect(updateHolds(), 'nothing in it to lose').toEqual([]);
    el.value = 'My notebook';
    el.closest('div').remove();
    expect(updateHolds()).toEqual([]);
    type('box', 'on');
    expect(updateHolds()).toEqual([]);
  });
});
