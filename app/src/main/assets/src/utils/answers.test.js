// @ts-nocheck
/* Answers: every topic in its place on the shelves, its links and its passages right, and found by the words in it. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { isAttribution, afterDateHead, answersShortTitle, answersIndexLetter, ANSWERS_COMMANDMENTS, ANSWERS_SUBJECTS, answersTopicEntries, ANSWERS_MAIN_PAGE_ID } from './answers-shelves.js';
import { answersParaPlan, answersTocRows } from './answers-topic.js';
import { answersCardFor, answersKeyParts, answersIsTopicKey, answersSaved, answersSavedSum, answersParaSource } from './answers-extras.js';
import { answersIndexOf, answersPlainText, answersSearch, buildAnswersIndex, answersSnippet, TOPIC_SYNONYMS } from './answers-search.js';
import { answersHitSource, ANSWERS_QUESTIONS, answersAZGroups, answersPathState, answersMediaIndex, answersClosest } from './answers-browse.js';
import { passageSource, passageTextBefore, answersContents } from './answers-contents.js';
import { answersSiteOrder, ANSWERS_FD_INDEX_ID, ANSWERS_FD_INDEX_TEXT, answersSiteShelves, answersSiteNav } from './answers-site.js';
import { answersUrlAnchor, answersIdForUrl, answersEndpointForUrl, answersFragmentStart } from './answers-links.js';
import { ANSWERS_URL_ALIASES } from './answers-url-index.js';
import { answersRankedSearch } from './answers-ranked.js';
import { answersAnchorPara, answersSectionOf } from './answers-sections.js';

describe('as the website has it', () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const ctx = {};
  for (const f of ['answers.js', 'answers-meta.js']) runInNewContext(readFileSync(resolve(DATA, f), 'utf8'), ctx);
  const A = ctx.ANSWERS, M = ctx.ANSWERS_META;
  const byId = (id) => A.find((e) => e.id === id);
  const item = (id) => answersIndexOf(A).find((x) => x.entry.id === id);
  /** Every paragraph of the collection. @param {(e: any, i: number, text: string, meta: any) => void} fn */
  const each = (fn) => { for (const e of A) e.paragraphs.forEach((p, i) => fn(e, i, p.text, M[e.id])); };
  const bare = (s) => s.replace(/[_*]/g, '');

  describe('a dated header', () => {
    it('ends where the passage in the same paragraph begins; those words are drawn, found and quoted as the passage', () => {
      const held = [];
      each((e, i, t, m) => { const p = answersParaPlan(e, m, i); if (p.headEnd) held.push([e.id, i, t.slice(p.headEnd).trim().slice(0, 19)]); });
      expect(held).toEqual([['regarding-hell-and-eternal-torment', 46, '**_Thus says The Lo'], ['regarding-the-holidays-of-men', 159, '**_Thus says The Lo']]);
      expect(answersSearch(answersIndexOf(A), 'pretense is unbecoming of a servant').groups.map((g) => g.entry.id)).toContain('regarding-the-holidays-of-men');
      expect(passageTextBefore(byId('regarding-the-holidays-of-men').paragraphs, 160)).toMatch(/^Thus says The Lord to those who have chosen/);
      // a header whose own lines stand apart is a header to its end
      expect(afterDateHead('_7/5/10_ **_From The Lord_**\n\n_For All Those Who Have Ears to Hear_')).toBe('');
    });
  });

  describe('a passage is credited to what its page names', () => {
    it('a card, a search result, a copy and Contents name the letter of the line that closes the passage, in all 15', () => {
      let n = 0;
      each((e, i, t, m) => {
        if (!t.startsWith('**') || !isAttribution(t)) return;
        n++;
        const said = bare(t).split(':').slice(1).join(':').trim();
        const own = item(e.id).passages.find((p) => p.src === i).paras.at(-1).index;   // the last: an "Also see" line of the passage before may stand first
        expect(answersCardFor(e, item(e.id), own, 'x', m.sections).cite, e.id + ':' + i).toContain(said.slice(0, 20));
        expect(answersHitSource(e, { src: i, date: '' }, answersPlainText), e.id + ':' + i).toContain(said.slice(0, 20));
        expect(passageSource(e.paragraphs, own, own), e.id + ':' + i).toBeNull();   // no letter of the app's by that line: the copy names the topic
        expect(answersTocRows(e, m).some((r) => r.ex.some((x) => x.at === i && said.startsWith(x.title.slice(0, 20)))), e.id + ':' + i).toBe(true);
      });
      expect(n).toBeGreaterThanOrEqual(15);
    });
    it('an addendum, and a page of The Blessed quoted beyond the entry the tap opens, in the site\'s own words', () => {
      const e = byId('regarding-obedience');
      expect(e.paragraphs[94]).toMatchObject({ text: '~ [From “Obey God” ~ Volume 4]', site: 'Addendum to “Obey God”' });   // the line itself finds the letter
      const first = item(e.id).passages.find((p) => p.src === 94).paras[0].index;
      expect(answersCardFor(e, item(e.id), first, 'x', null).cite).toBe('Addendum to “Obey God” · Volume 4');
      expect(answersParaPlan(e, M[e.id], 94)).toMatchObject({ title: '“Obey God”', site: { title: 'Addendum to “Obey God”', collection: 'Volume 4' } });
      expect(answersTocRows(e, M[e.id]).flatMap((r) => r.ex).find((x) => x.at === 94).site).toBe('Addendum to “Obey God”');
      const p = byId('regarding-patience');
      expect(answersCardFor(p, item(p.id), item(p.id).passages.find((x) => x.src === 38).paras[0].index, 'x', null).cite).toBe('The Blessed');
    });
  });

  describe('links, lists and videos', () => {
    it('a page that lists a whole volume opens the app\'s own list of it', () => {
      const L = M['regarding-scoffers'].links['8'].find((x) => /Volume_7$/.test(x.url));
      expect(L).toMatchObject({ kind: 'letter', collection: 'Volume 7' });
      expect(L.title).toBeUndefined();
    });
  });
});

describe('browsing', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const ctx = {};
  runInNewContext(readFileSync(resolve(here, '..', 'data', 'answers.js'), 'utf8'), ctx);
  runInNewContext(readFileSync(resolve(here, '..', 'data', 'answers-meta.js'), 'utf8'), ctx);
  const A = ctx.ANSWERS;
  const M = ctx.ANSWERS_META;
  const E = (id) => A.find((e) => e.id === id);

  describe('on the real corpus', () => {
    it('every question opens a topic that exists; six are chips', () => {
      expect(ANSWERS_QUESTIONS).toHaveLength(12);
      for (const [label, id] of ANSWERS_QUESTIONS) {
        expect(label.startsWith('…') && label.endsWith('?'), label).toBe(true);
        expect(E(id), id).toBeTruthy();
      }
    });
    it('A–Z holds every topic once (no Main Page), grouped by letter', () => {
      const az = answersAZGroups(A);
      const letters = az.map((g) => g.letter);
      expect(letters[0]).toBe('#');
      expect(letters.slice(1)).toEqual([...new Set(letters.slice(1))].sort());
      for (const g of az) for (const e of g.entries) expect(answersIndexLetter(e.title), e.title).toBe(g.letter);
      const ids = az.flatMap((g) => g.entries.map((e) => e.id));
      expect(ids.slice().sort()).toEqual(A.map((e) => e.id).filter((id) => id !== 'answers-main-page').sort());
      expect(ids).not.toContain('answers-main-page');
    });
    it('the reading path: start, then the first unread topic after the last one finished, then again', () => {
      const order = answersSiteOrder(A);
      expect(answersPathState(A, () => false, null)).toMatchObject({ kind: 'start', n: 0 });
      expect(answersPathState(A, () => false, null).entry.id).toBe('answers-main-page');
      const read = new Set([order[0].id, order[1].id]);
      const p = answersPathState(A, (id) => read.has(id), order[1].id);
      expect(p).toMatchObject({ kind: 'continue', n: 2 });
      expect(p.entry.id).toBe(order[2].id);
      read.add(order[3].id);
      // the next unread one is skipped past a topic already read
      expect(answersPathState(A, (id) => read.has(id), order[1].id).entry.id).toBe(order[2].id);
      read.add(order[2].id);
      expect(answersPathState(A, (id) => read.has(id), order[2].id).entry.id).toBe(order[4].id);
      expect(answersPathState(A, () => true, order[5].id).kind).toBe('again');
      // a topic that is not read is no pointer
      expect(answersPathState(A, () => false, order[9].id).kind).toBe('start');
      // after a restore the read marks are back, the topic finished last is not known
      const back = new Set(order.slice(0, 5).map((e) => e.id));
      expect(answersPathState(A, (id) => back.has(id), '')).toMatchObject({ kind: 'continue', n: 5 });
    });
    it('Charts & videos lists every item the sidecars name, nothing fetched', () => {
      const mi = answersMediaIndex(A, M);
      const named = (...kinds) => A.flatMap((e) => (M[e.id].media || []).filter((m) => kinds.includes(m.kind)).map((m) => m.url)).sort();
      const urls = (list) => list.map((m) => m.url).sort();
      expect(urls(mi.videos)).toEqual(named('video'));
      expect(urls(mi.lists)).toEqual(named('playlist', 'channel'));
      // every file a page names, and the PDF the Main Page links in its own words
      expect(urls(mi.files.filter((f) => f.id !== 'answers-main-page'))).toEqual(A.filter((e) => e.id !== 'answers-main-page')
        .flatMap((e) => (M[e.id].media || []).filter((m) => ['audio', 'pdf', 'download'].includes(m.kind)).map((m) => m.url)).sort());
      expect(mi.files[0].url).toMatch(/be_part\.pdf$/);
      expect(mi.charts.map((c) => c.src).sort()).toEqual([...new Set(A.flatMap((e) => (M[e.id].media || []).filter((m) => m.kind === 'image' && m.at !== -1).map((m) => m.src)))].sort());
      // in the site's reading order
      const place = (id) => answersSiteOrder(A).findIndex((e) => e.id === id);
      expect(mi.files.map((f) => place(f.id))).toEqual(mi.files.map((f) => place(f.id)).sort((x, y) => x - y));
      for (const v of mi.videos) expect(String(v.url)).toMatch(/^https:\/\/(www\.)?youtube\.com\/|^https:\/\/youtu\.be\//);
      for (const c of mi.charts) expect(c.ids.length).toBeGreaterThan(0);
    });
  });

  describe('search words (f06)', () => {
    it('closest topics for a typo; none for noise', () => {
      expect(answersClosest(A, 'sabath', answersShortTitle).map((e) => e.id)).toContain('god-speaks-about-the-sabbath');
      expect(answersClosest(A, 'forgivness', answersShortTitle).map((e) => answersShortTitle(e.title)).join('|')).toMatch(/Forgive/);
      expect(answersClosest(A, 'zzqq', answersShortTitle)).toEqual([]);
      // Real words Answers does not hold: these brought The Ascension of The Messiah, and worse.
      for (const q of ['depression', 'tattoos', 'alcohol', 'lonely']) expect([q, answersClosest(A, q, answersShortTitle).map((e) => e.title)]).toEqual([q, []]);
    });
  });
});

describe("a topic's contents", () => {
  const P = (text, align = 'justify') => ({ text, align });

  describe('answersContents', () => {
    it('groups passages under the bold centred headings, each starting at its first paragraph', () => {
      const c = answersContents({ paragraphs: [
        P('**I AM COME**', 'center'),                                   // 0
        P('_2/4/11_ **_From The Lord, Our God and Savior_**'),          // 1  passage 1 starts
        P('Thus says The Lord: My sons and daughters…'),                // 2
        P('~ [From “I AM COME” ~ Volume 5]', 'right'),                  // 3
        P('✦', 'center'),                                               // 4  divider: no passage
        P('"Beloved, hear Me…"'),                                       // 5  passage 2 starts
        P('~ [From “The Cups of the Thirsty” ~ Volume 4]', 'right'),    // 6
        P('**I Shall Return**', 'center'),                              // 7
        P('"Behold, I come quickly…"'),                                 // 8
        P('~ [From "The Measuring Line" ~ Volume 5]', 'right'),         // 9  straight quotes too
      ] });
      expect(c.passages).toBe(3);
      expect(c.sections.map((s) => [s.title, s.index, s.passages.length])).toEqual([
        ['I AM COME', 0, 2], ['I Shall Return', 7, 1],
      ]);
      expect(c.sections[0].passages).toEqual([
        { index: 1, title: 'I AM COME', collection: 'Volume 5' },
        { index: 5, title: 'The Cups of the Thirsty', collection: 'Volume 4' },
      ]);
      expect(c.sections[1].passages[0]).toEqual({ index: 8, title: 'The Measuring Line', collection: 'Volume 5' });
    });
  });

  describe('on the real corpus', () => {
    const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'answers.js'), 'utf8');
    const ctx = {};
    runInNewContext(src, ctx);
    it('counts every source line of every entry exactly once', () => {
      let total = 0;
      for (const e of ctx.ANSWERS) {
        const c = answersContents(e);
        const lines = e.paragraphs.filter((p) => /^(~ \[From |\*\*(From|Excerpts?|Excerpts? from|Except from):\*\*)/.test(p.text)).length;
        expect(c.passages, e.id).toBe(lines);
        expect(c.sections.flatMap((s) => s.passages).length, e.id).toBe(lines);
        total += c.passages;
      }
      expect(total).toBeGreaterThan(1500);
    });
    it('every passage starts at a real paragraph, in order, and names its source', () => {
      for (const e of ctx.ANSWERS) {
        const idx = answersContents(e).sections.flatMap((s) => s.passages);
        for (let i = 0; i < idx.length; i++) {
          expect(idx[i].index, e.id).toBeGreaterThanOrEqual(0);
          expect(idx[i].index, e.id).toBeLessThan(e.paragraphs.length);
          if (i) expect(idx[i].index, e.id).toBeGreaterThan(idx[i - 1].index);
          expect(idx[i].title.length, e.id).toBeGreaterThan(0);
        }
      }
    });
  });

  describe('passageTextBefore', () => {
    const paras = [
      P('**I AM COME**', 'center'),                                              // 0
      P('_2/4/11_ **_From The Lord, Our God and Savior_**\n_The Word of The Lord_'), // 1 dated header: left out
      P('_Thus says The Lord:_ My sons and daughters{{ref:John 3:16}}, **hear**.'),  // 2
      P('Beloved, let go.'),                                                      // 3
      P('~ [From “I AM COME” ~ Volume 5]', 'right'),                             // 4
      P('✦', 'center'),                                                           // 5
      P('Second passage.'),                                                       // 6
      P('~ [From “B” ~ Volume 4]', 'right'),                                      // 7
    ];
    it('quotes the passage a source line closes, header out and marks stripped', () => {
      expect(passageTextBefore(paras, 4)).toBe('Thus says The Lord: My sons and daughters , hear. Beloved, let go.');
    });
  });
});

describe('beside a topic', () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const ctx = {};
  runInNewContext(readFileSync(resolve(DATA, 'answers.js'), 'utf8') + ';this.A=ANSWERS;', ctx);
  runInNewContext(readFileSync(resolve(DATA, 'answers-meta.js'), 'utf8') + ';this.M=ANSWERS_META;', ctx);
  const A = ctx.A;
  const META = ctx.M;
  const byId = (id) => A.find((e) => e.id === id);
  const NB = (s) => s.replace(/\u00a0/g, ' ');

  const mark = (gid, start, text, kind = 'highlight', extra = {}) => ({ id: gid + '-' + start, groupId: gid, kind, color: 'yellow', start, end: start + text.length, text, ...extra });

  describe('Saved answers (O5)', () => {
    it('reads only Answers topic paragraphs: a wtlb key of another collection, a letter key and a bad index are not Answers', () => {
      expect(answersKeyParts('wtlb:god-speaks-about-the-sabbath:12')).toEqual({ id: 'god-speaks-about-the-sabbath', index: 12 });
      expect(answersKeyParts('letter:the-one-who-stays-lets:3')).toBeNull();
      expect(answersKeyParts('wtlb:x:-1')).toBeNull();
      expect(answersKeyParts('wtlb:x:two')).toBeNull();
      // Number() reads all of these as numbers; a paragraph index is digits and nothing else.
      for (const bad of ['wtlb:x:', 'wtlb:x: 3', 'wtlb:x:1e2', 'wtlb:x:0x1', 'wtlb:x:3.0']) expect(answersKeyParts(bad)).toBeNull();
      expect(answersKeyParts('wtlb:x:0')).toEqual({ id: 'x', index: 0 });
      expect(answersIsTopicKey(A, 'wtlb:god-speaks-about-the-sabbath:12')).toEqual({ id: 'god-speaks-about-the-sabbath', index: 12 });
      expect(answersIsTopicKey(A, 'wtlb:devotion:3')).toBeNull();
      expect(answersIsTopicKey(null, 'wtlb:god-speaks-about-the-sabbath:12')).toBeNull();
    });

    it('groups by topic in the site\'s order and each topic in reading order; a mark across paragraphs is one, a note keeps its words', () => {
      const all = {
        'wtlb:god-speaks-about-the-sabbath:9': [mark('g2', 4, 'Remember the Sabbath')],
        'wtlb:god-speaks-about-the-sabbath:2': [mark('g1', 0, 'Thus says'), mark('n1', 20, 'keep My Sabbaths', 'note')],
        'wtlb:there-is-no-other:5': [mark('g3', 0, 'first half', 'underline')],
        'wtlb:there-is-no-other:6': [mark('g3', 0, 'second half', 'underline')],
        'wtlb:devotion:1': [mark('w1', 0, 'Words To Live By, not Answers')],
        'bible:genesis:1:1': [mark('b1', 0, 'In the beginning')],
        'wtlb:there-is-no-other:7': [{ id: 'bk', groupId: 'bk', kind: 'bookmark', start: 0, text: 'not a mark' }],
      };
      const s = answersSaved(A, all, (gid) => (gid === 'n1' ? '  Keep this one.  ' : ''));
      expect(s.topics.map((t) => t.entry.id)).toEqual(['there-is-no-other', 'god-speaks-about-the-sabbath']);
      expect(s.topics[0].items).toEqual([{ gid: 'g3', kind: 'underline', index: 5, start: 0, text: 'first half second half', words: 'first half', note: '', created: 0 }]);
      expect(s.topics[1].items.map((i) => [i.gid, i.index, i.text, i.note])).toEqual([
        ['g1', 2, 'Thus says', ''], ['n1', 2, 'keep My Sabbaths', 'Keep this one.'], ['g2', 9, 'Remember the Sabbath', ''],
      ]);
      expect([s.marks, s.notes]).toEqual([3, 1]);
      expect(NB(answersSavedSum(s))).toBe('4 highlights and notes in 2 topics');
    });
  });

  describe('Share as a card (O6)', () => {
    const idx = answersIndexOf(A);
    const itemOf = (e) => idx.find((t) => t.entry === e);

    it('cites the source line that closes the passage, with its date; a page of prose cites its section and title', () => {
      const e = byId('god-speaks-about-the-sabbath');
      expect(answersCardFor(e, itemOf(e), 2, '  Remember the Sabbath day  ', META[e.id].sections))
        .toEqual({ passage: 'Remember the Sabbath day', cite: '“You Shall Not Desecrate the Sabbath” · Volume 3', date: '3/29/06' });
      const fd = byId('false-doctrines-within-the-churches-of-men-regarding');
      const card = answersCardFor(fd, itemOf(fd), 10, 'x', META[fd.id].sections);
      expect(card.cite).toBe('Capital Punishment · ' + fd.title);
      expect(card.date).toBe('');
    });

    it('gives no letter\'s name to a verse the site quotes, or to words of its own, between two letters', () => {
      const of = (id, says) => {
        const e = byId(id), at = e.paragraphs.findIndex((p) => p.text.includes(says)), item = itemOf(e), sections = META[id].sections;
        const { cite, date } = answersCardFor(e, item, at, 'x', sections);
        return [cite, date, answersHitSource(e, answersParaSource(item, at, sections), (t) => t)];   // the card, its date, the line in Saved answers
      };
      expect(of('regarding-spiritual-gifts', 'For as in one body we have many members')).toEqual(['Romans 12:4-8 · Regarding Spiritual Gifts', '', 'Romans 12:4-8']);
      expect(of('the-name-of-the-lord', '** means:')).toEqual(['YahuShua · The Name of The Lord', '', 'YahuShua']);
      expect(of('regarding-what-is-an-abomination-to-the-lord', 'Study to show yourself approved')[0]).not.toMatch(/Volume/);
      expect(of('regarding-spiritual-gifts', 'And what is a prophet? Is he not a man')[0]).toBe('“Gnashing Children” · The Lord\'s Rebuke');   // the letter's own words keep it
    });
  });

  describe('Saved answers read a key as the paragraph\'s id (address stage)', () => {
    const E = [{ id: 'topic', title: 'Topic', paragraphs: [{ text: 'zero' }, { text: 'inserted', bid: 9 }, { text: 'one', bid: 1 }, { text: 'two', bid: 2 }] }];
    it('answersIsTopicKey gives the paragraph\'s place today; an id no paragraph holds is null', () => {
      expect(answersIsTopicKey(E, 'wtlb:topic:9')).toEqual({ id: 'topic', index: 1 });
      expect(answersIsTopicKey(E, 'wtlb:topic:2')).toEqual({ id: 'topic', index: 3 });
      expect(answersIsTopicKey(E, 'wtlb:topic:40')).toBeNull();
    });
  });
});

describe('its links', () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const ctx = {};
  runInNewContext(readFileSync(resolve(DATA, 'answers.js'), 'utf8'), ctx);
  const ANSWERS = ctx.ANSWERS;

  describe('the generated link index agrees with the corpus', () => {
    it('every URL key points at a real topic', () => {
      const ids = new Set(ANSWERS.map((e) => e.id));
      expect(Object.values(ANSWERS_URL_ALIASES).filter((id) => !ids.has(id))).toEqual([]);
    });
  });

  describe('answersIdForUrl', () => {
    it('turns a site URL into the topic a Related Topics row opens', () => {
      expect(answersIdForUrl('https://answersonlygodcangive.com/Regarding_Pride')).toEqual({ id: 'regarding-pride', anchor: null });
      expect(answersIdForUrl('https://answersonlygodcangive.com/No_Such_Page')).toBeNull();
    });

    /* Every Related Topics row the letters, the entries and the contents pages carry (2078 of the letters, 224 naming a section; Volume Two
       writes `url:` unquoted, the rest `"url":`): the in-app topic, never the website. Only the
       site's own search pages stay outside. */
    it('resolves every Related Topics row the letters carry but the site\'s search pages', () => {
      const urls = [];
      for (const f of readdirSync(DATA).filter((n) => /^(volume-|letters-|lords-rebuke|matthew\.js$|holy-days\.js$|wtlb-|contents-links)/.test(n))) {
        const text = readFileSync(resolve(DATA, f), 'utf8');
        for (const m of text.matchAll(/"?url"?:\s*"(https?:\/\/[^"]*answersonlygodcangive\.com[^"]*)"/g)) urls.push(m[1]);
      }
      expect(urls.length).toBeGreaterThanOrEqual(2078);
      const outside = urls.filter((u) => !answersIdForUrl(u));
      expect(outside.filter((u) => !/[?&]search=/.test(u))).toEqual([]);
    });
  });

  /* aogcg 1b (brief 7.2, C10/C11): a site URL names a page AND, after '#', a section of it. Both
     URL forms the site writes keep the fragment: /Title#Section and /index.php?title=Title#Section. */
  describe('answersIdForUrl — the page and the section a site URL names', () => {
    it('keeps the #fragment of both URL forms, as the site wrote it', () => {
      expect(answersIdForUrl('https://answersonlygodcangive.com/Regarding_Pride#For_the_Sake_of_Pride'))
        .toEqual({ id: 'regarding-pride', anchor: 'For_the_Sake_of_Pride' });
      expect(answersIdForUrl('http://www.answersonlygodcangive.com/index.php?title=Regarding_Pride#For_the_Sake_of_Pride'))
        .toEqual({ id: 'regarding-pride', anchor: 'For_the_Sake_of_Pride' });
      expect(answersIdForUrl('https://answersonlygodcangive.com/God_Speaks_Regarding_Those_Who_Take_His_Name_in_Vain#.22In_My_Name.22'))
        .toEqual({ id: 'god-speaks-regarding-those-who-take-his-name-in-vain', anchor: '.22In_My_Name.22' });
      // A percent-encoded fragment is decoded; an empty one is no anchor.
      expect(answersUrlAnchor('https://answersonlygodcangive.com/Regarding_Pride#The_Pride_of_Man%20Shall')).toBe('The_Pride_of_Man Shall');
      expect(answersIdForUrl('https://answersonlygodcangive.com/Regarding_Pride#')).toEqual({ id: 'regarding-pride', anchor: null });
      expect(answersUrlAnchor('https://www.thevolumesoftruth.com/Regarding_Pride#X')).toBeNull();
    });
  });

  describe('answersEndpointForUrl — the in-app jump a letter row makes', () => {
    it('opens the topic, with a section landing when the URL names one and a cleared landing when not', () => {
      expect(answersEndpointForUrl('https://answersonlygodcangive.com/Regarding_Pride#For_the_Sake_of_Pride')).toEqual({
        type: 'wtlb', screen: 'answers-entry', letterId: 'regarding-pride',
        surpriseAnchor: { type: 'section', letterId: 'regarding-pride', anchor: 'For_the_Sake_of_Pride' },
      });
      expect(answersEndpointForUrl('https://answersonlygodcangive.com/Regarding_Pride'))
        .toEqual({ type: 'wtlb', screen: 'answers-entry', letterId: 'regarding-pride', surpriseAnchor: null });
      expect(answersEndpointForUrl('https://answersonlygodcangive.com/index.php?search=mercy')).toBeNull();
    });
  });

  describe('answersFragmentStart — the words a #:~:text= link lands on', () => {
    it('reads the start of "start,end", decoded, and skips a prefix or suffix part', () => {
      expect(answersFragmentStart('https://www.thevolumesoftruth.com/Death_and_Deliverance#:~:text=Yet%20understand%20this,says%20The%20Lord.')).toBe('Yet understand this');
      expect(answersFragmentStart('https://x.com/P#:~:text=Obey%20God!')).toBe('Obey God!');
      expect(answersFragmentStart('https://x.com/P#:~:text=before-,the%20words,end,-after')).toBe('the words');
      expect(answersFragmentStart('https://x.com/P#:~:text=well%2Dbeing%20and%20peace')).toBe('well-being and peace');
    });
  });
});

describe('what is known of each topic', () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const ctx = {};
  runInNewContext(readFileSync(resolve(DATA, 'answers.js'), 'utf8'), ctx);
  runInNewContext(readFileSync(resolve(DATA, 'answers-meta.js'), 'utf8'), ctx);
  const A = ctx.ANSWERS, M = ctx.ANSWERS_META;

  const occ = (s, t, at) => { let c = 0, i = s.indexOf(t); while (i >= 0 && i < at) { c++; i = s.indexOf(t, i + 1); } return c; };
  const each = (fn) => { for (const e of A) fn(e, M[e.id] || {}, e.paragraphs); };

  describe('ANSWERS_META', () => {
    it('has one entry per Answers entry, and no other', () => {
      expect(Object.keys(M).sort()).toEqual(A.map((e) => e.id).sort());
    });

    it('a link names the words it sits on, at its offset, with their occurrence index', () => {
      let n = 0;
      each((e, m, P) => {
        for (const [k, items] of Object.entries(m.links || {})) for (const it of items) {
          n++;
          const t = P[k].text;
          expect(t.substr(it.at, it.text.length), `${e.id}:${k}`).toBe(it.text);
          expect(occ(t, it.text, it.at), `${e.id}:${k} occ`).toBe(it.occ);
          // 'contents' is the Main Page's "See left column for all topics" (the site's sidebar).
          expect(['topic', 'letter', 'study', 'search', 'external', 'scripture', 'contents'], `${e.id}:${k} kind`).toContain(it.kind);
        }
      });
      expect(n).toBeGreaterThan(600);   // c72 had 710; a conversion that loses the links fails here, a new topic does not
    });

    it('every mark range lies inside its paragraph', () => {
      each((e, m, P) => {
        for (const [k, mk] of Object.entries(m.marks || {})) {
          const L = P[k].text.length;
          for (const key of ['u', 'big', 'small']) for (const r of (mk[key] || [])) {
            expect(r[0] >= 0 && r[1] > 0 && r[0] + r[1] <= L, `${e.id}:${k} ${key} ${r}`).toBe(true);
          }
          if (mk.indent != null) expect(mk.indent, `${e.id}:${k} indent`).toBeGreaterThanOrEqual(1);
        }
      });
    });

    /* aogcg 1b: the decorations ride BESIDE the words. Every sidecar keyed by paragraph names one
       the entry has, and the paragraph text carries none of the site's markup, so a highlight keyed
       on wtlb:<id>:<index> and its text offsets stays where the reader put it. */
    it('every paragraph-keyed sidecar names a paragraph the entry has', () => {
      let keys = 0;
      each((e, m, P) => {
        for (const field of ['links', 'bareLinks', 'marks', 'notes', 'refMeta', 'attr']) {
          for (const k of Object.keys(m[field] || {})) {
            keys++;
            const i = Number(k);
            expect(Number.isInteger(i) && String(i) === k && i >= 0 && i < P.length, `${e.id} ${field}[${k}] of ${P.length}`).toBe(true);
          }
        }
      });
      expect(keys).toBeGreaterThan(0);
    });

    it('no paragraph text carries the site\'s markup (it lives in the sidecars)', () => {
      const MARKUP = ['<u>', '<u ', '</u>', '<sup', '<span', '<font', '<big', '<small', '<a ', '<br', '[[', ']]', '&nbsp;', '&amp;'];
      each((e, m, P) => {
        P.forEach((p, i) => {
          const hit = MARKUP.find((t) => String(p.text || '').includes(t));
          expect(hit, `${e.id}:${i}`).toBeUndefined();
        });
      });
    });

    it('every image sidecar names a vendored file the service worker precaches', () => {
      const ASSETS = resolve(DATA, '..', '..');
      const sw = readFileSync(resolve(ASSETS, 'service-worker.js'), 'utf8');
      const imgs = Object.entries(M).flatMap(([id, m]) => (m.media || []).filter((x) => x.kind === 'image').map((x) => [id, x]));
      expect(imgs.map(([id, x]) => `${id}@${x.at}`)).toEqual([
        'regarding-the-holy-days-of-god@198', 'regarding-the-holy-days-of-god@199',
        'regarding-the-holidays-of-men@148', 'answers-main-page@-1',
      ]);
      for (const [id, x] of imgs) {
        expect(existsSync(resolve(ASSETS, x.src)), `${id} ${x.src}`).toBe(true);
        expect(sw.includes(`'./${x.src}'`), `${x.src} in CORE_ASSETS`).toBe(true);
      }
    });
  });

  /* Related Topics (the shipped `related` field, drawn by WtlbEntryView today). A row opens through
     the letter registry, keyed 'Answers Only God Can Give::<title>' (index.html __finishVotInit), so
     each row's title must be the very title of the entry its id names, and no two entries may share
     one (the registry keeps the last). c72: the Main Page joined the corpus, so the converter no
     longer drops the site's "Answers Only God Can Give" row on The Volumes of Truth; it is the
     site's first row there, and it opens the Main Page. */
  describe('ANSWERS related', () => {
    it('every row opens the entry its id names', () => {
      const idByTitle = new Map(A.map((e) => [e.title, e.id]));
      expect(idByTitle.size, 'titles are unique').toBe(A.length);
      let rows = 0;
      for (const e of A) for (const r of (e.related || [])) {
        rows++;
        expect(idByTitle.get(r.title), `${e.id} -> ${r.title}`).toBe(r.id);
      }
      expect(rows).toBeGreaterThan(550);   // 603 at c81
    });
  });
});

describe('found by rank', () => {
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
});

describe('found by words', () => {
  const topic = (id, title, paragraphs) => ({ id, title, paragraphs: paragraphs.map((text) => ({ align: 'justify', text })) });
  const FIXTURE = [
    topic('regarding-prayer', 'Regarding Prayer', [
      '_1/2/10_ **_From The Lord, Our God and Savior_**\n_The Word of The Lord Spoken to Timothy_',
      '"Pray without ceasing, for the Lord hears the _humble_ prayer."',
      '~ [From “Prayer” ~ Volume 1]',
      '✦',
      '"Watch and pray{{ref:Matthew 26:41}}; be ready."',
      '~ [From “Watch” ~ Volume 2]',
    ]),
    topic('regarding-pride', 'Regarding Pride', [
      '"The **pride** of man is a stone of stumbling; they will not pray."',
      '~ [From “Pride” ~ Volume 3]',
    ]),
    topic('the-name-of-the-lord', 'The Name of The Lord', [
      '"Speak My name aloud."',
      '~ [From “Proclaim” ~ Volume 7]',
    ]),
    topic('regarding-watching', 'Regarding Watching', [
      '"Pray, and pray again; pray always."',
      '~ [From “Again” ~ Volume 4]',
      '"Pray in the night."',
      '~ [From “Night” ~ Volume 4]',
      '"Pray at dawn."',
      '~ [From “Dawn” ~ Volume 4]',
    ]),
  ];
  const INDEX = buildAnswersIndex(FIXTURE);
  /* The site's order for the fixture: Pride, Watching, Name, Prayer. */
  const ORDER = ['regarding-pride', 'regarding-watching', 'the-name-of-the-lord', 'regarding-prayer'];
  const OPTS = { pos: (id) => ORDER.indexOf(id) };
  const ids = (r) => r.groups.map((g) => g.entry.id);

  describe('answersSearch', () => {
    it('title matches come first, then the site\'s order; never by how many passages say it (U2)', () => {
      const r = answersSearch(INDEX, 'pray', OPTS);
      // Prayer is last in the site's order but its title holds the word; Watching says it in all
      // three passages and Pride in one, and Pride still comes first because the site lists it first.
      expect(ids(r)).toEqual(['regarding-prayer', 'regarding-pride', 'regarding-watching']);
      expect(r.groups.map((g) => [g.titleHit, g.n, g.total])).toEqual([[true, 2, 2], [false, 1, 1], [false, 3, 3]]);
    });
    it('the header\'s total is the sum of the groups ("6 matches in 3 topics")', () => {
      const r = answersSearch(INDEX, 'pray', OPTS);
      expect(r.matches).toBe(6);
      expect(r.matches).toBe(r.groups.reduce((s, g) => s + g.n, 0));
    });
    it('needs every word, anywhere in the same passage', () => {
      const r = answersSearch(INDEX, 'stone pray', OPTS);
      expect(ids(r)).toEqual(['regarding-pride']);
      expect(r.groups[0].titleHit).toBe(false);
    });
    it('a group lands on the paragraph that holds the word, with its source line and date', () => {
      const r = answersSearch(INDEX, 'watch', OPTS);
      const g = r.groups.find((x) => x.entry.id === 'regarding-prayer');
      expect(g.first).toEqual({ index: 4, src: 5, date: '', sec: '' });
      const first = answersSearch(INDEX, 'humble', OPTS).groups[0].first;
      expect(first).toEqual({ index: 1, src: 2, date: '1/2/10', sec: '' });
    });
  });

  describe('answersSnippet', () => {
    it('starts at most 40 characters before the first match, at a word start, with "…" in front; the end is left whole', () => {
      const long = 'Lorem ipsum dolor sit amet. '.repeat(12) + 'Pray without ceasing and keep praying. ' + 'Tail words here. '.repeat(12);
      const segs = answersSnippet(long, ['pray']);
      expect(segs[0].text).toBe('…');
      const text = segs.slice(1).map((s) => s.text).join('');
      expect(long.endsWith(text)).toBe(true);
      expect(text.indexOf('Pray')).toBeLessThanOrEqual(40);
      expect(long[long.length - text.length - 1]).toBe(' ');
      expect(segs[segs.length - 1].text.trimEnd().endsWith('Tail words here.')).toBe(true);
    });
  });

  describe('on the real corpus', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const ctx = {};
    runInNewContext(readFileSync(resolve(here, '..', 'data', 'answers.js'), 'utf8'), ctx);
    runInNewContext(readFileSync(resolve(here, '..', 'data', 'answers-meta.js'), 'utf8'), ctx);
    const index = buildAnswersIndex(ctx.ANSWERS);
    const order = new Map(answersSiteOrder(ctx.ANSWERS).map((e, i) => [e.id, i]));
    const opts = { pos: (id) => order.get(id), sections: (id) => (ctx.ANSWERS_META[id] && ctx.ANSWERS_META[id].sections) || null };
    const search = (q) => answersSearch(index, q, opts);
    const titled = (q) => { const r = search(q); return r ? r.groups.filter((g) => g.titleHit).map((g) => g.entry.id) : []; };
    const firstTopic = (q) => titled(q)[0] || null;
    /* 2026-09-25, improvement sweep n5-02 / n5-07: the box asks "What does The Lord say about…",
       and asking it that way found nothing. */
    it('a question finds its subject: the question words fall away when the full question finds no topic', () => {
      expect(firstTopic('what does the lord say about prayer')).toBe('regarding-prayer');
      expect(firstTopic('is the earth flat')).toBe('regarding-the-flat-earth-theory');
      expect(firstTopic('What does God say about the Sabbath?')).toBe('god-speaks-about-the-sabbath');
      expect(firstTopic('his name in vain')).toBe('god-speaks-regarding-those-who-take-his-name-in-vain');
    });
    it("the site's own alternate names and a few everyday words find their topic", () => {
      expect(firstTopic('miracles')).toBe('regarding-healing');                // the site's "Regarding Miracles"
      expect(firstTopic('anti-christ')).toBe('regarding-the-antichrist');     // "Regarding the Anti-Christ"
      expect(firstTopic('original sin')).toBe('regarding-childrens-inheritance-on-earth-and-in-heaven');
      expect(firstTopic('christmas')).toBe('regarding-the-holidays-of-men');
      expect(firstTopic('tithe')).toBe('regarding-tithing');
      expect(firstTopic('10 commandments')).toBe('regarding-the-ten-commandments');
      // …and the passages that say the word are still counted.
      expect(search('christmas').groups.filter((g) => !g.titleHit).length).toBeGreaterThan(0);
    });
    it('a long number finds its comma form; a year stays whole', () => {
      expect(firstTopic('144000')).toBe('regarding-the-144-000-witnesses');
      expect(firstTopic('144,000')).toBe('regarding-the-144-000-witnesses');
      expect(search('2011').words).toEqual(['2011']);
    });
    it('every synonym names a topic that exists', () => {
      const all = new Set(ctx.ANSWERS.map((e) => e.id));
      for (const id of Object.keys(TOPIC_SYNONYMS)) expect(all.has(id), id).toBe(true);
    });
  });
});

describe('its sections', () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const ctx = {};
  runInNewContext(readFileSync(resolve(DATA, 'answers.js'), 'utf8'), ctx);
  runInNewContext(readFileSync(resolve(DATA, 'answers-meta.js'), 'utf8'), ctx);
  const A = ctx.ANSWERS, M = ctx.ANSWERS_META;
  const byId = new Map(A.map((e) => [e.id, e]));

  /** Where a site URL lands: [id, paragraph with the sidecar, paragraph from the text alone]. */
  function land(url) {
    const r = answersIdForUrl(url);
    expect(r, url).toBeTruthy();
    const e = byId.get(r.id);
    expect(e, r.id).toBeTruthy();
    return [r.id, answersAnchorPara(e, r.anchor, M[r.id]), answersAnchorPara(e, r.anchor, null)];
  }

  describe('answersAnchorPara — sampled letter links land on the heading the site shows', () => {
    /* Every Related Topics row naming a section (224 rows, 62 distinct URLs across Volumes 1-7,
       Letters, Lord's Rebuke, Matthew and Holy Days): a heading, the same one either way. */
    it('every letter link with a #section lands on a heading, with or without the sidecar', () => {
      const urls = new Set();
      let rows = 0;
      for (const f of readdirSync(DATA).filter((n) => /^(volume-|letters-|lords-rebuke|matthew\.js$|holy-days\.js$)/.test(n))) {
        const text = readFileSync(resolve(DATA, f), 'utf8');
        for (const m of text.matchAll(/"?url"?:\s*"(https?:\/\/[^"]*answersonlygodcangive\.com[^"#]*#[^"]+)"/g)) { rows++; urls.add(m[1]); }
      }
      expect(rows).toBeGreaterThanOrEqual(224);
      const missed = [];
      for (const url of urls) {
        const [id, withMeta, fromText] = land(url);
        const t = withMeta >= 0 ? byId.get(id).paragraphs[withMeta].text : '';
        if (withMeta < 0 || fromText !== withMeta || !(t.startsWith('**') && t.endsWith('**'))) missed.push(`${url} -> ${id}:${withMeta}/${fromText}`);
      }
      expect(missed).toEqual([]);
    });

    /* The site's own pages link sections too: relatedMore, the Ten Commandments' related groups and
       the topic links in the text, some 170 anchored links in all. All but 9 name a section exactly (two of
       them a dropped "Section One", which lands where it stood); the other 9 land only through
       answersAnchorPara's fallbacks, the whole-word heading prefix (Come_Out_of_the_Churches_of_Men
       x6, The_First_Resurrection x2) and the tail after the last " - "
       (More_False_Doctrines_-_The_Catholic_Church). Pinned so the topic screens keep them. */
    it('every section the site\'s own pages link lands on its heading, the fallbacks included', () => {
      const links = [];
      for (const e of A) {
        const m = M[e.id] || {};
        links.push(...(m.relatedMore || []));
        for (const g of (m.relatedGroups || [])) links.push(...(g.items || []));
        for (const field of ['links', 'bareLinks']) for (const items of Object.values(m[field] || {})) {
          links.push(...items.filter((it) => it.kind === 'topic'));
        }
      }
      const anchored = links.filter((it) => it.id && it.anchor);
      expect(anchored.length).toBeGreaterThan(150);
      const missed = [], fallback = new Set();
      for (const it of anchored) {
        const e = byId.get(it.id), meta = M[it.id];
        const withMeta = answersAnchorPara(e, it.anchor, meta);
        const sec = (meta.sections || []).find((s) => s.anchor === it.anchor);
        if (sec && sec.synthetic) {
          if (withMeta !== sec.at) missed.push(`${it.id}#${it.anchor} -> ${withMeta}, not ${sec.at}`);
          continue;
        }
        if (!sec) fallback.add(`${it.id}#${it.anchor}`);
        const t = withMeta >= 0 ? e.paragraphs[withMeta].text : '';
        if (withMeta < 0 || answersAnchorPara(e, it.anchor, null) !== withMeta || !(t.startsWith('**') && t.endsWith('**'))) {
          missed.push(`${it.id}#${it.anchor} -> ${withMeta}`);
        }
      }
      expect(missed).toEqual([]);
      expect([...fallback].sort()).toEqual([
        'false-doctrines-within-the-churches-of-men-regarding#More_False_Doctrines_-_The_Catholic_Church',
        'i-am-calling-you-out#Come_Out_of_the_Churches_of_Men',
        'regarding-the-first-and-second-resurrection#The_First_Resurrection',
      ]);
    });

    it('opens at the top (-1) for an anchor no heading has, no anchor, or no entry', () => {
      const e = byId.get('regarding-pride');
      expect(answersAnchorPara(e, 'No_Such_Section_Here', M[e.id])).toBe(-1);
      expect(answersAnchorPara(e, 'No_Such_Section_Here', null)).toBe(-1);
      expect(answersAnchorPara(e, '', M[e.id])).toBe(-1);
      expect(answersAnchorPara(e, null, null)).toBe(-1);
      expect(answersAnchorPara(null, 'For_the_Sake_of_Pride', null)).toBe(-1);
    });
  });

  describe('answersSectionOf', () => {
    const S = [
      { title: 'One', level: 1, at: 2 },
      { title: 'One A', level: 2, at: 5 },
      { title: 'One B', level: 2, at: 8 },
      { title: 'Two', level: 1, at: 11 },
    ];

    it('names the innermost section a paragraph sits in, with its level-1 parent', () => {
      expect(answersSectionOf(S, 2)).toEqual({ section: S[0], parent: null });
      expect(answersSectionOf(S, 4)).toEqual({ section: S[0], parent: null });
      expect(answersSectionOf(S, 5)).toEqual({ section: S[1], parent: S[0] });
      expect(answersSectionOf(S, 10)).toEqual({ section: S[2], parent: S[0] });
      expect(answersSectionOf(S, 11)).toEqual({ section: S[3], parent: null });
      expect(answersSectionOf(S, 999)).toEqual({ section: S[3], parent: null });
    });
  });
});

describe('the shelves', () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  function load(file, name) {
    const src = readFileSync(resolve(DATA, file), 'utf8').replace(/^(const|let) /gm, 'var ');
    const ctx = { window: {} };
    runInNewContext(src, ctx);
    return ctx[name] || ctx.window[name];
  }
  const ALL = load('answers.js', 'ANSWERS');
  // The topics; the site's Main Page rides after them (c72).
  const ANSWERS = answersTopicEntries(ALL);

  describe('ANSWERS_SUBJECTS — search words for the topics they name', () => {
    const subjectIds = ANSWERS_SUBJECTS.flatMap((s) => s.topics);

    it('names only topics that exist in the data', () => {
      const known = new Set(ANSWERS.map((e) => e.id));
      expect(subjectIds.filter((id) => !known.has(id))).toEqual([]);
    });
  });

  describe('ANSWERS_COMMANDMENTS — the tablets', () => {
    it('quote Exodus 20 exactly as the app\'s NKJV carries it', () => {
      const BOOKS = load('books.js', 'BOOKS');
      const ch = BOOKS.exodus.chapters.find((x) => x.num === 20);
      const verse = new Map(ch.sections.flatMap((s) => s.verses).map((v) => [v.n, v.text]));
      for (const c of ANSWERS_COMMANDMENTS) {
        const m = /^Exodus 20:(\d+)$/.exec(c.ref);
        expect(m, c.ref).toBeTruthy();
        expect(c.verse, c.ref).toBe(verse.get(Number(m[1])));
      }
    });
  });

  describe('the highlight namespace', () => {
    // A topic renders in WtlbEntryView, whose highlights key on wtlb:<id>:<n> —
    // shared with WTLB One/Two, The Blessed and Holy Days. A shared id would
    // show one reader's marks on another's page.
    it('no Answers id is also a WTLB / Blessed / Holy Days id', () => {
      const others = [
        ['wtlb-one.js', 'WTLB_ONE'], ['wtlb-two.js', 'WTLB_TWO'],
        ['the-blessed.js', 'THE_BLESSED'], ['holy-days.js', 'HOLY_DAYS'],
      ].flatMap(([f, n]) => (load(f, n) || []).map((e) => e.id));
      const taken = new Set(others);
      expect(others.length).toBeGreaterThan(300);
      expect(ANSWERS.filter((e) => taken.has(e.id)).map((e) => e.id)).toEqual([]);
    });
  });
});

describe("the site's own order", () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const ctx = {};
  runInNewContext(readFileSync(resolve(DATA, 'answers.js'), 'utf8'), ctx);
  runInNewContext(readFileSync(resolve(DATA, 'answers-meta.js'), 'utf8'), ctx);
  const A = ctx.ANSWERS, M = ctx.ANSWERS_META, SITE = ctx.ANSWERS_SITE_META;

  /* The site's sidebar as the converter filed it (ANSWERS_META[id].siteGroup): each heading word for word, and the
     titles it lists, in the sidebar's order (`num`). Read from the data, so a topic the site adds needs no row here. */
  const SITE_SIDEBAR = SITE.sidebar.map((label, i) => [label, A.filter((e) => M[e.id].siteGroup.n === i + 1)
    .sort((x, y) => x.num - y.num).map((e) => e.title)]);

  /** The site's page outside its menu until 2026-12-31, when the menu and its neighbours took it in. */
  const JOINED = 'come-out-and-fight-against-me';
  const TVOT = 'answers-the-volumes-of-truth';
  const COVET = 'god-speaks-regarding-covetousness';
  const TINO = 'there-is-no-other';

  const pathOf = (title) => title.replace(/ /g, '_');
  const URL_FORMS = (title) => [
    'https://answersonlygodcangive.com/' + pathOf(title),
    'https://answersonlygodcangive.com/' + encodeURIComponent(pathOf(title)),
    'https://answersonlygodcangive.com/index.php?title=' + encodeURIComponent(pathOf(title)),
  ];

  describe('the sidebar, word for word', () => {
    it('lists every topic but the Main Page, and every title resolves in each URL form the site writes', () => {
      const titles = SITE_SIDEBAR.flatMap(([, ts]) => ts);
      expect(titles.length).toBe(A.length - 1);   // the Main Page
      const ids = new Set();
      for (const t of titles) {
        const [id, ...rest] = URL_FORMS(t).map((u) => answersIdForUrl(u));
        expect(id, t).toEqual({ id: expect.any(String), anchor: null });
        for (const r of rest) expect(r, t).toEqual(id);
        expect(A.some((e) => e.id === id.id), `${t} -> ${id.id}`).toBe(true);
        ids.add(id.id);
      }
      expect(ids.size).toBe(titles.length);
      expect(ids.has(ANSWERS_MAIN_PAGE_ID)).toBe(false);
      expect(ids.has(JOINED)).toBe(true);
    });
  });

  describe('answersSiteShelves', () => {
    const shelves = answersSiteShelves(A);

    it('puts every topic on exactly one shelf, the one the converter\'s siteGroup names', () => {
      const seen = new Map();
      for (const s of shelves) for (const e of [...s.topics, ...s.notInMenu]) {
        expect(seen.has(e.id), `${e.id} twice`).toBe(false);
        seen.set(e.id, s);
      }
      expect(seen.size).toBe(A.length - 1);   // all but the Main Page
      for (const e of A) {
        const g = M[e.id].siteGroup;
        if (e.id === ANSWERS_MAIN_PAGE_ID) { expect(g).toEqual({ n: 0, label: 'Main Page' }); continue; }
        const s = seen.get(e.id);
        expect({ n: s.n, label: s.label }, e.id).toEqual({ n: g.n, label: g.label });
      }
      expect(M[ANSWERS_FD_INDEX_ID].siteGroup.text).toBe(ANSWERS_FD_INDEX_TEXT);
    });
  });

  describe('answersSiteOrder — the site\'s reading chain', () => {
    const order = answersSiteOrder(A);
    const ids = order.map((e) => e.id);

    it('holds every entry exactly once', () => {
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.slice().sort()).toEqual(A.map((e) => e.id).sort());
    });
  });

  describe('answersSiteNav', () => {
    const nav = (id) => answersSiteNav(A, id);

    /* The converter recorded each page's own Previous / Next links. The chain keeps them all but two,
       each the reciprocal of a neighbour's link: The Volumes of Truth's Previous (the site's points
       at the index; Covetousness's Next points here), and THERE IS NO OTHER's, which the site leaves
       out (the Main Page's Next points here). */
    it('agrees with every Previous / Next the site\'s pages carry but those two', () => {
      const differ = [];
      for (const e of answersSiteOrder(A)) {
        const ours = nav(e.id), site = M[e.id].siteNav || {};
        for (const k of ['prev', 'next']) if ((site[k] || null) !== ours[k]) differ.push(`${e.id}.${k}: site ${site[k]} / ours ${ours[k]}`);
        if (site.end || ours.end) expect(ours.end, e.id).toBe(site.end);
        if (site.ret || ours.ret) expect(ours.ret, e.id).toBe(site.ret);
      }
      expect(differ.sort()).toEqual([
        `${TVOT}.prev: site ${ANSWERS_FD_INDEX_ID} / ours ${COVET}`,
        `${TINO}.prev: site undefined / ours ${ANSWERS_MAIN_PAGE_ID}`,
      ].sort());
      expect(M[ANSWERS_MAIN_PAGE_ID].siteNav.next).toBe(TINO);
    });
  });
});
