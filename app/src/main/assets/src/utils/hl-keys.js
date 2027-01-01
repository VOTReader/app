/* ===================================================================
   hlKey builders — uniform localStorage key format for annotation/link/bookmark storage
   ===================================================================
   Bundled into bundle-b via _entry-b.js.
   Bundled helpers (P5e):
   - bibleHlKey
   - letterHlKey
   - wtlbHlKey
   - studyHlKey
   =================================================================== */


/**
 * Build the canonical hlKey for a Bible verse anchor.
 * Format: `bible:<bookId>:<chapter>:<verse>`.
 *
 * @param {string} bookId
 * @param {number} chapter
 * @param {number} verse
 * @returns {string}
 */
export function bibleHlKey(bookId, chapter, verse) { return 'bible:' + bookId + ':' + chapter + ':' + verse; }

/**
 * A block's permanent id (address stage, Corbin 2026-12-15): the `bid` the corpus gives it, or,
 * where the data writes none, its index (tools/block-ids.mjs writes `bid` only where the two
 * differ). Every block key ends in it, so a block inserted above others moves no mark.
 *
 * @param {any} block  a Format A block, a Format B paragraph or a prophecy card's inner block
 * @param {number} index  its position in its list
 * @returns {number}
 */
export function blockId(block, index) {
  const b = block && block.bid;
  return Number.isInteger(b) && b >= 0 ? b : index;
}

/**
 * The position of the block whose id is `id` in a list, or -1 (an id no block holds: a block
 * added after the key was made, or removed since). The way back from a key to the text.
 *
 * @param {any[]} list
 * @param {number} id
 * @returns {number}
 */
export function blockIndexOf(list, id) {
  if (!Array.isArray(list) || !Number.isInteger(id) || id < 0) return -1;
  // Most lists carry no ids, or the block still sits at its id: try there first.
  if (id < list.length && blockId(list[id], id) === id) return id;
  for (let i = 0; i < list.length; i++) if (blockId(list[i], i) === id) return i;
  return -1;
}

/** A prophecy group's cards in the order ProphecyGroup draws them. */
const CARD_PARTS = ['intro', 'ot', 'nt', 'vot'];

/**
 * Where a letter or Words To Live By block key's block sits in its entry today, as a tuple to
 * compare in reading order: [place] for a block, [group place, card, place in card] for a
 * prophecy card's paragraph (letter:<id>:<group>:<part>:<n>). The key's tail names an id
 * (blockId), which an edit can leave out of reading order; this finds the block. Null when the
 * entry is not at hand or no block carries the id (the caller falls back to the key itself). A journal
 * page's paragraph (journal:<page>:<block id>) the same: its id says when it was written, not where.
 *
 * @param {string} key
 * @param {(id: string, kind: string) => any} entryOf  the entry a key names (blocks or paragraphs)
 * @returns {number[] | null}
 */
export function keyReadingPlace(key, entryOf) {
  const parts = String(key || '').split(':');
  if (!/^(letter|wtlb|journal)$/.test(parts[0]) || (parts.length !== 3 && parts.length !== 5)) return null;
  /** @type {any} */ let entry = null;
  try { entry = entryOf(parts[1], parts[0]); } catch (_e) { entry = null; }
  const list = entry ? (Array.isArray(entry.blocks) ? entry.blocks : entry.paragraphs) : null;
  const num = (/** @type {string} */ s) => (/^\d+$/.test(s) ? Number(s) : -1);
  const g = parts[0] === 'journal' ? (list || []).findIndex((/** @type {any} */ b) => b.id === parts[2]) : blockIndexOf(list, num(parts[2]));
  if (g < 0) return null;
  if (parts.length === 3) return [g];
  const c = CARD_PARTS.indexOf(parts[3]);
  const b = /** @type {any[]} */ (list)[g];
  const inner = c < 0 || !b ? null : c === 0 ? b.intro : b[parts[3]] && b[parts[3]].blocks;
  const n = blockIndexOf(inner, num(parts[4]));
  return n < 0 ? null : [g, c, n];
}

/**
 * Build the canonical hlKey for a Letter block anchor.
 * Format: `letter:<letterId>:<blockId>` (utils/hl-keys.js blockId: the block's id, its index
 * where the data gives none).
 *
 * @param {string} letterId
 * @param {number} blockIdx
 * @returns {string}
 */
export function letterHlKey(letterId, blockIdx) { return 'letter:' + letterId + ':' + blockIdx; }

/**
 * What every block key of one letter starts with (`letter:<letterId>:`), a prophecy
 * card's included: FindInUnit reads only the blocks carrying it.
 *
 * @param {string} letterId
 * @returns {string}
 */
export function letterHlPrefix(letterId) { return 'letter:' + letterId + ':'; }

/**
 * An entry's id as its keys have it. Words To Live By: Part One, Part Two and The Blessed each open with an
 * "introduction", the only id different texts share (words-3). Part One's keys keep the bare id; in a key of the other two
 * the collection stands before it: `wtlb:wtlb2-introduction:0`, `wtlb:blessed-introduction:0`. The marks made before they
 * had keys of their own are moved by utils/introduction-marks.js.
 *
 * @param {string} entryId
 * @param {any} volKey  the collection's (COLLECTIONS)
 * @returns {string}
 */
export function keyIdOf(entryId, volKey) {
  return entryId === 'introduction' && /^(wtlb2|blessed)$/.test(volKey) ? volKey + '-' + entryId : entryId;
}
/** The way back: [the id as the key has it, the collection, the entry's id], or null where the key's id is the entry's. @param {string} keyId */
export const sharedIdOf = (keyId) => /^(wtlb2|blessed)-(introduction)$/.exec(keyId);

/**
 * Build the canonical hlKey for a WTLB paragraph anchor.
 * Format: `wtlb:<entryId>:<paraIdx>`.
 *
 * @param {string} entryId  as keyIdOf gives it
 * @param {number} paraIdx
 * @returns {string}
 */
export function wtlbHlKey(entryId, paraIdx) { return 'wtlb:' + entryId + ':' + paraIdx; }

/**
 * What every paragraph key of one entry starts with (`wtlb:<entryId>:`).
 *
 * @param {string} entryId
 * @returns {string}
 */
export function wtlbHlPrefix(entryId) { return 'wtlb:' + entryId + ':'; }

/**
 * Build the canonical hlKey for a MATTHEW STUDY BIBLE anchor (ChapterView —
 * verse numbers, plus suffixed study-note containers like `12-s0`). The
 * letter-format Bible Studies (BibleStudyChapterView → LetterView shim) key
 * their blocks with letterHlKey instead — two namespaces, one per surface.
 * Format: `study:<chapterId>:<blockIdx>`.
 *
 * @param {string} chapterId
 * @param {number | string} blockIdx
 * @returns {string}
 */
export function studyHlKey(chapterId, blockIdx) { return 'study:' + chapterId + ':' + blockIdx; }


/**
 * The Regarding The Holy Days entries LetterView renders. screen-routes.jsx
 * sends a Holy Days entry of type 'wtlb' to WtlbEntryView (wtlb:<id>:<n>) and
 * every other one to LetterView (letter:<id>:<n>). Written out rather than read
 * from HOLY_DAYS because LinkStore repairs saved links before that corpus has
 * loaded; hl-keys.test.js holds this list to data/holy-days.js.
 */
export const HOLY_DAYS_LETTER_IDS = new Set([
  'walking-in-the-footsteps-of-the-messiahs-passion',
  'do-this-in-remembrance-of-me',
  'i-am-the-passover-and-the-lamb-the-new-covenant-with-men',
  'keep-the-passover',
  'unleavened',
  'devotion',
  'i-am-risen',
  'i-shall-remove-my-hand-and-my-spirit-shall-be-withdrawn-and-that-purposed-from-the-beginning-shall-be-done-it-shall-be-accomplished-swiftly',
  'pentecost',
  'to-be-set-apart',
  'atonement',
]);

/**
 * The `<space>:<entryId>` a Format B entry's link endpoint is keyed under: the
 * space its reader paints, so the chain icon shows and a tap scrolls to the
 * block. `type` is the endpoint type (wtlb / blessed / holy-days); ids are only
 * unique within a collection ("devotion" is in WTLB One and Holy Days).
 *
 * @param {string} type
 * @param {string} entryId
 * @param {string} [volKey]  its collection: a wtlb entry is in Part One or Part Two (keyIdOf)
 * @returns {string}
 */
export function entryHlBase(type, entryId, volKey) {
  return (type === 'holy-days' && HOLY_DAYS_LETTER_IDS.has(entryId) ? 'letter:' : 'wtlb:') + keyIdOf(entryId, volKey);
}

/**
 * The page a key is on, by its own key: the chapter of a verse, the letter or entry of a paragraph, the journal entry of
 * a block. A page's own key is itself. The Bible's 'matthew' is the study's, as use-navigate-to-link.js opens it.
 *
 * @param {string} key
 * @returns {string}
 */
export function pageKeyOf(key) {
  const [kind, id, n] = String(key || '').split(':');
  if (kind === 'bible' && n) return id === 'matthew' ? 'study:matthew-' + n : kind + ':' + id + ':' + n;
  return id ? kind + ':' + id : kind;
}

/**
 * The pages a list of stored bookmarks marks: a bookmark is a whole page, and an older version could keep several on one
 * (stores/bookmark-store.js). A malformed record marks none.
 * @param {any} list
 * @returns {Set<string>}
 */
export function pagesMarked(list) {
  return new Set((Array.isArray(list) ? list : []).filter((b) => b && b.id && b.hlKey && typeof b.hlKey === 'string').map((b) => pageKeyOf(b.hlKey)));
}

/** A verse key's chapter part and verse number ("bible:john:3:16" -> ["bible:john:3", 16]); null for any other key. @param {string} key */
export function verseKeyParts(key) {
  const m = /^((?:bible|study):[^:]+:\d+|study:[^:]+):(\d+)$/.exec(String(key || ''));
  return m ? /** @type {[string, number]} */ ([m[1], Number(m[2])]) : null;
}

/**
 * Whether an endpoint key belongs to a verse: the verse itself, part of it
 * ("...:16:12-40") or a span covering it ("...:15-17", "...:15-17:0-9").
 * endTouchesVerse asks it for a link's end.
 * @param {string} key  an endpoint key
 * @param {string} hlKey  the verse ("bible:john:3:16")
 */
export function keyTouchesVerse(key, hlKey) {
  if (typeof key !== 'string') return false;
  if (key === hlKey || key.startsWith(hlKey + ':')) return true;
  const vp = verseKeyParts(hlKey);
  if (!vp || !key.startsWith(vp[0] + ':')) return false;
  const m = /^(\d+)-(\d+)(?::|$)/.exec(key.slice(vp[0].length + 1));
  return !!m && Number(m[1]) <= vp[1] && vp[1] <= Number(m[2]);
}

/**
 * Whether a link's end stands at a verse, by its key or as a typed range: "Romans 8:1-4" is keyed at
 * verse 1 and says its last verse beside it. Shared by LinkStore.getTouching and LinkCard's
 * which-side test (mw17 s29.4), so every verse of a range bears the icon, however it was chosen.
 * @param {{ key: string, verseEnd?: number }} end
 * @param {string} hlKey  the verse
 */
export function endTouchesVerse(end, hlKey) {
  const at = verseKeyParts(end.key), v = verseKeyParts(hlKey);
  return keyTouchesVerse(end.key, hlKey) || !!(at && v && at[0] === v[0] && at[1] < v[1] && v[1] <= Number(end.verseEnd));
}

/** The passage of a link's end, without the range or the last verse its key may carry. @param {any} end */
const passageOf = (end) => end.key.replace(`:${end.start}-${end.end}`, '').replace(new RegExp('-' + end.verseEnd + '$'), '') + '-' + end.verseEnd;

/** The two passages a link joins, in one order whichever end it was made from. @param {any} l */
export const linkPassages = (l) => [passageOf(l.source), passageOf(l.target)].sort().join('>');

/**
 * The same words of one passage, or one of them a whole verse: that has a range when chosen in the text and none when
 * chosen as the other end.
 * @param {any} a @param {any} b
 */
function samePlace(a, b) {
  const m = (a.text || a.preview || '').length, n = (b.text || b.preview || '').length;
  return passageOf(a) === passageOf(b) && (a.start === b.start && a.end === b.end
    || !(a.end && b.end) && !a.start && !b.start && Math.min(m, n) > 0.8 * Math.max(m, n));
}

/** One link: it joins the same two places, whichever end it was made from. @param {any} a @param {any} b */
export function sameLink(a, b) {
  return samePlace(a.source, b.source) && samePlace(a.target, b.target) || samePlace(a.source, b.target) && samePlace(a.target, b.source);
}
