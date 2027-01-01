// @ts-nocheck
/* answers-browse — the words, places and lists the Answers browse screens show (AOGCG Browse). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { ANSWERS_QUESTIONS, answersAZGroups, answersPathState, answersMediaIndex, answersClosest } from './answers-browse.js';
import { answersShortTitle, answersIndexLetter } from './answers-shelves.js';
import { answersSiteOrder } from './answers-site.js';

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

