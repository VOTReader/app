/* search/stand-in-model.fixture.js — a stand-in for the on-device model, for the tests of what the engine does with a
   meaning (its loading has semantic.test.js). Every passage has a number of its own, so a test says what the query means
   by naming passages: { garment: 1, creator: 0.9 }. */
import { configureSemantic } from './semantic.js';

const text = (/** @type {string} */ s) => new TextEncoder().encode(s);

/**
 * @param {string[]} keys  the texts, by unitKey (semantic.js docUnitKey)
 * @param {Array<[number, string, number?]>} passages  each: its text's place in `keys`, a name, where it starts
 * @param {() => Record<string, number> | Promise<Record<string, number>>} near  what the query means, by passage name
 * @param {typeof configureSemantic} [configure]  of the semantic.js the engine under test holds
 * @param {string} [subject]  what it hears in every search that means some passage
 */
export function standInModel(keys, passages, near, configure = configureSemantic, subject = '') {
  const n = passages.length;
  const dim = Math.ceil(n / 8) * 8;   // (nearest.wat reads eight numbers at a time)
  const own = new Int8Array(n * dim);
  for (let i = 0; i < n; i++) own[i * dim + i] = 127;
  const columns = [own, new Float32Array(n).fill(1 / 127), new Uint32Array(passages.map((p) => p[0])), new Int32Array(passages.map((p) => p[2] || 0))];
  // no sha256 named: the loader checks none
  const subjects = subject && { names: [subject], rows: btoa('\x7f'.repeat(dim) + '\0'.repeat(dim)), by: [0.1, 0.1], plus: [0, 0] };   // (its own row, and that of none)
  const man = { version: 1, model: 'm.onnx', queryPrefix: '', dim, count: n, units: 'u.bin', ort: 'ort/', files: [], keys, subjects };
  /** @type {Record<string, Uint8Array>} */
  const files = {
    'manifest.json': text(JSON.stringify(man)), 'vocab.txt': text('[PAD]\n'), 'u.bin': Uint8Array.from(columns.flatMap((c) => [...new Uint8Array(c.buffer)])), 'm.onnx': text('stand-in'),
    'ort/ort-wasm-simd-threaded.wasm': text('runtime'), 'ort/ort-wasm-simd-threaded.mjs': text('runtime'),
  };
  const run = async () => {
    const data = new Float32Array(dim);
    for (const [name, w] of Object.entries(await near())) data[passages.findIndex((p) => p[1] === name)] = w;
    return { h: { data } };
  };
  configure({
    url: (p) => 'mem:' + p,
    load: async (p) => { const b = files[p.replace('semantic/', '')]; if (!b) throw new Error('missing ' + p); return b.slice().buffer; },
    importModule: async () => ({ env: { wasm: {} }, Tensor: class {}, InferenceSession: { create: async () => ({ inputNames: ['input_ids'], outputNames: ['h'], run }) } }),
  });
}
