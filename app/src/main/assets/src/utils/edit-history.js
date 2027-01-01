/* edit-history: Undo and Redo for a journal entry being written (JournalEditorScreen).
   The page is many fields and cards, so the browser's own undo (one field, a keyboard only) covers little of it. Here a
   step is the whole entry as it stood, { title, blocks }: the blocks are never changed in place, so a step costs a list,
   not a copy, and a part that comes back is the same part under the same id (the reader's marks are keyed to it).
   What is typed into one text is one step up to a pause, a turn from writing to rubbing out, or about a line. */

/** @typedef {{ title: string, blocks: any[] }} EntryState */
/** @typedef {{ past: EntryState[], now: EntryState, future: EntryState[], run: { at: string, grew: boolean, size: number, last: number } | null }} EditHistory */

const STEPS = 200;
const PAUSE_MS = 1200;
const RUN_LETTERS = 80;
const FIELDS = ['text', 'cite', 'caption'];

/** @param {EntryState} now @returns {EditHistory} */
export function newHistory(now) { return { past: [], now, future: [], run: null }; }

/** Where two texts part: how far they run alike from the front, and from the back. @param {string} a @param {string} b */
function alike(a, b) {
  const most = Math.min(a.length, b.length);
  let head = 0, tail = 0;
  while (head < most && a[head] === b[head]) head++;
  while (tail < most - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return { head, tail };
}

/** The one text two states differ in, or null (a part put in, taken out or moved, or several texts at once).
 *  @param {EntryState} a @param {EntryState} b @returns {{ at: string, was: string, is: string } | null} */
function oneText(a, b) {
  if (a.title !== b.title) return a.blocks === b.blocks ? { at: 'title', was: a.title, is: b.title } : null;
  if (a.blocks.length !== b.blocks.length) return null;
  const i = b.blocks.findIndex((x, n) => x !== a.blocks[n]);
  if (i < 0 || b.blocks.some((x, n) => n > i && x !== a.blocks[n]) || a.blocks[i].id !== b.blocks[i].id) return null;
  const f = FIELDS.filter((k) => (a.blocks[i][k] || '') !== (b.blocks[i][k] || ''));
  return f.length === 1 ? { at: b.blocks[i].id + ':' + f[0], was: a.blocks[i][f[0]] || '', is: b.blocks[i][f[0]] || '' } : null;
}

/** A state with the part `next` holds at `i`, below the part it stands below there; last of all, with an empty line under it to
 *  write on. Words that stand under it in `next` stay there: in this state they were deleted, or joined to the text above.
 *  @param {EntryState} state @param {EntryState} next @param {number} i @returns {EntryState} */
function withPart(state, next, i) {
  const has = (/** @type {any} */ b) => state.blocks.some((x) => x.id === b.id);
  const above = next.blocks.slice(0, i).reverse().find(has), at = above ? state.blocks.findIndex((x) => x.id === above.id) + 1 : 0;
  const put = [next.blocks[i]], line = next.blocks[i + 1];
  if (at === state.blocks.length) put.push(line && line.type === 'p' && !(line.text || '').trim() && !has(line) ? line : { id: put[0].id + '_l', type: 'p', text: '' });
  return { title: state.title, blocks: [...state.blocks.slice(0, at), ...put, ...state.blocks.slice(at)] };
}

/** The entry changed. `late`: the id of a photo picked a while ago and saved only now. The reader may have pressed Undo
 *  meanwhile; what he took back can still come back, with the photo in it.
 *  @param {EditHistory} h @param {EntryState} next @param {number} at a clock, in ms @param {string | null} [late] */
export function recordEdit(h, next, at, late) {
  if (next.title === h.now.title && next.blocks === h.now.blocks) return;
  const t = oneText(h.now, next), run = h.run;
  h.run = null;
  let goesOn = false;
  if (t) {
    const { head, tail } = alike(t.was, t.is);
    const put = t.is.slice(head, t.is.length - tail), size = Math.max(put.length, t.was.length - head - tail);
    const grew = t.is.length >= t.was.length;
    goesOn = !!run && run.at === t.at && run.grew === grew && at - run.last < PAUSE_MS && size < RUN_LETTERS
      && (run.size < RUN_LETTERS || (grew && !/\s/.test(put)));
    h.run = { at: t.at, grew, size: size + (goesOn && run ? run.size : 0), last: at };
  }
  if (!goesOn) { h.past.push(h.now); if (h.past.length > STEPS) h.past.shift(); }
  h.now = next;
  const i = late ? next.blocks.findIndex((b) => b.id === late) : -1;
  h.future = i < 0 ? [] : h.future.map((s) => withPart(s, next, i));
}

/** One step back (-1) or forward (1): the entry as it stood then, or null when there is none. @param {EditHistory} h @param {-1 | 1} dir */
export function stepEdit(h, dir) {
  const from = dir < 0 ? h.past : h.future, to = dir < 0 ? h.future : h.past;
  const state = from.pop();
  if (!state) return null;
  to.push(h.now);
  h.now = state;
  h.run = null;
  return state;
}

/** Where the caret belongs after a step: behind what changed. An id of a text part, 'title', or a card's id with caret -1;
 *  a part the step took away sends it to the end of the text above. `textOf`: a part's text as its field shows it.
 *  @param {EntryState} was @param {EntryState} is @param {(part: any) => string} [textOf]
 *  @returns {{ id: string, caret: number } | null} */
export function placeOfStep(was, is, textOf = (part) => part.text || '') {
  if (was.title !== is.title) return { id: 'title', caret: is.title.length - alike(was.title, is.title).tail };
  const isText = (/** @type {any} */ b) => b.type === 'p' || b.type === 'h2' || b.type === 'quote';
  const before = new Map(was.blocks.map((b) => [b.id, b]));
  const changed = is.blocks.find((b) => before.get(b.id) !== b) || is.blocks.find((b, i) => b !== was.blocks[i] && was.blocks.length === is.blocks.length);
  if (changed) {
    const old = before.get(changed.id), text = textOf(changed);
    return { id: changed.id, caret: !isText(changed) ? -1 : old ? text.length - alike(textOf(old), text).tail : text.length };
  }
  const gone = was.blocks.findIndex((b, i) => b !== is.blocks[i]);
  const above = is.blocks.slice(0, Math.max(gone, 1)).reverse().find(isText);
  return above ? { id: above.id, caret: textOf(above).length } : null;
}

/* Parts deleted from an entry whose page is in the background, { partId: [entryId, when] }. Undo can still bring one back,
   so its marks stay; if the app is killed there, a start a day later takes them (hooks/use-journal-media-sweep.js). Not the
   very next: that may be a second window, with this page still open in the first. */
const CUT_PARTS_KEY = 'vot-journal-cut', CUT_HOLD_MS = 86400000;
/** @returns {Record<string, [string, number]>} */
function cutParts() { try { return JSON.parse(localStorage.getItem(CUT_PARTS_KEY) || '{}') || {}; } catch (_e) { return {}; } }

/** These are the entry's deleted parts now (none: its page was left, and they are dealt with). @param {string} eid @param {{ id: string }[]} parts */
export function noteCutParts(eid, parts) {
  const now = Date.now();
  writeCutParts(Object.entries(cutParts()).filter(([, [e]]) => e !== eid).concat(parts.map((p) => [p.id, [eid, now]])));
}
/** @param {[string, [string, number]][]} all */
function writeCutParts(all) {
  try {
    if (all.length) localStorage.setItem(CUT_PARTS_KEY, JSON.stringify(Object.fromEntries(all)));
    else localStorage.removeItem(CUT_PARTS_KEY);
  } catch (_e) { /* a full phone: the marks of a part he deleted stay in his lists */ }
}

/** What a kill left behind, once. @param {(eid: string, partId: string) => void} purge */
export function takeCutParts(purge) {
  const all = Object.entries(cutParts()), old = all.filter(([, [, when]]) => !(Date.now() - when < CUT_HOLD_MS));
  if (!old.length) return;
  writeCutParts(all.filter((x) => !old.includes(x)));
  old.forEach(([id, [eid]]) => purge(eid, id));
}
