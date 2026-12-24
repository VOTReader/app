/* check-mark-anchors (n4-02): a corpus edit that moves unchanged paragraphs to a
   new index moves readers' marks with them, since marks key on block position. */
import { describe, it, expect } from 'vitest';
import { entriesOf, shiftedEntries, KEYED } from './check-mark-anchors.mjs';

const letters = (blocks) => 'var LETTERS_X = [{ "id": "the-wide-path", "title": "T", "blocks": ' + JSON.stringify(blocks) + ' }];';
const answers = (paras) => 'var ANSWERS = [{"id":"regarding-spiritual-gifts","type":"wtlb","paragraphs":' + JSON.stringify(paras) + '}];';
const p = (t) => ({ type: 'para', segs: [{ t: 'text', v: t }] });

describe('check-mark-anchors', () => {
  it('reads letter blocks and WTLB-shaped paragraphs out of a data file', () => {
    expect(entriesOf(letters([p('a'), p('b')])).get('the-wide-path')).toHaveLength(2);
    expect(entriesOf(answers(['one', 'two', 'three'])).get('regarding-spiritual-gifts')).toHaveLength(3);
  });

  it('an inserted paragraph above unchanged ones is a shift (the c62 case)', () => {
    const s = shiftedEntries(entriesOf(answers(['one', 'two', 'three'])), entriesOf(answers(['new', 'one', 'two', 'three'])));
    expect(s).toEqual([{ id: 'regarding-spiritual-gifts', moved: 3, from: 0, to: 1 }]);
  });

  it('a removed paragraph above unchanged ones is a shift', () => {
    const s = shiftedEntries(entriesOf(letters([p('a'), p('b'), p('c')])), entriesOf(letters([p('b'), p('c')])));
    expect(s.map((x) => x.moved)).toEqual([2]);
  });

  it('an edit in place, or paragraphs added at the end, moves nothing', () => {
    const before = entriesOf(answers(['one', 'two', 'three']));
    expect(shiftedEntries(before, entriesOf(answers(['one', 'TWO fixed', 'three'])))).toEqual([]);
    expect(shiftedEntries(before, entriesOf(answers(['one', 'two', 'three', 'four'])))).toEqual([]);
    expect(shiftedEntries(before, entriesOf(answers(['one', 'two'])))).toEqual([]);
  });

  it('repeated paragraphs ("Amen") are not read as moved', () => {
    const s = shiftedEntries(entriesOf(answers(['Amen', 'x', 'Amen'])), entriesOf(answers(['y', 'Amen', 'x', 'Amen'])));
    expect(s).toEqual([{ id: 'regarding-spiritual-gifts', moved: 1, from: 1, to: 2 }]);
  });

  // sweep mw14: paragraphs inside a Bible Study prophecy card are keyed by their index IN
  // THE CARD (letter:<id>:<group block>:<intro|ot|nt|vot>:<n>, ProphecyCard), so an insert
  // inside a card moves every later card paragraph's marks; the gate only compared the
  // top-level blocks and saw one changed block, no move.
  it('a paragraph inserted inside a prophecy card is a shift of that card', () => {
    const group = (ot) => ({ type: 'prophecy-group', label: 'L', intro: [p('i')], ot: { label: 'O', blocks: ot }, nt: { label: 'N', blocks: [p('n')] }, vot: { label: 'V', blocks: [] } });
    const before = entriesOf(letters([p('top'), group([p('a'), p('b'), p('c')])]));
    const after = entriesOf(letters([p('top'), group([p('new'), p('a'), p('b'), p('c')])]));
    expect(before.get('the-wide-path:1:ot')).toHaveLength(3);
    expect(shiftedEntries(before, after)).toEqual([{ id: 'the-wide-path:1:ot', moved: 3, from: 0, to: 1 }]);
    // an edit in place inside the card is still no move
    expect(shiftedEntries(before, entriesOf(letters([p('top'), group([p('a'), p('B fixed'), p('c')])])))).toEqual([]);
  });

  // ov3-keep: c73 put "Malachi 4:4-6" above two notes under Matthew 11 that hold readers' marks; the gate did not look.
  it('a scripture note put above others in the Matthew study is a shift, in the chapter\'s list and in the verse\'s own', () => {
    const book = (cites) => 'var MATTHEW = ' + JSON.stringify({ id: 'matthew', chapters: [{ num: 11, verses: [], scriptures: cites.map(([ref, cite]) => ({ ref, cite })) }] });
    const before = entriesOf(book([['11:5', 'a'], ['11:13-14', 'b'], ['11:23', 'c']]));
    const after = entriesOf(book([['11:5', 'a'], ['11:13-14', 'new'], ['11:13-14', 'b'], ['11:23', 'c']]));
    expect(shiftedEntries(before, after)).toEqual([
      { id: 'matthew-11:panel-s', moved: 2, from: 1, to: 2 },
      { id: 'matthew-11:14-s', moved: 1, from: 0, to: 1 },
    ]);
  });

  it('covers the keyed collections and leaves the Bible translations out', () => {
    for (const f of ['volume-one', 'lords-rebuke', 'letters-flock', 'wtlb-two', 'the-blessed', 'holy-days', 'answers', 'bible-studies', 'matthew']) {
      expect(KEYED.test('app/src/main/assets/src/data/' + f + '.js'), f).toBe(true);
    }
    for (const f of ['bible-kjv', 'audio-sync', 'books']) {
      expect(KEYED.test('app/src/main/assets/src/data/' + f + '.js'), f).toBe(false);
    }
  });
});
