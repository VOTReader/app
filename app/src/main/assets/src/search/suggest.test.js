/* The thing itself, offered while its name is typed (suggest.js): a text by its title, a verse by its words, a story by
   its heading, a passage, a book, a place of the app, the word on its way. A tiny index of the shape MiniSearch keeps. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { suggest, suggestNames } from './suggest.js';
import { setWorth, topicKey } from './worth.js';

const V = (/** @type {string} */ bookId, /** @type {number} */ chapterNum, /** @type {number} */ verseNum, /** @type {string} */ ref, /** @type {string} */ text, heading = '') => ({ kind: 'verse', corpus: 'scriptures', bookId, chapterNum, verseNum, ref, text, heading });
const T = (/** @type {string} */ kind, /** @type {string} */ title, /** @type {string} */ ref, more = {}) => ({ kind, corpus: 'volumes', title, ref, text: '', ...more });
const DOCS = [
  V('psalms', 23, 1, 'Psalms 23:1', 'A Psalm of David. The LORD is my shepherd; I shall not want.', 'The LORD the Shepherd of His People'),
  V('exodus', 20, 8, 'Exodus 20:8', '“Remember the Sabbath day, to keep it holy.', 'The Ten Commandments'),
  V('exodus', 20, 9, 'Exodus 20:9', 'Six days you shall labor and do all your work,', 'The Ten Commandments'),
  V('psalms', 23, 2, 'Psalms 23:2', 'I, the LORD, search the heart; when men are cast down, and you say, exaltation will come!'),
  V('genesis', 1, 3, 'Genesis 1:3', 'Then God said, “Let there be light”; and there was light.', 'The History of Creation'),
  T('letter', 'God Speaks About The Sabbath', 'Volume Two · Letter 4'),
  T('holy-day', 'The Sabbath Rest', 'Holy Days'),
  T('letter', 'The Sabbath Rest', 'Volume Three · Letter 9'),
  T('bible-study', 'Grace and Law — Sabbath Keeping', 'Study'),
  T('wtlb', 'Love, Love, Love', 'Words To Live By 12'),
  T('letter', 'Blessed Are The Meek', 'Volume One · Letter 2'),
];
const word = (/** @type {string} */ w, /** @type {number} */ uses, field = 1) => [w, new Map([[field, new Map(Array.from({ length: uses }, (_, i) => [i, 1]))]])];
const INDEX = [word('sabbath', 60), word('sabbaths', 5), word('light', 200), word('lightning', 12), word('the', 900), word('forgotten', 90), word('forgive', 60)];
const ms = {
  _storedFields: new Map(DOCS.map((d, i) => [i, d])), _fieldIds: { title: 0, text: 1 },
  _index: { atPrefix: (/** @type {string} */ p) => INDEX.filter(([w]) => String(w).startsWith(p)) },
};
const TABLES = {
  STOP_WORDS_TRIMMED: new Set(['the', 'of']), SYNONYM_MAP: {}, WORD_NUMS: { ten: 10 }, EVERYDAY: { bragging: 'boasting' },
  NAMED_PASSAGES: [
    { keys: ['sermon on the mount'], bookId: 'matthew', chapter: 5, chapterEnd: 7 }, { keys: ['noahs ark', "noah's ark"], bookId: 'genesis', chapter: 6, verseStart: 9 },
    { keys: ['ten commandments'], bookId: 'exodus', chapter: 20, verseStart: 1, verseEnd: 17 }, { keys: ['psalm 23'], bookId: 'psalms', chapter: 23 },
    { keys: ['green pastures'], bookId: 'psalms', chapter: 23, verseStart: 2 },
  ],
  BOOK_ABBREVS: { gen: 'genesis', genesis: 'genesis', exodus: 'exodus', ex: 'exodus' }, BOOK_DISPLAY: { genesis: 'Genesis', exodus: 'Exodus', matthew: 'Matthew', psalms: 'Psalms' },
};
const PLACES = [{ label: 'Bookmarks', names: 'my bookmarks', go: 'bookmarks-index' }, { label: 'Volume Three', names: 'volume 3,v3', go: 'vot-three-index' }];
/** @type {any} */ let had;
/** @type {ReturnType<typeof suggestNames>} */ let names;
beforeAll(() => {
  had = window.VotSearchData;
  /** @type {any} */ (window).VotSearchData = TABLES;
  // Psalm 23:1 and Exodus 20:8 are known well; Genesis 1:3 and Exodus 20:9 hardly
  setWorth({ worth: { psalms: [...Array(22).fill(''), 'zz'], exodus: [...Array(19).fill(''), '0000000z0'], genesis: ['001'] }, topics: { [topicKey('forgive')]: '0.1.1', [topicKey('sabbath')]: '1.20.8' } });
  names = suggestNames(ms);
});
afterAll(() => { window.VotSearchData = had; setWorth(null); });
const offer = (/** @type {string} */ q, more = {}) => suggest(q, { ms, names, places: PLACES, ...more });
const said = (/** @type {string} */ q, more = {}) => offer(q, more).map((s) => s.kind + ': ' + s.label + ' | ' + s.hint);

describe('suggestNames: what an index can be asked for by name', () => {
  it('each title once, a copy giving way to its original; each heading; the verses known well', () => {
    expect(names.titles.map((n) => n.label)).toEqual(['God Speaks About The Sabbath', 'The Sabbath Rest', 'Sabbath Keeping', 'Love, Love, Love', 'Blessed Are The Meek']);
    expect(names.titles[1].doc.ref).toBe('Volume Three · Letter 9');
    expect(names.headings.map((n) => n.doc.ref)).toEqual(['Psalms 23:1', 'Exodus 20:8', 'Genesis 1:3']);
    expect(names.verses.map((n) => n.doc.ref)).toEqual(['Psalms 23:1', 'Exodus 20:8', 'Psalms 23:2']);
  });
});

describe('suggest', () => {
  it('nothing for no letters, or one', () => {
    expect([offer(''), offer(' '), offer('s')]).toEqual([[], [], []]);
  });
  it('a few letters: the word, the texts named so, the verse read for it, and never the same place twice', () => {
    expect(said('sab')).toEqual(['word: Sabbath | Search the word', 'verse: Remember the Sabbath day, to keep it holy | Exodus 20:8',
      'title: Sabbath Keeping | Study', 'title: The Sabbath Rest | Volume Three · Letter 9', 'title: God Speaks About The Sabbath | Volume Two · Letter 4']);
  });
  it('a word whole already is not offered again; of the words that start so, the one readers ask about; one the texts lack', () => {
    expect(offer('sabbath').some((s) => s.kind === 'word')).toBe(false);
    expect(offer('forg')[0]).toMatchObject({ kind: 'word', label: 'Forgive', query: 'forgive' });
    expect(offer('brag')[0]).toMatchObject({ kind: 'word', query: 'bragging' });
    expect(offer('ten')[0]).toMatchObject({ kind: 'passage', label: 'Ten Commandments', hint: 'Exodus 20:1-17' });
  });
  it('a whole word is itself, not the start of another: "Easter" is not "The Eastern Tribes"; its own forms are offered', () => {
    const docs = [V('joshua', 22, 1, 'Joshua 22:1', 'Then Joshua called the Reubenites', 'The Eastern Tribes Return Home'), T('letter', 'The Lightning', 'Volume Six \u00b7 Letter 1'), T('letter', 'Walk in the Light', 'Volume Six \u00b7 Letter 2'),
      T('letter', 'Parables', 'Volume Six \u00b7 Letter 3')];
    const said = [word('easter', 12), word('eastern', 9), word('light', 200), word('lightning', 12), word('parable', 9), word('parables', 6)];
    const small = { ...ms, _storedFields: new Map(docs.map((d, i) => [i, d])), _index: { atPrefix: (/** @type {string} */ p) => said.filter(([w]) => String(w).startsWith(p)) } };
    const at = { ms: small, names: suggestNames(small) };
    const labels = (/** @type {string} */ q) => suggest(q, at).filter((s) => s.kind !== 'word').map((s) => s.label);
    expect([labels('easte'), labels('easter'), labels('the easter'), labels('home easter')]).toEqual([['The Eastern Tribes Return Home'], [], [], []]);
    expect([labels('ligh').length, labels('light'), labels('the light'), labels('lightn')]).toEqual([2, ['Walk in the Light'], ['Walk in the Light'], ['The Lightning']]);
    expect(labels('parable')).toEqual(['Parables']);
  });
  it('a passage by its name as it is written, never by a reference; a book; a place of the app by any of its names', () => {
    expect(said('sermon on')).toEqual(['passage: Sermon on the Mount | Matthew 5-7']);
    expect(said("noah's")).toEqual(["passage: Noah’s Ark | Genesis 6:9"]);
    expect(said('psalm 2')).toEqual([]);
    expect(said('green pas'), 'one of the Psalms is a psalm').toEqual(['passage: Green Pastures | Psalm 23:2']);
    expect(said('gen')[0]).toBe('book: Genesis | Book');
    expect(offer('volume 3')[0]).toMatchObject({ kind: 'place', label: 'Volume Three', go: 'vot-three-index' });
    expect(offer('bookm')[0]).toMatchObject({ kind: 'place', go: 'bookmarks-index' });
  });
  it('a story and the heading it starts at, of the same name, are offered once (12-25)', () => {
    /** @type {any} */ (window).VotSearchData = { ...TABLES, NAMED_PASSAGES: [{ keys: ['david kills goliath'], bookId: '1samuel', chapter: 17 }] };
    const told = suggestNames({ ...ms, _storedFields: new Map([V('1samuel', 17, 41, '1 Samuel 17:41', 'So the Philistine came, and began drawing near to David.', 'David Kills Goliath'), V('mark', 6, 45, 'Mark 6:45', 'Immediately He made His disciples get into the boat.', 'David Kills Goliath')].map((d, i) => [i, d])) });
    expect(suggest('david k', { ms: null, names: told }).map((s) => s.kind + ' ' + s.at)).toEqual(['passage 1samuel 17:1', 'heading mark 6:45']);
    /** @type {any} */ (window).VotSearchData = TABLES;
  });
  it('a verse and a heading say where they are in the page\'s words', () => {
    const where = (/** @type {any} */ d) => 'at ' + d.ref;
    expect(offer('the lord is my', { where })[0].hint).toBe('at Psalms 23:1');
    expect(offer('the lord the shep', { where }).find((s) => s.kind === 'heading')?.hint).toBe('at Psalms 23:1');
  });
  it('a line of a verse, from where one of its clauses starts, shown from there', () => {
    expect(said('the lord is my')[0]).toBe('verse: The LORD is my shepherd | Psalms 23:1');
    expect([said('the lord search')[0], said('exaltation will')[0]], 'a word or two before it stay, more do not').toEqual(['verse: I, the LORD, search the heart | Psalms 23:2', 'verse: Exaltation will come | Psalms 23:2']);
    expect(offer('then god said'), 'a verse hardly known is not offered by its words').toEqual([]);
  });
  it('a line that says the word typed comes before one where it only begins another ("love me", "love mercy")', () => {
    const two = { ...ms, _storedFields: new Map([V('psalms', 23, 1, 'Psalms 23:1', 'To love mercy.'), V('exodus', 20, 8, 'Exodus 20:8', 'If you love Me, keep My commandments.')].map((d, i) => [i, d])) };
    expect(suggest('love me', { ms: two, names: suggestNames(two) }).map((s) => s.hint)).toEqual(['Exodus 20:8', 'Psalms 23:1']);
  });
  it('words of a title in any order, marks and accents aside; a place filed as the page says', () => {
    expect(said('love love')[0]).toBe('title: Love, Love, Love | Words To Live By 12');
    expect(said('meek blessed', { where: () => 'Volume One' })).toEqual(['title: Blessed Are The Meek | Volume One']);
  });
  it('what the reader knows comes before its like', () => {
    const last = names.titles[0].doc;
    expect(offer('sabbath', { seen: (/** @type {any} */ d) => (d === last ? 2 : 0) }).filter((s) => s.kind === 'title')[0].doc).toBe(last);
  });
  it('"the" is no beginning of another name a place goes by ("theme"), and is of its own', () => {
    const places = [{ label: 'Appearance', names: 'dark mode,theme', go: 'settings' }, { label: 'The Garden', names: 'garden', go: 'garden' }];
    const open = (/** @type {string} */ q) => offer(q, { places }).filter((s) => s.kind === 'place').map((s) => s.label);
    expect([open('the'), open('them')]).toEqual([['The Garden'], ['Appearance']]);
  });
  it('before the index is ready the passages, the books and the places answer', () => {
    expect(suggest('sab', {})).toEqual([]);
    expect(suggest('gen', {})[0].label).toBe('Genesis');
    expect(suggest('ten com', {})[0].label).toBe('Ten Commandments');
  });
});

describe('one side alone (Corbin 2026-12-24)', () => {
  const sides = (/** @type {string} */ q, /** @type {'scriptures'|'volumes'} */ side) => offer(q, { side }).map((s) => s.kind);
  it('the Volumes offer no verse, story, passage or book, the Bible no title', () => {
    expect(new Set(offer('sabbath').map((s) => s.kind))).toEqual(new Set(['title', 'verse']));
    expect(new Set(sides('sabbath', 'volumes'))).toEqual(new Set(['title']));
    expect(sides('sabbath', 'scriptures')).toEqual(['verse']);
    expect(sides('ten commandments', 'volumes')).toEqual([]);
    expect(sides('gen', 'volumes')).toEqual([]);
    expect(sides('gen', 'scriptures')).toContain('book');
  });
});
