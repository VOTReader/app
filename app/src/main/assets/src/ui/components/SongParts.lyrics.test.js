// @ts-nocheck - a words file as the catalog publishes it
/* `offset` in a words file says by how many seconds its lines stand early. It was not read, so 23 songs lit every line
   (and were tapped) up to half a second before it is sung. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { loadSongLyrics, _resetSongLyricsForTests } from './SongParts.jsx';

const realFetch = globalThis.fetch;
const publish = (more) => { globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ v: 1, synced: true, lines: [{ t: 'The origin of life', s: 0.9, e: 7.66 }, { t: 'Behold, the earth', s: 8.22, e: 10.76 }], ...more }) })); };
const song = { id: 'aaaaaaaaaaa1', lyr: 2 };

afterEach(() => { globalThis.fetch = realFetch; _resetSongLyricsForTests(); });

describe('a song’s words file', () => {
  it('whose lines stand early is read with as many seconds more', async () => {
    publish({ offset: 0.25 });
    const { lines } = await loadSongLyrics(song);
    expect(lines.map((l) => [l.s, l.e])).toEqual([[1.15, 7.91], [8.47, 11.01]]);
  });

  it('that says nothing of it is read as it stands', async () => {
    publish({});
    const { lines } = await loadSongLyrics(song);
    expect(lines.map((l) => [l.s, l.e])).toEqual([[0.9, 7.66], [8.22, 10.76]]);
  });
});
