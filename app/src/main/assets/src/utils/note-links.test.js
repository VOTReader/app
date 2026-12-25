// @ts-nocheck: globals stubbed per test
/* note-links.test.js: what a footnote is and where it leads, the same on the card and in the list. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { noteFace, footnoteInAppLink, inAppLinkForTitle, openInAppPage, whenKnown } from './note-links.js';
import { setReadingHost } from './reading-list.js';

const g = globalThis;
const STUDY = 'The State of the Dead';
const SITE = 'https://www.thevolumesoftruth.com/';
const PART = SITE + 'The_State_of_the_Dead#PART_2_-_Q_.26_A:_What_is_the_Fate_of_the_Wicked.3F';
beforeEach(() => {
  g.VOT_LETTER_REGISTRY = new Map([
    [STUDY + '::' + STUDY, { id: 'sotd-1', screen: 'bible-study-chapter', studyId: 'sotd', studyChapterId: 'sotd-1', isStudy: true }],
    ['Answers Only God Can Give::Regarding True Repentance', {}],
    ['Volume Three::Death and Deliverance', { id: 'death', volKey: 'three' }],
  ]);
  g.BIBLE_STUDIES = [{ id: 'sotd', slug: 'sotd', title: STUDY, chapters: [
    { id: 'sotd-1', title: 'Introduction' }, { id: 'sotd-2', title: 'Q & A: What is the State of the Dead?' }, { id: 'sotd-3', title: 'Q & A: What is the Fate of the Wicked?',
      blocks: [{ type: 'para', segments: [] }, { type: 'heading', text: '(*Verses Often Stumbled Over)' }] }] }];
  g.COLLECTIONS = [{ key: 'three', label: 'Volume Three', registryLabel: 'Volume Three' }];
});
afterEach(() => { for (const k of ['VOT_LETTER_REGISTRY', 'BIBLE_STUDIES', 'COLLECTIONS']) delete g[k]; delete window.__loadAnswersCorpus; vi.restoreAllMocks(); });

describe('noteFace', () => {
  it('a verse, and a prose note that is nothing but a reference', () => {
    expect(noteFace({ type: 'scripture', ref: 'Psalm 113:7 (ASV)' })).toMatchObject({ ref: 'Psalm 113:7 (ASV)', title: 'Psalm 113:7', tag: 'ASV', text: '' });
    expect(noteFace({ type: 'note', text: 'Revelation 17' })).toMatchObject({ ref: 'Revelation 17', title: 'Revelation 17' });
  });
  it('a letter named by its web address alone', () => {
    const f = noteFace({ type: 'note', text: 'See: "Death and Deliverance"', url: SITE + 'Death_and_Deliverance' });
    expect(f).toMatchObject({ title: 'Death and Deliverance', tag: 'Volume Three', text: '', ref: '' });
    expect(f.link).toEqual({ collection: 'Volume Three', letterTitle: 'Death and Deliverance' });
  });
  it('a pointer that says more than the title keeps its words', () => {
    const text = 'See: "Death and Deliverance", the last paragraph';
    expect(noteFace({ type: 'note', text, url: SITE + 'Death_and_Deliverance' }).text).toBe(text);
  });
  it('an Answers topic not on the page yet is still a topic', () => {
    g.VOT_LETTER_REGISTRY = new Map();
    const f = noteFace({ type: 'note', text: 'See: "Regarding True Repentance"', url: 'https://answersonlygodcangive.com/Regarding_True_Repentance' });
    expect(f).toMatchObject({ title: 'Regarding True Repentance', tag: 'Answers Only God Can Give', link: { answers: true } });
  });
  it('plain words, a page of another site, and no note at all', () => {
    expect(noteFace({ type: 'note', text: 'Words.' })).toMatchObject({ title: '', text: 'Words.', link: null, url: '' });
    expect(noteFace({ type: 'link', text: 'A page', url: 'https://example.org/' })).toMatchObject({ link: null, url: 'https://example.org/' });
    expect(noteFace(undefined)).toMatchObject({ title: '', text: '', link: null });
  });
});

/* reader-behaviour-n1: a footnote naming one part of a study opened it at its first chapter; the registry keys a study
   by its first chapter only. */
describe('a footnote naming one part of a study lands on that part', () => {
  it('with its own in-app link, the corpus object untouched', () => {
    const fn = { type: 'note', text: 'See: "PART 2"', url: PART, link: { collection: STUDY, letterTitle: STUDY } };
    expect(footnoteInAppLink(fn)).toMatchObject({ study: true, studyChapterId: 'sotd-3', partTitle: 'Q & A: What is the Fate of the Wicked?' });
    expect(fn.link).toEqual({ collection: STUDY, letterTitle: STUDY });
    expect(noteFace(fn).tag).toBe('Q & A: What is the Fate of the Wicked?');
  });
  it('with a web address alone; with no section it opens the study', () => {
    expect(noteFace({ type: 'note', text: 'See the study', url: PART }).link.studyChapterId).toBe('sotd-3');
    const bare = noteFace({ type: 'note', text: 'See the study', url: SITE + 'The_State_of_the_Dead' });
    expect(bare.link).toMatchObject({ study: true });
    expect(bare.link.studyChapterId).toBeUndefined();
  });
  it('a section inside a part: the part, and the place in it; a part itself needs no place', () => {
    const at = noteFace({ type: 'note', text: 'See the study', url: SITE + 'The_State_of_the_Dead#(*Verses_Often_Stumbled_Over)' }).link;
    expect(at).toMatchObject({ studyChapterId: 'sotd-3', landing: { type: 'excerpt', letterId: 'sotd-3', para: 1 } });
    expect(noteFace({ type: 'note', text: 'See the study', url: PART }).link.landing).toBeUndefined();
  });
});

describe('a note that names a whole collection (notes-16)', () => {
  it('is headed by the collection\'s name, said once', () => {
    g.COLLECTIONS = [{ key: 'holydays', label: 'Regarding The Holy Days', registryLabel: 'Regarding The Holy Days' }];
    const f = noteFace({ type: 'note', text: 'See: "Regarding The Holy Days"', url: SITE + 'Regarding_The_Holy_Days', link: { collection: 'Regarding The Holy Days' } });
    expect(f).toMatchObject({ title: 'Regarding The Holy Days', tag: '', text: '', link: { collection: 'Regarding The Holy Days' } });
  });
});

describe('openInAppPage', () => {
  const page = { title: 'Regarding True Repentance', answers: true };
  it('fetches the topics first when they are not on the page, and falls back to the web', async () => {
    const web = vi.spyOn(window, 'open').mockImplementation(() => null);
    const go = vi.fn();
    const all = g.VOT_LETTER_REGISTRY;
    g.VOT_LETTER_REGISTRY = new Map();
    window.__loadAnswersCorpus = vi.fn(async () => { g.VOT_LETTER_REGISTRY = all; });
    openInAppPage(page, 'https://a.test/x', go);
    expect(go).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(go).toHaveBeenCalledWith(inAppLinkForTitle(page.title, true)));
    expect(web).not.toHaveBeenCalled();
    window.__loadAnswersCorpus = vi.fn(async () => { throw new Error('offline'); });
    g.VOT_LETTER_REGISTRY = new Map();
    openInAppPage(page, 'https://a.test/x', go);
    await vi.waitFor(() => expect(web).toHaveBeenCalledWith('https://a.test/x', '_blank', 'noopener'));
    expect(go).toHaveBeenCalledTimes(1);
  });
});

describe('a study before its file is on the page', () => {
  const NOTE = { type: 'note', text: 'See the study', link: { collection: STUDY, letterTitle: STUDY }, url: PART };
  const known = g.VOT_LETTER_REGISTRY;
  let studies, table;
  beforeEach(() => { studies = g.BIBLE_STUDIES; table = g.VOT_LETTER_REGISTRY; delete g.BIBLE_STUDIES; g.VOT_LETTER_REGISTRY = new Map(); document.body.innerHTML = ''; });
  afterEach(() => { delete g.loadBibleStudies; setReadingHost(null); g.VOT_LETTER_REGISTRY = known; });
  const lands = (ok = true) => { g.loadBibleStudies = vi.fn(async () => { if (ok) { g.BIBLE_STUDIES = studies; g.VOT_LETTER_REGISTRY = table; } return ok; }); };
  const said = () => document.body.textContent;

  it('is a study on the card at once, its name said once', () => {
    expect(noteFace(NOTE)).toMatchObject({ title: STUDY, tag: 'Bible Study', link: { study: true } });
  });
  it('a tap waits for the file, then opens the part the note names', async () => {
    lands();
    const go = vi.fn();
    whenKnown(footnoteInAppLink(NOTE), go);
    expect(go).not.toHaveBeenCalled();
    expect(said()).toContain('Loading the study…');
    await vi.waitFor(() => expect(go).toHaveBeenCalledTimes(1));
    expect(go.mock.calls[0][0]).toMatchObject({ study: true, studyChapterId: 'sotd-3' });
  });
  it('says so when the file does not come', async () => {
    lands(false);
    const go = vi.fn();
    whenKnown(footnoteInAppLink(NOTE), go);
    await vi.waitFor(() => expect(said()).toContain('Couldn’t load the study.'));
    expect(go).not.toHaveBeenCalled();
  });
  it('a reader who has gone on is left where he is', async () => {
    lands();
    let tab = { screen: 'vot-three-letter', letterId: 'death' };
    setReadingHost({ tab: () => tab, patch: () => {} });
    const go = vi.fn();
    whenKnown(footnoteInAppLink(NOTE), go);
    tab = { screen: 'bible-ch', bookId: 'john', chapterNum: 3 };
    await g.loadBibleStudies.mock.results[0].value;
    await Promise.resolve();
    expect(go).not.toHaveBeenCalled();
  });
  it('a topic of the Answers named in the text: its file comes first, then it opens', async () => {
    const topic = { collection: 'Answers Only God Can Give', letterTitle: 'Regarding the First Death' }, go = vi.fn();
    window.__loadAnswersCorpus = vi.fn(async () => { g.VOT_LETTER_REGISTRY = new Map([['Answers Only God Can Give::Regarding the First Death', { id: 't' }]]); });
    whenKnown(topic, go);
    expect(go).not.toHaveBeenCalled();
    expect(said()).toContain('Loading the topic…');
    await vi.waitFor(() => expect(go).toHaveBeenCalledWith(topic));
    whenKnown(topic, go);                                        // it is there now
    expect(go).toHaveBeenCalledTimes(2);
    expect(window.__loadAnswersCorpus).toHaveBeenCalledTimes(1);
  });
  it('and says so when it does not come', async () => {
    window.__loadAnswersCorpus = vi.fn(() => Promise.reject(new Error('offline')));
    const go = vi.fn();
    whenKnown({ collection: 'Answers Only God Can Give', letterTitle: 'Regarding the First Death' }, go);
    await vi.waitFor(() => expect(said()).toContain('Couldn’t load the topic.'));
    expect(go).not.toHaveBeenCalled();
  });
  it('any other link, and a study that is there, opens at once', () => {
    lands();
    const go = vi.fn(), letter = { collection: 'Volume Three', letterTitle: 'Death and Deliverance' };
    whenKnown(letter, go);
    g.VOT_LETTER_REGISTRY = table;
    whenKnown({ collection: STUDY, letterTitle: STUDY }, go);
    expect(go).toHaveBeenCalledTimes(2);
    expect(g.loadBibleStudies).not.toHaveBeenCalled();
  });
});
