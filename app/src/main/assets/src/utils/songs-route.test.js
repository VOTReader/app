import { describe, expect, it } from 'vitest';
import { decodeSongsRoute, encodeSongsRoute, pushSongsFrame, popSongsFrame, replaceSongsTop, songsFrameOfKey, songsKeyOf, SONGS_SCREEN } from './songs-route.js';

describe('songs-route: the Songs stack in audioColKey', () => {
  it('reads anything that is not ours as the hub, never a throw', () => {
    for (const key of [null, undefined, '', 'wtlb1', 'study:abc', 'songs:', 'songs:{bad json', 'songs:{"k":"hub"}', 'songs:[]', 'songs:[{"k":"nope"}]', 42]) {
      expect(decodeSongsRoute(key)).toEqual([{ k: 'hub' }]);
    }
  });

  it('round-trips hub, list, song and readings frames', () => {
    const frames = [{ k: 'hub' }, { k: 'find', q: 'love awaits' }, { k: 'list', v: 'col:wtlb1', sp: 'words' }, { k: 'list', v: 'set:only', st: 'folk', by: 'Yah’s Beats', vol: 'two' },
      { k: 'list', v: 'snd:rock', by: '?', w: '1' }, { k: 'song', v: 'come-love-awaits-you' }, { k: 'down' }, { k: 'readings' }];
    expect(decodeSongsRoute(encodeSongsRoute(frames))).toEqual(frames);
    expect(SONGS_SCREEN).toBe('audio-library-songs');
  });

  it('opens what an older build left in a tab', () => {
    const was = [{ k: 'hub', st: 'folk' }, { k: 'hub', q: 'love' }, { k: 'list', v: 'top:loved' }, { k: 'list', v: 'new' }, { k: 'list', v: 'shelf:bible' }, { k: 'list', v: 'makers' }];
    expect(decodeSongsRoute('songs:' + JSON.stringify(was))).toEqual([{ k: 'list', v: 'snd:folk' }, { k: 'find', q: 'love' }, { k: 'list', v: 'set:all' }, { k: 'list', v: 'top:new' },
      { k: 'list', v: 'set:bible' }, { k: 'list', v: 'makers' }]);
  });

  it('a playlist’s key opens its list: a set, a sound, a person, a volume and its part; anything else nothing', () => {
    expect(['words', 'all', 'snd:hip-hop', 'maker:Yah’s Beats', 'col:one', 'col:one:about'].map(songsFrameOfKey)).toEqual([{ k: 'list', v: 'set:words' }, { k: 'list', v: 'set:all' },
      { k: 'list', v: 'snd:hip-hop' }, { k: 'list', v: 'set:maker:Yah’s Beats' }, { k: 'list', v: 'col:one' }, { k: 'list', v: 'col:one', sp: 'about' }]);
    expect(['', 'maker:', 'snd:', 'col:one:x', 'a\u0000b', 'Words!'].map(songsFrameOfKey)).toEqual([null, null, null, null, null, null]);
  });

  it('and back: the key of a list’s frame; one he narrowed, a letter’s songs, his own list and a song have none', () => {
    for (const key of ['words', 'all', 'snd:hip-hop', 'maker:Yah’s Beats', 'col:one', 'col:one:about']) expect(songsKeyOf(/** @type {any} */ (songsFrameOfKey(key))), key).toBe(key);
    for (const f of [{ k: 'hub' }, { k: 'song', v: 'fam' }, { k: 'list' }, { k: 'list', v: 'mine:x' }, { k: 'list', v: 'set:words', st: 'folk' }, { k: 'list', v: 'set:words', by: 'Sky' },
      { k: 'list', v: 'set:words', w: '1' }, { k: 'list', v: 'set:only', vol: 'two' }]) expect(songsKeyOf(/** @type {any} */ (f)), JSON.stringify(f)).toBe('');
  });

  it('drops unreadable frames and bounds the strings', () => {
    const key = 'songs:' + JSON.stringify([{ k: 'hub', q: 'x'.repeat(500), st: 7 }, { k: 'list' }, { k: 'song', v: 'fam' }, 'junk']);
    const frames = decodeSongsRoute(key);
    expect(frames.length).toBe(2);
    expect(frames[0].q.length).toBe(160);
    expect(frames[0].st).toBeUndefined();
    expect(frames[1]).toEqual({ k: 'song', v: 'fam' });
  });

  it('pushes, pops to the bottom frame and then reports the way out', () => {
    let key = encodeSongsRoute([{ k: 'hub' }]);
    key = pushSongsFrame(key, { k: 'list', v: 'saved' });
    expect(decodeSongsRoute(key)).toEqual([{ k: 'hub' }, { k: 'list', v: 'saved' }]);
    key = popSongsFrame(key);
    expect(decodeSongsRoute(key)).toEqual([{ k: 'hub' }]);
    expect(popSongsFrame(key)).toBeNull();
  });

  it('a stack opened on a list (a letter page) leaves from that list, not through a hub', () => {
    expect(decodeSongsRoute('songs:' + JSON.stringify([{ k: 'list', v: 'shelf:bible' }]))).toEqual([{ k: 'list', v: 'set:bible' }]);   // an older tab's shelf
    const key = encodeSongsRoute([{ k: 'list', v: 'letter:wtlb1:come-love-awaits-you' }]);
    expect(popSongsFrame(key)).toBeNull();
  });

  it('replaces the top frame (the strip, a narrowed list, the words typed)', () => {
    const key = replaceSongsTop(encodeSongsRoute([{ k: 'hub' }, { k: 'find' }]), { k: 'find', q: 'love' });
    expect(decodeSongsRoute(key)).toEqual([{ k: 'hub' }, { k: 'find', q: 'love' }]);
  });

  it('keeps the bottom frame when a long walk overflows the stack', () => {
    let key = encodeSongsRoute([{ k: 'hub' }]);
    for (let i = 0; i < 30; i++) key = pushSongsFrame(key, { k: 'song', v: 'fam-' + i });
    const frames = decodeSongsRoute(key);
    expect(frames.length).toBe(12);
    expect(frames[0]).toEqual({ k: 'hub' });
    expect(frames[frames.length - 1]).toEqual({ k: 'song', v: 'fam-29' });
  });
});
