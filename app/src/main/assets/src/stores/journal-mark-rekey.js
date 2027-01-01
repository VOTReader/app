/* Moves journal marks from a block's POSITION (journal:<entryId>:<blockIndex>) to its ID (journal:<entryId>:<blockId>):
   positions shift as the reader writes, ids do not. Takes the stores' data and returns changed copies;
   JournalStore.rekeyMarks() runs it at every start and writes back what moved. Only a key whose block part is a whole
   number that is no block's id is touched, so a second run changes nothing.

   An old mark goes to the block that holds its words: first where they stand at its own offsets, then elsewhere, among
   equals the nearest to the old position (the lower of a tie). With no words found, the block now at the old position
   takes it, where marks can be painted there. Else the key stays: listed in the Library, painted nowhere, never on the
   wrong words.

   A changed note, bookmark or link is stamped half a millisecond later (STAMP_STEP), or the merge between tabs would
   put the old key back. An empty bucket never replaces one a mark moved into. A segment found under both its old key
   and its block's comes out once, the newer. */

import { stampOf } from './store-merge.js';

/**
 * The localStorage stamp of the first finished pass: every later one moves a mark only onto its own words, or a mark
 * left alone would land on whatever the reader writes at its old position. An import clears it (backup.js
 * _reseedLsData). Not 'vot-', so no backup carries it.
 */
export const JOURNAL_REKEY_STAMP = 'vot.journalRekey';

/** journal:<entryId>:<n> - an old POSITION key as the app made it (jrnId never puts a ':' in an id). */
var POSITION_KEY = /^journal:([^:]+):(\d+)$/;

/** A range at the end of a bookmark's hlKey or a link end's key: :<start>-<end>. */
var RANGE = /:(\d+)-(\d+)$/;

/** The block types a mark can be painted on (JournalBlockView's hlProps). */
var MARKABLE = { p: 1, h2: 1, quote: 1 };

/**
 * The marks a text can carry: **bold**, _italic_, {{ref:John 3:16}}, [[letter:...]]. A web address, an e-mail address,
 * an @name and a line to fill in (____) are taken whole, first: the _ in them are the reader's own.
 */
export var JRN_MARKS = /(?:https?:\/\/|(?:\b[A-Za-z\d][\w.+-]*)?@(?=[A-Za-z\d]))\S+|__+|\*\*([\s\S]+?)\*\*|_((?:https?:\/\/\S*[^\W_](?!\S*[^\W_])|(?!https?:\/\/)[^_\n])+?)_|\{\{ref:([^}]+)\}\}|\[\[(letter|bookmark|journal):([^\]]+)\]\]/g;

/**
 * The key every mark on a journal block carries.
 * @param {string} entryId @param {string} blockId
 */
export function journalBlockKey(entryId, blockId) {
  return 'journal:' + entryId + ':' + blockId;
}

/**
 * The title an inline [[letter:|bookmark:|journal:]] link shows, as jrnRenderInline reads it (JournalViewerScreen.jsx;
 * JournalViewerScreen.markkeys.test.jsx holds the two together). Null when it cannot be known here.
 * @param {string} kind - letter | bookmark | journal
 * @param {string} data - what follows the ':' (trimmed)
 * @returns {string | null}
 */
export function inlineLinkLabel(kind, data) {
  try {
    // Like the view, a link whose target is gone (or not loaded) reads as its own data.
    if (kind === 'letter') {
      var ctx = typeof findEntryContext === 'function' ? findEntryContext(data.split('/')[1], 'letter') : null;
      return ctx && ctx.title ? String(ctx.title) : data;
    }
    if (kind === 'bookmark') {
      var b = typeof BookmarkStore !== 'undefined' ? BookmarkStore.records().find(function(r) { return !!r && r.id === data; }) : null;
      return b ? String(b.label || 'Bookmark') : data;
    }
    if (kind === 'journal') {
      var je = typeof JournalStore !== 'undefined' ? JournalStore.get(data) : null;
      return je && typeof JournalHelpers !== 'undefined' ? String(JournalHelpers.entryDisplayTitle(je) || 'Journal Entry') : data;
    }
  } catch (_e) { /* not knowable here */ }
  return null;
}

/**
 * A block's words as the reader sees them, without markup; an inline link as the title labelOf gives. One that nobody
 * can give becomes a character no selection holds.
 * @param {{type?: string, text?: string}} block
 * @param {((kind: string, data: string) => string | null) | null} [labelOf]
 * @returns {string}
 */
export function blockPlainText(block, labelOf) {
  var t = block && typeof block.text === 'string' ? block.text : '';
  var titleOf = labelOf === undefined ? inlineLinkLabel : labelOf;
  return t.replace(JRN_MARKS, function(_m, bold, ital, ref, kind, data) {
    if (bold || ital) return blockPlainText({ text: bold || ital }, labelOf);   // marks inside marks are drawn too
    if (ref != null) return ref.trim();
    if (kind == null) return _m;
    var label = titleOf ? titleOf(kind, String(data).trim()) : null;
    return label == null ? '\u0000' : label;
  });
}

/** @param {any} s */
function squash(s) {
  return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '';
}

/**
 * Enough for the merge to keep the change over the copy on disk (a tie keeps that), and short of the next whole
 * millisecond, so a real edit made later always wins.
 */
var STAMP_STEP = 0.5;

/**
 * Do these words stand in the text at these offsets? Null when the mark has no offsets or no words. A bookmark's label
 * is cut to 117 characters + '...' past 120 (SelectionToolbar).
 * @param {any} start @param {any} end @param {any} text
 * @returns {((plain: string) => boolean) | null}
 */
function wordsAt(start, end, text) {
  if (typeof start !== 'number' || typeof end !== 'number' || !(end > start) || typeof text !== 'string') return null;
  var want = text.trim();
  if (!want) return null;
  return function(plain) {
    var got = plain.slice(start, end).trim();
    return got === want || (got.length > 120 && got.slice(0, 117) + '...' === want);
  };
}

/**
 * The id of the block an old key's mark belongs to, or null.
 * @param {Array<{id?: string, type?: string, text?: string}>} blocks
 * @param {number} idx - the old position
 * @param {string | null} [text] - the mark's own words, when it kept them
 * @param {{
 * exact?: ((plain: string) => boolean) | null,
 * plain?: ((block: any) => string) | null,
 * labelOf?: ((kind: string, data: string) => string | null) | null,
 * noPosition?: boolean,
 * }} [opts] - exact: the words sit at the mark's own offsets in this text;
 * plain: a block's words (default blockPlainText with labelOf, itself inlineLinkLabel by default);
 * noPosition: only the words place a mark, never the block at the old position (n4-03)
 * @returns {string | null}
 */
export function pickBlock(blocks, idx, text, opts) {
  var o = opts || {};
  var plainOf = o.plain || function(/** @type {any} */ b) { return blockPlainText(b, o.labelOf); };
  var want = squash(text);
  if (want || o.exact) {
    var exact = -1, loose = -1;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (!b || !b.id || !MARKABLE[b.type]) continue;
      var plain = plainOf(b);
      if (o.exact && o.exact(plain)) {
        if (exact < 0 || Math.abs(i - idx) < Math.abs(exact - idx)) exact = i;
      } else if (want && squash(plain).indexOf(want) >= 0) {
        if (loose < 0 || Math.abs(i - idx) < Math.abs(loose - idx)) loose = i;
      }
    }
    var best = exact >= 0 ? exact : loose;
    if (best >= 0) return /** @type {string} */ (blocks[best].id);
  }
  if (o.noPosition) return null;
  var at = blocks[idx];
  return at && at.id && MARKABLE[at.type] ? at.id : null;
}

/**
 * One copy of each segment: a tab on an older version can change one under its old key after this one moved it, and the
 * merge keeps both. A segment is its id within its group. The newer stays, on a tie the one already on its block; two
 * that never moved are left alone.
 * @param {any[]} list @param {Set<any>} moved
 * @returns {any[]}
 */
function oneEach(list, moved) {
  /** @type {Record<string, number>} */ var at = Object.create(null);
  /** @type {any[]} */ var kept = [];
  list.forEach(function(a) {
    var sid = a && a.id != null ? String(a.id) + '\n' + String(a.groupId) : null;
    var i = sid === null ? undefined : at[sid];
    if (i === undefined) {
      if (sid !== null) at[sid] = kept.length;
      kept.push(a);
      return;
    }
    var cur = kept[i];
    if (!moved.has(a) && !moved.has(cur)) { kept.push(a); return; }
    var sa = stampOf(a), sc = stampOf(cur);
    if (sa > sc || (sa === sc && moved.has(cur) && !moved.has(a))) kept[i] = a;
  });
  return kept;
}

/**
 * A note's keys in reading order: keys of one entry that end in a position trade places by it, every other keeps its
 * place. The note's icon stands at its last key and the Notes list opens its first. A corpus key's number is its
 * block's id, so `placeOf` says where its block sits.
 * @param {string[]} keys
 * @param {(key: string) => number | null} [placeOf]
 * @returns {string[]}
 */
export function inReadingOrder(keys, placeOf) {
  /** @type {Record<string, number[]>} */ var slots = Object.create(null);
  /** @type {number[]} */ var pos = [];
  /** @type {boolean[]} */ var placed = [];
  keys.forEach(function(k, i) {
    var m = /^(.*):(\d+)$/.exec(k);
    if (!m) return;
    var at = placeOf ? placeOf(k) : null;
    placed[i] = typeof at === 'number' && at >= 0;
    pos[i] = placed[i] ? /** @type {number} */ (at) : Number(m[2]);
    (slots[m[1]] || (slots[m[1]] = [])).push(i);
  });
  var out = keys.slice();
  Object.keys(slots).forEach(function(head) {
    var at = slots[head];
    // Places and numbers are not one scale: an entry's keys order by place only when every one has a place.
    if (!at.every(function(i) { return placed[i]; })) at.forEach(function(i) { pos[i] = Number(/** @type {RegExpExecArray} */ (/:(\d+)$/.exec(keys[i]))[1]); });
    var order = at.slice().sort(function(a, b) { return pos[a] - pos[b] || a - b; });
    at.forEach(function(slot, j) { out[slot] = keys[order[j]]; });
  });
  return out;
}

/**
 * Move every journal mark still keyed by position.
 * @param {Array<{id: string, blocks?: any[]}>} entries - JournalStore's list
 * @param {{
 * annotations?: Record<string, any[]> | null,
 * notes?: Record<string, any> | null,
 * bookmarks?: any[] | null,
 * links?: any[] | null,
 * inlineLabel?: ((kind: string, data: string) => string | null) | null,
 * noPosition?: boolean,
 * }} data - each store's data as it stands (never mutated): annotation segments carry
 * text/start/end/groupId, notes keys/fullText, bookmarks hlKey/label, link ends
 * key/text/label/start/end; inlineLabel reads an inline link's title (default inlineLinkLabel, null for none);
 * noPosition: a pass after the first moves a mark only onto its own words (n4-03)
 * @returns {{annotations?: Record<string, any[]>, notes?: Record<string, any>, bookmarks?: any[], links?: any[], moved: number, left: number}}
 * a store appears only when something in it changed; moved/left count records
 */
export function rekeyJournalMarks(entries, data) {
  /** @type {Record<string, any[]>} */ var blocksOf = Object.create(null);
  (entries || []).forEach(function(e) { if (e && e.id) blocksOf[e.id] = Array.isArray(e.blocks) ? e.blocks : []; });
  // Entry ids holding a ':' (none the app makes, an import can) are matched first, longest wins.
  var colonIds = Object.keys(blocksOf).filter(function(id) { return id.indexOf(':') >= 0; });
  var labelOf = data && data.inlineLabel !== undefined ? data.inlineLabel : inlineLinkLabel;
  var noPosition = !!(data && data.noPosition);
  var GONE = { gone: true };

  /** @type {Map<any, string>} */ var plainCache = new Map();
  var plainOf = function(/** @type {any} */ b) {
    var p = plainCache.get(b);
    if (p === undefined) { p = blockPlainText(b, labelOf); plainCache.set(b, p); }
    return p;
  };

  /**
   * What a key names: null for anything but a position key of an existing entry, GONE when its entry is gone, else the
   * entry, the old position and the blocks.
   * @param {any} key
   * @param {boolean} ranged - a bookmark's or link end's key: it may end in :<start>-<end>
   * @returns {any}
   */
  function parse(key, ranged) {
    var k = String(key == null ? '' : key);
    if (k.lastIndexOf('journal:', 0) !== 0) return null;
    var range = '';
    if (ranged) {
      var r = RANGE.exec(k);
      if (r) { range = r[0]; k = k.slice(0, r.index); }
    }
    var rest = k.slice(8);
    if (blocksOf[rest]) return null;                      // a whole-entry key, journal:<id>, whatever the id holds
    // Every way the key splits into an existing entry and a block part (an imported id can hold a ':').
    /** @type {string[]} */ var owners = [];
    var c = rest.indexOf(':');
    if (c > 0 && blocksOf[rest.slice(0, c)]) owners.push(rest.slice(0, c));
    for (var i = 0; i < colonIds.length; i++) {
      var cid = colonIds[i];
      if (rest.length > cid.length + 1 && rest.charAt(cid.length) === ':' && rest.lastIndexOf(cid, 0) === 0) owners.push(cid);
    }
    if (!owners.length) return POSITION_KEY.test(k) ? GONE : null;
    // Under any split, a block part that is a block's id (a number included) makes it an id key, never a position.
    for (var o = 0; o < owners.length; o++) {
      var own = blocksOf[owners[o]], part = rest.slice(owners[o].length + 1);
      for (var j = 0; j < own.length; j++) if (own[j] && String(own[j].id) === part) return null;
    }
    var eid = owners.reduce(function(a, b) { return b.length > a.length ? b : a; });   // the longest owner
    var tail = rest.slice(eid.length + 1);
    if (!/^\d+$/.test(tail)) return null;                 // a block id already
    return { entryId: eid, n: Number(tail), range: range, blocks: blocksOf[eid] };
  }

  /**
   * The key of the block a mark goes to, or null (it stays).
   * @param {any} p @param {any} text @param {{start?: any, end?: any, text?: any} | null} at
   */
  function place(p, text, at) {
    var id = pickBlock(p.blocks, p.n, text, { exact: at ? wordsAt(at.start, at.end, at.text) : null, plain: plainOf, noPosition: noPosition });
    return id ? journalBlockKey(p.entryId, id) : null;
  }

  return rekeyMarkStores(data, { parse: parse, place: place });
}

/**
 * Shared with corpus-mark-remap.js: every mark in the four stores whose key `how.parse` claims is placed by
 * `how.place`.
 *
 * how.parse(key, ranged): null for a key left alone, `gone: true` when its entry is gone (counted as left), else
 * anything with `range` (':<start>-<end>' or '').
 * how.place(p, text, at): the new key without its range; null when nothing places it (counted as left), false when it
 * is fine where it is. `text`: the mark's words; `at`: the words with their offsets, or null.
 * how.placeOf(key), optional: where a key's block sits in reading order, or null; the keys of a repaired note are
 * ordered by it.
 * @param {{
 * annotations?: Record<string, any[]> | null,
 * notes?: Record<string, any> | null,
 * bookmarks?: any[] | null,
 * links?: any[] | null,
 * }} data - as rekeyJournalMarks takes it (never mutated)
 * @param {{
 * parse: (key: any, ranged: boolean) => any,
 * place: (p: any, text: any, at: {start?: any, end?: any, text?: any} | null) => string | null | false,
 * placeOf?: (key: string) => number | null,
 * }} how
 * @returns {{annotations?: Record<string, any[]>, notes?: Record<string, any>, bookmarks?: any[], links?: any[], moved: number, left: number}}
 */
export function rekeyMarkStores(data, how) {
  var out = /** @type {any} */ ({ moved: 0, left: 0 });
  var parse = how.parse;

  /**
   * The new key, or null when it stays.
   * @param {any} key @param {any} text
   * @param {{start?: any, end?: any, text?: any} | null} at @param {boolean} ranged
   */
  function move(key, text, at, ranged) {
    var p = parse(key, ranged);
    if (!p) return null;
    if (p.gone) { out.left++; return null; }
    var to = how.place(p, text, at);
    if (to === false) return null;
    if (!to) { out.left++; return null; }
    var nk = to + p.range;
    if (nk === String(key)) return null;
    out.moved++;
    return nk;
  }

  // One by one: two marks under one old key can belong to two blocks now. A note's keys follow its segments to every
  // block they went to, and keep the old key while one stays there.
  /** @type {Record<string, string[]>} */ var groupTo = Object.create(null);
  /** @type {Record<string, boolean>} */ var groupStays = Object.create(null);
  var unplaced = new Set();   // segments this pass counts as left: painted nowhere
  const ann = data && data.annotations;
  if (ann) {
    /** @type {Record<string, any[]>} */ var nextAnn = Object.create(null);
    /** @type {Record<string, boolean>} */ var own = Object.create(null);    // buckets this pass made (never the store's own arrays)
    /** @type {Record<string, boolean>} */ var into = Object.create(null);   // buckets a moved segment went into
    var moved = new Set();
    var put = function(/** @type {string} */ dest, /** @type {any} */ a) {
      if (!own[dest]) { nextAnn[dest] = nextAnn[dest] ? nextAnn[dest].slice() : []; own[dest] = true; }
      nextAnn[dest].push(a);
    };
    Object.keys(ann).forEach(function(k) {
      var list = Array.isArray(ann[k]) ? ann[k] : [];
      var p = list.length ? parse(k, false) : null;
      if (p && p.gone) { out.left += list.length; list.forEach(function(a) { unplaced.add(a); }); }
      if (!p || p.gone) {
        // nothing here moves; an empty bucket stays empty and never replaces one a moved mark went into
        if (own[k]) list.forEach(function(a) { nextAnn[k].push(a); });
        else nextAnn[k] = ann[k];
        return;
      }
      list.forEach(function(a) {
        var to = how.place(p, a && a.text, a ? { start: a.start, end: a.end, text: a.text } : null);
        var gk = a && a.groupId ? a.groupId + '\n' + k : null;
        if (!to || to === k) {
          if (to === null) { out.left++; unplaced.add(a); }
          if (gk) groupStays[gk] = true;
          put(k, a);
          return;
        }
        out.moved++;
        if (gk) {
          var dests = groupTo[gk] || (groupTo[gk] = []);
          if (dests.indexOf(to) < 0) dests.push(to);
        }
        moved.add(a);
        into[to] = true;
        put(to, a);
      });
    });
    if (moved.size) {
      Object.keys(into).forEach(function(dest) { nextAnn[dest] = oneEach(nextAnn[dest], moved); });
      out.annotations = Object.assign({}, nextAnn);
    }
  }

  // Where each group's segments sit after this pass. A note's key that holds none of them goes to the buckets that hold
  // one: an older tab's later edit can bring back a key the segments have left. A segment that could not be placed
  // keeps its own key and never draws the note to it.
  /** @type {Record<string, string[]>} */ var groupAt = Object.create(null);    // buckets holding a placed segment
  /** @type {Record<string, boolean>} */ var groupHas = Object.create(null);    // groupId + '\n' + bucket: holds any segment
  var annNow = out.annotations || ann;
  if (annNow) {
    Object.keys(annNow).forEach(function(k) {
      (Array.isArray(annNow[k]) ? annNow[k] : []).forEach(function(a) {
        if (!a || !a.groupId) return;
        groupHas[a.groupId + '\n' + k] = true;
        if (unplaced.has(a)) return;
        var at = groupAt[a.groupId] || (groupAt[a.groupId] = []);
        if (at.indexOf(k) < 0) at.push(k);
      });
    });
  }

  const notes = data && data.notes;
  if (notes) {
    /** @type {Record<string, any>} */ var nextNotes = {};
    var notesChanged = false;
    Object.keys(notes).forEach(function(gid) {
      var n = notes[gid];
      var keys = n && Array.isArray(n.keys) ? n.keys : [];
      var changed = false, repaired = false;
      /** @type {string[]} */ var nextKeys = [];
      var keep = function(/** @type {string} */ k) { if (nextKeys.indexOf(k) < 0) nextKeys.push(k); };
      keys.forEach(function(/** @type {string} */ k) {
        var to = groupTo[gid + '\n' + k];
        if (to) {
          changed = true;
          out.moved++;
          to.forEach(keep);
          if (groupStays[gid + '\n' + k]) keep(k);
          return;
        }
        var held = groupAt[gid];
        if (held && !groupHas[gid + '\n' + k]) {
          var p = parse(k, false);
          if (p && !p.gone) {
            changed = repaired = true;
            out.moved++;
            // the note's own keys that hold segments keep their place in its list
            held.forEach(function(h) { if (keys.indexOf(h) < 0) keep(h); });
            return;
          }
        }
        var nk = move(k, keys.length === 1 ? n.fullText : null, null, false);
        if (nk) changed = true;
        keep(nk || k);
      });
      if (repaired) nextKeys = inReadingOrder(nextKeys, how.placeOf);
      nextNotes[gid] = changed ? Object.assign({}, n, { keys: nextKeys, updated: stampOf(n) + STAMP_STEP }) : n;
      if (changed) notesChanged = true;
    });
    if (notesChanged) out.notes = nextNotes;
  }

  var bookmarks = data && data.bookmarks;
  if (bookmarks) {
    var bkChanged = false;
    var nextBk = bookmarks.map(function(b) {
      if (!b || !b.hlKey) return b;
      var r = RANGE.exec(String(b.hlKey));
      // Its `text`; the label is the reader's name for it. An old record has only the label.
      var words = typeof b.text === 'string' && b.text ? b.text : b.label;
      var nk = move(b.hlKey, words, r ? { start: Number(r[1]), end: Number(r[2]), text: words } : null, true);
      if (!nk) return b;
      bkChanged = true;
      return Object.assign({}, b, { hlKey: nk, updated: stampOf(b) + STAMP_STEP });
    });
    if (bkChanged) out.bookmarks = nextBk;
  }

  var links = data && data.links;
  if (links) {
    var lnChanged = false;
    var end = function(/** @type {any} */ ep) {
      if (!ep || !ep.key) return ep;
      var r = RANGE.exec(String(ep.key));
      var at = r ? { start: Number(r[1]), end: Number(r[2]), text: ep.text } : { start: ep.start, end: ep.end, text: ep.text };
      var nk = move(ep.key, ep.text || ep.label, at, true);
      return nk ? Object.assign({}, ep, { key: nk }) : ep;
    };
    var nextLinks = links.map(function(ln) {
      if (!ln) return ln;
      var s = end(ln.source), t = end(ln.target);
      if (s === ln.source && t === ln.target) return ln;
      lnChanged = true;
      return Object.assign({}, ln, { source: s, target: t, updated: stampOf(ln) + STAMP_STEP });
    });
    if (lnChanged) out.links = nextLinks;
  }

  return out;
}
