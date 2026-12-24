/* The warm index handed over in parts (sr9, 2026-10-14): what the page assembles from the worker's parts
   is the index MiniSearch.loadJSON makes from the same JSON, and no part is large. */
import { describe, it, expect, vi } from 'vitest';
import MiniSearch from './vendor/minisearch.js';
import { postIndex, liveIndex, indexAssembler, indexJSONParts } from './index-transfer.js';

const OPTIONS = { fields: ['title', 'text'], storeFields: ['title', 'text', 'kind'], idField: 'id' };
const WORDS = ['grace', 'mercy', 'shepherd', 'still', 'waters', 'righteous', 'flourish', 'cedar', 'lebanon', 'love'];
const docs = Array.from({ length: 9000 }, (_, i) => ({
  id: 'd' + i,
  kind: i % 50 === 0 ? 'letter' : 'verse',
  title: i % 50 === 0 ? 'Letter ' + i : '',
  // a few long texts, as letters are, among many short ones
  text: Array.from({ length: i % 50 === 0 ? 4000 : 20 }, (_, k) => WORDS[(i * 3 + k * 7) % WORDS.length] + (k % 9 === 8 ? '.' : '')).join(' ') + ' w' + i,
}));

/** What the page has of an index (its parsed JSON, or liveIndex of one) once the parts have crossed, as postMessage clones them. */
function handOver(/** @type {any} */ ix, /** @type {any} */ options = OPTIONS) {
  const msgs = /** @type {any[]} */ ([]);
  postIndex(ix, (m) => msgs.push(structuredClone(m)));
  const asm = indexAssembler(MiniSearch, options);
  for (const m of msgs) asm.take(m);
  return { ms: asm.ms, msgs };
}

describe('index-transfer', () => {
  const built = new MiniSearch(OPTIONS);
  built.addAll(docs);
  built.discard('d7'); // a discarded document: dirtCount and the maps' gaps travel too
  const json = JSON.stringify(built);

  it('assembles the index loadJSON makes, its words in the same order', () => {
    const { ms } = handOver(JSON.parse(json));
    const loaded = MiniSearch.loadJSON(json, OPTIONS);
    expect(JSON.stringify(ms)).toBe(JSON.stringify(loaded));
    expect([.../** @type {any} */ (ms)._index.keys()]).toEqual([.../** @type {any} */ (loaded)._index.keys()]);
    for (const q of ['shepherd waters', 'cedar', 'letter 450', 'w8999']) {
      expect(ms.search(q).map((r) => r.id)).toEqual(loaded.search(q).map((r) => r.id));
    }
    expect(ms.getStoredFields('d50')).toEqual(loaded.getStoredFields('d50'));
  });

  it('posts parts small enough to receive in a short task', () => {
    const { msgs } = handOver(JSON.parse(json));
    expect(msgs[0].head).toBeTruthy();
    expect(msgs.length).toBeGreaterThan(10);
    for (const m of msgs.slice(1)) {
      if (m.part === 'index') expect(m.postings.byteLength, m.part).toBeLessThan(600000);
      else expect(JSON.stringify(m).length, m.part).toBeLessThan(600000);
    }
  });

  it('sends the postings as numbers, never as an object or a Map to be read one by one', () => {
    const { msgs } = handOver(JSON.parse(json));
    const parts = msgs.filter((m) => m.part === 'index');
    expect(parts.length).toBeGreaterThan(1);
    for (const m of parts) expect(Object.prototype.toString.call(m.postings)).toBe('[object Uint32Array]');   // another realm's, once cloned
  });
});

/* An index just built on the worker is handed over from its own maps (search200 h8, 2026-11-04): what the page assembles
   is the index a restore of its JSON makes. */
describe('a live index', () => {
  const built = new MiniSearch(OPTIONS);
  built.addAll(docs);
  built.discard('d7');

  it('assembles the index loadJSON makes of its JSON, in the parts of a restore', () => {
    const { ms, msgs } = handOver(liveIndex(built));
    const json = JSON.stringify(built);
    const loaded = MiniSearch.loadJSON(json, OPTIONS);
    expect(JSON.stringify(ms)).toBe(JSON.stringify(loaded));
    for (const q of ['shepherd waters', 'cedar', 'letter 450', 'w8999']) expect(ms.search(q).map((/** @type {any} */ r) => r.id)).toEqual(loaded.search(q).map((r) => r.id));
    expect(msgs.map((m) => m.part)).toEqual(handOver(JSON.parse(json)).msgs.map((m) => m.part));
  });
});

/* The warm index written a slice at a time (measure:s22, 2026-10-29): JSON.stringify(ms) was one ~580 ms task on
   the S22 after a cold build. The parts, joined, are the JSON it writes, and a write another index overtook stops. */
describe('indexJSONParts', () => {
  const built = new MiniSearch(OPTIONS);
  built.addAll(docs);
  built.discard('d7');

  it('writes, a slice at a time, the JSON JSON.stringify writes', async () => {
    let t = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (t += 1));   // 1 ms a reading
    let turns = 0;
    try {
      const parts = /** @type {string[]} */ (await indexJSONParts(built, { sliceMs: 8, turn: async () => { turns++; } }));
      expect(parts.length).toBeGreaterThan(10);
      expect(turns).toBe(parts.length - 1);
      const json = parts.join('');
      expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(built)));
      const loaded = MiniSearch.loadJSON(json, OPTIONS);
      for (const q of ['shepherd waters', 'cedar', 'letter 450', 'w8999']) {
        expect(loaded.search(q).map((r) => r.id)).toEqual(built.search(q).map((r) => r.id));
      }
    } finally { clock.mockRestore(); }
  });

  it('is dropped when another index comes in', async () => {
    let t = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (t += 1));
    try {
      expect(await indexJSONParts(built, { sliceMs: 8, turn: async () => {}, live: () => false })).toBeNull();
    } finally { clock.mockRestore(); }
  });
});

/* Edge cases (votreader-tests-7 item 5): empty indexes, stored fields without text, another version's
   JSON, unknown parts, and indexJSONParts defaults / late drops. Small indexes throughout — the 9000-doc
   suites above already prove the part sizes. */
describe('index-transfer edges', () => {
  const smallDocs = [
    { id: 'a', kind: 'verse', title: '', text: 'grace and mercy' },
    { id: 'b', kind: 'verse', title: '', text: 'still waters' },
    { id: 'c', kind: 'letter', title: 'Letter c', text: 'cedar of lebanon' },
  ];

  function smallIndex() {
    const ms = new MiniSearch(OPTIONS);
    ms.addAll(smallDocs);
    return ms;
  }

  it('hands over an empty index as the head alone, read or built', () => {
    const empty = new MiniSearch(OPTIONS);
    const json = JSON.stringify(empty);
    for (const ix of [JSON.parse(json), liveIndex(empty)]) {
      const { ms, msgs } = handOver(ix);
      expect(msgs).toHaveLength(1);
      expect(JSON.stringify(ms)).toBe(JSON.stringify(MiniSearch.loadJSON(json, OPTIONS)));
    }
  });

  it('posts stored fields that carry no text, read or built', () => {
    const js = JSON.parse(JSON.stringify(smallIndex()));
    delete js.storedFields['0'].text;
    js.storedFields['1'].text = 42;
    js.storedFields['2'] = null;
    expect(JSON.stringify(handOver(js).ms)).toBe(JSON.stringify(MiniSearch.loadJS(js, OPTIONS)));
    const noText = { fields: ['title', 'text'], storeFields: ['title', 'kind'], idField: 'id' };
    const ms = new MiniSearch(noText);
    ms.addAll(smallDocs);
    expect(JSON.stringify(handOver(liveIndex(ms), noText).ms)).toBe(JSON.stringify(MiniSearch.loadJSON(JSON.stringify(ms), noText)));
  });

  it('refuses the JSON of another version before it posts anything (the page reads it itself then)', () => {
    const js = JSON.parse(JSON.stringify(smallIndex()));
    js.serializationVersion = 1;
    const msgs = /** @type {any[]} */ ([]);
    expect(() => postIndex(js, (m) => msgs.push(m))).toThrow('index-transfer: version 1');
    expect(msgs).toEqual([]);
  });

  it('refuses a part before the head, and one it does not know', () => {
    const asm = indexAssembler(MiniSearch, OPTIONS);
    expect(asm.ms).toBeNull();
    expect(() => asm.take({ part: 'documentIds', entries: [] })).toThrow('index-transfer: a part before the head');
    postIndex(liveIndex(smallIndex()), asm.take);
    expect(asm.ms.search('cedar').map((/** @type {any} */ r) => r.id)).toEqual(['c']);
    expect(() => asm.take({ part: 'bogus', entries: [] })).toThrow('index-transfer: unknown part bogus');
  });

  it('writes JSON with the default live, slice and turn', async () => {
    const ms = smallIndex();
    const parts = /** @type {string[]} */ (await indexJSONParts(ms));
    expect(JSON.parse(parts.join(''))).toEqual(JSON.parse(JSON.stringify(ms)));
  });

  it('turns with the default timer when no turn is given', async () => {
    const fake = {
      _documentCount: 200,
      _nextId: 200,
      _documentIds: new Map(Array.from({ length: 200 }, (_, i) => [i, 'd' + i])),
      _fieldIds: { title: 0, text: 1 },
      _fieldLength: new Map(),
      _avgFieldLength: [1, 2],
      _storedFields: new Map(),
      _dirtCount: 0,
      _index: new Map(),
    };
    let t = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (t += 1));
    try {
      const parts = /** @type {string[]} */ (await indexJSONParts(fake, { sliceMs: 1 }));
      expect(parts.length).toBeGreaterThan(1);
      expect(JSON.parse(parts.join('')).documentCount).toBe(200);
    } finally { clock.mockRestore(); }
  });

  it('leaves out a member JSON leaves out (undefined)', async () => {
    const fake = {
      _documentCount: 2,
      _nextId: 2,
      _documentIds: new Map([[0, 'd0'], [1, undefined]]),
      _fieldIds: { title: 0, text: 1 },
      _fieldLength: new Map([[0, [1, 3]], [1, [0, 2]]]),
      _avgFieldLength: [0.5, 2.5],
      _storedFields: new Map([[0, { title: '', text: 'grace' }], [1, undefined]]),
      _dirtCount: 0,
      _index: new Map([['grace', new Map([[1, new Map([[0, 1]])]])]]),
    };
    const parts = /** @type {string[]} */ (await indexJSONParts(fake, { sliceMs: 8, turn: async () => {} }));
    const parsed = JSON.parse(parts.join(''));
    expect(parsed.documentIds).toEqual({ 0: 'd0' });
    expect(parsed.storedFields).toEqual({ 0: { title: '', text: 'grace' } });
  });

  it('is dropped in each later phase, not only the first', async () => {
    const entries = (/** @type {(i: number) => any} */ make) => new Map(Array.from({ length: 200 }, (_, i) => [i, make(i)]));
    const fake = {
      _documentCount: 200,
      _nextId: 200,
      _documentIds: entries((i) => 'd' + i),
      _fieldIds: { title: 0, text: 1 },
      _fieldLength: entries(() => [1, 2]),
      _avgFieldLength: [1, 2],
      _storedFields: entries((i) => ({ title: '', text: 't' + i })),
      _dirtCount: 0,
      _index: new Map(Array.from({ length: 200 }, (_, i) => ['w' + i, new Map([[1, new Map([[i, 1]])]])])),
    };
    // 1 ms a clock reading, 1 ms slices: a turn (and a live check) every 64 entries.
    // documentIds turns are live calls 1-3, fieldLength 4-6, storedFields 7-9, index 10-12.
    for (const failAt of [5, 8, 11]) {
      let t = 0;
      let calls = 0;
      const clock = vi.spyOn(performance, 'now').mockImplementation(() => (t += 1));
      try {
        const parts = await indexJSONParts(fake, { sliceMs: 1, turn: async () => {}, live: () => ++calls < failAt });
        expect(parts, `failAt ${failAt}`).toBeNull();
        expect(calls).toBe(failAt);
      } finally { clock.mockRestore(); }
    }
  });
});
