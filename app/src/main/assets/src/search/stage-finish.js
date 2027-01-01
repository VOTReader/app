/* search/stage-finish.js: the results cut to the limit, each opened where the reader meant, and marked. A stage of engine.js
   searchWords.

   READS ctx.out / ctx.idOf, ctx.limit, ctx.p, ctx.phraseToks, ctx.filtered, ctx.run, ctx.typedTokens, ctx.typedContent,
   ctx.keyword, ctx.frame, ctx.inTopic, ctx.STOP, ctx.S (the token store), ctx.runAt, ctx.nearOf, ctx.alignHeld, ctx.sem, ctx.named,
   ctx.admittedDocs, ctx.landedByTitle, ctx.titleTop, ctx.byWords, ctx.allowed, ctx.fresh, ctx.readInKjv, ctx.ownShare,
   ctx.spent / ctx.pause, ctx.eng.
   WRITES ctx.over (texts were left past the limit); sets each result's placeStart, close, meaning and kjvWording, and
   re-orders ctx.out (the same words in another verse second, reprintSecond, a question's subject held).
   Returns null to go on, or what the search returns when a page's turn stopped it. */

import { kjvEncode } from './tokenize.js';
import { joinApostropheS, nearPhrase, NEAR_PHRASE_MIN } from './ranking.js';
import { bestWindow } from './passage.js';

/** The first texts that open on the typed run they hold (their placeStart). */
const RUN_LAND_REACH = 10;
/** A close match holds this share of the query's content words in one passage, rare words weighing most (sr13). */
const CLOSE_SHARE = 0.75;

/* One study does not fill the page: its name is in the title of each of its chapters ("a man"). A study has STUDY_SHARE places in
   every ten of the Volumes' texts and its other chapters come after them, unless half of its name was typed. */
const STUDY_SHARE = 2;
/** @param {Array<{ doc: any }>} out re-ordered in place @param {string[]} typed the search's words (tokenize.js) */
export function spreadStudies(out, typed) {
  /** @type {Map<string, string>} */ const ids = new Map();   // by the study's name: '' for one asked for
  const studyOf = (/** @type {any} */ d) => {
    if (d.kind !== 'bible-study') return '';
    const name = String(d.title || '').split(/ \u2014 |:| - /)[0];
    let id = ids.get(name);
    if (id === undefined) {
      const words = kjvEncode(name);
      ids.set(name, id = words.filter((w) => typed.includes(w)).length * 2 >= words.length ? '' : name);
    }
    return id;
  };
  const at = [];
  for (let i = 0; i < out.length; i++) if (out[i].doc.kind !== 'verse') at.push(i);
  if (!at.some((i) => studyOf(out[i].doc))) return;
  const rest = at.map((i) => ({ e: out[i], s: studyOf(out[i].doc) }));
  /** @type {string[]} */ const last = [];
  for (const i of at) {
    const full = (/** @type {string} */ s) => !!s && last.filter((x) => x === s).length >= STUDY_SHARE;
    const k = Math.max(0, rest.findIndex((r) => !full(r.s)));
    const [r] = rest.splice(k, 1);
    out[i] = r.e;
    last.push(r.s);
    if (last.length > 9) last.shift();
  }
}

/** Cut, land and mark the results. @param {any} ctx */
export async function finishResults(ctx) {
  const { out, idOf, limit, p, phraseToks, filtered, run, typedTokens, typedContent, keyword, frame, STOP, S, runAt, nearOf, alignHeld, sem, named,
    admittedDocs, landedByTitle, titleTop, byWords, allowed, fresh, readInKjv, ownShare, termMask, maskOwn, says, spent, pause } = ctx;
  const { runIds, rowOf, storeSpan, storeRunAt, tokenPlace, meaningLanding, lineAt, docTokens, reprintSecond, isStopTerm, passageQuery, docFreq, eachWording,
    REPRINT_REACH, BEST_SHOWN, RUN_MIN, TWIN_SEP } = ctx.eng;
  // And in all: with an original brought in from outside the results the last gives way, and the result says texts were left.
  let over = out.length > limit;
  if (over) out.length = limit;
  /* THE READER LANDS ON THE RUN TYPED: the first RUN_LAND_REACH texts holding it (RUN_MIN tokens or more), or the quoted phrase, open
       on it (placeStart), at the run's first word, not at its sentence's start. */
  const landRun = p.phrase ? rowOf(joinApostropheS(/** @type {string[]} */ (phraseToks))) : typedTokens;
  const landAcc = S && landRun.length >= RUN_MIN ? runIds(S, landRun) : null;
  const landTerms = (p.phrase ? [p.phrase] : []).concat(filtered.filter((t) => !isStopTerm(t))), stand = new Set(landedByTitle);
  if (S && landAcc) {
    for (let r = 0; r < Math.min(out.length, RUN_LAND_REACH); r++) {
      const e = out[r];
      if (e.doc.kind === 'verse' || !e.doc.text || landedByTitle.has(e)) continue;
      const id = idOf.get(e);
      const sid = storeSpan(S, id);
      if (sid === null) continue;
      const at = !p.phrase && id !== undefined && id in runAt ? runAt[id] : storeRunAt(S, sid, landAcc);
      const c = at >= 0 ? tokenPlace(e.doc.text, at) : -1;
      if (c >= 0) { /** @type {any} */ (e).placeStart = c; stand.add(e); }
    }
  }
  // A text holding the quote with its slips (B4) opens on the words it holds, where the line begins.
  for (let r = 0; r < Math.min(out.length, RUN_LAND_REACH) && alignHeld.size; r++) {
    const e = out[r];
    const a = alignHeld.get(/** @type {string} */ (idOf.get(e)));
    if (!a || a.start < 0 || e.doc.kind === 'verse' || !e.doc.text || typeof (/** @type {any} */ (e).placeStart) === 'number') continue;
    const c = tokenPlace(e.doc.text, a.start);
    if (c >= 0) { /** @type {any} */ (e).placeStart = lineAt(e.doc.text, c, landTerms); stand.add(e); }
  }
  if (sem && sem.length) meaningLanding(out, idOf, sem, landTerms, stand);
  /* The same words in another verse, shown second (a saying a gospel repeats): one or two other verses holding the typed words in
       order, nearly in a row, and no neighbour of the leader: the first of them comes up second. */
  if (out.length > 2 && out[0].doc.kind === 'verse' && typedTokens.length >= RUN_MIN) {
    const fid = idOf.get(out[0]) || '';
    const fd = out[0].doc;
    const bk = (/** @type {any} */ d) => (d.bookId === 'matthew-plain' ? 'matthew' : d.bookId);
    const content = typedTokens.filter((t) => !STOP.has(t));
    const inOrder = (/** @type {string[]} */ toks) => { let k = 0; for (const t of toks) if (k < content.length && t === content[k]) k++; return k === content.length; };
    if (((nearOf[fid] || 0) >= 0.9 || fid in runAt) && content.length >= 2) {
      const par = [];
      for (let r = 1; r < Math.min(out.length, REPRINT_REACH) && par.length <= 2; r++) {
        const d = out[r].doc;
        if (d.kind !== 'verse') continue;
        if (bk(d) === bk(fd) && d.chapterNum === fd.chapterNum && Math.abs(d.verseNum - fd.verseNum) <= 1) continue;
        const id = idOf.get(out[r]) || '';
        if ((nearOf[id] || 0) < NEAR_PHRASE_MIN && !(id in runAt)) continue;
        if (!inOrder(docTokens(id, d))) continue;
        par.push(r);
      }
      if (par.length && par.length <= 2 && par[0] >= BEST_SHOWN) out.splice(1, 0, out.splice(par[0], 1)[0]);
    }
  }
  // ...by the passage the screen lands on: the card marks the phrase or the typed run with the words (textQuery.run).
  // A title named first was found by no passage: its same-titled reprints were admitted beside it.
  if ((!out.length || !titleTop.has(out[0])) && reprintSecond(out, (p.phrase ? [p.phrase] : run ? [run] : []).concat(filtered.filter((t) => !isStopTerm(t))),
    idOf, (d) => allowed(d) && fresh(d)) && out.length > limit) { out.length = limit; over = true; }
  /* A question's subject is held: a text found by the frame words alone ("who is"), or by its small words, goes after the texts
       holding a word of the subject. Not one the model ranked, a title named or one the admission placed. */
  if (frame && out.length > 1) {
    const frameSet = new Set(joinApostropheS(kjvEncode(frame.frame)));
    const semIds = new Set((sem || []).map((s) => s.id));
    const frameOnly = (/** @type {any} */ e) => {
      const ts = e.terms || [];
      return ts.every((/** @type {string} */ t) => frameSet.has(t) || STOP.has(t)) && !semIds.has(idOf.get(e) || '') &&
        !named(e.doc) && !admittedDocs.has(e.doc) && !titleTop.has(e) && !(ctx.inTopic && ctx.inTopic(e));
    };
    const asked = out.filter((e) => !frameOnly(e));
    if (asked.length && asked.length < out.length) {
      const rest = out.filter(frameOnly);
      out.length = 0;
      for (const e of asked) out.push(e);
      for (const e of rest) out.push(e);
    }
  }
  if (ctx.scopeVolumeId !== 'bible-studies') spreadStudies(out, typedTokens);
  /* How sure the meaning is of a result (`meaning`, its cosine): the screen's topic card names an Answers topic only when it is.
       The order above is unchanged. */
  if (sem && sem.length) {
    const cos = new Map(sem.map((s) => [s.id, s.score]));
    for (let r = 0; r < out.length; r++) {
      const c = cos.get(idOf.get(out[r]) || '');
      if (c !== undefined) /** @type {any} */ (out[r]).meaning = c;
    }
  }

  // (a title typed keeps its lead over a line: engine.js lineFirst)
  if (out.length && out[0].doc.title && (named(out[0].doc) || admittedDocs.has(out[0].doc) || titleTop.has(out[0]))) /** @type {any} */ (out[0]).titled = true;
  // which results say the typed words in a row, for the lists to keep to them
  if (says) for (const e of out) if (says(idOf.get(e) || '')) /** @type {any} */ (e).says = true;

  /* CLOSE MATCHES, which the screen lists first in Book order: each result of a passage search says whether it holds the typed words
       together: most of them in a row (nearPhrase, one word off too) and most of their weight in one place (bestWindow: a word no
       text holds weighs nothing). A keyword search and a quoted phrase mark none. Read where the phrase ranking read and on what
       the meaning and originalsFirst brought in. */
  if (!keyword && !p.phrase && typedTokens.length > 1 && typedContent.length) {
    // on the tokens the phrase ranking read (docTokens: cached, the title's words in them)
    const pq = passageQuery(typedContent.filter((w) => docFreq(w) > 0), true);
    for (const e of out) {
      if (spent()) { const r = await pause(); if (r) return r; }
      const id = /** @type {string} */ (idOf.get(e));
      let near = nearOf[id];
      if (near === undefined) near = byWords.has(e) ? 0 : eachWording(docTokens(id, e.doc), (t) => nearPhrase(t, typedTokens, STOP));
      const h = alignHeld.get(id);
      if (h) /** @type {any} */ (e).held = h.cov;   // (what other-bibles.js stands another Bible's wording beside)
      /** @type {{close?: boolean}} */ (e).close = !!h || (near >= NEAR_PHRASE_MIN && eachWording(docTokens(id, e.doc), (t) => bestWindow(pq.query, t, pq.span)) >= CLOSE_SHARE);
    }
  }

  /* A verse its KJV wording found says so: its card shows the words it matched, and the reader opens it in the KJV for the visit.
       Only where that wording scored better than the verse's own and says more of what was typed. Ranking reads nothing of it. */
  if (readInKjv) {
    const nearer = (/** @type {string[]} */ t) => {
      const cut = t.indexOf(TWIN_SEP);
      return cut >= 0 && nearPhrase(t.slice(cut), typedTokens, STOP) > nearPhrase(t.slice(0, cut), typedTokens, STOP);
    };
    for (const e of out) {
      const id = /** @type {string} */ (idOf.get(e));
      if (e.doc.kind === 'verse' && id in ownShare && ((termMask[id] & ~maskOwn(id)) || (!keyword && nearer(docTokens(id, e.doc))))) /** @type {any} */ (e).kjvWording = true;
    }
  }

  ctx.over = over;
  return null;
}
