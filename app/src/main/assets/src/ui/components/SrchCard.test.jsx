/* SrchCard — per-result matched-term merge (fuzzy snippet highlight).
   ────────────────────────────────────────────────────────────────────
   MiniSearch results carry `entry.terms` — the doc-side words the fuzzy/
   prefix search actually matched (typed "sheperd" → matched "shepherd").
   The query-level term list only holds the literal typed words, so before
   this merge a typo-corrected result rendered its snippet with NO <mark>.
   SrchCard must union entry.terms into the highlight list, and must pass
   results WITHOUT entry.terms (direct-ref parses) through unchanged. */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { SrchCard } from './SrchCard.jsx';
import { SrchSnippet } from './SrchSnippet.jsx';
import { snippet, snippetAt, snippetAround, landingSpot, matchExcerpt, highlightSpans, morePlaces } from '../../search/snippet.js';

beforeEach(() => {
  // SrchCard / SrchSnippet read these as free-var globals (window-attached in prod).
  /** @type {any} */ (globalThis).SRCH_KIND_LABEL = { verse: { label: 'Verse', cls: '' } };
  /** @type {any} */ (globalThis).SrchSnippet = SrchSnippet;
  /** @type {any} */ (globalThis).VotSearchMini = { snippet, highlightSpans };
});
afterEach(() => { cleanup(); });

const VERSE = 'The LORD is my shepherd; I shall not want.';
const entry = (terms) => ({
  score: 1,
  doc: { kind: 'verse', ref: 'Psalms 23:1', text: VERSE },
  ...(terms ? { terms } : {}),
});

const marks = (container) => [...container.querySelectorAll('mark')].map((m) => m.textContent);

it('marks the fuzzy-corrected word carried on entry.terms (typed term alone matches nothing)', () => {
  const { container } = render(
    <SrchCard entry={entry(['shepherd'])} terms={['sheperd']} onSelect={() => {}} isDirect={false} />,
  );
  expect(marks(container).some((t) => /shepherd/i.test(t))).toBe(true);
});

it('still marks plain query-level terms (no entry.terms on the result)', () => {
  const { container } = render(
    <SrchCard entry={entry(null)} terms={['shepherd']} onSelect={() => {}} isDirect={false} />,
  );
  expect(marks(container).some((t) => /shepherd/i.test(t))).toBe(true);
});

it('renders unmarked (no crash) when neither list matches', () => {
  const { container } = render(
    <SrchCard entry={entry([])} terms={['zebra']} onSelect={() => {}} isDirect={false} />,
  );
  expect(marks(container)).toHaveLength(0);
  expect(container.textContent).toContain('shepherd');
});

/* W0 SEARCH-UI — translation badge naming (P2 audit: 'RNKJV' on search cards
   vs 'NKJV-R' everywhere else). The badge must resolve the engine's raw
   translation id through TRANSLATION_OPTIONS (translationLabel), never render
   the raw id uppercased. TRANSLATION_OPTIONS is an index.html lexical global
   in prod; stub it here the same way the SRCH_* globals are stubbed above. */
describe('SrchCard translation badge (W0: registry label, never a raw id)', () => {
  beforeEach(() => {
    /** @type {any} */ (globalThis).TRANSLATION_OPTIONS = [
      { id: 'nkjv', label: 'NKJV', desc: 'New King James Version — default' },
      { id: 'rnkjv', label: 'NKJV-R', base: 'nkjv', desc: 'NKJV Restored Name — His true Name restored in the New Testament' },
      { id: 'kjv', label: 'KJV', desc: 'King James Version 1769 — traditional' },
    ];
  });
  afterEach(() => { delete /** @type {any} */ (globalThis).TRANSLATION_OPTIONS; });

  it('renders the registry label "NKJV-R" for doc.translation "rnkjv", not "RNKJV"', () => {
    const e = { score: 1, doc: { kind: 'verse', ref: 'John 1:1', text: VERSE, translation: 'rnkjv' } };
    const { container } = render(<SrchCard entry={e} terms={[]} onSelect={() => {}} isDirect={false} />);
    expect(container.textContent).toContain('NKJV-R');
    expect(container.textContent).not.toContain('RNKJV');
  });

  it('renders "KJV" for doc.translation "kjv"', () => {
    const e = { score: 1, doc: { kind: 'verse', ref: 'John 1:1', text: VERSE, translation: 'kjv' } };
    const { container } = render(<SrchCard entry={e} terms={[]} onSelect={() => {}} isDirect={false} />);
    expect(container.textContent).toContain('KJV');
  });

  it('falls back to the NKJV default label for an unknown id — still never a raw id', () => {
    const e = { score: 1, doc: { kind: 'verse', ref: 'John 1:1', text: VERSE, translation: 'xyz' } };
    const { container } = render(<SrchCard entry={e} terms={[]} onSelect={() => {}} isDirect={false} />);
    expect(container.textContent).not.toContain('XYZ');
    expect(container.textContent).toContain('NKJV');
  });

  it('a story names whose words it quotes: a verse the translation leaves out is the NKJV’s', () => {
    /** @type {any} */ (globalThis).TRANSLATION_OPTIONS.push({ id: 'bsb', label: 'BSB', desc: 'Berean Standard Bible' });
    /** @type {any} */ (globalThis).BIBLE_BSB = { 'matthew-plain': { 18: [10, 12, 13, 14].map((n) => ({ n, text: 'BSB 18:' + n })) } };
    const loc = (/** @type {number} */ quotedTo) => {
      const doc = { kind: 'passage', ref: 'Matthew 18:10-14', bookId: 'matthew-plain', chapterNum: 18, verseNum: 10, chapterEnd: 18, verseEnd: 14, quotedTo, heading: 'The Lost Sheep', text: 'See that you do not look down.', translation: 'bsb' };
      const { container, unmount } = render(<SrchCard entry={{ score: 1, doc }} terms={[]} onSelect={() => {}} isDirect={false} />);
      const said = container.querySelector('.srch-card-loc').textContent;
      unmount();
      return said;
    };
    expect([loc(12), loc(10)]).toEqual(['BSB; 11 NKJV · The Lost Sheep', 'BSB · The Lost Sheep']);
    delete /** @type {any} */ (globalThis).BIBLE_BSB;
  });

  it('a verse of the Matthew Study Bible is that Bible’s, whichever its reader reads', () => {
    /** @type {any} */ (globalThis).BIBLE_KJV = { 'matthew-plain': { 6: [{ n: 13, text: 'And lead us not into temptation' }] } };
    const loc = (/** @type {any} */ more) => {
      const doc = { kind: 'verse', ref: 'Matthew 6:13', bookId: 'matthew', chapterNum: 6, verseNum: 13, heading: 'How to Pray', text: 'Keep us from temptation', ...more };
      const { container, unmount } = render(<SrchCard entry={{ score: 1, doc }} terms={[]} onSelect={() => {}} isDirect={false} />);
      const said = container.querySelector('.srch-card-loc').textContent;
      unmount();
      return said;
    };
    try {
      for (const translation of ['nkjv', 'kjv']) expect(loc({ translation }), translation).toBe('Study Bible · How to Pray');
      expect(loc({ translation: 'kjv', bookId: 'matthew-plain' })).toBe('KJV · How to Pray');
    } finally { delete /** @type {any} */ (globalThis).BIBLE_KJV; }
  });

  it('renders no translation badge for nkjv (default translation, existing behavior)', () => {
    const e = { score: 1, doc: { kind: 'verse', ref: 'John 1:1', text: VERSE, translation: 'nkjv' } };
    const { container } = render(<SrchCard entry={e} terms={[]} onSelect={() => {}} isDirect={false} />);
    // WA3: no edition in the meta line (a bare verse has no meta line at all); the kind is said to a screen reader only
    expect(container.querySelectorAll('.srch-card-loc')).toHaveLength(0);
    expect(container.textContent).not.toContain('NKJV');
    expect(container.querySelectorAll('.srch-card-top .sr-only')).toHaveLength(1);
  });
});

/* Every place a letter says the words (Brianna, 2026-09-26): the card lists the
   places its snippet does not show, closed under one quiet row, each its own tap. */
describe('SrchCard — more places in this letter', () => {
  const pad = (n) => 'and the word went on. '.repeat(n);
  const LETTER = pad(3) + 'Behold, I shall bring upon them a flooding rain. ' + pad(300)
    + 'nor shall I flood the face of the earth in My anger. ' + pad(20)
    + 'Be a flood of water which covers, But a flood of judgment to destroy. ' + pad(3);
  const letter = (kind = 'letter') => ({
    score: 1, terms: ['flood', 'flooding'],
    doc: { kind, title: 'Vengeance Is Mine, I Shall Repay', ref: 'Volume Seven · Letter 55', text: LETTER, volumeId: 'v7', letterId: 'vengeance' },
  });
  beforeEach(() => {
    /** @type {any} */ (globalThis).SRCH_KIND_LABEL = { letter: { label: 'Letter', cls: 'badge-letter' }, answers: { label: 'Answers', cls: '' } };
    /** @type {any} */ (globalThis).VotSearchMini = { snippet, highlightSpans, morePlaces };
  });

  it('a places list the reader opened is open again when the search comes back', () => {
    const first = render(<SrchCard entry={letter()} terms={['flood']} onSelect={() => {}} isDirect={false} memo="flood|v" />);
    fireEvent.click(first.container.querySelector('.srch-places-toggle'));
    first.unmount();
    const again = render(<SrchCard entry={letter()} terms={['flood']} onSelect={() => {}} isDirect={false} memo="flood|v" />);
    expect(again.container.querySelector('.srch-places-toggle').getAttribute('aria-expanded')).toBe('true');
  });

  it('the same letter in Best Matches and in its group are two cards: opening one opens only it', () => {
    const inGroup = render(<SrchCard entry={letter()} terms={['flood']} onSelect={() => {}} isDirect={false} memo="flood|w" where="v7" />);
    fireEvent.click(inGroup.container.querySelector('.srch-places-toggle'));
    inGroup.unmount();
    const best = render(<SrchCard entry={letter()} terms={['flood']} onSelect={() => {}} isDirect={false} memo="flood|w" where="best" />);
    expect(best.container.querySelector('.srch-places-toggle').getAttribute('aria-expanded')).toBe('false');
  });

  it('says how many more places the letter holds, closed until asked', () => {
    const { container } = render(<SrchCard entry={letter()} terms={['flood']} onSelect={() => {}} isDirect={false} />);
    const toggle = container.querySelector('.srch-places-toggle');
    expect(toggle.textContent).toContain('2 more passages in this letter');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.srch-places')).toBeNull();
  });

  it('opens to the places, the words marked, and a place taps through with where it starts', () => {
    const picked = [];
    const { container } = render(<SrchCard entry={letter()} terms={['flood']} onSelect={(e) => picked.push(e)} isDirect={false} />);
    fireEvent.click(container.querySelector('.srch-places-toggle'));
    expect(container.querySelector('.srch-places-toggle').getAttribute('aria-expanded')).toBe('true');
    const rows = [...container.querySelectorAll('.srch-place')];
    expect(rows).toHaveLength(2);
    expect(rows[1].textContent).toContain('Be a flood of water which covers, But a flood of judgment');
    expect([...rows[1].querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['flood', 'flood']);
    fireEvent.click(rows[1]);
    expect(picked).toHaveLength(1);
    expect(LETTER.slice(picked[0].placeStart).startsWith('flood of water')).toBe(true);
    expect(picked[0].doc.letterId).toBe('vengeance');
  });

  it('the card itself still opens the snippet\'s passage, with no place named', () => {
    const picked = [];
    const { container } = render(<SrchCard entry={letter()} terms={['flood']} onSelect={(e) => picked.push(e)} isDirect={false} />);
    fireEvent.click(container.querySelector('.srch-card'));
    expect(picked[0].placeStart).toBeUndefined();
  });

  it('names the unit by kind: an Answers topic', () => {
    const { container } = render(<SrchCard entry={letter('answers')} terms={['flood']} onSelect={() => {}} isDirect={false} />);
    expect(container.querySelector('.srch-places-toggle').textContent).toContain('2 more passages in this topic');
  });

  it('a verse, or a letter that says the word once, has no places row', () => {
    const verse = { score: 1, doc: { kind: 'verse', ref: 'Genesis 7:17', text: 'Now the flood was on the earth forty days.' } };
    const once = { score: 1, doc: { kind: 'letter', title: 'A Day of Slaughter', ref: 'Volume Seven · Letter 53', text: pad(5) + 'as a flood to cover the land. ' + pad(5) } };
    for (const e of [verse, once]) {
      const { container, unmount } = render(<SrchCard entry={e} terms={['flood']} onSelect={() => {}} isDirect={false} />);
      expect(container.querySelector('.srch-places-toggle')).toBeNull();
      expect(container.querySelector('.srch-card-wrap')).toBeNull();
      unmount();
    }
  });

  it('an engine without morePlaces (an older cached bundle-e) renders the plain card', () => {
    /** @type {any} */ (globalThis).VotSearchMini = { snippet, highlightSpans };
    const { container } = render(<SrchCard entry={letter()} terms={['flood']} onSelect={() => {}} isDirect={false} />);
    expect(container.querySelector('.srch-card')).toBeTruthy();
    expect(container.querySelector('.srch-places-toggle')).toBeNull();
  });
});

/* A study chapter's card said the study's long name twice: the index folds it into
   the chapter's title and its location (search audit 2026-09-27). */
describe('SrchCard for a Bible study chapter', () => {
  it('leads with the page\u2019s own title, and names the study once, with its part as the study counts them', () => {
    /** @type {any} */ (globalThis).SRCH_KIND_LABEL = { 'bible-study': { label: 'Study', cls: '' } };
    const study = 'YahuShua The Messiah, The Lamb of God';
    const e = { score: 1, doc: { kind: 'bible-study', letterId: 'lamb-of-god', studyChapterId: 'lamb-of-god-ch3', title: study + ' \u2014 Tuesday Night, Passover', ref: study + ' 3', text: 'On the tenth day of the month.' } };
    const { container } = render(<SrchCard entry={e} terms={['passover']} onSelect={() => {}} isDirect={false} />);
    expect(container.querySelector('.srch-card-ref').textContent).toBe('Tuesday Night, Passover');
    expect(container.querySelector('.srch-card-loc').textContent).toBe(study + ' \u00b7 Part 3');
  });
});

/* Study notes join search as their own group (Corbin 2026-10-23): a note's card leads with its verse and names the
   letter it quotes under it, badged as a study note. */
describe('SrchCard for a Matthew Study Bible note', () => {
  it('leads with the verse and names the letter the note quotes', () => {
    /** @type {any} */ (globalThis).SRCH_KIND_LABEL = { 'study-note': { label: 'Study Note', cls: 'badge-note' } };
    const e = { score: 1, doc: { kind: 'study-note', title: '', heading: 'Volume Two \u00b7 Concerning the Meek', ref: 'Matthew 5:3-12', text: 'The meek shall inherit.', bookId: 'matthew', chapterNum: 5, verseNum: 3, translation: 'nkjv' } };
    const { container } = render(<SrchCard entry={e} terms={['meek']} onSelect={() => {}} isDirect={false} />);
    expect(container.querySelector('.srch-card-ref').textContent).toBe('Matthew 5:3-12');
    expect(container.querySelector('.srch-card-loc').textContent).toBe('Volume Two \u00b7 Concerning the Meek');
    expect(container.querySelector('.srch-card-top .sr-only').textContent.trim()).toBe('Study Note');
  });
});

/* search200 B6 (polish): a letter found by its title showed no mark anywhere when its body never says the words
   ("the watchman" opens The Watchman, whose text says "watchmen" or nothing). The headline marks them. */
describe('SrchCard marks the typed words in a title headline (search200 B6)', () => {
  const letterDoc = { kind: 'letter', title: 'The Watchman', ref: 'Volume Three · Letter 12', text: 'Behold, I have set you over My people as a guard.', volumeId: 'v3', letterId: 'watchman' };
  beforeEach(() => { /** @type {any} */ (globalThis).SRCH_KIND_LABEL = { letter: { label: 'Letter', cls: '' }, verse: { label: 'Verse', cls: '' } }; });
  const refMarks = (/** @type {HTMLElement} */ c) => [...c.querySelectorAll('.srch-card-ref mark')].map((m) => m.textContent);

  it('a title that holds the typed word marks it, and the headline still reads whole', () => {
    const { container } = render(<SrchCard entry={{ score: 1, doc: letterDoc, terms: [] }} terms={['watchman']} onSelect={() => {}} isDirect={false} />);
    expect(refMarks(container)).toEqual(['Watchman']);
    expect(container.querySelector('.srch-card-ref').textContent).toBe('The Watchman');
  });

  it('a misspelling marks the title word the engine matched', () => {
    const { container } = render(<SrchCard entry={{ score: 1, doc: letterDoc, terms: ['watchman'] }} terms={['wachman']} onSelect={() => {}} isDirect={false} />);
    expect(refMarks(container)).toEqual(['Watchman']);
  });

  it('a verse reference is a place, not a title: "psalms" marks nothing in "Psalms 23:1"', () => {
    const doc = { kind: 'verse', ref: 'Psalms 23:1', text: 'The LORD is my shepherd; I shall not want.' };
    const { container } = render(<SrchCard entry={{ score: 1, doc, terms: [] }} terms={['psalms']} onSelect={() => {}} isDirect={false} />);
    expect(refMarks(container)).toEqual([]);
  });

  it('a title without the typed words is plain, and the body keeps its marks', () => {
    const { container } = render(<SrchCard entry={{ score: 1, doc: letterDoc, terms: [] }} terms={['guard']} onSelect={() => {}} isDirect={false} />);
    expect(container.querySelector('.srch-card-ref').textContent).toBe('The Watchman');
    expect(refMarks(container)).toEqual([]);
    expect(marks(container)).toEqual(['guard']);
  });
});

/* sweep W33 (2026-10-13): a placed card quoted the densest window of the typed words anywhere after placeStart, so
   it could show a passage the tap does not open. It quotes the window that opens at placeStart, and the place it no
   longer shows is offered under it. */
describe('SrchCard for a hit placed where the tap lands (sweep W33)', () => {
  const filler = 'An opening line about other things entirely. ';
  const text = filler.repeat(4) + 'Remember now your Creator in the days of your youth, before the difficult days come. ' +
    filler.repeat(6) + 'Honour the Maker, honour the Maker of all, and the Maker will honour you. ' + filler.repeat(2);
  const doc = { kind: 'letter', ref: 'Volume One · Letter 2', title: 'Youth', text, volumeId: 'v1', letterId: 'youth' };
  const placed = { score: 1, doc, terms: [], placeStart: text.indexOf('Remember') };
  beforeEach(() => {
    /** @type {any} */ (globalThis).SRCH_KIND_LABEL = { letter: { label: 'Letter', cls: '' } };
    /** @type {any} */ (globalThis).VotSearchMini = { snippet, snippetAt, highlightSpans, morePlaces };
  });

  it('quotes the passage the tap opens, not the densest window after it', () => {
    const { container } = render(<SrchCard entry={placed} terms={['honour', 'maker']} onSelect={() => {}} isDirect={false} />);
    const shown = container.querySelector('.srch-card-snippet').textContent;
    expect(shown.startsWith('Remember now your Creator')).toBe(true);
    expect(shown).not.toContain('Honour');
    expect(shown.endsWith('…')).toBe(true);
  });

  it('a hit placed at the text’s opening (placeStart 0) quotes the opening, where the tap lands', () => {
    const at0 = { score: 1, doc: { ...doc, text: 'alpha ' + 'x '.repeat(100) + 'beta' }, terms: [], placeStart: 0 };
    const { container } = render(<SrchCard entry={at0} terms={['beta']} onSelect={() => {}} isDirect={false} />);
    const shown = container.querySelector('.srch-card-snippet').textContent;
    expect(shown.startsWith('alpha')).toBe(true);
    expect(shown).not.toContain('beta');
  });

  it('offers the words’ own place, which the card no longer shows, under it', () => {
    const picked = [];
    const { container } = render(<SrchCard entry={placed} terms={['honour', 'maker']} onSelect={(e) => picked.push(e)} isDirect={false} />);
    fireEvent.click(container.querySelector('.srch-places-toggle'));
    const rows = [...container.querySelectorAll('.srch-place')];
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Honour the Maker');
    fireEvent.click(rows[0]);
    expect(text.slice(picked[0].placeStart).startsWith('Honour the Maker')).toBe(true);
  });
});

/* search200 B7: a small word the engine matched ("who", on entry.terms) marked by itself
   all over a card for "those who mourn"; it marks only beside a typed word. The card hands
   its snippet and its places the typed words, apart from the engine's forms. */
describe('SrchCard marks a small word only beside a typed one (search200 B7)', () => {
  /** @type {any} */ let prev;
  /** @type {any} */ let REAL;
  beforeAll(async () => {
    prev = window.VotSearchData;
    await import('../../search/search-tables.fixture.js');   // sets window.VotSearchData
    REAL = window.VotSearchData;
  });
  beforeEach(() => {
    window.VotSearchData = REAL;
    /** @type {any} */ (globalThis).SRCH_KIND_LABEL = { verse: { label: 'Verse', cls: '' }, letter: { label: 'Letter', cls: '' } };
    /** @type {any} */ (globalThis).VotSearchMini = { snippet, highlightSpans, morePlaces };
  });
  afterEach(() => { window.VotSearchData = prev; });
  afterAll(() => { window.VotSearchData = prev; });

  it('the snippet: "who mourn" one mark, the stray "who" none', () => {
    const doc = { kind: 'verse', ref: 'Job 5:11', text: 'He sets on high those who are lowly, And those who mourn are lifted to safety.' };
    const { container } = render(<SrchCard entry={{ score: 1, doc, terms: ['who', 'mourn'] }} terms={['mourn']} onSelect={() => {}} isDirect={false} />);
    expect(marks(container)).toEqual(['who mourn']);
  });

  it('the places list: the same rule', () => {
    const pad = (/** @type {number} */ n) => 'and the word went on. '.repeat(n);
    const text = pad(3) + 'Blessed are those who mourn. ' + pad(30) + 'those who mourn shall be comforted, who wait. ' + pad(30) + 'who sorrow and mourn. ' + pad(3);
    const doc = { kind: 'letter', ref: 'Volume One · Letter 3', title: 'Comfort', text, volumeId: 'v1', letterId: 'comfort' };
    const { container } = render(<SrchCard entry={{ score: 1, doc, terms: ['who', 'mourn'] }} terms={['mourn']} onSelect={() => {}} isDirect={false} />);
    fireEvent.click(container.querySelector('.srch-places-toggle'));
    const placeMarks = [...container.querySelectorAll('.srch-place mark')].map((m) => m.textContent);
    expect(placeMarks.length).toBeGreaterThan(0);
    expect(placeMarks.filter((m) => m.toLowerCase() === 'who')).toEqual([]);
  });

  /* search200 B7 review: the engine prefix-matches a typed small word, and its forms came in the card's terms as
     if typed: "christ who strengthens me" marked "whom all things", a lone "who" marked whom, whoredoms and
     whosoever. A form that extends a typed stop word (`stopTyped`), or is a letter off it, is no word to mark. */
  it('a typed stop word’s longer forms are not marked, among real words or alone', () => {
    const doc = { kind: 'verse', ref: 'Colossians 1:16', text: 'For by Him all things were created, in whom all things consist.' };
    const mixed = render(<SrchCard entry={{ score: 1, doc, terms: ['whom', 'all', 'things'] }} terms={['things', 'christ', 'strengthens']}
      stopTyped={['i', 'can', 'do', 'all', 'through', 'who', 'me']} onSelect={() => {}} isDirect={false} />);
    expect(marks(mixed.container)).toEqual(['all things', 'all things']);
    mixed.unmount();
    const lone = { kind: 'verse', ref: 'Revelation 22:17', text: 'Who is he whom the Lord chose? And whosoever will, out of her whoredoms.' };
    const one = render(<SrchCard entry={{ score: 1, doc: lone, terms: ['who', 'whom', 'whosoever', 'whoredoms'] }} terms={['who']}
      stopTyped={['who']} onSelect={() => {}} isDirect={false} />);
    expect(marks(one.container)).toEqual(['Who']);
  });

  it('a form of a typed real word stays marked, though it starts like a typed stop word', () => {
    const doc = { kind: 'verse', ref: 'Psalms 1:1', text: 'Who walks in wholeness, all his days.' };
    const { container } = render(<SrchCard entry={{ score: 1, doc, terms: ['wholeness'] }} terms={['whole']}
      stopTyped={['who']} onSelect={() => {}} isDirect={false} />);
    expect(marks(container)).toEqual(['wholeness']);
  });

  it('a word under three letters reaches no forms (the engine never prefix-matches one): a corrected typo stays marked', () => {
    const doc = { kind: 'verse', ref: 'Psalms 121:4', text: 'He who keeps Israel shall neither slumber nor sleep.' };
    const { container } = render(<SrchCard entry={{ score: 1, doc, terms: ['israel'] }} terms={['keeps', 'isreal']}
      stopTyped={['is']} onSelect={() => {}} isDirect={false} />);
    expect(marks(container)).toEqual(['keeps Israel']);
  });
});

it('a text only the meaning search found shows the passage it matched, not its opening (path to 500, 2026-10-05)', () => {
  /** @type {any} */ (globalThis).SRCH_KIND_LABEL = { letter: { label: 'Letter', cls: '' } };
  const text = 'An opening line about other things entirely. '.repeat(8) + 'Remember now your Creator in the days of your youth.';
  const doc = { kind: 'letter', ref: 'Volume One · Letter 2', title: 'Youth', text, volumeId: 'v1', letterId: 'youth' };
  const { container } = render(
    <SrchCard entry={{ score: 1, doc, terms: [], placeStart: text.indexOf('Remember') }} terms={['honour', 'maker']} onSelect={() => {}} isDirect={false} />,
  );
  expect(container.querySelector('.srch-card-snippet').textContent.startsWith('Remember now your Creator')).toBe(true);
});

/* search200 audit 6 (A03.2): a verse reference's card quotes the verse, so it read like one more result,
   not the door into the reader. Its head says where it opens: "Open at John 3:16". A chapter's card keeps
   its bare reference over "Open chapter", and a letter reference its own label. */
describe('a direct reference card says where it opens (audit 6)', () => {
  const head = (/** @type {any} */ e) => {
    const { container } = render(<SrchCard entry={e} terms={[]} onSelect={() => {}} isDirect />);
    const t = container.querySelector('.srch-card-ref').textContent;
    cleanup();
    return t;
  };
  /* WA3 (s-ref): the reference stands bare; the way in is its own worded button, "Open John 3" for a verse
     (book and chapter), "Open " and the label otherwise, and the kind sits over it ("Passage" / "Letter"). */
  const card = (/** @type {any} */ e) => {
    const onSelect = vi.fn();
    const { container } = render(<SrchCard entry={e} terms={[]} onSelect={onSelect} isDirect />);
    const out = {
      k: container.querySelector('.srch-direct-k').textContent,
      ref: container.querySelector('.srch-card-ref').textContent,
      open: container.querySelector('button.srch-direct-open').textContent,
      buttons: container.querySelectorAll('button').length,
    };
    fireEvent.click(container.querySelector('button.srch-direct-open'));
    out.selected = onSelect.mock.calls.length === 1 && onSelect.mock.calls[0][0] === e;
    cleanup();
    return out;
  };
  it('a verse, a range: "Open John 3"', () => {
    const v = { __direct: true, __label: 'John 3:16', __sub: 'For God so loved the world', ref: { kind: 'ref-bible', bookTitle: 'John', chapter: 3, verseStart: 16 } };
    expect(head(v)).toBe('John 3:16');
    expect(card(v)).toEqual({ k: 'Passage', ref: 'John 3:16', open: 'Open John 3', buttons: 1, selected: true });
    const r = { __direct: true, __label: 'John 3:16-18', __sub: 'For God…', ref: { kind: 'ref-bible', bookTitle: 'John', chapter: 3, verseStart: 16, verseEnd: 18 } };
    expect(head(r)).toBe('John 3:16-18');
    expect(card(r).open).toBe('Open John 3');
    const ps = { ...v, __label: 'Psalm 23:1', ref: { ...v.ref, bookTitle: 'Psalms', chapter: 23, verseStart: 1 } };
    expect(card(ps)).toMatchObject({ ref: 'Psalm 23:1', open: 'Open Psalm 23' });
  });
  it('a chapter and a letter keep their label', () => {
    const ch = { __direct: true, __label: 'John 3', __sub: 'Open chapter', ref: { kind: 'ref-bible', chapter: 3 } };
    expect(head(ch)).toBe('John 3');
    expect(card(ch)).toMatchObject({ k: 'Passage', open: 'Open John 3', selected: true });
    const l = { __direct: true, __label: 'Volume Two · Letter 5', __sub: 'Open letter', ref: { kind: 'ref-letter' } };
    expect(head(l)).toBe('Volume Two · Letter 5');
    expect(card(l)).toMatchObject({ k: 'Letter', open: 'Open Volume Two · Letter 5', selected: true });
  });
  /* WA4 (s-ref): Listen only where the chapter has a recording; "See it in the Scripture Web" only where the
     web has a door (window.__openScriptureWeb's check), and tapping it opens the web at the verse. */
  it('Listen plays the chapter, and the web door opens at the verse, each only where it leads somewhere', () => {
    const v = { __direct: true, __label: 'John 3:16', __sub: 'For God so loved the world', ref: { kind: 'ref-bible', bookId: 'john', bookTitle: 'John', chapter: 3, verseStart: 16 } };
    const open = vi.fn(() => true);
    /** @type {any} */ (window).__openScriptureWeb = open;
    const kept = /** @type {any} */ (window).VotSearchData;
    /** @type {any} */ (window).VotSearchData = { BOOK_ABBREVS: { john: 'john' }, BOOK_DISPLAY: { john: 'John' }, NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {}, COMMANDS: [], COMMAND_MAP: {}, VOLUME_TOKEN_MAP: {}, VOLUME_COLLECTIONS: [], GENRE_GROUPS: {}, ROMAN_NUMS: {}, WORD_NUMS: {} };   // the door is read from the card's own name
    const play = vi.fn();
    let r = render(<SrchCard entry={v} terms={[]} onSelect={() => {}} isDirect listenRef={{ can: () => true, play }} />);
    fireEvent.click(r.container.querySelector('button.srch-direct-listen'));
    expect(play).toHaveBeenCalledWith({ bid: 'john', cid: 3 }, 'John 3');
    const row = r.container.querySelector('.srch-direct-also button');
    expect(row.textContent).toContain('See it in the Scripture Web');
    fireEvent.click(row);
    expect(open).toHaveBeenLastCalledWith({ verse: { bookId: 'john', chapter: 3, verse: 16 } });
    cleanup();
    open.mockImplementation(() => false);
    r = render(<SrchCard entry={v} terms={[]} onSelect={() => {}} isDirect listenRef={{ can: () => false, play }} />);
    expect(r.container.querySelector('.srch-direct-listen')).toBeNull();
    expect(r.container.querySelector('.srch-direct-also')).toBeNull();
    cleanup();
    delete (/** @type {any} */ (window)).__openScriptureWeb;
    /** @type {any} */ (window).VotSearchData = kept;
  });
});

/* search200 audit 252: the heading badge was cut at 28 characters mid-word ("The Parable of the Mustard S…"). */
describe('SrchCard — a long heading badge is cut at a word', () => {
  /* WA3: the heading now sits in the verse's inline meta line, cut at 40 characters. */
  it('cuts at the last space at or before 40 characters, then the ellipsis; a short heading stays whole', () => {
    const v = (heading) => ({ score: 1, doc: { kind: 'verse', ref: 'Matthew 13:31', text: 'Another parable He put forth to them.', heading } });
    const badge = (heading) => {
      const { container, unmount } = render(<SrchCard entry={v(heading)} terms={['parable']} onSelect={() => {}} isDirect={false} />);
      const t = container.querySelector('.srch-card-top .srch-card-loc.is-inline').textContent;
      unmount();
      return t;
    };
    expect(badge('The Parable of the Mustard Seed and the Leaven')).toBe('The Parable of the Mustard Seed and the…');
    expect(badge('The Beatitudes')).toBe('The Beatitudes');
    expect(badge('Exactly forty characters, then no more!!')).toBe('Exactly forty characters, then no more!!');
    expect(badge('Supercalifragilisticexpialidociouslyandsoforth heading'), 'one word longer than the cut is cut in it').toBe('Supercalifragilisticexpialidociouslyands…');
  });
});

describe('a reference card (half-baked 7)', () => {
  it('a quoted verse is marked as a quote (sentence case in CSS), a plain label is not', () => {
    const quote = render(<SrchCard entry={{ __direct: true, __label: 'John 3:16', __sub: 'For God so loved the world', __quote: true, ref: { verseStart: 16 } }} terms={[]} onSelect={() => {}} isDirect />);
    expect(quote.container.querySelector('.srch-card-snippet').classList.contains('is-quote')).toBe(true);
    cleanup();
    const label = render(<SrchCard entry={{ __direct: true, __label: 'John 3', __sub: 'Open chapter', ref: {} }} terms={[]} onSelect={() => {}} isDirect />);
    expect(label.container.querySelector('.srch-card-snippet').classList.contains('is-quote')).toBe(false);
  });
});

/* 2026-12-23: a letter found by its words quoted one passage and opened at another (212 of 873 cards): the quote took the
   words' best 180 characters, the landing (use-search.js, matchExcerpt) their best 48. */
describe('a card found by its words quotes where its tap opens', () => {
  beforeEach(() => { /** @type {any} */ (globalThis).VotSearchMini = { snippet, snippetAt, snippetAround, landingSpot, highlightSpans, morePlaces }; });
  const filler = 'And the word went on. '.repeat(20);
  const LETTER = 'The nation was very old, and of its people the sins were great, of every kind. ' + filler + 'Woe to you, great nation! For the wicked have become a sore. ' + filler;
  const hit = { score: 1, terms: ['great', 'nation'], doc: { kind: 'letter', ref: 'Volume One · Letter 1', title: 'A Letter', text: LETTER } };

  it('the letter: the words side by side, not a wider stretch that holds them apart', () => {
    const { container } = render(<SrchCard entry={hit} terms={['great', 'nation']} onSelect={() => {}} isDirect={false} />);
    const said = container.querySelector('.srch-card-snippet').textContent;
    const lands = matchExcerpt(LETTER, ['great', 'nation'], undefined, []);
    expect(lands.startsWith('great nation! For the wicked')).toBe(true);
    expect(said).toContain(lands.slice(0, 40));
    expect(said).not.toContain('sins were great');
  });
  it('and counts the other stretch among its places', () => {
    const { container } = render(<SrchCard entry={hit} terms={['great', 'nation']} onSelect={() => {}} isDirect={false} />);
    expect(container.textContent).toMatch(/1 more passage in this letter/);
  });
});

/* The new page's cards (2026-12-23). */
describe('a card on the page', () => {
  const head = (/** @type {Element} */ c) => [c.querySelector('.srch-card-ref').textContent, c.querySelector('.srch-card-loc').textContent];
  it('a Bible story found whole: its verses, its own heading, its opening words', () => {
    const story = { kind: 'passage', ref: 'Luke 15:11-32', heading: 'The Parable of the Lost Son', text: 'Then He said: “A certain man had two sons. ' + 'And he divided to them his livelihood. '.repeat(12) + 'And he was lost and is found.”' };
    const { container } = render(<SrchCard entry={{ doc: story, terms: ['lost'] }} terms={['lost', 'son']} onSelect={() => {}} isDirect={false} />);
    expect(head(container)).toEqual(['Luke 15:11-32', 'The Parable of the Lost Son']);
    expect(container.querySelector('.srch-card-snippet').textContent.startsWith('Then He said')).toBe(true);
  });
  it('says what the reader knows of it, after where it is', () => {
    const { container } = render(<SrchCard entry={{ ...entry(null), known: 'opened yesterday' }} terms={['shepherd']} onSelect={() => {}} isDirect={false} />);
    expect(head(container), 'one of the Psalms is a psalm').toEqual(['Psalm 23:1', 'opened yesterday']);
  });
  it('one of the first few carries no list of its text\'s other places', () => {
    /** @type {any} */ (globalThis).VotSearchMini = { snippet, snippetAt, highlightSpans, morePlaces };
    const doc = { kind: 'letter', title: 'The Shepherd', ref: 'Volume One · Letter 1', letterId: 'a', text: ('I am the shepherd of the flock. ' + 'The field is wide and the day is long. '.repeat(20)).repeat(3) };
    const has = (/** @type {any} */ more) => { const { container, unmount } = render(<SrchCard entry={{ doc }} terms={['shepherd']} onSelect={() => {}} isDirect={false} {...more} />); const n = container.querySelectorAll('.srch-places-toggle').length; unmount(); return n; };
    expect([has({}), has({ lite: true })]).toEqual([1, 0]);
  });
});
