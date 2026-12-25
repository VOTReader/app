// @ts-nocheck: a fresh player for each boot, over a fake media element
/* After a restart the bar holds one recording until the first Play rebuilds its queue. On the last letter of a volume Up next
   said "Nothing after this one", and the Play said "31 left" beside "66 of 66" (12-25): the look has the next volume too, and
   the count names it. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

class FakeAudio extends EventTarget {
  constructor() { super(); FakeAudio.last = this; Object.assign(this, { _src: '', currentTime: 0, duration: 0, paused: true, error: null, preload: '', defaultPlaybackRate: 1, playbackRate: 1 }); }
  get src() { return this._src; }
  set src(v) { this._src = v; this.currentTime = 0; }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
  load() {}
  removeAttribute(name) { if (name === 'src') this._src = ''; }
}
const ITEMS = { one: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], two: [{ id: 'c', title: 'C' }, { id: 'd', title: 'D' }] };
const NAMES = { one: 'Volume One', two: 'Volume Two' };
const G = globalThis;
let AudioPlayer, upNextLeft;
const url = (id) => AudioPlayer.playbackTracks(id < 'c' ? 'one' : 'two', { id, title: id.toUpperCase() }, 'x')[0].url;
const settle = () => new Promise((r) => setTimeout(r, 0));
const load = async () => { vi.resetModules(); ({ AudioPlayer } = await import('./audio-player.js')); ({ upNextLeft } = await import('../ui/components/PlayerSheets.jsx')); };
/** A session paused on `id`, then a new one. */
async function boot(snap) {
  await load();
  localStorage.setItem('vot-audio-pos', JSON.stringify({ v: 1, time: 12, ...snap(url) }));
  await load();
}
const run = (id, qi) => (u) => ({ mode: 'collection', volKey: 'one', label: 'Volume One', qi, key: 'one:' + id, track: { key: 'one:' + id, title: id.toUpperCase(), sub: 'Volume One', readerCode: 'B', partLabel: null, url: u(id) } });
const keys = (q) => q.map((t) => t.key);

beforeEach(() => {
  G.Audio = FakeAudio;
  G.AUDIO_MANIFEST = { 'one:a': [['idA', 'B']], 'one:b': [['idB', 'B']], 'two:c': [['idC', 'B']], 'two:d': [['idD', 'B']] };
  G.COLLECTIONS = ['one', 'two'].map((volKey) => ({ volKey, cardId: 'c-' + volKey, label: NAMES[volKey] }));
  G.COL_BY_KEY = new Map(G.COLLECTIONS.map((c) => [c.volKey, c]));
  G.colLetterArr = (col) => ITEMS[col.volKey] || [];
});
afterEach(() => { if (AudioPlayer) AudioPlayer.stop(); for (const k of ['COLLECTIONS', 'COL_BY_KEY', 'colLetterArr', 'AUDIO_MANIFEST', 'Audio']) delete G[k]; localStorage.removeItem('vot-audio-pos'); });

describe('Up next on a bar that is only restored', () => {
  it('on a volume\'s last letter it holds the volume the player goes on into, by name', async () => {
    await boot(run('b', 1));
    const seen = await AudioPlayer.peekRestored();
    expect(keys(seen.queue)).toEqual(['one:a', 'one:b', 'two:c', 'two:d']);
    expect(seen.qi).toBe(1);
    expect(upNextLeft(AudioPlayer.getState(), seen.queue, seen.qi)).toBe('then Volume Two');
    expect(AudioPlayer.getState().queue, 'a look moves nothing').toHaveLength(1);
    AudioPlayer.toggle(); await settle();
    expect(keys(AudioPlayer.getState().queue), 'and Play has what the look had').toEqual(keys(seen.queue));
  });

  it('the tile has three narrow lines: it says a collection and a study by their short names (12-25)', async () => {
    await load();
    const { COLLECTIONS } = await import('../data/scripture-resolution.js');
    const t = (key, sub) => ({ key, sub, title: 'x' }), state = { sourceMode: 'collection' };
    const said = (a, b) => [false, true].map((short) => upNextLeft(state, [a, b], 0, short));
    expect(said(t('timothy:a', 'Letters from Timothy'), t('holydays:b', 'Regarding The Holy Days'))).toEqual(['then Regarding The Holy Days', 'then Holy Days']);
    expect(said(t('study:purity-ch6', 'Purity - Bible/Letter Study'), t('study:lamb-of-god-ch1', 'YahuShua The Messiah, The Lamb of God'))).toEqual(['then YahuShua The Messiah, The Lamb of God', 'then The Lamb of God']);
    for (const c of COLLECTIONS) expect(said(t('one:a', 'A'), t(c.volKey + ':b', c.label))[1].length, c.volKey).toBeLessThan(32);
  });

  it('before the last it holds the volume alone, and counts', async () => {
    await boot(run('a', 0));
    const seen = await AudioPlayer.peekRestored();
    expect(keys(seen.queue)).toEqual(['one:a', 'one:b']);
    expect(upNextLeft(AudioPlayer.getState(), seen.queue, 0)).toBe('1 left');
  });

  it('a tap on a row of the next volume goes over into it', async () => {
    await boot(run('b', 1));
    const seen = await AudioPlayer.peekRestored();
    AudioPlayer.playRestoredAt(3, seen.queue[3]); await settle();
    const s = AudioPlayer.getState();
    expect([s.queue[s.qi].key, FakeAudio.last.src, s.queue[s.qi].sub]).toEqual(['two:d', url('d'), 'Volume Two']);
    expect(keys(s.queue)).toEqual(['two:c', 'two:d']);
  });

  it('a list he made out of a volume keeps its count, and a tap past its end plays that row', async () => {
    const t = (u, id) => ({ key: 'one:' + id, title: id.toUpperCase(), sub: 'Volume One', readerCode: 'B', partLabel: null, url: u(id) });
    await boot((u) => ({ ...run('b', 0)(u), mode: 'custom', customQueue: [t(u, 'b')] }));
    const seen = await AudioPlayer.peekRestored();
    expect(keys(seen.queue)).toEqual(['one:b', 'two:c', 'two:d']);
    expect(upNextLeft(AudioPlayer.getState(), seen.queue, 0)).toBe('2 left');
    AudioPlayer.playRestoredAt(2, seen.queue[2]); await settle();
    const s = AudioPlayer.getState();
    expect([s.queue[s.qi].key, FakeAudio.last.src]).toEqual(['two:d', url('d')]);
  });
});

describe('where a recording stands in its study', () => {
  it('the preface is no part: Part 3 of The Lamb of God is 3 of 15, not 4 of 16', async () => {
    await load();
    G.BIBLE_STUDIES = [{ id: 'lamb-of-god', title: 'The Lamb of God', chapters: Array.from({ length: 16 }, (_, num) => ({ id: 'lamb-of-god-ch' + num, num, title: 'T' + num })) },
      { id: 'purity', title: 'Purity', chapters: [1, 2].map((num) => ({ id: 'purity-ch' + num, num, title: 'P' + num })) }];
    try {
      expect(AudioPlayer.placeOf({ key: 'study:lamb-of-god-ch3' })).toEqual({ at: 3, of: 15 });
      expect(AudioPlayer.placeOf({ key: 'study:purity-ch2' })).toEqual({ at: 2, of: 2 });
    } finally { delete G.BIBLE_STUDIES; }
  });
});
