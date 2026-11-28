/* A pasted playlist link (songs-sort slice 2): …/app/?songs=<key> opens Songs on that playlist once. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sharedSongsKey, openSharedSongs } from './use-shared-songs-link.js';
import { songsFrameOfKey } from '../utils/songs-route.js';

function fakeWin(search, open) {
  return {
    location: { search, href: 'https://votreader.github.io/app/' + search },
    history: { state: { s: 1 }, replaceState: vi.fn() },
    setTimeout: (fn) => setTimeout(fn, 1),
    __openSongs: open,
  };
}
afterEach(() => { vi.useRealTimers(); });

describe('songsFrameOfKey', () => {
  it('reads sets, makers, volumes and their chips; refuses anything else', () => {
    expect(songsFrameOfKey('words')).toEqual({ k: 'list', v: 'set:words' });
    expect(songsFrameOfKey('maker:Sariah & Eliana')).toEqual({ k: 'list', v: 'set:maker:Sariah & Eliana' });
    expect(songsFrameOfKey('col:wtlb1')).toEqual({ k: 'list', v: 'col:wtlb1' });
    expect(songsFrameOfKey('col:wtlb1:about')).toEqual({ k: 'list', v: 'col:wtlb1', sp: 'about' });
    for (const bad of ['', 'col:wtlb1:bogus', 'col:WT LB', 'col:a:words:x', 'Words!', 'x'.repeat(121), 7, null]) expect(songsFrameOfKey(bad)).toBeNull();
  });
});

describe('?songs=', () => {
  it('names the playlist key, or nothing', () => {
    expect(sharedSongsKey('?songs=maker%3ASky')).toBe('maker:Sky');
    expect(sharedSongsKey('?p=x&songs=spoken')).toBe('spoken');
    expect(sharedSongsKey('?songs=%3Cscript%3E')).toBe('');
    expect(sharedSongsKey('?p=x')).toBe('');
    expect(sharedSongsKey(undefined)).toBe('');
  });

  it('opens Songs on the playlist over the hub, and takes the parameter out of the address', () => {
    const open = vi.fn();
    const win = fakeWin('?songs=col%3Awtlb1%3Awords&x=1', open);
    expect(openSharedSongs(win)).toBe('col:wtlb1:words');
    expect(open).toHaveBeenCalledWith([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1', sp: 'words' }], '');
    expect(win.history.replaceState).toHaveBeenCalledWith({ s: 1 }, '', '/app/?x=1');
  });

  it('waits for the songs screen\'s opener when the routes have not drawn yet', async () => {
    const win = fakeWin('?songs=words', undefined);
    openSharedSongs(win);
    const open = vi.fn();
    win.__openSongs = open;
    await vi.waitFor(() => { expect(open).toHaveBeenCalledWith([{ k: 'hub' }, { k: 'list', v: 'set:words' }], ''); });
  });

  it('an address with no playlist opens nothing', () => {
    const open = vi.fn();
    expect(openSharedSongs(fakeWin('?songs=bad%20key!', open))).toBe('');
    expect(open).not.toHaveBeenCalled();
  });
});
