// @ts-nocheck: node:vm corpus loading, as answers-extras.test.js
/* answers-as-the-site: a topic says and shows what its page on the website does (the correctness wave of 2026-12-24,
   answers-2 to -19). The whole collection is walked, so a new page is held to the same rules. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { isAttribution, afterDateHead } from './answers-shelves.js';
import { answersParaPlan, answersTocRows } from './answers-topic.js';
import { answersCardFor } from './answers-extras.js';
import { answersIndexOf, answersPlainText, answersSearch } from './answers-search.js';
import { answersHitSource } from './answers-browse.js';
import { passageSource, passageTextBefore } from './answers-contents.js';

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

