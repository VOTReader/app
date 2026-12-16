// @ts-nocheck -- hand-made offline stores
/* listen side job, item 2 (Corbin 2026-12-15, "merge listening screens that genuinely need it"): a collection's
   Download opened "Download <Volume>", the Downloads chooser opened "Download these?" / "Remove these?" / "Download
   and remove?", and off Wi-Fi a second sheet ("Download 150 MB on mobile data?") stacked after the chooser's. One
   confirm sheet now serves both doors: what is added or removed, the size, the room left after, the voice row; off
   Wi-Fi the same sheet says so and its buttons become Wait for Wi-Fi and Download now. No second sheet. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const SIZE = { n: 1e6 };
const store = {
  statusOf: () => 'none',
  sizeOf: () => SIZE.n,
  progressOf: () => null,
  freeBytes: () => 5e9,
  refresh: () => {},
  requestSizes: () => {},
  runsClosed: () => false,
  download: vi.fn(() => true),
};
vi.mock('./OfflineAudioControls.jsx', async (orig) => ({ ...(await orig()), useOfflineAudio: () => store, useOnline: () => true }));
const { CollectionDownload } = await import('./CollectionDownload.jsx');
const { DownloadChooser } = await import('./DownloadChooser.jsx');

const U = (id) => 'https://example.test/' + id + '.mp3';
const cellular = () => Object.defineProperty(window.navigator, 'connection', { configurable: true, value: { type: 'cellular', addEventListener: vi.fn(), removeEventListener: vi.fn() } });
const confirmSheet = () => document.querySelector('.dl-confirm-sheet');

afterEach(() => { cleanup(); SIZE.n = 1e6; store.download.mockClear(); delete window.navigator.connection; });

describe('the collection door', () => {
  const unitsFor = (voice) => ['a', 'b'].map((id) => ({ name: id, tracks: [{ url: (voice || 'B') + '-' + id + '.mp3', key: 'v:' + id }] }));
  const open = () => {
    render(<CollectionDownload label="Volume One" unitsFor={unitsFor} readers={['B', 'T']} onOpenDownloads={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Download Volume One' }));
  };

  it('opens the one confirm sheet: what is added, its size, the room left after, the voice row and Open Downloads', () => {
    open();
    const sheet = confirmSheet();
    expect(sheet).toBeTruthy();
    expect(sheet.textContent).toMatch(/Download Volume One/);
    expect(sheet.querySelector('.dl-sheet-row').textContent).toBe('Volume One2 recordings · 2 MB');
    expect(sheet.textContent).toMatch(/left after/);
    expect(within(sheet).getByRole('button', { name: /^Voice/ })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: /Open Downloads/ })).toBeTruthy();
  });

  it('off Wi-Fi, over 100 MB, the same sheet says so; Wait for Wi-Fi holds it as Wi-Fi-only', () => {
    cellular();
    SIZE.n = 60e6;
    open();
    const sheet = confirmSheet();
    expect(sheet.textContent).toMatch(/not on Wi-Fi/);
    expect(within(sheet).getByRole('button', { name: 'Wait for Wi-Fi' }).className).toMatch(/\bis-primary\b/);
    expect(within(sheet).getByRole('button', { name: 'Download now · 120 MB' })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Wait for Wi-Fi' }));
    expect(screen.queryAllByRole('dialog')).toHaveLength(0);
    expect(store.download).toHaveBeenCalledWith([
      { url: 'B-a.mp3', key: 'v:a', title: 'a', wifi: true },
      { url: 'B-b.mp3', key: 'v:b', title: 'b', wifi: true },
    ]);
  });
});

describe('the Downloads door', () => {
  let off;
  beforeEach(() => {
    const saved = new Map();
    off = {
      statusOf: (u) => (saved.has(u) ? 'saved' : 'none'), sizeOf: () => 150e6, freeBytes: () => 5e9,
      download: vi.fn(() => true), remove: vi.fn(), cancel: vi.fn(), saved,
    };
    globalThis.COLLECTIONS = [{ volKey: 'v2', label: 'Volume Two', cardId: 'v2' }];
    globalThis.colPreface = () => null;
    globalThis.colLetterArr = () => [{ id: 'one', title: 'Letter One' }];
    globalThis.AudioPlayer = {
      playbackTracks: (volKey, item) => [{ url: U(volKey + '-' + item.id), key: volKey + ':' + item.id }],
      renditionsFor: (volKey, item) => [{ reader: 'B', tracks: [{ url: U(volKey + '-' + item.id), key: volKey + ':' + item.id, readerCode: 'B' }] }],
    };
    globalThis.BIBLE_AUDIO_EDITIONS = {};
    globalThis.BIBLE_AUDIO_BOOKS = [];
  });
  afterEach(() => { for (const k of ['COLLECTIONS', 'colPreface', 'colLetterArr', 'AudioPlayer', 'BIBLE_AUDIO_EDITIONS', 'BIBLE_AUDIO_BOOKS']) delete globalThis[k]; });
  const apply = (container) => {
    fireEvent.click(within(container).getByRole('checkbox', { name: 'Volume Two' }));
    fireEvent.click(within(container.querySelector('.dl-footer')).getByRole('button'));
  };

  it('opens the same confirm sheet, with the voice row for the letters it adds', () => {
    const { container } = render(<DownloadChooser off={off} />);
    apply(container);
    const sheet = confirmSheet();
    expect(sheet).toBeTruthy();
    expect(sheet.textContent).toMatch(/Download these\?/);
    expect(sheet.textContent).toMatch(/left after/);
    expect(within(sheet).getByRole('button', { name: /^Voice/ })).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: /Open Downloads/ })).toBeNull();
  });

  it('off Wi-Fi the first sheet already asks: no second sheet stacks after it', () => {
    cellular();
    const { container } = render(<DownloadChooser off={off} />);
    apply(container);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    const sheet = confirmSheet();
    expect(sheet.textContent).toMatch(/not on Wi-Fi/);
    expect(document.getElementById('dl-mobile-sheet')).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Download now · 150 MB' }));
    expect(off.download).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByRole('dialog')).toHaveLength(0);
  });

  // listen 5b: the voice row in this sheet is not decoration. Picking another voice there changes the files the
  // Apply downloads, and the size the sheet and its button show follows the voice picked.
  it('picking another voice in the sheet changes what downloads and the size it shows', () => {
    off.sizeOf = (u) => (/-T\.mp3$/.test(u) ? 40e6 : 150e6);
    globalThis.AudioPlayer.renditionsFor = (volKey, item) => ['B', 'T'].map((r) => (
      { reader: r, tracks: [{ url: U(volKey + '-' + item.id + (r === 'T' ? '-T' : '')), key: volKey + ':' + item.id, readerCode: r }] }));
    const { container } = render(<DownloadChooser off={off} />);
    apply(container);
    expect(within(confirmSheet()).getByRole('button', { name: 'Download 150 MB' })).toBeTruthy();
    fireEvent.click(within(confirmSheet()).getByRole('button', { name: /^Voice/ }));
    fireEvent.click(within(document.querySelector('.voice-pick-sheet')).getByText('Read by Timothy'));
    const sheet = confirmSheet();
    expect(within(sheet).getByRole('button', { name: /^Voice/ }).textContent).toMatch(/Read by Timothy/);
    expect(sheet.querySelector('.dl-sheet-row').textContent).toMatch(/40 MB/);
    expect(sheet.textContent).toMatch(/Downloads 40 MB/);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Download 40 MB' }));
    expect(off.download).toHaveBeenCalledTimes(1);
    expect(off.download.mock.calls[0][0].map((i) => i.url)).toEqual([U('v2-one-T')]);
  });
});
