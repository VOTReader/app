// @ts-nocheck
/* plan-builder — picks: what they hold, in the app's own order, and what they are called. (A run's picks and the edits
   made with them: utils/plan-edit.test.js.) */
import { describe, it, expect } from 'vitest';
import { pickItems, picksTracks, picksWhole, picksName, inOrder, chapterRanges, listOf, OLD_TESTAMENT, NEW_TESTAMENT } from './plan-builder.js';
import { collectionItems, runName, LETTER_CHAIN } from './plan-catalog.js';

const b = (id, some = null) => ({ t: 'b', id, some }), l = (id, some = null) => ({ t: 'l', id, some }), s = (id, some = null) => ({ t: 's', id, some });
const two = collectionItems('two').map((it) => it.k.split(':')[1]);

describe('picks', () => {
  it('some chapters, some letters, a study; whole when nothing is left out', () => {
    expect(pickItems(b('genesis', [3, 1])).map((it) => it.k)).toEqual(['genesis:1', 'genesis:3']);
    expect(pickItems(l('two', [two[4], two[0]])).map((it) => it.t)).toEqual([collectionItems('two')[0].t, collectionItems('two')[4].t]);
    expect(pickItems(s('matthew-study', [5])).map((it) => it.k)).toEqual(['matthew:5']);
    expect(pickItems(b('jude')).length).toBe(1);
  });
  it('are read in the order the app lists them, whatever order they were tapped in', () => {
    const picks = [l('answers'), s('purity'), b('john'), l('two'), b('genesis'), l('one')];
    expect(inOrder(picks).map((p) => p.id)).toEqual(['genesis', 'john', 'one', 'two', 'purity', 'answers']);
    const [bible, rest] = picksTracks(picks);
    expect([bible.kind, bible.items[0].k, rest.kind, rest.items[0].k]).toEqual(['bible', 'genesis:1', 'letters', collectionItems('one')[0].k]);
    expect(picksTracks([l('two')]).map((t) => t.kind)).toEqual(['letters']);
    expect(picksWhole([l('two'), l('one', [two[0]]), b('john')])).toEqual(['two']);
  });
  it('have a name a reader would say', () => {
    const all = (ids) => ids.map((id) => b(id));
    expect([
      picksName(all([...OLD_TESTAMENT, ...NEW_TESTAMENT])), picksName(all(OLD_TESTAMENT)), picksName([...all(NEW_TESTAMENT), b('genesis')]), picksName(all(['ruth'])),
      picksName(all(['genesis', 'exodus', 'leviticus'])), picksName([b('genesis', [1, 2, 3, 7])]), picksName([b('ruth'), b('john'), l('two'), l('seven'), l('timothy')]),
      picksName(LETTER_CHAIN.map((v) => l(v))), picksName([l('two', [two[0]])]), picksName([l('two', two.slice(0, 2)), l('answers', [collectionItems('answers')[0].k.split(':')[1]])]), picksName([]),
    ]).toEqual(['The Bible', 'Old Testament', 'Genesis and New Testament', 'Ruth', 'Genesis to Leviticus', 'Genesis 1-3, 7', 'Ruth, John and 3 more', 'The Volumes of Truth', 'The Wide Path', '3 readings', '']);
    expect([chapterRanges([5, 1, 2, 3, 3]), listOf(['a']), listOf(['a', 'b', 'c'])]).toEqual(['1-3, 5', 'a', 'a, b and c']);
  });
  it('one psalm is "Psalm 23", and the pieces of Words To Live By are entries; a plan named before that is called so too', () => {
    const ids = (v, n) => collectionItems(v).slice(0, n).map((it) => it.k.split(':')[1]);
    const plans = [[b('psalms', [23])], [b('psalms', [23, 24])], [b('psalms', [1, 3])], [b('genesis', [1]), b('psalms', [23]), l('wtlb1', ids('wtlb1', 3))], [l('wtlb1', ids('wtlb1', 2)), l('two', two.slice(0, 1))]];
    const now = ['Psalm 23', 'Psalms 23-24', 'Psalms 1, 3', 'Genesis 1, Psalm 23 and 3 entries', '3 letters'];
    expect(plans.map(picksName)).toEqual(now);
    const was = ['Psalms 23', 'Psalms 23-24', 'Psalms 1, 3', 'Genesis 1, Psalms 23 and 3 letters', '3 letters'];
    expect(plans.map((picks, i) => runName({ plan: 'custom', name: was[i], tracks: picksTracks(picks) }))).toEqual(now);
  });
});
