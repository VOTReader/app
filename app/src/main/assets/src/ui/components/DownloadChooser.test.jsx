// @ts-nocheck -- classic-global screen contract (OfflineAudio, AudioPlayer, COLLECTIONS, the Bible tables are bundle globals).
/* The Downloads screen's Choose tab (downloads brief 2026-10-23, D3; pictures 03-07): a tick means "on this phone
   after Apply", the footer totals Apply, Apply asks once, a chapter grid takes ranges, and a big Apply on mobile data
   asks about Wi-Fi first. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { DownloadChooser } from './DownloadChooser.jsx';

const U = (id) => 'https://example.test/' + id + '.mp3';

function fakeStore() {
  const st = { saved: new Map(), status: new Map(), sizes: new Map(), free: 5e9 };
  return {
    st,
    statusOf: (u) => (st.saved.has(u) ? 'saved' : st.status.get(u) || 'none'),
    sizeOf: (u) => st.sizes.get(u) || null,
    freeBytes: () => st.free, freeToTell: () => st.told ?? st.free,
    download: vi.fn(() => true),
    remove: vi.fn(),
    cancel: vi.fn(),
  };
}

/** Volume One: two letters (Christmas in two parts); Volume Two: one; the KJV with Ruth (4 chapters). */
const LETTERS = {
  v1: [{ id: 'warning', title: 'A Word of Warning' }, { id: 'christmas', title: 'Christmas' }],
  v2: [{ id: 'one', title: 'Letter One' }],
};
function tracksOf(volKey, item) {
  if (volKey === 'v1' && item.id === 'christmas') return [{ url: U('xmas-1'), key: 'v1:christmas', partLabel: 'Part 1' }, { url: U('xmas-2'), key: 'v1:christmas', partLabel: 'Part 2' }];
  if (volKey === 'bible-kjv') {
    return item.id === 'ruth' ? [1, 2, 3, 4].map((n) => ({ url: U('ruth-' + n), key: 'bible-kjv:ruth', title: 'Ruth ' + n, partLabel: 'Chapter ' + n })) : [];
  }
  return [{ url: U(volKey + '-' + item.id), key: volKey + ':' + item.id }];
}

let off;
beforeEach(() => {
  off = fakeStore();
  for (const [id, b] of [['xmas-1', 5e6], ['xmas-2', 6e6], ['v2-one', 7e6], ['v1-warning', 3e6]]) off.st.sizes.set(U(id), b);
  for (const n of [1, 2, 3, 4]) off.st.sizes.set(U('ruth-' + n), 3e6);
  globalThis.COLLECTIONS = [{ volKey: 'v1', label: 'Volume One', cardId: 'v1' }, { volKey: 'v2', label: 'Volume Two', cardId: 'v2' }];
  globalThis.colPreface = () => null;
  globalThis.colLetterArr = (col) => LETTERS[col.volKey];
  globalThis.AudioPlayer = { playbackTracks: tracksOf, renditionsFor: () => [] };
  globalThis.BIBLE_AUDIO_EDITIONS = { kjv: { volKey: 'bible-kjv', short: 'KJV · BRM', label: 'KJV' } };
  globalThis.BIBLE_AUDIO_BOOKS = [['ruth', 'Ruth']];
});
afterEach(() => {
  cleanup();
  for (const k of ['COLLECTIONS', 'colPreface', 'colLetterArr', 'AudioPlayer', 'BIBLE_AUDIO_EDITIONS', 'BIBLE_AUDIO_BOOKS']) delete globalThis[k];
  delete window.navigator.connection;
});

const footer = (c) => c.querySelector('.dl-footer');
const box = (c, name) => within(c).getByRole('checkbox', { name });

describe('Choose: ticks and the footer', () => {
  it('opened from a letter\'s menu, that letter comes ticked and the footer offers it (walk #30)', () => {
    const { container } = render(<DownloadChooser off={off} focus="v2" pick="v2:one" />);
    expect(box(container, 'Letter One').getAttribute('aria-checked')).toBe('true');
    expect(footer(container).textContent).toMatch(/^1 recording · 7 MB/);
    expect(within(footer(container)).getByRole('button').textContent).toBe('Download');
  });

  it('a letter already on the phone comes as it is: nothing to add', () => {
    off.st.saved.set(U('v2-one'), {});
    const { container } = render(<DownloadChooser off={off} focus="v2" pick="v2:one" />);
    expect(box(container, 'Letter One').getAttribute('aria-checked')).toBe('true');
    expect(footer(container)).toBeNull();
  });

  it('what is on the phone starts ticked; parents read all, some or none', () => {
    off.st.saved.set(U('v1-warning'), {});
    const { container } = render(<DownloadChooser off={off} />);
    expect(box(container, 'Volume One').getAttribute('aria-checked')).toBe('mixed');
    expect(box(container, 'Volume Two').getAttribute('aria-checked')).toBe('false');
    expect(within(container).getByRole('button', { name: 'Select all' }), 'the eyebrow selects all of TVOT (au-dl)').toBeTruthy();
    expect(footer(container), 'no bar until something changes (au-dl)').toBeNull();
  });

  it('ticking a collection adds it: the footer counts recordings (Christmas once), bytes, and Download asks once', () => {
    const { container, getByRole } = render(<DownloadChooser off={off} />);
    fireEvent.click(box(container, 'Volume One'));
    expect(footer(container).textContent).toMatch(/^2 recordings · 14 MB/);
    expect(footer(container).textContent).toMatch(/5 GB free on this phone/);
    const go = within(footer(container)).getByRole('button');
    expect(go.textContent).toBe('Download');
    fireEvent.click(go);
    expect(off.download).not.toHaveBeenCalled();
    const sheet = getByRole('dialog');
    expect(sheet.textContent).toMatch(/Download these\?/);
    expect(sheet.textContent).toMatch(/Volume One2 recordings · 14 MB/);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Download 14 MB' }));
    expect(off.download).toHaveBeenCalledWith([
      { url: U('v1-warning'), key: 'v1:warning', title: 'A Word of Warning' },
      { url: U('xmas-1'), key: 'v1:christmas', title: 'Christmas · Part 1' },
      { url: U('xmas-2'), key: 'v1:christmas', title: 'Christmas · Part 2' },
    ], { priority: 'bulk' });
  });

  it('one letter by itself is handed over as a tap, ahead of a set', () => {
    const { container, getByRole } = render(<DownloadChooser off={off} />);
    fireEvent.click(within(container).getByRole('button', { name: /^Volume Two/ }));
    fireEvent.click(box(container, 'Letter One'));
    fireEvent.click(within(footer(container)).getByRole('button'));
    fireEvent.click(within(getByRole('dialog')).getByRole('button', { name: 'Download 7 MB' }));
    expect(off.download).toHaveBeenCalledWith([{ url: U('v2-one'), key: 'v2:one', title: 'Letter One' }], { priority: 'tap' });
  });

  // PL-LISTEN (REVIEW-listen 12): a tick Apply had carried out stayed as an edit, so taking the letter off the phone
  // afterwards (On this phone's x) left it ticked here and the next Apply downloaded it again.
  it('a letter already on its way for a plan, ticked with the rest, is his own from Download on: the plan\u2019s switch takes only its own back', () => {
    localStorage.setItem('vot-auto-downloads', JSON.stringify([U('v1-warning'), U('v2-one'), U('ruth-1')]));
    for (const id of ['v1-warning', 'v2-one', 'ruth-1']) off.st.status.set(U(id), 'queued');
    const { container } = render(<DownloadChooser off={off} focus="v1" />);
    fireEvent.click(box(container, 'Volume Two'));   // he does not want this one
    fireEvent.click(box(container, 'Volume One'));
    fireEvent.click(within(footer(container)).getByRole('button'));
    fireEvent.click(within(document.querySelector('[role="dialog"]')).getByRole('button', { name: /^(Apply|Download)/ }));
    expect(off.download.mock.calls.flatMap((c) => c[0]).map((i) => i.url)).toEqual([U('xmas-1'), U('xmas-2')]);
    expect(JSON.parse(localStorage.getItem('vot-auto-downloads'))).toEqual([U('v2-one')]);
    localStorage.removeItem('vot-auto-downloads');
  });

  it('a tick the phone has caught up with is over: removing the letter elsewhere unticks it', () => {
    off.download.mockImplementation((items) => { for (const t of items) off.st.status.set(t.url, 'queued'); return true; });
    const { container, getByRole, rerender } = render(<DownloadChooser off={off} />);
    fireEvent.click(within(container).getByRole('button', { name: /^Volume Two/ }));
    fireEvent.click(box(container, 'Letter One'));
    fireEvent.click(within(footer(container)).getByRole('button'));
    fireEvent.click(within(getByRole('dialog')).getByRole('button', { name: 'Download 7 MB' }));
    expect(box(container, 'Letter One').getAttribute('aria-checked')).toBe('true');
    off.st.status.delete(U('v2-one'));   // cancelled or removed from On this phone
    rerender(<DownloadChooser off={off} />);
    expect(box(container, 'Letter One').getAttribute('aria-checked')).toBe('false');
    expect(footer(container)).toBeNull();
  });

  it('a tap on a dash selects everything under it', () => {
    off.st.saved.set(U('v1-warning'), {});
    const { container } = render(<DownloadChooser off={off} />);
    fireEvent.click(box(container, 'Volume One'));
    expect(box(container, 'Volume One').getAttribute('aria-checked')).toBe('true');
  });

  it('unticking a letter on the phone reads Will be removed, and Apply removes it after one confirm', () => {
    off.st.saved.set(U('v2-one'), {});
    const { container, getByRole } = render(<DownloadChooser off={off} />);
    fireEvent.click(within(container).getByRole('button', { name: /^Volume Two/ }));
    fireEvent.click(box(container, 'Letter One'));
    expect(container.querySelector('.dl-unit').textContent).toMatch(/Will be removed/);
    expect(box(container, 'Volume Two').className).toMatch(/is-remove/);
    expect(footer(container).textContent).toMatch(/Remove 1 recording · 7 MB/);
    fireEvent.click(within(footer(container)).getByRole('button', { name: 'Apply' }));
    const sheet = getByRole('dialog');
    expect(sheet.textContent).toMatch(/Remove these\?/);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Remove' }));
    expect(off.remove).toHaveBeenCalledWith([U('v2-one')]);
    expect(off.download).not.toHaveBeenCalled();
  });

  it('adding and removing together: Apply, the removal on its own line', () => {
    off.st.saved.set(U('v2-one'), {});
    const { container } = render(<DownloadChooser off={off} />);
    fireEvent.click(box(container, 'Volume Two'));
    fireEvent.click(box(container, 'Volume One'));
    expect(footer(container).textContent).toMatch(/^Add 2 · 14 MB/);
    expect(container.querySelector('.dl-footer-warn').textContent).toBe('Remove 1 · 7 MB');
    expect(within(footer(container)).getByRole('button').textContent).toBe('Apply');
    // walk #49: the confirm says what it does, not "Apply".
    fireEvent.click(within(footer(container)).getByRole('button', { name: 'Apply' }));
    expect(within(document.querySelector('[role=dialog]')).getByRole('button', { name: 'Download and remove' })).toBeTruthy();
  });

  it('in a browser the footer names no free room, and still says when there is too little', () => {
    off.st.told = -1;
    const { container } = render(<DownloadChooser off={off} />);
    fireEvent.click(box(container, 'Volume One'));
    expect(footer(container).textContent).toBe('2 recordings · 14 MBDownload');
    fireEvent.click(within(footer(container)).getByRole('button'));
    expect(document.querySelector('[role=dialog]').textContent).not.toMatch(/left after/);
  });

  it('not enough room: Apply is off and the footer says how much more is needed', () => {
    off.st.free = 210e6;
    off.st.told = -1;
    off.st.sizes.set(U('v2-one'), 300e6);
    const { container } = render(<DownloadChooser off={off} />);
    fireEvent.click(box(container, 'Volume Two'));
    expect(footer(container).textContent).toMatch(/Needs 300 MB more room\. Uncheck some, or remove downloads you’ve finished\./);
    expect(within(footer(container)).getByRole('button', { name: 'Apply' }).disabled).toBe(true);
  });
});

/* dl-rework A, B, C (defects 1-8): readings are things of their own; one voice setting; the fallback said out loud. */
describe('Choose: voices and readings', () => {
  /** Benjamin read every letter; Timothy only Christmas (one file). */
  const renditions = (volKey, item) => {
    const primary = tracksOf(volKey, item).map((t) => ({ ...t, readerCode: volKey === 'bible-kjv' ? '' : 'B' }));
    if (!primary.length) return [];
    const out = [{ reader: primary[0].readerCode, tracks: primary }];
    if (item.id === 'christmas') out.push({ reader: 'T', tracks: [{ url: U('xmas-tim'), key: 'v1:christmas', readerCode: 'T' }] });
    return out;
  };
  beforeEach(() => {
    globalThis.AudioPlayer = { playbackTracks: tracksOf, renditionsFor: renditions };
    off.st.sizes.set(U('xmas-tim'), 4e6);
  });
  const openV1 = (c) => fireEvent.click(within(c).getByRole('button', { name: /^Volume One/ }));

  /* W3b (au-dl, au-dlvoice): "Which voice to download" is a row above the groups with its own short sheet; the choice is
     this download's, and "Your Letter voice" follows the Letter voice setting (walk #12: said the way a reader would). */
  it('the voice row sits above the groups, follows the Letter voice, and its sheet picks another voice', () => {
    const { container, getByRole } = render(<DownloadChooser off={off} letterReader="T" />);
    const row = within(container).getByRole('button', { name: /^Which voice to download/ });
    expect(row.textContent).toMatch(/Your Letter voice/);
    expect(container.textContent).not.toMatch(/The one Listen plays/);
    expect(container.querySelector('.dl-voice-group').compareDocumentPosition(container.querySelector('.dl-group')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector('.dl-voice-line').textContent)
      .toBe('Timothy reads 1 letter. The other 2 come in another voice (2 Benjamin).');
    fireEvent.click(row);
    // listen item 1: the one voice sheet, readers by their whole names in the registry order.
    expect(getByRole('dialog').classList.contains('voice-pick-sheet')).toBe(true);
    expect(Array.from(getByRole('dialog').querySelectorAll('[role="radio"] .select-sheet-option-label')).map((n) => n.textContent))
      .toEqual(['Your Letter voice', 'Read by Benjamin', 'Read by Timothy', 'Text-to-speech', 'Read with music']);
    fireEvent.click(within(getByRole('dialog')).getByText('Read by Benjamin'));
    expect(within(container).getByRole('button', { name: /^Which voice to download/ }).textContent).toMatch(/Benjamin/);
    expect(container.querySelector('.dl-voice-line').textContent).toMatch(/^Benjamin reads 3 letters\./);
  });

  it('each letter row names the reading Apply fetches; "only" keeps just the voice\'s letters', () => {
    const { container } = render(<DownloadChooser off={off} letterReader="T" onLetterReader={() => {}} />);
    openV1(container);
    const warning = container.querySelectorAll('.dl-unit')[0];
    expect(warning.querySelector('.dl-reader').textContent).toMatch(/^Benjamin/);
    expect(warning.querySelector('.dl-reader').className).toMatch(/is-fallback/);
    const xmas = container.querySelectorAll('.dl-unit')[1];
    expect(within(xmas).getByRole('checkbox', { name: 'Timothy' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(within(container).getByRole('switch', { name: 'Only letters Timothy reads' }));
    expect([...container.querySelectorAll('.dl-unit-title')].map((e) => e.textContent)).toEqual(['Christmas']);
  });

  // r11: a reading that leaves out some of its letter was offered here as the letter.
  it('a reading that leaves out some of its letter says so on its tick, seen and spoken', () => {
    globalThis.AudioPlayer.renditionsFor = (volKey, item) => renditions(volKey, item)
      .concat(item.id === 'warning' ? [{ reader: 'M', note: 'Part of the letter', tracks: [{ url: U('warning-music'), key: 'v1:warning' }] }] : []);
    const { container } = render(<DownloadChooser off={off} letterReader="M" onLetterReader={() => {}} />);
    openV1(container);
    const [warning, xmas] = container.querySelectorAll('.dl-unit');
    expect([...warning.querySelectorAll('.dl-reading')].map((e) => e.textContent)).toEqual(['Benjamin', 'With music · Part of the letter']);
    fireEvent.click(box(container, 'A Word of Warning'));
    expect(within(warning).getByRole('checkbox', { name: 'With music · Part of the letter, to download' })).toBeTruthy();
    expect([...xmas.querySelectorAll('.dl-reading')].map((e) => e.textContent)).toEqual(['Benjamin', 'Timothy']);
  });

  it('a letter saved in one voice stays on the phone whatever voice is chosen, and its other reading can be added', () => {
    off.st.saved.set(U('xmas-1'), {});
    off.st.saved.set(U('xmas-2'), {});
    const { container, getByRole } = render(<DownloadChooser off={off} letterReader="T" onLetterReader={() => {}} />);
    openV1(container);
    expect(box(container, 'Christmas').getAttribute('aria-checked')).toBe('true');
    expect(footer(container)).toBeNull();
    const xmas = container.querySelectorAll('.dl-unit')[1];
    expect(within(xmas).getByRole('checkbox', { name: 'Benjamin, on this phone' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(within(xmas).getByRole('checkbox', { name: 'Timothy' }));
    expect(footer(container).textContent).toMatch(/^1 recording · 4 MB/);
    fireEvent.click(within(footer(container)).getByRole('button'));
    fireEvent.click(within(getByRole('dialog')).getByRole('button', { name: 'Download 4 MB' }));
    expect(off.download).toHaveBeenCalledWith([{ url: U('xmas-tim'), key: 'v1:christmas', title: 'Christmas' }], { priority: 'tap' });
    expect(off.remove).not.toHaveBeenCalled();
  });

  it('the Apply sheet repeats the split: so many in the voice, the rest in another reading by reader', () => {
    const { container, getByRole } = render(<DownloadChooser off={off} letterReader="T" onLetterReader={() => {}} />);
    fireEvent.click(within(container).getByRole('button', { name: 'Select all' }));
    fireEvent.click(within(footer(container)).getByRole('button'));
    expect(getByRole('dialog').querySelector('.dl-sheet-split').textContent)
      .toBe('1 in Timothy’s voice · 2 in another reading (2 Benjamin)');
  });

  it('the Bible: a chip per edition names its reader, and the edition shown is the one ticked', () => {
    globalThis.BIBLE_AUDIO_EDITIONS = {
      kjv: { volKey: 'bible-kjv', short: 'KJV · BRM', label: 'KJV' },
      tsot: { volKey: 'bible-tsot', short: 'Matthew · TSOT', label: 'TSOT' },
    };
    globalThis.BIBLE_AUDIO_BOOKS = [['ruth', 'Ruth'], ['matthew', 'Matthew']];
    globalThis.AudioPlayer = {
      renditionsFor: renditions,
      playbackTracks: (volKey, item) => {
        if (volKey !== 'bible-tsot') return tracksOf(volKey, item);
        return item.id === 'matthew' ? [1, 2].map((n) => ({ url: U('mt-' + n), key: 'bible-tsot:matthew', partLabel: 'Chapter ' + n, readerCode: 'B' })) : [];
      },
    };
    off.st.saved.set(U('mt-1'), {});
    off.st.saved.set(U('mt-2'), {});
    const { container } = render(<DownloadChooser off={off} bibleAudio="kjv" />);
    expect(box(container, 'The whole recording').getAttribute('aria-checked')).toBe('false');   // the KJV is shown: none of it here
    const chip = within(container).getByRole('switch', { name: 'Matthew · TSOT · Benjamin' });
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-checked')).toBe('true');
    expect(box(container, 'The whole recording').getAttribute('aria-checked')).toBe('true');
  });
});

describe('Choose: Studies (brief 3b)', () => {
  afterEach(() => { delete globalThis.BIBLE_STUDIES; });

  it('a Studies branch lists each study with its recorded chapters, and Choose… on a study opens it', () => {
    globalThis.BIBLE_STUDIES = [{ id: 'lamb', title: 'The Lamb', chapters: [{ id: 'supper', title: 'The Supper' }, { id: 'thorns', title: 'Thorns' }] }];
    globalThis.AudioPlayer = { playbackTracks: (volKey, item) => (volKey === 'study' ? [{ url: U('study-' + item.id), key: 'study:' + item.id }] : tracksOf(volKey, item)), renditionsFor: () => [] };
    const { container } = render(<DownloadChooser off={off} bibleAudio="kjv" focus="study:lamb" />);
    expect(container.textContent).toMatch(/StudiesThe Lamb/);
    fireEvent.click(box(container, /^The Supper/));
    expect(footer(container).textContent).toMatch(/^1 recording/);
  });
});

describe('Choose: rows on their way', () => {
  it('a letter on its way says Waiting, or its percent once bytes arrive, and stays ticked', () => {
    off.st.status.set(U('xmas-1'), 'downloading');
    off.st.status.set(U('xmas-2'), 'queued');
    off.st.status.set(U('v1-warning'), 'queued');
    off.progressOf = (u) => (u === U('xmas-1') ? { bytes: 2.5e6, total: 5e6 } : null);
    const { container } = render(<DownloadChooser off={off} />);
    fireEvent.click(within(container).getByRole('button', { name: /^Volume One/ }));
    const metas = [...container.querySelectorAll('.dl-unit-meta')].map((m) => m.textContent);
    expect(metas).toEqual(['Waiting', '2 parts · Downloading 50%']);
    expect(box(container, 'Volume One').getAttribute('aria-checked')).toBe('true');
    expect(footer(container)).toBeNull();
  });
});

// PL-LISTEN 2 (REVIEW-listen 3): 'failed' (the store's "will try again" list) counts as held, so it starts ticked, but
// Apply left it out of the cancel: the tick came back and the store went on retrying it.
describe('Choose: one that did not download yet', () => {
  it('unticking it and Apply takes it off the will-try-again list', () => {
    off.st.status.set(U('v2-one'), 'failed');
    const { container, getByRole } = render(<DownloadChooser off={off} />);
    fireEvent.click(within(container).getByRole('button', { name: /^Volume Two/ }));
    expect(box(container, 'Letter One').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(box(container, 'Letter One'));
    fireEvent.click(within(footer(container)).getByRole('button', { name: 'Apply' }));
    fireEvent.click(within(getByRole('dialog')).getByRole('button', { name: 'Remove' }));
    expect(off.cancel).toHaveBeenCalledWith([U('v2-one')]);
    expect(off.remove).not.toHaveBeenCalled();
  });
});

describe('Choose: the Bible', () => {
  it('a range in the chapter grid ticks its run; the sheet names it by chapters', () => {
    off.st.saved.set(U('ruth-4'), {});
    const { container, getByRole } = render(<DownloadChooser off={off} />);
    fireEvent.click(within(container).getByRole('button', { name: /^Old Testament/ }));
    fireEvent.click(within(container).getByRole('button', { name: /^Ruth/ }));
    const chip4 = within(container).getByRole('checkbox', { name: 'Chapter 4, on this phone' });
    expect(chip4.className).toMatch(/is-kept/);
    expect(within(container).getByRole('switch', { name: 'Range' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(within(container).getByRole('switch', { name: 'Range' }));
    expect(within(container).getByRole('switch', { name: 'Range' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(within(container).getByRole('checkbox', { name: 'Chapter 1' }));
    fireEvent.click(within(container).getByRole('checkbox', { name: 'Chapter 2' }));
    expect(within(container).getByRole('checkbox', { name: 'Chapter 1, to download' }).className).toMatch(/is-add/);
    expect(footer(container).textContent).toMatch(/^2 chapters · 6 MB/);
    fireEvent.click(within(footer(container)).getByRole('button'));
    expect(getByRole('dialog').textContent).toMatch(/Ruth 1-22 chapters · 6 MB/);
  });

  it('a chapter tap toggles it; unticking one on the phone marks it for removal', () => {
    off.st.saved.set(U('ruth-4'), {});
    const { container } = render(<DownloadChooser off={off} />);
    fireEvent.click(within(container).getByRole('button', { name: /^Old Testament/ }));
    fireEvent.click(within(container).getByRole('button', { name: /^Ruth/ }));
    fireEvent.click(within(container).getByRole('checkbox', { name: 'Chapter 4, on this phone' }));
    expect(within(container).getByRole('checkbox', { name: 'Chapter 4, will be removed' }).className).toMatch(/is-remove/);
    expect(footer(container).textContent).toMatch(/Remove 1 chapter · 3 MB/);
  });
});

describe('Choose: mobile data', () => {
  it('over 100 MB on mobile data asks first: Download now goes ahead', () => {
    Object.defineProperty(window.navigator, 'connection', { configurable: true, value: { type: 'cellular', addEventListener: vi.fn(), removeEventListener: vi.fn() } });
    off.st.sizes.set(U('v2-one'), 150e6);
    const { container, getByRole } = render(<DownloadChooser off={off} />);
    fireEvent.click(box(container, 'Volume Two'));
    fireEvent.click(within(footer(container)).getByRole('button'));
    // listen item 2: the one confirm sheet asks in place; no second sheet stacks after it.
    const ask = getByRole('dialog');
    expect(ask.textContent).toMatch(/not on Wi-Fi/);
    // held4 #52 (Corbin 11-28, hub ruling): waiting is the gold answer; going ahead is the plain one and names the size.
    expect(within(ask).getByRole('button', { name: 'Wait for Wi-Fi' }).className).toMatch(/\bis-primary\b/);
    const now = within(ask).getByRole('button', { name: 'Download now · 150 MB' });
    expect(now.className).not.toMatch(/\bis-primary\b/);
    fireEvent.click(now);
    expect(off.download).toHaveBeenCalledTimes(1);
  });

  /* h1104-19: the plan used to wait in a variable of this page, so closing the app (or a second Wait for Wi-Fi) lost
     it and nothing ever downloaded. It goes to the store's own saved queue as Wi-Fi-only items, which outlive a close
     (and, on the phone, start with the app closed); the chooser still says what waits. */
  it('Wait for Wi-Fi queues it as Wi-Fi-only at once (the store keeps it across a close) and says so until Wi-Fi', () => {
    const conn = { type: 'cellular', listeners: [], addEventListener: (_e, f) => conn.listeners.push(f), removeEventListener: vi.fn() };
    Object.defineProperty(window.navigator, 'connection', { configurable: true, value: conn });
    off.st.sizes.set(U('v2-one'), 150e6);
    off.download.mockImplementation((items) => { for (const i of items) off.st.status.set(i.url, 'queued'); return true; });
    const { container, getByRole } = render(<DownloadChooser off={off} />);
    fireEvent.click(box(container, 'Volume Two'));
    fireEvent.click(within(footer(container)).getByRole('button'));
    fireEvent.click(within(getByRole('dialog')).getByRole('button', { name: 'Wait for Wi-Fi' }));
    expect(off.download).toHaveBeenCalledWith([{ url: U('v2-one'), key: 'v2:one', title: 'Letter One', wifi: true }]);
    expect(container.textContent).toMatch(/Waiting for Wi-Fi · 1 recording/);
    conn.type = 'wifi';
    act(() => { conn.listeners.forEach((f) => f()); });
    expect(off.download, 'the store starts it on Wi-Fi itself').toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toMatch(/Waiting for Wi-Fi/);
  });

  /* h1104-19, refuter round 2: a queue a close left waiting holds the listener's own items, and Wait for Wi-Fi is only
     offered on mobile data: resuming it there would spend the data they just chose to save. It stays behind Resume. */
  it('Wait for Wi-Fi does not start a queue a close left waiting', () => {
    const conn = { type: 'cellular', listeners: [], addEventListener: (_e, f) => conn.listeners.push(f), removeEventListener: vi.fn() };
    Object.defineProperty(window.navigator, 'connection', { configurable: true, value: conn });
    off.st.sizes.set(U('v2-one'), 150e6);
    off.reason = vi.fn(() => 'closed');
    off.resume = vi.fn();
    const { container, getByRole } = render(<DownloadChooser off={off} />);
    fireEvent.click(box(container, 'Volume Two'));
    fireEvent.click(within(footer(container)).getByRole('button'));
    fireEvent.click(within(getByRole('dialog')).getByRole('button', { name: 'Wait for Wi-Fi' }));
    expect(off.resume).not.toHaveBeenCalled();
  });

  /* #60's leak hunt, item 4: the held plan kept the Apply's own callback, the CLOSED chooser's setState, so Wi-Fi
     arriving told the chooser that was gone and not the one open: a reopened chooser kept saying "Waiting for Wi-Fi"
     after the downloads had started. */
  it('a plan held from a chooser since closed: Wi-Fi arriving clears the line in the chooser open now', () => {
    const conn = { type: 'cellular', listeners: [], addEventListener: (_e, f) => conn.listeners.push(f), removeEventListener: vi.fn() };
    Object.defineProperty(window.navigator, 'connection', { configurable: true, value: conn });
    off.st.sizes.set(U('v2-one'), 150e6);
    off.download.mockImplementation((items) => { for (const i of items) off.st.status.set(i.url, 'queued'); return true; });
    const first = render(<DownloadChooser off={off} />);
    fireEvent.click(box(first.container, 'Volume Two'));
    fireEvent.click(within(footer(first.container)).getByRole('button'));
    fireEvent.click(within(first.getByRole('dialog')).getByRole('button', { name: 'Wait for Wi-Fi' }));
    first.unmount();
    const { container } = render(<DownloadChooser off={off} />);
    expect(container.textContent, 'PRECONDITION: the reopened chooser shows the hold').toMatch(/Waiting for Wi-Fi · 1 recording/);
    conn.type = 'wifi';
    act(() => { conn.listeners.forEach((f) => f()); });
    expect(off.download).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toMatch(/Waiting for Wi-Fi/);
  });
});
