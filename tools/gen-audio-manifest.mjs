/**
 * Puts the recordings of the Drive folder to the app's letters and writes src/data/audio-manifest.js (in bundle-a-vot).
 *
 * python tools/fetch-drive-audio.py -> tools/_audio-drive-listing.json
 * node tools/gen-audio-manifest.mjs -> app/src/main/assets/src/data/audio-manifest.js
 * (then: bump CORPUS_VERSION + npm run build)
 *
 * - Benjamin's reading goes before any other, wherever it lies; of two of his, the one in his own folder ("17. Audio
 * Letters - Read by Benjamin"). Then Timothy, text-to-speech, AI with music.
 * - A "(Full Letter)" goes before its sections, which are used, in order, only without one.
 * - A file finds its letter by prefix and number, checked by the title, which also rescues wrong numbers.
 * - "Addendum to X" is a last part of letter X. WTLB's "Part N"/"Section N" compilations go into AUDIO_SECTIONS.
 *
 * Left out: "AI Songs of the Letters", "The Gospel of John Movie Audio", "18. TSOT New Testament". "17. Bible-Letter
 * Studies" has its own pass below. What finds no letter is reported.
 */
import { readFileSync, writeFileSync } from 'fs';
import { runInNewContext } from 'vm';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// THE rendition rules — shared with tools/check-audio-manifest.js and its
// tests, so the manifest and the gate that checks it cannot drift apart.
import {
  READER_RANK, composeAlternates, countByReader, dedupeByAudioHash, formatReaderCounts,
  readerFromFilename, NON_LETTER_ROOT, BENJAMIN_ROOT,
  STUDY_ROOT, studyChapterFor, PART_OF_LETTER, replacedAssets, idMark,
} from './audio-renditions-lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const ASSETS = resolve(REPO, 'app', 'src', 'main', 'assets');
const LISTING = resolve(HERE, '_audio-drive-listing.json');
const OUT = resolve(ASSETS, 'src', 'data', 'audio-manifest.js');
// The gate's ground truth: every candidate this run MAPPED to a corpus item.
// Committed (unlike the Drive listing) so check-audio-manifest.js runs in CI.
const COVERAGE = resolve(HERE, 'audio-manifest-coverage.json');
// { driveFileId: <sha1 of the mp3 frames> } from tools/audio-archive-hashes.py, for Drive's md5 covers the tags too.
// Without it no duplicates are joined.
const HASHES = resolve(HERE, '_audio-drive-hashes.json');
// Hand-maintained cut points for study recordings that span many chapters.
const CUTS = resolve(HERE, 'study-cut-plan.json');

// ── corpus load (same vm technique as validate-schemas.js) ──────────────
const DATA_FILES = [
  'volume-one.js', 'volume-two.js', 'volume-three.js', 'volume-four.js',
  'volume-five.js', 'volume-six.js', 'volume-seven.js',
  'letters-timothy.js', 'letters-flock.js', 'lords-rebuke.js',
  'wtlb-one.js', 'wtlb-two.js', 'the-blessed.js', 'holy-days.js',
  // For their CHAPTER TITLES alone: the studies are no collection here and never reach the matching of letters.
  'bible-studies.js',
];
const ctx = {};
for (const f of DATA_FILES) {
  runInNewContext(readFileSync(resolve(ASSETS, 'src', 'data', f), 'utf8'), ctx, { filename: f });
}

/** @type {Array<{volKey:string, letters:any[], preface:any|null, prefixes:string[]}>} */
const COLS = [
  { volKey: 'one',      letters: ctx.LETTERS_V1,      preface: ctx.LETTERS_V1_PREFACE || null,      prefixes: ['V1'] },
  { volKey: 'two',      letters: ctx.LETTERS,         preface: null,                                 prefixes: ['V2'] },
  { volKey: 'three',    letters: ctx.LETTERS_V3,      preface: ctx.LETTERS_V3_PREFACE || null,      prefixes: ['V3'] },
  { volKey: 'four',     letters: ctx.LETTERS_V4,      preface: ctx.LETTERS_V4_PREFACE || null,      prefixes: ['V4'] },
  { volKey: 'five',     letters: ctx.LETTERS_V5,      preface: ctx.LETTERS_V5_PREFACE || null,      prefixes: ['V5'] },
  { volKey: 'six',      letters: ctx.LETTERS_V6,      preface: ctx.LETTERS_V6_PREFACE || null,      prefixes: ['V6'] },
  { volKey: 'seven',    letters: ctx.LETTERS_V7,      preface: ctx.LETTERS_V7_PREFACE || null,      prefixes: ['V7'] },
  { volKey: 'timothy',  letters: ctx.LETTERS_TIMOTHY, preface: ctx.LETTERS_TIMOTHY_PREFACE || null, prefixes: ['LFT'] },
  { volKey: 'flock',    letters: ctx.LETTERS_FLOCK,   preface: ctx.LETTERS_FLOCK_PREFACE || null,   prefixes: ['OFV', 'TLLF'] },
  { volKey: 'rebuke',   letters: ctx.LETTERS_REBUKE,  preface: ctx.LETTERS_REBUKE_PREFACE || null,  prefixes: ['TLR'] },
  { volKey: 'wtlb1',    letters: ctx.WTLB_ONE,        preface: null,                                 prefixes: ['WTLB'] },
  { volKey: 'wtlb2',    letters: ctx.WTLB_TWO,        preface: null,                                 prefixes: ['WTLB2'] },
  { volKey: 'blessed',  letters: ctx.THE_BLESSED,     preface: null,                                 prefixes: ['TB2', 'TB'] },
  { volKey: 'holydays', letters: ctx.HOLY_DAYS,       preface: null,                                 prefixes: [] },
];
for (const c of COLS) {
  if (!Array.isArray(c.letters) || c.letters.length === 0) {
    console.error(`FATAL: corpus empty for ${c.volKey}`);
    process.exit(1);
  }
}
const COL_BY_PREFIX = new Map();
for (const c of COLS) for (const p of c.prefixes) COL_BY_PREFIX.set(p, c);

// ── Names ──
// Files mangle punctuation, so only [a-z0-9] is compared.
const normkey = (s) => String(s)
  .replace(/[‎‏‘’“”]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '');
const tokens = (s) => new Set(String(s).replace(/[‎‏‘’“”']/g, '').toLowerCase().match(/[a-z0-9]+/g) || []);
const stripParens = (s) => String(s).replace(/\s*\([^)]*\)\s*/g, ' ').trim();

/** In steps, for file names are cut with "…", drop what is in brackets, and now and then words in the middle. */
function titleMatches(fileTitle, letterTitle) {
  const a = normkey(fileTitle), b = normkey(letterTitle);
  if (!a || !b) return false;
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  if (n >= 20 && (a.startsWith(b.slice(0, n)) || b.startsWith(a.slice(0, n)))) return true;
  const ap = normkey(stripParens(fileTitle)), bp = normkey(stripParens(letterTitle));
  if (ap && bp && ap === bp) return true;
  // Token subset: every file-title word appears in the letter title (≥4 words).
  const at = tokens(fileTitle), bt = tokens(letterTitle);
  if (at.size >= 4 && [...at].every((t) => bt.has(t))) return true;
  return false;
}

const titleIndex = (col) => {
  const m = new Map();
  const add = (letter) => {
    const k = normkey(letter.title);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(letter);
  };
  if (col.preface) add(col.preface);
  col.letters.forEach(add);
  return m;
};
const TITLE_IDX = new Map(COLS.map((c) => [c.volKey, titleIndex(c)]));
const NUM_IDX = new Map(COLS.map((c) => {
  const m = new Map();
  c.letters.forEach((l) => { if (!m.has(l.num)) m.set(l.num, l); });
  return [c.volKey, m];
}));

// ── File names ──
// The reader by the rule that the check uses too. "(read by text-to-speech - Benjamin)" is Benjamin.
const parseReader = readerFromFilename;

/**
 * One file name into
 * { prefix, num, part, title, reader, isFull, section }
 * V1.013_Title (…).mp3 · V1.003.1_Title · V7.007.0_Title · WTLB_102_Title · WTLB2.005_Title · TB2_003.2_Title (Part
 * Two) · TLR.000_Title · V1-7.000_Title (V1 preface) · "Title (Full Letter)" · "Title - Section N_SUBTITLE" · and a "
 * copy" or " 1" at the end.
 */
function parseName(name) {
  let s = name.replace(/\.mp3$/i, '').replace(/\s+copy$/i, '').replace(/[‎‏]/g, '');
  const reader = parseReader(s);
  s = s.replace(/\s*\(read by [^)]*\)\s*/gi, ' ').replace(/\s+\d+$/, '').trim();
  let core = null;
  let m = /^V1-7[._]0*(\d+)_\s*(.+)$/.exec(s);
  if (m) core = { prefix: 'V1', num: 0, part: null, title: m[2] };
  if (!core) {
    m = /^(V[1-7]|TLR|OFV|LFT|WTLB2|WTLB|TB2|TB)[._ ]0*(\d+)(?:[._](\d+))?_\s*(.+)$/.exec(s);
    if (m) core = { prefix: m[1], num: +m[2], part: m[3] != null ? +m[3] : null, title: m[4] };
  }
  if (!core) {
    m = /^TLLF_Bonus Track_\s*(.+)$/i.exec(s);
    if (m) core = { prefix: 'TLLF', num: null, part: null, title: m[1], bonus: true };
  }
  if (!core) {
    m = /^(V[1-7])\.Bonus Track_\s*(.+)$/i.exec(s);
    if (m) core = { prefix: m[1], num: null, part: null, title: m[2], bonus: true };
  }
  if (!core) return null;
  let title = core.title.trim();
  const isFull = /\(full letter\)\s*$/i.test(title);
  if (isFull) title = title.replace(/\s*\(full letter\)\s*$/i, '').trim();
  let section = null;
  const secM = /^(.*?)\s*[-–]\s*Section\s+(\d+)_.*$/i.exec(title);
  if (secM) { title = secM[1].trim(); section = +secM[2]; }
  // "Title (Part One)" is half a letter. One whose OWN title ends so ("I Am Calling You Out! (Part 1)") is told apart
  // once the letter is known (`partInTitle`).
  const partWordM = /^(.*?)\s*\(Part (One|Two|Three|Four|1|2|3|4)\)$/i.exec(title);
  if (partWordM && core.part == null && !section) {
    const ord = { one: 1, two: 2, three: 3, four: 4 }[partWordM[2].toLowerCase()] || +partWordM[2];
    title = partWordM[1].trim();
    core.part = ord;
    core.partInTitle = true;
  }
  return { ...core, title, reader, isFull, section };
}

// WTLB range compilations: "WTLB_Part 3_040-059 (…)" / "WTLB2_Section 2_029-056 (…)"
function parseRangeCompilation(name) {
  let s = name.replace(/\.mp3$/i, '').replace(/[‎‏]/g, '');
  const reader = parseReader(s);
  s = s.replace(/\s*\(read by [^)]*\)\s*/gi, ' ').trim();
  const m = /^(WTLB2|WTLB)_(Part|Section)\s+(\d+)_(Intro|\d+)\s*-\s*(\d+)$/i.exec(s);
  if (!m) return null;
  const volKey = m[1] === 'WTLB2' ? 'wtlb2' : 'wtlb1';
  const lo = /^intro$/i.test(m[4]) ? 'Intro' : String(+m[4]);
  return { volKey, kind: m[2], n: +m[3], label: `${m[2]} ${+m[3]} · ${lo}–${+m[5]}`, reader };
}

// Holy Days folder: "10_V3.013_I AM RISEN (…)" — leading number is playlist
// order; some files skip it ("WTLB2.119_The Holy Days"). Match by title.
function parseHolyDayName(name) {
  let s = name.replace(/\.mp3$/i, '').replace(/\s+copy$/i, '').replace(/[‎‏]/g, '');
  const reader = parseReader(s);
  s = s.replace(/\s*\(read by [^)]*\)\s*/gi, ' ').trim();
  const m = /^(?:0*(\d+)_)?(?:(?:V[1-7]|TLR|OFV|LFT|WTLB2|WTLB|TB2|TB)[._][\d.]+_)?\s*(.+)$/.exec(s);
  if (!m) return null;
  return { order: m[1] != null ? +m[1] : null, title: m[2], reader };
}

// ── resolve one parsed file to a letter ─────────────────────────────────
function resolveLetter(parsed) {
  const col = COL_BY_PREFIX.get(parsed.prefix);
  if (!col) return { err: 'unknown prefix' };
  if (parsed.bonus) {
    const all = [col.preface, ...col.letters].filter(Boolean);
    const hit = all.filter((l) => titleMatches(parsed.title, l.title));
    if (hit.length === 1) return { col, letter: hit[0], note: 'bonus track matched' };
    return { err: 'bonus track not in corpus' };
  }
  if (parsed.num === 0) {
    if (col.preface) return { col, letter: col.preface, isPreface: true };
    return { err: 'num 0 but collection has no preface' };
  }
  const byNum = parsed.num != null ? NUM_IDX.get(col.volKey).get(parsed.num) : null;
  if (byNum && titleMatches(parsed.title, byNum.title)) return { col, letter: byNum };
  // "Addendum to X" — an extra part of letter X.
  const addM = /^Addendum to\s+_?(.+?)_?$/i.exec(parsed.title);
  if (addM) {
    const target = addM[1];
    if (byNum && titleMatches(target, byNum.title)) return { col, letter: byNum, addendum: true };
    const tc = (TITLE_IDX.get(col.volKey).get(normkey(target)) || []);
    if (tc.length === 1) return { col, letter: tc[0], addendum: true, note: 'addendum matched by title' };
  }
  // Misnumbered upstream — trust the title when it uniquely names a letter.
  const cands = TITLE_IDX.get(col.volKey).get(normkey(parsed.title)) || [];
  if (cands.length === 1) return { col, letter: cands[0], note: byNum ? null : 'matched by title' };
  if (cands.length > 1) {
    const byNumInCands = cands.find((l) => l.num === parsed.num);
    if (byNumInCands) return { col, letter: byNumInCands };
    return { err: `title matches ${cands.length} letters` };
  }
  // Words to Live By is ONE series with two numberings, so an EXACT title in the other part wins; never a near one, for
  // they share dozens.
  const sisterKey = { wtlb1: 'wtlb2', wtlb2: 'wtlb1' }[col.volKey];
  if (sisterKey) {
    const sc = TITLE_IDX.get(sisterKey).get(normkey(parsed.title)) || [];
    if (sc.length === 1) return { col: COLS.find((c) => c.volKey === sisterKey), letter: sc[0], note: 'matched by title in the sister WTLB volume' };
  }
  // Staged fuzzy scan (truncated titles, dropped parentheticals/words).
  const all = [col.preface, ...col.letters].filter(Boolean);
  const loose = all.filter((l) => titleMatches(parsed.title, l.title));
  if (loose.length === 1) return { col, letter: loose[0], note: 'matched by fuzzy title' };
  // Without the brackets "(Part 2)" finds (Part 1) too: with several hits, the one that also fits with them.
  const strict = loose.filter((l) => {
    const a = normkey(parsed.title), b = normkey(l.title), n = Math.min(a.length, b.length);
    return a === b || (n >= 20 && (a.startsWith(b.slice(0, n)) || b.startsWith(a.slice(0, n))));
  });
  if (strict.length === 1) return { col, letter: strict[0], note: 'matched by fuzzy title (parentheses kept)' };
  return { err: loose.length > 1 ? `fuzzy title matches ${loose.length}` : 'no title match' };
}

// ── walk the listing ─────────────────────────────────────────────────────
const listing = JSON.parse(readFileSync(LISTING, 'utf8'));
let AUDIO_HASHES = {};
try { AUDIO_HASHES = JSON.parse(readFileSync(HASHES, 'utf8')); } catch { /* optional */ }
// The ids that are in the app already: of two identical copies the old one stays, or it would be uploaded anew.
const BEFORE = (() => { try { return readFileSync(OUT, 'utf8'); } catch { return ''; } })();
const INCUMBENT = new Set(BEFORE.split('var AUDIO_REPLACED')[0]
  .match(/"[A-Za-z0-9_-]{25,}"/g)?.map((q) => q.slice(1, -1)) || []);
const SKIP_RE = NON_LETTER_ROOT;   // shared with the gate (audio-renditions-lib.mjs)
const ALL_LETTERS_RE = /^0\. ALL LETTERS/;
const HOLY_RE = /^16\. Regarding The Holy Days/;
/** A letter whose own title is numbered: "I Am Calling You Out! (Part 1)". */
const PART_TITLE_RE = /\(Part (One|Two|Three|Four|[1-4])\)/i;

const files = [];
let skipped = 0;
const seenIds = new Set();
for (const f of listing) {
  const path = f.path;
  if (!/\.mp3$/i.test(path)) { skipped++; continue; }
  if (SKIP_RE.test(path)) { skipped++; continue; }
  if (seenIds.has(f.id)) continue; // multi-parent dupe
  seenIds.add(f.id);
  const name = path.split('/').pop();
  files.push({
    name, id: f.id,
    fill: ALL_LETTERS_RE.test(path),   // "0. ALL LETTERS" fills gaps only
    own: BENJAMIN_ROOT.test(path),     // Benjamin's own folder: first among his readings of one letter
    holy: HOLY_RE.test(path),
    // From the listing, when it has one (vot_curate.py:audio_hash).
    hash: f.hash || f.audioHash || AUDIO_HASHES[f.id] || null,
    reader: parseReader(name),         // dedup tiebreak only; the real parse is below
  });
}
// The collections' folders first; "0. ALL LETTERS" fills in. The same recording is joined for each LETTER, below, for
// The Holy Days' letters share theirs with the other Volumes.
files.sort((a, b) => (a.fill === b.fill ? 0 : a.fill ? 1 : -1));

/**
 * letterKey -> {
 * full: the best track of the whole letter {id, reader}
 * sections: Map(section -> {id, reader}) (without a full one)
 * parts: Map(part -> {id, reader}) (letters in several parts)
 * addenda: [{id, reader}] (last)
 * cand: [{kind, n, id, reader}] (EVERY candidate, for the other readings)
 * }
 * The reader's rank decides (B > T > V > M).
 */
const acc = new Map();
const problems = [];
const notes = [];
const better = (a, b) => !a || READER_RANK[b.reader] > READER_RANK[a.reader];
let matched = 0;
// Counted by reader over the WHOLE listing: the check counts it again from the listing itself, so this number is not
// the generator's own word.
const tally = { listing: {}, unmapped: {} };
// One by one (idMark), not only counted, so that the check can prove each, and whoever has the listing sees what never
// reached the app.
const unmappedMarks = [];
const bump = (bag, r) => { bag[r] = (bag[r] || 0) + 1; };
const dropped = (f, r) => { bump(tally.unmapped, r); unmappedMarks.push(idMark(f.id)); };
for (const f of files) bump(tally.listing, parseReader(f.name));

for (const f of files) {
  let key, track, shape;
  if (f.holy) {
    const p = parseHolyDayName(f.name);
    const cands = p ? (TITLE_IDX.get('holydays').get(normkey(p.title)) || []) : [];
    const loose = (p && cands.length === 0)
      ? ctx.HOLY_DAYS.filter((l) => titleMatches(p.title, l.title)) : cands;
    if (!p || loose.length !== 1) {
      problems.push(`UNMATCHED  16. Holy Days/${f.name}${p ? ` (title "${p.title}" -> ${loose.length} candidates)` : ''}`);
      dropped(f, parseReader(f.name));
      continue;
    }
    key = `holydays:${loose[0].id}`;
    track = { id: f.id, reader: p.reader };
    shape = { kind: 'full' };
  } else {
    const comp = parseRangeCompilation(f.name);
    if (comp) {
      key = `__sections:${comp.volKey}`;
      track = { id: f.id, reader: comp.reader, n: comp.n, label: comp.label };
      shape = { kind: 'compilation' };
    } else {
      const p = parseName(f.name);
      if (!p) { problems.push(`UNPARSEABLE  ${f.name}`); dropped(f, parseReader(f.name)); continue; }
      const r = resolveLetter(p);
      if (!r || r.err) {
        (r && (r.err.includes('bonus') || r.err === 'no title match') && p.bonus
          ? notes : problems).push(`${p.bonus ? 'BONUS-SKIPPED' : 'UNMATCHED'}  ${f.name}${r ? ` — ${r.err}` : ''}`);
        dropped(f, p.reader);
        continue;
      }
      if (r.note) notes.push(`${r.note}: ${f.name}`);
      key = `${r.col.volKey}:${r.letter.id}`;
      track = { id: f.id, reader: p.reader };
      shape = r.addendum ? { kind: 'addendum' }
        : p.section != null ? { kind: 'section', n: p.section }
        : p.isFull ? { kind: 'full' }
        // The whole of a letter named "… (Part 1)" is not half of one.
        : p.part != null && !(p.partInTitle && PART_TITLE_RE.test(r.letter.title)) ? { kind: 'part', n: p.part }
        : { kind: 'full' };
    }
  }

  // "0. ALL LETTERS" only fills a PRIMARY place that is empty, but stays a candidate: it holds readings by Benjamin and
  // Timothy that the collections' folders lack.
  const fillSkip = f.fill && acc.has(key);

  let e = acc.get(key);
  if (!e) { e = { full: null, sections: new Map(), parts: new Map(), addenda: [], comps: new Map(), cand: [], raw: [] }; acc.set(key, e); }
  matched++;
  e.raw.push({ kind: shape.kind, n: shape.n ?? 0, id: track.id, reader: track.reader,
               hash: f.hash, fill: !!f.fill, fillSkip, own: f.own, label: track.label, compN: track.n });
}

// ── The same recording twice ──
// Most lie in the archive twice. Joined here, letter by letter, so that none is taken from a letter that needs it.
const collapsedByHash = [];
for (const [, e] of acc) {
  const { records, collapsed } = dedupeByAudioHash(e.raw, INCUMBENT);
  for (const c of collapsed) collapsedByHash.push(c);
  // Of equal rank the first keeps the slot, here and in renditionFor: his own folder's recording goes first.
  records.sort((a, b) => Number(!!b.own) - Number(!!a.own));
  for (const c of records) {
    if (c.kind !== 'compilation') e.cand.push({ kind: c.kind, n: c.n, id: c.id, reader: c.reader });
    if (c.fillSkip) continue;
    const track = { id: c.id, reader: c.reader, n: c.compN, label: c.label };
    if (c.kind === 'compilation') {
      if (better(e.comps.get(track.n), track)) e.comps.set(track.n, track);
    } else if (c.kind === 'full') {
      if (better(e.full, track)) e.full = track;
    } else if (c.kind === 'section') {
      if (better(e.sections.get(c.n), track)) e.sections.set(c.n, track);
    } else if (c.kind === 'part') {
      if (better(e.parts.get(c.n), track)) e.parts.set(c.n, track);
    } else if (c.kind === 'addendum') {
      if (e.addenda.length === 0 || better(e.addenda[0], track)) e.addenda = [track];
    }
  }
}

// ── flatten to manifest entries ──────────────────────────────────────────
const manifest = new Map();   // key -> [[id, reader, label?], ...]
const sections = {};          // volKey -> [[label, id, reader], ...]
const alternates = new Map(); // key -> [[reader, [[id, label?], ...]], ...] rank-ordered
for (const [key, e] of acc) {
  if (key.startsWith('__sections:')) {
    const volKey = key.split(':')[1];
    sections[volKey] = [...e.comps.entries()].sort((a, b) => a[0] - b[0])
      .map(([, t]) => [t.label, t.id, t.reader]);
    continue;
  }
  /** @type {Array<{id:string, reader:string, label:string|null}>} */
  let list = [];
  if (e.full) {
    list = [{ ...e.full, label: null }];
  } else if (e.sections.size > 0) {
    list = [...e.sections.entries()].sort((a, b) => a[0] - b[0])
      .map(([n, t]) => ({ ...t, label: `Section ${n}` }));
  } else if (e.parts.size > 0) {
    list = [...e.parts.entries()].sort((a, b) => a[0] - b[0])
      .map(([, t], i, arr) => ({ ...t, label: arr.length > 1 ? `Part ${i + 1}` : null }));
  }
  for (const a of e.addenda) list.push({ ...a, label: 'Addendum' });
  if (list.length === 0) continue;
  if (list.length === 1) list[0].label = null;
  manifest.set(key, list.map((t) => t.label ? [t.id, t.reader, t.label] : [t.id, t.reader]));

  // EVERY other reader of any part of the letter, whole or not (Corbin), but for one that is exactly the primary. A
  // shorter one says so ("2 of 5 sections").
  const pairs = composeAlternates(e.cand, list);
  if (pairs.length) alternates.set(key, pairs);
}

// ── The Bible/Letter Studies ──
// A pass of its own, and only over their own folder: a study is made FROM letters, so its chapters' titles are letters'
// titles, and over the whole listing it would take letters' recordings. studyChapterFor refuses anything else.
// Under `study:<studyChapterId>`, volKey `study`, as LetterView is given them. Asset ids stay Drive's.
const STUDY_CHAPTERS = [];
for (const s of ctx.BIBLE_STUDIES || []) {
  for (const ch of s.chapters || []) {
    if (ch && ch.id && ch.title) STUDY_CHAPTERS.push({ id: ch.id, title: ch.title });
  }
}
if (!STUDY_CHAPTERS.length) { console.error('FATAL: bible-studies.js loaded no chapters'); process.exit(1); }
/** Study-folder recordings that are NOT one chapter — named, never merely counted. */
const studyUnresolved = [];
const studyClashes = [];
const CUT_PLAN = JSON.parse(readFileSync(CUTS, 'utf8'));
/** The recordings that are cut (below): the Lamb of God's file is named as the study is, and so is the study's last part. */
const CUT_FILES = new Set(Object.values(CUT_PLAN).map((/** @type {any} */ p) => p && p.sourceId).filter(Boolean));
let studyMapped = 0;
for (const f of listing) {
  if (!STUDY_ROOT.test(f.path) || !/\.mp3$/i.test(f.path)) continue;
  const name = f.path.split('/').pop();
  const chId = CUT_FILES.has(f.id) ? null : studyChapterFor(f.path, STUDY_CHAPTERS);
  if (!chId) { studyUnresolved.push(name); continue; }
  const key = 'study:' + chId;
  // Two recordings claiming one chapter is not a thing to resolve quietly: the
  // second would overwrite the first and the manifest would look complete.
  if (manifest.has(key)) { studyClashes.push(`${chId} <- ${name}`); continue; }
  manifest.set(key, [[f.id, readerFromFilename(name)]]);
  studyMapped++;
}

// A recording over MANY chapters is cut, at the places in study-cut-plan.json; a chapter without a startSec gives
// nothing yet.
let studyCut = 0, studyPending = 0;
for (const [study, plan] of Object.entries(CUT_PLAN)) {
  if (study === 'note' || !plan || !Array.isArray(plan.chapters)) continue;
  plan.chapters.forEach((ch, i) => {
    if (typeof ch.startSec !== 'number') { studyPending++; return; }
    const key = 'study:' + ch.id;
    if (manifest.has(key)) { studyClashes.push(`${ch.id} <- cut ${i} of ${study}`); return; }
    // The name the last cut wrote: a new cut has a NEW name, never new bytes under an old one. Before the first, the
    // name it will write.
    const asset = (ch.cut && ch.cut.asset) || `${plan.sourceId}_ch${String(i).padStart(2, '0')}`;
    manifest.set(key, [[asset, plan.reader || 'V']]);
    studyCut++;
  });
}

// ── Readings with music (reader M) ──
// tools/flock-readings.json: only for a letter that has a reader and no M yet, and never its primary one. Optional.
const FLOCK = resolve(HERE, 'flock-readings.json');
let flockAdded = 0, flockSkipped = 0;
const flockOffered = {};   // key -> asset, for the coverage sidecar's "flock" (the gate's ground truth for these M's)
for (const f of (() => { try { return JSON.parse(readFileSync(FLOCK, 'utf8')).readings || []; } catch { return []; } })()) {
  if (!/^[A-Za-z0-9_-]{25,}$/.test(String(f.asset))) {
    console.error(`FATAL: flock reading asset ${JSON.stringify(f.asset)} (${f.letter}) is not an id the gate accepts`);
    process.exit(1);
  }
  const pairs = alternates.get(f.letter) || [];
  const primary = manifest.get(f.letter);
  if (!primary || primary.some((r) => r[1] === 'M') || pairs.some((p) => p[0] === 'M')) { flockSkipped++; continue; }
  // `part: true` in the file: the reading leaves out some of its letter, and the row says so like any short rendition's.
  alternates.set(f.letter, [...pairs, f.part ? ['M', [[f.asset]], PART_OF_LETTER] : ['M', [[f.asset]]]]);   // M ranks last
  flockOffered[f.letter] = f.asset;
  flockAdded++;
}

// ── emit ─────────────────────────────────────────────────────────────────
const keys = [...manifest.keys()].sort();
const lines = keys.map((k) => JSON.stringify(k) + ':' + JSON.stringify(manifest.get(k)));
const secKeys = Object.keys(sections).sort();
const secLines = secKeys.map((k) => JSON.stringify(k) + ':' + JSON.stringify(sections[k]));
const altKeys = [...alternates.keys()].sort();
const altLines = altKeys.map((k) => JSON.stringify(k) + ':' + JSON.stringify(alternates.get(k)));
const before = {};
runInNewContext(BEFORE, before);
const replaced = Object.entries(replacedAssets(before, {
  AUDIO_MANIFEST: Object.fromEntries(manifest), AUDIO_SECTIONS: sections, AUDIO_ALTERNATES: Object.fromEntries(alternates),
}));
const body = '/* AUDIO MANIFEST — auto-generated by tools/gen-audio-manifest.mjs. DO NOT EDIT.\n' +
  '   AUDIO_MANIFEST: "volKey:letterId" -> [[driveFileId, readerCode, partLabel?], ...]\n' +
  '   AUDIO_SECTIONS: volKey -> [[label, driveFileId, readerCode], ...] (range compilations)\n' +
  '   AUDIO_ALTERNATES: "volKey:letterId" -> [[readerCode, [[driveFileId, partLabel?], ...], note?], ...]\n' +
  '     — every OTHER reader who recorded any part of this letter, rank-ordered;\n' +
  '     lets the listener choose who reads it. A rendition SHORTER than what the\n' +
  '     archive proves the letter has carries a third element, the completeness\n' +
  '     note ("2 of 5 sections", "Part of the letter"); a complete one has no\n' +
  '     third element. The voice rows show it. Assets live on audio-v1 too.\n' +
  '   AUDIO_REPLACED: an asset id an earlier manifest played -> the one that took its place\n' +
  '     (same letter, reader and part); a listener\'s place and star follow it (audio-player/carry.js).\n' +
  '   Reader codes: B=Benjamin, T=Timothy, V=text-to-speech, M=AI with music.\n' +
  '   Streams from Google Drive (public, link-shared). Regenerate:\n' +
  '     python tools/fetch-drive-audio.py && node tools/gen-audio-manifest.mjs\n' +
  '   then bump CORPUS_VERSION (this file rides bundle-a-vot). */\n' +
  'var AUDIO_MANIFEST = {\n' + lines.join(',\n') + '\n};\n' +
  'var AUDIO_SECTIONS = {\n' + secLines.join(',\n') + '\n};\n' +
  'var AUDIO_ALTERNATES = {\n' + altLines.join(',\n') + '\n};\n' +
  'var AUDIO_REPLACED = {\n' + replaced.map(([a, b]) => JSON.stringify(a) + ':' + JSON.stringify(b)).join(',\n') + '\n};\n';
writeFileSync(OUT, body);
console.log(`  replaced recordings carried on: ${replaced.length}`);
if (flockAdded || flockSkipped) console.log(`  flock readings: ${flockAdded} added as reader M, ${flockSkipped} skipped (no default reader, or an M already)`);

// ── What check-audio-manifest.js reads ──
// From the MATCHING (acc), not from what was made of it, so that a reading lost on the way shows. By (letter, reader)
// and not by file, for most files lie there twice. Committed, so that CI can check.
const letters = {};
const compilations = {};
for (const [key, e] of acc) {
  if (key.startsWith('__sections:')) {
    for (const c of e.raw) bump(compilations, c.reader);   // WTLB range compilations
    continue;
  }
  // Before duplicates are joined, so that the sum holds: every file reached a letter, is a compilation, or is unmapped.
  const byReader = {};
  for (const c of e.raw) byReader[c.reader] = (byReader[c.reader] || 0) + 1;
  // How many main places the letter HAS over all readers, which tells a whole reading from a part of one.
  const slots = (kind) => new Set(e.cand.filter((c) => c.kind === kind).map((c) => c.n)).size;
  letters[key] = { readers: byReader, slots: Math.max(slots('section'), slots('part'), 1) };
}
// One line per letter, so a regression shows as a readable diff rather than a
// single 30 KB line or a 4,000-line reflow.
const covLines = Object.keys(letters).sort()
  .map((k) => ' ' + JSON.stringify(k) + ': ' + JSON.stringify(letters[k]));
writeFileSync(COVERAGE,
  '{' + '\n' +
  ' "note": ' + JSON.stringify('Auto-generated by tools/gen-audio-manifest.mjs. DO NOT EDIT. Ground truth for tools/check-audio-manifest.js: for every letter, how many candidate recordings each reader supplied. A reader listed here MUST be offered a rendition of that letter.') + ',\n' +
  ' "listingRecords": ' + listing.length + ',\n' +
  ' "totals": ' + JSON.stringify({ listing: tally.listing, unmapped: tally.unmapped, compilations, unmappedMarks: unmappedMarks.sort() }) + ',\n' +
  ' "collapsedByHash": ' + JSON.stringify(collapsedByHash) + ',\n' +
  // The studies apart, for they have one reading a chapter. `unresolved`: every file in their folder is a chapter or
  // stands here by NAME, so a new upload shows.
  ' "studies": ' + JSON.stringify(Object.fromEntries(
    [...manifest.entries()].filter(([k]) => k.startsWith('study:'))
      .map(([k, rows]) => [k.slice('study:'.length), rows[0][1]])
      .sort((a, b) => (a[0] < b[0] ? -1 : 1)))) + ',\n' +
  ' "studiesUnresolved": ' + JSON.stringify(studyUnresolved.slice().sort()) + ',\n' +
  // Readings with music: no file of the listing, so outside the sums above, and written only when there are some.
  (flockAdded ? ' "flock": ' + JSON.stringify(Object.fromEntries(Object.entries(flockOffered).sort())) + ',\n' : '') +
  ' "letters": {\n' + covLines.join(',\n') + '\n }\n}\n');

// ── report ───────────────────────────────────────────────────────────────
const perCol = new Map(COLS.map((c) => [c.volKey, { have: 0, total: (c.preface ? 1 : 0) + c.letters.length }]));
// `study:` keys are not a collection and have no per-collection total; counting
// them here read `perCol.get('study').have++` on undefined and killed the run.
const letterKeys = keys.filter((k) => !k.startsWith('study:'));
for (const key of letterKeys) perCol.get(key.split(':')[0]).have++;
console.log(`audio-manifest: ${letterKeys.length} letters with audio (${matched} files used, ${skipped} non-letter files excluded)`);
{
  const total = STUDY_CHAPTERS.length;
  console.log(`  studies:  ${studyMapped} of ${total} study chapters have their own recording`);
  // By name: each is a track to CUT or one nobody has looked at.
  for (const n of studyUnresolved) console.log(`    not one chapter (cut or unmapped): ${n}`);
  console.log(`    from the cut plan: ${studyCut} chapter asset(s) emitted, ${studyPending} awaiting an offset`);
  for (const c of studyClashes) console.error(`    CLASH, second recording ignored: ${c}`);
  if (studyClashes.length) { console.error('FATAL: two recordings claim one study chapter'); process.exit(1); }
}
{
  // By reader, primary and other, for LETTERS only: did every reader's letters reach the app?
  const primRows = letterKeys.map((k) => manifest.get(k)).flat();
  const primIds = new Set(primRows.map((r) => r[0]));
  const primCounts = countByReader(primRows, (r) => r[1]);
  console.log(`  primary:  ${primRows.length} tracks (${formatReaderCounts(primCounts)})`);

  const altIds = new Set();
  const altCounts = {};
  let partialRends = 0;
  for (const pairs of alternates.values()) {
    for (const [reader, rows, note] of pairs) {
      altCounts[reader] = (altCounts[reader] || 0) + rows.length;
      if (note) partialRends++;
      for (const row of rows) altIds.add(row[0]);
    }
  }
  const altRends = [...alternates.values()].reduce((n, p) => n + p.length, 0);
  console.log(`  alternates: ${altKeys.length} letters offer a reader choice — ${altRends} renditions, ${altIds.size} extra assets (${formatReaderCounts(altCounts)})`);
  console.log(`  of those, ${partialRends} are PARTIAL and ship a completeness note`);
  if (collapsedByHash.length) {
    console.log(`  same-audio duplicates collapsed: ${collapsedByHash.length}`);
  } else if (!Object.keys(AUDIO_HASHES).length && !listing.some((f) => f.hash || f.audioHash)) {
    console.log('  same-audio dedup: SKIPPED — no audio hashes (run tools/audio-archive-hashes.py)');
  }
  const overlap = [...altIds].filter((id) => primIds.has(id));
  if (overlap.length) console.log(`  WARNING: ${overlap.length} alternate ids also appear as primaries — mirror/emit logic needs review: ${overlap.slice(0, 5).join(', ')}`);
  console.log(`  coverage sidecar: ${COVERAGE}`);
}
for (const [k, v] of perCol) {
  const missing = v.total - v.have;
  console.log(`  ${k.padEnd(9)} ${String(v.have).padStart(3)}/${v.total}${missing ? '   MISSING ' + missing : ''}`);
}
for (const k of secKeys) console.log(`  sections: ${k} ×${sections[k].length}`);
if (notes.length) {
  console.log('\nResolved with notes / skipped bonus tracks:');
  notes.forEach((n) => console.log('  ' + n));
}
if (problems.length) {
  console.log('\nProblems:');
  problems.forEach((p) => console.log('  ' + p));
}
// Letters WITHOUT audio, per collection (the actual gaps a listener hits).
console.log('\nLetters without audio:');
for (const c of COLS) {
  const misses = [c.preface, ...c.letters].filter(Boolean)
    .filter((l) => !manifest.has(`${c.volKey}:${l.id}`))
    .map((l) => `${l.num}:${l.title}`);
  if (misses.length) console.log(`  ${c.volKey}: ${misses.join(' | ')}`);
}
