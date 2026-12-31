/* site-sync: a Bible study's page as the app's chapters (studies.mjs), carried into them and proved. The page here is made up; its
   shapes are those of the four studies the website has as pages: a title over an introduction, headings that begin a chapter and
   headings inside one, notes that count on, underlined passages with a bold word in them, a list, a rule. */
import { describe, it, expect } from 'vitest';
import { pageChapters, carryChapter, proveStudy, studyOdds, STUDY_PAGES, passageOf, putRefs, withoutRefs } from './studies.mjs';
import { carryText } from './carry.mjs';
import { carryRows, charMap } from './audio-offsets.mjs';

const P = '<p><span style="color:#f2f2f2">', E = '</span></p>\n\n';
const WIKI = '==Introduction==\n'
  + P + 'Two points to remember...' + E + P + '1. <strong>"Hell"</strong> is a mistranslation (*<em>Hades</em> too).' + E
  + '<ul><li>A row.</li></ul>\n'
  + '=PART 1 - Q &amp; A: What is it?=\n'
  + P + '"<u>He <em><strong>breathed</strong></em> on them</u>, and said to them"[http://bit.ly/2B66wzF] ~ <em>(John 20:22 NKJV)</em>' + E
  + '----\n' + P + '<em>From [[A Letter]]</em>' + E
  + '==(A heading inside)==\n' + P + 'The end.[http://www.biblestudytools.com/nkjv/passage/?q=matthew+22:32;mark+12:27]' + E
  + '=Additional Links=\n*[https://example.org Else]\n';
const auto = (/** @type {string} */ u, /** @type {number} */ n) => '<a rel="nofollow" class="external autonumber" href="' + u + '">[' + n + ']</a>';
const HTML = '<h2><span class="mw-headline" id="Introduction">Introduction</span></h2>'
  + '<p><span>Two points to remember...</span></p><p><span>1. <strong>"Hell"</strong> is a mistranslation (*<em>Hades</em> too).</span></p><ul><li>A row.</li></ul>'
  + '<h1><span class="mw-headline" id="PART_1">PART 1 - Q &amp; A: What is it?</span></h1>'
  + '<p>"<u>He <em><strong>breathed</strong></em> on them</u>, and said to them"' + auto('http://bit.ly/2B66wzF', 1) + ' ~ <em>(John 20:22 NKJV)</em></p><hr />'
  + '<p><em>From <a href="/A_Letter" title="A Letter">A Letter</a></em></p>'
  + '<h2><span class="mw-headline" id="x">(A heading inside)</span></h2><p>The end.' + auto('http://www.biblestudytools.com/nkjv/passage/?q=matthew+22:32;mark+12:27', 2) + '</p>'
  + '<h1><span class="mw-headline" id="l">Additional Links</span></h1><ul><li><a href="https://example.org">Else</a></li></ul>';
/** The app's, as it stood: run together, bold italic for underlined, a note numbered by its passage, a reference tapped. */
const was = () => ({ chapters: [
  { id: 'a', num: 0, title: 'Introduction', footnotes: {}, blocks: [
    { type: 'heading', level: 2, text: 'Introduction' },
    { type: 'para', segments: [{ t: 'text', v: 'Two points to remember... 1.' }, { t: 'bold-italic', v: '"Hell"' }, { t: 'text', v: 'is a mistranslation (*' }, { t: 'italic', v: 'Hades' }, { t: 'text', v: 'too).' }] },
    { type: 'para', segments: [{ t: 'text', v: '·  A row.' }] }] },
  { id: 'b', num: 1, title: 'PART 1 - Q & A: What is it?', footnotes: { 1: { type: 'scripture', ref: 'Matthew 22:32, Mark 12:27' }, 2: { type: 'scripture', ref: 'John 20:22' } }, blocks: [
    { type: 'para', segments: [{ t: 'text', v: '"' }, { t: 'bold-italic', v: 'He breathed on them' }, { t: 'text', v: ', and said to them"' }, { t: 'fn', v: '2' }, { t: 'text', v: ' ~' }, { t: 'italic', v: '({{ref:John 20:22}})' }] },
    { type: 'heading', level: 3, text: '❖' },
    { type: 'para', segments: [{ t: 'bold-italic', v: 'From A Letter' }] },
    { type: 'heading', level: 2, text: '(A heading inside)' },
    { type: 'para', segments: [{ t: 'text', v: 'The end.' }, { t: 'fn', v: '1' }] }] }] });
const link = (/** @type {string} */ u) => (u === 'wiki:A Letter' ? { collection: 'Volume One', letterTitle: 'A Letter' } : null);

describe('a study’s page', () => {
  const study = was(), page = pageChapters(study, WIKI, link);
  it('is cut into the app’s chapters, what stands at its foot left out', () => {
    expect(page.chapters.map((c) => c.title)).toEqual(['Introduction', 'PART 1 - Q & A: What is it?']);
    expect(page.chapters[1].blocks.filter((b) => b.type === 'heading').map((b) => b.text)).toEqual(['❖', '(A heading inside)']);
    expect(page.foot['Additional Links']).toEqual([{ url: 'https://example.org', label: 'Else' }]);
    expect(page.notes).toEqual({ 1: 'https://www.biblegateway.com/passage/?search=John+20:22&version=NKJV', 2: 'http://www.biblestudytools.com/nkjv/passage/?q=matthew+22:32;mark+12:27' });
  });
  it('tells a bold word inside an underlined passage from the rest of it, and upright bold from bold italic', () => {
    const [he, breathed, on] = page.chapters[1].blocks[0].segments.slice(1);
    expect([he, breathed, on]).toEqual([{ t: 'text', v: 'He', u: true }, { t: 'bold-italic', v: 'breathed', u: true }, { t: 'text', v: 'on them', u: true }]);
    expect(page.chapters[0].blocks.flatMap((b) => b.segments || []).find((s) => s.v === '"Hell"')).toEqual({ t: 'bold', v: '"Hell"' });
  });

  const done = { chapters: study.chapters.map((c, i) => carryChapter(c, page.chapters[i].blocks).entry) };
  it('carried, it agrees with the page in every word, emphasis, break, mark and note; before, it did not', () => {
    expect(new Set(proveStudy(was(), HTML).map((d) => d.kind))).toEqual(new Set(['words', 'style', 'mark', 'break']));
    expect(proveStudy(done, HTML)).toEqual([]);
  });
  it('says in words what is left, but for what accepted.json names', () => {
    const page1 = STUDY_PAGES.purity, study1 = { id: 'purity', title: 'Purity', chapters: JSON.parse(JSON.stringify(done.chapters)) };
    study1.chapters[1].blocks[4].segments[0].v = 'The End.';
    const [line, ...more] = studyOdds(study1, HTML, {});
    expect([line, more]).toEqual(['“Purity” (b) does not agree with its page, words: the app has [inside) ¶ The End.⟦⟧], the site [inside) ¶ The end.⟦⟧]', []]);
    expect(studyOdds(study1, HTML, { [page1]: { same: [{ kind: 'words', app: 'inside) ¶ The End.⟦⟧', site: 'x', why: 'y' }] } })).toEqual([]);
    expect(studyOdds({ ...study1, id: 'lamb-of-god' }, HTML, {})).toEqual([]);      // a book: it has no page to be held to
  });
  it('keeps every paragraph of the app one, an empty line where the page begins another', () => {
    expect(done.chapters.map((c) => c.blocks.length)).toEqual(study.chapters.map((c) => c.blocks.length));
    const [first, gap, second] = done.chapters[0].blocks[1].segments;
    expect([first.v, gap.t, second.v]).toEqual(['Two points to remember...\n', 'stanza-break', '1.']);
  });
  it('gives each note the page’s number, and keeps what the app opens', () => {
    expect(done.chapters[1].footnotes).toEqual({ 1: { type: 'scripture', ref: 'John 20:22' }, 2: { type: 'scripture', ref: 'Matthew 22:32, Mark 12:27' } });
    expect(JSON.stringify(done.chapters[1].blocks)).toContain('({{ref:John 20:22}} NKJV)');
    expect(done.chapters[1].blocks[2].segments[1]).toEqual({ t: 'letter-link', label: 'A Letter', link: { collection: 'Volume One', letterTitle: 'A Letter' } });
  });
  it('a note the app does not have is asked for by its number', () => {
    const less = was(); less.chapters[1].blocks[0].segments.splice(3, 1);
    expect(() => carryChapter(less.chapters[1], page.chapters[1].blocks)).toThrow(/a note the app does not have.*note 1 of b/);
    expect(carryChapter(less.chapters[1], page.chapters[1].blocks, { 1: { type: 'scripture', ref: 'John 20:22' } }).entry.footnotes[1].ref).toBe('John 20:22');
  });
  it('a link that is only words in the app stops it: nothing else would say so', () => {
    const other = was(); other.chapters[1].blocks[2].segments[0].t = 'italic';
    expect(() => carryChapter(other.chapters[1], page.chapters[1].blocks)).toThrow(/only words in the app.*A Letter in b/);
  });
  it('a chapter whose heading is not on the page stops it', () => {
    const other = was(); other.chapters[1].title = 'PART 2';
    expect(() => proveStudy(other, HTML)).toThrow(/not on the page.*PART 2/);
  });
});

describe('what a note opens', () => {
  it('a passage, on whatever site and however many', () => {
    expect(passageOf('http://www.biblestudytools.com/nkjv/passage/?q=matthew+22:32;mark+12:27')).toBe('Matthew 22:32, Mark 12:27');
    expect(passageOf('http://www.biblestudytools.com/cjb/2-peter/passage/?q=2+peter+1:20-21')).toBe('2 Peter 1:20-21 (CJB)');
    expect(passageOf('http://www.biblestudytools.com/nas/psalms/146-4.html')).toBe('Psalms 146:4 (NASB)');
    expect(passageOf('https://www.biblestudytools.com/john/3-36-compare.html')).toBe('John 3:36');
    expect(passageOf('http://bit.ly/2BBO9mr')).toBe('John 7:37-39 (GNT)');
    expect(passageOf('http://answersonlygodcangive.com/Regarding_the_Second_Death')).toBe('');
    expect(passageOf('https://www.biblegateway.com/passage/?search=Romans%206%3A23%3B%20Ezekiel%2018%3A4%2C%2020&version=NKJV')).toBe('Romans 6:23, Ezekiel 18:4, Ezekiel 18:20');
    expect(passageOf('https://www.biblegateway.com/passage/?search=John%203%3A16%2C%2018-19&version=CJB')).toBe('John 3:16, John 3:18-19 (CJB)');
  });
});

describe('a reference in the words', () => {
  const para = (/** @type {string} */ v) => [{ type: 'para', segments: [{ t: 'text', v }] }];
  it('stands on the same words again, the edition in brackets', () => {
    expect(putRefs(para('One. ( {{ref:Genesis 15:2}} ) Two.'), para('One. (Genesis 15:2) Two.'))[0].segments[0].v).toBe('One. ({{ref:Genesis 15:2}}) Two.');
    expect(putRefs(para('~ ({{ref:2 Peter 1:20-21 (CJB)}})'), para('~ (2 Peter 1:20-21 CJB)'))[0].segments[0].v).toBe('~ ({{ref:2 Peter 1:20-21 (CJB)}})');
    expect(() => putRefs(para('({{ref:Jude 1:7}})'), para('nothing'))).toThrow(/Jude 1:7/);
  });
  it('is its bare words to whoever reads them', () => { expect(withoutRefs(para('({{ref:Jude 1:7}})'))[0].segments[0].v).toBe('(Jude 1:7)'); });
});

describe('carryText', () => {
  it('a style that runs through two paragraphs is carried into both', () => {
    const p = (/** @type {string} */ t, /** @type {string} */ v) => ({ type: 'para', segments: [{ t, v }] });
    expect(carryText([p('bold-italic', 'One.'), p('bold-italic', 'Two.')], [p('bold', 'One.'), p('bold', 'Two.')], () => false).blocks).toEqual([p('bold', 'One.'), p('bold', 'Two.')]);
  });
});

describe('the light on the words', () => {
  it('a line’s end where a space stood moves nothing, in a paragraph of any length', () => {
    const a = 'word '.repeat(3000), b = a.replace(/ /g, (_m, k) => (k % 50 === 4 ? '\n' : ' '));
    expect(charMap(a, b).every((n, k) => n === k)).toBe(true);
  });
  it('a row never begins on the space before its words', () => {
    expect(carryRows('[[1, 0, 0, 5, 0], [2, 0, 5, 14, 0]]', { was: ['Amen.— Mark 1:1'], now: ['Amen. - Mark 1:1'] })).toBe('[[1, 0, 0, 5, 0], [2, 0, 6, 15, 0]]');
  });
});
