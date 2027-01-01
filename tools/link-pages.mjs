#!/usr/bin/env node
// @ts-check
/**
 * tools/link-pages.mjs — what a messenger shows for a shared link: one small file for every page a link may name.
 *
 *   node tools/link-pages.mjs --site _site            (the deploy, after staging)
 *
 * Why (share, 12-23): WhatsApp, Discord, iMessage and Facebook draw a link's card from the file at its address and run
 * no script. Every link was /app/?p=<key>, one file, so John 3 and The Wide Path arrived as the same card: "VOTReader".
 * So a link names its page before the "?" (src/utils/passage-link.js), and the file of that name says the page's title,
 * where it is from and its opening words, as published, and sends a reader on to /app/?p=<key> before anything is drawn.
 * Every page's own address is its name alone (/app/the-wide-path#3, src/utils/page-names.js): its file sends him on to the same.
 * 404.html does so for a name with no file here (a page of a newer build than the site has, a name typed another way).
 *
 * The names are the app's own (utils/reading-order.js), the words the corpus's: nothing is written here, and no
 * sentence is cut. Search engines are asked to leave these
 * files out: the Letters' own website is where they should lead.
 * Pure Node, a second or two. It must work for a link to work, so a failure stops the deploy.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadGlobals } from './gen-reading-index.mjs';
import { COL_BY_INDEX_SC, COL_BY_KEY, COL_BY_LETTER_SC } from '../app/src/main/assets/src/data/scripture-resolution.js';
import { BIBLE_BOOKS } from '../app/src/main/assets/src/data/canon-books.js';
import { readingOrder, gatheredFrom, placeName, MATTHEW_STUDY } from '../app/src/main/assets/src/utils/reading-order.js';
import { chapterHeading } from '../app/src/main/assets/src/utils/chapter-heading.js';
import { PLAN_KINDS } from '../app/src/main/assets/src/data/plan-catalog.js';
import { GARDEN_TOTAL, gardenLetterAt } from '../app/src/main/assets/src/utils/garden.js';
import { entryHlBase, keyIdOf } from '../app/src/main/assets/src/utils/hl-keys.js';
import { answersContents } from '../app/src/main/assets/src/utils/answers-contents.js';
import { formatAText, formatBText, cleanExcerpt } from '../app/src/main/assets/src/utils/scripture-web/vot-citations.js';
import { passageLinkFor, PUBLIC_APP_URL } from '../app/src/main/assets/src/utils/passage-link.js';
import { askOfPage, namedPages } from '../app/src/main/assets/src/utils/page-names.js';
import { describeTab } from '../app/src/main/assets/src/utils/tabs.js';

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '../app/src/main/assets');
/** The opening words: whole sentences until there are this many letters (a question before them not counted). A messenger shows 80 to 350 of them. */
const ENOUGH = 140;

/** @typedef {{ path: string, ask: string, title: string, text: string, base?: string, image?: string, size?: number[] }} LinkPage
 *   path: its name after /app/ · ask: what the name alone asks for, the page's top · base: what its passages' keys begin with ("#3": base:3) · image: a file of the app, or a whole address and its size */

/** The date and the lines under it that stand over a letter, where the corpus keeps them in the text (Answers; Atonement, by its year). */
const HEAD_LINES = /^(\d+\/\d+\/\d+|\d{4})\s[^.!?]*$/;
/** The same lines where they stand in one paragraph with the first words (The State of the Dead, Part 5). */
const HEAD_RUN = /^\d+\/\d+\/\d+\s(?:[^.!?\n]*[^.!?…,;:”’"\n]\n)+/;
/** A line that is only the name of what follows it (Trinity Exposed, Part 1: "Scriptures: None"). */
const LABEL = /^Scriptures:(\s*None)?$/;

/** A block's words, line by line as published, without its references. What cleanExcerpt tidies is what a removed one leaves, so a
 *  dash that ends a line where none stood stays ("be reborn -"), and so does a reference that is a word of its sentence
 *  ("in John 14:17 comes from the Greek"): no mark before it, words or a colon after it.
 *  @param {{ text: string, refs: [string, number][] }} block @returns {string} */
function wordsOf({ text, refs }) {
  const DASH = '\uE000';
  let out = '', last = 0;
  for (const [ref, at] of refs) {
    out += text.slice(last, at);
    last = at;
    if (/[\p{L}\p{N}][ \t]+$/u.test(text.slice(0, at)) && /^(:|[ \t]+\p{L})/u.test(text.slice(at))) out += ref;
    else if (/[-–—][ \t]*$/.test(out)) out += '\uE001';   // the dash was its own
  }
  out = (out + text.slice(last)).replace(/(?<=[ \t])-(?=[ \t]*\n[ \t]*\S)/g, DASH).replace(/\uE001/g, '');
  return cleanExcerpt(out, '\n').replaceAll(DASH, '-');
}

/** Whole sentences of these blocks, a line each where the page has one. @param {any[]} blocks @param {boolean} inline Format B @returns {string} */
function sentencesOf(blocks, inline) {
  let out = '';
  for (const b of blocks) {
    const text = b.type === 'heading' ? '' : wordsOf(inline ? formatBText(b.text) : formatAText(b));
    if (HEAD_LINES.test(text) || LABEL.test(text) || !/[.!?…,;:]["'”’)\]]*(\s|$)|^\[.+\]$/.test(text)) continue;
    let gap = '\n';
    for (const s of text.replace(HEAD_RUN, '').match(/[\s\S]+?(?:[.!?…]+["'”’)\]]*(?=\s|$)|$)/g) || []) {
      if (out.length >= ENOUGH) return out;
      out = (out + (/^\s*\n/.test(s) ? '\n' : gap) + s.trim()).trim();
      gap = ' ';
    }
  }
  return out;
}

/** The opening words of a page, whole sentences; its date, its headings and the lines under them are not words of it. The question a
 *  letter answers stands before them, and a study's chapter that is only verses opens with the passage over it.
 *  @param {any} entry @returns {string} */
export function openingWords(entry) {
  const heads = new Set(answersContents(entry).sections.map((s) => s.title && s.index));
  const words = entry.paragraphs ? sentencesOf(entry.paragraphs.filter((/** @type {any} */ _p, /** @type {number} */ i) => !heads.has(i)), true)
    : sentencesOf(entry.blocks || [], false) || sentencesOf(entry.sectionIntro || [], false);
  return [entry.preamble, words].filter(Boolean).join('\n');
}

/** The corpus, once. @type {any} */ let _data = null;
function corpus() {
  if (_data) return _data;
  _data = loadGlobals([...[...COL_BY_KEY.values()].flatMap((c) => [c.globalName, c.prefaceGlobal]).filter(Boolean), 'BOOKS', 'BOOKS_RESTORED', 'MATTHEW', 'MATTHEW_PLAIN', 'BIBLE_STUDIES']);
  _data.BOOKS['matthew-plain'] = _data.MATTHEW_PLAIN;
  return _data;
}

/** The app's other pages, each as its tab is called (utils/tabs.js). @returns {LinkPage[]} */
export function appPages() {
  const studies = new Map(readingOrder().flatMap((p) => p.kind === 'study' ? [[p.studyId, placeName(p).collection]] : []));
  Object.assign(globalThis, corpus(), { window: globalThis, COL_BY_LETTER_SC, COL_BY_INDEX_SC, OT_BOOK_IDS: new Set(BIBLE_BOOKS.slice(0, 39).map(([id]) => id)), studyShortTitle: String,
    _studies: () => [...studies].map(([slug, title]) => ({ slug, title })) });   // what the page has by those names
  return [...namedPages()].map(([path, nav]) => {
    const { title, subtitle } = describeTab(nav), col = COL_BY_KEY.get(nav.audioColKey || '');
    const study = nav.audioColKey && describeTab({ screen: 'bible-study-index', studyId: nav.audioColKey.replace('study:', '') });
    return { path, ask: '?page=' + path, title, text: col ? col.label : study && study.resolved ? study.title : subtitle, image: path === 'garden' ? 'garden-cover.jpg' : '' };
  });
}

/** Every page of the reading order a link may name, first block's key each. @returns {LinkPage[]} */
export function readingPages() {
  const cols = [...COL_BY_KEY.values()], data = corpus();
  /** @type {Map<string, any>} */ const entries = new Map();
  for (const c of cols) for (const e of [].concat(data[c.prefaceGlobal] || [], data[c.globalName])) entries.set(c.volKey + ':' + /** @type {any} */ (e).id, e);
  for (const s of data.BIBLE_STUDIES) for (const e of s.chapters || []) entries.set('study:' + e.id, { ...e, cover: s.coverImage });
  /** @type {Map<string, LinkPage>} */ const out = new Map();
  for (const p of /** @type {any[]} */ (readingOrder())) {
    const own = gatheredFrom(p.col === 'holydays' && p.id), name = own.title ? own : placeName(p);   // as a copy names it
    let key = '', title = name.title, from = [name.collection], words = '', image = '';
    if (p.kind === 'bible') {
      key = 'bible:' + p.bookId + ':' + p.chapter + ':1';
      words = chapterHeading(p.bookId, p.chapter, '', data);
    } else if (p.kind === 'study' && p.studyId === MATTHEW_STUDY) {
      key = 'study:matthew-' + p.chapterId + ':1';
      words = chapterHeading('matthew', p.chapterId, '', data);
    } else if (p.kind === 'study' || p.kind === 'letter') {
      const e = entries.get((p.kind === 'study' ? 'study' : p.col) + ':' + (p.id || p.chapterId));
      key = p.kind === 'study' ? 'letter:' + p.chapterId + ':0' : keyOfEntry(p.col, e);
      from = [name.collection, name.sub];
      words = openingWords(e);
      image = e.cover || '';
    }
    if (/^(Introduction|Preface)$/.test(title)) { from = [title]; title = name.collection; }
    const link = key && passageLinkFor(key);
    if (!link) continue;
    const [path] = link.slice(PUBLIC_APP_URL.length).split('?'), ask = /** @type {any} */ (askOfPage(path)).search;
    if (!out.has(path)) out.set(path, { path, ask, base: key.replace(/:\d+$/, ''), title, text: [...from, words].filter((s) => s && s !== title).join(' · '), image });
  }
  return [...out.values()];
}

const SONGS = 'https://votreader.github.io/songs/';
/** Each song by its own name and cover, and one page for every playlist, from the songs' catalog. @param {any} cat @returns {LinkPage[]} */
export function songPages(cat) {
  const from = 'Songs of The Volumes of Truth', shown = new Map();
  for (const s of cat.songs) if (!s.hid && s.sh) shown.set(s.f, [...(shown.get(s.f) || []), s]);
  /** @type {LinkPage[]} */ const out = [{ path: 'songs', ask: '?page=songs', title: from, text: shown.size.toLocaleString('en-US') + ' songs' }];
  for (const f of cat.families) {
    const all = shown.get(f.id);
    if (!all || !/^[a-z0-9-]+$/.test(f.id)) continue;
    const lead = all.find((/** @type {any} */ s) => s.id === f.feat) || all[0];
    const makers = [...new Set(all.map((/** @type {any} */ s) => s.cr).filter(Boolean))];
    out.push({ path: 'song-' + f.id, ask: '?songs=col:' + f.col + '&song=' + lead.id, title: f.t,
      text: [from, makers.length > 2 ? makers.slice(0, 2).join(', ') + ' and others' : makers.join(', ')].filter(Boolean).join(' · '),
      image: SONGS + 'thumbs/512/' + lead.id + '.webp', size: [512, 512] });
  }
  return out;
}

/** Each page of the Garden, the Scripture Web (one page for every place on it: the message names the place), and each reading plan the app offers. @param {string} [site] where tools/garden-cards.mjs put the pictures @returns {LinkPage[]} */
export function placePages(site = '') {
  const garden = 'A Return to The Garden';
  /** @type {any[]} */ const letters = JSON.parse(readFileSync(join(ASSETS, 'garden-pages.json'), 'utf8')).map((/** @type {any[]} */ [page, vol, , title]) => ({ page, vol, title }));
  const pictures = Array.from({ length: GARDEN_TOTAL }, (_, i) => {
    const page = i + 1, l = /** @type {any} */ (gardenLetterAt(letters, page)), own = 'garden-' + page + '.jpg', cut = existsSync(join(site, own));
    return { path: 'garden-' + page, ask: '?garden=' + page, title: garden,
      text: ['Page ' + page, ...(l ? [l.title, /** @type {any} */ (COL_BY_KEY.get(l.vol)).label] : [])].join(' · '),
      image: cut ? own : 'garden-cover.jpg', size: cut ? [300, 384] : undefined };
  });
  const web = { path: 'scripture-web', ask: '?page=scripture-web', title: 'The Scripture Web', text: 'A map of how the verses connect' };
  return [...pictures, web, ...PLAN_KINDS.map((k) => ({ path: 'plan-' + k.id, ask: '?plan=' + k.id, title: k.name, text: 'Reading plan · ' + k.line }))];
}

/** @param {string} col @param {any} e the key its reader paints the first block with (utils/hl-keys.js) */
function keyOfEntry(col, e) {
  if (col === 'holydays') return entryHlBase('holy-days', e.id) + ':0';
  return (e.paragraphs ? 'wtlb:' : 'letter:') + keyIdOf(e.id, col) + ':0';
}

/** @param {string} s */
const attr = (s) => s.replace(/&/g, '&amp;').replace(/\n/g, '&#10;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A picture's own size, for the messengers that lay a card out before the picture is in: PNG or JPEG. @param {Buffer} b */
export function pictureSize(b) {
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  for (let i = 2; i < b.length;) {
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  return [0, 0];
}

const sizes = new Map();
/** @param {string} file */
const sizeOf = (file) => { if (!sizes.has(file)) sizes.set(file, pictureSize(readFileSync(join(ASSETS, file)))); return sizes.get(file); };

/** What the app is asked for (service-worker.js LINK_ASK). */
const ASKS = '/[?&](p|songs|garden|plan)=./.test(location.search)';
/** A place on the page, after its name (utils/page-names.js). */
const AT = '/^#\\d{1,4}(-[a-z]+-\\d{1,4})?$/';
/** Where he came from, for the app's page, which would hear only of this one (index.html's last script). */
const FROM = "try{sessionStorage.setItem('vot-from',document.referrer)}catch(e){}";
/** A crawler that does run scripts must stay on the card (iMessage's says it is Facebook's and Twitter's). */
const GO = (/** @type {string} */ to) => `<script>if(!/bot|externalhit/i.test(navigator.userAgent)){${FROM}location.replace(${to})}</script>`;

/** One page's file. @param {LinkPage} p @returns {string} */
export function pageHtml(p) {
  const image = p.image || 'icons/icon-512.png', [w, h] = p.size || sizeOf(image);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${attr(p.title)} · VOTReader</title>
<meta name="robots" content="noindex"><meta name="referrer" content="origin">
<meta name="description" content="${attr(p.text.replace(/\n/g, ' '))}">
<meta property="og:site_name" content="VOTReader">
<meta property="og:type" content="article">
<meta property="og:title" content="${attr(p.title)}">
<meta property="og:description" content="${attr(p.text)}">
<meta property="og:image" content="${new URL(image, PUBLIC_APP_URL).href}">
<meta property="og:image:width" content="${w}"><meta property="og:image:height" content="${h}">
<meta name="twitter:card" content="summary">
<style>html{background:#000}a{color:#f5ecdb}</style>
${GO(`'./'+(${ASKS}?location.search:${p.base ? `${AT}.test(location.hash)?${JSON.stringify('?p=' + p.base + ':')}+location.hash.slice(1).replace(/-/g,':'):` : ''}${JSON.stringify(p.ask)})`)}
</head><body><noscript><a href="./${attr(p.ask)}">${attr(p.title)}</a></noscript></body></html>
`;
}

/** The page GitHub answers with where there is no file: a link's address and a page's name go on to the app, any other says so. */
export function notFoundHtml() {
  const base = new URL(PUBLIC_APP_URL).pathname;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>VOTReader</title><meta name="robots" content="noindex"><meta name="referrer" content="origin">
<style>html{background:#000;color:#f5ecdb;font:18px/1.5 Georgia,serif;text-align:center}body{margin:30vh 24px 0}a{color:#d9b65c}</style>
<script>(function(){${FROM}var n=/^${base.replace(/\//g, '\\/')}([\\w%:,'-]+)\\/?$/.exec(location.pathname);if(${ASKS})location.replace('${base}'+location.search);else if(n)location.replace('${base}?page='+n[1]+location.hash)})()</script>
</head><body><p>This page is not here.</p><p><a href="${base}">Open VOTReader</a></p></body></html>
`;
}

async function main() {
  const i = process.argv.indexOf('--site'), site = resolve(i < 0 ? '_site' : process.argv[i + 1]);
  const pages = [...appPages(), ...readingPages(), ...placePages(site)];   // of two with one name the later is written
  // The songs are another site's: without them a song's link still opens, through 404.html, and shows no card of its own.
  try {
    const res = await fetch(SONGS + 'catalog.json', { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    pages.push(...songPages(await res.json()));
  } catch (e) { console.log('::warning::[link-pages] no cards for the songs: ' + (e instanceof Error ? e.message : e)); }
  let bytes = 0;
  for (const p of pages) {
    const html = pageHtml(p);
    writeFileSync(join(site, p.path + '.html'), html);
    bytes += html.length;
  }
  writeFileSync(join(site, '404.html'), notFoundHtml());
  console.log('[link-pages] ' + pages.length + ' pages, ' + (bytes / 1048576).toFixed(1) + ' MB');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
