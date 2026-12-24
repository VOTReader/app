// @ts-nocheck — installs free-var globals (settings-harness)
/* 2026-12-22: getting a new phone. "new phone", "move" and "transfer" found nothing in Settings; a phone with nothing on
   it led with "Back up now"; and the gold answer on the restore sheet there, "Add what is missing", left the reader's
   text size, theme and open tabs on the old phone without a word. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { setupSettingsGlobals, teardownSettingsGlobals, renderSettings } from './settings-harness.jsx';
import { openYourData } from '../../utils/your-data-link.js';

const STORES = ['AnnotationStore', 'BookmarkStore', 'JournalStore', 'NoteStore', 'StateStore'];
const kept = {};
/** The stores as the app has them once they have loaded; `over` puts something in one. */
function phone(over = {}) {
  const empty = { AnnotationStore: {}, BookmarkStore: [], JournalStore: { list: [] }, NoteStore: {}, StateStore: { readItems: {} } };
  for (const n of STORES) {
    const v = over[n] || empty[n];
    globalThis[n] = { ...(globalThis[n] || {}), raw: () => v, get: () => v, isReady: () => true, subscribe: () => () => {}, getVersion: () => 0 };
  }
}
beforeEach(() => { setupSettingsGlobals(); for (const n of STORES) kept[n] = globalThis[n]; localStorage.removeItem('vot-last-export'); });
afterEach(() => { cleanup(); for (const n of STORES) globalThis[n] = kept[n]; teardownSettingsGlobals(); delete window.__votOpenYourData; localStorage.removeItem('vot-last-export'); });

const card = () => document.querySelector('.ws3-backup');
const gold = (el) => [...el.querySelectorAll('.ui-btn.is-primary')].map((b) => b.textContent);
const dataRow = () => document.querySelector('[data-settings-group="data"]');

describe('Your data on a phone with nothing on it', () => {
  it('leads with the restore, once, and Back up now stays beside it', () => {
    phone();
    renderSettings();
    expect(card().querySelector('h2').textContent).toBe('Nothing to back up yet');
    expect(gold(card())).toEqual(['Restore from a backup']);
    expect(within(card()).getByRole('button', { name: 'Back up now' })).toBeTruthy();
    expect(within(dataRow()).getAllByRole('button', { name: /^Restore from a backup/ })).toHaveLength(1);
  });

  it('its row in Settings does not say "Back up" to a reader with nothing to lose', () => {
    phone();
    renderSettings({}, {}, { expandGroups: false });
    expect(dataRow().textContent).toBe('Your dataBackup and restore');
  });

  it('one highlight, and it is the backup that comes first again', () => {
    phone({ AnnotationStore: { 'John 3:16': [{ id: 'a' }] } });
    renderSettings();
    expect(card().querySelector('h2').textContent).toBe('Not backed up from this phone yet');
    expect(gold(card())).toEqual(['Back up now']);
  });
});

describe('Move to a new phone', () => {
  const sheet = () => screen.getByRole('dialog', { name: 'Move to a new phone' });

  it('three steps, each named for its phone; on the old one the button backs up', () => {
    phone({ NoteStore: { n: { body: 'x' } } });
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: /^Move to a new phone/ }));
    expect([...sheet().querySelectorAll('.move-step b')].map((b) => b.textContent)).toEqual(['On the old phone', 'Send the file across', 'On the new phone']);
    expect(gold(sheet())).toEqual(['Back up now']);
    expect(within(sheet()).queryByRole('button', { name: 'Restore from a backup' })).toBeNull();
  });

  it('where the browser can hand the file to his email or Drive, the old phone has one step, and the card has the button too', () => {
    navigator.share = () => Promise.resolve();
    navigator.canShare = () => true;
    try {
      phone({ NoteStore: { n: { body: 'x' } } });
      renderSettings();
      expect(within(card()).getByRole('button', { name: 'Send a copy' })).toBeTruthy();
      expect(gold(card())).toEqual(['Back up now']);
      fireEvent.click(screen.getByRole('button', { name: /^Move to a new phone/ }));
      expect([...sheet().querySelectorAll('.move-step b')].map((b) => b.textContent)).toEqual(['On this phone', 'On the new phone']);
      expect(gold(sheet())).toEqual(['Send a copy']);
    } finally { delete navigator.share; delete navigator.canShare; }
  });

  it('a backup made today is said, and its button steps back', () => {
    phone({ NoteStore: { n: { body: 'x' } } });
    localStorage.setItem('vot-last-export', String(Date.now()));
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: /^Move to a new phone/ }));
    expect(sheet().textContent).toContain('Backed up today');
    expect(gold(sheet())).toEqual([]);
  });

  it('on the new phone, reached from the welcome page, its button restores', () => {
    phone();
    renderSettings({}, {}, { expandGroups: false });
    act(() => { openYourData('move'); });
    expect(gold(sheet())).toEqual(['Restore from a backup']);
    expect([...sheet().querySelectorAll('.move-step b')].map((b) => b.textContent)).toEqual(['On the old phone', 'On this phone']);
    expect(sheet().querySelector('.move-step p').textContent).toBe('In Settings, under Your data, tap “Move to a new phone”.');   // that row, by its name
  });

  it('closed without a file it leads back, to where the welcome page would have gone; from its own row it only closes (12-23)', () => {
    phone();
    const onBack = vi.fn();
    renderSettings({}, { onBack }, { expandGroups: false });
    act(() => { openYourData('move'); });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Move to a new phone' })).toBeNull();
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /^Move to a new phone/ }));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('picking the file keeps him in Your data: that is where the restore answers (12-23)', () => {
    phone();
    const onBack = vi.fn();
    renderSettings({}, { onBack }, { expandGroups: false });
    act(() => { openYourData('move'); });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Restore from a backup' }));
    expect(screen.queryByRole('dialog', { name: 'Move to a new phone' })).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('the plain way to Your data opens no sheet', () => {
    renderSettings({}, {}, { expandGroups: false });
    act(() => { openYourData(); });
    expect(dataRow().classList.contains('open')).toBe(true);
    expect(screen.queryByRole('dialog', { name: 'Move to a new phone' })).toBeNull();
  });
});
