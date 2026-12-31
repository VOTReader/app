// @ts-nocheck -- hand-made offline stores
/* listen side job, item 2 (Corbin 2026-12-15, "merge listening screens that genuinely need it"): a collection's
   Download opened "Download <Volume>", the Downloads chooser opened "Download these?" / "Remove these?" / "Download
   and remove?", and off Wi-Fi a second sheet ("Download 150 MB on mobile data?") stacked after the chooser's. One
   confirm sheet now serves both doors: what is added or removed, the size, the room left after, the voice row; off
   Wi-Fi the same sheet says so and its buttons become Wait for Wi-Fi and Download now. No second sheet. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const SIZE = { n: 1e6 };
const store = {
  statusOf: () => 'none',
  sizeOf: () => SIZE.n,
  progressOf: () => null,
  freeBytes: () => 5e9, freeToTell: () => 5e9,
  refresh: () => {},
  requestSizes: () => {},
  runsClosed: () => false,
  download: vi.fn(() => true),
};
vi.mock('./OfflineAudioControls.jsx', async (orig) => ({ ...(await orig()), useOfflineAudio: () => store, useOnline: () => true }));
const { CollectionDownload } = await import('./CollectionDownload.jsx');
const { DownloadChooser } = await import('./DownloadChooser.jsx');
const { DownloadConfirmSheet } = await import('./DownloadConfirm.jsx');
const CSS = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'app.css'), 'utf8');
/** the declarations of the rule whose selector list names `sel` exactly (the last such rule wins, as in the cascade) */
const cssRule = (sel) => {
  let body = null;
  for (const m of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((x) => x.trim()).includes(sel)) body = m[2];
  }
  return body;
};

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

  it('opens the one confirm sheet: what is added, its size, the room left after, the voice row and Choose in Downloads', () => {
    open();
    const sheet = confirmSheet();
    expect(sheet).toBeTruthy();
    expect(sheet.textContent).toMatch(/Download Volume One/);
    expect(sheet.querySelector('.dl-sheet-row').textContent).toBe('Volume One2 recordings · 2 MB');
    expect(sheet.textContent).toMatch(/left after/);
    expect(within(sheet).getByRole('button', { name: /^Voice/ })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: /Choose in Downloads/ })).toBeTruthy();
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
      statusOf: (u) => (saved.has(u) ? 'saved' : 'none'), sizeOf: () => 150e6, freeBytes: () => 5e9, freeToTell: () => 5e9,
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
    expect(within(sheet).queryByRole('button', { name: /Choose in Downloads/ })).toBeNull();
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
    expect(sheet.querySelector('.dl-sheet-summary').textContent).toMatch(/left after$/);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Download 40 MB' }));
    expect(off.download).toHaveBeenCalledTimes(1);
    expect(off.download.mock.calls[0][0].map((i) => i.url)).toEqual([U('v2-one-T')]);
  });
});

/* Picture review of the merged sheet (2026-12-15, review dark-3..5): at text 1.8 the sheet ran past the screen and its
   main button was off the bottom; it lost the header x both old sheets had (off Wi-Fi it had no Cancel either);
   "Download now · 238 MB" wrapped in a half-width button; the one-collection door said the size three times under a
   lone ADD. */
describe('the confirm sheet fits and has a way out', () => {
  const base = { open: true, onClose: () => {}, title: 'Download Volume Two', onApply: () => {}, free: 11e9 };
  const one = [{ id: 'v2', label: 'Volume Two', line: '29 recordings · 238 MB' }];

  it('pins its buttons at the sheet foot while what is above them scrolls', () => {
    render(<DownloadConfirmSheet {...base} add={one} addBytes={238e6} />);
    const foot = confirmSheet().querySelector(':scope > .ui-sheet-foot');
    expect(within(foot).getByRole('button', { name: 'Download 238 MB' })).toBeTruthy();
    const pin = cssRule('.dl-confirm-sheet>.ui-sheet-foot');
    expect(pin).toMatch(/position:\s*sticky/);
    expect(pin).toMatch(/bottom:/);
    expect(cssRule('.dl-confirm-sheet .dl-sheet-body')).toMatch(/max-height:\s*none/);
  });

  it('shows the header x, named Close, in every state', () => {
    const states = [
      { add: one, addBytes: 238e6 },
      { add: one, addBytes: 238e6, cell: true },
      { add: [], remove: one, removeBytes: 238e6 },
    ];
    for (const st of states) {
      if (st.cell) cellular();
      render(<DownloadConfirmSheet {...base} {...st} />);
      const sheet = confirmSheet();
      const x = within(sheet).getByRole('button', { name: 'Close' });
      expect(x.className).toMatch(/\bsheet-handle-back\b/);
      // the first stop in the sheet, as on the old sheets
      expect(sheet.querySelector('button')).toBe(x);
      cleanup();
      delete window.navigator.connection;
    }
    // #11 hides the x on a sheet with a foot; this sheet brings it back and leaves its title the x's room
    expect(cssRule('.select-sheet.dl-confirm-sheet .sheet-handle-back')).toMatch(/display:\s*flex/);
    expect(cssRule('.dl-confirm-sheet>.sheet-handle-row+.ui-sheet-head')).toMatch(/padding-right:\s*34px/);
  });

  it('off Wi-Fi stacks its two buttons full width at every text size', () => {
    cellular();
    render(<DownloadConfirmSheet {...base} add={one} addBytes={238e6} />);
    const foot = confirmSheet().querySelector(':scope > .ui-sheet-foot');
    expect(foot.className).toMatch(/\bis-stacked\b/);
    expect([...foot.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Download now · 238 MB', 'Wait for Wi-Fi']);
    expect(cssRule('.ui-sheet-foot.is-stacked')).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s*;/);
  });

  it('on Wi-Fi keeps Cancel and the button side by side', () => {
    render(<DownloadConfirmSheet {...base} add={one} addBytes={238e6} />);
    const foot = confirmSheet().querySelector(':scope > .ui-sheet-foot');
    expect(foot.className).not.toMatch(/\bis-stacked\b/);
    expect(within(foot).getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });

  it('one thing added and nothing removed: no lone ADD, and the summary says only what is new', () => {
    render(<DownloadConfirmSheet {...base} add={one} addBytes={238e6} />);
    const sheet = confirmSheet();
    expect(sheet.querySelector('.dl-sheet-kicker')).toBeNull();
    expect(sheet.querySelector('.dl-sheet-summary').textContent).toBe('10.8 GB left after');
  });

  it('several things, or a removal, keep the lists and the full summary', () => {
    const two = [...one, { id: 'v3', label: 'Volume Three', line: '30 recordings · 253 MB' }];
    render(<DownloadConfirmSheet {...base} add={two} addBytes={491e6} />);
    expect(confirmSheet().querySelector('.dl-sheet-kicker').textContent).toBe('Add');
    expect(confirmSheet().querySelector('.dl-sheet-summary').textContent).toMatch(/^Downloads 491 MB · .* left after$/);
    cleanup();
    render(<DownloadConfirmSheet {...base} add={one} addBytes={238e6} remove={[{ id: 'v4', label: 'Volume Four', line: '223 MB' }]} removeBytes={223e6} />);
    expect([...confirmSheet().querySelectorAll('.dl-sheet-kicker')].map((k) => k.textContent)).toEqual(['Add', 'Remove']);
    expect(confirmSheet().querySelector('.dl-sheet-summary').textContent).toMatch(/^Downloads 238 MB · frees 223 MB/);
  });
});
