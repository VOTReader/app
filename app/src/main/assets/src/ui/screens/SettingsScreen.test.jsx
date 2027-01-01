// @ts-nocheck -- the screen's helpers on the classic globals
/* Settings: a switch sets its own setting, and nothing is replaced, cleared or deleted before he has said so. What a backup
   holds and how it comes back: utils/backup*.test.js and the restore walk. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { SettingsScreen } from './SettingsScreen.jsx';
import { SettingsRow } from '../components/SettingsRow.jsx';
import { SelectField } from '../components/SelectField.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { FontPickerRow } from '../components/FontPickerRow.jsx';
import { clampEndDwell } from '../components/ReadingChromeProvider.jsx';
import { clampLpm } from '../../hooks/use-autoscroll.js';
import { useSettings } from '../../hooks/use-settings.js';
import { createBackupFlow } from '../../utils/backup-flow.js';
import { leaveAddress } from '../../utils/opening.js';
import { downloadedAudioSummary, clearDownloadedAudio } from '../../utils/downloaded-audio.js';
import { READING_FONTS, readingFontById } from '../../utils/reading-fonts.js';
import { AUDIO_PLAYBACK_RATES, AUDIO_READERS, BIBLE_AUDIO_EDITIONS, bibleAudioOffered } from '../../utils/audio-track.js';
import { tap, controls, back, write, settle } from '../test-utils.js';

vi.mock('../../utils/backup-flow.js', async (real) => ({ ...(await real()), createBackupFlow: vi.fn() }));
vi.mock('../../utils/opening.js', async (real) => ({ ...(await real()), leaveAddress: vi.fn() }));
vi.mock('../../utils/downloaded-audio.js', async (real) => ({ ...(await real()), downloadedAudioSummary: vi.fn(), clearDownloadedAudio: vi.fn() }));

const MERGE = /add what is missing/i, REPLACE = /^replace/i, CANCEL = /^cancel$/i;
const WIPE = /^delete all my data/i, WIPE_IT = /^delete everything/i, FIRST = /back up first/i, YES = /^yes/i;
const nothing = { subscribe: () => () => {}, getVersion: () => 0, all: () => ({}), count: () => 0, get: () => null, getState: () => 'loaded' };
const G = {
  ReactDOM, SettingsRow, SelectField, ConfirmStrip, FontPickerRow, clampLpm, clampEndDwell, READING_FONTS, readingFontById, AUDIO_PLAYBACK_RATES, AUDIO_READERS, BIBLE_AUDIO_EDITIONS, bibleAudioOffered,
  ScreenLayout: ({ children }) => children, useStorageInfo: () => ({ status: 'ready', persisted: true }), formatBytes: String, showToast() {},
  measureUserData: async () => ({ total: 0, structured: 0, media: 0, mediaCount: 0 }), recordUserDataSample: async () => [], StorageHealth: { getPlatform: () => 'other' },
  buildProgressGroups: () => [{ id: 'gospels', label: 'Gospels', genres: [{ label: 'All', books: [{ id: 'john', label: 'John', total: 21 }, { id: 'mark', label: 'Mark', total: 16 }] }] }], countReadFor: (items, id) => Object.keys(items).filter((k) => k.startsWith('v1:' + id + ':')).length, READ_VERSION_ID: 'v1',
  TRANSLATION_OPTIONS: [{ id: 'nkjv', label: 'NKJV', desc: 'New King James Version' }, { id: 'kjv', label: 'KJV', desc: 'King James Version' }], ARROW_LAYOUT_OPTIONS: [{ id: 'split', label: 'Split' }], GARDEN_TIERS: [{ id: 'balanced', label: 'Balanced' }], GARDEN_DEFAULT_TIER: 'balanced', AudioLibraryStore: { ...nothing, saved: () => [] },
  PlatformBridge: { isAndroid: false, getCrashLog: () => '[]' },
};
const on = vi.fn();
/** Settings at these groups, over the app's own settings as a new reader has them. */
function Screen({ groups, readItems = {} }) {
  const { settings, toggleSetting, updateSetting } = useSettings({ savedSettings: null, theme: 'dark' });
  Screen.settings = settings;
  return <SettingsScreen initialGroups={groups} settings={settings} onToggle={toggleSetting} onSetting={updateSetting} theme="dark" readItems={readItems} historyCount={0} onBack={() => {}} onClearBook={(id) => on('cleared', id)} onClearAll={() => on('cleared all')} />;
}
const show = (groups, readItems) => render(<Screen groups={groups} readItems={readItems} />);
let ctx, flow;

beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); modalRegistry._reset(); Object.assign(globalThis, G);
  flow = { exportPersonalData: vi.fn(async () => true), importPersonalData: vi.fn(), sendPersonalData: vi.fn(), verifyBackupFile: vi.fn(), clearAllPersonalData: vi.fn() };
  const run = async (job) => { ctx.setBusy(true); try { await job(); } finally { ctx.setBusy(false); } };
  createBackupFlow.mockImplementation((c) => { ctx = c; return { ...flow, _runBackupOperation: run, _runLockedBackupOperation: run }; });
});
afterEach(() => { cleanup(); for (const k of Object.keys(G)) delete globalThis[k]; });

it('every switch, list and slider sets its own setting at the first tap, and no other', () => {
  const name = (el) => el.getAttribute('aria-label') || el.closest('label')?.textContent, all = (sel) => [...document.querySelectorAll(sel)], set = [];
  const press = (el, what) => {
    const n = name(el), was = Screen.settings;
    what();
    const changed = Object.keys({ ...was, ...Screen.settings }).filter((k) => !['touched', 'bibleBefore'].includes(k) && !Object.is(was[k], Screen.settings[k]));
    expect([n, changed]).toEqual([n, [expect.any(String)]]);
    set.push(changed[0]);
  };
  for (const group of ['appearance', 'reading', 'listening', 'autoscroll', 'features', 'share', 'garden', 'progress']) {
    const at = show([group]);
    for (const el of all('input[type="range"]')) press(el, () => { fireEvent.change(el, { target: { value: el.max } }); fireEvent.pointerUp(el); });
    for (const el of all('[aria-haspopup="dialog"]')) {
      fireEvent.click(el);
      const other = document.querySelector('[role="dialog"] [role="radio"][aria-checked="false"]');
      if (other) press(el, () => fireEvent.click(other)); else back();
    }
    for (const n of all('[role="switch"]').map(name).reverse()) {   // from the foot up: one turned off can take those under it away
      const el = all('[role="switch"]').find((x) => name(x) === n);
      press(el, () => fireEvent.click(el));
    }
    at.unmount();
  }
  expect(set.length).toBeGreaterThan(30);
  expect(new Set(set).size).toBe(set.length);
});

it('each page of Settings is found by its own name, and Back from it brings the typed words again', () => {
  show();
  const field = () => document.querySelector('#settings-find-input');
  for (const [name, id] of [['Appearance', 'appearance'], ['Listening', 'listening'], ['Auto-scroll', 'autoscroll'], ['Sharing', 'share'], ['Your data', 'data']]) {
    fireEvent.change(field(), { target: { value: name.toLowerCase() } });
    const row = [...document.querySelectorAll('button.ws2-nav')].find((b) => b.querySelector('.settings-row-label').textContent === name);
    fireEvent.click(row);
    expect([name, document.querySelector('.settings-section.is-screen').dataset.settingsGroup, field()]).toEqual([name, id, null]);
    act(() => { window.__screenBack(); });
    expect(field().value).toBe(name.toLowerCase());
  }
});

describe('a backup picked to restore', () => {
  const ask = async (details) => { const at = show(['data']), said = vi.fn(); act(() => { ctx.confirmImport('', details).then(said); }); await settle(); return { at, said }; };

  it.each([
    ['added to what is here', [MERGE], 'merge'],
    ['put in its place, once he has said so twice', [REPLACE, REPLACE], true],
    ['not wanted', [CANCEL], false],
  ])('%s', async (_what, taps, answer) => {
    const { said } = await ask({ here: { nothingMade: false } });
    for (const words of taps) { expect(said).not.toHaveBeenCalled(); tap(words); await settle(); }
    expect(said.mock.calls).toEqual([[answer]]);
  });

  it.each([['the phone’s Back', () => back()], ['another screen', (at) => at.unmount()]])('the question left by %s: nothing is restored', async (_how, leave) => {
    const { at, said } = await ask({ here: { nothingMade: false } });
    leave(at); await settle();
    expect(said.mock.calls).toEqual([[false]]);
  });

  it('on a phone with nothing of his own there is one answer, the whole backup; of a file that holds one session only, it can only be added', async () => {
    const { at, said } = await ask({ here: { nothingMade: true } });
    expect(controls(MERGE).concat(controls(REPLACE))).toEqual([]);
    tap(/^restore$/i); await settle();
    expect(said).toHaveBeenCalledWith(true);
    at.unmount();
    await ask({ sessionOnly: true, here: { nothingMade: false } });
    expect([controls(MERGE).length, controls(REPLACE).length]).toEqual([1, 0]);
  });
});

describe('Delete all my data', () => {
  const typed = () => { tap(WIPE); write('delete'); };

  it('deletes nothing before the word is typed, nor when he leaves', async () => {
    show(['data']); tap(WIPE); tap(WIPE_IT); fireEvent.keyDown(document.activeElement, { key: 'Enter' });
    write('delet'); tap(WIPE_IT); write('delete'); tap(CANCEL); tap(WIPE); tap(WIPE_IT); write('delete'); back(); await settle();
    expect(flow.clearAllPersonalData).not.toHaveBeenCalled();
    typed(); tap(WIPE_IT); await settle();
    expect(flow.clearAllPersonalData.mock.calls).toEqual([[{}]]);
  });

  it('takes the downloaded audio too, or leaves it, as the switch says', async () => {
    downloadedAudioSummary.mockReturnValue({ recordings: 3, recordingBytes: 5e6, songs: 0, songBytes: 0, webSongs: 0 });
    show(['data']); typed(); tap(WIPE_IT); await settle();
    typed(); fireEvent.click([...document.querySelectorAll('[role="dialog"] [role="switch"]')].pop()); tap(WIPE_IT); await settle();
    expect(flow.clearAllPersonalData.mock.calls).toEqual([[{ removeAudio: clearDownloadedAudio }], [{}]]);
  });

  it('waits for the backup he asked for first', async () => {
    let saved; flow.exportPersonalData.mockReturnValue(new Promise((r) => { saved = r; }));
    show(['data']); typed(); tap(FIRST); tap(WIPE_IT); fireEvent.keyDown(document.querySelector('[role="dialog"] input'), { key: 'Enter' }); await settle();
    expect(flow.clearAllPersonalData).not.toHaveBeenCalled();
    saved(true); await settle(); tap(WIPE_IT); await settle();
    expect(flow.clearAllPersonalData).toHaveBeenCalledTimes(1);
  });
});

it('a library replaced or deleted, and Settings left before the app begins again: it begins again at once, once', () => {
  show(['data']).unmount();
  expect(leaveAddress).not.toHaveBeenCalled();
  const at = show(['data']);
  ctx.reloadPendingRef.current = true; at.unmount();
  expect(leaveAddress).toHaveBeenCalledTimes(1);   // what the app does as it loads itself again; the load itself cannot be watched here
});

it('read marks are cleared for the book he says, or all of them, and only once he has said yes', async () => {
  show(['progress'], { 'v1:john:1': 1, 'v1:mark:2': 1 });
  tap(/^gospels/i); tap(/clear john/i);
  expect(on).not.toHaveBeenCalled();
  tap(YES);
  expect(on.mock.calls).toEqual([['cleared', 'john']]);
  tap(/clear all/i); tap(YES);
  expect(on).toHaveBeenLastCalledWith('cleared all');
});
