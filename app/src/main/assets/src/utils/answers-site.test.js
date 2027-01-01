// @ts-nocheck — reads the corpus files the way the app's own gates do
/* answers-site — the site's own contents (24 sidebar headings and their topics) and its reading order,
   held to the sidebar and redirects captured from answersonlygodcangive.com (aogcg 1b, brief 3.1,
   3.4, D6) and to the converter's siteGroup / siteNav sidecars. A re-vendor that moves, drops or
   renames a topic fails here rather than filing it under the wrong heading. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { ANSWERS_FD_INDEX_ID, ANSWERS_FD_INDEX_TEXT, answersSiteShelves, answersSiteOrder, answersSiteNav } from './answers-site.js';
import { ANSWERS_MAIN_PAGE_ID } from './answers-shelves.js';
import { answersIdForUrl } from './answers-links.js';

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

