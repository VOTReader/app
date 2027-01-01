// @ts-nocheck
/* answers-search — the Answers landing's search box (AOGCG Browse, f06): one group per topic,
   title matches first, then the site's order; never ranked by how many passages say it (U2). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { buildAnswersIndex, answersSearch, answersSnippet, TOPIC_SYNONYMS } from './answers-search.js';
import { answersSiteOrder } from './answers-site.js';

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

