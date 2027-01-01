// @ts-nocheck — reads the corpus files the way the app's own gates do
/* answers-sections — a site link's #fragment lands on the section it names (aogcg 1b, brief 7.2,
   C10/C11). The paragraph a fragment lands on comes from the converter's sections sidecar when
   answers-meta.js is loaded, else from the topic's own headings; both must agree on every link
   the letters carry, and both must land on the heading the site shows for that anchor. */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { answersAnchorPara, answersSectionOf } from './answers-sections.js';
import { answersIdForUrl } from './answers-links.js';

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

