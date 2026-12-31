// @ts-nocheck — reads the REAL shipped corpus from disk with node APIs
/* What a passage, a card or a note is called when it leaves the app (12-25), over every text there is. A topic of Answers
   in a journal went out under the name of the letter its first words are quoted from (105 of 124), a study's page as
   "Part Two: Avoiding Sin (Purity)", and a note named "The Wide Path" without saying which collection, where 25 names stand
   for more than one text. */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import * as resolution from '../data/scripture-resolution.js';
import { JournalHelpers } from '../data/journal-helpers.js';
import { NoteStore } from '../stores/note-store.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { cardText } from './entry-cards.js';
import { passageReference, passageSourceFor } from './passage-copy.js';
import { noteSourceInFull, noteSourceLabel } from './note-source.js';
import { linkedPassage, noteFace } from './note-links.js';
import { HOLY_DAYS_LETTER_IDS, keyIdOf } from './hl-keys.js';
import { passageLinkFor } from './passage-link.js';
import { buildSourceEndpoint, navItemToEndpoint } from './nav-index.js';
import { _bookmarkSourceEndpoint, _bookmarkSourcePlace } from './bookmark-source.js';
import { endpointFor } from './scripture-web/vot-citations.js';
import { letterKeys } from '../ui/screens/JournalViewerScreen.jsx';
import { translationLines } from '../../../../../../tools/translation-lines.js';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const FILES = ['volume-one', 'volume-two', 'volume-three', 'volume-four', 'volume-five', 'volume-six', 'volume-seven', 'letters-timothy',
  'letters-flock', 'lords-rebuke', 'wtlb-one', 'wtlb-two', 'the-blessed', 'holy-days', 'answers', 'bible-studies'];
/** [the id its keys have, its book, its screen, its volKey, its page on the website] */
const INTROS = [['introduction', 'Words To Live By: Part One', 'wtlb-one-entry', 'wtlb1', 'Words_To_Live_By:_Part_One'],
  ['wtlb2-introduction', 'Words To Live By: Part Two', 'wtlb-two-entry', 'wtlb2', 'Words_To_Live_By:_Part_Two'], ['blessed-introduction', 'The Blessed', 'blessed-entry', 'blessed', 'The_Blessed:_More_Declarations_of_Blessedness_From_The_Lord,_Our_God_and_Savior']];
const g = globalThis, had = {};
let settings = {};
/** @type {any[]} [collection, entry], every one a journal can hold */ const texts = [];

beforeAll(() => {
  const corpus = {};
  for (const f of FILES) runInNewContext(readFileSync(join(DATA, f + '.js'), 'utf8'), corpus);
  const html = readFileSync(join(DATA, '../../index.html'), 'utf8'), at = html.indexOf('const studyShortTitle = ');
  const all = { ...corpus, ...resolution, JournalHelpers, StateStore: { get: () => ({ settings }) }, NoteStore, AnnotationStore, noteSourceLabel, VOT_LETTER_REGISTRY: new Map(),
    studyShortTitle: runInNewContext('(' + html.slice(at + 24, html.indexOf('\n};', at) + 2) + ')') };
  for (const [k, v] of Object.entries(all)) { had[k] = g[k]; g[k] = v; }
  for (const c of resolution.COLLECTIONS) for (const e of [].concat(corpus[c.prefaceGlobal] || [], corpus[c.globalName] || [])) texts.push([c, e]);
  for (const [c, e] of texts) g.VOT_LETTER_REGISTRY.set(c.registryLabel + '::' + e.title, { id: e.id, volKey: c.volKey });   // as index.html builds it
  for (const s of corpus.BIBLE_STUDIES) for (const e of s.chapters) texts.push([{ volKey: 'study', kind: 'letter', study: s }, e]);
});
beforeEach(() => { settings = {}; });
afterAll(() => { for (const k of Object.keys(had)) if (had[k] === undefined) delete g[k]; else g[k] = had[k]; });

describe('a card in a journal, copied', () => {
  it('every text goes by its own name, a topic of Answers too, not by the letter it opens with', () => {
    expect(texts.length).toBeGreaterThan(900);
    const wrong = texts.filter(([c, e]) => cardText({ type: 'letter-card', volKey: c.volKey, letterId: e.id }, 'copy').split('\n')[0] !== e.title).map(([c, e]) => c.volKey + ' ' + e.id);
    expect(wrong).toEqual([]);
  });
  it('and its link is the page’s, the app’s at its first words', () => {
    const topic = { type: 'letter-card', volKey: 'answers', letterId: 'god-speaks-about-idolatry' };
    expect(cardText(topic, 'copy')).toBe('God Speaks About Idolatry\nhttps://answersonlygodcangive.com/God_Speaks_About_Idolatry');
    settings = { shareLink: 'app' };
    expect(cardText(topic, 'copy')).toMatch(/^God Speaks About Idolatry\nhttps:\/\/votreader\.github\.io\/app\/wtlb-god-speaks-about-idolatry\?p=wtlb:god-speaks-about-idolatry:\d+$/);
    expect(cardText({ type: 'chapter-card', bookId: 'john', chapter: 3 }, 'copy')).toMatch(/^John 3(\n|$)/);
  });
  it('an excerpt that has marks of its own gets no second pair', () => {
    const said = (/** @type {string} */ excerpt) => cardText({ type: 'letter-card', volKey: 'answers', letterId: 'god-speaks-about-idolatry', excerpt }, 'copy').split('\n')[1];
    expect([said('"I DO NOT KNOW YOU!"'), said('"One."\n~\n"Two."'), said('Turn to Me')]).toEqual(['"I DO NOT KNOW YOU!"', '"One." ~ "Two."', '“Turn to Me”']);
  });
  it('a chapter of the Matthew study is the study’s, a note on several verses names them all', () => {
    settings = { copyScripture: 'translation' };
    expect(cardText({ type: 'chapter-card', bookId: 'matthew', chapter: 5, isStudy: true }, 'copy').split('\n')[0]).toBe('Matthew 5 (Study Bible)');
    const note = vi.spyOn(NoteStore, 'get').mockReturnValue({ keys: ['bible:john:3:16', 'bible:john:3:17', 'bible:john:3:18'], fullText: 'For God so loved the world' }), was = g.__ALL_BOOKS;
    g.__ALL_BOOKS = { john: { id: 'john', title: 'John', chapters: [{ num: 3, sections: [{ verses: [{ n: 16, text: 'For God so loved the world that He gave' }, { n: 17, text: 'For God did not send' }, { n: 18, text: 'He who believes' }] }] }] } };
    try { expect(cardText({ type: 'note-card', noteGroupId: 'n' }, 'copy')).toMatch(/^John 3:16-18 \(NKJV\)\n/); } finally { note.mockRestore(); g.__ALL_BOOKS = was; }
  });
  it('a note made in another Bible than the reader’s own is named by it, where its mark kept it, else by neither', () => {
    settings = { copyScripture: 'translation', translation: 'kjv' };
    const was = [g.__ALL_BOOKS, g.BIBLE_KJV, g.TRANSLATION_OPTIONS];
    g.TRANSLATION_OPTIONS = translationLines();
    g.__ALL_BOOKS = { john: { id: 'john', title: 'John', chapters: [{ num: 3, sections: [{ verses: [{ n: 16, text: 'For God so loved the world that He gave' }] }] }] } };
    g.BIBLE_KJV = { john: { 3: [{ n: 16, text: 'For God so loved the world, that he gave' }, { n: 17, text: 'For God sent not his Son' }] } };
    const card = (/** @type {string} */ fullText, keys = ['bible:john:3:16']) => {
      const note = vi.spyOn(NoteStore, 'get').mockReturnValue({ keys, fullText });
      try { return cardText({ type: 'note-card', noteGroupId: 'n' }, 'copy').split('\n')[0]; } finally { note.mockRestore(); }
    };
    try {
      expect(card('For God so loved the world in this way')).toBe('John 3:16');
      expect(card('For God so loved the world, that he gave')).toBe('John 3:16 (KJV)');
      expect(card('For this is how God loved the world … For God sent not his Son', ['bible:john:3:16', 'bible:john:3:17'])).toBe('John 3:16-17');
      expect(card('that he gave … For God sent not his Son', ['bible:john:3:16', 'bible:john:3:17'])).toBe('John 3:16-17 (KJV)');
      const marks = vi.spyOn(AnnotationStore, 'getByGroup').mockReturnValue(/** @type {any} */ ([{ key: 'bible:john:3:16', ann: { bible: 'web' } }]));
      expect(card('For God so loved the world in this way')).toBe('John 3:16 (WEB)');
      marks.mockRestore();
    } finally { [g.__ALL_BOOKS, g.BIBLE_KJV, g.TRANSLATION_OPTIONS] = was; }
  });
});

describe('where a copied passage is from', () => {
  it('a study’s page goes by the names over it', () => {
    const refs = texts.filter(([c]) => c.study).map(([, e]) => passageReference(['letter:' + e.id + ':1']));
    expect(refs).toHaveLength(72);
    expect(refs).toContain('Purity, Part Two: Avoiding Sin');
    expect(refs).toContain('YAHUSHUA More Than a Man, Chapter 18: YahuShua The Messiah Raises the Dead');
    expect(refs).toContain('YAHUSHUA More Than a Man: Preface');
    expect(refs.filter((r) => /: ?\(|:$|^(.+) \(\1\)$/.test(r))).toEqual([]);
  });
  it('what The Holy Days gathers from another collection goes by its place there, as the same words there do', () => {
    const holy = texts.filter(([c]) => c.volKey === 'holydays').map(([, e]) => passageReference([(HOLY_DAYS_LETTER_IDS.has(e.id) ? 'letter:' : 'wtlb:') + e.id + ':1']));
    expect(holy).toContain('Embracing The Gift (Words To Live By: Part One)');
    expect(holy).toContain('Volume Two, Letter 7: Do This in Remembrance of Me');
    expect(passageSourceFor(['wtlb:embracing-the-gift:1']).siteLink).toMatch(/Words_To_Live_By:_Part_One#Embracing_The_Gift$/);
  });
  it('a letter keeps its volume and number', () => {
    expect(passageReference(['letter:the-wide-path:3'])).toBe('Volume Two, Letter 1: The Wide Path');
    expect(passageReference(['blessed:' + texts.find(([c, e]) => c.volKey === 'blessed' && e.id !== 'introduction')[1].id + ':0'])).toMatch(/ \(The Blessed\)$/);
  });
  it('the words of a letter a footnote points at are that letter’s', () => {
    let quotes = 0;
    const lost = [];
    for (const [c, e] of texts) for (const [n, fn] of Object.entries(e.footnotes || {})) {
      const { words, from } = linkedPassage(fn, noteFace(fn).link);
      if (!words.length) continue;
      quotes++;
      if (!passageReference([from]) || passageReference([from]) === passageReference([c.kind + ':' + e.id])) lost.push(e.id + ' ' + n);
    }
    expect(quotes).toBeGreaterThan(20);
    expect(lost).toEqual([]);
    expect(linkedPassage({ text: 'x' }, null)).toEqual({ words: [] });
  });
});

describe('a note in a list that leaves the app', () => {
  const full = (key) => noteSourceInFull({ keys: [key + ':1'] });
  it('says which collection its letter is in, so no two of one name are the same', () => {
    expect(full('letter:the-wide-path')).toBe('The Wide Path (Volume Two)');
    expect(full('letter:purity-ch2')).toMatch(/Avoiding Sin.* \(Purity\)$/);
    const by = new Map();
    for (const [c, e] of texts) {
      if (c.volKey === 'holydays') continue;   // The Holy Days': the same texts again
      const key = (e.paragraphs ? (c.kind === 'blessed' ? 'blessed:' : 'wtlb:') : 'letter:') + keyIdOf(e.id, c.volKey), name = full(key);
      by.set(name, new Set([...(by.get(name) || []), key]));
    }
    expect([...by].filter(([, keys]) => keys.size > 1).map(([name]) => name)).toEqual([]);
  });
  it('a letter The Holy Days gathers is said to be in its own collection, as a copy says; another text of the same id is not', () => {
    expect(full('letter:do-this-in-remembrance-of-me')).toBe('Do This in Remembrance of Me (Volume Two)');
    expect(full('letter:walking-in-the-footsteps-of-the-messiahs-passion')).toMatch(/ \(Volume Four\)$/);
    expect(full('letter:devotion')).toBe("Devotion (Letters to The Lord's Little Flock)");
    expect(full('wtlb:devotion')).toBe('Devotion (Words To Live By: Part One)');
    expect(passageReference(['wtlb:devotion:1'])).toBe('Devotion (Words To Live By: Part One)');
  });
  it('three Introductions, each by its own book (words-3); a verse and an empty note as in the app', () => {
    expect(INTROS.map(([id]) => full('wtlb:' + id))).toEqual(INTROS.map(([, book]) => 'Introduction (' + book + ')'));
    for (const keys of [['bible:john:3:16', 'bible:john:3:17'], ['study:matthew-5:3'], []]) expect(noteSourceInFull({ keys })).toBe(noteSourceLabel({ keys }));
  });
});

it('a bookmark in a study goes by the study’s short name, as a note in it does: one had four lines under its name (12-27)', () => {
  const parts = texts.filter(([c]) => c.study), said = parts.map(([, e]) => _bookmarkSourcePlace('letter:' + e.id));
  // one that is a single page is named by the row's first line: here it says where it stands
  expect(said).toEqual(parts.map(([c, e]) => (c.study.title === e.title ? 'Studies' : g.studyShortTitle(c.study.title))));
  expect(said).toContain('YAHUSHUA More Than a Man');
});

describe('three Introductions, one id (words-3)', () => {
  it('a copy names its own book and gives that book’s address, on the website and in the app', () => {
    for (const [id, book, , , site] of INTROS) {
      expect(passageReference(['wtlb:' + id + ':0'])).toBe('Introduction (' + book + ')');
      expect(passageSourceFor(['wtlb:' + id + ':0']).siteLink).toMatch(new RegExp('/' + site + '#Introduction$'));
      expect(passageLinkFor('wtlb:' + id + ':0')).toMatch(new RegExp('/wtlb-' + id + '\\?p=wtlb:' + id + ':0$'));
    }
  });
  it('a bookmark, a link from its words and a link to it open their own book, by the entry’s own id', () => {
    for (const [id, book, screen, volKey] of INTROS) {
      const key = 'wtlb:' + id + ':0';
      expect(_bookmarkSourceEndpoint(key)).toMatchObject({ key, screen, entryId: 'introduction' });
      expect(_bookmarkSourcePlace(key)).toContain(book);
      expect(buildSourceEndpoint(key, 'Introduction', 0, 4, 'WORD')).toMatchObject({ key, screen, entryId: 'introduction', collection: book });
      expect(navItemToEndpoint({ kind: volKey === 'blessed' ? 'blessed-entry' : 'wtlb-entry', entryId: 'introduction', screen, collection: book, volKey, label: 'Introduction' })).toMatchObject({ key, screen });
      expect(endpointFor({ entryId: 'introduction', volKey })).toMatchObject({ screen, key: expect.stringMatching(new RegExp('^wtlb:' + id + ':')) });
      expect(letterKeys(volKey, 'introduction')).toBe('wtlb:' + id + ':');
    }
  });
});
