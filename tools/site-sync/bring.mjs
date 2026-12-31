/**
 * site-sync: what the website has now, brought into the app's data files in memory (corpus.mjs), and proved. Nothing is
 * written here: the caller writes when `odd` is empty.
 *
 *   bring({ corpus, globals, hiddenMannaTitles, redirects, verses, accepted }, news) -> { done, odd, accepted }
 *
 * news: { renamed: [{ id, shelf, from, to }], added: [{ shelf, title, after, page }], letters: [{ title, page }],
 *         compilations: [{ page, was, now, text }], studies: [{ title, was, now }], contents: [{ page, text }] }
 *   title: the page's name on the site; page: { text, html } of one revision (wiki.mjs); was, now: the rendered page at
 *   the revision the app was last level with, and today's; text: today's as typed.
 * done: one line for each entry that differs now, { what: 'new' | 'renamed' | 'edited' | 'words' | 'link' | 'links' | 'number', title, from?, shelf?, id, changes }.
 * odd: everything that needs a person or an agent, all of it at once.
 */
import { SHELVES, COMPILATIONS, KEYS, CONTENTS, CONTENTS_LINKS } from './corpus.mjs';
import { entryOf, aroundOf, contentsLinksOf, sectionsBy, AROUND_FIELDS } from './letter.mjs';
import { carry, Conflict } from './carry.mjs';
import { makeLinker, SECTION_ALIASES } from './links.mjs';
import { proveLetter, proveCompilationEntry, provedEntry, unnamed } from './proof.mjs';
import { pageSections, pageTokens, formatBTokens } from './tokens.mjs';
import { wordEdits, putWords, cellsOf } from './words.mjs';
import { UnknownShape } from './wikitext.mjs';
import { plain } from './indexes.mjs';
import { equal } from './patch.mjs';
import { listed, studyOdds } from './studies.mjs';
import { SITE_ALIASES, OWN_PAGES } from '../../app/src/main/assets/src/utils/site-link.js';

const copy = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v));
/** @param {string} appTitle @returns {string} the page's name on the site */
export const siteTitle = (appTitle) => SITE_ALIASES[appTitle] || appTitle;
const letterWords = (/** @type {any} */ e) => (e.blocks || []).flatMap((/** @type {any} */ b) => (b.lines ? b.lines.flat() : b.segments || [{ v: b.text || '' }])).map((/** @type {any} */ s) => String(s.v || '')).join(' ').split(/\s+/).filter(Boolean).length;
/** The parts of a compilation's page that are no entry of it. */
const AROUND = /^(Table of Contents|Audio Recordings?|Audio|Videos?|Navigation|Distribution|Share|Related Topics|Conclusion|Preface)$/;

const isEntry = (/** @type {any} */ e, /** @type {string} */ heading) => [entryName(e), sectionName(e.title)].includes(sectionName(heading));

/** An entry of a compilation and its section of the page, or of the page it has to itself (OWN_PAGES). @param {any[]} entries @param {string} html @returns {Array<{ entry: any, html: string }>} */
export const sectionsOf = (entries, html) => {
  const secs = pageSections(html).filter((s) => s.title && !AROUND.test(s.title) && !(s.html.replace(/<[^>]*>/g, '').trim() in OWN_PAGES));
  return entries.flatMap((entry) => { const s = secs.find((x) => isEntry(entry, x.title)); return s ? [{ entry, html: s.html }] : []; });
};

/** A page's own part: the words, without the site's lists around them. @param {string} html */
const ownPart = (html) => pageSections(html).filter((s) => !AROUND.test(s.title)).map((s) => '<p>' + s.title + '</p>' + s.html).join('<p></p>');

/**
 * @param {{ corpus: import('./corpus.mjs').Corpus, globals: Record<string, any>, hiddenMannaTitles: string[] | null, redirects: Record<string, string>, verses: { textOf: (ref: string) => string | null }, accepted: Record<string, any> }} ctx
 * @param {any} news
 */
export function bring(ctx, news) {
  const { corpus, verses } = ctx, globals = { ...ctx.globals }, accepted = copy(ctx.accepted);
  /** @type {any[]} */ const done = [];
  /** @type {string[]} */ const odd = [];
  /** Runs one page's work; what it cannot do becomes a line in `odd`. @param {string} title @param {() => void} fn */
  const safe = (title, fn) => {
    try { fn(); } catch (e) {
      if (!(e instanceof UnknownShape || e instanceof Conflict)) /** @type {Error} */ (e).message = title + ': ' + /** @type {Error} */ (e).message;
      odd.push('“' + title + '”: ' + /** @type {Error} */ (e).message);
    }
  };
  /** The words a reference prints: the app's Bible, else what another letter prints for the same one. */
  /** @type {Map<string, string> | null} */ let printed = null;
  const textOf = (/** @type {string} */ ref) => {
    const t = verses.textOf(ref);
    if (t) return t;
    printed ??= new Map(corpus.letters().flatMap(({ entry }) => Object.entries(entry.nkjv || {})));
    return printed.get(ref) || null;
  };
  /** The corpus as the linker sees it, after what was put in so far. */
  const relink = () => { for (const s of SHELVES) for (const n of [s.preface, s.list]) if (n) { const v = corpus.read(s.file, n); globals[n] = n === s.preface ? v[0] : v; } return makeLinker({ globals, hiddenMannaTitles: ctx.hiddenMannaTitles }, ctx.redirects); };

  // ── letters the author gave another name: the id stays, for it is what a reader's marks and places are kept under
  for (const r of news.renamed || []) safe(r.to, () => {
    const rows = [...corpus.letters(), ...corpus.copies()].filter((x) => x.entry.title === r.from);
    for (const x of rows) {
      const { id, title, formerTitles, ...rest } = x.entry;
      corpus.put(x, { id, title: r.to, formerTitles: [...(formerTitles || []), title], ...rest });
    }
    if (accepted[r.from]) { accepted[r.to] = accepted[r.from]; delete accepted[r.from]; }
    done.push({ what: 'renamed', title: r.to, from: r.from, id: r.id, shelf: r.shelf, changes: 1 });
  });

  // ── new letters: all of them in first, then read again, so one that names another finds it
  let linker = relink();
  /** @type {Array<{ shelf: any, title: string, page: any, id: string }>} */ const fresh = [];
  const ids = new Set(corpus.letters().map((x) => x.entry.id));
  /** Letters that arrive together stand one after another: the last one put after a letter. */
  /** @type {Map<string, string>} */ const tail = new Map();
  for (const a of news.added || []) safe(a.title, () => {
    if (linker.denied(a.title)) throw new Conflict('its name is one the app keeps out of every list');
    const e = entryOf(a.title, a.page.text, linker);
    if (ids.has(e.id)) throw new Conflict('its id, ' + e.id + ', is another letter\'s');
    if (corpus.letters().some((x) => plain(x.entry.title) === plain(a.title))) throw new Conflict('the app already has a letter of this name');
    if (letterWords(e) < 40) throw new Conflict('only ' + letterWords(e) + ' words: the page may not be finished');
    const key = a.shelf.index + ' ' + a.after;
    corpus.insert({ file: a.shelf.file, name: a.shelf.list }, { ...e, num: 1 }, tail.get(key) || (a.after && corpus.read(a.shelf.file, a.shelf.list).some((/** @type {any} */ x) => x.id === a.after) ? a.after : null));
    tail.set(key, e.id);
    ids.add(e.id);
    fresh.push({ shelf: a.shelf, title: a.title, page: a.page, id: e.id });
  });
  if (fresh.length) linker = relink();
  for (const f of fresh) safe(f.title, () => {
    const e = entryOf(f.title, f.page.text, linker);
    for (const n of Object.values(e.footnotes)) {
      const { words } = n;
      delete n.bare;
      delete n.words;
      if (n.type !== 'scripture' || n.ref in e.nkjv) continue;
      const t = words || textOf(n.ref);
      if (!t) throw new Conflict('no text in the app for ' + n.ref);
      e.nkjv[n.ref] = t;
    }
    e.num = 1;
    for (const k of Object.keys(e)) if (!KEYS.includes(k)) throw new Error('a field the files do not have: ' + k);
    corpus.put({ file: f.shelf.file, name: f.shelf.list }, Object.fromEntries(KEYS.filter((k) => k in e && e[k] !== undefined).map((k) => [k, e[k]])));
    done.push({ what: 'new', title: f.title, id: f.id, shelf: f.shelf, changes: letterWords(e) });
  });

  // ── letters whose page changed
  for (const c of news.letters || []) safe(c.title, () => {
    const page = entryOf(c.title, c.page.text, linker);
    const rows = [...corpus.letters(), ...corpus.copies()].filter((x) => x.entry.blocks && plain(siteTitle(x.entry.title)) === plain(c.title));
    if (!rows.length) throw new Conflict('the app has no letter for this page');
    const acc = accepted[rows[0].entry.title] || {};
    let changes = 0;
    for (const x of rows) {
      const r = carry(x.entry, page, { accepted: acc.same || [], textOf });
      if (letterWords(r.entry) < letterWords(x.entry) * 0.67) throw new Conflict('the page lost a third of its words or more');
      if (corpus.put(x, r.entry)) changes = Math.max(changes, r.changes.length, 1);
    }
    if (changes) done.push({ what: 'edited', title: rows[0].entry.title, id: rows[0].entry.id, shelf: /** @type {any} */ (rows[0]).shelf, changes });
  });

  // ── letters that already named one of the new ones: their link opens it here now
  const names = new Set([...fresh.map((f) => f.title), ...(news.renamed || []).map((/** @type {any} */ r) => r.to)]);
  if (names.size) for (const x of [...corpus.letters(), ...corpus.copies()]) {
    if (fresh.some((f) => f.id === x.entry.id)) continue;
    const e = copy(x.entry), to = (/** @type {string | undefined} */ url) => { const l = url && linker.link(url); return l && names.has(l.letterTitle) ? l : null; };
    for (const n of [...Object.values(e.footnotes || {}), ...(e.bibleStudies || [])]) if (n.type !== 'scripture' && !n.link && to(n.url)) n.link = to(n.url);
    for (const k of ['metaAddendum', 'addendum']) if (to(e[k + 'Url'])) { e[k + 'Link'] = to(e[k + 'Url']); delete e[k + 'Url']; }
    if (corpus.put(x, e) && !done.some((d) => d.id === x.entry.id)) done.push({ what: 'link', title: e.title, id: e.id, changes: 1 });
  }

  // ── every letter's number is its place in its list
  for (const s of SHELVES) corpus.read(s.file, s.list).forEach((/** @type {any} */ e, /** @type {number} */ i) => {
    if (e.num !== i + 1 && corpus.put({ file: s.file, name: s.list }, { ...e, num: i + 1 }) && !done.some((d) => d.id === e.id)) done.push({ what: 'number', title: e.title, id: e.id, changes: 1 });
  });

  // ── Words To Live By and The Blessed: words changed inside a section
  for (const c of news.compilations || []) {
    const comp = COMPILATIONS.find((x) => x.page === (OWN_PAGES[c.page] || c.page));
    if (!comp) { odd.push('“' + c.page + '”: no such compilation'); continue; }
    const was = pageSections(c.was), now = pageSections(c.now), entries = corpus.read(comp.file, comp.list);
    const heads = (/** @type {typeof was} */ s) => s.map((x) => x.title).filter((t) => t && !AROUND.test(t));
    if (!equal(heads(was), heads(now))) {
      const gone = heads(was).filter((t) => !heads(now).includes(t)), more = heads(now).filter((t) => !heads(was).includes(t));
      odd.push('“' + c.page + '”: its sections changed' + (more.length ? '; new: ' + more.join(' | ') : '') + (gone.length ? '; gone: ' + gone.join(' | ') : ''));
      continue;
    }
    was.forEach((s, i) => {
      if (equal(s.html, now[i].html) || AROUND.test(s.title)) return;
      safe(c.page + ' / ' + (s.title || 'the top of the page'), () => {
        const edits = wordEdits(pageTokens(s.html), pageTokens(now[i].html)), e = entries.find((/** @type {any} */ x) => isEntry(x, s.title));
        const agrees = (/** @type {any} */ entry) => {
          const left = provedEntry(entry, now[i].html, accepted[e.title]);
          if (left.length) throw new Conflict('it does not agree with the page: ' + left.map((d) => d.app + ' > ' + d.site).slice(-3).join(' | '));
        };
        if (!edits.length) { if (e) agrees(e); return; }        // typed another way: printed the same, or a cite opens another edition now
        if (!e) throw new Conflict('the app has no entry for this section');
        const twins = corpus.copies().filter((x) => x.entry.paragraphs && x.entry.title === e.title);
        for (const x of [{ file: comp.file, name: comp.list, entry: e }, ...twins]) {
          const next = copy(x.entry), before = proveCompilationEntry(x.entry, s.html).length;
          putWords(formatBTokens(next.paragraphs).map((t) => (t.ats ? { ...t, ats: t.ats.map((p) => ({ c: p.p, k: p.k })) } : t)),
            next.paragraphs.map((/** @type {any} */ p) => ({ get: () => p.text, set: (/** @type {string} */ v) => { p.text = v; } })), edits);
          const after = proveCompilationEntry(next, now[i].html);
          if (after.length > before) throw new Conflict('the entry and the page would differ: ' + after.map((d) => d.app + ' > ' + d.site).slice(-3).join(' | '));
          agrees(next);
          corpus.put(x, next);
        }
        done.push({ what: 'words', title: e.title, id: e.id, shelf: { index: c.page }, changes: edits.length });
      });
    });
  }

  // ── what stands under the contents of a collection, and under an entry with a page of its own: recordings, films, topics, studies
  for (const c of [...(news.contents || []), ...(news.compilations || [])]) safe(c.page, () => {
    const comp = COMPILATIONS.find((x) => x.page === OWN_PAGES[c.page]), at = comp ? { file: comp.file, name: comp.list } : CONTENTS_LINKS;
    const list = corpus.read(at.file, at.name), was = comp ? list.find((/** @type {any} */ e) => e.title === c.page) : list[0], vol = CONTENTS[c.page];
    if (!was) throw new Conflict('the app has no entry for this page');
    const around = comp ? aroundOf(sectionsBy(c.text), linker) : { [vol]: contentsLinksOf(c.page, c.text, linker) }, now = { ...was, ...around };
    if (comp) for (const k of AROUND_FIELDS) if (!(k in around)) delete now[k];
    if ((comp || !equal(was[vol] || {}, now[vol])) && corpus.put(at, now)) done.push({ what: 'links', title: c.page, id: comp ? was.id : vol, changes: 1 });
  });

  // ── the Bible Studies that are pages of words: the same
  for (const c of news.studies || []) safe(c.title, () => {
    const edits = wordEdits(pageTokens(listed(ownPart(c.was))), pageTokens(listed(ownPart(c.now))));      // read as the proof reads it (studies.mjs)
    if (!edits.length) return;
    const study = corpus.read('bible-studies.js', 'BIBLE_STUDIES').find((/** @type {any} */ s) => plain(siteTitle(s.title)) === plain(c.title));
    if (!study) throw new Conflict('the app has no study for this page');
    const next = copy(study), { cells, tokens } = cellsOf(next.chapters);
    putWords(tokens, cells, edits);
    corpus.put({ file: 'bible-studies.js', name: 'BIBLE_STUDIES' }, next);
    odd.push(...studyOdds(next, c.now, accepted));
    done.push({ what: 'words', title: study.title, id: study.id, shelf: { index: 'Bible/Letter Studies' }, changes: edits.length });
  });

  // ── the proof: every letter touched, as the app draws it, against the page as the site renders it
  for (const c of [...(news.letters || []), ...fresh]) safe(c.title, () => {
    for (const x of [...corpus.letters(), ...corpus.copies()]) {
      if (!x.entry.blocks || plain(siteTitle(x.entry.title)) !== plain(c.title)) continue;
      const left = unnamed(proveLetter(x.entry, c.page.html), accepted[x.entry.title]);
      for (const d of left) odd.push('“' + c.title + '”' + (x.file === 'holy-days.js' ? ' (the Holy Days\' copy)' : '') + ' does not agree with its page, ' + d.kind + ': the app has [' + d.app + '], the site [' + d.site + ']');
    }
  });
  return { done, odd, accepted };
}

/** A section's heading, for finding its entry. @param {string} s */
const sectionName = (s) => plain(s).replace(/[^a-z0-9"']+/g, ' ').trim();
const entryName = (/** @type {any} */ e) => sectionName(SECTION_ALIASES[e.title] || e.title);
