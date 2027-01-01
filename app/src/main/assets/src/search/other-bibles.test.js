/* What another translation words as typed, in its place on the page (other-bibles.js, Corbin 2026-12-31: "if there's a word for
   word match for a different translation, that's okay and expected and should be handled with grace"). His own list keeps its
   order and every letter its place; the others' verses come among his. Synthetic texts only. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** The page's worker, for the searches that ask it. @type {any} */ let worker = null;
vi.mock('./worker-client.js', () => ({ searchWorker: () => worker }));
/** @type {typeof import('./other-bibles.js')} */ let B;
beforeEach(async () => { vi.resetModules(); worker = null; B = await import('./other-bibles.js'); });
afterEach(() => vi.useRealTimers());

/** @typedef {[string, number, number]} Place */
const verse = (/** @type {string} */ place, /** @type {any} */ more = {}) => ({ doc: { kind: 'verse', place }, ...more });
const letter = (/** @type {string} */ place, /** @type {any} */ more = {}) => ({ doc: { kind: 'letter', place }, ...more });
const other = (/** @type {string} */ place, /** @type {any} */ more = {}) => ({ place: /** @type {Place} */ (place.split(' ')), in: 'net', text: `the NET's ${place}, and what more it says there`, how: 'line', cov: 1, span: 6, names: [], ...more });
/** The list with what the others found, for a line of six words, four of them telling; `says`: his texts that say it. */
function placed(/** @type {any[]} */ results, /** @type {any[]} */ found, /** @type {any} */ { says = [], ...more } = {}) {
  const has = (/** @type {any} */ e) => says.includes(e.doc.place);
  return B.withOthers(results, found, {
    long: true, few: false, words: 6, telling: 4, lacks: '', own: () => 'nkjv', key: (e) => e.doc.place, keyOf: (p) => p.join(' '),
    entry: (f) => verse(f.place.join(' ')), holds: has, all: has, worth: (p) => Number(p[1]) || 0, begins: () => 0, ...more,
  });
}
const order = (/** @type {any[]} */ list) => list.map((e) => e.doc.place + (e.wording ? ' ' + e.wording : ''));
const verses = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => verse('his ' + (i + 1)));

describe('where another Bible’s verse stands', () => {
  it('a line no verse of his own says: it leads, in the words it was found by, before the letter that quotes it', () => {
    const list = placed([letter('L 1'), verse('b 1')], [other('a 9')], { says: ['L 1'] });
    expect(order(list)).toEqual(['a 9 net', 'L 1', 'b 1']);
    expect(list[0]).toMatchObject({ wording: 'net', words: 'the NET\'s a 9, and what more it says there', close: true, says: true });
  });

  it('five of them at most, the most read first; the rest among his verses', () => {
    const list = placed([letter('L 1'), verse('b 1')], [1, 2, 3, 4, 5, 6, 7].map((n) => other('a ' + n)));
    expect(order(list)).toEqual(['a 7 net', 'a 6 net', 'a 5 net', 'a 4 net', 'a 3 net', 'L 1', 'a 2 net', 'a 1 net', 'b 1']);
  });

  it('of two read as much, the one that begins with the line first', () => {
    expect(order(placed([verse('b 1')], [other('a 8'), other('c 8', { text: 'And so it begins, and what more is said' })], { begins: (/** @type {string} */ t) => (t.startsWith('And so') ? 9 : 0) }))).toEqual(['c 8 net', 'a 8 net', 'b 1']);
  });

  it('of two, the one that says it by itself before one read a little more whose sentence goes on', () => {
    expect(order(placed([verse('b 1')], [other('a 9'), other('c 8', { stands: 2 })]))).toEqual(['c 8 net', 'a 9 net', 'b 1']);
  });

  it('a letter whose name is what he typed stays first', () => {
    expect(order(placed([letter('L 1', { titled: true }), verse('b 1')], [other('a 9')]))).toEqual(['L 1', 'a 9 net', 'b 1']);
  });

  it('his own Bible says the line: the others come after the last of his that says it', () => {
    const list = placed([verse('b 1'), letter('L 1'), verse('b 2'), verse('b 3')], [other('a 9')], { says: ['b 1', 'b 2', 'L 1'] });
    expect(order(list)).toEqual(['b 1', 'L 1', 'b 2', 'a 9 net', 'b 3']);
  });

  it('a short line a letter says keeps the letter first; else one verse leads', () => {
    expect(order(placed([letter('L 1'), verse('b 1')], [other('a 9'), other('a 8')], { long: false, says: ['L 1'] }))).toEqual(['L 1', 'a 9 net', 'a 8 net', 'b 1']);
    expect(order(placed([letter('L 1'), verse('b 1')], [other('a 9'), other('a 8')], { long: false }))).toEqual(['a 9 net', 'L 1', 'a 8 net', 'b 1']);
    // (...when it had it: a verse his own search has first is not put behind the letter for being found again)
    expect(order(placed([verse('a 9'), letter('L 1'), verse('b 1')], [other('a 9')], { long: false, says: ['L 1'] }))).toEqual(['a 9 net', 'L 1', 'b 1']);
    // (a study says it because it quotes a Bible)
    const study = { doc: { kind: 'bible-study', place: 'S 1' } };
    expect(order(placed([study, verse('b 1')], [other('a 9')], { long: false, says: ['S 1'] }))).toEqual(['a 9 net', 'S 1', 'b 1']);
  });

  it('a verse that is the line and no more leads, before his own that only has it in it and a letter that says it ("Thou shalt not kill.")', () => {
    const whole = other('a 2', { text: 'One two three four five six.' }), own = (/** @type {string} */ text) => { const v = verse('b 1'); v.doc.text = text; return v; };
    expect(order(placed([own('One two three four five six of them, said the king to his servant.'), letter('L 1')], [other('a 9'), whole], { long: false, says: ['b 1', 'L 1'] }))).toEqual(['a 2 net', 'b 1', 'L 1', 'a 9 net']);
    expect(order(placed([own('One two three four five six!'), letter('L 1')], [other('a 9'), whole], { long: false, says: ['b 1', 'L 1'] }))).toEqual(['b 1', 'L 1', 'a 9 net', 'a 2 net']);
  });

  it('the name of a story, which a verse elsewhere says too: after his own first five ("fruits of the spirit")', () => {
    expect(order(placed([letter('L 1'), ...verses(6)], [other('a 9')], { long: false, aside: true }))).toEqual(['L 1', 'his 1', 'his 2', 'his 3', 'his 4', 'his 5', 'a 9 net', 'his 6']);
  });

  it('a verse of his list another Bible words so is there once, in those words; the KJV’s mark goes', () => {
    const list = placed([letter('L 1'), verse('b 1', { terms: ['keep'], kjvWording: true }), verse('b 2')], [other('b 1', { names: ['yahweh'] })]);
    expect(order(list)).toEqual(['b 1 net', 'L 1', 'b 2']);
    expect(list[0].kjvWording).toBeUndefined();
    expect(list[0].terms).toEqual(['keep', 'yahweh']);
  });

  it('...and shows his own words when his own Bible says it as well', () => {
    const [first] = placed([verse('b 1')], [other('b 1', { in: 'nkjv' })]);
    expect(first.wording).toBeUndefined();
  });

  it('nothing goes further down for being found twice', () => {
    const list = placed([verse('b 1'), verse('b 2'), verse('b 3'), verse('b 4')], [other('b 1'), other('a 9')], { says: ['b 3'] });
    expect(order(list)).toEqual(['b 1 net', 'b 2', 'b 3', 'a 9 net', 'b 4']);
  });
});

describe('a line with a slip, and words apart', () => {
  it('the line with its slips stands after what holds more of it, a letter before the verse it quotes only when it holds more', () => {
    const near = other('a 9', { how: 'near', cov: 0.8 });
    expect(order(placed([letter('L 1', { held: 0.95 }), verse('b 1', { held: 0.5 })], [near]))).toEqual(['L 1', 'a 9 net', 'b 1']);
    expect(order(placed([letter('L 1', { held: 0.81 }), verse('b 1')], [near]))).toEqual(['a 9 net', 'L 1', 'b 1']);
  });

  it('...and never lower than his own search had it', () => {
    const near = other('b 1', { how: 'near', cov: 0.8 });
    expect(order(placed([verse('b 1'), letter('L 1', { held: 0.95 })], [near]))).toEqual(['b 1 net', 'L 1']);
  });

  it('words standing close together are the line with gaps: one verse leads', () => {
    expect(order(placed([letter('L 1'), verse('b 1')], [other('a 9', { how: 'words', span: 8 }), other('a 8', { how: 'words', span: 20 })]))).toEqual(['a 9 net', 'L 1', 'a 8 net', 'b 1']);
  });

  it('words far apart add three verses at most, the most read, below his own first five, and those keep his words', () => {
    const list = placed(verses(7), [1, 2, 3, 4].map((n) => other('a ' + n, { how: 'words', span: 30 })));
    expect(order(list)).toEqual(['his 1', 'his 2', 'his 3', 'his 4', 'his 5', 'a 4', 'a 3', 'a 2', 'his 6', 'his 7']);
  });

  it('two words far apart add nothing', () => {
    const his = verses(3);
    expect(placed(his, [other('a 9', { how: 'words', span: 30 })], { telling: 2 })).toBe(his);
  });

  describe('a word no verse of his has', () => {
    const word = { words: 1, telling: 1, few: true, long: false }, said = (/** @type {string} */ at) => other(at, { how: 'words', span: 1 });

    it('and no letter: one leads, the most read', () => {
      expect(order(placed([letter('L 1'), verse('b 1')], [said('a 1'), said('a 9')], { ...word, lacks: 'texts' }))).toEqual(['a 9 net', 'L 1', 'a 1 net', 'b 1']);
    });

    it('but a letter: the letter stays first, and they are the first of the verses ("expanse")', () => {
      expect(order(placed([letter('L 1'), letter('L 2')], [said('a 1'), said('a 9')], { ...word, lacks: 'verses' }))).toEqual(['L 1', 'L 2', 'a 9 net', 'a 1 net']);
      expect(order(placed([letter('L 1'), verse('b 1')], [said('a 9')], { ...word, lacks: 'verses' }))).toEqual(['L 1', 'a 9 net', 'b 1']);
    });

    it('and a subject the Bible speaks of in other words: its own verses first, unless the word is in few', () => {
      const topic = () => [verse('t 1', { byTopic: true }), letter('L 1', { byTopic: true }), verse('t 2', { byTopic: true }), verse('b 1')];
      expect(order(placed(topic(), [1, 2, 3, 4].map((n) => said('a ' + n)), { ...word, lacks: 'texts' }))).toEqual(['t 1', 'L 1', 't 2', 'a 4 net', 'a 3 net', 'a 2 net', 'a 1 net', 'b 1']);
      expect(order(placed(topic(), [said('a 9')], { ...word, lacks: 'texts' }))).toEqual(['a 9 net', 't 1', 'L 1', 't 2', 'b 1']);
      // (a letter has the word: its subject is what the letter speaks of, "abortion", and an old Bible's sense of it no answer)
      expect(order(placed([letter('L 1'), ...topic()], [said('a 9')], { ...word, lacks: 'verses' }))).toEqual(['L 1', 't 1', 'L 1', 't 2', 'a 9 net', 'b 1']);
      // (letters that are only like it, by meaning, do not lead)
      expect(order(placed([letter('L 0', { byMeaning: true }), ...topic()], [1, 2, 3, 4].map((n) => said('a ' + n)), { ...word, lacks: 'texts' })).slice(0, 3)).toEqual(['t 1', 'L 0', 'L 1']);
    });
  });

  it('a word or two in a row is a subject: his first ten verses stay', () => {
    const list = placed(verses(12), [other('a 9')], { few: true, long: false, says: ['his 1'] });
    expect(order(list).indexOf('a 9 net')).toBe(10);
  });
});

describe('asking the other Bibles', () => {
  const ask = { typed: 'the lord will keep thy light', own: 'nkjv', ownNew: 'nkjv', small: ['the', 'will'] };
  const say = (/** @type {string} */ id, /** @type {string} */ text) => [id, text, 0, text.split(' ').length];
  const found = (/** @type {any[]} */ ...says) => ({ line: [{ place: ['psalms', 1, 1], says }], words: [], near: [], weight: [] });

  it('shows a verse in the one that prints most of it as typed; of two, in the best known', async () => {
    B.setWordings({ find: () => /** @type {any} */ (found(say('net', 'The LORD will keep your light'), say('kjv', 'The LORD will keep thy light'), say('ebr', 'Yahweh will keep thy light'))) });
    expect(await /** @type {any} */ (B.askOthers(ask))()).toEqual({ found: [{ place: ['psalms', 1, 1], in: 'kjv', text: 'The LORD will keep thy light', how: 'line', cov: 1, span: 6, stands: 1, names: ['lord'] }] });
    B.setWordings({ find: () => /** @type {any} */ (found(say('net', 'The LORD will keep thy light'), say('kjv', 'The LORD will keep thy light'))) });
    expect((await /** @type {any} */ (B.askOthers(ask))()).found[0].in).toBe('net');
  });

  it('asks for a line’s near ones with the other forms of its words, and for no words nothing', () => {
    /** @type {any[]} */ const asked = [];
    B.setWordings({ find: (a) => { asked.push(a); return { line: [], words: [], near: [], weight: [] }; } });
    void B.askOthers(ask);
    void B.askOthers({ ...ask, typed: 'thy light' });
    expect(asked.map((a) => a.forms && a.forms.length)).toEqual([5, undefined]);
    expect(B.askOthers({ ...ask, typed: ' — ' })).toBeNull();
  });

  it('a last word that may be "the" is not asked for: his own Bible has that one, and another’s "that" would show ("in the beginning was t")', () => {
    /** @type {string[]} */ const asked = [];
    B.setWordings({ find: (a) => { asked.push(a.typed); return { line: [], words: [], near: [], weight: [] }; } });
    for (const end of [' t', ' th', ' tha', ' the']) void B.askOthers({ ...ask, typed: 'he keeps thy light' + end });
    expect(asked).toEqual(['he keeps thy light', 'he keeps thy light', 'he keeps thy light tha', 'he keeps thy light the']);
  });

  it('a question of two telling words is no line of another Bible with slips in it ("who can eat the passover")', () => {
    /** @type {any[]} */ const asked = [];
    B.setWordings({ find: (a) => { asked.push(!!a.forms); return { line: [], words: [], near: [], weight: [] }; } });
    for (const typed of ['who can keep the light', 'he can keep the light', 'who can keep the light burning']) void B.askOthers({ ...ask, typed }, null, new Set(['the', 'who', 'can', 'he']));
    expect(asked).toEqual([false, true, true]);
  });

  describe('a line with slips in it', () => {
    /** What is shown of the verses that hold most of `typed`: each with the share of its words it has. */
    const near = async (/** @type {string} */ typed, /** @type {Array<[string, number, string]>} */ ...verses) => {
      B.setWordings({ find: () => /** @type {any} */ ({ line: [], words: [], near: verses.map(([place, mass, text]) => ({ place: place.split(' '), mass, says: [say('net', text)] })), weight: typed.split(' ').map(() => 1) }) });
      return (await /** @type {any} */ (B.askOthers({ ...ask, typed }))()).found.map((/** @type {any} */ f) => f.place.join(' '));
    };

    it('a question is said by a verse that asks too, or by one with nearly every word of it', async () => {
      expect(await near('when is Jesus coming back', ['a', 1, 'When he heard that Jesus had come back from Judea to Galilee, he went to him'])).toEqual([]);
      expect(await near('when is Jesus coming back', ['b', 1, 'When, they said, is he, Jesus, to come back from Judea to Galilee?'])).toEqual(['b']);
      expect(await near('when we heard Jesus had come back', ['a', 1, 'When he heard that Jesus had come back from Judea to Galilee, he went to him'])).toEqual(['a']);
    });

    it('a verse that lacks some of the words leads only when it is further ahead of one that has them all', async () => {
      const lambs = 'Simon, said Jesus, do you love Me? Feed My lambs.', sheep = 'Do you love Me, Simon? Jesus said to him, Feed My sheep and lambs now.', far = 'Lambs now feed there, said one of my men of the love which Jesus had for Simon.';
      expect(await near('Simon Jesus love feed my lambs now', ['c', 0.86, lambs])).toEqual(['c']);
      expect(await near('Simon Jesus love feed my lambs now', ['d', 1, sheep], ['c', 0.86, lambs])).toEqual([]);
      expect(await near('Simon Jesus love feed my lambs now', ['e', 1, far], ['c', 0.86, lambs])).toEqual(['c']);
    });
  });

  /** A worker that answers when it is told to. */
  function slowWorker() {
    /** @type {any} */ const w = { asked: [], request: (/** @type {string} */ op, /** @type {any} */ data) => new Promise((ok, no) => { w.asked.push({ op, data }); w.answer = ok; w.fail = no; }) };
    return (worker = w);
  }

  it('waits two seconds for the Bibles to be read, once; then they come later, and say when', async () => {
    vi.useFakeTimers();
    const w = slowWorker();
    B.setWordingsSource('semantic/wordings-0.bin');
    const wait = B.askOthers(ask);
    expect(w.asked[0]).toMatchObject({ op: 'wordings', data: { ask: { typed: ask.typed } } });
    const first = /** @type {any} */ (wait)();
    await vi.advanceTimersByTimeAsync(1999);
    let done = false;
    void first.then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await first).toEqual({ found: [], late: true });
    // the next key does not wait again
    const second = /** @type {any} */ (B.askOthers(ask))();
    await vi.advanceTimersByTimeAsync(0);
    expect(await second).toEqual({ found: [], late: true });
    const ready = B.whenWordings();
    w.answer({ answer: found(say('kjv', 'The LORD will keep thy light')) });
    expect(await ready).toBe(true);
    // the same search again has the answer that was late, and asks nobody
    const asked = w.asked.length;
    expect((await /** @type {any} */ (B.askOthers(ask))()).found[0].in).toBe('kjv');
    expect(w.asked).toHaveLength(asked);
  });

  it('the file of an earlier build goes once this one is read, never before', async () => {
    const w = slowWorker(), at = (/** @type {string} */ f) => String(new URL('semantic/' + f, document.baseURI));
    const kept = new Set(['wordings-old.bin', 'wordings-0.bin', 'units-1.bin'].map(at));
    vi.stubGlobal('caches', { open: async () => ({ keys: async () => [...kept].map((url) => ({ url })), delete: async (/** @type {any} */ r) => kept.delete(r.url) }) });
    B.setWordingsSource('semantic/wordings-0.bin');
    B.readyWordings();
    await new Promise((go) => { setTimeout(go, 0); });
    expect(kept.size).toBe(3);
    w.answer({ answer: null });
    await vi.waitFor(() => expect([...kept]).toEqual(['wordings-0.bin', 'units-1.bin'].map(at)));
    vi.unstubAllGlobals();
  });

  it('an answer slower than the page waits for it is not asked for over and over', async () => {
    vi.useFakeTimers();
    const w = slowWorker();
    B.setWordingsSource('semantic/wordings-0.bin');
    B.readyWordings();
    w.answer({ answer: null });
    await vi.advanceTimersByTimeAsync(0);
    const slow = /** @type {any} */ (B.askOthers(ask))();
    await vi.advanceTimersByTimeAsync(500);
    expect(await slow).toEqual({ found: [], late: true });
    let ready = false;
    void B.whenWordings().then(() => { ready = true; });
    await vi.advanceTimersByTimeAsync(60000);
    expect(ready).toBe(false);
    w.answer({ answer: found(say('kjv', 'The LORD will keep thy light')) });
    await vi.advanceTimersByTimeAsync(0);
    expect(ready).toBe(true);
  });

  it('a file that cannot be read leaves the search to his own Bible', async () => {
    const w = slowWorker();
    B.setWordingsSource('semantic/wordings-0.bin');
    const wait = B.askOthers(ask);
    w.fail(new Error('no signal'));
    expect(await /** @type {any} */ (wait)()).toEqual({ found: [] });
    expect(await B.whenWordings()).toBe(false);
  });

  it('asks nobody without a worker or a file', () => {
    expect(B.askOthers(ask)).toBeNull();
    slowWorker();
    expect(B.askOthers(ask)).toBeNull();
  });
});
