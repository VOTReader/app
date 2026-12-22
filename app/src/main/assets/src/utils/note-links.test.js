// @ts-nocheck: globals stubbed per test
/* note-links.test.js: what a footnote is and where it leads, the same on the card and in the list. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { noteFace, footnoteInAppLink, inAppLinkForTitle, openInAppPage } from './note-links.js';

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
    { id: 'sotd-1', title: 'Introduction' }, { id: 'sotd-2', title: 'Q & A: What is the State of the Dead?' }, { id: 'sotd-3', title: 'Q & A: What is the Fate of the Wicked?' }] }];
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
