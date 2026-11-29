// @ts-nocheck — builds a stand-in meaning pack with node buffers (engine-meaning.test.js's pattern).
/* A QUESTION'S FRAME HOLDS NOTHING (search200 h9, 2026-11-04; stage-meaning.js). A question read by its frame asks of
   its subject, and two gates still read the frame as typed words: the held share that mutes the meaning (a verse
   holding "why should I fast" held the whole of "why should we fast", and the model weighed nothing), and the quote
   found on the subject ("should I leave my wine" was a quote of "should i leave my church", lacking "church").
   Fixture texts only (no bench query). */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { VotSearchMini as E } from './engine.js';
import { configureSemantic, startSemantic, resetSemantic } from './semantic.js';

const VOT_DATA = {
  STOP_WORDS: new Set(['the', 'of', 'and', 'is', 'my', 'a', 'to', 'in', 'he', 'that', 'his', 'for', 'i', 'you', 'it', 'not', 'your', 'we', 'do', 'who',
    'what', 'why', 'should', 'will', 'how', 'can', 'are', 'on', 'at', 'by', 'all', 'him', 'they', 'them', 'these', 'as', 'when']),
  STOP_WORDS_TRIMMED: new Set(['the', 'of', 'and', 'is', 'my', 'a', 'to', 'in', 'he', 'that', 'his', 'for', 'i', 'you', 'it', 'not', 'your', 'we', 'do',
    'are', 'on', 'at', 'by', 'him', 'they', 'them', 'these', 'as']),
  SYNONYM_MAP: {}, BOOK_ABBREVS: {}, BOOK_DISPLAY: {}, NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {}, COMMANDS: [], COMMAND_MAP: {},
  VOLUME_TOKEN_MAP: {},
  VOLUME_COLLECTIONS: [{ id: 'v1', screen: 'vot-one-letter', dataVar: 'LETTERS_V1', prefaceVar: null, label: 'Volume One' }],
  OT_BOOK_IDS: [], NT_BOOK_IDS: [], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const letter = (id, num, title, v) => ({ id, num, title, blocks: [{ segments: [{ v }] }] });
const GLOBALS = {
  BOOKS: {},
  LETTERS_V1: [
    // the frame and the subject's one word, all in one passage
    letter('why', 1, 'The Child', 'Why should I fast? Can I bring him back again? I shall go to him, but he shall not return to me.'),
    // what the stand-in model says the question means, without the typed word
    letter('secret', 2, 'In Secret', 'Humble your soul in secret before the Lord, and He who sees in secret rewards you openly.'),
    // the frame with the subject one word off, lacking the subject's own word
    letter('wine', 3, 'The Trees', 'Leave my wine? I will not leave my wine, which cheers both God and men, nor my oil.'),
    // what the model says that question means
    letter('separate', 4, 'Come Out', 'Come out from among them and be separate, says the Lord, and touch not the unclean thing.'),
    // the subject's word, alone
    letter('hall', 5, 'The Hall', 'The church met in the hall at dawn, and sang, and went home.'),
    ...Array.from({ length: 10 }, (_, k) => letter('day' + k, 10 + k, 'Days ' + k, 'The people went out to the fields at dawn and came home at dusk, and the seasons turned. '.repeat(3))),
  ],
};
const UNITS = [[0, 'why'], [1, 'secret'], [2, 'wine'], [3, 'separate']];
const KEYS = UNITS.map((u) => 'v1/' + u[1]);
/** What the stand-in model says the query means: {unit name: weight}. */
const said = { near: {} };
function meantVector() {
  const v = new Float32Array(UNITS.length);
  for (const [name, w] of Object.entries(said.near)) v[UNITS.findIndex((u) => u[1] === name)] = w;
  return v;
}
function standInModel() {
  const dim = UNITS.length;
  const q = new Int8Array(UNITS.flatMap((_, i) => UNITS.map((__, j) => (i === j ? 127 : 0))));
  const units = Buffer.concat([
    Buffer.from(q.buffer), Buffer.from(new Float32Array(UNITS.map(() => 1 / 127)).buffer),
    Buffer.from(new Uint32Array(UNITS.map((u) => u[0])).buffer), Buffer.from(new Int32Array(UNITS.map(() => 0)).buffer),
  ]);
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const model = Buffer.from('stand-in');
  const man = { version: 1, model: 'm.onnx', modelSha256: sha(model), queryPrefix: '', dim, count: UNITS.length, units: 'u.bin', unitsSha256: sha(units), ort: 'ort/', files: [], keys: KEYS };
  const files = { 'semantic/manifest.json': Buffer.from(JSON.stringify(man)), 'semantic/vocab.txt': Buffer.from('[PAD]\n'), 'semantic/u.bin': units, 'semantic/m.onnx': model, 'semantic/ort/ort-wasm-simd-threaded.wasm': Buffer.from(''), 'semantic/ort/ort-wasm-simd-threaded.mjs': Buffer.from('') };
  const ort = {
    env: { wasm: {} },
    Tensor: class {},
    InferenceSession: { create: async () => ({ inputNames: ['input_ids'], outputNames: ['h'], run: async () => ({ h: { data: meantVector() } }) }) },
  };
  configureSemantic({
    url: (p) => 'mem:' + p,
    load: async (p) => { const b = files[p]; if (!b) throw new Error('missing ' + p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
    importModule: async () => ort,
  });
}
const ids = (r) => r.results.map((x) => x.doc.letterId);

describe('a question\'s frame holds nothing (search200 h9)', () => {
  let prev;
  beforeAll(async () => {
    prev = window.VotSearchData;
    window.VotSearchData = VOT_DATA;
    for (const k of Object.keys(GLOBALS)) globalThis[k] = GLOBALS[k];
    resetSemantic();
    await E.init();
  }, 60000);
  afterAll(() => {
    window.VotSearchData = prev;
    for (const k of Object.keys(GLOBALS)) delete globalThis[k];
    resetSemantic();
  });
  beforeEach(async () => {
    standInModel();
    await startSemantic();
  });

  it('"why should we fast": a passage holding the frame with the subject is no query held, and the model is read', async () => {
    said.near = { secret: 1 };
    expect(ids(await E.search('why should we fast'))[0]).toBe('secret');
  });

  it('"should i leave my church": a first holding the subject one word off, without its own word, is no quote found', async () => {
    said.near = { separate: 1 };
    expect(ids(await E.search('should i leave my church'))[0]).toBe('separate');
  });

  it("the frame's words typed with no question are a search of words: the order they give stands", async () => {
    said.near = { secret: 1 };
    expect(ids(await E.search('fast should why'))[0]).toBe('why');
  });
});
