#!/usr/bin/env node
/**
 * site-sync: the website's letters and Answers, brought into the app by one command.
 *
 *   node tools/site-sync/sync.mjs run               look at both sites; bring in what is new or changed; prove it; gate; commit
 *   node tools/site-sync/sync.mjs look              the first step alone: say what is new, write nothing
 *   node tools/site-sync/sync.mjs prove             prove every letter and study against its page (the first time, one request a letter), and that a run
 *                                                   which found every page changed would change nothing
 *   node tools/site-sync/sync.mjs seen "<page>"...  these pages are level with the app now (a study or a chart carried by hand)
 *
 * It reads all it needs before it writes, about one request a second, and only pages whose revision changed (record.json).
 * It waits until the site has been quiet for some hours, so a letter is not taken while it is being typed (and goes ahead
 * after three days of waiting). When anything is not as it knows it, the checkout stays as it was, state/odd.md says what
 * and where, and --call's command is run with that file's path, once for each new thing.
 *
 * Exit: 0 done, nothing to do, or waiting; 2 the checkout has uncommitted changes; 3 something odd, nothing changed;
 * 75 a site does not answer, nothing changed: try again later.
 *
 *   --root DIR          the checkout to change (default: this one)
 *   --state DIR         pages read so far, the last run, odd.md (default: tools/site-sync/.state, which git ignores)
 *   --quiet HOURS       how long the site must be quiet (4)        --gap MS      between two requests (1000)
 *   --many N            how many pages may have changed at once (60): more, once somebody has looked at what changed on them
 *   --call "COMMAND"    what calls an agent
 *   --letters URL, --answers URL      the two sites, each with its slash
 *   --same-version      keep the corpus number (work on a branch whose number is not out yet)
 *   --no-derive         the data files only: no generated files, gates or commit
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { loadCorpus } from '../corpus-links.js';
import { makeWiki, SiteDown } from './wiki.mjs';
import { Corpus, COMPILATIONS, CONTENTS, DATA } from './corpus.mjs';
import { makeVerses } from './scripture.mjs';
import { look, pageStore } from './look.mjs';
import { bring, sectionsOf, siteTitle } from './bring.mjs';
import { OWN_PAGES } from '../../app/src/main/assets/src/utils/site-link.js';
import { proveLetter, provedEntry, unnamed } from './proof.mjs';
import { STUDY_PAGES, studyOdds } from './studies.mjs';
import { readRecord, writeRecord, noteRecord } from './record.mjs';
import { convertAnswers, derive, drawnTexts, gates, message, runner, StepFailed } from './derive.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const LETTERS = 'https://www.thevolumesoftruth.com/', ANSWERS = 'https://answersonlygodcangive.com/';
export const DONE = 0, DIRTY = 2, ODD = 3, DOWN = 75;
/** Waiting for the site to be quiet ends after this many hours. */
const LONGEST_WAIT = 72;

/** @typedef {{ root: string, state: string, quiet: number, many?: number, gap: number, tries: number, call: string, letters: string, answers: string, sameVersion: boolean, derive: boolean, now: () => number, log: (s: string) => void }} Options */
/** @returns {Options} */
export const defaults = () => ({ root: resolve(HERE, '../..'), state: '', quiet: 4, gap: 1000, tries: 4, call: '', letters: LETTERS, answers: ANSWERS, sameVersion: false, derive: true, now: Date.now, log: (s) => console.log(s) });

/** @param {string} f @param {any} [none] */
const json = (f, none) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : none);

/** The app as it is, and the two sites. @param {Options} o */
function open(o) {
  const tool = resolve(o.root, 'tools/site-sync'), state = o.state || resolve(tool, '.state');
  mkdirSync(state, { recursive: true });
  const assets = resolve(o.root, 'app/src/main/assets');
  const { globals, hiddenMannaTitles } = loadCorpus({ dataDir: resolve(o.root, DATA), indexHtml: readFileSync(resolve(assets, 'index.html'), 'utf8') });
  const bibles = vm.createContext({});
  for (const v of ['kjv', 'asv', 'hnv', 'web', 'ylt']) vm.runInContext(readFileSync(resolve(o.root, DATA, 'bible-' + v + '.js'), 'utf8'), bibles);
  const wiki = makeWiki(o.letters, o), answers = makeWiki(o.answers, o), cache = resolve(state, 'pages');
  return { state, globals, hiddenMannaTitles, wiki, answers, cache, store: pageStore(wiki, cache), corpus: new Corpus(o.root), verses: makeVerses({ ...globals, ...bibles }), record: readRecord(o.root, state),
    accepted: json(resolve(tool, 'accepted.json'), {}), redirects: json(resolve(o.root, 'tools/site-pages.json')).redirects };
}

/** Every letter that is not in `skip`, against its page at the revision the app is level with, and every entry of Words To
 * Live By and The Blessed (and the Holy Days' copies) against its section, and the studies that are pages. @param {ReturnType<typeof open>} a @param {Set<string>} skip */
async function proveAll(a, skip) {
  /** @type {string[]} */ const odd = [];
  let n = 0;
  for (const x of [...a.corpus.letters(), ...a.corpus.copies()]) {
    const title = siteTitle(x.entry.title), rec = a.record.letters[title];
    if (!x.entry.blocks || skip.has(title) || !rec) continue;
    const page = await a.store.get(title, rec[1], true), left = unnamed(proveLetter(x.entry, page.html), a.accepted[x.entry.title]);
    n++;
    for (const d of left) odd.push('“' + title + '” does not agree with its page, ' + d.kind + ': the app has [' + d.app + '], the site [' + d.site + ']');
  }
  const copies = a.corpus.copies().map((x) => x.entry).filter((e) => e.paragraphs);
  for (const name of [...COMPILATIONS.map((c) => c.page), ...Object.keys(OWN_PAGES)]) {
    const rec = a.record.letters[name], c = COMPILATIONS.find((x) => x.page === (OWN_PAGES[name] || name));
    if (skip.has(name) || !rec || !c) continue;
    const entries = a.corpus.read(c.file, c.list), page = await a.store.get(name, rec[1], true);
    for (const x of sectionsOf([...entries, ...copies.filter((h) => entries.some((/** @type {any} */ e) => e.title === h.title))], page.html)) {
      n++;
      for (const d of provedEntry(x.entry, x.html, a.accepted[x.entry.title])) odd.push('“' + x.entry.title + '” does not agree with its section, ' + d.kind + ': the app has [' + d.app + '], the site [' + d.site + ']');
    }
  }
  for (const study of a.corpus.read('bible-studies.js', 'BIBLE_STUDIES')) {
    const name = /** @type {Record<string, string>} */ (STUDY_PAGES)[study.id], rec = name && a.record.letters[name];
    if (!rec || skip.has(name)) continue;
    odd.push(...studyOdds(study, (await a.store.get(name, rec[1], true)).html, a.accepted));
    n += study.chapters.length;
  }
  return { n, odd };
}

/** What a run would write if every letter's page were new to it: nothing, while the reader of the pages and the app's letters say the same.
 * (The corpus in memory is changed by it, and must not be saved.) @param {ReturnType<typeof open>} a @returns {Promise<string[]>} */
async function carryAll(a) {
  /** @type {any[]} */ const letters = [];
  for (const title of new Set(a.corpus.letters().filter((/** @type {any} */ x) => x.entry.blocks).map((/** @type {any} */ x) => siteTitle(x.entry.title)))) {
    const rec = a.record.letters[title];
    if (rec) letters.push({ title, page: await a.store.get(title, rec[1], true) });
  }
  /** @type {any[]} the collections' pages and the entries' own: nothing said in them, for proveAll reads their words */ const compilations = [], /** @type {any[]} */ contents = [];
  for (const title of new Set([...Object.keys(CONTENTS), ...Object.keys(OWN_PAGES)])) {
    const rec = a.record.letters[title], page = rec && await a.store.get(title, rec[1], true);
    if (page && COMPILATIONS.some((c) => c.page === (OWN_PAGES[title] || title))) compilations.push({ page: title, was: page.html, now: page.html, text: page.text });
    else if (page) contents.push({ page: title, text: page.text });
  }
  const { odd } = bring(a, { letters, contents, compilations });
  return [...odd.filter((t) => !/does not agree with its page/.test(t)), ...a.corpus.differences().map((/** @type {any} */ d) => (d.now.title ? '“' + d.now.title + '” (' + d.file + ')' : d.file) + ' would be changed by a run: '
    + [...new Set([...Object.keys(d.was || {}), ...Object.keys(d.now)])].filter((k) => JSON.stringify((d.was || {})[k]) !== JSON.stringify(d.now[k])).join(', '))];
}

/** Says what is odd once: the file for whoever puts it right, and the call. @param {Options} o @param {string} state @param {string[]} odd @param {Array<{ title: string, revid: number }>} byHand */
function callOnce(o, state, odd, byHand) {
  const things = [...odd, ...byHand.map((p) => 'the page “' + p.title + '” changed (revision ' + p.revid + '); the app keeps it in a form of its own, so its change is carried by hand')];
  if (!things.length) return;
  const f = resolve(state, 'called.json'), called = new Set(json(f, [])), mark = (/** @type {string} */ s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
  const fresh = things.filter((t) => !called.has(mark(t))), file = resolve(state, 'odd.md');
  writeFileSync(file, '# The website has something the sync does not take by itself\n\n'
    + (odd.length ? 'Nothing was changed. ' : '') + 'What it found (' + new Date(o.now()).toISOString().slice(0, 16).replace('T', ' ') + ' UTC):\n\n' + things.map((t) => '- ' + t).join('\n')
    + '\n\n## What to do\n\nLook at the page on the website and at the app\'s entry, and put right whichever of these it is:\n\n'
    + '- the site has a form the reader does not know: teach it (tools/site-sync/wikitext.mjs, letter.mjs or indexes.mjs) with a test;\n'
    + '- the app and the page differ and should: name the difference in tools/site-sync/accepted.json with its reason;\n'
    + '- an entry has to be made or changed by hand (a study, a chart, a new collection, a letter taken away, a new section of Words To Live By\n'
    + '  or The Blessed, whose text has one "\\n" for each <br> of the page: docs/DATA-FORMATS.md, Format B): do it, then\n'
    + '  `node tools/site-sync/sync.mjs seen "<page>"`.\n\nThe text is copied as published. An entry\'s id never changes. Then run `node tools/site-sync/sync.mjs run` again.\n');
  if (!fresh.length) { o.log('(called for this before)'); return; }
  if (!o.call) { o.log('see ' + file); return; }
  const r = spawnSync(o.call + ' "' + file + '"', { shell: true, encoding: 'utf8', windowsHide: true });
  o.log(r.status === 0 ? 'an agent was called' : 'the call failed: ' + ((r.stderr || '') + (r.error || '')).trim().slice(-300));
  if (r.status === 0) writeFileSync(f, JSON.stringify([...called, ...fresh.map(mark)]));
}

/** @param {Options} o @param {boolean} write @returns {Promise<number>} the exit code */
export async function run(o, write) {
  const git = (/** @type {string[]} */ ...args) => execFileSync('git', args, { cwd: o.root, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28 });
  if (write && o.derive && git('status', '--porcelain').trim()) { o.log('the checkout has uncommitted changes: ' + git('status', '--short').trim().split('\n').slice(0, 5).join(', ')); return DIRTY; }
  const a = open(o), waitFile = resolve(a.state, 'waiting.json'), since = json(waitFile);
  const finish = (/** @type {string} */ result, /** @type {any} */ more = {}) => writeFileSync(resolve(a.state, 'last-run.json'), JSON.stringify({ at: new Date(o.now()).toISOString(), result, ...more }, null, 1) + '\n');
  try {
    const seen = await look({ ...a, many: o.many, quiet: since && o.now() - since > LONGEST_WAIT * 36e5 ? 0 : o.quiet, now: o.now(), log: o.log });
    for (const n of seen.notes) o.log(n);
    if (seen.waiting) {
      if (!since) writeFileSync(waitFile, String(o.now()));
      o.log('the site was changed ' + seen.newest + '; waiting until it is quiet');
      finish('waiting', { newest: seen.newest });
      return DONE;
    }
    if (since) writeFileSync(waitFile, 'null');
    const made = bring(a, seen.news), odd = [...seen.odd, ...made.odd];
    if (!odd.length && made.done.length) odd.push(...(await proveAll(a, new Set([...[...seen.news.letters, ...seen.news.added].map((x) => x.title), ...seen.news.compilations.map((/** @type {any} */ c) => c.page), ...seen.news.studies.map((/** @type {any} */ c) => c.title)]))).odd);
    for (const d of made.done) if (d.what !== 'number') o.log(d.what + ': ' + d.title + (d.from ? ' (was ' + d.from + ')' : ''));
    for (const t of seen.topics.changed) o.log('Answers: ' + t);
    if (odd.length) {
      for (const t of odd) o.log('ODD ' + t);
      finish('odd', { odd });
      if (write) callOnce(o, a.state, odd, seen.byHand);
      return ODD;
    }
    if (write) callOnce(o, a.state, [], seen.byHand);
    if (!made.done.length && !seen.topics.changed.length) {
      if (write) noteRecord(a.state, seen.record);
      o.log('nothing new');
      finish('nothing new');
      return DONE;
    }
    if (!write) { finish('looked'); return DONE; }

    const was = o.derive ? drawnTexts(o.root) : new Map();
    try {
      a.corpus.save();
      if (JSON.stringify(made.accepted) !== JSON.stringify(a.accepted)) writeFileSync(resolve(o.root, 'tools/site-sync/accepted.json'), JSON.stringify(made.accepted, null, 1) + '\n');
      writeRecord(o.root, seen.record);
      if (!o.derive) { finish('written'); return DONE; }
      const step = runner(o.root, o.log), today = new Date(o.now()).toISOString().slice(0, 10);
      const topics = convertAnswers({ root: o.root, run: step, done: made.done, pages: seen.topics.changed, cache: a.cache, state: a.state });
      if (!made.done.length && !topics.changed.length && !topics.fresh.length) {
        git('reset', '-q', '--hard', 'HEAD');
        noteRecord(a.state, seen.record);
        o.log('nothing new: what changed on the pages is not a part the app shows');
        finish('nothing new');
        return DONE;
      }
      derive({ root: o.root, was, run: step, log: o.log, done: made.done, topics: [...topics.fresh, ...topics.changed], corpus: a.corpus, sameVersion: o.sameVersion, state: a.state, today });
      gates(step);
      const words = resolve(a.state, 'commit.txt');
      writeFileSync(words, message(made.done, topics.changed, topics.fresh));
      step('git add -A');
      step('git commit -q -F', [words]);
    } catch (e) {
      if (o.derive) { git('reset', '-q', '--hard', 'HEAD'); git('clean', '-fdq'); }
      if (!(e instanceof StepFailed)) throw e;
      o.log('ODD ' + e.message);
      finish('odd', { odd: [e.message] });
      callOnce(o, a.state, [e.message], []);
      return ODD;
    }
    const hash = git('rev-parse', 'HEAD').trim();
    o.log('committed ' + hash.slice(0, 9));
    finish('committed', { hash });
    return DONE;
  } catch (e) {
    if (!(e instanceof SiteDown)) throw e;
    o.log(e.message);
    finish('site down', { why: e.message });
    return DOWN;
  }
}

/** @param {string[]} argv */
async function main(argv) {
  const o = defaults(), [what, ...rest] = argv, /** @type {string[]} */ names = [];
  for (let i = 0; i < rest.length; i++) {
    const k = rest[i];
    if (k === '--same-version') o.sameVersion = true;
    else if (k === '--no-derive') o.derive = false;
    else if (k === '--root' || k === '--state') o[/** @type {'root'} */ (k.slice(2))] = resolve(rest[++i]);
    else if (k === '--quiet' || k === '--gap' || k === '--many') o[/** @type {'quiet'} */ (k.slice(2))] = Number(rest[++i]);
    else if (k === '--call' || k === '--letters' || k === '--answers') o[/** @type {'call'} */ (k.slice(2))] = rest[++i];
    else names.push(k);
  }
  if (what === 'run' || what === 'look') return run(o, what === 'run');
  const a = open(o);
  if (what === 'prove') {
    const { n, odd } = await proveAll(a, new Set());
    odd.push(...await carryAll(a));
    for (const t of odd) o.log(t);
    o.log(n + ' letters, entries and study chapters proved, ' + odd.length + ' differences');
    return odd.length ? ODD : DONE;
  }
  if (what === 'seen' && names.length) {
    const rec = readRecord(o.root, a.state), isPicture = (/** @type {string} */ t) => t.startsWith('File:');   // a picture of the Answers
    for (const [wiki, list, of] of /** @type {const} */ ([[a.wiki, rec.letters, names.filter((t) => !isPicture(t))], [a.answers, rec.answers, names.filter(isPicture)]])) {
      const site = of.length ? await wiki.revisions(of) : new Map();
      for (const t of of) { const p = site.get(t); if (p) { list[p.title] = [p.pageid, p.revid]; o.log('level: ' + p.title); } else o.log('no such page: ' + t); }
    }
    writeRecord(o.root, rec);
    return DONE;
  }
  o.log('node tools/site-sync/sync.mjs run | look | prove | seen "<page>"');
  return 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e); process.exitCode = 1; });
