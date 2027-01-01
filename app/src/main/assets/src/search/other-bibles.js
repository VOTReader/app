/* ═══════════════════════════════════════════════════════════════════════
   search/other-bibles.js — what another translation words as typed, in its place on the page (2026-12-31)
   ═══════════════════════════════════════════════════════════════════════
   Corbin (2026-12-31): "Searches should also sprawl across all translations ... if there's a word for word match for a
   different translation, that's okay and expected and should be handled with grace, maybe displaying that particular
   search (both in results and after opening) in their searched translation".

   The search itself reads the reader's own Bible (and the KJV's words, kjv-twin.js). Beside it every English translation of
   the app is asked for the typed line (wordings.js, on the search worker), and what they find goes into the finished list:
     - the line word for word, or with its slips, as a Bible not here has it (align.js): first of all, when no verse of his own
       says it, before the letters that quote it;
     - a phrase, or a few words: after his own Bible's verses that have it, before those that do not. A letter keeps its place.
   Such a result carries `wording`, the translation, and `words`, the verse in it: its card shows them, and it opens in that
   translation for the visit (utils/found-in.js). A search that asks for a place, a command or a date asks nobody.
   ═══════════════════════════════════════════════════════════════════════ */

import { searchWorker } from './worker-client.js';
import { KEPT_MS } from './wordings.js';
import { alignClasses, alignScore } from './align.js';
import { REPRINT_KINDS } from './ranking.js';
import { asLine, standing } from './worth.js';
import { lineAsCompared, textAsCompared, asTyped, printsAs, namesIn } from './compared.js';

/** @typedef {import('./wordings.js').Ask} Ask */
/** @typedef {import('./wordings.js').Answer} Answer */
/** @typedef {{ place: [string, number, number], in: string, text: string, how: 'line'|'near'|'words', cov: number, span: number, stands: number, names: string[] }} Other
 *   a verse, the translation it is shown in and its text there; `cov`: how much of the line it holds; `span`: the words the typed ones stand in; `stands`: what it counts that they stand there by themselves (worth.js);
 *   `names`: His Name as it is printed there, when the line says it */

/** Typed words, at least, for a line to be looked for with its slips. */
const NEAR_MIN = 5, TELLING_MIN = 3;
/** A question says less than its words ("who can eat the passover"). */
const ASKS = /^(?:who|what|which|why|how|where|when)$/;
/** ...and is one by its second word ("when is Jesus coming back", not "when I consider"): a verse that says it asks as well. */
const ASKED = /^(?:is|are|was|were|do|does|did|will|shall|can|could|should|would|may|might|must|has|have|had|long|many|much|often)$/;
/** How much of a line a wording holds to be the line with its slips; as far ahead of every other verse as this, unless it holds this
 *  much, which a line of few telling words has to; and the share of its words another has to say the same. */
const NEAR_HELD = 0.75, NEAR_CLEAR = 0.1, NEAR_SURE = 0.9, FEW = 3, SAME_SAYING = 0.6, NEAR_MOST = 3;
/** Two that hold as much; and his own Bible's holding so little less that the search has it already. */
const ALIKE = 0.02, NEAR_OWN = 0.1;
/** As far down the list as his own Bible's verses that say it are looked for. */
const PAGE = 100;
/** Of the verses that say a line, those that lead the page. */
const LINES_LEAD = 5;
/** The words apart are the line with gaps when they stand this close; scattered, they add a few verses below his own first ones. */
const GAPS = 2, WORDS_FROM = 5, WORDS_MOST = 3;
/** How much of a verse a line is to be the verse. */
const WHOLE = 0.8;
/** A word or two in a row is a subject, and his own search's first verses for it stay the first. */
const SUBJECT_FROM = 10;
/** The longest a search waits for the Bibles to be read, once, and for an answer when they are. */
const READ_WAIT_MS = 2000, ANSWER_WAIT_MS = 500;

/** @type {string|null} */ let url = null;
/** @type {{ find: (ask: Ask) => Answer }|null} read in this page (node: the bench and the tests) */ let here = null;
/** What the worker holds: 'none', being 'read', or 'ready'. */ let held = 'none';
let waited = false, lastAsk = 0;
/** The last question whose answer did not come in time: asked again, it is there. @type {{ key: string, answer: Promise<Answer|null> }|null} */ let late = null;

/** The file (ui/_entry-d.js). @param {string|null} u */
export function setWordingsSource(u) { url = u || null; held = 'none'; waited = false; late = null; }
/** The Bibles read already: whoever has no worker. @param {{ find: (ask: Ask) => Answer }|null} b */
export function setWordings(b) { here = b; }

/** @param {Partial<Ask>} ask @returns {Promise<Answer|null>} */
function askWorker(ask) {
  const w = url && typeof document !== 'undefined' ? searchWorker() : null;
  if (!w) return Promise.resolve(null);
  if (held === 'none' || Date.now() - lastAsk > KEPT_MS) held = 'read';
  lastAsk = Date.now();
  const file = String(new URL(/** @type {string} */ (url), document.baseURI));
  return w.request('wordings', { url: file, ask }).then((m) => { if (held !== 'ready') void dropOlder(file); held = 'ready'; return m.answer; }, () => { held = 'none'; return null; });
}
/** The file of an earlier build goes once this one is read: the meaning files' lists do not name it (semantic.js pruneStored). @param {string} file */
async function dropOlder(file) {
  try {
    const c = await caches.open('vot-semantic-v1');
    for (const r of await c.keys()) if (r.url.includes('/wordings-') && r.url !== file) await c.delete(r);
  } catch { /* no store: nothing is kept */ }
}
/** Search is open: the worker reads the Bibles, and lets them go when nobody has searched for a while. */
export function readyWordings() { if (!here) void askWorker({}); }
/** Resolves when the answer that came too late is there: true, and the same search has it; false when it will not come. */
export function whenWordings() { return late ? late.answer.then(Boolean) : Promise.resolve(false); }

/**
 * Asks the other translations for the typed line. What comes back waits for their answer, and is called when the search's own
 * list is there: the wait begins with something to show. `late`: it did not come in time (whenWordings).
 * @param {Omit<Ask, 'forms'>} asked @param {any} [lexicon]  the words readers trade for one another (lexicon.js) @param {Set<string>} [quiet]  the words that say nothing in a question ("who", "can")
 * @returns {((signal?: { aborted: boolean }) => Promise<{ found: Other[], late?: boolean }>)|null}
 */
export function askOthers(asked, lexicon = null, quiet = new Set(asked.small)) {
  // (a "the" begun tells nothing, and no Bible is told by one: "in the beginning was th" was the Geneva's, "was that Word")
  const ask = { ...asked, typed: asked.typed.replace(/\s+th?$/i, '') };
  const line = lineAsCompared(ask.typed), small = new Set(ask.small);
  if (!line.length) return null;
  const tells = ASKS.test(line[0]) ? quiet : small;
  const cls = line.length >= NEAR_MIN && line.filter((w) => !tells.has(w)).length >= TELLING_MIN ? alignClasses(line, { stop: small, lexicon }) : null;
  const all = { ...ask, forms: cls ? cls.anchor.map((s, i) => [...s, ...cls.lexAnchor[i]]) : undefined };
  const key = JSON.stringify(all), answer = late && late.key === key ? late.answer : here ? Promise.resolve(here.find(all)) : askWorker(all);
  if (!here && held === 'none') return null;
  return async (signal) => {
    // (a word or two is no line: it does not wait for the Bibles to be read, and a line does once)
    const wait = here || held === 'ready' ? ANSWER_WAIT_MS : waited || line.length < 3 ? 0 : READ_WAIT_MS;
    /** @type {any} */ let timer = 0;
    const got = await Promise.race([answer, new Promise((done) => { timer = setTimeout(() => done('late'), wait); })]);
    clearTimeout(timer);
    if (got === 'late') { if (wait && !(signal && signal.aborted)) waited = true; late = { key, answer }; return { found: [], late: true }; }
    return { found: got ? shownIn(ask, line, cls, /** @type {Answer} */ (got)) : [] };
  };
}

/** Each verse found, in the Bible it is shown in. @param {Omit<Ask, 'forms'>} ask @param {string[]} line @param {any} cls @param {Answer} a @returns {Other[]} */
function shownIn(ask, line, cls, a) {
  const raw = asTyped(ask.typed), his = (/** @type {string} */ e) => (e === ask.own || e === ask.ownNew ? 1 : 0);
  /** Of what they say there, the one printing most of it as he typed it ("thy", "Yahweh"), then his own, then the best known.
   *  @param {import('./wordings.js').Found} v @param {Other['how']} how @param {Array<{ say: import('./wordings.js').Say, cov: number }>} [says] */
  const pick = (v, how, says = v.says.map((say) => ({ say, cov: 1 }))) => {
    const x = says.map((s) => ({ ...s, as: printsAs(raw, s.say[1].split(' ').slice(s.say[2], s.say[3]), !!his(s.say[0])) })).sort((p, q) => q.as - p.as || his(q.say[0]) - his(p.say[0]))[0];
    // (a word printed in two is one there: wordings.js)
    const [, text, a, z] = x.say, words = text.split(' ');
    return { place: v.place, in: x.say[0], text: text.replace(/\u00a0/g, ' '), how, cov: x.cov, span: z - a, stands: standing(words.slice(0, a).join(' '), words.slice(a, z).join(' ')), names: namesIn(line, text) };
  };
  if (a.line.length) return a.line.map((v) => pick(v, 'line'));
  // THE LINE WITH ITS SLIPS: one verse far ahead of every other, or a few that say the same (the gospels); one his own Bible words
  // as nearly is found and ranked by the search itself
  /** @type {Array<Other & { mass: number, toks: string[] }>} */ const near = [];
  const w = Float64Array.from(a.weight);
  const enough = line.filter((x) => !ask.small.includes(x)).length > FEW ? NEAR_HELD : NEAR_SURE, asked = ASKS.test(line[0]) && ASKED.test(line[1]);
  let own = 0;
  for (const v of cls ? a.near : []) {
    const says = v.says.map((say) => {
      const t = textAsCompared(say[1].split(' ')), s = alignScore(t.toks, line, w, cls);
      return { say: /** @type {import('./wordings.js').Say} */ ([say[0], say[1], t.at[s.start] || 0, (t.at[s.end - 1] || 0) + 1]), cov: s.cov, toks: t.toks.slice(s.start, s.end) };
    });
    const best = says.reduce((x, y) => (y.cov > x.cov ? y : x));
    for (const x of says) if (his(x.say[0])) own = Math.max(own, x.cov);
    if (asked && best.cov < NEAR_SURE && !/[?!]/.test(best.say[1])) continue;
    near.push({ ...pick(v, 'near', says.filter((x) => best.cov - x.cov <= ALIKE)), cov: best.cov, mass: v.mass, toks: best.toks });
  }
  near.sort((x, y) => y.cov - x.cov || y.mass - x.mass);
  const first = near[0];
  if (first && first.cov >= enough) {
    // (one with more of the words is as near from further away: "peter jesus love feed my sheep" is no line of the verse with the lambs)
    const said = new Set(first.toks), as = near.filter((x) => first.cov - x.cov < NEAR_CLEAR + Math.max(0, x.mass - first.mass)), same = as.filter((x) => x === first || x.toks.filter((t) => said.has(t)).length >= said.size * SAME_SAYING);
    if (own > first.cov - NEAR_OWN || (first.cov < NEAR_SURE && same.length < as.length)) return [];
    return same.slice(0, NEAR_MOST);
  }
  // (a line's words apart say less than the line said nearly so; those standing together come first)
  return a.words.map((v) => pick(v, 'words')).sort((x, y) => x.span - y.span);
}

/**
 * The finished list with what the others found in it. His own list keeps its order, every letter its place; the others' verses come
 * among his after the last of them that says it, and what leads the whole page is said below.
 * @param {any[]} results @param {Other[]} found
 * @param {{ long: boolean, few: boolean, aside?: boolean, words: number, telling: number, lacks: ''|'verses'|'texts', own: (place: [string, number, number]) => string, key: (e: any) => string, keyOf: (place: [string, number, number]) => string, entry: (f: Other) => any,
 *   holds: (e: any) => boolean, all: (e: any) => boolean, worth: (place: [string, number, number]) => number, begins: (text: string, place: [string, number, number]) => number }} eng
 *   `long`: a line, more than a phrase; `few`: a word or two; `aside`: the name of a story, and none of them is in it; `words`, `telling`: how many, and those that say something; `lacks`: a typed word is in none of his texts, or in letters and no verse; `own`: the Bible he reads there;
 *   `entry`: the verse as a result, when the list has none of it; `holds`: a text says the line; `all`: a verse has every typed word; `worth`: how much a verse is read; `begins`: how many words a text has from the line on that it begins with, 0 when it does not
 * @returns {any[]}
 */
export function withOthers(results, found, eng) {
  const how = found[0].how, isVerse = (/** @type {any} */ e) => e.doc.kind === 'verse';
  const says = (/** @type {any} */ e) => isVerse(e) && (how === 'words' ? eng.all(e) : eng.holds(e));
  // words apart: a line with gaps, or one with a word his texts have not, else only a few verses more
  const line = how !== 'words' || !!eng.lacks || (eng.telling > FEW - 1 && found[0].span <= eng.words + GAPS);
  if (!line && eng.telling < FEW) return results;
  const at = new Map(results.map((e, i) => [eng.key(e), i])), own = new Set(results.slice(0, PAGE).filter(says));
  /** @type {Map<any, any>} his own Bible's that say it, in another's words */ const worded = new Map();
  // the words standing nearest together first, then the most read (the near ones are in order)
  const by = how === 'near' ? found : found.map((f) => ({ f, s: how === 'words' ? f.span : 0, w: how === 'line' ? asLine(eng.worth(f.place), f.span, eng.begins(f.text, f.place) || f.text.split(/\s+/).length, !!eng.begins(f.text, f.place), f.stands) : eng.worth(f.place) })).sort((a, b) => a.s - b.s || b.w - a.w).map((x) => x.f);
  /** @type {Array<{ e: any, base: any }>} */ const others = [];
  for (const f of line ? by : by.slice(0, WORDS_MOST)) {
    const i = at.get(eng.keyOf(f.place)), base = i === undefined ? eng.entry(f) : results[i];
    if (!base) continue;
    const { byMeaning: _byMeaning, kjvWording: _kjvWording, ...e } = base;
    if (line && f.in !== eng.own(f.place)) Object.assign(e, { wording: f.in, words: f.text, terms: [...(e.terms || []), ...f.names] });
    if (how !== 'words') e.close = true;
    if (how === 'line') e.says = true;
    if (own.has(base)) { worded.set(base, e); continue; }
    others.push({ e, base });
  }
  // a verse that is the line and no more ("Thou shalt not kill.") is the one meant, before his own that only have it in them ("You shall not kill them")
  const whole = (/** @type {string} */ t) => eng.words > 2 && eng.words >= WHOLE * String(t).trim().split(/\s+/).length;
  const is = how === 'line' && !eng.aside && ![...own].some((e) => whole(e.doc.text)) ? others.filter((o) => whole(o.e.words || o.e.doc.text)) : [];
  if (is.length) others.unshift(...is, ...others.splice(0).filter((o) => !is.includes(o)));
  const given = new Set(others.map((o) => o.base));
  /** How many of the others lead the page, and after how many of its first. */
  let lead = 0, after = 0;
  const rest = results.filter((e) => !given.has(e)), first = rest[0], verse1 = results.findIndex((e) => isVerse(e) && !e.byTopic);
  /** A word: his letters that have it first; of a subject the Bible has other words for, its own verses (worth.js), unless no text of his has the word and few others do. */
  const word = how === 'words' && eng.few, topic = word && (eng.lacks === 'verses' || others.length > FEW) ? results.slice(0, verse1 < 0 ? results.length : verse1).filter(isVerse).length : 0;
  if (how === 'near') {
    lead = others.length;
    // (after what holds more of the line, slips and all: stage-align.js; of a letter and the verse it quotes, the verse is first)
    // ...and never further down than it stood
    const was = Math.min(...found.map((f) => at.get(eng.keyOf(f.place)) ?? PAGE));
    while (after < 10 && after < was && rest[after] && ((!after && first.titled) || (rest[after].held || 0) > found[0].cov + (isVerse(rest[after]) ? 0 : ALIKE))) after++;
  } else if (is.length) {
    lead = Math.min(is.length, LINES_LEAD); after = first && first.titled ? 1 : 0;
  } else if (!own.size && !eng.aside) {
    if (how === 'line' && eng.long) { lead = LINES_LEAD; after = first && first.titled ? 1 : 0; }
    else if (line && !topic && !(word && eng.lacks === 'verses') && !(first && (first.titled || (first === results[0] && eng.holds(first) && (how !== 'line' || !REPRINT_KINDS.has(first.doc.kind)))))) lead = 1;   // (a study that says it quotes a Bible)
  }
  const top = others.splice(0, lead), lifted = new Set(top.map((o) => o.base)), kept = results.filter((e) => !lifted.has(e)), his = kept.filter(isVerse);
  let from = his.reduce((n, e, i) => (own.has(e) ? i + 1 : n), Math.min(topic, SUBJECT_FROM));
  if (own.size && eng.few) from = Math.max(from, SUBJECT_FROM);
  if (!line || eng.aside) from = Math.max(from, WORDS_FROM);
  // (one his own search has sooner stays there: nothing ever goes further down for being found twice)
  const sooner = new Set(his.slice(0, from)), late = others.filter((o) => !sooner.has(o.base)), moved = new Set(late.map((o) => o.base));
  for (const o of others) if (sooner.has(o.base)) worded.set(o.base, o.e);
  const verses = [...his.slice(0, from), ...late.map((o) => o.e), ...his.slice(from).filter((e) => !moved.has(e))];
  let k = 0;
  const list = kept.filter((e) => !moved.has(e)).map((e) => (isVerse(e) ? verses[k++] : e)).concat(verses.slice(k)).map((e) => worded.get(e) || e);
  // (letters that are only like it do not go before the verses that have it)
  if (topic && eng.lacks === 'texts' && first && first.byMeaning) after = list.findIndex(isVerse);
  return topic && after ? [list[after], ...list.slice(0, after), ...list.slice(after + 1)] : [...list.slice(0, after), ...top.map((o) => o.e), ...list.slice(after)];
}
