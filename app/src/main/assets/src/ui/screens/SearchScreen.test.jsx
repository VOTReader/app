// @ts-nocheck -- the app's globals
/* The Search page as a reader uses it: he types, taps and comes back, on the real engine and a small library. Whatever he types, the page
   shows texts or says why not; a list he is reading stays as it is; and what he taps is what opens. */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { library } from '../../search/small-library.fixture.js';
import { VotSearchMini as E } from '../../search/engine.js';
import { srchGroupKey, srchSortCanonical, SRCH_CANONICAL_BOOK_INDEX } from '../../utils/search.js';
import { SrchCard } from '../components/SrchCard.jsx';
import { SrchGroup } from '../components/SrchGroup.jsx';
import { SrchSnippet } from '../components/SrchSnippet.jsx';
import { SearchScreen } from './SearchScreen.jsx';

const DAY = 'For I tell you the truth, ALL have entered in! Yes, you reside in the Day of The Lord, you walk in the Day of Troubles already.';
const G = {
  SrchCard, SrchGroup, SrchSnippet, srchGroupKey, srchSortCanonical, SRCH_CANONICAL_BOOK_INDEX, SRCH_KIND_LABEL: {},
  SRCH_GROUP_META: { bible: { label: 'The Bible', order: 1 }, v1: { label: 'Volume One', order: 2 }, flock: { label: 'Little Flock', order: 3 }, answers: { label: 'Answers', order: 4 } },
  SRCH_QUICK_PICKS: { volumes: 'Joy|Hope|Rest|Peace|Grief|Worry|Pets', scriptures: 'Psalm 91|Giants|Manna' },
  ScreenLayout: ({ navChildren, children }) => <div className="screen-scroll">{navChildren}{children}</div>,
};
beforeAll(async () => {
  library({
    bible: {
      psalms: { 23: ['The LORD is my shepherd; I shall not want.'], 136: Array.from({ length: 24 }, (_, i) => 'His mercy endures forever: ' + (i + 1) + '.') },
      john: { 3: { 16: 'For God so loved the world that He gave His only begotten Son.', 17: 'For God did not send His Son to condemn.' } },
    },
    v1: [{ title: 'The Wide Path', text: 'The wide path is not My path, says The Lord.' }, { title: 'The Humble', text: 'My mercy is upon the humble.' }],
    flock: [{ title: 'The Valley of Discontent', text: DAY }],
    answers: [{ title: 'Regarding the Day of The Lord', text: DAY }],
  });
  await E.rebuild();
});

let opened, asked, kept;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  opened = []; asked = []; kept = [];
  for (const k of Object.keys(G)) vi.stubGlobal(k, G[k]);
  vi.stubGlobal('VotSearchMini', E);
  vi.stubGlobal('getRecentSearches', () => kept);
  vi.stubGlobal('addRecentSearch', (q) => (kept = [q, ...kept]));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

/** The page in the app's hands: the query, the tab and the place are kept above it, as use-search.js does. */
function App({ typed = '', tab = 'all', from = null, history = true }) {
  const [query, setQuery] = React.useState(typed), [searchCorpus, setTab] = React.useState(tab), [scope, setScope] = React.useState(null);
  return <SearchScreen query={query} onQueryChange={setQuery} settings={{ searchCorpus, historyEnabled: history }} onSettingsChange={(_k, v) => setTab(v)} searchContext={from} searchScope={scope}
    onToggleScope={() => setScope((s) => (s ? null : from))} onSelect={(...what) => opened.push(what)} onCommand={(c) => asked.push(c)} onBack={() => {}} />;
}
const rest = async (ms = 1400) => { for (let left = ms; left > 0; left -= 700) await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(left, 700)); }); };
const box = () => document.querySelector('input');
const type = async (q, ms) => { fireEvent.change(box(), { target: { value: q } }); await rest(ms); };
const search = async (q, as) => { cleanup(); const page = render(<App {...as} />); await type(q); return page; };
const tap = async (name, within = 'button') => { const el = [...document.querySelectorAll(within)].find((b) => b.textContent.replace(/\u00a0/g, ' ').match(name)); if (!el) throw new Error('nothing to tap: ' + name); fireEvent.click(el); await rest(); };
/** What a screen reader hears of it, which is what the page says. */
const said = () => document.querySelector('[role="status"]').textContent;
const all = (what) => [...document.querySelectorAll(what)].map((e) => e.textContent.replace(/\u00a0/g, ' '));
/** The cards, each by its name. */
const cards = () => all('.srch-card-ref');
/** What the engine gives comes when the test says: `come()`. */
function late(method, gives = E[method]) {
  const waiting = [];
  vi.spyOn(E, method).mockImplementation((...of) => new Promise((done) => { waiting.push(() => done(gives.apply(E, of))); }));
  return { come: async (n = 0) => { await act(async () => { waiting[n](); }); await rest(); }, asked: () => waiting.length };
}

describe('whatever is typed', () => {
  it.each([
    ['a word', 'begotten', /1 in the Bible/, 'John 3:16'], ['a slip', 'shepard', /shepherd.*shepard/, 'Psalm 23:1'], ['a word no text has, beside one', 'zorbplex humble', /zorbplex/, 'The Humble'],
    ['a question', 'what is the wide path?', /wide path/, 'The Wide Path'], ['a place', 'john 3:16', /John 3:16/, 'John 3:16'], ['a verse that is not there', 'john 3:99', /3:99.*17 verses/, 'John 3'], ['a chapter that is not there', 'john 45', /John 45/, 'John'],
    ['a word of no text', 'zorbplex', /zorbplex/], ['small words alone', 'the', /the.*another word/], ['no word at all', '\u{1F64F}', /type a word/i],
  ])('%s: "%s"', async (_what, q, says, first) => {
    await search(q);
    expect(said()).toMatch(says);
    expect(cards()[0]).toBe(first);
  });

  it('a search that failed says so, and the next one is answered', async () => {
    vi.spyOn(E, 'search').mockRejectedValueOnce(new Error('no index'));
    await search('humble');
    expect(said()).toMatch(/no index/);
    await type('the humble');
    expect(cards()).toEqual(['The Humble']);
  });

  it('that nothing is found is not said while he still types', async () => {
    await search('humble');
    await type('zorb', 300);
    expect(cards()).toEqual(['The Humble']);
    await type('zorbplex');
    expect([cards(), said()]).toEqual([[], expect.stringMatching(/zorbplex/)]);
  });

  it('as he types on the page keeps still: what was said and shown stays until the next answer, and a subject until he rests', async () => {
    await search('humble');
    const now = () => [...all('.srch-line'), ...cards()], humble = await E.search('humble'), other = await E.search('begotten');
    const answer = vi.spyOn(E, 'search').mockResolvedValue({ ...humble, asked: { topic: 'stealing', side: null } });
    await search('my roommate steals');
    expect(now()).toEqual(['Showing stealing. Search all the words', 'The Humble']);
    answer.mockReturnValue(new Promise(() => {}));
    await type('my roommate steals f', 400);
    expect(now()).toEqual(['Showing stealing. Search all the words', 'The Humble']);
    answer.mockResolvedValue(other);
    await type('my roommate steals from m', 400);
    expect(now()).toEqual(['Showing stealing. Search all the words', 'The Humble']);
    await rest();
    expect(now()).toEqual(['John 3:16']);
    vi.restoreAllMocks();
  });

  it('a slow answer to what he typed before does not take the place of the newer one', async () => {
    const answer = late('search');
    await search('humble');
    await type('shepherd');
    await answer.come(1);
    await answer.come(0);
    expect(cards()).toEqual(['Psalm 23:1']);
  });

  it('an index still being built is said; a place opens meanwhile, and the words are answered as it comes', async () => {
    const state = vi.spyOn(E, 'getState').mockReturnValue({ ready: false }), built = late('init'), answer = late('search');
    await search('humble');
    expect(document.body.textContent).toMatch(/getting search ready/i);
    state.mockRestore();
    await built.come();
    await answer.come();
    expect([cards(), answer.asked()]).toEqual([['The Humble'], 1]);
  });

  it('a side whose texts did not load is named, not called empty, and is there once it loads', async () => {
    const found = await E.search('mercy');
    vi.spyOn(E, 'search').mockResolvedValueOnce({ ...found, results: found.results.filter((r) => r.doc.kind !== 'verse'), without: ['scriptures'] });
    vi.spyOn(E, 'init').mockResolvedValue(true);
    await search('mercy');
    expect([said(), cards()]).toEqual([expect.stringMatching(/couldn.t load the Bible/i), ['The Humble']]);
    await tap('Try again');
    expect(said()).toBe('24 in the Bible, 1 in the Volumes.');
  });
});

describe('the cards', () => {
  it('All has the best of both sides, and the way to all of each, ten at a time', async () => {
    await search('mercy');
    expect(all('[role="tab"]')).toEqual(['All', 'Bible 24', 'Volumes 1']);
    expect([cards().length, cards().filter((c) => c === 'The Humble').length]).toEqual([5, 1]);
    await tap(/^All 24/);
    expect([cards().length, cards().every((c) => /^Psalm 136/.test(c))]).toEqual([10, true]);
    await tap(/more/); await tap(/more/);
    expect(cards()).toHaveLength(24);
    await tap(/^Volumes/, '[role="tab"]');
    expect(cards()).toEqual(['The Humble']);
  });

  it('opened from a book or a collection, a tab is that place alone', async () => {
    await search('the lord', { from: { kind: 'volume', volumeId: 'v1', label: 'Volume One' } });
    await tap(/^Volume One/, '[role="tab"]');
    expect(cards()).toEqual(['The Wide Path']);
  });

  it('a passage printed twice is one card, its letter’s, with the way to the other', async () => {
    await search('day of the lord troubles');   // (the search itself has the topic first)
    expect([cards()[0], cards().includes('Regarding the Day of The Lord')]).toEqual(['The Valley of Discontent', false]);
    await tap(/Also in Answers/);
    await tap(/^Regarding the Day/);
    expect(opened[0][0].doc.title).toBe('Regarding the Day of The Lord');
  });
  it.each(['day of the lord', 'what is the day of the lord', 'regarding the day of the lord'])('but a topic asked for by its name is its own, with the letter under it: "%s"', async (q) => {
    await search(q);
    expect([cards()[0], cards().includes('The Valley of Discontent')]).toEqual(['Regarding the Day of The Lord', false]);
    await tap(/Also in Little Flock/);
    await tap(/^The Valley/);
    expect(opened[0][0].doc.title).toBe('The Valley of Discontent');
  });

  it('a text that comes late goes under what he is reading; a verse in another Bible’s words, at the top while he is there', async () => {
    const found = await E.search('humble'), more = (await E.search('shepherd')).results;
    for (const [what, ready, scrolled, then] of [['meaningLater', 'whenMeaningReady', 0, ['The Humble', 'Psalm 23:1']], ['othersLate', 'whenWordings', 0, ['Psalm 23:1', 'The Humble']], ['othersLate', 'whenWordings', 300, ['The Humble', 'Psalm 23:1']]]) {
      const model = late(ready, () => true);
      vi.spyOn(E, 'search').mockResolvedValueOnce({ ...found, [what]: true }).mockResolvedValue({ ...found, results: [...more, ...found.results] });
      await search('humble');
      expect(cards()).toEqual(['The Humble']);
      document.querySelector('.screen-scroll').scrollTop = scrolled;
      await model.come();
      expect([what, scrolled, ...cards()]).toEqual([what, scrolled, ...then]);
      vi.restoreAllMocks();
    }
  });

  it('a line in another tongue, its Bible on the way: nothing is shown for it until that is there', async () => {
    const found = await E.search('humble'), bible = late('whenWordings', () => true);
    vi.spyOn(E, 'search').mockResolvedValueOnce({ ...found, results: [], comes: true }).mockResolvedValue(found);
    await search('humble');
    expect([cards(), document.body.textContent.includes('Searching…')]).toEqual([[], true]);
    await bible.come();
    expect(cards()).toEqual(['The Humble']);
    vi.restoreAllMocks();
  });
});

describe('what he picks', () => {
  it('opens with the words that found it, and the search is kept for next time', async () => {
    await search('the humble');
    await tap(/^The Humble/, '.srch-card');
    expect(opened).toEqual([[expect.objectContaining({ doc: expect.objectContaining({ title: 'The Humble' }) }), ['humble'], 'the humble', ['the']]]);
    expect(kept).toEqual(['the humble']);
  });
  it('a search that found nothing is not kept, nor any with History off', async () => {
    for (const [q, history] of [['zorbplex', true], ['humble', false]]) {
      await search(q, { history });
      fireEvent.keyDown(box(), { key: 'Enter' });
      expect([q, kept]).toEqual([q, []]);
    }
  });

  it('Enter opens a place typed by its reference, pressed before the answer too, and never words he may choose from', async () => {
    for (const [q, wait, opens] of [['john 3:16', 1400, ['John 3:16']], ['john 3:17', 0, ['John 3:17']], ['humble', 1400, []], ['john', 1400, []]]) {
      opened = [];
      await search('psalm 23');
      await type(q, wait);
      fireEvent.keyDown(box(), { key: 'Enter' });
      await rest();
      expect([q, opened.map(([card]) => card.__label)]).toEqual([q, opens]);
    }
  });

  it('a title offered as he types opens at a tap', async () => {
    await search('the wi');
    await tap(/^The Wide Path/, '[role="option"]');
    expect(opened[0][0].doc.title).toBe('The Wide Path');
  });

  it('a shortcut does its thing once, and leaves the box empty', async () => {
    await search('/home');
    expect([asked, box().value]).toEqual([['home'], '']);
  });
});

it('Back to a search finds it as it was left: its list at once, as far as he had opened it, and nothing searched again', async () => {
  const left = await search('mercy', { tab: 'scriptures' });
  await tap(/^Bible/, '[role="tab"]');
  await tap(/more/);
  left.unmount();
  const again = vi.spyOn(E, 'search');
  render(<App typed="mercy" tab="scriptures" />);
  expect(cards()).toHaveLength(20);
  await rest();
  expect([cards().length, again.mock.calls.length]).toEqual([20, 0]);
});
