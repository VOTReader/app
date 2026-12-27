// @ts-nocheck: node:vm corpus loading, as answers-extras.test.js
/* answers-as-the-site: a topic says and shows what its page on the website does (the correctness wave of 2026-12-24,
   answers-2 to -19). The whole collection is walked, so a new page is held to the same rules. */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { isAttribution, isDateHead, headDate, afterDateHead } from './answers-shelves.js';
import { answersInline, answersNodesText, answersParaMeta, answersParaPlan, answersRelated, answersTocRows } from './answers-topic.js';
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
  it('is drawn as one wherever a paragraph opens with a date and who the words are from', () => {
    const missed = [];
    each((e, i, t, m) => {
      if (!/^(\d{1,2}\/\d{1,2}\/\d{2,4}|(19|20)\d\d) (From|Wisdom|The Word|A Word|Words)\b/.test(bare(t))) return;
      const plan = answersParaPlan(e, m, i);
      if (plan.kind !== 'metarow' && !plan.headEnd) missed.push(e.id + ':' + i);
    });
    expect(missed).toEqual([]);
    expect(answersParaPlan(byId('regarding-the-holy-days-of-god'), M['regarding-the-holy-days-of-god'], 173).kind).toBe('metarow');   // the year alone
  });
  it('gives the date, never the words beside it', () => {
    expect(headDate('_2/15/07 Wisdom Given to Timothy_')).toBe('2/15/07');
    expect(headDate('_2010 Wisdom Given to Timothy_')).toBe('2010');
    expect(headDate('10/17/11 From The Lord, Our God and Savior')).toBe('10/17/11');
    expect(headDate('_7/5/10_ **_From The Lord, Our God and Savior_**')).toBe('7/5/10');
    expect(isDateHead('_144,000_ are sealed')).toBe(false);
    for (const x of answersIndexOf(A)) for (const p of x.passages) expect(p.date, x.entry.id).toMatch(/^(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4})?$/);
  });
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
  it('in the source line\'s other form too: the words above it never count to the next passage', () => {
    const e = byId('god-speaks-about-adultery-of-the-heart');
    expect(isAttribution(e.paragraphs[14].text)).toBe(true);
    expect(answersCardFor(e, item(e.id), 13, 'x', M[e.id].sections).cite).toBe('From: Poured Out');
    const wrong = [];
    each((x, i, t) => {
      if (isAttribution(t) || !/^\*\*(Exc?erpts?|From)\b[^*]*:\*\*/i.test(t)) return;
      wrong.push(x.id + ':' + i);
    });
    expect(wrong).toEqual([]);
  });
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

describe('a topic\'s own words', () => {
  it('a passage the sentence names is not said a second time beside itself', () => {
    const twice = [];
    each((e, i, t) => { for (const m of t.matchAll(/\{\{ref:([^}]+)\}\}/g)) if (bare(t.slice(0, m.index)).endsWith(m[1])) twice.push(e.id + ':' + i); });
    expect(twice).toEqual([]);
    expect(bare(byId('regarding-noah-ham-and-canaan-genesis-9-20-27').paragraphs[2].text)).toContain('Regarding Genesis 9:20-27, where Noah drank');
  });
  it('run on where the page does', () => {
    const says = (id, i, words) => expect(bare(byId(id).paragraphs[i].text), id + ':' + i).toContain(words);
    says('regarding-prayer', 95, 'in accordance with The Father’s will');
    says('false-doctrines-within-the-churches-of-men-regarding', 155, 'Sabbath is legalism');
    says('god-speaks-about-the-sabbath', 21, 'perverting My Word in Scripture! For the love of money');
  });
  it('Contents and the strip name a part as its heading does', () => {
    for (const e of A) for (const r of answersTocRows(e, M[e.id])) if (!r.synthetic) expect(r.title, e.id + ':' + r.at).toBe(M[e.id].sections.find((s) => s.at === r.at).title);
    expect(answersTocRows(byId('the-messiah'), M['the-messiah']).some((r) => r.title === 'Extensive Bible/Letter Study')).toBe(true);
  });
  it('"See" stands over the list as the page has it, with no sentence of the app\'s own', () => {
    const e = byId('regarding-the-trinity');
    expect(answersParaPlan(e, M[e.id], 0)).toEqual({ kind: 'sh', section: expect.objectContaining({ at: 0 }) });
  });
});

describe('links, lists and videos', () => {
  it('Related Topics stand in the page\'s order, the links to a part of a topic among them', () => {
    const e = byId('there-is-no-other');
    expect(answersRelated(e, M[e.id]).map((r) => r.title || byId(r.id).title)).toEqual([
      'Idolatry Is an Abomination to The Lord', 'The gods of the Gentiles Are an Abomination to The Lord', 'The Religions of Men Are an Abomination to The Lord',
      'God Speaks About Idolatry', 'Regarding The Ten Commandments', 'The Father and The Son are One', 'The Name of The Lord',
    ]);
    for (const x of A) {
      const rows = answersRelated(x, M[x.id]), more = (M[x.id] || {}).relatedMore || [];
      expect(rows.length, x.id).toBe((x.related || []).length + more.length);
      for (const r of more) expect(rows[r.pos], x.id).toMatchObject({ title: r.title, more: true });
    }
  });
  it('every link number of the page has its sign, two side by side as well', () => {
    const lost = [];
    let two = 0;
    each((e, i, t, m) => {
      const want = (((m || {}).bareLinks || {})[i] || []).length;
      if (!want) return;
      let n = 0, side = 0, last = false;
      const walk = (ns) => { for (const x of ns) { const is = !!x && x.t === 'bare'; if (is) { n++; if (last) side++; } last = is; if (x && x.k) walk(x.k); } };
      const plan = answersParaPlan(e, m, i), pm = answersParaMeta(m, i);
      if (plan.headEnd) { walk(answersInline(t, pm, { to: plan.headEnd })); walk(answersInline(t, pm, { from: plan.headEnd + 2 })); } else walk(answersInline(t, pm, {}));
      if (n !== want) lost.push(e.id + ':' + i + ' ' + n + ' of ' + want);
      two += side;
    });
    expect(lost).toEqual([]);
    expect(two).toBeGreaterThan(0);
  });
  it('no line can break between a cite or a sign and the mark after it, and the characters stay the same', () => {
    const loose = [];
    each((e, i, t, m) => {
      const pm = answersParaMeta(m, i), nodes = answersInline(t, pm, {});
      const walk = (ns, held) => ns.forEach((x, k) => {
        const next = ns[k + 1];
        if (!held && x && (x.t === 'cite' || x.t === 'bare') && next !== undefined && /^[,.;:!?…”’)\]]/.test(answersNodesText([next]))) loose.push(e.id + ':' + i);
        if (x && x.k) walk(x.k, held || x.t === 'hold');
      });
      walk(nodes, false);
      expect(answersNodesText(nodes), e.id + ':' + i).toBe(answersNodesText(answersInline(t, null, {})));
    });
    expect(loose).toEqual([]);
  });
  it('a video the page gives no name has its own title, and no address that is gone is left', () => {
    const titles = M['answers-main-page'].media.map((m) => m.title);
    expect(titles).toContain('ANSWERS ONLY GOD CAN GIVE - Setting All These Crooked Paths Straight');
    expect(titles).toContain('THE VOLUMES OF TRUTH TRAILER - Setting All These Crooked Paths Straight!');
    const dead = readdirSync(DATA).filter((f) => /^(answers|volume|letters|wtlb|blessed|holy|lords|matthew).*\.js$/.test(f) && !f.includes('.test.') && readFileSync(resolve(DATA, f), 'utf8').includes('trumpetcallofgodonline.bandcamp.com'));
    expect(dead).toEqual([]);
  });
  it('a page that lists a whole volume opens the app\'s own list of it', () => {
    const L = M['regarding-scoffers'].links['8'].find((x) => /Volume_7$/.test(x.url));
    expect(L).toMatchObject({ kind: 'letter', collection: 'Volume 7' });
    expect(L.title).toBeUndefined();
  });
});

describe('another edition\'s words', () => {
  const D = {};
  runInNewContext(readFileSync(resolve(DATA, 'wtlb-scriptures.js'), 'utf8'), D);
  it('are in the dictionary under the edition\'s name, and are not the NKJV\'s', () => {
    const S = D.WTLB_SCRIPTURES;
    expect(S['Romans 10:4 (CJB)']).toMatch(/goal at which the Torah aims/);
    // every cite the website links to another edition: its words, or (a new page) the NKJV's under the NKJV's name
    const cites = [];
    each((e, i, t, m) => {
      const refs = [...t.matchAll(/\{\{ref:([^}]+)\}\}/g)].map((x) => x[1]);
      for (const r of ((m || {}).refMeta || {})[i] || []) if (r.version) cites.push(refs[r.i] + ' (' + r.version + ')');
    });
    expect(cites.filter((c) => S[c]).length).toBeGreaterThanOrEqual(181);
    const same = Object.keys(S).filter((k) => / \([A-Z]{3,5}\)$/.test(k) && S[k.replace(/ \([A-Z]{3,5}\)$/, '')] === S[k]);
    expect(same).toEqual([]);
  });
});
