// @ts-nocheck
/* answers-ranked — the Answers box ranked by the main engine (search200 h8): the engine's order, each topic
   opening on the paragraph its excerpt lands in, answersSearch's counts and source line, and the box's own
   groups whenever the engine cannot answer. The engine is a stub here; tools/answers-questions/score.mjs runs
   the real one on every title and heading. */
import { describe, it, expect, vi } from 'vitest';
import { buildAnswersIndex, answersPlainText } from './answers-search.js';
import { answersRankedSearch } from './answers-ranked.js';

const topic = (id, title, paragraphs) => ({ id, title, paragraphs: paragraphs.map((text) => ({ align: 'justify', text })) });
const FIXTURE = [
  topic('regarding-prayer', 'Regarding Prayer', [
    '_1/2/10_ **_From The Lord, Our God and Savior_**\n_The Word of The Lord Spoken to Timothy_',
    '"Pray without ceasing, for the Lord hears the _humble_ prayer."',
    '~ [From “Prayer” ~ Volume 1]',
    '✦',
    '"Watch and pray; be ready, for the hour is near."',
    '~ [From “Watch” ~ Volume 2]',
  ]),
  topic('regarding-pride', 'Regarding Pride', [
    '"The **pride** of man is a stone of stumbling; they will not pray."',
    '~ [From “Pride” ~ Volume 3]',
  ]),
  topic('regarding-patience', 'Regarding Patience', [
    '"Wait upon Me in patience, and the hour shall come."',
    '~ [From “Wait” ~ Volume 4]',
  ]),
  // A page of prose: no attribution lines, so no passages — its level-1 sections file it.
  topic('regarding-false-doctrines', 'Regarding False Doctrines', [
    '"Many false doctrines abound in the churches of men."',
    '"Test every spirit, for not every spirit is from God."',
  ]),
];
const INDEX = buildAnswersIndex(FIXTURE);
/** The doc the engine indexes for a topic: its paragraphs' words in one run. */
const docOf = (e, volumeId = 'answers') => ({ kind: 'answers', volumeId, letterId: e.id, title: e.title,
  text: e.paragraphs.map((p) => answersPlainText(p.text)).join(' ') });
const byId = (id) => FIXTURE.find((e) => e.id === id);
/** A stub engine returning these hits in this order; matchExcerpt cuts 48 chars from the first typed word. */
function engine(hits, extra = {}) {
  return {
    isCurrent: () => true,
    search: vi.fn(async () => ({ results: hits, parsedTerms: [] })),
    matchExcerpt: (text, terms) => {
      const low = text.toLowerCase();
      const at = Math.min(...terms.map((t) => low.indexOf(t)).filter((i) => i >= 0));
      return Number.isFinite(at) ? text.slice(at, at + 48) : '';
    },
    ...extra,
  };
}

describe('answersRankedSearch', () => {
  it('keeps the engine\'s order, once per topic, Answers only, and asks it kept to the collection', async () => {
    const E = engine([
      { doc: docOf(byId('regarding-patience')), terms: ['hour'] },
      { doc: docOf(byId('regarding-prayer'), 'v2'), terms: ['hour'] },
      { doc: docOf(byId('regarding-prayer')), terms: ['hour'] },
      { doc: docOf(byId('regarding-patience')), terms: ['hour'] },
    ]);
    const r = await answersRankedSearch(E, INDEX, 'what does god say about the hour');
    expect(r.groups.map((g) => g.entry.id)).toEqual(['regarding-patience', 'regarding-prayer']);
    expect(r.ranked).toBe(true);
    expect(r.words).toEqual(['hour']);
    const [q, o] = E.search.mock.calls[0];
    expect(q).toBe('what does god say about the hour');
    expect(o.scope).toEqual({ volumeId: 'answers' });
    expect(o.translation).toBeUndefined();
  });

  it('opens a topic on the paragraph its excerpt lands in, with that passage\'s source line', async () => {
    const r = await answersRankedSearch(engine([{ doc: docOf(byId('regarding-prayer')), terms: ['hour'] }]), INDEX, 'hour is near');
    const g = r.groups[0];
    expect(g.first.index).toBe(4);
    expect(g.first.src).toBe(5);
    // the box's counts where every word holds: "1 of 2 passages"
    expect([g.n, g.total, g.titleHit]).toEqual([1, 2, false]);
    expect(r.matches).toBe(1);
  });

  it('a long tail of topics that only come close is cut; one that holds the words is kept wherever it stands', async () => {
    const many = Array.from({ length: 60 }, (_, i) => topic('near-' + i, 'Topic ' + i, ['"Be still."', '~ [From “Still” ~ Volume 1]']));
    const hits = [...many, byId('regarding-pride')].map((e) => ({ doc: docOf(e), terms: [] }));
    const r = await answersRankedSearch(engine(hits), buildAnswersIndex([...many, ...FIXTURE]), 'pride');
    expect(r.groups.map((g) => g.entry.id)).toEqual([...many.slice(0, 20).map((e) => e.id), 'regarding-pride']);
  });

  it('null when the engine cannot answer: an error, a search called off, a query too short', async () => {
    expect(await answersRankedSearch(engine([], { search: async () => ({ results: [], error: 'x' }) }), INDEX, 'pray')).toBeNull();
    expect(await answersRankedSearch(engine([], { search: async () => ({ results: [], aborted: true }) }), INDEX, 'pray')).toBeNull();
    const ctl = new AbortController();
    ctl.abort();
    expect(await answersRankedSearch(engine([{ doc: docOf(byId('regarding-pride')) }]), INDEX, 'pray', { signal: ctl.signal })).toBeNull();
    expect(await answersRankedSearch(engine([]), INDEX, 'p')).toBeNull();
  });

  it('when the first excerpt cut misses, the engine is asked again with its own terms added', async () => {
    let calls = 0;
    const cut = (text, terms) => {
      const low = text.toLowerCase();
      const at = Math.min(...terms.map((t) => low.indexOf(t)).filter((i) => i >= 0));
      return Number.isFinite(at) ? text.slice(at, at + 48) : '';
    };
    const E = engine([{ doc: docOf(byId('regarding-prayer')), terms: ['watch'] }], {
      matchExcerpt: (text, terms) => (calls++ === 0 ? '' : cut(text, terms)),
    });
    const r = await answersRankedSearch(E, INDEX, 'hour is near');
    expect(calls).toBe(2);
    expect(r.groups[0].first.index).toBe(4);
  });
});
