/* What "Verify a Backup" says of a file: a parsed manifest (or an old v1/v2 payload) as sentences. The reading itself
   is the import's own path without the last step. In bundle-d. */

import { formatBytes } from './format-bytes.js';
import { countStoreRecords, readsStoresBlock } from './backup.js';
import { validateStorePayload, isKnownBackupPart, isRetiredBackupPart } from './import-validators.js';
import { storesSkippedWith, isSkippedWithSource } from './backup-related.js';
import { deviceCopy } from './device-word.js';
import { countMarks } from './mark-kinds.js';
import { pagesMarked } from './hl-keys.js';

/**
 * What a backup holds. Nothing here throws: what is malformed counts as zero, for the envelope was accepted before.
 *
 * Counted from the stores the file carries, by countStoreRecords, and not from its `counts`: an old backup says 1
 * journal entry however many it has. `counts` stands in only where there are no stores. Which block is the restore's
 * own choice (readsStoresBlock): a v1 file, or a v2 one without stores, is restored from the JSON strings in `data`. A
 * store the restore would skip (validateStorePayload) is in `skipped`.
 *
 * Highlights are counted by marks (`highlights`); a file with counts only can just say how many passages are marked
 * (`annotatedPassages`). Never both.
 *
 * `absent`: kinds the file does not carry; the phone's stay as they are, so a 0 would read as a wipe. `unknown`: kinds
 * it carries but cannot count. A dash for both.
 * @param {any} manifest
 * @returns {{
 * date: string | null,
 * records: number, storeCount: number,
 * mediaCount: number, mediaBytes: number,
 * notes: number, highlights: number, annotatedPassages: number,
 * journal: number, bookmarks: number,
 * links: number, plans: number, notebooks: number, journalNotebooks: number, readMarks: number,
 * absent: string[], skipped: string[], skippedStores: string[], unknown: string[], alsoReplaced: string[]
 * }}
 */
/**
 * The parts without a row on the counts sheet, in the order the restore's question names them. What only serves another
 * part is not named.
 * @type {Array<[string, string[]]>}
 */
export const ALSO_REPLACED = [
  ['settings and open tabs', ['vot-state', 'vot-note-default', 'vot-home-order', 'vot-library-order', 'vot-prophecy-cards']],
  ['reading history', ['vot-history', 'vot-recent-nav']],
  ['reading streak and stats', ['vot-reading-streak', 'vot-reading-stats']],
  ['saved and recent recordings in Listen', ['vot-audio-library']],
  ['your place in each recording', ['vot-audio-positions']],
  ['your place in the Garden', ['vot-garden-pos']],
  ['which tips you have seen', ['vot-welcomed', 'vot-about-seen', 'vot-garden-warning-acked', 'vot-ann-hint-dismissed', 'vot-tour-done']],
];

/** lw-engine-19: what Verify and the restore sheet say about a file of one session's additions (and the flow's guard). */
export const SESSION_ONLY_LINE = 'This is not a full backup: it holds only what was added while the saved data couldn’t open. When you restore it, choose Add what is missing, not Replace.';

/**
 * lw-engine-19: true for a file written while the saved library could not open (it marks itself `sessionOnly`).
 * @param {any} manifest
 * @returns {boolean}
 */
export function isSessionOnlyBackup(manifest) {
  return !!manifest && Array.isArray(manifest.sessionOnly) && manifest.sessionOnly.length > 0;
}

export function summarizeBackupManifest(manifest) {
  const counts = (manifest && manifest.counts && typeof manifest.counts === 'object')
    ? manifest.counts : {};
  const isMap = (/** @type {any} */ v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const exportVersion = (manifest && manifest.exportVersion !== undefined) ? manifest.exportVersion : 1;
  /** Stores the restore would skip (validateStorePayload refuses them, or their v1 string does not parse). */
  /** @type {Set<string>} */ const skippedStores = new Set();
  /** data-4: parts of the stores block a newer build wrote; the restore has no place for them and writes none. */
  /** @type {string[]} */ const newerParts = [];
  /** @type {Record<string, any> | null} */
  let stores = null;
  if (readsStoresBlock(manifest)) {
    /** @type {Record<string, any>} */ const all = isMap(manifest.stores) ? manifest.stores : {};
    /** @type {Record<string, any>} */ const block = {};
    for (const k of Object.keys(all)) { if (isRetiredBackupPart(k)) continue; if (isKnownBackupPart(k)) block[k] = all[k]; else newerParts.push(k); }
    newerParts.sort();
    for (const k of Object.keys(block)) if (validateStorePayload(k, block[k]).length) skippedStores.add(k);
    // As the restore: a part computed from a skipped part is skipped with it (backup-related.js).
    for (const k of storesSkippedWith([...skippedStores], (n) => n in block)) skippedStores.add(k);
    stores = block;
  } else if (exportVersion === 1 || exportVersion === 2) {
    // Only objects and arrays are stores, a flag ('1') is none; a string that cannot be parsed is a store the restore
    // fails to write.
    /** @type {Record<string, any>} */ const fromData = {};
    if (manifest && isMap(manifest.data)) {
      for (const k of Object.keys(manifest.data)) {
        const raw = manifest.data[k];
        if (k.indexOf('vot-') !== 0 || isRetiredBackupPart(k) || typeof raw !== 'string') continue;
        let v;
        // A store the restore knows and cannot parse fails; a name it does not know is passed over.
        try { v = JSON.parse(raw); } catch (_e) { if (validateStorePayload(k, undefined).length) skippedStores.add(k); continue; }
        if (validateStorePayload(k, v).length) skippedStores.add(k);
        else if (v && typeof v === 'object') fromData[k] = v;
      }
    }
    // As the restore's V1 fallback: a part computed from a skipped or unparsed part is skipped with it.
    for (const k of storesSkippedWith([...skippedStores], (n) => n in fromData)) { skippedStores.add(k); delete fromData[k]; }
    stores = fromData;
  }
  // A v3 manifest without stores restores none, whatever its `counts` say.
  let records = 0;
  let storeCount = 0;
  /** @type {Map<string, number>} */
  const byStore = new Map();
  const add = (k, n) => { byStore.set(k, n); records += n; storeCount += 1; };
  // A store the restore will skip writes nothing, so it adds no records and no store.
  if (stores) {
    for (const k of Object.keys(stores)) if (!skippedStores.has(k)) add(k, countStoreRecords(stores[k]));
  }
  // Media: a v3 array or a v2 id map is restored (and what it omits pruned); a v1 file's media is never read.
  const media = manifest && exportVersion !== 1 ? manifest.media : null;
  let mediaCount = 0;
  let mediaBytes = 0;
  const tally = (m) => { if (m && typeof m.size === 'number') mediaBytes += m.size; };
  if (Array.isArray(media)) {            // v3 manifest: metadata array
    mediaCount = media.length;
    media.forEach(tally);
  } else if (media && typeof media === 'object') {  // v2: id → record map
    const vals = Object.values(media);
    mediaCount = vals.length;
    vals.forEach(tally);
  } else if (exportVersion !== 1 && typeof counts._media === 'number') {
    mediaCount = counts._media;
  }
  const writes = (/** @type {string} */ k) => byStore.has(k) && !skippedStores.has(k);
  const pick = (/** @type {string} */ k) => (writes(k) ? byStore.get(k) || 0 : 0);
  // Photos and voice notes apart, and whether every one the journal shows is in the file: the exporter leaves out what
  // it cannot read, while the entry still points at it.
  /** @type {Array<{ id: string, type?: string }>} */
  const mediaList = Array.isArray(media) ? media.filter((m) => m && typeof m === 'object')
    : media && typeof media === 'object' ? Object.keys(media).map((id) => ({ ...(media[id] || {}), id }))
      : [];
  const photos = mediaList.filter((m) => m.type === 'image').length;
  const voiceNotes = mediaList.filter((m) => m.type === 'audio').length;
  const mediaListed = Array.isArray(media) || (!!media && typeof media === 'object');
  const mediaChecked = !!stores && writes('vot-journal') && mediaListed;
  let journalMedia = 0;
  let missingPhotos = 0;
  let missingVoiceNotes = 0;
  if (mediaChecked) {
    const inFile = new Set(mediaList.map((m) => String(m.id)));
    const jr = /** @type {any} */ (stores)['vot-journal'];
    const list = jr && typeof jr === 'object' && Array.isArray(jr.list) ? jr.list : [];
    /** @type {Set<string>} */ const seen = new Set();
    for (const entry of list) {
      for (const b of (entry && Array.isArray(entry.blocks) ? entry.blocks : [])) {
        if (!b || (b.type !== 'image' && b.type !== 'audio') || !b.mediaId || seen.has(String(b.mediaId))) continue;
        seen.add(String(b.mediaId));
        journalMedia += 1;
        if (!inFile.has(String(b.mediaId))) { if (b.type === 'image') missingPhotos += 1; else missingVoiceNotes += 1; }
      }
    }
  }
  let highlights = 0;
  if (stores && writes('vot-annotations')) {
    const ann = stores['vot-annotations'];
    // As the Highlights list counts them: one over three verses is one, and a note without a color is not one.
    if (ann && typeof ann === 'object' && !Array.isArray(ann)) {
      highlights = countMarks(ann);
    }
  }
  // data-7: read marks live in vot-state's readItems, inside the one record the store rule counts for the
  // whole state; only a file that carries its stores can say how many.
  let readMarks = 0;
  if (stores && writes('vot-state')) {
    const st = stores['vot-state'];
    const items = st && typeof st === 'object' && !Array.isArray(st) ? st.readItems : null;
    if (items && typeof items === 'object' && !Array.isArray(items)) readMarks = Object.keys(items).length;
  }
  // Absent, skipped or unknown: a dash on the sheet for all three.
  /** @type {string[]} */ const absent = [];
  /** @type {string[]} */ const skipped = [];
  /** @type {string[]} */ const unknown = [];
  /** @param {string} store @param {string[]} fields @param {boolean} [countable] */
  const row = (store, fields, countable = true) => {
    if (skippedStores.has(store)) skipped.push(...fields);
    else if (!byStore.has(store)) absent.push(...fields);
    else if (!countable) unknown.push(fields[0]);
  };
  row('vot-notes', ['notes']);
  if (skippedStores.has('vot-annotations')) skipped.push('highlights', 'annotatedPassages');
  else if (!byStore.has('vot-annotations')) absent.push('highlights', 'annotatedPassages');
  else if (!stores) unknown.push('highlights');
  row('vot-journal', ['journal']);
  row('vot-bookmarks', ['bookmarks']);
  row('vot-links', ['links']);
  row('vot-reading-plans', ['plans']);
  row('vot-notebooks', ['notebooks']);
  row('vot-journal-notebooks', ['journalNotebooks']);
  row('vot-state', ['readMarks'], !!stores);
  if (!(Array.isArray(media) || (media && typeof media === 'object') || (exportVersion !== 1 && typeof counts._media === 'number'))) absent.push('mediaCount');
  // The kinds without a row, in a reader's words; a group is named when any of its parts is written.
  const alsoReplaced = ALSO_REPLACED.filter(([, names]) => names.some((n) => writes(n))).map(([words]) => words);
  return {
    date: (manifest && typeof manifest.exportDate === 'string') ? manifest.exportDate : null,
    // lw-engine-19: the file holds one session's additions only (backup.js buildV3Manifest): Merge, never Replace.
    sessionOnly: isSessionOnlyBackup(manifest),
    records,
    storeCount,
    mediaCount,
    mediaBytes,
    photos,
    voiceNotes,
    // True when the file has both a journal and a list of media to compare.
    mediaChecked,
    journalMedia,
    missingPhotos,
    missingVoiceNotes,
    notes: pick('vot-notes'),
    highlights,
    annotatedPassages: stores ? 0 : pick('vot-annotations'),
    journal: pick('vot-journal'),
    // As the Bookmarks list counts them: one for a page, however many an older version kept on it.
    bookmarks: stores && writes('vot-bookmarks') ? pagesMarked(stores['vot-bookmarks']).size : pick('vot-bookmarks'),
    // data-7: a backup of plans, links and progress read as four zeros.
    links: pick('vot-links'),
    plans: pick('vot-reading-plans'),
    // Two stores, two rows: a file that carries one of them must not read as replacing the other.
    notebooks: pick('vot-notebooks'),
    journalNotebooks: pick('vot-journal-notebooks'),
    readMarks,
    absent,
    skipped,
    skippedStores: [...skippedStores],
    newerParts,
    unknown,
    alsoReplaced,
  };
}

/**
 * "2 notes", "1 link"; what it holds none of is left out. For the Verify line and the restore's question.
 * @param {ReturnType<typeof summarizeBackupManifest>} s
 * @returns {string[]}
 */
export function describeBackupKinds(s) {
  /** @type {string[]} */
  const parts = [];
  /** @param {number} n @param {string} one @param {string} many */
  const add = (n, one, many) => { if (n) parts.push(n + ' ' + (n === 1 ? one : many)); };
  add(s.notes, 'note', 'notes');
  add(s.highlights, 'highlight', 'highlights');
  add(s.annotatedPassages, 'marked passage', 'marked passages');
  add(s.journal, 'journal entry', 'journal entries');
  add(s.bookmarks, 'bookmark', 'bookmarks');
  // data-7: the line named only the kinds above, so a plans-and-progress backup's warning line named nothing.
  add(s.links, 'link', 'links');
  add(s.notebooks, 'notebook', 'notebooks');
  add(s.journalNotebooks || 0, 'journal notebook', 'journal notebooks');
  add(s.plans, 'reading plan', 'reading plans');
  add(s.readMarks, 'place marked read', 'places marked read');
  return parts;
}

/**
 * "2 photos and 1 voice note" when each item says its kind, else "3 photos and voice notes".
 * @param {{ mediaCount: number, photos?: number, voiceNotes?: number }} s
 */
export function mediaWords(s) {
  const n = Number(s.mediaCount || 0);
  const p = Number(s.photos || 0);
  const v = Number(s.voiceNotes || 0);
  if (n && p + v === n) {
    return [p ? p + (p === 1 ? ' photo' : ' photos') : '', v ? v + (v === 1 ? ' voice note' : ' voice notes') : ''].filter(Boolean).join(' and ');
  }
  return n + _mediaNoun(n);
}
/** ' photo or voice note' / ' photos and voice notes', for a count that cannot be split by kind. @param {number} n */
const _mediaNoun = (n) => (n === 1 ? ' photo or voice note' : ' photos and voice notes');

/**
 * A warning about those the file lacks, the sentence that all are there, or ''.
 * @param {ReturnType<typeof summarizeBackupManifest>} s
 * @returns {{ text: string, warn: boolean }}
 */
export function describeMissingMedia(s) {
  const p = Number(s.missingPhotos || 0);
  const v = Number(s.missingVoiceNotes || 0);
  if (p + v) {
    const words = [p ? p + (p === 1 ? ' photo' : ' photos') : '', v ? v + (v === 1 ? ' voice note' : ' voice notes') : ''].filter(Boolean).join(' and ');
    const one = p + v === 1;
    return { text: words + ' your journal shows ' + (one ? 'is' : 'are') + ' not in this file. After a restore '
      + (one ? 'its place stays' : 'their places stay') + ' empty.', warn: true };
  }
  if (s.mediaChecked && Number(s.journalMedia || 0) > 0) return { text: 'Every photo and voice note your journal shows is in this file.', warn: false };
  return { text: '', warn: false };
}

/**
 * @param {ReturnType<typeof summarizeBackupManifest>} s
 * @param {string} integrity  'ok' | 'absent' | 'mismatch' | 'malformed' |
 * 'trailing' | 'truncated' — web readContainer /
 * native verify vocabularies both map onto these.
 * ANY OTHER VALUE reports that the check did not
 * complete, and never a defect in the file. The
 * native bridge returns `error:<reason>` when its
 * own verify session fails, and guessing on its
 * behalf is how an owner gets told a good backup is
 * corrupt.
 * @param {'v3'|'legacy'} kind
 * @param {{ count: number, bytes: number } | null} [salvaged]
 * REQUIRED when `integrity` is 'truncated': the media frames the reader
 * actually got back, from its own entries array. storage-backup-1 made
 * readContainer SALVAGE a damaged media stream instead of throwing, which
 * is right for import — but the manifest still declares every frame the
 * export wrote, so `s.mediaCount` becomes a claim about bytes this file can
 * no longer produce. Verify exists to tell the owner what the file can give
 * back; reporting the claim instead of the salvage is how someone keeps a
 * gutted backup and deletes the source. readContainer is the only producer
 * of 'truncated' and its caller has `entries` in hand, so this is always
 * available on the path a reader can reach. Omitting it does NOT default the
 * salvage to zero: the line drops its numbers and says some media could not
 * be read back, because a caller that forgot an argument must not be able to
 * tell the owner their media is gone.
 * @returns {{ message: string, level: 'ok' | 'warn' }}
 */
export function formatVerifyReport(s, integrity, kind, salvaged) {
  let when = 'an unknown date';
  if (s.date) {
    const d = new Date(s.date);
    if (!Number.isNaN(d.getTime())) when = d.toLocaleString();
  }
  const parts = describeBackupKinds(s);
  // The reader's own kinds; "67 records across 5 kinds of data" told him nothing.
  const detail = parts.length ? parts.join(', ') : s.records ? 'settings and other data' : 'nothing you made';
  let mediaBit = '';
  if (integrity === 'truncated' && s.mediaCount) {
    if (salvaged) {
      // 'N of M', never M: M is what the export wrote, N is what survives.
      mediaBit = ', plus ' + salvaged.count + ' of ' + s.mediaCount + _mediaNoun(s.mediaCount)
        + ' that can still be read' + (salvaged.bytes ? ' (' + formatBytes(salvaged.bytes) + ')' : '');
    } else {
      // Without a count no number: a 0 would say that all the media are gone.
      mediaBit = ', and some of its ' + s.mediaCount + _mediaNoun(s.mediaCount)
        + ' can’t be read';
    }
  } else if (integrity !== 'truncated' && s.mediaCount) {
    mediaBit = ', plus ' + mediaWords(s)
      + (s.mediaBytes ? ' (' + formatBytes(s.mediaBytes) + ')' : '');
  }
  const body = 'Backup from ' + when + ': ' + detail + mediaBit + '. ';

  // A warning whatever the checksum says: that part will not be restored.
  const skippedLine = describeSkipped(s);
  const missing = describeMissingMedia(s);
  let tail;
  let level = /** @type {'ok'|'warn'} */ (skippedLine || missing.warn ? 'warn' : 'ok');
  if (kind === 'legacy') {
    tail = 'Everything in it can be read. It is an older kind of backup, so make a new one when you can.';
  } else if (integrity === 'ok') {
    // id-datasafe 156: the CRC covers the manifest (every record); media frames are only
    // walked to their declared lengths, so say what was checked and no more.
    tail = s.mediaCount
      ? 'Everything in it can be read. Photos and voice notes were checked by their size only.'
      : 'Everything in it can be read.';
  } else if (integrity === 'absent') {
    tail = 'Everything in it can be read. It is an older kind of backup, so make a new one when you can.';
  } else if (integrity === 'truncated') {
    // Cut short, or a frame that disagrees with the manifest. Not the sentence about bytes at the end, which is the
    // opposite.
    tail = 'Some photos or voice notes in this file can’t be read. '
      + 'What is counted here can still be restored. '
      + 'Make a new backup.';
    level = 'warn';
  } else if (integrity === 'mismatch') {
    // id-datasafe 157: plain words for a failed checksum (the file still imports).
    tail = 'This file may be damaged. It can still be restored, but make a new backup as soon as you can.';
    level = 'warn';
  } else if (integrity === 'malformed' || integrity === 'trailing') {
    // The structure read well, the trailer did not. Only for the two values that mean it.
    tail = 'This file may have been cut short or changed. Make a new backup to be safe.';
    level = 'warn';
  } else {
    // Anything unknown, as v3ImportVerify's `error:<reason>` when the check itself failed: that says nothing about the
    // file.
    tail = 'The check didn’t finish, so the app can’t say whether this file is damaged. Check it again. If that keeps happening, make a new backup.';
    level = 'warn';
  }
  if (s.sessionOnly) level = 'warn';
  return { message: (s.sessionOnly ? SESSION_ONLY_LINE + ' ' : '') + body + (skippedLine ? skippedLine + ' ' : '') + (missing.text ? missing.text + ' ' : '') + tail, level };
}

/** Words for the kinds the counts sheet names, as a sentence lists them. */
const SKIPPED_WORDS = /** @type {Record<string, string>} */ ({
  notes: 'notes', highlights: 'highlights', journal: 'journal entries', bookmarks: 'bookmarks', links: 'links',
  plans: 'reading plans', notebooks: 'notebooks', journalNotebooks: 'journal notebooks', readMarks: 'read marks',
});
/** Stores behind the sheet's rows; any other store the restore skips is counted as "other parts". */
const ROW_STORES = ['vot-notes', 'vot-annotations', 'vot-journal', 'vot-bookmarks', 'vot-links', 'vot-reading-plans',
  'vot-notebooks', 'vot-journal-notebooks', 'vot-state'];

/**
 * The parts the restore will skip, or ''. "This app can't read", not "damaged": a newer app's shape is skipped as well.
 * @param {ReturnType<typeof summarizeBackupManifest>} s
 * @returns {string}
 */
export function describeSkipped(s) {
  const kinds = (Array.isArray(s.skipped) ? s.skipped : []).filter((k) => SKIPPED_WORDS[k]).map((k) => SKIPPED_WORDS[k]);
  // A part skipped only because its source was (a skipped journal's stats) is part of that kind's row.
  const all = Array.isArray(s.skippedStores) ? s.skippedStores : [];
  const others = all.filter((k) => ROW_STORES.indexOf(k) < 0 && !isSkippedWithSource(k, all)).length;
  if (others) kinds.push(others === 1 ? '1 other part' : others + ' other parts');
  if (!kinds.length) return '';
  return 'This app can’t read some of this backup, so a restore will skip its ' + kinds.join(', ')
    + deviceCopy(' and leave those as they are on this phone.');
}
