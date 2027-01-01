/**
 * Do the read-along's offsets stand at the right characters? They were reckoned long before, in the text as it was
 * then, and a shift of one character (a space that Segments puts between two pieces) moves every later wash into the
 * clause before.
 *
 * It asks that each span starts and ends where a word does, in the text as the page has it now. Not that it equals a
 * fragment cut today: Volume Two's are right but coarser, and would have to be aligned again for nothing. A shift of
 * one character breaks it almost everywhere, and a new way of cutting does not.
 *
 * Lines of a poem are separate <div>s, and their text joins without a space ("drossAnd"): audio-fragments-lib's
 * lineBounds say where.
 *
 * node tools/check-audio-sync.js non-zero exit on a fault
 * node tools/check-audio-sync.js --json for a machine
 * node tools/check-audio-sync.js --emit-probe-text
 * writes _align-work/sync-probe-text.json: every row with its very characters, for the speech check to probe what
 * SHIPS.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { runInNewContext } from 'vm';
import { execFileSync } from 'child_process';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { CORPUS_FILES, STUDY_FILE, buildCollections, blockDomainText, formatBSpoken } from './audio-fragments-lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const DATA = resolve(ROOT, 'app', 'src', 'main', 'assets', 'src', 'data');
const WORK = resolve(HERE, '_align-work');

/**
 * Keys known to be stale that wait for a new alignment. It may only shrink: one that passes now and still stands here
 * FAILS.
 */
const ALLOW_PATH = resolve(HERE, 'audio-sync-stale.allow');
const ALLOWED = new Set(
  existsSync(ALLOW_PATH)
    ? readFileSync(ALLOW_PATH, 'utf8').split(/\r?\n/)
      .map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    : [],
);

const argv = process.argv.slice(2);
const asJson = argv.includes('--json');
const emitProbeText = argv.includes('--emit-probe-text');

// ------------------------------------------------------------------ inputs --
/** Pull one `var NAME = {...};` object literal out of a generated data file. */
function readGlobal(file, name) {
  const src = readFileSync(resolve(DATA, file), 'utf8');
  const ctx = {};
  runInNewContext(src, ctx, { filename: file });
  return ctx[name] || null;
}

// AUDIO_SYNC_FILE points the gate at a fixture (tests only; test_batch_align_ship.py),
// as AUDIO_SYNC_SECTIONS_FILE does below. The coverage floor still reads git HEAD.
const SYNC_FILE = process.env.AUDIO_SYNC_FILE || 'audio-sync.js';
const AUDIO_SYNC = readGlobal(SYNC_FILE, 'AUDIO_SYNC') || {};
const AUDIO_SYNC_ALT = readGlobal(SYNC_FILE, 'AUDIO_SYNC_ALT') || {};
const manifestCtx = {};
runInNewContext(readFileSync(resolve(DATA, 'audio-manifest.js'), 'utf8'), manifestCtx, { filename: 'audio-manifest.js' });
const AUDIO_MANIFEST = manifestCtx.AUDIO_MANIFEST || {};
const AUDIO_ALTERNATES = manifestCtx.AUDIO_ALTERNATES || {};

const corpusCtx = {};
// The studies too: their chapters are letters to the reader, study:<chapterId>.
for (const f of [...CORPUS_FILES, STUDY_FILE]) {
  runInNewContext(readFileSync(resolve(DATA, f), 'utf8'), corpusCtx, { filename: f });
}
const { A: A_COLS, B: B_COLS, holyDays } = buildCollections(corpusCtx);

/** volKey:itemId -> the corpus item, across every collection shape. */
const ITEMS = new Map();
for (const [vk, arr] of Object.entries(A_COLS)) for (const it of arr.filter(Boolean)) ITEMS.set(vk + ':' + it.id, it);
for (const [vk, arr] of Object.entries(B_COLS)) for (const it of arr.filter(Boolean)) ITEMS.set(vk + ':' + it.id, it);
for (const e of holyDays) ITEMS.set('holydays:' + e.id, e);

/**
 * assetId -> the letter whose other reading it is. AUDIO_ALTERNATES[key] = [[readerCode, [[assetId, ...], ...]], ...].
 */
const ALT_OWNER = new Map();
for (const [key, rends] of Object.entries(AUDIO_ALTERNATES)) {
  for (const [, parts] of rends || []) {
    for (const p of parts || []) {
      const id = Array.isArray(p) ? p[0] : p;
      if (typeof id === 'string') ALT_OWNER.set(id, key);
    }
  }
}

// ------------------------------------------------------------- the domains --
const RENDERS_NOTHING = 'stanza-break';

/**
 * The pieces joined without the space, as the old extractor did. ONLY to name a fault: clean here and not in the real
 * text means stale timings, not a wrong text.
 */
function legacySegText(segs) {
  if (!segs) return '';
  let out = '';
  for (const s of segs) {
    if (!s || s.t === RENDERS_NOTHING) continue;
    if (s.t === 'fn') { out += String(s.v == null ? '' : s.v); continue; }
    if (s.t === 'letter-link') { out += String(s.label == null ? '' : s.label); continue; }
    out += String(s.v == null ? '' : s.v).replace(/\{\{ref:([^}]+)\}\}/g, (_m, r) => r.trim());
  }
  return out;
}

function legacyBlockText(b) {
  if (!b) return null;
  if (b.type === 'para' || b.type === 'intro' || b.type === 'closing-fn') return legacySegText(b.segments);
  if (b.type === 'poetry') {
    if (b.lines) return b.lines.map((l) => legacySegText(l)).join('');
    return (b.segments || []).map((s) => legacySegText([{ ...s, v: String(s.v || '').replace(/^\n/, '') }])).join('');
  }
  if (b.type === 'closing') return String(b.text || '');
  return null;
}

// ------------------------------------------------------------- the checks --
/**
 * A span starts at the block's start, after a space, or where two lines of a poem meet, and ends likewise, with no
 * space at its edges; an em dash is such a place too, for the site sets it tight. A coarser span passes just as well.
 */
function spanClean(text, cs, ce, lineBounds) {
  if (!(cs >= 0 && ce > cs && ce <= text.length)) return false;
  if (!(cs === 0 || lineBounds.has(cs) || /[\s—]/.test(text[cs - 1]))) return false;
  if (!(ce === text.length || lineBounds.has(ce) || /\s/.test(text[ce]) || text[ce - 1] === '—')) return false;
  if (/^\s|\s$/.test(text.slice(cs, ce))) return false;
  return /[A-Za-z]/.test(text.slice(cs, ce));
}

const EMPTY_BOUNDS = new Set();
const failures = [];
const probeRows = {};
const perKey = new Map();

function note(list, key, kind, detail) {
  list.push({ key, kind, ...detail });
  const k = perKey.get(key) || { key, fail: 0, kinds: new Set() };
  k.fail++;
  k.kinds.add(kind);
  perKey.set(key, k);
}

let rowsChecked = 0, timedChars = 0, touchedChars = 0;

/**
 * @param {string} key      the AUDIO_SYNC key, or `alt:<assetId>` for a per-asset timeline
 * @param {string} itemKey  the corpus item the rows address
 * @param {any[]} rows      the shipped 5-tuples
 */
function checkTimeline(key, itemKey, rows) {
  const item = ITEMS.get(itemKey);
  if (!item) { note(failures, key, 'NO-SUCH-ITEM', { detail: itemKey + ' is not in the corpus' }); return; }

  // Times rise within a PART: the app takes one part before it searches.
  const lastT = new Map();
  const spansByBlock = new Map();
  const blockCache = new Map();
  const paraCache = new Map();

  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 4) { note(failures, key, 'MALFORMED-ROW', { row }); continue; }
    const [t, bi, cs, ce] = row;
    const part = row[4] || 0;
    rowsChecked++;

    if (typeof t !== 'number' || !Number.isFinite(t) || t < 0) { note(failures, key, 'BAD-TIME', { row }); continue; }
    const prev = lastT.get(part);
    if (prev != null && t < prev) note(failures, key, 'NON-MONOTONIC', { row, prev });
    lastT.set(part, t);

    const parts = AUDIO_MANIFEST[itemKey];
    if (Array.isArray(parts) && part >= parts.length) {
      // A part index with no track makes the frags memo return null and the
      // whole letter silently never paints.
      note(failures, key, 'PART-OUT-OF-RANGE', { row, parts: parts.length });
    }

    // Format B: `bi` is a paragraph, and the offsets count in the text AS SPOKEN, as long as the original, with what is
    // not said blanked to spaces.
    if (item.paragraphs && !item.blocks) {
      const paras = item.paragraphs.length;
      if (!(bi >= 0 && bi < paras)) { note(failures, key, 'PARA-OUT-OF-RANGE', { row, paras }); continue; }
      if (cs === -1 || ce === -1) {
        // The legacy whole-paragraph sentinel. Still honoured by the runtime.
        if (!(cs === -1 && ce === -1)) note(failures, key, 'HALF-SENTINEL', { row });
        continue;
      }
      if (!paraCache.has(bi)) paraCache.set(bi, formatBSpoken(item.paragraphs[bi].text));
      const spoken = paraCache.get(bi);
      if (!(cs >= 0 && ce > cs && ce <= spoken.length)) {
        note(failures, key, 'OUT-OF-BOUNDS', { row, len: spoken.length });
        continue;
      }
      timedChars += ce - cs;
      if (emitProbeText) (probeRows[key] = probeRows[key] || []).push([t, bi, cs, ce, part, spoken.slice(cs, ce)]);
      if (!spanClean(spoken, cs, ce, EMPTY_BOUNDS)) {
        note(failures, key, 'DRIFTED-OTHER', {
          row,
          painted: spoken.slice(Math.max(0, cs - 14), cs) + '┃' + spoken.slice(cs, Math.min(spoken.length, cs + 40)),
        });
      }
      const bkey = part + ':p' + bi;
      const list = spansByBlock.get(bkey) || [];
      list.push([cs, ce, t]);
      spansByBlock.set(bkey, list);
      continue;
    }
    if (cs === -1 || ce === -1) {
      note(failures, key, 'SENTINEL-ON-FORMAT-A', { row });
      continue;
    }

    if (!blockCache.has(bi)) blockCache.set(bi, blockDomainText((item.blocks || [])[bi]));
    const dom = blockCache.get(bi);
    if (!dom) { note(failures, key, 'NO-SUCH-BLOCK', { row, blocks: (item.blocks || []).length }); continue; }

    const { text, lineBounds } = dom;
    const inBounds = cs >= 0 && ce > cs && ce <= text.length;
    // How much of the page has a timing at all, well formed or not: that is another question.
    if (inBounds) {
      timedChars += ce - cs;
      // The probe text is what the app WILL wash, drift included: an ASR pass
      // over a stale row should hear the wrong words, and that is the signal.
      if (emitProbeText) (probeRows[key] = probeRows[key] || []).push([t, bi, cs, ce, part, text.slice(cs, ce)]);
    }
    if (spanClean(text, cs, ce, lineBounds)) {
      // well-formed
    } else if (!inBounds) {
      note(failures, key, 'OUT-OF-BOUNDS', { row, len: text.length });
    } else {
      const legacy = legacyBlockText((item.blocks || [])[bi]);
      const stale = legacy != null && legacy !== text
        && spanClean(legacy, cs, ce, new Set(lineBounds));
      note(failures, key, stale ? 'STALE-DOMAIN' : 'DRIFTED-OTHER', {
        row,
        painted: text.slice(Math.max(0, cs - 14), cs) + '┃' + text.slice(cs, Math.min(text.length, cs + 40)),
      });
    }

    const list = spansByBlock.get(part + ':' + bi) || [];
    list.push([cs, ce, t]);
    spansByBlock.set(part + ':' + bi, list);
  }

  // Overlap within one block of one part: two clauses claiming the same
  // characters means one of them can never be the active fragment.
  for (const [pb, list] of spansByBlock) {
    list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (let i = 1; i < list.length; i++) {
      if (list[i][0] < list[i - 1][1]) note(failures, key, 'OVERLAP', { at: pb, a: list[i - 1], b: list[i] });
    }
  }

  // Coverage is advisory — a clause the aligner could not prove simply does
  // not paint, which is a data-completeness question, not a correctness one.
  for (const bi of blockCache.keys()) {
    const dom = blockCache.get(bi);
    if (dom) touchedChars += dom.text.length;
  }
  // Once for a paragraph and not for each row, or it would pass 100 %.
  for (const spoken of paraCache.values()) touchedChars += spoken.length;
}

// ------------------------------------------------------------------- run --
for (const [key, rows] of Object.entries(AUDIO_SYNC)) {
  if (!AUDIO_MANIFEST[key]) note(failures, key, 'NO-MANIFEST-ROW', { detail: 'AUDIO_SYNC key has no recording; _syncFor returns null and it silently never paints' });
  checkTimeline(key, key, rows);
}
for (const [assetId, rows] of Object.entries(AUDIO_SYNC_ALT)) {
  const owner = ALT_OWNER.get(assetId);
  if (!owner) {
    note(failures, 'alt:' + assetId, 'NO-ALTERNATE-OWNER', { detail: 'asset is not in AUDIO_ALTERNATES; nothing can ever select this timeline' });
    continue;
  }
  checkTimeline('alt:' + assetId, owner, rows);
}

// ------------------------------------------------- the WTLB compilations --
/**
 * AUDIO_SYNC_SECTIONS[sectionAssetId][letterKey]: the rows of one recording with many letters, on its own clock.
 * Checked as above, and two things more: AUDIO_SECTIONS plays the asset, and the letters START in the order of the
 * keys, for the page follows that. AUDIO_SYNC_SECTIONS_FILE: a fixture, for tests.
 */
const SECTIONS_FILE = process.env.AUDIO_SYNC_SECTIONS_FILE || 'audio-sync-sections.js';
const AUDIO_SYNC_SECTIONS = existsSync(resolve(DATA, SECTIONS_FILE))
  ? (readGlobal(SECTIONS_FILE, 'AUDIO_SYNC_SECTIONS') || {}) : {};
const SECTION_IDS = new Set(Object.values(manifestCtx.AUDIO_SECTIONS || {}).flat().map((r) => r[1]));
let sectionLetters = 0;
for (const [assetId, letters] of Object.entries(AUDIO_SYNC_SECTIONS)) {
  const skey = 'section:' + assetId;
  if (!SECTION_IDS.has(assetId)) note(failures, skey, 'NO-SECTION-ASSET', { detail: 'asset is not in AUDIO_SECTIONS; nothing can ever play this timeline' });
  let prevStart = -1;
  let prevKey = null;
  for (const [key, rows] of Object.entries(letters || {})) {
    const lkey = skey + '/' + key;
    sectionLetters++;
    if (!AUDIO_MANIFEST[key]) note(failures, lkey, 'NO-MANIFEST-ROW', { detail: 'letter has no manifest row; the resolver cannot place it in the volume' });
    checkTimeline(lkey, key, rows);
    const start = Array.isArray(rows) && rows.length && Array.isArray(rows[0]) ? rows[0][0] : null;
    if (start == null) { note(failures, lkey, 'EMPTY-LETTER', { detail: 'a letter with no rows has no start; drop the key instead' }); continue; }
    if (start < prevStart) note(failures, lkey, 'SECTION-ORDER', { start, prevStart, prevKey });
    prevStart = start;
    prevKey = key;
  }
}

// ------------------------------------------------------- provenance --
/**
 * A letter's timings belong to one RECORDING, and the manifest can make another the letter's own without touching them:
 * then one voice runs on another's times, and all above stays green. batch-align.py writes which assets they were made
 * from into tools/audio-sync-provenance.json; it is compared with what AUDIO_MANIFEST plays now, and a key it does not
 * know fails too.
 */
const PROV_PATH = resolve(HERE, process.env.AUDIO_SYNC_PROVENANCE_FILE || 'audio-sync-provenance.json');
let provenanceChecked = 0;
// The shipper's deliberate drops (sidecar `excluded`): read by the coverage floor below.
let EXCLUDED = {};
if (!existsSync(PROV_PATH)) {
  note(failures, 'provenance', 'NO-PROVENANCE-SIDECAR', { detail: 'tools/audio-sync-provenance.json is missing; batch-align.py ship() writes it' });
} else {
  const sidecar = JSON.parse(readFileSync(PROV_PATH, 'utf8'));
  const prov = sidecar.primary || {};
  EXCLUDED = sidecar.excluded || {};
  for (const key of Object.keys(AUDIO_SYNC)) {
    const manifest = (AUDIO_MANIFEST[key] || []).map((r) => r[0]);
    const belt = prov[key];
    provenanceChecked++;
    if (!Array.isArray(belt) || !belt.length) {
      note(failures, key, 'UNKNOWN-PROVENANCE', { detail: 'no belt names the recording these rows were aligned against', manifest });
    } else if (belt.length !== manifest.length || belt.some((a, i) => a !== manifest[i])) {
      note(failures, key, 'PROVENANCE-MISMATCH', { belt, manifest, detail: 'the rows were aligned against a recording the manifest no longer plays as primary; re-align (batch-align.py, with the stale belt removed or --force)' });
    }
  }
}

// -------------------------------------------------- the coverage floor --
/**
 * Timings never get fewer. Whoever writes the file can drop a letter without a word (an alignment that crashed), and
 * every check above only looks at what is there. A letter's may go only with its entry in the manifest, or when
 * batch-align.py names it in the sidecar's `excluded` (never a wrong highlight).
 */
function lostTimings() {
  let head;
  try {
    head = execFileSync('git', ['show', 'HEAD:app/src/main/assets/src/data/audio-sync.js'],
      { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
  } catch {
    return null;            // no git, or the file is new in this commit
  }
  const ctx = {};
  runInNewContext(head, ctx, { filename: 'audio-sync.js@HEAD' });
  const lost = [];
  for (const k of Object.keys(ctx.AUDIO_SYNC || {})) {
    if (!(k in AUDIO_SYNC) && k in AUDIO_MANIFEST && !(k in EXCLUDED)) lost.push(k);
  }
  // Every other reading must have timings, for the app says the words light up as they are read.
  for (const a of ALT_OWNER.keys()) {
    if (!(a in AUDIO_SYNC_ALT) && !(('alt:' + a) in EXCLUDED)) lost.push('alt:' + a);
  }
  // The compilations ride the same floor: a letter timed at HEAD under an asset
  // AUDIO_SECTIONS still plays must still be timed (its own file, own HEAD read).
  let headSections;
  try {
    headSections = execFileSync('git', ['show', 'HEAD:app/src/main/assets/src/data/audio-sync-sections.js'],
      { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    headSections = null;    // new in this commit, or never shipped
  }
  if (headSections && !process.env.AUDIO_SYNC_SECTIONS_FILE) {
    const sctx = {};
    runInNewContext(headSections, sctx, { filename: 'audio-sync-sections.js@HEAD' });
    for (const [a, letters] of Object.entries(sctx.AUDIO_SYNC_SECTIONS || {})) {
      if (!SECTION_IDS.has(a)) continue;
      for (const k of Object.keys(letters || {})) {
        if (!(AUDIO_SYNC_SECTIONS[a] && k in AUDIO_SYNC_SECTIONS[a])) lost.push('section:' + a + '/' + k);
      }
    }
  }
  return lost.sort();
}
const lost = lostTimings();

// ---------------------------------------------------------------- report --
const byKind = new Map();
for (const f of failures) byKind.set(f.kind, (byKind.get(f.kind) || 0) + 1);

const staleKeys = [...perKey.values()].filter((k) => k.kinds.has('STALE-DOMAIN')).map((k) => k.key).sort();
// Provenance findings are about WHICH recording, not about the prose domain,
// so they never join the "re-align these stale offsets" lists below.
const PROVENANCE_KINDS = new Set(['NO-PROVENANCE-SIDECAR', 'UNKNOWN-PROVENANCE', 'PROVENANCE-MISMATCH']);
const otherKeys = [...perKey.values()]
  .filter((k) => k.fail > 0 && !k.kinds.has('STALE-DOMAIN') && [...k.kinds].some((kind) => !PROVENANCE_KINDS.has(kind)))
  .map((k) => k.key).sort();

if (emitProbeText) {
  mkdirSync(WORK, { recursive: true });
  writeFileSync(resolve(WORK, 'sync-probe-text.json'), JSON.stringify(probeRows));
  console.log(`[audio-sync] wrote _align-work/sync-probe-text.json (${Object.keys(probeRows).length} keys)`);
}

if (asJson) {
  console.log(JSON.stringify({
    rowsChecked,
    timelines: Object.keys(AUDIO_SYNC).length + Object.keys(AUDIO_SYNC_ALT).length,
    failures: failures.length,
    byKind: Object.fromEntries(byKind),
    staleKeys,
    otherKeys,
    coverage: touchedChars ? +(timedChars / touchedChars).toFixed(4) : null,
    provenanceChecked,
    lost,
    detail: failures.slice(0, 200),
  }, null, 2));
  process.exit(failures.length || (lost && lost.length) ? 1 : 0);
}

const nTimelines = Object.keys(AUDIO_SYNC).length + Object.keys(AUDIO_SYNC_ALT).length;
console.log(`[audio-sync] ${rowsChecked} rows across ${nTimelines} timelines` +
  (sectionLetters ? ` + ${sectionLetters} letters in ${Object.keys(AUDIO_SYNC_SECTIONS).length} compilations` : '') + '; ' +
  `${touchedChars ? Math.round((timedChars / touchedChars) * 1000) / 10 : 0}% of touched characters timed`);

if (lost === null) {
  console.error('[audio-sync] NOTE — the coverage floor did not run: no git HEAD for audio-sync.js.');
} else if (lost.length) {
  console.error('');
  console.error(`[audio-sync] FAIL — ${lost.length} timeline(s) are missing (shipped at HEAD, or a second voice never timed) while their`);
  console.error('  audio-manifest entry remains. Read-along coverage only goes up:');
  for (const k of lost.slice(0, 20)) console.error('    ' + k);
  if (lost.length > 20) console.error(`    ... and ${lost.length - 20} more`);
  console.error('');
  console.error('  A letter that really left the corpus loses its manifest entry too, and then');
  console.error('  this check passes on its own. A letter still on offer must keep its timings —');
  console.error('  batch-align.py carries forward any unit its run produced no result for.');
  process.exit(1);
}

const notAllowed = (k) => !ALLOWED.has(k);
// The register waives STALENESS only: a key queued for re-alignment can still
// grow a new overlap or malformed row, and those block like anywhere else.
const waivable = (f) => f.kind === 'STALE-DOMAIN' && ALLOWED.has(f.key);
const blocking = failures.filter((f) => !waivable(f));
const waived = failures.length - blocking.length;
const stillListed = [...ALLOWED].filter((k) => !perKey.has(k)).sort();

if (!blocking.length) {
  // The register has to shrink as the debt does, or it becomes a place bad
  // data can hide behind a name nobody rechecks.
  if (stillListed.length) {
    console.error(`\n[audio-sync] FAIL — tools/audio-sync-stale.allow lists ${stillListed.length} key(s) that now PASS.`);
    console.error('  Their timings were re-aligned; the register must lose them too. Remove:');
    for (const k of stillListed.slice(0, 20)) console.error('    ' + k);
    if (stillListed.length > 20) console.error(`    ... and ${stillListed.length - 20} more`);
    process.exit(1);
  }
  console.log('[audio-sync] OK — every shipped span starts and ends on a word boundary'
    + (waived ? `, except ${waived} row(s) across ${ALLOWED.size} key(s) queued for re-alignment (tools/audio-sync-stale.allow).` : '.')
    + ` ${provenanceChecked} primary timelines name the recording the manifest plays.`);
  process.exit(0);
}

console.error('\n[audio-sync] FAIL — ' + blocking.length + ' bad row(s):');
const blockingKinds = new Map();
for (const f of blocking) blockingKinds.set(f.kind, (blockingKinds.get(f.kind) || 0) + 1);
for (const [kind, n] of [...blockingKinds].sort((a, b) => b[1] - a[1])) console.error(`    ${kind.padEnd(20)} ${n}`);

const provFails = blocking.filter((f) => f.kind === 'PROVENANCE-MISMATCH' || f.kind === 'UNKNOWN-PROVENANCE');
if (provFails.length) {
  console.error(`\n  ${provFails.length} primary timeline(s) do not name the recording the manifest plays (tools/audio-sync-provenance.json):`);
  for (const f of provFails.slice(0, 20)) {
    console.error(`    ${f.key}  belt=${JSON.stringify(f.belt || null)}  manifest=${JSON.stringify(f.manifest)}`);
  }
  if (provFails.length > 20) console.error(`    ... and ${provFails.length - 20} more`);
  console.error('  Re-align the letter (batch-align.py skips a belt whose settings and fragments match,');
  console.error('  so remove the stale belt from tools/_align-work/hone or pass --force); never edit the sidecar by hand.');
}

const sample = blocking.filter((f) => f.painted).slice(0, 6);
if (sample.length) {
  console.error('\n  Sample (┃ marks where the wash would begin):');
  for (const f of sample) console.error(`    ${f.key} bi=${f.row[1]} [${f.row[2]},${f.row[3]})\n      ${f.painted}`);
}

if (staleKeys.filter(notAllowed).length) {
  console.error(`\n  ${staleKeys.filter(notAllowed).length} item(s) carry offsets measured against the PRE-2026-08-12 text domain.`);
  console.error('  These are stale timings, not corrupt prose — the corpus is fine, the alignment is old.');
  const vols = new Map();
  for (const k of staleKeys.filter(notAllowed)) { const v = k.split(':')[0]; vols.set(v, (vols.get(v) || 0) + 1); }
  console.error('    ' + [...vols].map(([v, n]) => `${v}:${n}`).join('  '));
  console.error('\n  Fix by re-aligning (NOT by editing audio-sync.js by hand):');
  console.error(`    py -3.13 tools/batch-align.py --volkeys ${[...vols.keys()].filter((v) => v !== 'alt').join(',')}`);
}
if (otherKeys.filter(notAllowed).length) {
  console.error(`\n  ${otherKeys.filter(notAllowed).length} item(s) fail in BOTH domains — the prose changed after alignment,`);
  console.error('  or the rows predate a corpus edit. Re-align these too:');
  const rest = otherKeys.filter(notAllowed);
  console.error('    ' + rest.slice(0, 12).join('\n    ') + (rest.length > 12 ? `\n    ... and ${rest.length - 12} more` : ''));
}
process.exit(1);
