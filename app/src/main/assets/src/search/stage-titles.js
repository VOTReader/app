/* search/stage-titles.js: a title typed leads, one remembered loosely joins. A stage of engine.js searchWords.

   READS ctx.out / ctx.idOf (the results by the words), ctx.p, ctx.wanted, ctx.keyword, ctx.typedTokens, ctx.typedNum,
   ctx.STOP, ctx.titleScore, ctx.runAt, ctx.nearOf, ctx.alignHeld, ctx.docLookup, ctx.matchedTerms, ctx.allowed,
   ctx.fresh, ctx.eng.
   WRITES ctx.typedContent, ctx.named (a title the query names), ctx.admittedDocs / ctx.admittedWhole / ctx.byOwnTitle
   (what the title admission placed), ctx.keptDocs (texts that keep their place), ctx.alignedSo, ctx.landedByTitle /
   ctx.titleTop (the texts a title opens at); re-orders ctx.out and adds the titles admitted to it. */

import { kjvEncode } from './tokenize.js';
import { joinApostropheS, NEAR_PHRASE_MIN, titleLevel, TITLE_LEVEL_LEAD, TITLE_LEAD } from './ranking.js';
import { scoreTitles, admitTitles, swapTitles, stripCollections, titleWords, titleShare } from './titles.js';

/** Place the titles the query names. @param {any} ctx */
export function titlesStage(ctx) {
  const { out, idOf, p, wanted, keyword, typedTokens, typedNum, STOP, titleScore, runAt, nearOf, alignHeld, docLookup, matchedTerms, allowed, fresh } = ctx;
  const { index, docTokens, hasTokenRun, holdsTogether, reshapeDoc, runHolders, isWord, titleToks, titlesNow, tokenPlace, tokenRunAt, typedHeld,
    HEADING_ORIGINALS, ORIGINAL_TIER, QUOTE_NEAR_MIN, RUN_MIN, SWAP_NAMED_SHARE, TITLE_HITS, TITLE_NEARER, TITLE_ORDER_REACH, TITLE_REACH,
    TITLE_REORDER_MIN, VERSE_RUN_HELD } = ctx.eng;
  // A title the query names keeps its place; in a keyword search, a title holding its every word
  // ("144,000"), not one of two ("lord from aforetime" quotes a letter, not "Regarding the Day of The Lord").
  const typedContent = typedTokens.filter((w) => !(STOP && STOP.has(w)));
  const named = (/** @type {any} */ d) => {
    if (!d.title) return false;
    const tt = titleToks(d).all;
    return titleScore(d) > 1 || (keyword && typedContent.length > 0 && typedContent.every((w) => tt.indexOf(w) >= 0));
  };
  /* THE TITLE TYPED LEADS, among the first TITLE_ORDER_REACH, keyword searches too. Which, when several are: a lead word typed is a
       word of the title ("the gatekeepers" names "The Gatekeepers"), then the original (ORIGINAL_TIER); a lead word left off says
       nothing, so the original first, then the title as typed; then the score. A verse first that holds a quote of
       VERSE_RUN_HELD typed words or more keeps its place. */
  const levelOf = (/** @type {any} */ d) => {
    if (!d.title || d.kind === 'verse') return 0;
    const t = titleToks(d);
    const read = (/** @type {string[]} */ q) => Math.max(titleLevel(t.all, q), t.own ? titleLevel(t.own, q) : 0);
    return typedNum ? Math.max(read(typedTokens), read(typedNum)) : read(typedTokens);
  };
  let typedTitle = -1;
  if (out.length > 1 && typedTokens.length) {
    const leadTyped = TITLE_LEAD.has(typedTokens[0]) && typedTokens.length > 1;
    let best = 0;
    for (let r = 0; r < Math.min(out.length, TITLE_ORDER_REACH); r++) {
      const lv = levelOf(out[r].doc);
      if (lv < TITLE_LEVEL_LEAD) continue;
      const t = 9 - (ORIGINAL_TIER[out[r].doc.kind] ?? 5);
      // out is in score order, so the first of equal keys is the higher score
      const key = leadTyped ? lv * 10 + t : t * 10 + lv;
      if (key > best) { typedTitle = r; best = key; }
    }
    const f = out[0];
    const verseHolds = f.doc.kind === 'verse' && typedTokens.length >= VERSE_RUN_HELD && hasTokenRun(docTokens(idOf.get(f) || '', f.doc), typedTokens);
    if (typedTitle > 0 && !verseHolds) out.unshift(out.splice(typedTitle, 1)[0]);
  }
  // Two titles the query names, none typed whole: the one it names more nearly leads ("the high holy days" names The Holy Days, not Regarding The Holy Days of God).
  if (typedTitle < 0 && out.length > 1 && out[0].doc.title && !keyword) {
    const tm = (/** @type {any} */ d) => (d.title ? titleScore(d) : 1);
    const t0 = tm(out[0].doc);
    if (t0 > 1) {
      let b = 0;
      let bt = t0;
      for (let r = 1; r < Math.min(out.length, TITLE_REACH); r++) { const t = tm(out[r].doc); if (t > bt + TITLE_NEARER) { b = r; bt = t; } }
      if (b) out.unshift(out.splice(b, 1)[0]);
    }
  }
  /* A TITLE REMEMBERED LOOSELY. titles.js scores every title and Answers heading on its own; the one the query clearly names
       (admitTitles) joins the results wherever BM25 ranked it. It leads, just under a title typed whole and under the first
       texts holding the typed words as a quote. A title opens at its start, a heading on itself; a text that holds the heading's
       words in a row is the passage it labels, its original, and comes first. */
  /** @type {Set<any>} the docs the admission placed: they keep their place, as a title named does */
  const admittedDocs = new Set();
  /** @type {Set<any>} ...and the quotes held word for word it left above them, and the texts holding the quote with its slips (B4) */
  const keptDocs = new Set();
  /** A text holding the quote, its slips allowed for (B4's tier B). */
  const alignedSo = (/** @type {any} */ e) => alignHeld.has(/** @type {string} */ (idOf.get(e)));
  for (const e of out) if (alignedSo(e)) keptDocs.add(e.doc);
  /** @type {Set<any>} the entries a title named opens where it says (placeStart): the run typed does not move them */
  const landedByTitle = new Set();
  /** @type {Set<any>} ...of them, those opened at their start: the text was asked for, not a passage of it */
  const titleTop = new Set();
  /** whether what was admitted is a title typed whole (titles.js's levels 4 and 3) */
  let admittedWhole = false;
  /** @type {Set<any>} the docs admitted by their own title (a unit, chapter or part), not by a heading inside them */
  const byOwnTitle = new Set();
  /** A text whose body (not its title) holds the typed words in a row: they are a line of it as well as its title. */
  const bodyHolds = (/** @type {any} */ e) => {
    const id = idOf.get(e);
    return id !== undefined && id in runAt && e.doc.kind !== 'verse' && tokenPlace(e.doc.text || '', runAt[id]) >= 0;
  };
  const titleIx = !p.phrase && typedTokens.length ? titlesNow() : null;
  /* Two readings the words alone do not settle (e2e-search). A collection's word taken off a title in another collection
     names no title: "rebuke one" is no Words To Live By "ONE" (Proverbs 19:25 holds both words). And in a word or two, an
     Answers heading gives way to a text its own title names by them: "144,000" is the topic "Regarding the 144,000
     Witnesses", not the heading "The 144,000" in the index of false doctrines. */
  const titledSo = keyword && out.slice(0, TITLE_REACH).some((e) => e.doc.kind !== 'verse' && named(e.doc));
  const admissible = (/** @type {any} */ h) => !(/collection/.test(h.via) && !h.hinted) && !(titledSo && h.kind === 'heading');
  const scored = titleIx ? scoreTitles(wanted, { index: titleIx, limit: TITLE_HITS, known: isWord }) : [];
  /** @type {any[]} */
  const admitted = admitTitles(scored).filter(admissible);
  /* A phrase typed as meant is no typo of a short title: "of the lord" is most of the trigrams of "The X of The Lord". A level-1
       title is named only when no text but its own holds the typed run whole (runHolders). */
  if (admitted.length && admitted[0].level === 1) {
    let k = 0;
    while (k < typedTokens.length - 1 && TITLE_LEAD.has(typedTokens[k])) k++;
    const runHeld = runHolders(typedTokens.slice(k));
    const mine = new Set(admitted.map((h) => h.docId));
    if (runHeld && [...runHeld.keys()].some((id) => !mine.has(id))) admitted.length = 0;
  }
  /* A title typed with one word wrong ("chosen to teach" for "Given to Teach"): titles.js swapTitles reads the shape where it fits
       one title alone. It joins as one remembered loosely where nothing else names a title and no text but its own holds every
       typed content word, in the typed order within the typed words' length and two: a short quote one word off a title is the
       quote ("a pillar of salt"). An Answers section heading is not read so. */
  if (!admitted.length && titleIx) {
    const sw = swapTitles(wanted, { index: titleIx, hits: scored.filter(admissible) }).filter((h) => admissible(h) && h.kind !== 'heading');
    const mine = new Set(sw.map((h) => h.docId));
    const namedElse = () => out.slice(0, TITLE_REACH).some((e) => e.doc.kind !== 'verse' && named(e.doc) && !mine.has(/** @type {string} */ (idOf.get(e)))
      && titleShare(wanted, e.doc.title, { index: titleIx }) >= SWAP_NAMED_SHARE);
    if (sw.length && !namedElse()) {
      const words = [...new Set(sw[0].typed.filter((w) => !titleIx.skip(w) && w[0] !== '#'))];
      if (holdsTogether(words, sw[0].typed.length + 2, mine) === false) admitted.push(...sw);
    }
  }
  if (admitted.length) {
    /** @type {Map<string, any>} */ const entryOf = new Map();
    for (const e of out) entryOf.set(/** @type {string} */ (idOf.get(e)), e);
    /** The text's entry: the one shown, else a new one when the search may show it. */
    const take = (/** @type {string} */ id) => {
      let e = entryOf.get(id);
      if (e) return e;
      const f = docLookup[id] || index().getStoredFields(id);
      if (!f) return null;
      const d = docLookup[id] ? f : { ...f, id };
      if (!allowed(d) || !fresh(d)) return null;
      e = { score: 0, doc: reshapeDoc(d), terms: matchedTerms[id] || [] };
      idOf.set(e, id);
      entryOf.set(id, e);
      return e;
    };
    /** The prose holding a heading's words in a row, the lowest tier first, then the best ranked: {id, place} or null. */
    const headingOriginal = (/** @type {any} */ h) => {
      const run = joinApostropheS(kjvEncode(h.title));
      /** @type {Map<string, number>|null} */ let hold = run.length >= RUN_MIN ? runHolders(run) : null;
      // A heading too short to look for ("Solidified Eternally") that the typed run holds: the texts holding the typed
      // run hold the heading's words too, so they are its candidates, opened on the typed words.
      if (!hold && run.length && tokenRunAt(typedTokens, run) >= 0) {
        hold = new Map();
        for (const id in runAt) hold.set(id, runAt[id]);
      }
      if (!hold || !hold.size) return null;
      let best = null;
      let bestKey = Infinity;
      for (const [id, at] of hold) {
        if (id === h.docId) continue;
        const f = docLookup[id] || index().getStoredFields(id);
        if (!f || !HEADING_ORIGINALS.has(f.kind)) continue;
        const shown = entryOf.get(id);
        const key = ORIGINAL_TIER[f.kind] * 1e7 + (shown ? out.indexOf(shown) : 1e7 - 1);
        if (key < bestKey) { bestKey = key; best = { id, at, f }; }
      }
      if (!best) return null;
      // held in its title alone: opening the text is arriving under the heading
      const c = tokenPlace(best.f.text || '', best.at);
      return { id: best.id, place: c >= 0 ? c : 0 };
    };
    /** @type {Array<{e: any, at: number, title?: boolean}>} each text admitted, where it opens (-1: where its words are), and whether by its title */
    const placed = [];
    const has = (/** @type {any} */ e) => placed.some((x) => x.e === e);
    for (const h of admitted) {
      if (h.kind === 'heading') {
        const o = headingOriginal(h);
        const oe = o && take(o.id);
        if (oe && !has(oe)) placed.push({ e: oe, at: o.place });
      }
      const e = take(h.docId);
      if (!e || has(e)) continue;
      placed.push({ e, at: h.kind !== 'heading' ? 0 : h.start, title: h.kind !== 'heading' });
    }
    /* A title typed whole (titles.js's levels 4 and 3, its collection's name beside it) is named as B1 names one: only a
       verse quoted word for word keeps above it. Prose holding the typed words in a row is then a text citing the title
       by name ("~ From “Sabbath Peace” ~ Words To Live By"), not a quote found. A title remembered loosely (levels 2
       and 1) is weaker than any quote found: a text holding the typed run (RUN_MIN words or more, B3's runAt) keeps above
       it, as a verse quoted keeps above any title ("held them fast" is a verse's words before it names "Hold Fast"). */
    /* Every word of a title and no other typed, only their order changed (TITLE_REORDER_MIN or more, a collection's name beside them
         aside), is the title named. One missing a typed word stays loose. */
    const typedTitle = (() => { const w = titleWords(wanted); const st = stripCollections(w); return st ? st.w : w; })();
    const sortedWords = (/** @type {string[]} */ w) => [...w].sort().join(' ');
    const typedSorted = typedTitle.length >= TITLE_REORDER_MIN ? sortedWords(typedTitle) : '';
    const reordered = (/** @type {any} */ h) => !!typedSorted && h.kind !== 'heading' && sortedWords(titleWords(h.title || '')) === typedSorted;
    const whole = admitted.some((h) => h.level >= TITLE_LEVEL_LEAD || reordered(h));
    admittedWhole = whole;
    /* A collection's name typed beside a title in it names the collection only: its front page, titled with that name, held five of
         seven typed words in a row and was read as the quote. A text held that holds the title's own typed words nowhere together
         holds no quote. */
    if (whole && admitted.some((h) => h.hinted && (h.level >= TITLE_LEVEL_LEAD || reordered(h)))) {
      const own = joinApostropheS(kjvEncode(typedTitle.join(' ')));
      for (const e of own.length ? out : []) {
        if (!alignedSo(e) || has(e)) continue;
        if (typedHeld(joinApostropheS(kjvEncode(e.doc.text || '')), own, own.length + 2) >= own.length) continue;
        keptDocs.delete(e.doc);
        alignHeld.delete(/** @type {string} */ (idOf.get(e)));
      }
    }
    /** A text holding the typed words in a row, in its own words (a title holding them is the admission's call). */
    const holdsTyped = (/** @type {any} */ e) => {
      const id = idOf.get(e);
      if (id === undefined) return false;
      if (whole && e.doc.kind !== 'verse') return false;
      if (id in runAt && typedTokens.length >= (whole ? VERSE_RUN_HELD : RUN_MIN)) return e.doc.kind === 'verse' || tokenPlace(e.doc.text || '', runAt[id]) >= 0;
      return typedTokens.length >= VERSE_RUN_HELD && e.doc.kind === 'verse' && hasTokenRun(docTokens(id, e.doc), typedTokens);
    };
    /* A title remembered loosely is weaker than a quote one word off, too: a text a stretch of which holds every typed
       word but one (QUOTE_NEAR_MIN typed or more), and more of them than the title does, is the quote with a word
       dropped or changed, the title a part of it ("love your bless those who curse you" drops a word of Matthew 5:44,
       its middle the title "Bless Those Who Curse You"). A collection's name typed with the title is the title's: a
       letter's first words "Timothy, concerning the Sabbath..." name no collection, but its words are held. */
    const hintWords = (() => { const w = titleWords(wanted); const st = stripCollections(w); return st ? w.length - st.w.length : 0; })();
    const titleHeld = whole || typedTokens.length < QUOTE_NEAR_MIN ? Infinity
      : Math.max(...admitted.map((h) => typedHeld(joinApostropheS(kjvEncode(h.title || '')), typedTokens, typedTokens.length + 2) + (h.hinted ? hintWords : 0)));
    const quotesNear = (/** @type {any} */ e) => {
      if (titleHeld === Infinity || !e.doc.text) return false;
      const n = typedHeld(joinApostropheS(kjvEncode(e.doc.text)), typedTokens, typedTokens.length + 2);
      return n >= typedTokens.length - 1 && n > titleHeld;
    };
    const lead = out.length && levelOf(out[0].doc) >= TITLE_LEVEL_LEAD ? 1 : 0;
    let pos = lead;
    while (pos < out.length && (holdsTyped(out[pos]) || quotesNear(out[pos]))) { keptDocs.add(out[pos].doc); pos++; }
    for (const x of placed) {
      const at = out.indexOf(x.e);
      // a text the typed words were found in word for word is a quote found, ranked as one (its original first)
      if (at >= lead && at < pos) continue;
      if (at < 0 || at >= pos) {
        if (at >= 0) out.splice(at, 1);
        out.splice(pos++, 0, x.e);
      }
      admittedDocs.add(x.e.doc);
      keptDocs.add(x.e.doc);
      if (x.title) byOwnTitle.add(x.e.doc);
      if (x.at < 0) continue;
      // A title typed whole that its body says word for word: the typed words are that line too, and the run landing
      // below opens on it (a remembered sentence that is also its letter's title, the bench's sentence cases).
      if (x.title && whole && bodyHolds(x.e)) continue;
      // A title remembered loosely that its own body says (nearly) as typed: the reader remembered that sentence, which
      // the run landing below opens on ("the mountains will crumble..." is a line of the letter so titled).
      if (x.title && !whole && (nearOf[/** @type {string} */ (idOf.get(x.e))] || 0) >= NEAR_PHRASE_MIN) continue;
      x.e.placeStart = x.at;
      landedByTitle.add(x.e);
      if (x.at === 0 && x.e.doc.title && admitted.some((h) => h.docId === idOf.get(x.e) && h.kind !== 'heading')) titleTop.add(x.e);
    }
  }
  /* A title typed whole or admitted opens at its start (placeStart 0), a heading on itself; the run landing below leaves them. */
  if (typedTokens.length) {
    for (let r = 0; r < Math.min(out.length, TITLE_ORDER_REACH); r++) {
      const e = out[r];
      if (landedByTitle.has(e) || levelOf(e.doc) < TITLE_LEVEL_LEAD || bodyHolds(e)) continue;
      e.placeStart = 0;
      landedByTitle.add(e);
      titleTop.add(e);
    }
  }
  Object.assign(ctx, { typedContent, named, admittedDocs, admittedWhole, byOwnTitle, keptDocs, alignedSo, landedByTitle, titleTop });
}
