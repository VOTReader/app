/* An index in parts (sr9, 2026-10-14; kept so since 12-23): what the page assembles, from the worker's messages or from
   the bytes they are kept as, is the index MiniSearch.loadJSON makes of the same index's JSON, and no part is large. */
import { describe, it, expect } from 'vitest';
import Whole from 'minisearch';   // (the vendored copy leaves out loadJSON and discard)
import MiniSearch from './vendor/minisearch.js';
import { indexParts, indexAssembler } from './index-transfer.js';
import { bytesOf, messagesIn } from './bytes.js';
import { atOnce } from './shares.js';

const OPTIONS = { fields: ['title', 'text'], storeFields: ['title', 'text', 'kind'], idField: 'id' };
const WORDS = ['grace', 'mercy', 'shepherd', 'still', 'waters', 'righteous', 'flourish', 'cedar', 'lebanon', 'love'];
const docs = Array.from({ length: 9000 }, (_, i) => ({
  id: 'd' + i,
  kind: i % 50 === 0 ? 'letter' : 'verse',
  title: i % 50 === 0 ? 'Letter ' + i : '',
  // a few long texts, as letters are, among many short ones
  text: Array.from({ length: i % 50 === 0 ? 4000 : 20 }, (_, k) => WORDS[(i * 3 + k * 7) % WORDS.length] + (k % 9 === 8 ? '.' : '')).join(' ') + ' w' + i,
}));

/** The page's index of these messages. */
function assembled(/** @type {Iterable<any>} */ msgs, /** @type {any} */ options = OPTIONS) {
  const asm = indexAssembler(MiniSearch, options);
  for (const m of msgs) asm.take(m);
  return asm.ms;
}
/** An index's messages once they have crossed, as postMessage clones them. */
const crossed = (/** @type {any} */ ms) => Array.from(indexParts(ms), (m) => structuredClone(m));
const kind = (/** @type {any} */ a) => Object.prototype.toString.call(a);   // (a clone's arrays are another realm's here)

describe('an index in parts', () => {
  const built = new Whole(OPTIONS);
  built.addAll(docs);
  built.discard('d7'); // a discarded document: dirtCount and the maps' gaps travel too
  const json = JSON.stringify(built);

  it.each([
    ['handed over', () => crossed(built)],
    ['kept as bytes and read back', () => messagesIn(/** @type {ArrayBuffer} */ (atOnce(bytesOf(indexParts(built))).buffer))],
  ])('%s, it is the index loadJSON makes, its words in the same order', (_how, msgs) => {
    const ms = assembled(msgs());
    const loaded = /** @type {any} */ (Whole.loadJSON(json, OPTIONS));   // its own: a search takes a discarded text's words out
    expect(JSON.stringify(ms)).toBe(JSON.stringify(loaded));
    expect([...ms._index.keys()]).toEqual([...loaded._index.keys()]);
    for (const q of ['shepherd waters', 'cedar', 'letter 450', 'w8999']) {
      expect(ms.search(q).map((/** @type {any} */ r) => r.id)).toEqual(loaded.search(q).map((/** @type {any} */ r) => r.id));
    }
    expect(ms.getStoredFields('d50')).toEqual(loaded.getStoredFields('d50'));
  });

  it('its parts are small enough to receive in a short task, the head first', () => {
    const msgs = crossed(built);
    expect(msgs[0].head).toBeTruthy();
    expect(msgs.length).toBeGreaterThan(10);
    for (const m of msgs.slice(1)) {
      if (m.part === 'index') expect(m.postings.byteLength, m.part).toBeLessThan(600000);
      else expect(JSON.stringify(m).length, m.part).toBeLessThan(600000);
    }
  });

  it('its postings are numbers, two bytes each, never an object or a Map to be read one by one', () => {
    const parts = crossed(built).filter((m) => m.part === 'index');
    expect(parts.length).toBeGreaterThan(1);
    for (const m of parts) expect(kind(m.postings)).toBe('[object Uint16Array]');
  });

  it('four bytes where a number needs them: a text past the 65,535th', () => {
    const ms = /** @type {any} */ (new MiniSearch(OPTIONS));
    ms._nextId = 65535;
    ms.addAll([{ id: 'a', kind: 'verse', title: '', text: 'grace' }, { id: 'b', kind: 'verse', title: '', text: 'grace and mercy' }]);
    const msgs = crossed(ms);
    expect(kind(msgs[msgs.length - 1].postings)).toBe('[object Uint32Array]');
    expect(assembled(msgs).search('grace').map((/** @type {any} */ r) => r.id)).toEqual(ms.search('grace').map((/** @type {any} */ r) => r.id));
  });

  it('an empty index is its head alone', () => {
    const empty = new MiniSearch(OPTIONS);
    const msgs = crossed(empty);
    expect(msgs).toHaveLength(1);
    expect(JSON.stringify(assembled(msgs))).toBe(JSON.stringify(Whole.loadJSON(JSON.stringify(empty), OPTIONS)));
  });

  it('stored fields that carry no text cross as they are', () => {
    const noText = { fields: ['title', 'text'], storeFields: ['title', 'kind'], idField: 'id' };
    const ms = new MiniSearch(noText);
    ms.addAll([{ id: 'a', kind: 'verse', title: '', text: 'grace' }, { id: 'c', kind: 'letter', title: 'Letter c', text: 'cedar' }]);
    expect(JSON.stringify(assembled(crossed(ms), noText))).toBe(JSON.stringify(Whole.loadJSON(JSON.stringify(ms), noText)));
  });

  it('a part before the head, and one it does not know, are refused', () => {
    const asm = indexAssembler(MiniSearch, OPTIONS);
    expect(asm.ms).toBeNull();
    expect(() => asm.take({ part: 'documentIds', entries: [] })).toThrow('index-transfer: a part before the head');
    asm.take(crossed(built)[0]);
    expect(() => asm.take({ part: 'bogus', entries: [] })).toThrow('index-transfer: unknown part bogus');
  });
});
