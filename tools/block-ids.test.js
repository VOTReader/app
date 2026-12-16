/* block-ids (address stage, 2026-12-15): every markable block carries a permanent id in the data.
 * The tool gives ids (carried over from the committed version by content), writes them in the
 * file's own style, and the check refuses a version whose ids moved, repeat, are missing or were
 * used before. */
import { describe, it, expect } from 'vitest';
import { listsOf, planIds, epochIds, writeIds, checkIds, alignBlocks } from './block-ids.mjs';

const letterFile = (blocks) => 'var LETTERS = [\n  {\n    "id": "fx",\n    "title": "Fx",\n    "blocks": [\n' +
  blocks.map((b) => '      ' + JSON.stringify(b)).join(',\n') + '\n    ]\n  }\n];\n';
const wtlbFile = (paras) => 'var WTLB_ONE = [{"id":"fx","num":1,"paragraphs":[' + paras.map((p) => JSON.stringify(p)).join(',') + ']}];\n';
const para = (v, bid) => ({ ...(bid == null ? {} : { bid }), type: 'para', segments: [{ t: 'text', v }] });
const W = ['One said the first thing.', 'Two said the second thing.', 'Three said the third thing.', 'Four said the fourth.'];
const ids = (src, path = 'fx') => listsOf(src).get(path).map((it) => it.bid);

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
    const e = epoch(letterFile(W.map((w) => para(w))), { fx: 6 });
    expect(ids(e.src)).toEqual([0, 1, 2, 3]);
    expect(e.lock).toEqual({ fx: 6 });
    expect(epoch(wtlbFile(W.map((w) => ({ align: 'justify', text: w })))).lock).toEqual({ fx: 4 });
  });

  it('writes the id in the file\'s own style and changes nothing else', () => {
    const src = letterFile(W.map((w) => para(w)));
    const e = epoch(src);
    expect(e.src).toContain('{"bid":0,"type":"para"');
    expect(e.src.replace(/"bid":\d+,/g, '')).toBe(src);
    const pretty = 'var L = [{\n  id: "fx",\n  blocks: [\n    {\n      type: "para",\n      segments: []\n    }\n  ]\n}];\n';
    expect(epoch(pretty).src).toContain('    {\n      bid: 0,\n      type: "para",');
    const w = epoch(wtlbFile([{ align: 'center', text: 'x' }])).src;
    expect(w).toContain('{"bid":0,"align":"center","text":"x"}');
  });

  it('a block inserted at the top takes the next free id; every other block keeps its own', () => {
    const v1 = epoch(letterFile(W.map((w) => para(w))), { fx: 4 });
    const v2 = assign(v1.src, letterFile([para('A new first paragraph.'), ...W.map((w, i) => para(w, i))]), v1.lock);
    expect(ids(v2.src)).toEqual([4, 0, 1, 2, 3]);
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
  });

  it('assigning again changes nothing', () => {
    const v1 = epoch(letterFile(W.map((w) => para(w))));
    const v2 = assign(v1.src, letterFile([para('New.'), ...W.map((w) => para(w))]), v1.lock);
    expect(assign(v1.src, v2.src, v1.lock).src).toBe(v2.src);
  });

  it('pairs a run of edited blocks with the most alike old ones when a block also went in', () => {
    expect(alignBlocks(['a b c d', 'e f g h', 'z'], ['new words here', 'a b c d x', 'e f g h y', 'z'])).toEqual([null, 0, 1, 2]);
  });

  it('a prophecy card\'s lists are lists of their own, under the group\'s id', () => {
    const group = { type: 'prophecy-group', intro: [para('i0')], ot: { blocks: [para('o0'), para('o1')] }, nt: { blocks: [] } };
    const e = epoch(letterFile([para('top'), group]));
    expect([...listsOf(e.src).keys()]).toEqual(['fx', 'fx:1:intro', 'fx:1:ot', 'fx:1:nt']);
    expect(ids(e.src, 'fx:1:ot')).toEqual([0, 1]);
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
    expect(run(slid, { fx: 5 }).join('\n')).toMatch(/unchanged block's id changed from 0 to 1/);
  });

  it('fails a missing id, a repeated id, a reused id and a lock that went back', () => {
    expect(run(letterFile([...W.map((w, i) => para(w, i)), para('New.')]), { fx: 5 }).join('\n')).toMatch(/no id/);
    expect(run(letterFile([...W.map((w, i) => para(w, i)), para('New.', 3)]), { fx: 5 }).join('\n')).toMatch(/on two blocks/);
    const gone = assign(v1.src, letterFile(W.slice(0, 3).map((w) => para(w))), v1.lock);
    expect(run(letterFile([...W.slice(0, 3).map((w, i) => para(w, i)), para('Other.', 3)]), { fx: 4 }, gone.src, gone.lock).join('\n'))
      .toMatch(/id 3 was used before/);
    expect(run(v1.src, { fx: 3 }).join('\n')).toMatch(/went back|is in use/);
    expect(run(v1.src, {}).join('\n')).toMatch(/no row/);
  });
});
