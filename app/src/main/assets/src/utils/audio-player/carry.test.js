/* audio-player/carry — a newer reading takes an older one's place (AUDIO_REPLACED): a listener's place, star, history
   and volume place go on to it, and a row says who the manifest says reads it. The stores are plain holders around the
   REAL normalizers (what bundle-b's stores read and write through), the catalog and core are real. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { normalizeAudioLibrary } from '../../stores/audio-library-store.js';
import { normalizeAudioPositions } from '../../stores/audio-positions-store.js';

const OLD = '1OldReadingOfTheBridegroom0000001', NEW = '1NewReadingOfTheBridegroom0000001';
const url = (/** @type {string} */ id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
const row = (/** @type {string} */ id, over = {}) => ({ key: 'wtlb2:the-bridegroom', title: 'The Bridegroom', sub: 'Part Two', url: url(id), readerCode: 'B', partLabel: null, ...over });

/** @param {(v: any) => any} normalize @param {any} data */
function holder(normalize, data) {
  let cache = normalize(data);
  return {
    ready: true,
    _hydrate: vi.fn(() => Promise.resolve()),
    isReady() { return this.ready; },
    get: () => normalize(cache),
    replaceAll: vi.fn((/** @type {any} */ v) => { cache = normalize(v); }),
  };
}

const g = /** @type {any} */ (globalThis);
/** @type {any} */ let library;
/** @type {any} */ let positions;

beforeEach(() => {
  vi.resetModules();
  g.AUDIO_MANIFEST = {
    'wtlb2:the-bridegroom': [[NEW, 'B']],
    'study:chapter-1': [['1ChapterOneOfTheStudy00000000001', 'B']],
    'one:a-letter': [['1ALetterAnotherReaderHas00000001', 'T']],
  };
  g.AUDIO_ALTERNATES = { 'one:a-letter': [['V', [['1ALetterInTextToSpeech0000000001']]]] };
  g.AUDIO_REPLACED = { [OLD]: NEW };
  library = g.AudioLibraryStore = holder(normalizeAudioLibrary, {});
  positions = g.AudioPositionsStore = holder(normalizeAudioPositions, {});
});
afterEach(() => {
  for (const k of ['AUDIO_MANIFEST', 'AUDIO_ALTERNATES', 'AUDIO_REPLACED', 'AudioLibraryStore', 'AudioPositionsStore', '__votCorpus']) delete g[k];
});

const carry = async () => (await import('./carry.js')).carryShelves();

describe('carryShelves', () => {
  it('a place in the reading that was replaced is the place in the new one', async () => {
    positions.replaceAll({ positions: { [url(OLD)]: { t: 123, d: 220, at: 5 } } });
    await carry();
    expect(positions.get().positions).toEqual({ [url(NEW)]: { t: 123, d: 220, at: 5 } });
  });

  it('with a place in both, the later one stays', async () => {
    positions.replaceAll({ positions: { [url(OLD)]: { t: 123, d: 220, at: 9 }, [url(NEW)]: { t: 40, d: 218, at: 5 } } });
    await carry();
    expect(positions.get().positions[url(NEW)].t).toBe(123);
    positions.replaceAll({ positions: { [url(OLD)]: { t: 123, d: 220, at: 5 }, [url(NEW)]: { t: 40, d: 218, at: 9 } } });
    await carry();
    expect(positions.get().positions).toEqual({ [url(NEW)]: { t: 40, d: 218, at: 9 } });
  });

  it('the star, the history and the volume’s place go on to it; starred in both, it is saved once', async () => {
    library.replaceAll({
      saved: [row(OLD, { savedAt: 5 }), row(NEW, { savedAt: 8 })], recent: [row(OLD, { playedAt: 5 })],
      places: { wtlb2: { ...row(OLD), at: 5, heard: false } }, songSaved: ['abcdef123456'], rate: 1.5, plays: 7,
    });
    await carry();
    const now = library.get();
    expect(now.saved.map((/** @type {any} */ t) => [t.url, t.savedAt])).toEqual([[url(NEW), 8]]);
    expect(now.recent[0].url).toBe(url(NEW));
    expect(now.places.wtlb2.url).toBe(url(NEW));
    expect([now.songSaved, now.rate, now.plays]).toEqual([['abcdef123456'], 1.5, 7]);
  });

  it('a row says who the manifest says reads it now, in the reading it names', async () => {
    library.replaceAll({ saved: [
      row('1ChapterOneOfTheStudy00000000001', { key: 'study:chapter-1', readerCode: 'V', savedAt: 3 }),
      row('1ALetterInTextToSpeech0000000001', { key: 'one:a-letter', readerCode: 'V', savedAt: 2 }),
      row('1NoManifestCarriesThisOne0000001', { key: 'one:gone', readerCode: 'V', savedAt: 1 }),
      row('1ACompilationWithoutAKey00000001', { key: null, readerCode: 'V', savedAt: 0 }),
    ] });
    await carry();
    expect(library.get().saved.map((/** @type {any} */ t) => t.readerCode)).toEqual(['B', 'V', 'V', 'V']);
  });

  it('writes nothing when there is nothing to carry, before the manifest is in, or over a store not read yet', async () => {
    library.replaceAll({ saved: [row(NEW, { savedAt: 1 })] });
    library.replaceAll.mockClear();
    await carry();
    expect(library.replaceAll).not.toHaveBeenCalled();
    library.replaceAll({ saved: [row(OLD, { savedAt: 1 })] });
    library.replaceAll.mockClear();
    library.ready = false;
    await carry();
    expect(library.replaceAll).not.toHaveBeenCalled();
    library.ready = true;
    delete g.AUDIO_REPLACED;
    await carry();
    expect(library.replaceAll).not.toHaveBeenCalled();
  });

  it('a missing store does not keep the other from being carried', async () => {
    delete g.AudioLibraryStore;
    positions.replaceAll({ positions: { [url(OLD)]: { t: 123, d: 220, at: 5 } } });
    await carry();
    expect(Object.keys(positions.get().positions)).toEqual([url(NEW)]);
  });

  it('the player carries them when the letters’ corpus lands', async () => {
    /** @type {() => void} */ let landed = () => {};
    const { AUDIO_REPLACED } = g;
    delete g.AUDIO_REPLACED;
    g.__votCorpus = { subscribe: (/** @type {() => void} */ cb) => { landed = cb; return () => {}; } };
    positions.replaceAll({ positions: { [url(OLD)]: { t: 123, d: 220, at: 5 } } });
    await import('../audio-player.js');
    expect(Object.keys(positions.get().positions)).toEqual([url(OLD)]);
    g.AUDIO_REPLACED = AUDIO_REPLACED;
    landed();
    await vi.waitFor(() => expect(Object.keys(positions.get().positions)).toEqual([url(NEW)]));
  });
});
