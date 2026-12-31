/* End-to-end search quality on the REAL corpus (2026-09-27).
   ─────────────────────────────────────────────────────────────────
   The fixture suites (src/search/*.test.js) pin the engine's rules on a dozen
   hand-made verses; none of them can say whether a reader who types "for god so
   loved the world" or "Vengeance Is Mine" still finds John 3:16 or Volume Seven
   Letter 55 in the corpus that ships. This runs the queries readers actually type
   (tools/e2e-search.cases.json) against the BUILT app in headless Chrome, every
   corpus loaded and the index built exactly as the search screen builds it, and
   asks the engine what the screen asks it (one search of everything, limit 6000, 400 per collection).

   A case names a query and what must surface for it:
     q          the query as typed
     corpus     'all' (default) | 'scriptures' | 'volumes': the tab, that side's texts of the one search
     reads      the Bible the reader has chosen ('bsb'); the NKJV when it is not said
     top        the intended result must rank within this many
     ref / title / letterId   what the intended result is (any given must match)
     wording    the translation it is shown in, found by its words ('ebr'); null = in his own
     parse      the reference parse must carry these fields ({ kind, bookId, ... })
     corrected  the word a typo must be corrected to; null = no correction at all
     places     { minimum: n }: the intended result's text must hold at least n
                find-bar places for the card's terms (what the reader steps through)
     close / loose  refs that must be among the results marked close (the typed words
                together: Book order lists them first) / marked not close (sr13)
     why        who found it, or what it guards
   A run that checks nothing fails. Exit 1 on any failing case, with a line each.

   Local: `npm run e2e:search` (after `npm run build`). CI: a step after the build.
   Serves its own tree on an OS-assigned port (e2e-read-serve.mjs serveOwnTree).
   ─────────────────────────────────────────────────────────────────── */
import puppeteer from 'puppeteer';
import { readFileSync } from 'node:fs';
import { serveOwnTree } from './e2e-read-serve.mjs';
import { fixLine, installFailureReport } from './e2e-walk-lib.mjs';

installFailureReport('e2e-search');

const CASES = JSON.parse(readFileSync(new URL('./e2e-search.cases.json', import.meta.url), 'utf8')).cases;
const VERBOSE = process.argv.includes('--verbose');

const { server, url } = await serveOwnTree();
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], protocolTimeout: 600000 });
let failed = 0;
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const r = document.getElementById('root'); return !!r && r.children.length > 0; });
  // Every corpus and the studies, then the index: what SearchScreen does on mount.
  await page.evaluate(async () => {
    const loaders = ['__loadBibleCorpus', '__loadMatthewCorpus', '__loadVotCorpus', '__loadAnswersCorpus'];
    await Promise.all(loaders.map((n) => (typeof window[n] === 'function' ? window[n]() : null)));
    if (typeof window.loadBibleStudies === 'function') await window.loadBibleStudies();
    await window.VotSearchMini.init();
  });
  // The on-device meaning model, as the app runs it by default (semantic.js): the cases run with it in,
  // through the page's own CSP, service-worker-free fetches and onnxruntime-web's wasm.
  const meaning = await page.evaluate(async () => { await window.VotSearchMini.startMeaning(); return window.VotSearchMini.meaningStatus(); });
  console.log(`[e2e-search] meaning model: ${meaning.status}${meaning.failure ? ' (' + meaning.failure + ')' : ''}`);
  if (meaning.status !== 'ready') { failed++; console.log('[e2e-search] ' + fixLine(`the meaning model did not start (${meaning.status}${meaning.failure ? ': ' + meaning.failure : ''}): check the model files in the build and the CSP for its wasm and fetches`)); }

  const outcomes = await page.evaluate(async (cases) => {
    const E = window.VotSearchMini;
    const SYN = (window.VotSearchData && window.VotSearchData.SYNONYM_MAP) || {};
    /** The terms a card marks: SearchScreen's expandSnippetTerms (synonyms on) plus the hit's own. */
    const cardTerms = (r, hit) => {
      const tq = r.textQuery;
      const base = (tq && tq.phrase ? [tq.phrase] : []).concat(r.parsedTerms || []);
      const all = new Set(base);
      for (const t of r.parsedTerms || []) for (const g of SYN[String(t).toLowerCase()] || []) all.add(g);
      for (const t of (hit && hit.terms) || []) all.add(t);
      return [...all];
    };
    const matches = (doc, c) => (!c.ref || doc.ref === c.ref) && (!c.title || doc.title === c.title) && (!c.letterId || doc.letterId === c.letterId);
    const out = [];
    let reads = 'nkjv';
    // (the other translations are read once, while the first search waits a little for them)
    const search = async (q, o) => { const r = await E.search(q, o); return r.othersLate && await E.whenWordings() ? E.search(q, o) : r; };
    // each Bible's cases together: one index for each
    for (const c of [...cases].sort((a, b) => (a.reads || '').localeCompare(b.reads || ''))) {
      const res = { q: c.q, corpus: c.corpus || 'all', reads: c.reads, problems: [] };
      try {
        if ((c.reads || 'nkjv') !== reads) await E.init({ translation: reads = c.reads });
        if (c.parse) {
          const p = E.parse(c.q) || {};
          for (const k of Object.keys(c.parse)) {
            if (p[k] !== c.parse[k]) res.problems.push('parse.' + k + ' = ' + JSON.stringify(p[k]) + ', want ' + JSON.stringify(c.parse[k]));
          }
        }
        if (c.top || c.corrected !== undefined || c.places || c.close || c.loose) {
          // one search fills every tab (SearchScreen); a side's tab is that side's texts of it
          const r = await search(c.q, { translation: reads, limit: 6000, perVolume: 400, corpus: 'all', allWords: true });
          if (c.corpus && c.corpus !== 'all') r.results = r.results.filter((h) => (h.doc.kind === 'verse' || h.doc.corpus === 'scriptures') === (c.corpus === 'scriptures'));
          const results = r.results || [];
          const at = (c.ref || c.title || c.letterId) ? results.findIndex((x) => matches(x.doc, c)) : -1;
          res.rank = at < 0 ? null : at + 1;
          if (c.wording !== undefined && at >= 0 && (results[at].wording || null) !== c.wording) res.problems.push('shown in ' + (results[at].wording || 'his own') + ', want ' + (c.wording || 'his own'));
          res.top3 = results.slice(0, 3).map((x) => x.doc.ref + (x.doc.kind !== 'verse' && x.doc.title ? ' (' + x.doc.title + ')' : ''));
          if (c.top && (at < 0 || at >= c.top)) res.problems.push('rank ' + (at < 0 ? 'absent' : at + 1) + ', want top ' + c.top);
          if (c.corrected !== undefined) {
            const got = (r.corrections || []).map((x) => x.to);
            if (c.corrected === null ? got.length : got[0] !== c.corrected) res.problems.push('corrected to ' + JSON.stringify(got) + ', want ' + JSON.stringify(c.corrected));
          }
          for (const [want, refs] of [[true, c.close || []], [false, c.loose || []]]) {
            for (const ref of refs) {
              const hit = results.find((x) => x.doc.ref === ref);
              if (!hit) res.problems.push(ref + ' absent');
              else if (hit.close !== want) res.problems.push(ref + ' close=' + hit.close + ', want ' + want);
            }
          }
          if (c.places) {
            const hit = at >= 0 ? results[at] : null;
            const n = hit ? E.findPlaces(hit.doc.text || '', cardTerms(r, hit), 120).length : 0;
            res.places = n;
            if (n < c.places.minimum) res.problems.push('places ' + n + ', want at least ' + c.places.minimum);
          }
        }
      } catch (e) {
        res.problems.push('threw ' + String(e));
      }
      out.push(res);
    }
    return out;
  }, CASES);

  if (!outcomes.length) { console.log('[e2e-search] NOTHING-CHECKED: no cases ran'); failed = 1; }
  for (const o of outcomes) {
    if (o.problems.length) {
      failed++;
      console.log('[e2e-search] FAIL ' + JSON.stringify(o.q) + ' (' + o.corpus + '): ' + o.problems.join('; ') + (o.top3 ? '  | top: ' + o.top3.join(' / ') : ''));
      console.log('[e2e-search] ' + fixLine(`search for ${JSON.stringify(o.q)} no longer gives what tools/e2e-search.cases.json expects (${o.problems[0]}): if the change meant to alter that, update the case there; if not, the change broke search's ${/^parse/.test(o.problems[0]) ? 'query parsing' : /corrected/.test(o.problems[0]) ? 'spelling correction' : /places/.test(o.problems[0]) ? 'match places' : 'ranking'}`));
    } else if (VERBOSE) {
      console.log('[e2e-search] ok   ' + JSON.stringify(o.q) + ' (' + o.corpus + ')' + (o.rank ? ' rank ' + o.rank : '') + (o.places != null ? ' places ' + o.places : ''));
    }
  }
  if (errors.length) { failed++; console.log('[e2e-search] FAIL page errors: ' + errors.join(' | ')); }
  const bad = outcomes.filter((o) => o.problems.length).length;
  console.log('[e2e-search] ' + (outcomes.length - bad) + '/' + outcomes.length + ' cases pass' + (failed ? ' — FAILED' : ' — OK'));
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
