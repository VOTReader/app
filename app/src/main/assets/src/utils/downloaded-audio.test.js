// @vitest-environment jsdom
/* held4 (Corbin 11-28, the hub's ruling on "Clear all leaves downloaded audio"): "all" means all, and the reader sees
   the cost first. backup-flow's vot- prefix missed vot.offlineAudioIndex, so recordings and kept songs stayed. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { OfflineAudio } from './offline-audio.js';
import { OFFLINE_AUDIO_CACHE, INDEX_KEY, QUEUE_KEY } from './offline-audio-web.js';
import { downloadedAudioSummary, downloadedAudioWords, clearDownloadedAudio } from './downloaded-audio.js';

/** @type {any} */
const G = globalThis;

const spyOff = ({ available = true, native = false, items = [], total = 0, songs = [] } = {}) => {
  vi.spyOn(OfflineAudio, 'available').mockReturnValue(available);
  vi.spyOn(OfflineAudio, 'native').mockReturnValue(native);
  vi.spyOn(OfflineAudio, 'items').mockReturnValue(items);
  vi.spyOn(OfflineAudio, 'totalBytes').mockReturnValue(total);
  vi.spyOn(OfflineAudio, 'songItems').mockReturnValue(songs);
};

afterEach(() => { vi.restoreAllMocks(); delete G.SongKeep; delete G.caches; localStorage.clear(); });

describe('downloadedAudioSummary / downloadedAudioWords', () => {
  it('nothing downloaded: nothing to offer', () => {
    spyOff();
    const s = downloadedAudioSummary();
    expect(s.recordings + s.songs).toBe(0);
    expect(downloadedAudioWords(s)).toBeNull();
  });

  it('the phone app: recordings and kept songs both live in its own store, with their real size', () => {
    spyOff({ native: true, items: [{ url: 'a' }, { url: 'b' }], total: 1.0e9, songs: [{ url: 's1', bytes: 1.5e8 }, { url: 's2', bytes: 5e7 }] });
    const w = downloadedAudioWords(downloadedAudioSummary());
    expect(w.label).toBe('Downloaded recordings and songs · 1.2 GB');
    expect(w.goes).toBe('Downloaded recordings and songs go too.');
    expect(w.stays).toBe('Downloaded recordings and songs stay and keep playing.');
  });

  it('the web: the switch covers the recordings; kept songs sit in the library database and go with it', () => {
    spyOff({ items: [{ url: 'a' }], total: 4.8e7 });
    G.SongKeep = { keptIds: () => ['song-1', 'song-2'] };
    const s = downloadedAudioSummary();
    expect(s.webSongs).toBe(2);
    expect(downloadedAudioWords(s).label).toBe('Downloaded recordings · 48 MB');
  });

  it('kept songs alone (phone app)', () => {
    spyOff({ native: true, songs: [{ url: 's1', bytes: 6e6 }] });
    expect(downloadedAudioWords(downloadedAudioSummary()).label).toBe('Downloaded songs · 6 MB');
  });

  it('a browser with no downloads (an iPhone tab) has nothing to offer', () => {
    spyOff({ available: false, items: [{ url: 'x' }], total: 5e6 });
    expect(downloadedAudioWords(downloadedAudioSummary())).toBeNull();
  });
});

describe('clearDownloadedAudio', () => {
  it('the web: every recording goes, the stored bytes (Cache Storage) and the index and queue with them', async () => {
    spyOff({ items: [{ url: 'a' }], total: 1e6 });
    const remove = vi.spyOn(OfflineAudio, 'remove').mockImplementation(() => {});
    const del = vi.fn(async () => true);
    G.caches = { delete: del };
    localStorage.setItem(INDEX_KEY, '[]');
    localStorage.setItem(QUEUE_KEY, '{}');
    await clearDownloadedAudio();
    expect(remove).toHaveBeenCalledWith(['*']);
    expect(del).toHaveBeenCalledWith(OFFLINE_AUDIO_CACHE);
    expect(localStorage.getItem(INDEX_KEY)).toBeNull();
    expect(localStorage.getItem(QUEUE_KEY)).toBeNull();
  });

  it('the phone app: its store removes every file, recordings and kept songs ("*")', async () => {
    spyOff({ native: true });
    const remove = vi.spyOn(OfflineAudio, 'remove').mockImplementation(() => {});
    const del = vi.fn(async () => true);
    G.caches = { delete: del };
    await clearDownloadedAudio();
    expect(remove).toHaveBeenCalledWith(['*']);
    expect(del).not.toHaveBeenCalled();
  });
});
