/* The bench of LINES FROM ANY BIBLE (2026-12-31): is a verse found by the words of a Bible the reader is not reading?
   ─────────────────────────────────────────────────────────────────
   Corbin (2026-12-31): "Searches should also sprawl across all translations ... if there's a word for word match for a
   different translation, that's okay and expected". wordings.json holds 400 lines as people type them: 200 as the NIV, NLT,
   ESV, NASB, CSB, NRSV and the Message have them, written from memory, 180 from the app's own Bibles where they part from the
   NKJV and the KJV, 20 from the Reina-Valera; one in five has a slip in it. Whoever wrote them never saw the search. Half are
   HELD: counted, never printed, never read; tuning reads the others.

   Asked by a reader of the NKJV and by one of the BSB. A row's score is where its verse stands on the page (page-order.js).

     node tools/search-bench/wordings.mjs                 run and print (SEARCH_WORDINGS=off: without the other Bibles)
     node tools/search-bench/wordings.mjs --own bsb       one reader
     node tools/search-bench/wordings.mjs --misses        the open lines whose verse is not first
     node tools/search-bench/wordings.mjs --json out.json   every open row's place (held rows: id and place only)
     node tools/search-bench/wordings.mjs --compare a.json b.json   what moved between two runs
     node tools/search-bench/wordings.mjs --record        write the floor (wordings-floor.json)
   Exit 1 when a count falls below its floor.
   ─────────────────────────────────────────────────────────────────── */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), FLOOR = path.join(HERE, 'wordings-floor.json');
const argv = process.argv.slice(2), val = (/** @type {string} */ f) => { const i = argv.indexOf(f); return i < 0 ? '' : argv[i + 1]; };
const read = (/** @type {string} */ f) => JSON.parse(fs.readFileSync(f, 'utf8'));

if (argv.includes('--compare')) {
  const [a, b] = argv.slice(argv.indexOf('--compare') + 1).map(read);
  for (const own of Object.keys(b)) {
    const was = new Map(a[own].map((/** @type {any} */ r) => [r.id, r])), n = { better: 0, worse: 0 };
    for (const r of b[own]) {
      const w = was.get(r.id);
      if (!w || w.at === r.at) continue;
      n[(r.at || 99) < (w.at || 99) ? 'better' : 'worse']++;
      if (r.q) console.log(`${own} ${r.id} ${w.at || '-'} -> ${r.at || '-'} [${r.from}] "${r.q}" ${r.ref}  first: ${r.first}`);
    }
    console.log(`${own}: ${n.better} better, ${n.worse} worse (held rows counted, not named)`);
  }
  process.exit(0);
}

const C = await import('./corpus.mjs'), { askAll, asksOf, endQuick, floorOf, sayNew } = await import('./parts.mjs'), asks = asksOf(FLOOR);
const { pageOrder } = await import(pathToFileURL(path.join(C.ASSETS, 'src/search/page-order.js')).href);
const rows = read(path.join(HERE, 'wordings.json')), readers = val('--own') ? [val('--own')] : ['nkjv', 'bsb'];
/** What asking takes: the engine, in the Bible of the reader who asks. */
async function ready() {
  C.loadCorpus();
  C.bsbVerses();
  C.spanishBible();
  const { E } = await C.engine();
  const placeOf = (/** @type {string} */ ref) => { const p = E.parse(ref, {}); return [p.bookId, p.chapter, p.verseStart].join(':').replace('matthew-plain', 'matthew'); };
  let reads = '';
  return { ask: async (/** @type {any} */ { own, r }) => {
    if (own !== reads) await E.init({ translation: (reads = own) });
    const want = new Set(r.ref.map(placeOf)), t = performance.now(), a = await E.search(r.q, { translation: own, limit: 6000, perVolume: 400, allWords: true }), ms = performance.now() - t;
    const page = pageOrder(a).slice(0, 60), is = (/** @type {any} */ e) => {
      const d = e.doc, c = e.card;
      return want.has((c ? [c.bookId, c.chapter, c.verseStart] : [d.bookId, d.chapterNum, d.verseNum]).join(':').replace('matthew-plain', 'matthew'));
    };
    const at = page.findIndex(is) + 1, hit = page[at - 1], first = page[0];
    const name = (/** @type {any} */ e) => (e ? (e.doc ? e.doc.ref || e.doc.title : 'a card') + (e.wording ? ' in the ' + e.wording : '') : 'nothing');
    return { own, ms, row: { id: r.id, at, held: r.held, ...(r.held ? {} : { q: r.q, ref: r.ref.join(', '), from: r.from, in: (hit && hit.wording) || '', first: name(first) }) } };
  } };
}
const { got } = await askAll(readers.flatMap((own) => rows.filter((/** @type {any} */ r) => asks(own + ':' + r.id)).map((/** @type {any} */ r) => ({ own, r }))), ready);
/** Each line, by reader, right when its verse is first. */
const found = got.map(({ own, row: r }) => ({ id: own + ':' + r.id, ok: r.at === 1, held: r.held, q: r.q, why: `wants ${r.ref}, has ${r.first}` })), misses = found.filter((r) => !r.held && !r.ok);
endQuick(found);
/** @type {Record<string, any>} */ const out = {}, sums = /** @type {Record<string, Record<string, number>>} */ ({});
for (const own of readers) {
  out[own] = got.filter((x) => x.own === own).map((x) => x.row);
  const ms = got.filter((x) => x.own === own).map((x) => x.ms);
  for (const half of ['open', 'held']) {
    for (const [kind, of] of /** @type {const} */ ([['', (/** @type {any} */ r) => r.from !== 'RVR'], [' Spanish', (/** @type {any} */ r) => r.from === 'RVR']])) {
      const ids = new Set(rows.filter((/** @type {any} */ r) => r.held === (half === 'held') && of(r)).map((/** @type {any} */ r) => r.id)), mine = out[own].filter((/** @type {any} */ r) => ids.has(r.id));
      const n = (/** @type {number} */ k) => mine.filter((/** @type {any} */ r) => r.at && r.at <= k).length;
      sums[`${own} ${half}${kind}`] = { first: n(1), three: n(3), five: n(5), of: mine.length };
      console.log(`${own} ${half}${kind}: first ${n(1)}, among three ${n(3)}, among five ${n(5)}, on the page ${n(60)}, of ${mine.length}`);
    }
  }
  ms.sort((a, b) => a - b);
  console.log(`${own}: a search ${ms[ms.length >> 1].toFixed(0)} ms in the middle, ${ms[Math.floor(ms.length * 0.95)].toFixed(0)} at 95 %`);
  if (argv.includes('--misses')) for (const r of out[own]) if (r.q && r.at !== 1) console.log(`  ${r.id} at ${r.at || '-'} [${r.from}] "${r.q}" ${r.ref}  first: ${r.first}`);
}
if (val('--json')) fs.writeFileSync(val('--json'), JSON.stringify(out));
if (argv.includes('--record')) fs.writeFileSync(FLOOR, floorOf(sums, misses, FLOOR, found));
else if (fs.existsSync(FLOOR)) {
  const floor = read(FLOOR), low = Object.keys(sums).flatMap((k) => ['first', 'three', 'five'].filter((x) => floor[k] && sums[k][x] < floor[k][x]).map((x) => `${k} ${x} ${sums[k][x]} < ${floor[k][x]}`));
  if (low.length) sayNew(floor, misses);
  console.log(low.length ? 'wordings FAILED: ' + low.join('; ') : 'floor held');
  process.exit(low.length ? 1 : 0);
}
process.exit(0);
