/**
 * Block ids (address stage, Corbin 2026-12-15): every block of reading text a reader can mark
 * carries a permanent id, `bid`, in the data. A mark's key ends in that id (letter:<entry>:<bid>,
 * wtlb:<entry>:<bid>; utils/hl-keys.js blockId), so a corpus edit that inserts or removes a
 * block moves no mark.
 *
 * The ids began as each block's index on the day they were assigned (the epoch), so every key a
 * reader already holds - a position under the corpus every earlier build shipped since c62 -
 * already names the right block; the moves before that are stores/mark-shifts.js's.
 *
 * Where a block's id is its index the data leaves it out: no `bid` means "my id is my index"
 * (utils/hl-keys.js blockId). The tool writes `bid` on exactly the blocks whose id and index
 * differ, so the corpus pays bytes only for entries an edit has reshaped. A block
 * added later takes the entry's next free id from tools/block-ids.lock.json, which starts above
 * the longest that list has ever been in git history: a fresh id never names a position an older
 * build or an older key knows, and an id is never given twice, even after its block is removed.
 *
 * A list is an entry's `blocks` (letters, Bible Study chapters) or `paragraphs` (Words To Live
 * By, Answers, The Blessed, Holy Days), and each list inside a Bible Study prophecy card
 * (<entry>:<group bid>:<intro|ot|nt|vot>), which ProphecyCard keys on its own.
 *
 * Usage:
 *   node tools/block-ids.mjs --assign            give ids to the working tree's blocks, carried
 *                                                over from HEAD's by their content (edit, then run)
 *   node tools/block-ids.mjs --epoch             the first assignment: id = index, lock from history
 *   node tools/block-ids.mjs --check             (pre-commit) staged vs HEAD
 *   node tools/block-ids.mjs --check --base REF  (CI) working tree vs REF
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = 'app/src/main/assets/src/data/';
export const LOCK = 'tools/block-ids.lock.json';

/** The data files whose blocks readers mark (check-mark-anchors.mjs's list). */
export const KEYED = /^app\/src\/main\/assets\/src\/data\/(volume-[a-z]+|lords-rebuke|letters-[a-z]+|wtlb-(one|two|scriptures)|the-blessed|holy-days|answers|bible-studies)\.js$/;

/**
 * @typedef {{ node: any, bid: number | null, bidNode: any, content: string }} Item
 * @typedef {Map<string, Item[]>} Lists - list path -> its blocks in order
 */

/** @param {any} node */
function keyName(node) {
  const k = node && node.key;
  if (!k) return null;
  return k.type === 'Identifier' ? k.name : typeof k.value === 'string' ? k.value : null;
}
/** @param {any} obj @param {string} name */
function prop(obj, name) {
  return obj && obj.type === 'ObjectExpression' ? obj.properties.find((/** @type {any} */ p) => p.type === 'Property' && keyName(p) === name) || null : null;
}
/** A literal node's value (the data files are literals all through). @param {any} n */
function valueOf(n) {
  if (!n) return undefined;
  switch (n.type) {
    case 'Literal': return n.value;
    case 'ArrayExpression': return n.elements.map(valueOf);
    case 'ObjectExpression': {
      /** @type {Record<string, any>} */ const o = {};
      for (const p of n.properties) if (p.type === 'Property') o[/** @type {string} */ (keyName(p))] = valueOf(p.value);
      return o;
    }
    case 'UnaryExpression': return n.operator === '-' ? -valueOf(n.argument) : undefined;
    case 'TemplateLiteral': return n.quasis.map((/** @type {any} */ q) => q.value.cooked).join('');
    default: return undefined;
  }
}
/** A block's content, its id left out (at any depth: a prophecy card's inner blocks carry ids too). @param {any} v */
export function contentOf(v) {
  return JSON.stringify(v, (k, x) => (k === 'bid' ? undefined : x));
}

/**
 * Every keyed list a data file's source defines, in source order: an object with a string `id`
 * and a `blocks` or `paragraphs` array (the first object with an id wins, as entriesOf does).
 * @param {string} src
 * @returns {Lists}
 */
export function listsOf(src) {
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', ranges: false });
  /** @type {Lists} */ const out = new Map();
  /** @param {any[]} elements */
  const items = (elements) => elements.map((/** @type {any} */ el) => {
    const bp = prop(el, 'bid');
    const b = bp ? valueOf(bp.value) : null;
    return { node: el, bid: Number.isInteger(b) ? b : null, bidNode: bp, content: contentOf(valueOf(el)) };
  });
  /** @param {any} n */
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'ObjectExpression') {
      const idp = prop(n, 'id');
      const id = idp && idp.value.type === 'Literal' && typeof idp.value.value === 'string' ? idp.value.value : null;
      const lp = prop(n, 'blocks') || prop(n, 'paragraphs');
      if (id != null && lp && lp.value.type === 'ArrayExpression') {
        if (out.has(id)) return;
        const list = items(lp.value.elements);
        out.set(id, list);
        list.forEach((it, bi) => {
          if (valueOf(prop(it.node, 'type') && prop(it.node, 'type').value) !== 'prophecy-group') return;
          const g = it.bid != null ? it.bid : bi;
          for (const part of ['intro', 'ot', 'nt', 'vot']) {
            const pp = prop(it.node, part);
            const arr = !pp ? null : part === 'intro' ? pp.value : prop(pp.value, 'blocks') && prop(pp.value, 'blocks').value;
            if (arr && arr.type === 'ArrayExpression') out.set(id + ':' + g + ':' + part, items(arr.elements));
          }
        });
        return;
      }
    }
    for (const k of Object.keys(n)) if (k !== 'type' && k !== 'start' && k !== 'end') walk(n[k]);
  };
  walk(ast.body);
  return out;
}

/** The id a block carries, or (only for a version before the ids) its index. @param {Item} it @param {number} i */
const idOr = (it, i) => (it.bid != null ? it.bid : i);
/** The words a block's content reads (its `v` and `text` strings; never its keys or type names). @param {string} content */
function words(content) {
  /** @type {string[]} */ const out = [];
  /** @param {any} v @param {string} k */
  const walk = (v, k) => {
    if (typeof v === 'string') { if (k === 'v' || k === 'text') out.push(v); return; }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, k)); return; }
    if (v && typeof v === 'object') Object.keys(v).forEach((kk) => walk(v[kk], kk));
  };
  try { walk(JSON.parse(content), ''); } catch (_e) { out.push(content); }
  return new Set(out.join(' ').toLowerCase().match(/[a-z0-9']+/g) || []);
}
/** @param {Set<string>} a @param {Set<string>} b */
function jaccard(a, b) {
  if (!a.size && !b.size) return 1;
  let n = 0;
  a.forEach((w) => { if (b.has(w)) n++; });
  return n / (a.size + b.size - n);
}
/** What the list holds only once, and where. @param {string[]} list */
export function onceMap(list) {
  /** @type {Map<string, number>} */ const at = new Map();
  /** @type {Set<string>} */ const dup = new Set();
  list.forEach((s, i) => { if (at.has(s)) dup.add(s); else at.set(s, i); });
  dup.forEach((s) => at.delete(s));
  return at;
}

/**
 * Which old block each new block is: unchanged blocks (content found once in each) in reading
 * order anchor it; between two anchors, a run as long on both sides is the same blocks edited in
 * place, otherwise a block pairs with the most alike old one (half its words or more) in order.
 * Then the blocks that moved: an unchanged block out of reading order (a section the page moved
 * up or down) is still that block, and a block that reads exactly the same as the old block
 * beside a paired one (the section's date line, its ✦) goes with it, in place of a merely alike
 * pairing - a key ends in the block's id, not its place, so a moved block keeps its id.
 * @param {string[]} oldC @param {string[]} newC
 * @returns {Array<number | null>} per new block, its old index or null (a new block)
 */
export function alignBlocks(oldC, newC) {
  const a = onceMap(oldC), b = onceMap(newC);
  /** @type {Array<[number, number]>} */ const pairs = [];
  a.forEach((i, s) => { const j = b.get(s); if (j !== undefined) pairs.push([i, j]); });
  pairs.sort((x, y) => x[0] - y[0]);
  // The longest run of pairs in order on both sides (a block moved past others is not an anchor).
  const len = pairs.map(() => 1), prev = pairs.map(() => -1);
  for (let i = 0; i < pairs.length; i++) {
    for (let k = 0; k < i; k++) if (pairs[k][1] < pairs[i][1] && len[k] + 1 > len[i]) { len[i] = len[k] + 1; prev[i] = k; }
  }
  let best = -1;
  len.forEach((l, i) => { if (best < 0 || l > len[best]) best = i; });
  /** @type {Array<[number, number]>} */ const anchors = [];
  for (let i = best; i >= 0; i = prev[i]) anchors.unshift(pairs[i]);
  /** @type {Array<number | null>} */ const out = newC.map(() => null);
  anchors.forEach(([i, j]) => { out[j] = i; });
  const fences = [[-1, -1], ...anchors, [oldC.length, newC.length]];
  for (let f = 0; f + 1 < fences.length; f++) {
    const o0 = fences[f][0] + 1, o1 = fences[f + 1][0], n0 = fences[f][1] + 1, n1 = fences[f + 1][1];
    // Most alike in order: each new block pairs with the old one sharing half its words or more.
    /** @type {Array<number | null>} */ const alike = [];
    let from = o0;
    for (let j = n0; j < n1; j++) {
      const wj = words(newC[j]);
      let pick = -1, score = 0.5;
      for (let i = from; i < o1; i++) { const s = jaccard(wj, words(oldC[i])); if (s > score || (pick < 0 && s === score)) { score = s; pick = i; } }   // of equals (✦) the first: the last would leave those between without a match
      alike.push(pick >= 0 ? pick : null);
      if (pick >= 0) from = pick + 1;
    }
    // A run as long on both sides is the same blocks edited in place, unless a block in it no
    // longer reads like the old block at its place but does like ANOTHER (one went in and one
    // went out, or two swapped): then in place would hand it the id of the block beside it.
    const inPlace = o1 - o0 === n1 - n0 && alike.every((i, k) => i == null || i === o0 + k ||
      jaccard(words(newC[n0 + k]), words(oldC[o0 + k])) >= 0.5);
    for (let k = 0; k < n1 - n0; k++) out[n0 + k] = inPlace ? o0 + k : alike[k];
  }
  // Moved blocks. `sure` marks a pairing of the same words (an anchor, a moved unchanged block,
  // or one grown beside any pairing, the edited first paragraph of a moved section too); a sure
  // pairing takes an old block from one that is not, never from another sure one.
  // (A repeated block - a ✦, a date line - paired in order is not sure: which one it is, the growth below says.)
  /** @type {boolean[]} */ const sure = newC.map(() => false);
  anchors.forEach(([, j]) => { sure[j] = true; });
  /** @type {Map<number, number>} */ const holder = new Map();
  out.forEach((i, j) => { if (i != null) holder.set(i, j); });
  /** @param {number} i @param {number} j */
  const take = (i, j) => {
    const h = holder.get(i);
    if (h !== undefined && h !== j) out[h] = null;
    if (out[j] != null && holder.get(/** @type {number} */ (out[j])) === j) holder.delete(/** @type {number} */ (out[j]));
    out[j] = i; holder.set(i, j); sure[j] = true;
  };
  const anchored = new Set(anchors.map(([i]) => i));
  pairs.forEach(([i, j]) => { if (!anchored.has(i) && !sure[j]) take(i, j); });
  // Forward first: a ✦ closes the section before it, so it goes with that one, the same way in
  // every version; then backward (a section's date line), then edited paragraphs too.
  for (const [dirs, alikeToo] of /** @type {Array<[number[], boolean]>} */ ([[[1], false], [[-1, 1], false], [[-1, 1], true]])) {
    for (let grew = true; grew;) {
      grew = false;
      for (let j = 0; j < newC.length; j++) {
        if (out[j] == null) continue;
        const i = /** @type {number} */ (out[j]);
        for (const d of dirs) {
          const oi = i + d, nj = j + d;
          if (oi < 0 || nj < 0 || oi >= oldC.length || nj >= newC.length || sure[nj]) continue;
          const h = holder.get(oi);
          if (oldC[oi] === newC[nj]) {
            if (h !== undefined && sure[h]) continue;
            take(oi, nj); grew = true;
          } else if (alikeToo && h === undefined && out[nj] == null && jaccard(words(newC[nj]), words(oldC[oi])) >= 0.5) {
            out[nj] = oi; holder.set(oi, nj); grew = true;   // an edited paragraph of the moved section
          }
        }
      }
    }
  }
  return out;
}

/**
 * The ids each list of a new version gets, carried from the old version by alignBlocks; a block
 * with no old block keeps an id it already has that nothing else holds, else takes the next free.
 * @param {Lists | null} before - the committed version (null: none)
 * @param {Lists} after
 * @param {Record<string, number>} lock - list path -> next free id (the committed lock's row)
 * @returns {{ ids: Map<string, number[]>, lock: Record<string, number> }}
 */
export function planIds(before, after, lock) {
  /** @type {Map<string, number[]>} */ const ids = new Map();
  /** @type {Record<string, number>} */ const next = { ...lock };
  for (const [path, list] of after) {
    const old = before ? before.get(path) : null;
    const al = old ? alignBlocks(old.map((x) => x.content), list.map((x) => x.content)) : list.map(() => null);
    const oldIds = new Set(old ? old.map(idOr) : []);
    /** @type {Array<number | null>} */ const got = al.map((i) => (i == null || !old ? null : idOr(old[i], i)));
    const used = new Set(/** @type {number[]} */ (got.filter((x) => x != null)));
    let free = Math.max(next[path] || 0, ...[...oldIds].map((x) => x + 1), 0);
    list.forEach((it, j) => {
      if (got[j] != null) return;
      if (it.bid != null && !used.has(it.bid) && !oldIds.has(it.bid) && it.bid >= (lock[path] || 0)) { got[j] = it.bid; used.add(it.bid); }
    });
    free = Math.max(free, ...[...used].map((x) => x + 1));
    list.forEach((_it, j) => { if (got[j] == null) { got[j] = free++; } });
    ids.set(path, /** @type {number[]} */ (got));
    next[path] = Math.max(next[path] || 0, free);
  }
  return { ids, lock: next };
}

/**
 * The first assignment: each block's id is its index, and each list's next free id is past the
 * longest the list has been (history: path -> longest length in any earlier version).
 * @param {Lists} lists @param {Record<string, number>} [history]
 */
export function epochIds(lists, history) {
  /** @type {Map<string, number[]>} */ const ids = new Map();
  /** @type {Record<string, number>} */ const lock = {};
  for (const [path, list] of lists) {
    ids.set(path, list.map((it, i) => (it.bid != null ? it.bid : i)));
    lock[path] = Math.max(list.length, (history && history[path]) || 0, ...list.map((it) => (it.bid != null ? it.bid + 1 : 0)));
  }
  return { ids, lock };
}

/**
 * The source with each block's id written in, in the file's own style (a quoted key where its
 * keys are quoted, on its own line where the block's first key is), only where the id is not
 * the block's index; a `bid` equal to its index comes out.
 * @param {string} src @param {Lists} lists @param {Map<string, number[]>} ids
 */
export function writeIds(src, lists, ids) {
  /** @type {Array<{ at: number, end: number, text: string }>} */ const edits = [];
  for (const [path, list] of lists) {
    const want = ids.get(path);
    if (!want) continue;
    list.forEach((it, j) => {
      const id = want[j];
      if (it.bidNode && id === j) {
        // The id is the index again: the key and what follows it up to the next key go.
        const props = it.node.properties, k = props.indexOf(it.bidNode);
        const end = k + 1 < props.length ? props[k + 1].start : it.node.end - 1;
        const start = k + 1 < props.length ? it.bidNode.start : (k > 0 ? props[k - 1].end : it.bidNode.start);
        edits.push({ at: start, end, text: '' });
        return;
      }
      if (it.bidNode) {
        if (it.bid !== id) edits.push({ at: it.bidNode.value.start, end: it.bidNode.value.end, text: String(id) });
        return;
      }
      if (id === j) return;
      const first = it.node.properties[0];
      if (!first) { edits.push({ at: it.node.start + 1, end: it.node.start + 1, text: '"bid": ' + id }); return; }
      const quoted = first.key.type !== 'Identifier';
      const sep = src.slice(first.key.end, first.value.start); // ': ' or ':'
      const key = (quoted ? '"bid"' : 'bid') + sep + id + ',';
      const gap = src.slice(it.node.start + 1, first.start);    // '' / ' ' / '\n    '
      edits.push({ at: first.start, end: first.start, text: key + (gap.includes('\n') ? gap : gap || '') });
    });
  }
  edits.sort((x, y) => y.at - x.at);
  let out = src;
  for (const e of edits) out = out.slice(0, e.at) + e.text + out.slice(e.end);
  return out;
}

/**
 * What is wrong with a version's ids against the committed one. A block with no `bid` carries
 * its index. Each block alignBlocks finds in the committed version (the pairing --assign carries
 * ids by) must carry that block's id; every other block, an id the list never had.
 * @param {Lists | null} before @param {Lists} after
 * @param {Record<string, number>} lockBefore @param {Record<string, number>} lockAfter
 * @returns {string[]}
 */
export function checkIds(before, after, lockBefore, lockAfter) {
  /** @type {string[]} */ const bad = [];
  const fix = ' (run node tools/block-ids.mjs --assign)';
  for (const [path, list] of after) {
    const got = list.map(idOr);
    /** @type {Map<number, number>} */ const seen = new Map();
    got.forEach((id, j) => {
      if (seen.has(id)) bad.push(path + ': id ' + id + ' is on two blocks (' + seen.get(id) + ' and ' + j + ')' + fix);
      seen.set(id, j);
    });
    if (!(path in lockAfter)) { bad.push(path + ': no row in ' + LOCK + fix); continue; }
    const top = Math.max(-1, ...got);
    if (lockAfter[path] <= top) bad.push(path + ': ' + LOCK + ' says the next free id is ' + lockAfter[path] + ' but id ' + top + ' is in use' + fix);
    if ((lockBefore[path] || 0) > lockAfter[path]) bad.push(path + ': the next free id went back from ' + lockBefore[path] + ' to ' + lockAfter[path] + ' (an id would be given twice)');
    const old = before ? before.get(path) : null;
    if (!old) continue;
    const oldIds = new Set(old.map(idOr));
    const al = alignBlocks(old.map((x) => x.content), list.map((x) => x.content));
    al.forEach((i, j) => {
      if (i != null && idOr(old[i], i) !== got[j]) {
        bad.push(path + ': block ' + j + ' is the committed block ' + i + ' (id ' + idOr(old[i], i) + ') but carries id ' + got[j] + fix);
      } else if (i == null && (oldIds.has(got[j]) || got[j] < (lockBefore[path] || 0))) {
        bad.push(path + ': new block ' + j + ' carries id ' + got[j] + ', which was used before (the next free id was ' + (lockBefore[path] || 0) + ')' + fix);
      }
    });
  }
  for (const path of Object.keys(lockBefore)) {
    if (!(path in lockAfter)) bad.push(path + ': its row left ' + LOCK + ' (an id would be given twice if the entry came back)');
  }
  return bad;
}

/* ── the command ─────────────────────────────────────────────────── */

/** @param {string[]} args */
const git = (args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 1 << 30 });
/** @param {string} src */
function readLock(src) { try { return src ? JSON.parse(src) : {}; } catch (_e) { return {}; } }
/** @param {Record<string, Record<string, number>>} lock */
function renderLock(lock) {
  const files = Object.keys(lock).sort();
  return '{\n' + files.map((f) => '  ' + JSON.stringify(f) + ': {\n' + Object.keys(lock[f]).map((p) => '    ' + JSON.stringify(p) + ': ' + lock[f][p]).join(',\n') + '\n  }').join(',\n') + '\n}\n';
}
/** @param {string} ref @param {string} path */
function show(ref, path) {
  try { return execFileSync('git', ['-C', root, 'show', ref + ':' + path], { encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (_e) { return null; }
}

/** path -> the longest that list has been in any version of the file in git history. @param {string} file */
function historyLengths(file) {
  /** @type {Record<string, number>} */ const out = {};
  const log = git(['log', '--follow', '--format=%H', '--name-only', '--', file]).split('\n').map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i + 1 < log.length; i++) {
    if (!/^[0-9a-f]{40}$/.test(log[i]) || /^[0-9a-f]{40}$/.test(log[i + 1])) continue;
    const src = show(log[i], log[i + 1]);
    if (!src) continue;
    let lists;
    try { lists = listsOf(src); } catch (_e) { continue; }
    for (const [p, l] of lists) out[p] = Math.max(out[p] || 0, l.length);
  }
  return out;
}

function main() {
  const argv = process.argv.slice(2);
  const files = git(['ls-files', DATA]).split('\n').filter((f) => KEYED.test(f));
  const lockPath = resolve(root, LOCK);
  if (argv.includes('--check')) {
    const bi = argv.indexOf('--base');
    const base = bi >= 0 ? argv[bi + 1] : null;
    const ref = base || 'HEAD';
    const lockBeforeAll = readLock(show(ref, LOCK) || '');
    const lockAfterAll = readLock(base ? (existsSync(lockPath) ? readFileSync(lockPath, 'utf8') : '') : (show('', LOCK) || ''));
    const changed = base ? git(['diff', '--name-only', base, '--']).split('\n') : git(['diff', '--cached', '--name-only']).split('\n');
    const lockChanged = changed.includes(LOCK);
    const todo = files.filter((f) => lockChanged || changed.includes(f));
    let bad = 0;
    for (const f of todo) {
      const now = base ? (existsSync(resolve(root, f)) ? readFileSync(resolve(root, f), 'utf8') : null) : show('', f);
      if (now == null) continue;
      const was = show(ref, f);
      const name = basename(f);
      const problems = checkIds(was ? listsOf(was) : null, listsOf(now), lockBeforeAll[name] || {}, lockAfterAll[name] || {});
      problems.forEach((p) => { bad++; console.log('[block-ids] ' + name + ': ' + p); });
    }
    if (bad) { console.log('[block-ids] FAIL: a block id changed, was given twice or is missing; a mark on that block would land on other words.'); return 1; }
    console.log('[block-ids] ok - ' + todo.length + ' keyed file(s)');
    return 0;
  }
  const epoch = argv.includes('--epoch');
  if (!epoch && !argv.includes('--assign')) { console.log('usage: node tools/block-ids.mjs --assign | --epoch | --check [--base REF]'); return 2; }
  const lockAll = readLock(existsSync(lockPath) ? readFileSync(lockPath, 'utf8') : '');
  const headLock = readLock(show('HEAD', LOCK) || '');
  let changedFiles = 0;
  for (const f of files) {
    const name = basename(f);
    const src = readFileSync(resolve(root, f), 'utf8');
    const lists = listsOf(src);
    let plan;
    if (epoch) plan = epochIds(lists, historyLengths(f));
    else {
      const was = show('HEAD', f);
      plan = planIds(was ? listsOf(was) : null, lists, headLock[name] || {});
    }
    // Rows of entries that left the file stay: their ids are spent.
    lockAll[name] = { ...(headLock[name] || {}), ...(lockAll[name] || {}), ...plan.lock };
    const out = writeIds(src, lists, plan.ids);
    if (out !== src) {
      // The ids went in where the plan said: read them back before writing anything.
      const back = listsOf(out);
      for (const [p, l] of back) {
        const want = plan.ids.get(p);
        if (want && l.some((it, j) => idOr(it, j) !== want[j])) throw new Error('[block-ids] ' + name + ' ' + p + ': ids did not read back as written');
      }
      writeFileSync(resolve(root, f), out);
      changedFiles++;
    }
  }
  writeFileSync(lockPath, renderLock(lockAll));
  console.log('[block-ids] ' + (epoch ? 'epoch' : 'assign') + ': ' + changedFiles + ' file(s) written, lock ' + LOCK);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main());
