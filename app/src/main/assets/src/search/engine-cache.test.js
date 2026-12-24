/* Engine ↔ cache integration: proves init() WARM-RESTORES a serialized index
   (the 30× perf path) instead of rebuilding. The engine holds module-level
   state, so each test imports a fresh engine over a fresh warm cache: no test
   leans on running first (shuffle-night 2026-10-16, seed 20261016: the rebuild
   test ran first, dropped the cache, and the restore test saw cached:false). The
   warm index lives in the Cache API since 2026-10-11 (search/cache.js), so an
   in-memory CacheStorage stands in for the browser's. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import 'fake-indexeddb/auto';

import MiniSearch from './vendor/minisearch.js';
import { buildMiniSearchOptions } from './search-config.js';
import { buildDocs } from './index-builder.js';
import { loadKept, saveKept, KEPT_INDEX, dataSignature } from './cache.js';
import { indexParts } from './index-transfer.js';
import { memoryCaches } from './caches.fixture.js';

const VOT_DATA = {
  STOP_WORDS_TRIMMED: new Set(['the', 'is', 'my', 'of', 'and']),
  SYNONYM_MAP: {},
  BOOK_ABBREVS: { psalms: 'psalms', ps: 'psalms' },
  BOOK_DISPLAY: { psalms: 'Psalms' },
  NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {}, COMMANDS: [], COMMAND_MAP: {},
  VOLUME_TOKEN_MAP: {}, VOLUME_COLLECTIONS: [],
  OT_BOOK_IDS: ['psalms'], NT_BOOK_IDS: [], GENRE_GROUPS: { poetry: ['psalms'] },
  WORD_NUMS: {}, ROMAN_NUMS: {},
};
const GLOBALS = {
  BOOKS: {
    psalms: { id: 'psalms', title: 'Psalms', chapters: [{ num: 23, sections: [{ heading: '', verses: [
      { n: 1, text: 'The LORD is my shepherd; I shall not want.' },
    ] }] }] },
  },
};

describe('engine warm-cache restore', () => {
  let prevData;
  let prevCaches;
  let VotSearchMini;
  beforeEach(async () => {
    prevCaches = /** @type {any} */ (globalThis).caches;
    /** @type {any} */ (globalThis).caches = memoryCaches();
    prevData = window.VotSearchData;
    window.VotSearchData = VOT_DATA;
    for (const k of Object.keys(GLOBALS)) globalThis[k] = GLOBALS[k];
    // Pre-populate the cache with a real serialized index under the exact sig
    // that build() will compute, so init() takes the warm path.
    const ms = new MiniSearch(buildMiniSearchOptions());
    ms.addAll(buildDocs({ translation: 'nkjv' }));
    await saveKept(KEPT_INDEX, dataSignature('nkjv'), indexParts(ms));
    vi.resetModules();
    VotSearchMini = (await import('./engine.js')).VotSearchMini;
  });
  afterEach(() => {
    /** @type {any} */ (globalThis).caches = prevCaches;
    window.VotSearchData = prevData;
    for (const k of Object.keys(GLOBALS)) delete globalThis[k];
  });

  it('restores from cache (cached:true) and searches the restored index', async () => {
    await VotSearchMini.init();
    expect(VotSearchMini.getState().ready).toBe(true);
    expect(VotSearchMini.getStats().cached).toBe(true);
    const r = await VotSearchMini.search('shepherd');
    expect(r.results.length).toBeGreaterThan(0);
    expect(r.results[0].doc.ref).toBe('Psalms 23:1');
  });

  /* "Rebuild the index" dropped the warm cache without waiting (sweep 2026-10-14 v100): the build it started read
     the cache before the delete landed and swapped the same index back in, so nothing was built again. */
  it('rebuild() builds the index again instead of restoring the cache it drops', async () => {
    await VotSearchMini.init();
    expect(VotSearchMini.getStats().cached).toBe(true);   // the warm restore the listener taps "Rebuild" on
    const cs = /** @type {any} */ (globalThis).caches;
    const del = cs.delete;
    cs.delete = async (/** @type {string} */ name) => { await new Promise((r) => setTimeout(r, 20)); return del(name); };
    try {
      await VotSearchMini.rebuild();
    } finally {
      cs.delete = del;
    }
    expect(VotSearchMini.getStats().cached).toBe(false);
    expect((await VotSearchMini.search('shepherd')).results[0].doc.ref).toBe('Psalms 23:1');
  });

  /* nightly 11-01 U4: asked while a build was under way (the launch's warm restore), rebuild() joined it, found the
     restored index current and built nothing; its coldNext stayed set for whatever build came next. */
  it('rebuild() asked during a build builds again once that build ends, and leaves no cold build pending', async () => {
    const warm = VotSearchMini.init();
    // the build under way (it starts once the corpora are read)
    for (let i = 0; i < 100 && !VotSearchMini.getState().building; i++) await Promise.resolve();
    expect(VotSearchMini.getState().building).toBe(true);
    const rebuilt = VotSearchMini.rebuild();
    await warm;
    await rebuilt;
    expect(VotSearchMini.getStats().cached).toBe(false);
    expect((await VotSearchMini.search('shepherd')).results[0].doc.ref).toBe('Psalms 23:1');
    // the next build (another edition, its index in the warm cache) restores it: no cold build was left pending
    const kjv = new MiniSearch(buildMiniSearchOptions());
    kjv.addAll(buildDocs({ translation: 'kjv' }));
    await saveKept(KEPT_INDEX, dataSignature('kjv'), indexParts(kjv));
    await VotSearchMini.init({ translation: 'kjv' });
    expect(VotSearchMini.getStats().translation).toBe('kjv');
    expect(VotSearchMini.getStats().cached).toBe(true);
  });

  /* Where the page builds the index itself (no search worker), it keeps it for the next session once it is idle. */
  it('an index built on the page is kept, and the next session restores it', async () => {
    await /** @type {any} */ (globalThis).caches.delete('vot-search-index');
    await VotSearchMini.init();
    expect(VotSearchMini.getStats().cached).toBe(false);
    await vi.waitFor(async () => { expect(await loadKept(KEPT_INDEX, dataSignature('nkjv'))).not.toBeNull(); }, { timeout: 8000, interval: 100 });
    vi.resetModules();
    const next = (await import('./engine.js')).VotSearchMini;
    await next.init();
    expect(next.getStats()).toMatchObject({ cached: true, restoredIn: 'page' });
    expect((await next.search('shepherd')).results[0].doc.ref).toBe('Psalms 23:1');
  }, 15000);
});
