/* block-ids (address stage, 2026-12-15): every markable block carries a permanent id in the data.
 * The tool gives ids (carried over from the committed version by content), writes them in the
 * file's own style, and the check refuses a version whose ids moved, repeat, are missing or were
 * used before. */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { listsOf, planIds, epochIds, writeIds, checkIds, alignBlocks, KEYED } from './block-ids.mjs';
import { COLLECTIONS } from '../app/src/main/assets/src/data/scripture-resolution.js';

const letterFile = (blocks) => 'var LETTERS = [\n  {\n    "id": "fx",\n    "title": "Fx",\n    "blocks": [\n' +
  blocks.map((b) => '      ' + JSON.stringify(b)).join(',\n') + '\n    ]\n  }\n];\n';
const wtlbFile = (paras) => 'var WTLB_ONE = [{"id":"fx","num":1,"paragraphs":[' + paras.map((p) => JSON.stringify(p)).join(',') + ']}];\n';
const para = (v, bid) => ({ ...(bid == null ? {} : { bid }), type: 'para', segments: [{ t: 'text', v }] });
const W = ['One said the first thing.', 'Two said the second thing.', 'Three said the third thing.', 'Four said the fourth.'];
/** Each block's id: its bid, or its index where it carries none. */
const ids = (src, path = 'fx') => listsOf(src).get(path).map((it, i) => (it.bid == null ? i : it.bid));
/** The bids written in the data (null: none, the id is the index). */
const written = (src, path = 'fx') => listsOf(src).get(path).map((it) => it.bid);

/** Assign the way the command does: plan against the committed version, write, read back. */
function assign(before, after, lock) {
  const plan = planIds(before ? listsOf(before) : null, listsOf(after), lock);
  return { src: writeIds(after, listsOf(after), plan.ids), lock: plan.lock };
}
function epoch(src, history) {
  const plan = epochIds(listsOf(src), history);
  return { src: writeIds(src, listsOf(src), plan.ids), lock: plan.lock };
}

describe('block-ids: giving ids', () => {
  it('the epoch gives each block its index, and the next free id clears the longest the list has been', () => {
    const src = letterFile(W.map((w) => para(w)));
    const e = epoch(src, { fx: 6 });
    expect(ids(e.src)).toEqual([0, 1, 2, 3]);
    expect(e.src).toBe(src); // an id that is its index is not written
    expect(e.lock).toEqual({ fx: 6 });
    expect(epoch(wtlbFile(W.map((w) => ({ align: 'justify', text: w })))).lock).toEqual({ fx: 4 });
  });

  it('writes the id in the file\'s own style and changes nothing else; an id back at its index comes out', () => {
    const v1 = letterFile(W.map((w) => para(w)));
    const src = letterFile([para('New.'), ...W.map((w) => para(w))]);
    const a = assign(v1, src, { fx: 4 });
    expect(a.src).toContain('{"bid":4,"type":"para"');
    expect(a.src.replace(/"bid":\d+,/g, '')).toBe(src);
    const pretty = (extra) => 'var L = [{\n  id: "fx",\n  blocks: [\n' + extra + '    {\n      type: "para",\n      segments: []\n    }\n  ]\n}];\n';
    expect(assign(pretty(''), pretty('    { type: "new", segments: [] },\n'), { fx: 1 }).src)
      .toContain('    {\n      bid: 0,\n      type: "para",');
    const w = assign(wtlbFile([{ align: 'center', text: 'x' }]), wtlbFile([{ align: 'center', text: 'y z' }, { align: 'center', text: 'x' }]), { fx: 1 }).src;
    expect(w).toContain('{"bid":0,"align":"center","text":"x"}');
    // The new block is removed again: the old one is back at its index and its bid comes out.
    expect(assign(w, wtlbFile([{ align: 'center', text: 'x' }]), { fx: 2 }).src).toBe(wtlbFile([{ align: 'center', text: 'x' }]));
    expect(assign(a.src, v1, { fx: 5 }).src).toBe(v1);
  });

  it('a block inserted at the top takes the next free id; every other block keeps its own', () => {
    const v1 = epoch(letterFile(W.map((w) => para(w))), { fx: 4 });
    const v2 = assign(v1.src, letterFile([para('A new first paragraph.'), ...W.map((w, i) => para(w, i))]), v1.lock);
    expect(ids(v2.src)).toEqual([4, 0, 1, 2, 3]);
    expect(written(v2.src)).toEqual([4, 0, 1, 2, 3]);
    expect(v2.lock).toEqual({ fx: 5 });
    // A generator that rewrote the file without ids gets the same answer.
    expect(ids(assign(v1.src, letterFile([para('A new first paragraph.'), ...W.map((w) => para(w))]), v1.lock).src)).toEqual([4, 0, 1, 2, 3]);
  });

  it('a block edited in place keeps its id; a removed block\'s id is never given again', () => {
    const v1 = epoch(letterFile(W.map((w) => para(w))));
    const edited = assign(v1.src, letterFile([para(W[0]), para('Two said the second thing, corrected.'), para(W[2]), para(W[3])]), v1.lock);
    expect(ids(edited.src)).toEqual([0, 1, 2, 3]);
    const dropped = assign(v1.src, letterFile([para(W[0]), para(W[1]), para(W[2])]), v1.lock);
    expect(ids(dropped.src)).toEqual([0, 1, 2]);
    const readded = assign(dropped.src, letterFile([para(W[0]), para(W[1]), para(W[2]), para('A different last word.')]), dropped.lock);
    expect(ids(readded.src)).toEqual([0, 1, 2, 4]);
    expect(written(readded.src)).toEqual([null, null, null, 4]);
  });

  it('assigning again changes nothing', () => {
    const v1 = epoch(letterFile(W.map((w) => para(w))));
    const v2 = assign(v1.src, letterFile([para('New.'), ...W.map((w) => para(w))]), v1.lock);
    expect(assign(v1.src, v2.src, v1.lock).src).toBe(v2.src);
  });

  it('pairs a run of edited blocks with the most alike old ones when a block also went in', () => {
    const t = (s) => JSON.stringify({ type: 'para', segments: [{ t: 'text', v: s }] });
    expect(alignBlocks([t('a b c d'), t('e f g h'), t('z')], [t('new words here'), t('a b c d x'), t('e f g h y'), t('z')])).toEqual([null, 0, 1, 2]);
  });

  it('a gap as long on both sides is not paired in place when its blocks match others (an insert plus a removal, or a swap)', () => {
    const t = (s) => JSON.stringify({ type: 'para', segments: [{ t: 'text', v: s }] });
    // B edited lightly, a new X went in above it and C went out: X is new, B' is still B.
    expect(alignBlocks([t('a a a'), t('b c d e f'), t('g h i j k'), t('z z z')], [t('a a a'), t('new words only'), t('b c d e f x'), t('z z z')]))
      .toEqual([0, null, 1, 3]);
    // Two lightly edited blocks swapped: each keeps its own block, never the other's.
    expect(alignBlocks([t('a a a'), t('b c d e f'), t('g h i j k'), t('z z z')], [t('a a a'), t('g h i j k y'), t('b c d e f x'), t('z z z')]))
      .toEqual([0, 2, null, 3]);
    // A gap of blocks edited in place still pairs in place, a block rewritten past recognition too.
    expect(alignBlocks([t('a a a'), t('b c d e f'), t('g h i j k'), t('z z z')], [t('a a a'), t('b c d e f x'), t('g h i j k y'), t('z z z')]))
      .toEqual([0, 1, 2, 3]);
    expect(alignBlocks([t('a a a'), t('b c d e f'), t('z z z')], [t('a a a'), t('wholly other text'), t('z z z')])).toEqual([0, 1, 2]);
  });

  it('of blocks that read the same the first is taken, so what stands between two of them keeps its own (the ✦ of a preface)', () => {
    const t = (s) => JSON.stringify({ type: 'para', segments: [{ t: 'text', v: s }] }), star = JSON.stringify({ type: 'heading', text: '✦' });
    expect(alignBlocks([t('a a a'), star, t('b c d e'), star, t('g h i j'), star, t('k l m')], [t('a a a'), star, t('b c d e x'), star, t('g h i j y'), star, t('a new one'), t('k l m n')]))
      .toEqual([0, 1, 2, 3, 4, 5, null, 6]);
  });

  it('a section the page moved keeps its ids: its unchanged blocks, and the same date line and ✦ beside them, not an alike one in its old place', () => {
    const t = (s) => JSON.stringify({ type: 'para', segments: [{ t: 'text', v: s }] }), star = JSON.stringify({ type: 'heading', text: '✦' });
    const date = t('5/31/10 From The Lord'), date2 = t('8/2/11 From The Lord');
    // Answers "Come Out and Fight Against Me" (12-31): the second excerpt moved to the top, new excerpts went in
    // with date lines that read like the old ones, and the first excerpt's opening paragraph was edited.
    const oldC = [date, t('pride of men and hate'), t('enemies of israel come forth'), star, date2, t('dark counsel without knowledge'), t('come out against me mockers'), star, t('more to follow')];
    const newC = [t('a heading'), t('5/2/07 From The Lord'), t('acolytes of satan'), star, date2, t('dark counsel without knowledge'), t('come out against me mockers'), star,
      date, t('pride of men and hate builds'), t('enemies of israel come forth'), star, t('3/19/06 From The Lord'), t('king of the north')];
    // (A ✦ closes the section before it and goes with that one, in every version alike.)
    expect(alignBlocks(oldC, newC)).toEqual([null, null, null, null, 4, 5, 6, 7, 0, 1, 2, 3, null, null]);
  });

  it('a prophecy card\'s lists are lists of their own, under the group\'s id', () => {
    const group = { type: 'prophecy-group', intro: [para('i0')], ot: { blocks: [para('o0'), para('o1')] }, nt: { blocks: [] } };
    const e = epoch(letterFile([para('top'), group]));
    expect([...listsOf(e.src).keys()]).toEqual(['fx', 'fx:1:intro', 'fx:1:ot', 'fx:1:nt']);
    expect(ids(e.src, 'fx:1:ot')).toEqual([0, 1]);
  });
});

describe('block-ids: which files', () => {
  it('every collection a reader opens and marks is a keyed file with a row in the lock', () => {
    const dir = 'app/src/main/assets/src/data/';
    const files = readdirSync(dir).filter((f) => f.endsWith('.js') && !f.includes('.test.'));
    const lock = JSON.parse(readFileSync('tools/block-ids.lock.json', 'utf8'));
    const unkeyed = [];
    for (const c of COLLECTIONS) {
      const f = files.find((x) => new RegExp('^var ' + c.globalName + ' = ', 'm').test(readFileSync(dir + x, 'utf8')));
      if (!f || !KEYED.test(dir + f) || !lock[f]) unkeyed.push(c.volKey + ' (' + (f || 'no file') + ')');
    }
    expect(unkeyed).toEqual([]);
  });
});

describe('block-ids: the check', () => {
  const v1 = epoch(letterFile(W.map((w) => para(w))), { fx: 4 });
  const run = (after, lockAfter, before = v1.src, lockBefore = v1.lock) => checkIds(before ? listsOf(before) : null, listsOf(after), lockBefore, lockAfter);

  it('passes the epoch itself against a version with no ids, and a proper insert', () => {
    expect(run(v1.src, v1.lock, letterFile(W.map((w) => para(w))), {})).toEqual([]);
    const v2 = assign(v1.src, letterFile([para('New.'), ...W.map((w) => para(w))]), v1.lock);
    expect(run(v2.src, v2.lock)).toEqual([]);
  });

  it('fails an insert made by hand that slid the ids (the old way)', () => {
    const slid = letterFile([para('New.', 0), ...W.map((w, i) => para(w, i + 1))]);
    expect(run(slid, { fx: 5 }).join('\n')).toMatch(/block 1 is the committed block 0 \(id 0\) but carries id 1/);
    expect(run(letterFile([para('New.'), ...W.map((w) => para(w))]), { fx: 5 }).join('\n')).toMatch(/carries id 1/);
  });

  it('fails an edit made by hand that reshaped every block and slid the ids with no unchanged block to tell', () => {
    const allEdited = letterFile([para('New.'), ...W.map((w) => para(w + ' Amended.'))]);
    expect(run(allEdited, { fx: 5 }).join('\n')).toMatch(/block 1 is the committed block 0 \(id 0\) but carries id 1/);
  });

  it('fails a hand edit that put a block in above an edited one and took the next one out (a gap as long on both sides)', () => {
    const slid = letterFile([para(W[0]), para('Something new entirely.'), para(W[1] + ' Amended.'), para(W[3])]);
    expect(run(slid, { fx: 5 }).join('\n')).toMatch(/block 2 is the committed block 1 \(id 1\) but carries id 2/);
  });

  it('passes a block added at the end at its index past the next free id, and fails one below it', () => {
    expect(run(letterFile([...W.map((w) => para(w)), para('New at the end.')]), { fx: 5 })).toEqual([]);
    expect(run(letterFile([...W.map((w) => para(w)), para('New at the end.')]), { fx: 7 }, v1.src, { fx: 6 }).join('\n')).toMatch(/used before/);
  });

  it('fails a repeated id, a reused id and a lock that went back', () => {
    expect(run(letterFile([...W.map((w, i) => para(w, i)), para('New.', 3)]), { fx: 5 }).join('\n')).toMatch(/on two blocks/);
    const gone = assign(v1.src, letterFile(W.slice(0, 3).map((w) => para(w))), v1.lock);
    expect(run(letterFile([...W.slice(0, 3).map((w, i) => para(w, i)), para('Other.', 3)]), { fx: 4 }, gone.src, gone.lock).join('\n'))
      .toMatch(/carries id 3, which was used before/);
    expect(run(v1.src, { fx: 3 }).join('\n')).toMatch(/went back|is in use/);
    expect(run(v1.src, {}).join('\n')).toMatch(/no row/);
  });
});
