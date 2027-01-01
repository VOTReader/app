/**
 * What's new — the reader-facing changes behind an update, in plain words (up1, 2026-10-23).
 *
 * Corbin, 10-23: "VOTReader has been flashing 'VOTReader was just updated' at me all day long." The app says "Updated · What's new" at most once per release, opening a
 * plain list of what changed for the reader (utils/update-toast.js, WhatsNewSheet). This builds that list:
 *
 *   - only what a commit says for the reader itself: a body line `What's new: <words>` (one line each, any number);
 *     `What's new: none` or no such line keeps the commit out. A subject never speaks (audit 2026-12-07 C2: subjects
 *     put hub, walk and engine words in front of readers, 8 of the 100 live lines);
 *   - a release may say it as a whole: a commit with `What's new (release): <words>` lines (a long branch landing at
 *     once, vot-ui 2026-11-16: 343 commits of work-in-progress subjects) makes those lines the release's whole list,
 *     in place of the lines of every commit before it (a feat or fix after the newest release commit still speaks for
 *     itself: the APK reads the newest 300 commits, and one release commit there froze its list from 11-17, audit
 *     2026-11-23 release-pipeline-n2). Items already published are kept as before, but for those of the days it names:
 *     `What's new (release since 2026-12-20): <words>` stands for everything from that day on. (Corbin, 2026-12-23: "Make
 *     sure you're not adding too much explanatory prose of your own into my app, only tight explanations." The list had
 *     100 lines from three days.) A line is a few words, and only for what most readers will notice;
 *   - never in test or tool words (audit 2026-11-23 pipeline-3): a clause naming a walk (e2e-), a browser store or
 *     event, a contrast ratio, a kit class or a code name is dropped, and a line whose lead clause is one goes whole.
 *     Items already published are cleaned the same way at each deploy.
 *
 * Output: { generated, since, from: 'trailers', items: [{ t, text }] }, newest first, at most MAX_ITEMS. `t` is the
 * commit time (epoch ms); the app shows the items newer than the last ones it showed (or, the first time, newer than
 * `since`). The deploy adds to the live file's items only when that file says `from: 'trailers'`: an older file's
 * items came from subjects and are dropped whole.
 *
 * Usage:
 *   Deploy (deploy-web.yml's build job): REPO=owner/name GH_TOKEN=... BASE=<live sha> HEAD=<sha> \
 *     node tools/whats-new.mjs --compare --prev <live whats-new.json or nothing> --out _site/whats-new.json
 *     (the commits GitHub's compare lists between what is live and what is about to be, added to what the live file
 *     already lists; a failure keeps the live file's items and never fails the deploy)
 *   APK (app/build.gradle.kts, every build): node tools/whats-new.mjs --git --out <generated assets>/whats-new.json
 *     (the newest commits of the local history; the app shows those newer than the build the phone had)
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const MAX_ITEMS = 100;
/** What this rule writes into its file: the deploy carries on only a file that says it. */
export const SOURCE = 'trailers';

/**
 * The plain-words lines one commit message gives the reader: its own `What's new:` lines, or none.
 * @param {string} message the whole commit message
 * @returns {string[]}
 */
export function linesOf(message) {
  const text = String(message || '').replace(/\r\n/g, '\n');
  const own = [...text.matchAll(/^What's new:\s*(.+?)\s*$/gim)].map((m) => m[1]);
  if (own.some((l) => /^none\.?$/i.test(l))) return [];
  return own.map(readerLine).filter(Boolean);
}

// Names a reader knows that look like code names (camelCase or an inner capital).
const KNOWN_NAMES = new Set(['iPhone', 'iPhones', 'iPad', 'iPads', 'iOS', 'iPadOS', 'macOS', 'YouTube', 'GitHub', 'WhatsApp',
  'PayPal', 'JavaScript', 'PowerPoint', 'OneDrive', 'LibreOffice', 'eBook', 'eBooks', 'YahuShua', 'HaMashiach']);
/** Test and tool words: a walk, a browser store or event, a contrast ratio, a kit class or token (text-1), lane work names. */
const JARGON = [/\be2e\b|\be2e-/i, /\b(?:localStorage|sessionStorage|IndexedDB|contextmenu|pointerdown|pointerup|touchstart|touchend|useEffect|useState)\b/i,
  /\b\d+(?:\.\d+)?:1\b/, /(?:^|[\s(])\.?ui-[a-z]/, /\bhunt\b/i, /^pass \d+\b/i, /\bkit\b/i, /\b[a-z]+-\d+\b/, /\brefuter\b|\breview round\b/i];
/** @param {string} clause */
function isJargon(clause) {
  if (JARGON.some((re) => re.test(clause))) return true;
  // a code name: camelCase (historyStore) or an inner capital (HistoryStore, ConfirmStrip), not a name a reader knows
  for (const m of clause.matchAll(/\b(?:[a-z]+[A-Z]|[A-Z][a-z]+[A-Z])[A-Za-z]*\b/g)) if (!KNOWN_NAMES.has(m[0])) return true;
  return false;
}

/**
 * One line as a reader sees it: clauses (split at "; ") in test or tool words dropped, none at all when the lead
 * clause is one, then a plain sentence. Applied to new lines and to items already published.
 * @param {string} s
 * @returns {string}
 */
export function readerLine(s) {
  const clauses = String(s || '').replace(/\s+/g, ' ').trim().split(/;\s+/);
  if (!clauses[0] || isJargon(clauses[0])) return '';
  return sentence(clauses.filter((c) => c && !isJargon(c)).join('; '));
}

/**
 * A commit's `What's new (release):` lines: when any commit in a range has them, they are the range's whole list.
 * @param {string} message
 * @returns {string[]}
 */
export function releaseLinesOf(message) {
  const text = String(message || '').replace(/\r\n/g, '\n');
  return [...text.matchAll(/^What's new \(release(?: since \d{4}-\d\d-\d\d)?\):\s*(.+?)\s*$/gim)].map((m) => sentence(m[1])).filter(Boolean);
}

/** The day from which a release's list stands for all before it (epoch ms), or null. @param {string} message */
export function releaseSinceOf(message) {
  const m = /^What's new \(release since (\d{4}-\d\d-\d\d)\):/im.exec(String(message || ''));
  return m ? Date.parse(m[1] + 'T00:00:00-07:00') : null;   // Denver's day
}

/**
 * The items an earlier file holds that may carry on: only those this rule wrote (`from: 'trailers'`).
 * @param {any} doc the live whats-new.json, or nothing
 * @returns {{ t: number, text: string }[]}
 */
export function prevItemsOf(doc) {
  if (!doc || doc.from !== SOURCE || !Array.isArray(doc.items)) return [];
  return doc.items.map((/** @type {any} */ i) => (i && /^IP(hone|ad)/.test(i.text) ? { ...i, text: 'i' + i.text.slice(1) } : i));   // published with a capital I on 2026-12-24
}

/** Lines already in the commits, in the app's own words (docs/WORDS.md: American spelling, no arrows); '' takes a line out. */
const REWORDED = [['misspelt', 'misspelled'], ['Settings > Reading > Poetry in lines sets', 'Poetry in lines, in Settings under Reading, sets'],
  ['“My son died last night” opens its comfort in Search', '']];

/** Capitalised, one line, its quotes curly, ending in a full stop (a question or an exclamation keeps its own mark). @param {string} s */
function sentence(s) {
  let t = String(s || '').replace(/\s+/g, ' ').trim().replace(/[.;:,\s]+$/, '').replace(/"([^"]*)"/g, '“$1”').replace(/'/g, '’');
  for (const [from, to] of REWORDED) t = t.replace(from, to);
  if (!t) return '';
  return (/^i[A-Z]/.test(t) ? t : t[0].toUpperCase() + t.slice(1)) + (/[?!]$/.test(t) ? '' : '.');   // iPhone and iPad keep their own small i
}

/**
 * The items for a list of commits, newest first, the same words once.
 * @param {{ t: number, message: string }[]} commits any order
 * @param {{ t: number, text: string }[]} [prev] items already published
 */
export function buildItems(commits, prev = []) {
  /** @type {{ t: number, text: string }[]} */
  const fresh = [];
  const release = commits.filter((c) => releaseLinesOf(c.message).length);
  // A release that says it as a whole: its lines, newest first in the order written (each a millisecond apart), stand
  // for every commit before it; a commit after the newest release commit still speaks for itself.
  for (const c of release) releaseLinesOf(c.message).forEach((text, i) => fresh.push({ t: (Number(c.t) || 0) - i, text }));
  const cut = release.length ? Math.max(...release.map((c) => Number(c.t) || 0)) : -Infinity;
  for (const c of commits) {
    if (!((Number(c.t) || 0) > cut)) continue;
    for (const text of linesOf(c.message)) fresh.push({ t: Number(c.t) || 0, text });
  }
  const old = (Array.isArray(prev) ? prev : [])
    .filter((i) => i && typeof i.text === 'string')
    .map((i) => ({ t: i.t, text: readerLine(i.text) }))
    .filter((i) => i.text);
  const all = [...fresh, ...old].filter((i) => i && typeof i.text === 'string' && Number.isFinite(i.t));
  const spans = release.map((c) => ({ from: releaseSinceOf(c.message), to: (Number(c.t) || 0) - releaseLinesOf(c.message).length })).filter((s) => s.from !== null);
  all.sort((a, b) => b.t - a.t);
  const seen = new Set();
  const out = [];
  for (const i of all) {
    if (spans.some((s) => i.t >= /** @type {number} */ (s.from) && i.t <= s.to)) continue;   // a release says it now
    const k = i.text.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ t: i.t, text: i.text });
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

async function compareCommits(repo, base, head, token) {
  const res = await fetch(`https://api.github.com/repos/${repo}/compare/${base}...${head}`, {
    headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!res.ok) throw new Error(`compare ${base}...${head}: HTTP ${res.status}`);
  const d = await res.json();
  const commits = (d.commits || []).map((c) => ({ t: Date.parse(c.commit.committer.date), message: c.commit.message }));
  const since = d.base_commit ? Date.parse(d.base_commit.commit.committer.date) : null;
  return { commits, since };
}

function gitCommits(n) {
  const out = execFileSync('git', ['log', `-n${n}`, '--format=%ct%x1f%B%x1e'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out.split('\x1e').map((r) => r.trim()).filter(Boolean).map((r) => {
    const [ct, ...rest] = r.split('\x1f');
    return { t: Number(ct) * 1000, message: rest.join('\x1f') };
  });
}

function readJson(p) {
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch (_e) { return null; }
}

async function main() {
  const args = process.argv.slice(2);
  const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const out = arg('--out');
  if (!out) { console.error('usage: whats-new.mjs (--compare | --git) [--prev file] --out file'); process.exit(2); }
  const prev = readJson(arg('--prev') || '') || {};
  const prevItems = prevItemsOf(prev);
  /** @type {{ generated: string, since: number | null, from: string, items: { t: number, text: string }[] }} */
  let doc;
  try {
    if (args.includes('--git')) {
      doc = { generated: new Date().toISOString(), since: null, from: SOURCE, items: buildItems(gitCommits(300)) };
    } else {
      const { REPO, GH_TOKEN, BASE, HEAD } = process.env;
      if (!REPO || !HEAD) throw new Error('REPO and HEAD are needed');
      const { commits, since } = BASE ? await compareCommits(REPO, BASE, HEAD, GH_TOKEN) : { commits: [], since: null };
      doc = { generated: new Date().toISOString(), since, from: SOURCE, items: buildItems(commits, prevItems) };
    }
  } catch (e) {
    // Never fail a deploy or a build over the notes: keep what was there (the app then shows nothing new).
    console.error('whats-new: ' + ((e && e.message) || e) + ' - keeping the previous items');
    doc = { generated: new Date().toISOString(), since: Number(prev.since) || null, from: SOURCE, items: prevItems.slice(0, MAX_ITEMS) };
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(doc) + '\n');
  console.error(`whats-new: ${doc.items.length} item(s) -> ${out}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
