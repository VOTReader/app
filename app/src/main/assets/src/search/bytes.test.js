/* Messages kept as bytes (12-23): read back, each is what it was, its numbers as the arrays they were. */
import { describe, it, expect } from 'vitest';
import { bytesOf, messagesIn } from './bytes.js';
import { atOnce } from './shares.js';

const bytes = (/** @type {any[]} */ messages) => /** @type {ArrayBuffer} */ (atOnce(bytesOf(messages)).buffer);
const kind = (/** @type {any} */ a) => Object.prototype.toString.call(a);

describe('messages kept as bytes', () => {
  it('come back as they were, in order, each kind of array its own', () => {
    const messages = [
      { head: { nextId: 3, averageFieldLength: [0.5, 12.25], fieldIds: { title: 0, text: 1 } } },
      { part: 'storedFields', entries: [[0, { text: 'Lamb of God — “Behold”, ✦', n: 3 }], [1, {}]] },
      { part: 'index', terms: ['grace', 'é'], postings: Uint16Array.of(1, 1, 65535) },
      { part: 'store', store: { base: Int32Array.of(-1, 7), from: Uint32Array.of(0, 4294967295), sId: 0, keys: Float64Array.of(9007199254740991, 0.5), none: new Uint32Array(0) } },
      { part: 'last' },
    ];
    const back = [...messagesIn(bytes(messages))];
    expect(back).toEqual(messages);
    expect(kind(back[2].postings)).toBe('[object Uint16Array]');
    expect(['base', 'from', 'keys', 'none'].map((k) => kind(back[3].store[k]))).toEqual(['[object Int32Array]', '[object Uint32Array]', '[object Float64Array]', '[object Uint32Array]']);
  });

  it('a view of a larger array is kept as what it shows, and comes back with nothing else behind it', () => {
    const all = Uint32Array.of(9, 1, 2, 3, 9);
    const [back] = messagesIn(bytes([{ a: all.subarray(1, 4) }]));
    expect(Array.from(back.a)).toEqual([1, 2, 3]);
    expect(back.a.buffer.byteLength).toBe(12);   // what crosses to the page with it
  });

  it('none is nothing; one cut short is refused', () => {
    expect([...messagesIn(bytes([]))]).toEqual([]);
    const whole = bytes([{ part: 'a' }, { part: 'b', n: Uint32Array.of(1, 2, 3) }]);
    const read = messagesIn(whole.slice(0, whole.byteLength - 4));
    expect(read.next().value).toEqual({ part: 'a' });
    expect(() => read.next()).toThrow('cut short');
  });
});
