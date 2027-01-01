/* The bench of REAL SEARCHES (2026-12-23): does a reader find again what they have read?
   ─────────────────────────────────────────────────────────────────
   Corbin (2026-12-23): "most people are using search to find actual content they've seen before, not necessarily querying
   it as if it were a place to ask open ended questions." The five other benches ask for one text by a line of it, most of
   them six words or more; of their 3,772 searches 25 are a single word. Here a search is what a hand types on a phone.

   refind.json  219 texts, each asked for three ways by a writer who read it and never saw the engine: s the shortest
                first try, g what it was about, w a bit of its wording half remembered. 40 % of the texts are HELD: they
                are counted and never printed (tuning reads the open ones).
   asked.json   the recon's own lists, all open: topics, stories, questions, letters by title, lines, typos, a side named
                in the words, a topic asked in a sentence (frames), everyday words, the most read verses by one word, and topics whose
                verses everyone knows (known).

   A row is right when the text looked for is on the page, and WHERE it is is the score: the first thing shown, among the
   first three, the first five (what a reader sees without scrolling), the first ten. The page is the app's own order
   (src/search/page-order.js): the cards, then the results as the screen lists them.

     node tools/search-bench/real.mjs                    run and print
     node tools/search-bench/real.mjs --json out.json    also write every open row (held rows: id and place only)
     node tools/search-bench/real.mjs --only refind      one part (refind, asked)
     node tools/search-bench/real.mjs --record           write the floor (real/baseline.json)
     node tools/search-bench/real.mjs --seen             the refind searches again, by a reader who has opened a twentieth, a fifth
                                                         or half of all the texts, the one looked for among them or not (seen.js)
     node tools/search-bench/real.mjs --compare a.json b.json   what moved between two runs
   Exit 1 when a part falls below its floor.
   ─────────────────────────────────────────────────────────────────── */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const val = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };
const BASELINE = path.join(HERE, 'real/baseline.json');

if (flag('--compare')) { compare(val('--compare'), argv[argv.indexOf('--compare') + 2]); process.exit(0); }

const { docs: buildDocs, blocks: buildBlocks, engine, kjvVerses, unitKey, ASSETS } = await import('./corpus.mjs');
const { makeClasses } = await import('./classes.mjs');
const { askAll, asksOf, endQuick, floorOf, sayNew } = await import('./parts.mjs'), asks = asksOf(BASELINE);
const REFIND = JSON.parse(fs.readFileSync(path.join(HERE, 'real/refind.json'), 'utf8')).cases;
const ASKED = JSON.parse(fs.readFileSync(path.join(HERE, 'real/asked.json'), 'utf8'));
/** @type {any} */ let E, K;
/** What asking takes: the engine, and the texts' equivalence classes. */
async function ready() {
  const started = await engine();
  E = started.E;
  K = makeClasses({ D: await buildDocs('nkjv'), B: await buildBlocks(), KJV: kjvVerses() });
  return { ask: async (job) => { times.length = 0; return { rows: await job(), ms: [...times] }; }, about: { initMs: started.initMs, status: started.meaning.status } };
}
// the page's own order: the app's, once it has one (page-order.js); else the cards, then the results as they come
const orderFile = path.join(ASSETS, 'src/search/page-order.js');
const { pageOrder } = fs.existsSync(orderFile) ? await import(pathToFileURL(orderFile).href) : { pageOrder: null };
const only = val('--only');
const OPT = { limit: 6000, perVolume: 400 };
const plainBook = (b) => (b === 'matthew-plain' ? 'matthew' : b);

/** What the page shows for a search, in order: { card } or { doc }. */
const times = [];
async function shown(q, o = {}) {
  const t = performance.now();
  const r = await E.search(q, { ...OPT, ...o });
  times.push(performance.now() - t);
  if (pageOrder) return pageOrder(r, { corpus: o.corpus || 'all' });
  const p = r.parsed;
  const cards = p && /^(ref-bible|named-passage|ref-book|ref-letter|command)$/.test(p.kind) ? [{ card: p }] : [];
  return cards.concat((r.results || []).map((e) => ({ doc: e.doc })));
}
const refs = new Map();
/** "Mark 6:30-44" as { bookId, ch, v, ve } (the engine's own reader). */
function ref(s) {
  if (refs.has(s)) return refs.get(s);
  const p = E.parse(s);
  const x = p && p.kind === 'ref-bible' ? { bookId: plainBook(p.bookId), ch: p.chapter, v: p.verseStart || 1, ve: p.verseEnd || p.verseStart || 999 } : null;
  refs.set(s, x);
  return x;
}
const inRange = (x, bookId, ch, v, ve, slack) => !!x && x.bookId === plainBook(bookId) && x.ch === ch && v <= x.ve + slack && ve >= x.v - slack;
/** Is this the text looked for? */
function isIt(item, want) {
  if (item.card) {
    const p = item.card;
    if (want.members) return p.kind === 'ref-letter' && p.volumeId && p.letterNum != null && want.members.some((k) => { const d = K.unitDoc[k]; return d && d.volumeId === p.volumeId && d.letterNum === p.letterNum; });
    if (!p.bookId || !p.chapter) return false;
    return want.places.some((x) => inRange(x, p.bookId, p.chapter, p.verseStart || 1, p.verseEnd || p.verseStart || 999, 0));
  }
  const d = item.doc;
  if (want.members) return want.members.includes(unitKey(d));
  // a story found whole answers a search for the story, never one for a verse in it
  if (d.kind === 'passage') return want.slack > 0 && want.places.some((x) => d.chapterNum <= x.ch && d.chapterEnd >= x.ch && inRange(x, d.bookId, x.ch, d.chapterNum < x.ch ? 1 : d.verseNum, d.chapterEnd > x.ch ? 999 : d.verseEnd, 0));
  return d.kind === 'verse' && want.places.some((x) => inRange(x, d.bookId, d.chapterNum, d.verseNum, d.verseNum, want.slack));
}
/** The verses a passage holds, named as verses ("genesis 22:3"): a story list's pattern may name any of them. */
const versesIn = (d) => { const b = globalThis.BOOKS[d.bookId]; const out = []; for (const c of b.chapters) for (const s of c.sections || []) for (const v of s.verses || []) if ((c.num > d.chapterNum || (c.num === d.chapterNum && v.n >= d.verseNum)) && (c.num < d.chapterEnd || (c.num === d.chapterEnd && v.n <= d.verseEnd))) out.push(plainBook(d.bookId) + ' ' + c.num + ':' + v.n); return out; };
const placeOf = (items, want) => { const i = items.findIndex((it) => isIt(it, want)); return i < 0 ? null : i + 1; };
const nameOf = (it) => (it.card ? 'card:' + (it.card.label || it.card.bookTitle || '') + ' ' + (it.card.chapter || '') : it.doc.kind === 'verse' ? it.doc.bookId + ' ' + it.doc.chapterNum + ':' + it.doc.verseNum : it.doc.kind === 'passage' ? 'story: ' + it.doc.ref + ' (' + it.doc.heading + ')' : it.doc.volumeId + ' ' + (it.doc.letterNum != null ? 'L' + it.doc.letterNum + ' ' : '') + '"' + it.doc.title + '"');

/** The text a refind case looks for. */
const wanted = (c) => (c.uk ? { members: [...K.classOf({ level: 'unit', uk: c.uk, title: c.title, style: 'unitgist' }).members] }
  : { places: [{ bookId: plainBook(c.bookId), ch: c.ch, v: c.v, ve: c.ve || c.v }, ...(c.also || []).map(ref).filter(Boolean)], slack: c.kind === 'story' ? 1 : 0 });

if (flag('--seen')) {
  await ready();
  const { liftSeen, seenTexts } = await import(pathToFileURL(path.join(ASSETS, 'src/search/seen.js')).href);
  const keyOf = (d) => (d.kind === 'verse' || d.kind === 'passage' ? 'ch:' + plainBook(d.bookId) + ':' + d.chapterNum : (d.kind === 'bible-study' ? 'st:' + d.studyChapterId : 'lt:' + d.letterId));
  const D = await buildDocs('nkjv');
  const texts = [...new Set(D.map(keyOf))];
  const asks = [];
  for (const c of REFIND) {
    const want = wanted(c);
    const it = D.find((d) => isIt({ doc: d }, want));
    for (const way of ['s', 'g', 'w']) asks.push({ want, own: it && keyOf(it), r: await E.search(c[way], OPT) });
  }
  const at = (list, n) => String(list.filter((p) => p && p <= n).length).padStart(8);
  console.log('refind, ' + asks.length + ' searches'.padEnd(26) + '   first   top 3   top 5');
  const tell = (label, seenOf) => { const list = asks.map((a) => placeOf(pageOrder({ ...a.r, results: liftSeen(a.r.results || [], seenOf(a)) }), a.want)); console.log('  ' + label.padEnd(34) + at(list, 1) + at(list, 3) + at(list, 5)); };
  tell('nothing opened', () => null);
  for (const share of [0.05, 0.2, 0.5]) for (const own of [true, false]) {
    let seed = 9;   // the same readers each run
    const chance = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    tell(share * 100 + ' % opened, it ' + (own ? 'among them' : 'not'), (a) => seenTexts({ history: texts.filter((k) => (k === a.own ? own : chance() < share)).map((key) => ({ key })) }));
  }
  process.exit(0);
}

/** The searches, in parts that do not depend on each other: each gives its rows. @type {Array<() => Promise<any[]>>} */
const parts = [];
if (!only || only === 'refind') {
  for (const c of REFIND) parts.push(async () => {
    const want = wanted(c), rows = [];
    for (const way of ['s', 'g', 'w']) {
      if (!asks(c.id + way)) continue;
      const items = await shown(c[way]);
      rows.push({ part: 'refind', id: c.id + way, kind: c.kind, way, held: c.held, place: placeOf(items, want), ...(c.held ? {} : { q: c[way], want: c.title || c.ref, top: items.slice(0, 5).map(nameOf) }) });
    }
    return rows;
  });
}
if (!only || only === 'asked') {
  for (const kind of ['topic', 'story', 'question', 'letter', 'verse', 'typo', 'side']) for (const [i, x] of ASKED[kind].entries()) parts.push(async () => {
    if (!asks(kind + i)) return [];
    const re = new RegExp(x.e, 'i');
    const items = await shown(x.q);
    // a card opens the place it names: the pattern reads it as "luke 15"
    const at = items.findIndex((it) => re.test(it.card ? plainBook(it.card.bookId || '') + ' ' + (it.card.chapter || '') + (it.card.verseStart ? ':' + it.card.verseStart : '') + ' ' + (it.card.label || '') : it.doc.kind !== 'passage' ? nameOf(it) : kind === 'story' || kind === 'typo' ? versesIn(it.doc).find((n) => re.test(n)) || '' : ''));
    return [{ part: 'asked', id: kind + i, kind, place: at < 0 ? null : at + 1, q: x.q, want: x.e, top: items.slice(0, 5).map(nameOf) }];
  });
  for (const [i, x] of ASKED.frames.topics.entries()) {
    for (const corpus of ['all', 'scriptures']) parts.push(async () => {
      const id = (/** @type {string} */ f) => 'frame' + i + corpus[0] + ASKED.frames.forms.indexOf(f), forms = ASKED.frames.forms.filter((/** @type {string} */ f) => asks(id(f)));
      if (!forms.length) return [];
      const rows = [], items = await shown(x, { corpus }), word = items[0], letters = items.find((it) => it.doc && it.doc.kind !== 'verse' && it.doc.kind !== 'passage') || word;
      for (const f of forms) {
        const bare = /^letters /.test(f) ? letters : word;   // ("letters about X" asks for letters, whatever verse the word alone finds)
        const got = await shown(f.replace('X', x), { corpus });
        const at = bare ? got.findIndex((it) => nameOf(it) === nameOf(bare)) : -1;
        rows.push({ part: 'asked', id: id(f), kind: corpus === 'all' ? 'frame' : 'frame-bible', form: f, place: at < 0 ? null : at + 1, q: f.replace('X', x), want: bare ? nameOf(bare) : '', top: got.slice(0, 5).map(nameOf) });
      }
      return rows;
    });
  }
  for (const [i, x] of ASKED.famous.entries()) if (asks('famous' + i)) parts.push(async () => {
    const famous = ASKED.famousVerses.map(ref).filter(Boolean), items = await shown(x, { corpus: 'scriptures' });
    const at = items.findIndex((it) => isIt(it, { places: famous, slack: 0 }));
    return [{ part: 'asked', id: 'famous' + i, kind: 'famous', place: at < 0 ? null : at + 1, q: x, want: 'one of the most read verses', top: items.slice(0, 5).map(nameOf) }];
  });
  for (const [i, x] of ASKED.known.entries()) if (asks('known' + i)) parts.push(async () => {
    const items = await shown(x.q, { corpus: 'scriptures' });
    const places = x.v.map(ref).filter(Boolean);
    if (places.length !== x.v.length) throw new Error('known ' + x.q + ': a reference the parser does not read');
    const at = items.findIndex((it) => isIt(it, { places, slack: 0 }));
    return [{ part: 'asked', id: 'known' + i, kind: 'known', place: at < 0 ? null : at + 1, in5: items.slice(0, 5).filter((it) => isIt(it, { places, slack: 0 })).length, q: x.q, want: x.v.join('; '), top: items.slice(0, 5).map(nameOf) }];
  });
  for (const [i, x] of ASKED.everyday.entries()) if (asks('everyday' + i)) parts.push(async () => {
    const items = await shown(x);
    return [{ part: 'asked', id: 'everyday' + i, kind: 'everyday', place: items.length ? 1 : null, q: x, want: 'anything', top: items.slice(0, 5).map(nameOf) }];
  });
}
const { got, about } = await askAll(parts, ready), rows = got.flatMap((x) => x.rows), ms = got.flatMap((x) => x.ms);
/** Each row, right when its text is the first thing shown. */
const found = rows.map((r) => ({ id: r.id, ok: r.place === 1, held: r.held, ...(r.held ? {} : { q: r.q, why: 'wants ' + r.want + ', has ' + r.top[0] }) }));
endQuick(found);

const sum = (a) => { const at = (n) => a.filter((r) => r.place && r.place <= n).length; return { n: a.length, first: at(1), top3: at(3), top5: at(5), top10: at(10), none: a.filter((r) => !r.place).length }; };
const line = (label, a) => { const s = sum(a); const pc = (x) => (String(x).padStart(4) + (' ' + Math.round((100 * x) / Math.max(1, s.n)) + '%').padStart(5)); console.log('  ' + label.padEnd(18) + String(s.n).padStart(4) + pc(s.first) + pc(s.top3) + pc(s.top5) + pc(s.top10) + pc(s.none)); };
const head = (t) => console.log(t.padEnd(20) + '   n    first    top 3    top 5   top 10     none');
const WAYS = { s: 'shortest', g: 'what it is about', w: 'wording' };
const open = rows.filter((r) => r.part === 'refind' && !r.held);
const held = rows.filter((r) => r.part === 'refind' && r.held);
const score = {};
if (open.length) {
  head('refind, open'); line('all', open);
  for (const w in WAYS) line(WAYS[w], open.filter((r) => r.way === w));
  for (const k of ['verse', 'story', 'letter', 'entry', 'topic', 'study']) line(k, open.filter((r) => r.kind === k));
  head('refind, held'); line('all', held);
  for (const w in WAYS) line(WAYS[w], held.filter((r) => r.way === w));
  score.refindOpen = sum(open); score.refindHeld = sum(held);
}
const asked = rows.filter((r) => r.part === 'asked');
if (asked.length) {
  head('asked');
  for (const k of [...new Set(asked.map((r) => r.kind))]) { line(k, asked.filter((r) => r.kind === k)); score[k] = sum(asked.filter((r) => r.kind === k)); }
}
const sorted = ms.sort((a, b) => a - b);
console.log('meaning model: ' + about.status + '; init ' + about.initMs + ' ms; a search: median ' + sorted[sorted.length >> 1].toFixed(0) + ' ms, 95 % under ' + sorted[Math.floor(sorted.length * 0.95)].toFixed(0) + ' ms');
if (flag('--misses')) for (const r of rows) if (!r.held && (!r.place || r.place > 5)) console.log('  ' + r.id.padEnd(9) + JSON.stringify(r.q) + ' wants ' + r.want + ' -> ' + (r.place ? '#' + r.place : 'nowhere') + ' | ' + r.top.slice(0, 3).join(' | '));
if (val('--json')) fs.writeFileSync(val('--json'), JSON.stringify({ score, rows }, null, 1));
/** The open rows whose text is not the first thing shown. */
const misses = found.filter((r) => !r.held && !r.ok);
if (flag('--record')) { fs.writeFileSync(BASELINE, floorOf(score, misses, BASELINE, found)); console.log('recorded the floor: ' + BASELINE); process.exit(0); }
if (!only && fs.existsSync(BASELINE)) {
  const floor = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  const drops = [];
  for (const k in floor) for (const m of ['first', 'top5']) if (score[k] && score[k][m] < floor[k][m]) drops.push(k + ' ' + m + ' ' + score[k][m] + ' < ' + floor[k][m]);
  if (drops.length) { sayNew(floor, misses); console.error('real searches FAILED: ' + drops.join('; ')); process.exit(1); }
  console.log('floor held');
}
process.exit(0);

/** What moved between two --json files. */
function compare(a, b) {
  const read = (f) => new Map(JSON.parse(fs.readFileSync(f, 'utf8')).rows.map((r) => [r.id, r]));
  const A = read(a); const B = read(b);
  const val2 = (p) => (p ? 1 / p : 0);
  const by = {};
  const moved = [];
  for (const [id, y] of B) {
    const x = A.get(id);
    if (!x) continue;
    const k = y.part === 'refind' ? 'refind ' + (y.held ? 'held' : 'open') + ' ' + WAYS2(y.way) : y.kind;
    const s = by[k] || (by[k] = { n: 0, better: 0, worse: 0, in5: 0, out5: 0 });
    s.n++;
    const d = val2(y.place) - val2(x.place);
    if (d > 0) s.better++; else if (d < 0) s.worse++;
    const i5 = (r) => !!r.place && r.place <= 5;
    if (i5(y) && !i5(x)) s.in5++;
    if (!i5(y) && i5(x)) { s.out5++; if (!y.held) moved.push([y, x]); }
  }
  console.log('part'.padEnd(30) + '   n  better  worse  into the first 5  out of it');
  for (const k in by) { const s = by[k]; console.log(k.padEnd(30) + String(s.n).padStart(4) + String(s.better).padStart(8) + String(s.worse).padStart(7) + String(s.in5).padStart(18) + String(s.out5).padStart(11)); }
  for (const [y, x] of moved) console.log('  out: ' + JSON.stringify(y.q) + ' wants ' + y.want + ': #' + x.place + ' -> ' + (y.place ? '#' + y.place : 'nowhere') + ' | ' + y.top.slice(0, 3).join(' | '));
}
function WAYS2(w) { return { s: 'shortest', g: 'about', w: 'wording' }[w] || w; }
