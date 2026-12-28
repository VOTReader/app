/**
 * Address stage, proof 2a (owning chat's ruling, 2026-12-15): a key a reader already holds names
 * the block it was made on.
 *
 * Every build before the address stage keyed a mark by its block's POSITION in the corpus that
 * build shipped. Since the address stage a key's number is the block's id (utils/hl-keys.js
 * blockId; tools/block-ids.mjs). So for every version of every keyed data file in git history,
 * and every block of that version that is still in today's corpus (paired by content, the way
 * block-ids --assign pairs them: alignBlocks), the block's old position must either BE its id
 * today, or the move old position -> id must be in stores/mark-shifts.js, along which
 * stores/corpus-mark-remap.js moves a mark whose words confirm it. Anything else is a gap: a mark
 * made on that version sits on other words today and nothing brings it back.
 *
 * Reported beside the proof, not part of it: blocks of an old version that today's corpus no
 * longer holds (removed, or rewritten past recognition) whose old position is an id some other
 * block carries today (a mark there now paints on that block's words).
 *
 * Usage: node tools/mark-history-proof.mjs [--json]     exit 1 on any gap
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listsOf, alignBlocks, KEYED } from './block-ids.mjs';
import { kindOf } from './gen-mark-shifts.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = 'app/src/main/assets/src/data/';
const SHIFTS = 'app/src/main/assets/src/stores/mark-shifts.js';

const git = (/** @type {string[]} */ args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'] });

/** Whether this checkout holds the history (a CI clone is shallow). */
export function hasHistory() {
  try { return git(['rev-parse', '--is-shallow-repository']).trim() === 'false'; } catch (_e) { return false; }
}

/** The committed MARK_SHIFTS: prefix -> Set of "old,new". */
function shiftsSet() {
  const m = /export const MARK_SHIFTS = (\{[\s\S]*?\n\});/.exec(readFileSync(resolve(root, SHIFTS), 'utf8'));
  /** @type {Record<string, number[]>} */ const raw = m ? JSON.parse(m[1].replace(/,\n\}$/, '\n}')) : {};
  /** @type {Map<string, Set<string>>} */ const out = new Map();
  for (const p of Object.keys(raw)) {
    const s = new Set();
    for (let i = 0; i + 1 < raw[p].length; i += 2) s.add(raw[p][i] + ',' + raw[p][i + 1]);
    out.set(p, s);
  }
  return out;
}

/**
 * The proof over every version in git history.
 * @returns {{ files: number, versions: number, unread: string[], entries: number, pairs: number,
 *   moved: number, listed: number, gaps: string[], orphans: string[], firstVersion: string }}
 */
export function proveHistory() {
  const shifts = shiftsSet();
  const files = git(['ls-files', DATA]).split('\n').filter((f) => KEYED.test(f));
  const res = { files: files.length, versions: 0, unread: /** @type {string[]} */ ([]), entries: 0, pairs: 0, moved: 0, listed: 0,
    gaps: /** @type {string[]} */ ([]), orphans: /** @type {string[]} */ ([]), firstVersion: '' };
  /** @type {Set<string>} */ const entriesSeen = new Set();
  let oldest = Infinity;
  for (const file of files) {
    const kind = kindOf(file);
    const head = listsOf(readFileSync(resolve(root, file), 'utf8'));
    const log = git(['log', '--follow', '--format=%H %ct', '--name-only', '--', file]).split('\n').map((l) => l.trim()).filter(Boolean);
    for (let i = 0; i + 1 < log.length; i++) {
      const hm = /^([0-9a-f]{40}) (\d+)$/.exec(log[i]);
      if (!hm || /^[0-9a-f]{40} \d+$/.test(log[i + 1])) continue;
      const [sha, ct, path] = [hm[1], Number(hm[2]), log[i + 1]];
      let src;
      try { src = git(['show', sha + ':' + path]); } catch (_e) { res.unread.push(sha.slice(0, 9) + ' ' + path + ' (not in the tree)'); continue; }
      let old;
      try { old = listsOf(src); } catch (_e) { res.unread.push(sha.slice(0, 9) + ' ' + path + ' (does not parse)'); continue; }
      res.versions++;
      if (ct < oldest) { oldest = ct; res.firstVersion = sha.slice(0, 9) + ' ' + new Date(ct * 1000).toISOString().slice(0, 10); }
      for (const [p, oldList] of old) {
        const now = head.get(p);
        if (!now) continue;
        entriesSeen.add(basename(file) + ' ' + p);
        const prefix = kind + ':' + p + ':';
        const ids = now.map((it, j) => (it.bid != null ? it.bid : j));
        // the key the old version gave each block: its id if it carried one, else its position
        const oldKey = oldList.map((it, k) => (it.bid != null ? it.bid : k));
        const al = alignBlocks(oldList.map((x) => x.content), now.map((x) => x.content));
        /** @type {Set<number>} */ const kept = new Set();
        al.forEach((k, j) => {
          if (k == null) return;
          kept.add(k);
          res.pairs++;
          if (oldKey[k] === ids[j]) return;
          res.moved++;
          const listed = shifts.get(prefix);
          if (listed && listed.has(oldKey[k] + ',' + ids[j])) { res.listed++; return; }
          res.gaps.push(sha.slice(0, 9) + ' ' + basename(file) + ' ' + prefix + oldKey[k] + ' -> ' + ids[j]);
        });
        const idSet = new Set(ids);
        oldList.forEach((_it, k) => {
          if (!kept.has(k) && idSet.has(oldKey[k])) res.orphans.push(sha.slice(0, 9) + ' ' + basename(file) + ' ' + prefix + oldKey[k]);
        });
      }
    }
  }
  res.entries = entriesSeen.size;
  return res;
}

/* What the first run found, ruled frozen (owning chat, 2026-12-15): one version, e714e51e6 (Answers' first, live 2026-09-22
   to 09-25), one entry: 48 blocks c62 moved that MARK_SHIFTS cannot list, because their words repeat in the entry or c62
   edited them. The remap's word check (stores/corpus-mark-remap.js place) already declines to move a mark it cannot confirm.
   Any other gap is new: list the move in stores/mark-shifts.js or keep the block's id. */
const KNOWN = { start: 'e714e51e6 answers.js wtlb:regarding-spiritual-gifts:', count: 48 };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!hasHistory()) { console.log('[mark-history] this clone is shallow: no history to prove against'); process.exit(0); }
  const r = proveHistory();
  const fresh = r.gaps.filter((g) => !g.startsWith(KNOWN.start));
  const wrong = fresh.length || r.unread.length || r.gaps.length - fresh.length !== KNOWN.count || r.versions < 109;
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 1));
  else {
    console.log('[mark-history] ' + r.files + ' files, ' + r.versions + ' versions (oldest ' + r.firstVersion + '), ' + r.entries + ' entries, ' +
      r.pairs + ' kept blocks, ' + r.moved + ' at another key (' + r.listed + ' listed in MARK_SHIFTS), ' + r.gaps.length + ' gaps; ' +
      r.orphans.length + ' removed-block keys another block now carries; ' + r.unread.length + ' versions unread');
    fresh.slice(0, 40).forEach((g) => console.log('  GAP ' + g + ' - a mark made on that version lands on other words'));
    if (r.gaps.length - fresh.length !== KNOWN.count) console.log('  the known gaps are ' + (r.gaps.length - fresh.length) + ', not ' + KNOWN.count);
    r.unread.forEach((u) => console.log('  unread ' + u));
  }
  process.exit(wrong ? 1 : 0);
}
