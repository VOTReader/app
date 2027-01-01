/* What a search answers. What must never happen to a reader: a page that fails, or comes up empty with no word of why; words he
   put in quotes, asked for or ruled out not heeded; a book or a volume he named left for another; a page that stands still while
   a search ranks, or ranks on for a line he has typed past. */
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { library, refs } from './small-library.fixture.js';
import { VotSearchMini as E, dedupKey } from './engine.js';
import { applyCorrections, parseTextQuery } from './query-parse.js';
import { scopeWord, collectionNamed } from './scope-word.js';
import { topicKey } from './worth.js';

const LIBRARY = {
  bible: {
    genesis: { 1: { 1: 'In the beginning God created the heavens and the earth.', 7: 'Thus God made the firmament; and it was so.' } },
    numbers: { 1: ['Now the LORD spoke to Moses in the wilderness of Sinai.'] },
    '1samuel': { 31: { 'The Death of Saul': { 4: 'Therefore he took a sword and fell on it.' } } },
    '2samuel': { 1: { 1: 'Now it came to pass after the death of Saul, that David stayed in Ziklag.' } },
    '1chronicles': { 10: { 'The Death of Saul': { 4: 'Therefore he took a sword and fell on it.' } } },
    nehemiah: { 2: { 4: 'John the gatekeeper kept the keys of the tower.' }, 6: { 10: 'Let us meet in the temple, within the temple, and close the doors of the temple.' }, 10: { 38: 'Malachi the priest took tithes, and tithes of the tithes, to the house.' } },
    psalms: {
      23: ['The LORD is my shepherd; I shall not want.', 'He makes me to lie down in green pastures.', 'He restores me; He leads me in the paths of righteousness.', 'I will dwell in the house of the LORD Forever.'],
      51: { 10: 'Create in me a clean heart, O God.' },
      147: Array.from({ length: 7 }, (_, i) => 'He telleth the numbers of the stars, saying ' + 'abcdefg'[i] + '.'),
      150: { 6: 'Let everything that has breath praise the LORD.' },
    },
    malachi: { 3: { 10: 'Bring all the tithes into the storehouse.' } },
    matthew: { 11: { 28: 'Come to Me, all you who labor, and I will give you rest.' } },
    john: { 10: { 3: 'To him the gatekeeper opens, and the sheep hear his voice.' } },
    '1corinthians': { 3: { 16: 'Do you not know that you are the temple of God?' } },
    '2corinthians': { 6: { 16: 'What agreement has the temple of God with idols?' } },
    revelation: { 1: { 10: 'I was in the Spirit on the Lord’s Day.' } },
  },
  v1: [{ title: 'Of Tender Compassion', text: 'Great is the compassion of the Lord toward all His people.' }, { title: 'The Keeper’s Watch', text: 'The keeper keeps watch through the night, and the constructor builds by faith.' }],
  v2: [{ title: 'Lamps in the Dark', text: 'Light your lanterns, and keep the oil of your lanterns full.' }],
  answers: [{ title: 'Regarding Watching', text: 'Watch and be ready. ~ From “The Keeper’s Watch” ~ Volume One' }, { title: 'Regarding Lamps', text: 'Should the lanterns burn on the holy day?' }],
};
beforeAll(async () => { library(LIBRARY); await E.rebuild(); });
afterEach(() => { vi.restoreAllMocks(); });
const found = async (/** @type {string} */ q, /** @type {any} */ options = {}) => refs(await E.search(q, options));

describe('the words he typed', () => {
  it('a phrase, a word asked for or ruled out, and plain words, whatever marks stand about them', () => {
    for (const [typed, phrase, terms, must = [], mustNot = []] of /** @type {[string, string | null, string[], string[]?, string[]?][]} */ ([
      ['"the Lord is my shepherd"', 'the Lord is my shepherd', []], ['“still small voice” elijah', 'still small voice', ['elijah']],
      ['"still small voice" "Mount Horeb" elijah', 'still small voice', ['elijah'], ['mount horeb']],
      ['grace +Faith, -works! -', null, ['grace'], ['faith'], ['works']],
      ['mercy AND grace OR peace', null, ['mercy', 'grace', 'peace']], ['fear not', null, ['fear', 'not']], ['FEAR NOT', null, ['fear', 'not']],   // (in capitals they join words, where the rest is not)
      ['Talents, virgins; (grace) – “faith & works…', null, ['talents', 'virgins', 'grace', 'faith', 'works']], ['the Lord’s 144,000 first-born', null, ['the', 'lord’s', '144,000', 'first-born']],
      ['"" grace', null, ['grace']], ['- + ?!', null, []], ['', null, []],
    ])) expect([typed, parseTextQuery(typed)]).toMatchObject([typed, { kind: 'text', phrase, terms, must, mustNot }]);
  });

  it.each(Object.entries({
    '"the lord is my shepherd i shall not want"': ['Psalms 23:1'],   // across its marks
    '"lord\'s day"': ['Revelation 1:10'], '“lord’s day”': ['Revelation 1:10'],
    '"is my"': ['Psalms 23:1'],   // small words in a row, in quotes
    'and it was so': ['Genesis 1:7'],   // ...and four of them without
    '"the lord" shepherd': ['Psalms 23:1'], '"the lord is my shepherd" "shall not want"': ['Psalms 23:1'],
    'heart -art': ['Psalms 51:10'], '+rest': ['Matthew 11:28'], 'tithes -priest': ['Malachi 3:10'],
  }))('%s', async (q, is) => { expect(await found(q)).toEqual(is); });

  it('a word like it comes after, and only where he wants those', async () => {
    expect(await found('mercy')).toContain('Volume One · Letter 1');
    expect(await found('mercy', { synonyms: false })).toEqual([]);
  });

  it('a corrected line is his own with that word changed', () => {
    for (const [line, from, to, is] of [['grace mercy', 'grace', 'favor', 'favor mercy'], ['Café', 'cafe', 'coffee', 'coffee'], ['isreal’s king', 'isreal', 'israel', "israel's king"], ['Loin’s den', 'loins', 'lions', "lion's den"],
      ['don’t', 'do', 'does', 'don’t'], ['grace', 'peace', 'shalom', 'grace'], ['', 'a', 'b', '']]) expect(applyCorrections(line, [{ from, to }])).toBe(is);
  });
});

describe('never a page that fails, or is empty with no word of why', () => {
  it('a quote no text holds is searched as its words, and small words alone are said to be that', async () => {
    for (const q of ['"shepherd the lord"', '"he leads me" "the lord is my shepherd"']) { const r = await E.search(q); expect([r.unquoted, refs(r)[0]]).toEqual([q.split('"')[1], 'Psalms 23:1']); }
    for (const q of ['is my', 'the', '"the"', '“is”']) expect([q, await E.search(q)]).toMatchObject([q, { stopWordsOnly: true, results: [] }]);
  });

  it('whatever is typed or pasted', async () => {
    const odd = ['', '   ', '"', '""', '+', '-', '"+-"', '*', '\\', '.*[(', '()[]{}', '<b>love</b>', '%s %20', '🙏', '🙏 shepherd', 'שָׁלוֹם', 'ἀγάπη', '平和', '0', '-1', '1e9', '::', '3:', ':16', 'john :', '/', '/nothing',
      'the lord '.repeat(100), 'x'.repeat(1000), 'a\u0000b', 'a\nshepherd\tb', '\u202eshepherd', '"unclosed shepherd', '- - -', 'NOT', 'AND OR'];
    for (const q of odd) {
      const r = await E.search(q);
      expect([q.slice(0, 20), Array.isArray(r.results)]).toEqual([q.slice(0, 20), true]);
      E.parse(q); E.suggest(q); E.snippet('The LORD is my shepherd', [q]); E.highlightSpans('The LORD is my shepherd', [q]);
    }
    for (const q of ['🙏 shepherd', 'a\nshepherd\tb', '"unclosed shepherd']) expect([q, await found(q)]).toEqual([q, expect.arrayContaining(['Psalms 23:1'])]);
  });

  // A word that is also a name every object has of its own was once read as a table's entry, and the page failed.
  it('a word that JavaScript has a use for is a word', async () => {
    for (const q of ['constructor', 'constructors', 'constructor faith']) expect([q, await found(q)]).toEqual([q, ['Volume One · Letter 2']]);
    for (const q of ['toString', '__proto__', 'hasOwnProperty 3', 'valueOf']) expect([q, (await E.search(q)).parsed.kind]).toEqual([q, 'text']);
  });
});

describe('where he looks', () => {
  it.each(/** @type {[string, string, any, (d: any) => boolean][]} */ ([
    ['the Scriptures', 'lord', { corpus: 'scriptures' }, (d) => d.corpus === 'scriptures'],
    ['the Volumes', 'lord', { corpus: 'volumes' }, (d) => d.corpus === 'volumes'],
    ['one book', 'god', { scope: { bookId: 'genesis' } }, (d) => d.bookId === 'genesis'],
    ['chapters of it', 'lord', { scope: { bookId: 'psalms', chapters: [20, 30] } }, (d) => d.bookId === 'psalms' && d.chapterNum === 23],
    ['one volume', 'lanterns', { scope: { volumeId: 'v2' } }, (d) => d.volumeId === 'v2'],
  ]))('%s, and nothing else', async (_, q, where, inside) => {
    const all = (await E.search(q)).results.map((/** @type {any} */ r) => r.doc), here = (await E.search(q, where)).results.map((/** @type {any} */ r) => r.doc);
    expect(all.some((d) => !inside(d))).toBe(true);
    expect(here.length).toBeGreaterThan(0);
    expect(here.filter((d) => !inside(d))).toEqual([]);
  });

  it('the Bible’s many verses do not crowd a letter out: each collection has its own room, and says when it is full', async () => {
    const { results, capped, truncated } = await E.search('lord', { limit: 3, perVolume: 1 });
    expect([results.map((/** @type {any} */ r) => r.doc.volumeId).sort(), capped, truncated]).toEqual([['bible', 'v1'], ['bible'], false]);
    expect(await E.search('lord', { limit: 100, perVolume: 50 })).toMatchObject({ capped: [], truncated: false });
    expect(await E.search('lord', { limit: 1 })).toMatchObject({ truncated: true });
  });

  it('one text in one place is shown once, and two that open alike are two', () => {
    const topic = (/** @type {string} */ id) => ({ kind: 'entry', ref: 'Answers Only God Can Give', letterId: id, text: 'From The Lord, Our God and Savior, the same opening words for both of them' });
    expect(dedupKey(topic('sin'))).not.toBe(dedupKey(topic('forgiveness')));
    expect(dedupKey({ kind: 'verse', ref: 'John 3:16', letterId: 'a', text: 'For God' })).toBe(dedupKey({ kind: 'verse', ref: 'John 3:16', letterId: 'b', text: 'For God' }));
  });
});

describe('a book or a collection named beside the words', () => {
  it('is where to look, not a word to find', () => {
    for (const [q, where, rest] of /** @type {[string, string[], string][]} */ ([
      ['malachi tithes', ['malachi'], 'tithes'], ['tithes in malachi', ['malachi'], 'tithes'], ['first john love', ['1john'], 'love'], ['psalm shepherd', ['psalms'], 'shepherd'], ['corinthians temple', ['1corinthians', '2corinthians'], 'temple'],
      ['answers only god can give about lanterns', ['answers'], 'lanterns'], ['lanterns in volume two', ['v2'], 'lanterns'], ['lanterns vol 2', ['v2'], 'lanterns'], ['words to live by part 2 faith', ['wtlb2'], 'faith'],
      ['the little flock lanterns', ['flock'], 'lanterns'], ['lanterns letters of timothy', ['timothy'], 'lanterns'],
    ])) { const at = scopeWord(q); expect([q, at && (at.books || at.volumes), at && at.rest]).toEqual([q, where, rest]); }
    for (const q of ['malachi', 'malachi 3 tithes', '"malachi tithes"', 'the tithes of malachi are due', 'mark of the beast', 'mark my words for the harvest comes', '']) expect([q, scopeWord(q)]).toEqual([q, null]);
    expect(['the volume one', 'Answers Only God Can Give', 'lanterns', '"volume one"', ''].map((q) => (collectionNamed(q) || { volumes: null }).volumes)).toEqual([['v1'], ['answers'], null, null, null]);
  });

  it.each(Object.entries({
    'malachi tithes': ['Malachi 3:10', 'scriptures'], 'tithes in malachi': ['Malachi 3:10', 'scriptures'],   // (Nehemiah says both words, and more often)
    'lanterns volume two': ['Volume Two · Letter 1', 'volumes'], 'answers only god can give lanterns': ['Answers Only God Can Give', 'volumes'], 'the keepers watch volume one': ['Volume One · Letter 2', 'volumes'],
    'john the gatekeeper': ['Nehemiah 2:4', undefined],   // a man, not the book
    'haggai shepherd': ['Psalms 23:1', undefined],   // the book does not say it
  }))('%s', async (q, [first, side]) => {
    const r = await E.search(q);
    expect([refs(r)[0], r.side]).toEqual([first, side]);
  });
  it('a book that is two is both', async () => { expect((await found('corinthians temple')).slice(0, 2).sort()).toEqual(['1 Corinthians 3:16', '2 Corinthians 6:16']); });
});

describe('a place or a command', () => {
  it('is answered before there is an index, and words make one', async () => {
    vi.resetModules();
    const { VotSearchMini: fresh } = await import('./engine.js');
    for (const [q, kind] of [['gen 1', 'ref-bible'], ['/home', 'command'], ['v1 l1', 'ref-letter']]) expect([q, await fresh.search(q), fresh.getState().ready]).toMatchObject([q, { parsed: { kind }, results: [] }, false]);
    expect(refs(await fresh.search('shepherd'))).toEqual(['Psalms 23:1']);
    expect(fresh.getState().ready).toBe(true);
  });

  it('words asked for while the index is made anew are answered from the new one, whenever that begins; a line already left, not at all', async () => {
    for (let turns = 0; turns < 12; turns++) {
      const asked = found('shepherd');
      for (let i = 0; i < turns; i++) await null;
      const anew = E.rebuild();
      expect([turns, await asked]).toEqual([turns, ['Psalms 23:1']]);
      await anew;
    }
    expect(await E.search('shepherd', { signal: AbortSignal.abort() })).toMatchObject({ aborted: true, results: [] });
  });

  it('a book whose name is a word, or a passage by its name, has its card and some of the texts that say it', async () => {
    expect(await E.search('numbers')).toMatchObject({ parsed: { kind: 'ref-book', bookId: 'numbers' }, results: { length: 5 } });
    expect(await E.search('numbers', { limit: 2 })).toMatchObject({ results: { length: 2 } });
    expect(await E.search('numbers', { allWords: true })).toMatchObject({ results: { length: 7 } });
    const psalm = await E.search('shepherd psalm');
    expect([psalm.parsed.kind, psalm.parsed.bookId, psalm.results.length > 0]).toEqual(['named-passage', 'psalms', true]);
  });
  it('so has one by the heading that stands over it, and where it is told again comes before a verse that only says it', async () => {
    const r = await E.search('the death of Saul');
    expect(r.parsed).toMatchObject({ kind: 'named-passage', bookId: '1samuel', chapter: 31, verseStart: 4, verseEnd: 4 });
    expect(refs(r).filter((ref) => ref !== '1 Samuel 31:4')).toEqual(['1 Chronicles 10:4', '2 Samuel 1:1']);
    expect((await E.search('the death of Saul', { scope: { bookId: '1chronicles' } })).parsed).toMatchObject({ bookId: '1chronicles', chapter: 10 });
    expect((await E.search('"the death of Saul"')).parsed.kind).toBe('text');
    // (a subject readers voted verses for too: the heading's when they all stand under it)
    for (const [votes, kind] of [['0.31.4', 'named-passage'], ['0.31.4 1.1.1', 'text']]) {
      E.setWorth({ worth: { '1samuel': [''], '2samuel': [''] }, topics: { [topicKey('the death of saul')]: votes } });
      expect([votes, (await E.search('the death of Saul')).parsed.kind]).toEqual([votes, kind]);
    }
    E.setWorth(null);
    await E.whenNamed();
    expect(E.suggest('the death of Sau').map((s) => s.hint)).toEqual(['1 Samuel 31:4', '1 Chronicles 10:4']);
    expect(E.suggest('the death of Saul').map((s) => s.hint)).toEqual(['1 Chronicles 10:4']);   // the other has its card
  });
});

describe('a line he remembers', () => {
  const SAID = 'They said to the laborers, it is not for the harvest that we labor.';
  const many = 'The Lord speaks to His people of many things, of the morning and of the evening. ';
  beforeAll(async () => {
    library({
      bible: { proverbs: { 30: Array.from({ length: 600 }, (_, i) => 'The harvest is great in the land, and the reapers go out at dawn ' + i + '.') } },
      v1: [{ title: 'The Reapers Rest', text: many.repeat(8) + SAID + ' ' + many.repeat(8) }, { title: 'Gathered In', text: many + 'Bring in the golden sheaves before the rain comes. ' + many }],
      answers: ['Reaping', 'Binding'].map((w) => ({ title: 'Of ' + w, text: w + ': the golden sheaves are gathered in, golden grain from golden fields.' })),
    });
    await E.rebuild();
  });

  it('is found deep in a long letter, behind hundreds of verses that say its one telling word, and the letter opens on it', async () => {
    const [{ doc, placeStart }] = (await E.search('it is not for the harvest')).results;
    expect(doc.ref).toBe('Volume One · Letter 1');
    expect(doc.text.slice(placeStart, placeStart + SAID.length)).toContain('it is not for the harvest');
  });
  it('leads in the letter that says it, before those that quote it, and each says so', async () => {
    const { results } = await E.search('the golden sheaves');
    expect(results.slice(0, 3).map((/** @type {any} */ r) => [r.doc.title, !!r.says])).toEqual([['Gathered In', true], expect.arrayContaining([true]), expect.arrayContaining([true])]);
  });

  it('the page goes on while it is looked for, and a line he has typed past is dropped', async () => {
    let t = 0, turns = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 0.1));   // (a clock that runs by looks: a turn is due every eighty)
    const tick = setInterval(() => { turns++; }, 0), plain = await found('harvest reapers dawn');
    clearInterval(tick);
    expect([plain.length > 0, turns > 0]).toEqual([true, true]);
    const gone = new AbortController();
    setTimeout(() => gone.abort(), 0);
    expect(await E.search('harvest reapers dawn', { signal: gone.signal })).toMatchObject({ aborted: true, results: [] });
  });
});
