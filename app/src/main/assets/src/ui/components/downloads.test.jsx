// @ts-nocheck -- a small store stands in for the phone's downloads
/* Recordings on the phone: his ticks bring only what he chose and take away only what he gave up, each when he has said so. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { DownloadChooser } from './DownloadChooser.jsx';
import { downloadWhenOnline } from './OfflineAudioControls.jsx';
import { AudioOfflineScreen } from '../screens/AudioOfflineScreen.jsx';
import { _resetToasts } from '../../utils/toast.js';
import { tap, controls } from '../test-utils.js';

const GO = /^(download|apply|remove)( now| and.*| \d.*|$)/i, ONE = /^volume one/i, TWO = /^volume two/i, WAIT = /^wait for/i, NOW = /^download now.*/i, EVERYTHING = /^remove( everything)?$/i, UNDO = /^undo$/i, UNDO_IS_OVER = 6000;
const LETTERS = { one: [{ id: 'warning', title: 'A Word of Warning' }, { id: 'christmas', title: 'Christmas' }], two: [{ id: 'hope', title: 'Hope' }] };
const PARTS = { christmas: ['christmas-1', 'christmas-2'] };
const url = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
const tracks = (volKey, { id }) => (volKey in LETTERS ? (PARTS[id] || [id]).map((x) => ({ url: url(x), key: volKey + ':' + id })) : []);
const G = {
  COLLECTIONS: [{ volKey: 'one', label: 'Volume One', cardId: 'one' }, { volKey: 'two', label: 'Volume Two', cardId: 'two' }],
  colPreface: () => null, colLetterArr: (c) => LETTERS[c.volKey], ScreenLayout: ({ children }) => <div>{children}</div>, LibraryNav: () => null,
  AudioPlayer: { playbackTracks: tracks, renditionsFor: () => [], subscribe: () => () => {}, getVersion: () => 0, getState: () => ({ status: 'idle', queue: [], qi: 0 }) },
};
let phone, network;

function store() {
  const subs = new Set(), saved = new Map(); let v = 0;
  const done = (x) => { v += 1; subs.forEach((f) => f()); return x; };
  return phone = {
    saved, asked: [], size: 5e6, free: 5e9,
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); }, getVersion: () => v, available: () => true, refresh() {}, requestSizes() {}, progressOf: () => null, failureOf: () => null,
    statusOf: (u) => (saved.has(u) ? 'saved' : phone.asked.some((i) => i.url === u) ? 'queued' : 'none'), isSaved: (u) => saved.has(u), sizeOf: () => phone.size,
    items: () => [...saved.values()], totalBytes: () => saved.size * phone.size, freeBytes: () => phone.free, freeToTell: () => phone.free,
    download: (items) => { phone.asked.push(...items); return done(true); }, remove: (urls) => { urls.forEach((u) => saved.delete(u)); done(); }, removeAll: () => { saved.clear(); done(); }, cancel() {},
  };
}
const keep = (id, key, more) => phone.saved.set(url(id), { url: url(id), key, title: id, bytes: phone.size, savedAt: phone.saved.size + 1, ...more });
const name = (u) => u.slice(url('').length - 4, -4), asked = () => phone.asked.map((i) => name(i.url)), kept = () => [...phone.saved.keys()].map(name);

beforeEach(() => {
  vi.useFakeTimers(); localStorage.clear(); modalRegistry._reset(); _resetToasts();
  network = { type: 'wifi', addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(navigator, 'connection', { configurable: true, value: network });
  Object.assign(globalThis, G, { OfflineAudio: store() });
});
afterEach(() => { cleanup(); _resetToasts(); vi.useRealTimers(); modalRegistry._reset(); delete navigator.connection; for (const k of [...Object.keys(G), 'OfflineAudio', 'NetStatus']) delete globalThis[k]; });

describe('choosing', () => {
  const choose = () => render(<DownloadChooser off={phone} />);

  it('brings what he ticked and has not, parts and all, once he has said so', () => {
    keep('warning', 'one:warning');
    choose();
    tap(ONE); tap(GO);
    expect(asked()).toEqual([]);
    tap(GO);
    expect([asked(), kept()]).toEqual([['christmas-1', 'christmas-2'], ['warning']]);
  });

  it('takes off the phone what he unticked, once he has said so, and brings the rest with it', () => {
    keep('hope', 'two:hope');
    choose();
    tap(TWO); tap(ONE); tap(GO);
    expect([asked(), kept()]).toEqual([[], ['hope']]);
    tap(GO);
    expect([asked(), kept()]).toEqual([['warning', 'christmas-1', 'christmas-2'], []]);
  });

  it('begins nothing there is no room for', () => {
    phone.free = 1e6;
    choose();
    tap(ONE); tap(GO);
    tap(GO);
    expect(asked()).toEqual([]);
  });

  it.each([['waits for Wi-Fi when he says so', WAIT, [true]], ['goes at once when he says so', NOW, [undefined]]])('a big one on mobile data %s', (_what, answer, wifi) => {
    network.type = 'cellular'; phone.size = 150e6;
    choose();
    tap(TWO); tap(GO);
    expect(asked()).toEqual([]);
    tap(answer);
    expect([asked(), phone.asked.map((i) => i.wifi)]).toEqual([['hope'], wifi]);
  });
});

it('one asked for with no signal comes when the signal does, and once', () => {
  let offline = true; const heard = new Set();
  globalThis.NetStatus = { isOffline: () => offline, subscribe: (f) => { heard.add(f); return () => heard.delete(f); }, getVersion: () => 0 };
  act(() => { downloadWhenOnline(phone, [{ url: url('hope'), key: 'two:hope', title: 'Hope' }]); });
  expect(asked()).toEqual([]);
  offline = false;
  for (let i = 0; i < 2; i++) act(() => { [...heard].forEach((f) => f()); });
  expect(asked()).toEqual(['hope']);
});

describe('what is on the phone', () => {
  const open = () => { render(<AudioOfflineScreen onBack={() => {}} />); for (const set of [ONE, TWO]) if (controls(set).length) tap(set); };
  const later = (ms) => act(() => { vi.advanceTimersByTime(ms); });

  it('a letter taken off goes with all its parts, when there is no Undo any more', () => {
    keep('christmas-1', 'one:christmas'); keep('christmas-2', 'one:christmas'); keep('hope', 'two:hope');
    open();
    tap(/^remove christmas/i); later(1000);
    expect(kept()).toHaveLength(3);
    tap(UNDO); later(UNDO_IS_OVER);
    expect(kept()).toHaveLength(3);
    tap(/^remove christmas/i); later(UNDO_IS_OVER);
    expect(kept()).toEqual(['hope']);
  });

  it('one reading of a letter taken off leaves the other', () => {
    globalThis.AudioPlayer = { ...G.AudioPlayer, renditionsFor: (k, { id }) => (id === 'christmas' ? [{ reader: 'B', tracks: [{ url: url('christmas-1') }] }, { reader: 'T', tracks: [{ url: url('christmas-t') }] }] : []) };
    keep('christmas-1', 'one:christmas'); keep('christmas-t', 'one:christmas');
    open();
    tap(/^remove christmas.*timothy/i); later(UNDO_IS_OVER);
    expect(kept()).toEqual(['christmas-1']);
  });

  it('all of it goes only when he has said so twice', () => {
    keep('warning', 'one:warning'); keep('hope', 'two:hope');
    open();
    tap(EVERYTHING);
    expect(kept()).toHaveLength(2);
    tap(EVERYTHING); later(UNDO_IS_OVER);
    expect(kept()).toEqual([]);
  });
});
