/* The search benchmark: 500 things real readers remember, through the real engine (2026-10-05).
   ─────────────────────────────────────────────────────────────────
   Corbin (2026-10-05): search should surface "500/500 of real, searchable quotes, sentences,
   blocks, unique phrases, ways that actual humans search by remembering something specific".
   tools/search-bench/cases.json holds 500 targets (seeded, stratified by collection)
   and the one query a blind writer wrote for each, in one of ten styles: the
   writers never saw the engine. Node only: the shipped corpus and src/search/engine.js, no browser.

   A case PASSES when what the screen shows first is right and the reader lands where they meant:
     1. First on screen: a reference card when the query parses as one (SearchScreen directEntries),
        else the engine's first hit (the Best Matches row and the lone-group list both open on it).
     2. It belongs to the target's EQUIVALENCE CLASS: every unit whose text holds the remembered
        sentence, or a near copy of it with 80% of its word 3-grams (75-100% of letter sentences are
        reprinted elsewhere), the verse a sentence quotes (word for word or such a near copy),
        Matthew Study and plain Matthew c:v as
        one, a unit-level target's own unit and its same-titled reprints.
     3. It is the class's ORIGINAL: no member of a better tier exists (letters > Words To Live By and
        The Blessed > Holy Days > studies > Answers; the verse itself for a verse). A query naming the target's
        collection asks for that text itself: the target's own unit may lead (rules.mjs NAMED COLLECTION).
     4. Sentence targets: the landing the screen makes (use-search.js excerptAnchor: matchExcerpt over
        the card's terms, then excerpt-landing.js excerptLanding over the unit's blocks) is the block
        holding the sentence, and the excerpt overlaps the sentence. A verse lands on itself.
   STRICT: a pass whose first hit is the target's own unit. Also reported: the class's best rank,
   top 5, found. 100 cases are HELD OUT: counted, never printed (tuning must not read them).
   FRESH: 100 more (search-bench/fresh-cases.json), written by another model family that
   never saw the engine or this bench, sealed the same way and scored on their own line (path to ~475,
   2026-10-15): a change ships only when the unseen sets, held + fresh, rise with it.

     node tools/search-bench.mjs              run, print the score, failures of the open cases
     node tools/search-bench.mjs --json out   also write every case's outcome
     node tools/search-bench.mjs --record     write the score as the new floor (search-bench/baseline.json)
   Exit 1 when the pass count falls below the recorded floor, or any style or collection loses ground.

   TRI (search200, 2026-10-18; PLAN 1.6): 200 exact, 200 misremembered and 200 title cases, each tiered easy, medium,
   hard from its query alone, plus held (counted, never printed) and fresh (tri/fresh-cases.json).
     node tools/search-bench.mjs --set tri [--json out] [--record]   tri/cases.json (+ tri/fresh-cases.json); floor tri/baseline.json
     node tools/search-bench.mjs --set tri --show-sealed-ids        also print the held and fresh failures by id (never while tuning)
   The pass rule above is unchanged. Exact and misremembered score at sentence or verse level; a boundary or merged
   case's sentence is the two-sentence span; a merged Bible misquote names two adjacent verses (uk, uk2) and either
   passes (rules.mjs pairHolds). Titles score at unit level (a study chapter by its chapter title alone, rules.mjs
   titleForms); an Answers section heading at sentence level. SEARCH_BENCH_CASES replaces tri/cases.json and skips fresh.

   HUNT (search200 fix1, 2026-10-19): the fault hunt's 850 queries in 11 families (D:/Swarm/lanes/search200/out/hunt) and
   the ship1 red team's 174 in 3 more (rt1-rules, rt1-shapes, rt1-editions; out/ship1, 2026-10-20), all open, each with
   its hunt's verdict (confirmed / disputed by its two judges, or pass); the 16 both judges rejected are out.
     node tools/search-bench.mjs --set hunt [--json out] [--record]   hunt/cases.json; floor hunt/baseline.json
   The pass rule above, per case: a scoped case runs once per search in its `modes` (unscoped, a corpus, a book or volume
   chip), the class cut to what each scope shows, and passes when every run does; a text in its `alt` passes as the target.

   UNSEALED (search200 sealed2, 2026-10-22): the sealed cases still failing after fix2 (37: the 500's 7 held and 23
   fresh, the tri's 5 held and 2 fresh) went to a judge panel and are OPEN now (set 'unsealed', origin, panel; a case
   both judges corrected carries its errata). They sit in cases.json with held false and score
   on their own line, so open (400, 600) stays comparable and held and fresh are the sealed cases left (93 and 77, 175
   and 88) until the writers' replacements are added. Their failures print with the open ones; their floor is their own.
   LADDER (search200 W1, 2026-12-02): 1,000 user-like searches at ten measured levels, d01..d10, 100 each (search-bench/ladder,
   README there; built in D:/Swarm/lanes/search200/out/ladder). Splits: train 480 and dev 192 open, sealed 328 (held: counted,
   never printed; no query kept in --json). The pass rule above, unchanged.
     node tools/search-bench.mjs --set ladder [--json out] [--record]   ladder/cases.json; floor ladder/baseline.json
     node tools/search-bench/ladder/compare.mjs A.json B.json           paired wins / losses per level, McNemar exact p
   Report: overall, open (train, dev), held as counts, by level, by target (verse / sentence / unit), by form, and the
   landing (a sentence target whose first hit is right: on the sentence, or the right unit opened off it). Exit 1 when
   open or held falls below the floor or any level's open pass loses ground. SEARCH_BENCH_CASES naming a ladder-shaped
   file (every tier d01..d10) runs this report too, and compares no floor (the 500's floors never apply to it).
   ─────────────────────────────────────────────────────────────────── */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { docs as buildDocs, blocks as buildBlocks, engine, kjvVerses, unitKey, norm, ASSETS } from './search-bench/corpus.mjs';
import { reprintShown, pairHolds, namesCollection, bibleBook } from './search-bench/rules.mjs';
import { makeClasses } from './search-bench/classes.mjs';
import { askAll, asksOf, endQuick, floorOf, sayNew } from './search-bench/parts.mjs';
const { pageOrder } = await import(pathToFileURL(path.join(ASSETS, 'src/search/page-order.js')).href);

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const val = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };
const TRI = val('--set') === 'tri';
const HUNT = val('--set') === 'hunt';
let LADDER = val('--set') === 'ladder';
if (val('--set') && !TRI && !HUNT && !LADDER) { console.error('unknown --set ' + val('--set') + ' (only: tri, hunt, ladder)'); process.exit(2); }
const DIR = TRI ? 'search-bench/tri/' : HUNT ? 'search-bench/hunt/' : LADDER ? 'search-bench/ladder/' : 'search-bench/';
let BASELINE = path.join(HERE, DIR + 'baseline.json');
const t0 = Date.now();

// SEARCH_BENCH_CASES: another cases file (the fairness audit tries candidate queries on a copy)
const CASES = process.env.SEARCH_BENCH_CASES || path.join(HERE, DIR + 'cases.json');
const { cases } = JSON.parse(fs.readFileSync(CASES, 'utf8'));
// a ladder-shaped file given through SEARCH_BENCH_CASES gets the ladder report, and no floor: only the repo's own
// ladder/cases.json is held to ladder/baseline.json, and the 500's floors never apply to it
if (!val('--set') && process.env.SEARCH_BENCH_CASES && cases.length && cases.every((c) => /^d\d\d$/.test(c.tier || ''))) LADDER = true;
if (LADDER && path.resolve(CASES) !== path.join(HERE, 'search-bench/ladder/cases.json')) BASELINE = '';
const FRESH = path.join(HERE, DIR + 'fresh-cases.json');
if (!HUNT && !process.env.SEARCH_BENCH_CASES && fs.existsSync(FRESH)) for (const c of JSON.parse(fs.readFileSync(FRESH, 'utf8')).cases) cases.push({ ...c, held: true, set: 'fresh' });
const g = /** @type {any} */ (globalThis);
/** @type {any} */ let E, kjvEncode, excerptLanding, D, KJV, K, unitBlocks, TIER, proseKeys, proseNorm, holders, matthewTwin, classOf;
/** What asking and judging take: the engine, the texts, and their equivalence classes (search-bench/classes.mjs: the rules of
    §2-3 above, shared with the tri bench's gates). */
async function ready() {
  const started = await engine();
  E = started.E;
  ({ kjvEncode } = await import(pathToFileURL(path.join(ASSETS, 'src/search/tokenize.js')).href));
  ({ excerptLanding } = await import(pathToFileURL(path.join(ASSETS, 'src/utils/excerpt-landing.js')).href));
  D = await buildDocs('nkjv');
  KJV = kjvVerses();
  K = makeClasses({ D, B: await buildBlocks(), KJV });
  ({ unitBlocks, TIER, proseKeys, proseNorm, holders, matthewTwin, classOf } = K);
  return { ask, about: { initMs: started.initMs, status: started.meaning.status, failure: started.meaning.failure && String(started.meaning.failure) } };
}

/* FAIR TO ASK? (path to 500, step 3, 2026-10-05). `--audit <out.json>`: for every case, the texts outside its
   equivalence class that hold the typed words word for word (prose units, and every verse in the NKJV and the KJV).
   A query several unrelated texts hold verbatim has no one right answer: it needs a better query, not a lower bar.
   Held-out rows carry only their id and counts (their queries are never printed). The engine is not run. */
if (val('--audit')) {
  await ready();
  const allVerses = D.filter((d) => d.kind === 'verse').map((d) => [unitKey(d), norm(d.text)]);
  for (const [book, chs] of Object.entries(KJV)) for (const [ch, vs] of Object.entries(chs)) for (const v of vs) allVerses.push(['bible/' + book + ':' + ch + ':' + v.n, norm(v.text)]);
  const rows = [];
  // a typed slip read as the target's own word (within 2 edits), so 'grat faith' is checked as 'great faith'
  const lev = (a, b) => { const d = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; };
  const unslip = (q, sentence) => { const sw = norm(sentence).trim().split(' '); return ' ' + norm(q).trim().split(' ').map((w) => sw.includes(w) ? w : (sw.map((x) => [x, lev(w, x)]).filter(([x, d]) => d <= 2 && d < x.length).sort((p, q) => p[1] - q[1] || q[0].length - p[0].length)[0] || [w])[0]).join(' ') + ' '; };
  for (const c of cases) {
    const n = c.style === 'typos' && c.sentence ? unslip(c.q, c.sentence) : norm(c.q);
    if (n.trim().split(' ').length < 2) continue;
    const cls = classOf(c);
    const inCls = (k) => cls.members.has(k) || matthewTwin(k).some((t) => cls.members.has(t));
    const out = new Set();
    // word for word, or nearly: 80% of the query's word 3-grams in one place (the harness's own near-copy rule)
    const w = n.trim().split(' ');
    const grams = []; for (let i = 0; i + 3 <= w.length; i++) grams.push(' ' + w.slice(i, i + 3).join(' ') + ' ');
    const near = (t) => t.includes(n) || (grams.length >= 4 && grams.filter((g) => t.includes(g)).length >= 0.8 * grams.length);
    for (const k of holders(c.q)) if (!inCls(k)) out.add(k);
    for (const [k, t] of allVerses) if (near(t) && !inCls(k)) out.add(k.replace('matthew-study/matthew', 'bible/matthew').replace('bible/matthew-plain', 'bible/matthew'));
    const self = proseNorm.some((t, i) => inCls(proseKeys[i]) && t.includes(n)) || allVerses.some(([k, t]) => inCls(k) && t.includes(n));
    if (!out.size) continue;
    rows.push(c.held ? { id: c.id, held: true, style: c.style, outside: out.size, targetHolds: self }
      : { id: c.id, held: false, style: c.style, q: c.q, target: c.ref || c.uk, outside: out.size, targetHolds: self, others: [...out].slice(0, 8) });
  }
  fs.writeFileSync(val('--audit'), JSON.stringify(rows, null, 1));
  console.log(`audit: ${rows.length} cases whose typed words other texts hold word for word (${rows.filter((r) => r.held).length} held out) -> ${val('--audit')}`);
  process.exit(0);
}

/** What the screen shows first: a reference card, or the engine's first hit. */
function firstOnScreen(r) {
  const p = r.parsed;
  if (p && (p.kind === 'ref-bible' || p.kind === 'named-passage')) return { card: 'bible', p };
  if (p && p.kind === 'ref-book') return { card: 'book', p };
  if (p && p.kind === 'ref-letter') return { card: 'letter', p };
  return r.results && r.results[0] ? { hit: r.results[0] } : null;
}

const cardPasses = (f, c) => {
  if (f.card === 'bible' && c.level === 'verse') {
    const p = f.p;
    const alt = (c.alt || []).map((a) => /^bible\/([^:]+):(\d+):(\d+)$/.exec(a)).filter(Boolean).map((m) => ({ bookId: m[1], chapter: +m[2], verse: +m[3] }));
    // the card's range holds the verse, or another the row takes (or either verse of a merged pair, tri); plain Matthew is Matthew on both sides
    return [c, ...alt].some((x) => bibleBook(p.bookId) === bibleBook(x.bookId) && pairHolds(p, x));
  }
  if (f.card === 'letter' && c.level === 'unit') {
    const L = (g[(g.VotSearchData.VOLUME_COLLECTIONS.find((v) => v.id === c.col) || {}).dataVar] || []).find((l) => l.id === c.unit);
    return !!L && (f.p.anyVolume || f.p.volumeId === c.col) && L.num === f.p.letterNum;
  }
  return false;
};

/** SearchScreen expandSnippetTerms: the terms a card marks and a landing cuts its excerpt by. */
function cardTerms(r) {
  const parsed = r.textQuery || r.parsed;
  if (!parsed || parsed.kind !== 'text') return [];
  const stop = g.VotSearchData.STOP_WORDS_TRIMMED;
  const isStop = (t) => { const toks = kjvEncode(t); return !!stop && toks.length > 0 && toks.every((w) => stop.has(w)); };
  const pt = r.parsedTerms || [];
  const typed = pt.some((t) => !isStop(t)) ? pt.filter((t) => !isStop(t)) : pt;
  const out = new Set([parsed.phrase, parsed.run].filter(Boolean).concat(typed));
  for (const t of pt) { const grp = g.VotSearchData.SYNONYM_MAP[String(t).toLowerCase()]; if (Array.isArray(grp)) grp.forEach((x) => out.add(x)); }
  return [...out];
}

/** use-search.js excerptAnchor + excerptLanding: does the reader land on the remembered sentence? */
function lands(hit, terms, c, section = '') {
  const doc = hit.doc;
  if (doc.kind === 'verse') return true;
  const own = terms;
  const extra = (hit.terms || []).filter((t) => own.indexOf(t) < 0);
  // A hit the meaning found names the passage it matched (use-search.js excerptAnchor: entry.placeStart).
  const placed = typeof hit.placeStart === 'number' && hit.placeStart >= 0 && hit.placeStart < doc.text.length;
  const ex = placed ? doc.text.slice(hit.placeStart, hit.placeStart + 48)
    : (own.length ? E.matchExcerpt(doc.text, own, undefined, extra) : '') || (extra.length ? E.matchExcerpt(doc.text, own.concat(extra)) : '');
  const bl = unitBlocks[unitKey(doc)] || [];
  if (!ex || !bl.length) return false;
  const { index, off } = excerptLanding(ex, bl.map((b) => b.text), own.concat(extra));
  if (index < 0) return false;
  const text = bl[index].text;
  const at = text.indexOf(c.sentence);
  if (at >= 0) return off <= at + c.sentence.length && off + ex.length >= at;
  // A reprint or near copy worded a little differently: the excerpt shares 4 running words with the sentence.
  const w = norm(ex).trim().split(' ');
  for (let i = 0; i + 4 <= w.length; i++) if (norm(c.sentence).includes(' ' + w.slice(i, i + 4).join(' ') + ' ')) return true;
  // The text a heading's section reprints: the reader lands on a passage the section holds.
  if (section) for (let i = 0; i + 4 <= w.length; i++) if (section.includes(' ' + w.slice(i, i + 4).join(' ') + ' ')) return true;
  return false;
}

/** A hunt case's scoped run (`o`: the search's corpus and scope): the class cut to the texts it shows (engine.js inScope),
    and the tier to beat recomputed (an in-scope reprint is the scope's best when its original is hidden). Null: none shown. */
function scoped(cls, o) {
  const s = o.scope || {};
  const shown = (k) => { const d = K.unitDoc[k] || matthewTwin(k).map((t) => K.unitDoc[t]).find(Boolean);
    return !d || ((!o.corpus || o.corpus === 'all' || d.corpus === o.corpus) && (!s.bookId || d.bookId === s.bookId) && (!s.volumeId || d.volumeId === s.volumeId)); };
  const members = new Set([...cls.members].filter(shown));
  if (!members.size) return null;
  const pool = [...members].filter((k) => !cls.sectioned.has(k) && !cls.near.has(k));
  return { ...cls, members, best: Math.min(...(pool.length ? pool : [...members]).map(TIER)) };
}

// ── run ──
const asks = asksOf(BASELINE), { got, about } = await askAll(cases.filter((c) => asks(c.id)), ready);
const out = got.map((r) => r[0]), times = got.flatMap((r) => r[1]), { initMs } = about, meaning = about;
/** The open rows that miss. */
const misses = out.filter((o) => !o.held && !o.pass), found = out.map((o) => ({ ...o, ok: o.pass }));
endQuick(found);

/** Case `c`, asked and judged: its row, and what each search of it took. */
async function ask(c) {
  const clsAll = classOf(c), times = [];
  /** @type {any} */ let o = null;
  let pass = true; let strict = true; let why = '';
  // every run of the case. A hunt scoped case asks its scopes (one run per mode, all must pass): its unscoped run gives
  // the ranks only, as the hunt scored it, since the scope is what picks its target.
  const modes = (HUNT && c.modes) || null;
  for (const mode of modes || [{}]) {
    const scope = Object.keys(mode).length > 0;
    const cls = scope ? scoped(clsAll, mode) : clsAll;
    if (!cls) continue;
    const ts = Date.now();
    const r = await E.search(c.q, { limit: 6000, perVolume: 400, ...mode });
    times.push(Date.now() - ts);
    const v = judge(c, r, cls, times[times.length - 1]);
    o = o || v;
    if (modes && !scope) continue;
    pass = pass && v.pass; strict = strict && v.strict;
    why = why || (v.why && v.why + (scope ? ' (' + JSON.stringify(mode) + ')' : ''));
  }
  if (!o) { o = { rank: null, next: null, ms: 0 }; pass = strict = false; why = 'no run shows the target'; }
  o = { ...o, pass, strict, why };
  return [{ id: c.id, held: !!c.held, set: c.set || 'bench', ...(LADDER ? { split: c.split, level: c.level, band: c.band, landing: o.landing || null } : {}), next: o.next, members: clsAll.members.size, recurring: clsAll.recurring, group: c.group, col: c.col, style: c.style, tier: c.tier, form: c.form, ...(HUNT ? { family: c.family, verdict: c.verdict } : {}), q: c.set === 'fresh' || ((TRI || LADDER) && c.held) ? undefined : c.q, pass: o.pass, strict: o.strict, rank: o.rank, top5: !!o.rank && o.rank <= 5, found: !!o.rank, why: o.why, ms: o.ms }, times];
}

/** One search's verdict for case `c` against its class `cls` (the pass rule of §1-4 above). */
function judge(c, r, cls, ms) {
  const res = r.results || [];
  const ranks = [];
  res.forEach((h, i) => { if (ranks.length < 1 && cls.members.has(unitKey(h.doc))) ranks.push(i + 1); });
  const rank = ranks[0] || null;
  const f = firstOnScreen(r);
  let pass = false; let strict = false; let why = '';
  /** @type {string | null} a sentence target whose first hit is in its class: 'on' the sentence, or 'off' it (the ladder's landed count) */
  let landing = null;
  if (!f) why = 'no results';
  // A NAME OF BOTH (rules.mjs, errata 2026-12-25): the passage's card, and the letter so titled the first text under it
  else if (f.card) { pass = cardPasses(f, c) || (f.card === 'bible' && f.p.kind === 'named-passage' && c.style === 'title' && rank === 1); strict = pass; if (!pass) why = 'a ' + f.card + ' card leads'; }
  else {
    const k = unitKey(f.hit.doc);
    const card = (d) => (d.title || d.ref || '') + '|' + String(d.text || '').slice(0, 80);
    const keyed = (hits) => hits.map((h) => ({ key: unitKey(h.doc), card: card(h.doc) }));
    const rest = cls.sectioned.has(k) || cls.near.has(k) ? cls.members : new Set([...cls.members].filter((x) => !cls.sectioned.has(x) && !cls.near.has(x)));
    // REPRINT (rules.mjs): among the search's first five, or the five the page shows, a side at a time
    const shown = () => reprintShown(keyed(res), rest, k, twin) || reprintShown(keyed(pageOrder(r).filter((e) => e.doc && e.doc.kind !== 'passage')), rest, k, twin);
    const twin = (a, b) => matthewTwin(a).includes(b);
    // NAMED COLLECTION (rules.mjs, errata 2026-10-18): the target's own unit leads a query naming its collection
    const own = matthewTwin(c.uk).includes(k) || k === c.uk;
    const named = own && namesCollection(norm(c.q), norm([((unitBlocks[c.uk] || [])[0] || {}).title, c.title, c.sentence].filter(Boolean).join(' ')), c.uk.slice(0, c.uk.indexOf('/')));
    // a hunt or ladder case's alt: texts as right as the target (its family's NOTES.md, the ladder README say why); one leading passes
    if ((HUNT || LADDER) && (c.alt || []).some((a) => a === k || matthewTwin(a).includes(k))) pass = true;
    else if (!cls.members.has(k)) why = 'first hit is not the target (' + (f.hit.doc.ref || k) + ')';
    else if (!cls.recurring && !named && TIER(k) > cls.best) why = 'a reprint leads the original (' + (f.hit.doc.ref || k) + ')';
    // A heading's own text has no heading line: the heading is its title, on the card and atop the page (sr11, t405).
    else if (c.level === 'sentence' && (landing = cls.titled.has(k) || lands(f.hit, cardTerms(r), c, cls.sectioned.get(k)) ? 'on' : 'off') === 'off') why = 'lands off the sentence';
    else if (!cls.recurring && !named && !shown()) why = 'its reprint is not in the Best Matches';
    else { pass = true; strict = matthewTwin(c.uk).includes(k) || k === c.uk || (!!c.uk2 && (matthewTwin(c.uk2).includes(k) || k === c.uk2)); }
  }
  // the rank of the class's next text after the first hit (its reprint, when the original leads)
  const next = f && f.hit ? (res.findIndex((h, i) => i > 0 && cls.members.has(unitKey(h.doc)) && !matthewTwin(unitKey(h.doc)).includes(unitKey(f.hit.doc))) + 1) || null : null;
  return { pass, strict, rank, why, next, landing, ms };
}

// ── report ──
const sum = (rows) => ({ n: rows.length, pass: rows.filter((o) => o.pass).length, strict: rows.filter((o) => o.strict).length, top5: rows.filter((o) => o.top5).length, found: rows.filter((o) => o.found).length });
const by = (rows, k) => Object.fromEntries([...new Set(rows.map((o) => o[k]))].sort().map((v) => [v, sum(rows.filter((o) => o[k] === v))]));
const bench = out.filter((o) => o.set !== 'fresh' && o.set !== 'unsealed');
const fresh = out.filter((o) => o.set === 'fresh');
const unsealed = out.filter((o) => o.set === 'unsealed');
const all = sum(bench);
const sorted = times.slice().sort((a, b) => a - b);
const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
const fmt = (s) => `${s.pass}/${s.n} pass  (strict ${s.strict}, top5 ${s.top5}, found ${s.found})`;
if (LADDER) await ladderRun();
if (TRI) triReport();
if (HUNT) huntReport();
console.log(`search-bench: ${fmt(all)}`);
console.log(`  open ${fmt(sum(bench.filter((o) => !o.held)))}`);
console.log(`  held ${fmt(sum(bench.filter((o) => o.held)))}`);
if (fresh.length) console.log(`  fresh ${fmt(sum(fresh))}  (sealed, another writer)`);
if (unsealed.length) console.log(`  unsealed ${fmt(sum(unsealed))}  (open since 2026-10-22: the panel's failing sealed cases, scored apart)`);
console.log(`  meaning model: ${meaning.status}${meaning.failure ? ' (' + meaning.failure + ')' : ''}`);
console.log(`  init ${initMs} ms, query median ${pct(0.5)} ms, p95 ${pct(0.95)} ms, max ${sorted[sorted.length - 1]} ms, total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const table = (title, o) => { console.log(title); for (const [k, s] of Object.entries(o)) console.log('  ' + k.padEnd(16) + String(s.pass).padStart(4) + ' /' + String(s.n).padStart(4) + '   top5 ' + String(s.top5).padStart(3) + '  found ' + String(s.found).padStart(3)); };
table('by style', by(bench, 'style'));
table('by collection', by(bench, 'group'));
if (!flag('--quiet')) {
  console.log('failures (open cases only; unsealed marked):');
  for (const o of out.filter((x) => !x.pass && !x.held)) console.log(`  ${o.id}${o.set === 'unsealed' ? ' (unsealed)' : ''} [${o.style}/${o.col}] ${JSON.stringify(o.q)} -> ${o.why}${o.rank ? ' (target at #' + o.rank + ')' : ' (not found)'}`);
}
if (val('--json')) fs.writeFileSync(val('--json'), JSON.stringify(out, null, 1));

const score = { pass: all.pass, strict: all.strict, top5: all.top5, found: all.found, style: Object.fromEntries(Object.entries(by(bench, 'style')).map(([k, s]) => [k, s.pass])), group: Object.fromEntries(Object.entries(by(bench, 'group')).map(([k, s]) => [k, s.pass])), ...(fresh.length ? { fresh: sum(fresh).pass } : {}), ...(unsealed.length ? { unsealed: sum(unsealed).pass } : {}) };
if (flag('--record')) { fs.writeFileSync(BASELINE, floorOf(score, misses, BASELINE, found)); console.log('recorded the floor:', BASELINE); process.exit(0); }
if (!out.length) { console.error('NOTHING-CHECKED'); process.exit(1); }
if (fs.existsSync(BASELINE)) {
  const floor = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  const drops = [];
  if (score.pass < floor.pass) drops.push(`pass ${score.pass} < floor ${floor.pass}`);
  if (floor.fresh != null && fresh.length && score.fresh < floor.fresh) drops.push(`fresh ${score.fresh} < floor ${floor.fresh}`);
  if (floor.unsealed != null && unsealed.length && score.unsealed < floor.unsealed) drops.push(`unsealed ${score.unsealed} < floor ${floor.unsealed}`);
  for (const sec of ['style', 'group']) for (const [k, n] of Object.entries(floor[sec] || {})) if ((score[sec][k] || 0) < n) drops.push(`${sec} ${k} ${score[sec][k] || 0} < ${n}`);
  if (drops.length) { sayNew(floor, misses); console.error('search-bench FAILED: ' + drops.join('; ')); process.exit(1); }
  console.log(`floor held (pass ${floor.pass})${score.pass > floor.pass ? `; raised by ${score.pass - floor.pass}: run with --record to keep it` : ''}`);
}

/** The tri report (PLAN 1.6): open, held and fresh on one line, then style x tier, style x collection group, the
    open failures by id and form, and (--show-sealed-ids only) the sealed failures by id. Floors in tri/baseline.json. */
function triReport() {
  const TIERS = ['easy', 'medium', 'hard'];
  const open = out.filter((o) => !o.held && o.set !== 'unsealed');
  const held = out.filter((o) => o.held && o.set !== 'fresh');
  const sealedFresh = out.filter((o) => o.set === 'fresh');
  const unsealedT = out.filter((o) => o.set === 'unsealed');
  const so = sum(open); const sh = sum(held); const sf = sum(sealedFresh); const su = sum(unsealedT);
  console.log(`tri open ${so.pass}/${so.n} (strict ${so.strict}, top5 ${so.top5}, found ${so.found}) · held ${sh.pass}/${sh.n} · fresh ${sealedFresh.length ? sf.pass + '/' + sf.n : '-'}${unsealedT.length ? ` · unsealed ${su.pass}/${su.n}` : ''} · median ${pct(0.5)}/p95 ${pct(0.95)} ms`);
  console.log(`  meaning model: ${meaning.status}${meaning.failure ? ' (' + meaning.failure + ')' : ''}; init ${initMs} ms, max ${sorted[sorted.length - 1]} ms, total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const styles = [...new Set(out.map((o) => o.style))].sort();
  const cell = (rows) => { const s = sum(rows); return s.n ? `${s.pass}/${s.n}` : '-'; };
  const row = (label, o, h, f) => { const s = sum(o); console.log('  ' + label.padEnd(22) + `${s.pass}/${s.n}`.padStart(8) + String(s.strict).padStart(8) + String(s.top5).padStart(6) + String(s.found).padStart(7) + cell(h).padStart(9) + cell(f).padStart(8)); };
  const head = (t) => console.log(t.padEnd(24) + 'open'.padStart(8) + 'strict'.padStart(8) + 'top5'.padStart(6) + 'found'.padStart(7) + 'held'.padStart(9) + 'fresh'.padStart(8));
  head('by style x tier');
  for (const st of styles) for (const t of TIERS) { const f = (o) => o.style === st && o.tier === t; row(st + '/' + t, open.filter(f), held.filter(f), sealedFresh.filter(f)); }
  head('by style x group');
  for (const st of styles) for (const gr of [...new Set(out.filter((o) => o.style === st).map((o) => o.group))].sort()) { const f = (o) => o.style === st && o.group === gr; row(st + '/' + gr, open.filter(f), held.filter(f), sealedFresh.filter(f)); }
  // sanity (PLAN 1.7 step 6): does the pass rate fall from easy to hard? Printed, never used to re-tier.
  const rate = (st, t) => { const s = sum(open.filter((o) => o.style === st && o.tier === t)); return s.n ? Math.round((100 * s.pass) / s.n) : null; };
  console.log('sanity (open pass %, easy/medium/hard): ' + styles.map((st) => { const r = TIERS.map((t) => rate(st, t)); return `${st} ${r.map((x) => (x == null ? '-' : x)).join('/')}${r[0] >= r[1] && r[1] >= r[2] ? '' : ' (not falling)'}`; }).join('; '));
  if (!flag('--quiet')) {
    console.log('failures (open cases only):');
    for (const o of open.filter((x) => !x.pass)) console.log(`  ${o.id} [${o.style}/${o.tier}/${o.form}/${o.col}] ${JSON.stringify(o.q)} -> ${o.why}${o.rank ? ' (target at #' + o.rank + ')' : ' (not found)'}`);
    // the unsealed cases are open: their failures print by query too, apart from the open 600's
    if (unsealedT.length) console.log(`unsealed failures (open since 2026-10-22; ${su.n - su.pass} of ${su.n}):`);
    for (const o of unsealedT.filter((x) => !x.pass)) console.log(`  ${o.id} [${o.style}/${o.tier}/${o.form}/${o.col}] ${JSON.stringify(o.q)} -> ${o.why}${o.rank ? ' (target at #' + o.rank + ')' : ' (not found)'}`);
    const ids = (rows) => rows.filter((x) => !x.pass).map((x) => x.id).sort().join(' ') || '-';
    // the sealed ids only on request (search200 fix2): a builder reading this report never sees which unseen cases fail
    if (flag('--show-sealed-ids')) console.log('sealed failures (ids only): held ' + ids(held) + '; fresh ' + ids(sealedFresh));
  }
  if (val('--json')) fs.writeFileSync(val('--json'), JSON.stringify(out, null, 1));
  const styleTier = {};
  for (const st of styles) for (const t of TIERS) { const s = sum(open.filter((o) => o.style === st && o.tier === t)); if (s.n) styleTier[st + '/' + t] = s.pass; }
  const score = { open: so.pass, strict: so.strict, top5: so.top5, found: so.found, held: sh.pass, ...(sealedFresh.length ? { fresh: sf.pass } : {}), ...(unsealedT.length ? { unsealed: su.pass } : {}), styleTier };
  if (flag('--record')) { fs.writeFileSync(BASELINE, floorOf(score, misses, BASELINE, found)); console.log('recorded the tri floor:', BASELINE); process.exit(0); }
  if (!out.length) { console.error('NOTHING-CHECKED'); process.exit(1); }
  if (fs.existsSync(BASELINE)) {
    const floor = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
    const drops = [];
    for (const k of ['open', 'held']) if (floor[k] != null && score[k] < floor[k]) drops.push(`${k} ${score[k]} < floor ${floor[k]}`);
    if (floor.fresh != null && sealedFresh.length && score.fresh < floor.fresh) drops.push(`fresh ${score.fresh} < floor ${floor.fresh}`);
    if (floor.unsealed != null && unsealedT.length && score.unsealed < floor.unsealed) drops.push(`unsealed ${score.unsealed} < floor ${floor.unsealed}`);
    for (const [k, n] of Object.entries(floor.styleTier || {})) if ((score.styleTier[k] || 0) < n) drops.push(`${k} ${score.styleTier[k] || 0} < ${n}`);
    if (drops.length) { sayNew(floor, misses); console.error('search-bench tri FAILED: ' + drops.join('; ')); process.exit(1); }
    console.log(`tri floor held (open ${floor.open}, held ${floor.held}${floor.fresh != null ? ', fresh ' + floor.fresh : ''})${score.open > floor.open ? `; open raised by ${score.open - floor.open}: run with --record to keep it` : ''}`);
  }
  process.exit(0);
}

/** The hunt report (search200 fix1): every case open; by family, with how many of the judges' confirmed and disputed
    faults and of the hunt's own passes pass now; the failures by id. Floors in hunt/baseline.json: the pass count and
    each family's. */
function huntReport() {
  const s = sum(out);
  console.log(`hunt ${s.pass}/${s.n} (strict ${s.strict}, top5 ${s.top5}, found ${s.found}) · median ${pct(0.5)}/p95 ${pct(0.95)} ms`);
  console.log(`  meaning model: ${meaning.status}${meaning.failure ? ' (' + meaning.failure + ')' : ''}; init ${initMs} ms, max ${sorted[sorted.length - 1]} ms, total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const cell = (rows) => { const t = sum(rows); return t.n ? `${t.pass}/${t.n}` : '-'; };
  const row = (label, rows) => { const t = sum(rows); console.log('  ' + label.padEnd(14) + `${t.pass}/${t.n}`.padStart(9) + String(t.strict).padStart(8) + String(t.top5).padStart(6) + String(t.found).padStart(7) +
    ['confirmed', 'disputed', 'pass'].map((v) => cell(rows.filter((o) => o.verdict === v)).padStart(11)).join('')); };
  console.log('by family'.padEnd(16) + 'pass'.padStart(9) + 'strict'.padStart(8) + 'top5'.padStart(6) + 'found'.padStart(7) + 'confirmed'.padStart(11) + 'disputed'.padStart(11) + 'hunt pass'.padStart(11));
  const fams = [...new Set(out.map((o) => o.family))].sort();
  for (const fm of fams) row(fm, out.filter((o) => o.family === fm));
  row('all', out);
  if (!flag('--quiet')) {
    console.log('failures:');
    for (const o of out.filter((x) => !x.pass)) console.log(`  ${o.id} [${o.family}/${o.verdict}/${o.style}/${o.col}] ${JSON.stringify(o.q)} -> ${o.why}${o.rank ? ' (target at #' + o.rank + ')' : ' (not found)'}`);
  }
  if (val('--json')) fs.writeFileSync(val('--json'), JSON.stringify(out, null, 1));
  const score = { pass: s.pass, strict: s.strict, top5: s.top5, found: s.found, family: Object.fromEntries(fams.map((fm) => [fm, sum(out.filter((o) => o.family === fm)).pass])) };
  if (flag('--record')) { fs.writeFileSync(BASELINE, floorOf(score, misses, BASELINE, found)); console.log('recorded the hunt floor:', BASELINE); process.exit(0); }
  if (!out.length) { console.error('NOTHING-CHECKED'); process.exit(1); }
  if (fs.existsSync(BASELINE)) {
    const floor = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
    const drops = [];
    if (score.pass < floor.pass) drops.push(`pass ${score.pass} < floor ${floor.pass}`);
    for (const [k, n] of Object.entries(floor.family || {})) if ((score.family[k] || 0) < n) drops.push(`${k} ${score.family[k] || 0} < ${n}`);
    if (drops.length) { sayNew(floor, misses); console.error('search-bench hunt FAILED: ' + drops.join('; ')); process.exit(1); }
    console.log(`hunt floor held (pass ${floor.pass})${score.pass > floor.pass ? `; raised by ${score.pass - floor.pass}: run with --record to keep it` : ''}`);
  }
  process.exit(0);
}

/** The ladder report (search200 W1): ladder/report.mjs turns the rows into the tables; sealed rows are counts only and
    lose their query in --json. Floor in ladder/baseline.json (none when SEARCH_BENCH_CASES names another file). */
async function ladderRun() {
  const { ladderReport, ladderScore, floorDrops, formatReport, publicRow } = await import('./search-bench/ladder/report.mjs');
  const rep = ladderReport(out);
  const failures = flag('--quiet') ? [] : out.filter((o) => !o.held && !o.pass);
  for (const line of formatReport(rep, { failures })) console.log(line);
  console.log(`  meaning model: ${meaning.status}${meaning.failure ? ' (' + meaning.failure + ')' : ''}; init ${initMs} ms, query median ${pct(0.5)} ms, p95 ${pct(0.95)} ms, max ${sorted[sorted.length - 1]} ms, total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (val('--json')) fs.writeFileSync(val('--json'), JSON.stringify(out.map(publicRow), null, 1));
  const score = ladderScore(rep);
  if (!out.length) { console.error('NOTHING-CHECKED'); process.exit(1); }
  if (!BASELINE) { console.log('ladder floor not compared: SEARCH_BENCH_CASES names a file other than search-bench/ladder/cases.json'); process.exit(0); }
  if (flag('--record')) { fs.writeFileSync(BASELINE, floorOf(score, misses)); console.log('recorded the ladder floor:', BASELINE); process.exit(0); }
  if (fs.existsSync(BASELINE)) {
    const floor = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
    const drops = floorDrops(score, floor);
    if (drops.length) { sayNew(floor, misses); console.error('search-bench ladder FAILED: ' + drops.join('; ')); process.exit(1); }
    console.log(`ladder floor held (open ${floor.open}, held ${floor.held})${score.open > floor.open ? `; open raised by ${score.open - floor.open}: run with --record to keep it` : ''}`);
  }
  process.exit(0);
}
