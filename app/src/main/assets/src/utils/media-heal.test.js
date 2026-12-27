// media-heal: photos and voice notes that a restore broke in Safari before 2026-12-26 (the whole backup stands behind each record).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { writeContainer, readContainer } from './backup-container.js';
import { healMedia, MARK } from './media-heal.js';

const bytes = (n, from) => new Uint8Array(n).map((_, i) => (i + from) % 251);
const read = async (b) => new Uint8Array(await b.arrayBuffer());
const PHOTOS = { a: ['image/jpeg', bytes(300, 1)], b: ['image/png', bytes(40, 2)], c: ['audio/mp4', bytes(500, 3)] };
const recOf = (id, blob, more) => ({ id, type: PHOTOS[id][0].slice(0, 5), mime: PHOTOS[id][0], size: PHOTOS[id][1].length, created: 7, width: 3, blob, ...more });

async function backupOf(ids, blobs = {}) {
  const parts = [], blob = (id) => blobs[id] || new Blob([PHOTOS[id][1]]);
  const media = ids.map((id) => ({ id, type: PHOTOS[id][0].slice(0, 5), mime: PHOTOS[id][0], size: PHOTOS[id][1].length }));
  await writeContainer({ stores: { note: 'ü' }, media }, ids.map((id) => ({ blob: blob(id) })), (u8) => { parts.push(u8.slice()); });
  return new Blob(parts);
}
function env(recs) {
  const held = new Map(recs.map((r) => [r.id, r])), meta = new Map();
  return {
    held, meta,
    media: { allIds: vi.fn(async () => [...held.keys()]), get: async (id) => held.get(id) || null, put: vi.fn(async (r) => { held.set(r.id, r); }) },
    idb: { get: async (_s, k) => meta.get(k), put: async (_s, k, v) => { meta.set(k, v); } },
  };
}

describe('healMedia', () => {
  let warn;
  beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => { warn.mockRestore(); });

  it('reads each photo and voice note out of the backup that stands behind it, and keeps all else the record says', async () => {
    const file = await backupOf(['a', 'b', 'c']);
    const e = env([recOf('a', file), recOf('b', file, { unlinked: true }), recOf('c', file, { duration: 12 })]);
    expect(await healMedia(e)).toBe(3);
    for (const id of ['a', 'b', 'c']) {
      const r = e.held.get(id);
      expect(await read(r.blob)).toEqual(PHOTOS[id][1]);
      expect(r).toMatchObject({ mime: PHOTOS[id][0], size: PHOTOS[id][1].length, created: 7, width: 3 });
      expect(r.blob.type).toBe(PHOTOS[id][0]);
    }
    expect(e.held.get('b').unlinked).toBe(true);
    expect(e.held.get('c').duration).toBe(12);
  });

  it('two backups of one size, and one photo in both: each record is read out of its own', async () => {
    const one = await backupOf(['a', 'b']), two = await backupOf(['b', 'a']);
    expect(two.size).toBe(one.size);
    const e = env([recOf('a', one), recOf('b', two)]);
    expect(await healMedia(e)).toBe(2);
    expect(await read(e.held.get('a').blob)).toEqual(PHOTOS.a[1]);
    expect(await read(e.held.get('b').blob)).toEqual(PHOTOS.b[1]);
  });

  it('what is whole is not read, let alone written, and once all is whole it never looks again', async () => {
    const own = new Blob([PHOTOS.a[1]]), e = env([recOf('a', own)]);
    const spy = vi.spyOn(Blob.prototype, 'arrayBuffer');
    expect(await healMedia(e)).toBe(0);
    expect(spy).not.toHaveBeenCalled(); spy.mockRestore();
    expect(e.media.put).not.toHaveBeenCalled();
    expect(e.meta.get(MARK)).toBe(1);
    await healMedia(e);
    expect(e.media.allIds).toHaveBeenCalledTimes(1);
  });

  it('a backup made on a phone already hurt holds only a piece of the older one: that photo is left as it is', async () => {
    const older = await backupOf(['a', 'b', 'c']);
    const file = await backupOf(['a', 'b'], { a: older.slice(0, 300) });
    const e = env([recOf('a', file), recOf('b', file)]);
    expect((await readContainer(file)).entries.length).toBe(2);
    expect(await healMedia(e)).toBe(1);
    expect(e.held.get('a').blob).toBe(file);
    expect(await read(e.held.get('b').blob)).toEqual(PHOTOS.b[1]);
    expect(e.meta.get(MARK)).toBe(1);
  });

  it('the storage ends during the pass: a dead blob holds nothing and says nothing, so nothing is called whole', async () => {
    const file = await backupOf(['a', 'b']);
    const e = env([recOf('a', new Blob([])), recOf('b', file)]);
    expect(await healMedia(e)).toBe(1);
    expect(e.meta.has(MARK)).toBe(false);
    e.held.set('a', recOf('a', file));                              // the next start reads it as it is
    expect(await healMedia(e)).toBe(1);
    expect(e.meta.get(MARK)).toBe(1);
  });

  it('one deleted while it is read stays deleted, and what was set meanwhile stays set', async () => {
    const file = await backupOf(['a', 'b']);
    const e = env([recOf('a', file), recOf('b', file)]);
    const get = e.media.get, asked = [];
    e.media.get = async (id) => { if (asked.includes(id)) { if (id === 'a') e.held.delete('a'); else e.held.set('b', recOf('b', file, { unlinked: true })); } asked.push(id); return get(id); };
    expect(await healMedia(e)).toBe(1);
    expect(e.held.has('a')).toBe(false);
    expect(e.held.get('b').unlinked).toBe(true);
    expect(await read(e.held.get('b').blob)).toEqual(PHOTOS.b[1]);
  });

  it('one that cannot be read or written stops none of the others, and the next start tries again', async () => {
    const file = await backupOf(['a', 'b', 'c']);
    const e = env([recOf('a', file), recOf('b', file), recOf('c', file)]);
    e.media.put.mockRejectedValueOnce(Object.assign(new Error('full'), { name: 'QuotaExceededError' }));
    expect(await healMedia(e)).toBe(2);
    expect(e.meta.has(MARK)).toBe(false);
    expect(await healMedia(e)).toBe(1);
    expect(await read(e.held.get('a').blob)).toEqual(PHOTOS.a[1]);
    expect(e.meta.get(MARK)).toBe(1);
  });
});
