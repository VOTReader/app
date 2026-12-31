/**
 * site-sync: what the two websites have that the app does not. Everything a run needs is read here, page by page, before
 * anything is written; a site that stops answering ends the run with SiteDown and the app as it was.
 *
 *   look({ wiki, store, answers, corpus, globals, hiddenMannaTitles, redirects, accepted, record, cache, quiet, now, log })
 *     -> { news, topics, byHand, odd, notes, waiting, count, record }
 *
 * The contents pages say which letters there are (indexes.mjs), record.json which revision of each page the app has: also of the
 * pictures of the Answers it keeps as files of its own (a "File:" page; a new upload is a new revision of it).
 * news is bring.mjs's; topics what fetch-answers.py takes: { changed: [titles], pages, redirects, sidebar }.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SHELVES, COMPILATIONS, CONTENTS, HOLY_DAYS } from './corpus.mjs';
import { indexRows, compareIndex, plain } from './indexes.mjs';
import { siteTitle } from './bring.mjs';
import { makeLinker } from './links.mjs';
import { UnknownShape } from './wikitext.mjs';
import { HUB_PAGES, MATTHEW_STUDY_PAGE, OWN_PAGES } from '../../app/src/main/assets/src/utils/site-link.js';

const STUDIES = 'Bible/Letter Studies', MENU = 'MediaWiki:Sidebar', GARDEN = 'From The Volumes of Truth: A Return to the Garden';
const ODDS = 'Odds Chart - YahuShua Fulfills Over 200 Messianic Prophecies';
/** Pages the app shows in a form of its own (a PDF's words, pictures, a chart): a change is an agent's to carry. */
const BY_HAND = new Set([...HUB_PAGES, GARDEN, ODDS]);
/** More pages than this at once is no day's writing: the site was moved or typed anew (--many N: they were looked at, and are to come in). */
const MANY = 60;

/** The wiki pages a site's menu lists. @param {string} wikitext */
export const menuPages = (wikitext) => [...new Set([...wikitext.matchAll(/^\*\*\s*([^|\n]+?)\s*(?:\|.*)?$/gm)].map((m) => m[1]).filter((t) => !/^https?:|^Special:/.test(t)))];

/** A page's own file name in a cache. @param {string} title */
export const fileOf = (title) => encodeURIComponent(title).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()) + '.json';

/** The pages of a wiki read so far, one file for each revision; what is not there yet is read. @param {any} wiki @param {string} dir */
export function pageStore(wiki, dir) {
  mkdirSync(dir, { recursive: true });
  const f = (/** @type {number} */ revid) => resolve(dir, 'letters-' + revid + '.json');
  return {
    /** @param {string} title @param {number} revid @param {boolean} [old] an earlier revision, not the page as it stands */
    async get(title, revid, old = false) {
      if (existsSync(f(revid))) return JSON.parse(readFileSync(f(revid), 'utf8'));
      const p = old ? await wiki.page(title, revid) : await wiki.page(title);
      const page = { title: p.title, pageid: p.pageid, revid: p.revid, text: p.text, html: p.html };
      writeFileSync(f(p.revid), JSON.stringify(page));
      return page;
    },
  };
}

/** @param {any} o */
export async function look(o) {
  const { wiki, answers, corpus, record, log, store, many = MANY } = o;
  /** @type {string[]} */ const odd = [];
  /** @type {string[]} */ const notes = [];
  /** @type {any} */ const news = { renamed: [], added: [], letters: [], compilations: [], studies: [], contents: [] };
  /** @type {string[]} the pages for an agent */ const byHand = [];
  let newest = '';
  const touched = (/** @type {{ ts: string } | null | undefined} */ p) => { if (p && p.ts > newest) newest = p.ts; };
  /** @type {import('./record.mjs').Site} */ const next = { letters: { ...record.letters }, answers: { ...record.answers }, menu: record.menu };
  const linker = makeLinker({ globals: o.globals, hiddenMannaTitles: o.hiddenMannaTitles }, o.redirects);

  // ── the contents pages
  const letters = corpus.letters();
  const contents = await wiki.texts([...SHELVES.map((s) => s.index), HOLY_DAYS, STUDIES, MENU]);
  for (const [t, p] of contents) {
    if (!p) { odd.push('the contents page “' + t + '” is gone'); continue; }
    if (!record.letters[t] || record.letters[t][1] !== p.revid) { touched(p); if (t in CONTENTS) news.contents.push({ page: t, text: p.text }); }
    next.letters[t] = [p.pageid, p.revid];
  }
  /** @type {Map<string, ReturnType<typeof indexRows>>} */ const rows = new Map();
  const readRows = (/** @type {string} */ t, /** @type {string} */ text) => {
    try { return indexRows(t, text); } catch (e) { if (!(e instanceof UnknownShape)) throw e; odd.push(e.message); return null; }
  };
  for (const s of SHELVES) {
    const p = contents.get(s.index), r = p && readRows(s.index, /** @type {string} */ (p.text));
    if (!r) continue;
    const mine = r.filter((x) => !linker.denied(x.title));
    if (mine.length < r.length) odd.push(s.index + ': the contents name a page the app keeps out of every list');
    rows.set(s.index, mine);
  }

  // ── which page each name is, and its newest revision
  const watched = [...COMPILATIONS.map((c) => c.page), ...Object.keys(OWN_PAGES), ...BY_HAND, ...corpus.read('bible-studies.js', 'BIBLE_STUDIES').map((/** @type {any} */ s) => siteTitle(s.title))];
  const pages = await wiki.revisions([...[...rows.values()].flat().map((r) => r.title), ...letters.map((/** @type {any} */ l) => siteTitle(l.entry.title)), ...watched]);
  const known = {
    siteTitle, pageid: (/** @type {string} */ t) => record.letters[t] && record.letters[t][0],
    redirect: (/** @type {string} */ t) => { const p = pages.get(t); return p && p.title !== t ? p.title : undefined; },
  };
  /** @type {any[]} */ const fetchNew = [];
  for (const s of SHELVES) {
    const r = rows.get(s.index);
    if (!r) continue;
    const mine = letters.filter((/** @type {any} */ l) => l.shelf === s).map((/** @type {any} */ l) => ({ id: l.entry.id, title: l.entry.title, preface: l.name === s.preface }));
    const d = compareIndex(s, r, pages, mine, known);
    odd.push(...d.odd);
    notes.push(...d.waiting.map((t) => '“' + t + '” is named in the contents of ' + s.index + ' and has no page yet'));
    news.renamed.push(...d.renamed.map((x) => ({ ...x, shelf: s })));
    fetchNew.push(...d.added.map((x) => ({ shelf: s, title: x.title, after: mine.find((/** @type {any} */ l) => l.id === x.after && l.preface) ? null : x.after })));
  }
  // A name that moved from one contents page to another is one letter, not a loss and a find.
  for (const a of fetchNew) if (letters.some((/** @type {any} */ l) => plain(siteTitle(l.entry.title)) === plain(a.title))) odd.push('“' + a.title + '” is in another collection of the app than on the site');

  // ── the lists the app keeps by hand
  const listed = (/** @type {string} */ text) => [...(/==\s*Table of Contents\s*==([\s\S]*?)(?:\n==|$)/.exec(text) || ['', ''])[1].matchAll(/^[#*]\s*(?:\[\[([^\]|#]+)[^\]]*\]\]|\[(\S+)\s+([^\]]+)\])/gm)].filter((m) => !(m[2] && !/thevolumesoftruth\.com/i.test(m[2]))).map((m) => (m[1] || m[3]).trim());
  const against = (/** @type {string} */ page, /** @type {string[]} */ mine) => {
    const p = contents.get(page);
    if (!p) return;
    const theirs = listed(/** @type {string} */ (p.text)), more = theirs.filter((t) => !mine.some((m) => plain(m) === plain(t))), gone = mine.filter((m) => !theirs.some((t) => plain(m) === plain(t)));
    if (more.length || gone.length) odd.push('“' + page + '” lists other pages than the app' + (more.length ? '; new: ' + more.filter((t) => !linker.denied(t)).join(' | ') : '') + (gone.length ? '; gone: ' + gone.join(' | ') : ''));
  };
  against(HOLY_DAYS, corpus.read('holy-days.js', 'HOLY_DAYS').map((/** @type {any} */ e) => e.title));
  against(STUDIES, [...corpus.read('bible-studies.js', 'BIBLE_STUDIES').map((/** @type {any} */ s) => siteTitle(s.title)), MATTHEW_STUDY_PAGE, ...(o.studiesElsewhere || [])]);
  const menu = contents.get(MENU);
  if (menu) {
    next.menu = menuPages(/** @type {string} */ (menu.text));
    const more = next.menu.filter((t) => !record.menu.includes(t));
    if (more.length) odd.push('the site\'s menu names something new: ' + more.filter((t) => !linker.denied(t)).join(' | '));
  }

  // ── the pages with a newer revision than the app has
  const newer = (/** @type {{ title: string, revid: number }} */ p) => !record.letters[p.title] || record.letters[p.title][1] !== p.revid;
  /** @type {any[]} */ const changed = [];
  const renamedTo = new Set(news.renamed.map((/** @type {any} */ r) => r.to)), seen = new Set();
  for (const l of letters) {
    const moved = news.renamed.find((/** @type {any} */ r) => r.id === l.entry.id), p = pages.get(moved ? moved.to : siteTitle(l.entry.title));
    if (!p || seen.has(p.title) || !(newer(p) || renamedTo.has(p.title))) continue;
    seen.add(p.title);
    changed.push(p);
  }
  const words = watched.map((t) => pages.get(t)).filter((p) => p && newer(p) && !seen.has(p.title));
  for (const t of watched) if (!pages.get(t)) odd.push('the page “' + t + '” is gone');
  for (const p of words) if (BY_HAND.has(p.title)) { byHand.push(p.title); touched(p); }
  const compared = words.filter((p) => !BY_HAND.has(p.title));
  [...changed, ...compared, ...fetchNew.map((a) => pages.get(a.title))].forEach(touched);

  // ── Answers Only God Can Give, a wiki the app carries whole
  const all = await answers.all(), extra = await answers.texts([MENU, 'My wiki:About']);
  /** @type {Array<{ title: string, pageid: number, revid: number, ts: string }>} */ const topicPages = [...all.pages, ...[...extra.values()].filter(Boolean)];
  const topics = { changed: /** @type {string[]} */ ([]), pages: all.pages, redirects: all.redirects, sidebar: extra.get(MENU), about: extra.get('My wiki:About') };
  if (!topics.sidebar) odd.push('Answers Only God Can Give: the site\'s menu is gone');
  // the pictures: the app ships its own copy (fetch-answers.py IMAGE_ASSETS), so a new one is an agent's to carry
  const kept = Object.keys(record.answers).filter((t) => t.startsWith('File:')), pictures = kept.length ? await answers.revisions(kept) : new Map();
  for (const [t, p] of pictures) {
    if (!p) odd.push('Answers Only God Can Give: the picture “' + t + '” is gone');
    else if (record.answers[t][1] !== p.revid) { byHand.push(t); touched(p); }
  }
  const titles = new Set([...topicPages.map((p) => p.title), ...kept]), byId = new Map(topicPages.map((p) => [p.pageid, p.title]));
  for (const [t, [id]] of Object.entries(record.answers)) if (!titles.has(t)) odd.push('Answers Only God Can Give: “' + t + '” is ' + (byId.has(id) ? 'named “' + byId.get(id) + '” now' : 'gone'));
  for (const p of topicPages) {
    if (record.answers[p.title] && record.answers[p.title][1] === p.revid) continue;
    topics.changed.push(p.title);
    touched(p);
  }

  const count = changed.length + compared.length + fetchNew.length + topics.changed.length;
  log('the contents name ' + [...rows.values()].flat().length + ' letters; ' + fetchNew.length + ' new, ' + news.renamed.length + ' renamed, ' + (changed.length + compared.length) + ' changed; Answers: ' + all.pages.length + ' pages, ' + topics.changed.length + ' changed');
  if (count > many) odd.push(count + ' pages changed at once: more than a day\'s writing');
  const waiting = !!newest && Date.parse(newest) > o.now - o.quiet * 36e5;
  const result = { news, topics, byHand: byHand.map((t) => ({ title: t, revid: /** @type {any} */ (pages.get(t) || pictures.get(t)).revid })), odd, notes, newest, waiting, count, record: next };
  if (waiting || count > many || !count) { advance(); return result; }

  // ── their text and their print, each of one revision
  for (const p of changed) { const page = await store.get(p.title, p.revid); p.revid = page.revid; news.letters.push({ title: p.title, page }); }
  for (const a of fetchNew) { const p = pages.get(a.title), page = await store.get(a.title, p.revid); p.revid = page.revid; news.added.push({ ...a, page }); }
  for (const p of compared) {
    if (!record.letters[p.title]) { odd.push('the app does not know which revision of “' + p.title + '” it has'); continue; }
    const now = await store.get(p.title, p.revid), was = await store.get(p.title, record.letters[p.title][1], true);
    p.revid = now.revid;
    if (p.title in OWN_PAGES || COMPILATIONS.some((c) => c.page === p.title)) news.compilations.push({ page: p.title, was: was.html, now: now.html, text: now.text });
    else news.studies.push({ title: p.title, was: was.html, now: now.html });
  }
  await fillAnswers();
  advance();
  return result;

  /** What the app will have when this run is done. */
  function advance() {
    for (const p of [...changed, ...compared, ...fetchNew.map((a) => pages.get(a.title))]) next.letters[p.title] = [p.pageid, p.revid];
    for (const r of news.renamed) delete next.letters[siteTitle(r.from)];
    next.answers = Object.fromEntries([...topicPages.map((p) => [p.title, [p.pageid, p.revid]]), ...kept.map((t) => [t, record.answers[t]])]);
  }

  /** The folder fetch-answers.py converts from, brought level: only pages whose revision it does not hold are read. */
  async function fillAnswers() {
    if (!topics.changed.length && !fetchNew.length && !news.renamed.length) return;     // (a new letter can be what a topic quotes: its source line opens it now)
    const dir = resolve(o.cache, 'answers'), put = (/** @type {string} */ f, /** @type {any} */ v) => writeFileSync(resolve(dir, f), JSON.stringify(v));
    for (const d of ['html', 'wikitext']) mkdirSync(resolve(dir, d), { recursive: true });
    for (const p of [...all.pages, topics.about].filter(Boolean)) {
      const f = resolve(dir, 'html', fileOf(p.title));
      if (existsSync(f) && JSON.parse(readFileSync(f, 'utf8')).revid === p.revid) continue;
      const { parse } = await answers.page(p.title);
      put('html/' + fileOf(p.title), parse);
      if (p !== topics.about) put('wikitext/' + fileOf(p.title), { title: parse.title, pageid: parse.pageid, revid: parse.revid, wikitext: parse.wikitext, sections: parse.sections, displaytitle: parse.displaytitle });
      p.revid = parse.revid;
    }
    put('allpages-nonredir.json', { query: { allpages: all.pages.map((/** @type {any} */ p) => ({ pageid: p.pageid, ns: 0, title: p.title })) } });
    put('redirect-map.json', all.redirects);
    put('sidebar.json', { parse: { title: MENU, wikitext: topics.sidebar.text } });
    const f = resolve(dir, 'bitly-map.json'), short = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
    for (const t of topics.changed) {                           // a short link is followed to where it goes, once
      const w = resolve(dir, 'wikitext', fileOf(t));
      for (const [u] of existsSync(w) ? JSON.parse(readFileSync(w, 'utf8')).wikitext.matchAll(/https?:\/\/bit\.ly\/[A-Za-z0-9]+/g) : []) {
        if (short[u]) continue;
        const r = await fetch(u, { redirect: 'manual' }).catch(() => null);
        short[u] = (r && r.headers.get('location')) || 'ERR';
        if (short[u] === 'ERR') odd.push('Answers Only God Can Give, “' + t + '”: the short link ' + u + ' leads nowhere');
      }
    }
    put('bitly-map.json', short);
  }
}
