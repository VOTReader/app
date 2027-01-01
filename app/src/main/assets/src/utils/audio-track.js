// @ts-check
/* Which recordings are ours, where they lie, and how a track looks. The player and the library both take tracks from
   stored data: with the addresses checked here, an imported one can never make the app play anything else from the web. */

/** GitHub release location that owns every shipped VOT audio asset. */
export const AUDIO_RELEASE_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/';

/**
 * The old recordings of whole Bible books. Nothing queues from here any more, but saved recordings hold these
 * addresses: the release stays for good. (A release of its own, for GitHub allows 1,000 files in one.)
 */
export const AUDIO_BIBLE_RELEASE_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-bible-v1/';

/** The Word of Promise by chapters: two releases, and the name of the file says which ('wop1_' OT, 'wop2_' NT). */
export const AUDIO_WOP_OT_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-wop-v1/';
export const AUDIO_WOP_NT_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-wop-v2/';

/** BRM KJV by chapters, the same way ('brm1_', 'brm2_'). */
export const AUDIO_BRM_OT_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-brm-v1/';
export const AUDIO_BRM_NT_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-brm-v2/';

/** World English Bible per-chapter releases (ebible.org recording, public
 *  domain) — 'web1_' OT / 'web2_' NT, the third recorded edition. */
export const AUDIO_WEB_OT_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-web-v1/';
export const AUDIO_WEB_NT_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-web-v2/';

/** Every release prefix a stored/played track may point at — the whole trust
 *  boundary. Anything else is rejected. */
const RELEASE_PREFIXES = Object.freeze([
  AUDIO_RELEASE_PREFIX,
  AUDIO_BIBLE_RELEASE_PREFIX,
  AUDIO_WOP_OT_PREFIX,
  AUDIO_WOP_NT_PREFIX,
  AUDIO_BRM_OT_PREFIX,
  AUDIO_BRM_NT_PREFIX,
  AUDIO_WEB_OT_PREFIX,
  AUDIO_WEB_NT_PREFIX,
]);

/* ── Songs of the Letters ──
   https://votreader.github.io/songs-<shard>/<id>.mp3, where <id> is the catalog's 12 hex digits. One exact pattern and
   no prefix, for a prefix would let anything on those sites play. A song goes by its id everywhere, never by its
   address, which can change (utils/song-catalog.js). */
const SONG_URL = /^https:\/\/votreader\.github\.io\/songs-\d+\/[0-9a-f]{12}\.mp3$/;
const SONG_ID = /^[0-9a-f]{12}$/;
/** The queue-key namespace of a song: `song:<id>`. Never a letter's key, so a
 *  song can never earn read credit, drive "Turn the Page" or paint read-along. */
export const SONG_KEY_PREFIX = 'song:';

/** @param {unknown} id @returns {boolean} a catalog song id (12 lowercase hex) */
export function isSongId(id) {
  return typeof id === 'string' && SONG_ID.test(id);
}

/** @param {unknown} key @returns {boolean} a `song:<id>` queue key */
export function isSongKey(key) {
  return typeof key === 'string' && key.lastIndexOf(SONG_KEY_PREFIX, 0) === 0
    && isSongId(key.slice(SONG_KEY_PREFIX.length));
}

/** @param {unknown} key @returns {string} the song id inside a `song:<id>` key, or '' */
export function songIdOfKey(key) {
  return isSongKey(key) ? /** @type {string} */ (key).slice(SONG_KEY_PREFIX.length) : '';
}

/** @param {unknown} url @returns {boolean} exactly one song mp3 on a shard site */
export function isSongUrl(url) {
  return typeof url === 'string' && SONG_URL.test(url);
}

/**
 * The Bible recordings. Here and not in the manifest, so that Settings can list them before that has loaded. A new one:
 * an entry, its manifest rows, its files.
 * Two names that are not the same: the KEY is the edition's id, which names its timings (`src/data/bible-sync-<id>.js`,
 * `BIBLE_SYNC_<ID>`); `volKey` names manifests, queues and settings. web-ebible has the volKey 'bible-web', so never
 * cut one out of the other: bibleSyncEditionFor and bibleSyncGlobalFor.
 */
/** Where a book comes from when the chosen edition lacks it. */
const BIBLE_AUDIO_DEFAULT = 'brm-kjv';

/**
 * tools/gen-bible-audio-manifest.mjs builds the manifest from this.
 *   assetPrefix the files are <prefix><testament>_<bookId>_<NNN> (bibleAudioAssetUrl)
 *   cover its name on a lock screen, where `label` is too long or `short` says too little
 *   books 'all', or a list of book ids; required, and checked against the manifest both ways
 *   timed false: listening only, no timings to ask for
 */
export const BIBLE_AUDIO_EDITIONS = Object.freeze({
  'brm-kjv': Object.freeze({
    label: 'KJV · Biblical Restoration Ministries',
    short: 'KJV · Biblical Restoration',   // A08.5: 'BRM' read as a code
    translation: 'kjv',
    volKey: 'bible-brm-kjv',
    assetPrefix: 'brm',
    books: 'all',
  }),
  'wop-nkjv': Object.freeze({
    label: 'NKJV · The Word of Promise (Dramatized)',
    short: 'NKJV · Dramatized',
    cover: 'NKJV · The Word of Promise',
    translation: 'nkjv',
    volKey: 'bible-wop-nkjv',
    assetPrefix: 'wop',
    books: 'all',
  }),
  'web-ebible': Object.freeze({
    label: 'WEB · World English Bible',
    short: 'WEB',
    translation: 'web',
    volKey: 'bible-web',
    assetPrefix: 'web',
    books: 'all',
  }),
  'tsot-matthew': Object.freeze({
    // TSOT is The Scriptures of Truth: the Matthew Study Bible's text, by Timothy with The Lord, read by Benjamin.
    label: 'TSOT · The Scriptures of Truth (read by Benjamin)',
    short: 'Matthew · TSOT',
    cover: 'The Scriptures of Truth',
    /** One line the Browse row and the Settings picker show under the label. */
    description: 'Corrected Version by Timothy, with The Lord',
    translation: 'vot-matthew',
    volKey: 'bible-tsot-matthew',
    // No assetPrefix: its files have ids of their own, so the release is named here.
    driveFolder: '18. TSOT New Testament',
    releaseTag: AUDIO_RELEASE_PREFIX,
    books: ['matthew'],
  }),
  'john-film': Object.freeze({
    // Listening only: the film reads a translation the app does not have, and timings made on another would light the
    // wrong words.
    label: 'John · The Gospel of John (film audio, no read-along)',
    short: 'John · Film',
    cover: 'The Gospel of John',
    description: 'Film audio, listening only',
    volKey: 'bible-john-film',
    assetPrefix: 'gjn',
    // gjn2_ is not in BIBLE_ASSET_HOSTS, so this edition declares its host (an unknown name gets no URL).
    releaseTag: AUDIO_BIBLE_RELEASE_PREFIX,
    books: ['john'],
    // No `translation`, and not null either: an id here would promise a text there is not.
    timed: false,
  }),
});

/**
 * Each reader's code and name, for everything that names one. In the order of Settings: Benjamin, Timothy, then the
 * made voices.
 */
export const AUDIO_READERS = Object.freeze({
  B: 'Read by Benjamin',
  T: 'Read by Timothy',
  V: 'Text-to-speech',
  M: 'Read with music',
});

/**
 * Null when unknown. By hasOwn: 'toString' is no reader.
 * @param {unknown} code
 * @returns {string | null}
 */
export function audioReaderLabel(code) {
  return (typeof code === 'string' && Object.hasOwn(AUDIO_READERS, code))
    ? AUDIO_READERS[/** @type {keyof typeof AUDIO_READERS} */ (code)]
    : null;
}

/* Settings reads these from the window. Each is published where it is declared: a `const` cannot be read before. */
if (typeof globalThis !== 'undefined') {
  /** @type {any} */ (globalThis).BIBLE_AUDIO_EDITIONS = BIBLE_AUDIO_EDITIONS;
  /** @type {any} */ (globalThis).AUDIO_READERS = AUDIO_READERS;
  /** @type {any} */ (globalThis).bibleAudioOffered = bibleAudioOffered;
}

/**
 * May this edition be listed or chosen? The one question for every list, picker and pill. Not for a recording that
 * plays already: that keeps its name.
 * `unreleased`: its files are not there yet. Absent means offered; never written as false.
 * @param {{volKey: string, unreleased?: boolean} | null | undefined} ed  a registry entry
 * @returns {boolean}
 */
export function bibleAudioOffered(ed) {
  return !!ed && !ed.unreleased;
}

/** Registry entry for a settings.bibleAudio value, or null for 'off'/unknown. */
export function bibleAudioEdition(setting) {
  return (typeof setting === 'string' && Object.hasOwn(BIBLE_AUDIO_EDITIONS, setting))
    ? BIBLE_AUDIO_EDITIONS[/** @type {keyof typeof BIBLE_AUDIO_EDITIONS} */ (setting)]
    : null;
}

/**
 * The edition's id for a volKey, or null: 'bible-web' is 'web-ebible'.
 * @param {unknown} volKey - e.g. 'bible-web'
 * @returns {string | null} e.g. 'web-ebible'
 */
export function bibleSyncEditionFor(volKey) {
  if (typeof volKey !== 'string' || !volKey) return null;
  for (const id of Object.keys(BIBLE_AUDIO_EDITIONS)) {
    if (BIBLE_AUDIO_EDITIONS[/** @type {keyof typeof BIBLE_AUDIO_EDITIONS} */ (id)].volKey === volKey) return id;
  }
  return null;
}

/**
 * The global of its timings (BIBLE_SYNC_<ID>, as tools/batch-align-bible.py writes it); null means: light nothing.
 * @param {unknown} volKey - e.g. 'bible-web'
 * @returns {string | null} e.g. 'BIBLE_SYNC_WEB_EBIBLE'
 */
export function bibleSyncGlobalFor(volKey) {
  const id = bibleSyncEditionFor(volKey);
  return id ? 'BIBLE_SYNC_' + id.toUpperCase().replace(/-/g, '_') : null;
}

const ASSET_NAME = /^[A-Za-z0-9_-]+\.mp3$/;
const MAX_KEY = 240;
const MAX_TITLE = 240;
const MAX_SUB = 240;
const MAX_READER = 24;
const MAX_PART = 120;

/**
 * The address of a letter's recording, '' for an invalid id.
 * @param {unknown} id
 * @returns {string}
 */
export function audioAssetUrl(id) {
  const asset = typeof id === 'string' ? id.trim() : '';
  return /^[A-Za-z0-9_-]+$/.test(asset) ? AUDIO_RELEASE_PREFIX + asset + '.mp3' : '';
}

/**
 * The release each asset-name stamp is hosted on. A name with no stamp is not a licence to guess: see
 * bibleAudioAssetUrl.
 */
const BIBLE_ASSET_HOSTS = Object.freeze({
  wop1_: AUDIO_WOP_OT_PREFIX,
  wop2_: AUDIO_WOP_NT_PREFIX,
  brm1_: AUDIO_BRM_OT_PREFIX,
  brm2_: AUDIO_BRM_NT_PREFIX,
  web1_: AUDIO_WEB_OT_PREFIX,
  web2_: AUDIO_WEB_NT_PREFIX,
});

/**
 * The address of a Bible recording: the release the edition names, else the one in the file's name, else the old whole
 * books'. '' for anything else.
 * @param {unknown} id
 * @param {string} [tag] the release tag its edition declares (bibleReleaseTagFor)
 * @returns {string}
 */
export function bibleAudioAssetUrl(id, tag) {
  const asset = typeof id === 'string' ? id.trim() : '';
  if (!/^[A-Za-z0-9_-]+$/.test(asset)) return '';
  // It must still be one of RELEASE_PREFIXES.
  if (typeof tag === 'string' && tag) {
    return RELEASE_PREFIXES.includes(tag) ? tag + asset + '.mp3' : '';
  }
  // The per-chapter editions route by the stamp their names carry (5 characters).
  const stamp = asset.slice(0, 5);
  if (Object.hasOwn(BIBLE_ASSET_HOSTS, stamp)) return BIBLE_ASSET_HOSTS[stamp] + asset + '.mp3';
  // The legacy whole-book ids are '<editionId>_<book>'. Only brm-kjv ever had them: a new edition with
  // whole-book assets declares a releaseTag.
  for (const id of Object.keys(BIBLE_AUDIO_EDITIONS)) {
    if (asset.lastIndexOf(id + '_', 0) === 0) return AUDIO_BIBLE_RELEASE_PREFIX + asset + '.mp3';
  }
  return '';
}

/**
 * The release an edition names; '' when the file's name says it.
 * @param {unknown} volKey
 * @returns {string}
 */
export function bibleReleaseTagFor(volKey) {
  const id = bibleSyncEditionFor(volKey);
  // Most have none.
  const ed = id ? /** @type {{releaseTag?: string}} */ (
    BIBLE_AUDIO_EDITIONS[/** @type {keyof typeof BIBLE_AUDIO_EDITIONS} */ (id)]) : null;
  return (ed && ed.releaseTag) || '';
}

/**
 * The edition of the recording a track holds, or null. Null for an old whole-book one: its clock runs over the book,
 * not the chapter.
 * @param {any} track
 * @param {any} manifest — BIBLE_AUDIO_MANIFEST, or null before the corpus loads
 * @returns {string | null}
 */
function _paintEditionOf(track, manifest) {
  const key = (track && typeof track.key === 'string') ? track.key : '';
  const divider = key.indexOf(':');
  // Keep this check though every shipped key passes it: with no colon, slice(0, -1) would turn 'bible-webx'
  // into 'bible-web', a real edition.
  if (divider < 1 || divider >= key.length - 1) return null;
  const rows = manifest && manifest[key];
  if (!Array.isArray(rows)) return null;
  const asset = assetIdOf(track.url);
  if (!asset || !rows.some((row) => row && row[0] === asset)) return null;
  return bibleSyncEditionFor(key.slice(0, divider));
}

/**
 * The file's name without `.mp3`, or ''.
 * @param {unknown} url @returns {string}
 */
export function assetIdOf(url) {
  const tail = typeof url === 'string' ? url.slice(url.lastIndexOf('/') + 1) : '';
  return tail.slice(-4).toLowerCase() === '.mp3' ? tail.slice(0, -4) : '';
}

/**
 * There is one recorded Matthew, 'matthew'; the app has two pages of it, the Bible's ('matthew-plain') and the Study
 * Bible's.
 * @param {string} bookId
 */
export const recordedBookId = (bookId) => (bookId === 'matthew-plain' ? 'matthew' : bookId);

/**
 * The Study Bible's own recording. It alone reads that text: the study is heard in it or not at all (Timothy and
 * Corbin).
 */
export const STUDY_BIBLE_VOL = 'bible-tsot-matthew';

/**
 * Two questions that are never mixed:
 * offer: the edition this BOOK is offered in: the chosen one when it has the book, else the default, else null.
 * paint: the edition of the recording that plays, from the track's own key and checked against the manifest row it
 * names; else null. It never falls back to `offer`, or one edition's clock would run over another's voice.
 * @param {{settings?:any, bookId?:string, track?:any}} opts
 * @returns {{offer: any, paint: any}}  registry entries, or null
 */
export function resolveBibleAudio(opts) {
  const o = opts || {};
  const selected = bibleAudioEdition(o.settings && o.settings.bibleAudio);
  const manifest = /** @type {any} */ (globalThis).BIBLE_AUDIO_MANIFEST || null;
  // The Study Bible's own recording reads another text than the Bible's Matthew.
  const carries = (ed) => !!(ed && manifest && o.bookId
    && manifest[ed.volKey + ':' + recordedBookId(o.bookId)]
    && !(o.bookId === 'matthew-plain' && ed.volKey === STUDY_BIBLE_VOL));
  // A chosen edition whose files are gone: the default stands in, and the choice is kept for when it is back.
  let offer = selected && !bibleAudioOffered(selected) ? BIBLE_AUDIO_EDITIONS[BIBLE_AUDIO_DEFAULT] : selected;
  // Without a book the choice stands.
  if (offer && o.bookId && !carries(offer)) {
    const fallback = BIBLE_AUDIO_EDITIONS[BIBLE_AUDIO_DEFAULT];
    offer = carries(fallback) ? fallback : null;
  }
  // The Study Bible ('matthew'): its own recording, whichever Bible voice is chosen.
  if (selected && o.bookId === 'matthew') {
    const own = bibleSyncEditionFor(STUDY_BIBLE_VOL);
    const ed = own ? BIBLE_AUDIO_EDITIONS[own] : null;
    offer = bibleAudioOffered(ed) && carries(ed) ? ed : null;
  }
  // From the key, for TSOT's file names say nothing. A key is stored data, so the row it names must hold the file.
  const editionId = _paintEditionOf(o.track, manifest);
  return { offer: offer || null, paint: (editionId && BIBLE_AUDIO_EDITIONS[editionId]) || null };
}

/**
 * One of RELEASE_PREFIXES, or a song: nothing else is ours.
 * @param {unknown} url
 * @returns {boolean}
 */
export function isVotAudioUrl(url) {
  if (typeof url !== 'string') return false;
  if (isSongUrl(url)) return true;
  const prefix = RELEASE_PREFIXES.find((p) => url.indexOf(p) === 0);
  return !!prefix && ASSET_NAME.test(url.slice(prefix.length));
}

/** @param {unknown} value @param {number} max @returns {string} */
function _text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * A track from stored data, checked. Always a new object.
 * @param {unknown} value
 * @returns {{ key: string | null, title: string, sub: string | null, url: string, readerCode: string, partLabel: string | null } | null}
 */
export function normalizeAudioTrack(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = /** @type {Record<string, unknown>} */ (value);
  if (typeof raw.url !== 'string' || !isVotAudioUrl(raw.url)) return null;
  // A song's key is DERIVED from its URL, whatever the stored row says: a song
  // must never carry a letter's key (it would earn that letter's read credit).
  const songId = isSongUrl(raw.url) ? raw.url.slice(raw.url.lastIndexOf('/') + 1, -4) : '';
  const key = songId ? SONG_KEY_PREFIX + songId : _text(raw.key, MAX_KEY);
  const sub = _text(raw.sub, MAX_SUB);
  const partLabel = _text(raw.partLabel, MAX_PART);
  return {
    key: key || null,
    title: _text(raw.title, MAX_TITLE) || 'Untitled recording',
    sub: sub || null,
    url: raw.url,
    readerCode: _text(raw.readerCode, MAX_READER),
    partLabel: partLabel || null,
  };
}

/**
 * The same in a queue, where it also keeps that the listener put it there himself (queue.js _enqueue), and the plan whose
 * Listen did (playPortion).
 * @param {unknown} value
 * @returns {(NonNullable<ReturnType<typeof normalizeAudioTrack>> & { added?: boolean, plan?: string | true }) | null}
 */
export function normalizeQueuedTrack(value) {
  const track = normalizeAudioTrack(value), { added, plan } = Object(value);
  return track && { ...track, ...(added === true ? { added } : null), ...(plan === true || (plan && typeof plan === 'string') ? { plan } : null) };
}

/**
 * The part label to print beside a title, or null when it would only say the title again: "Chapter 2" beside "Genesis
 * 2". Only when the title ends with that very number as a word of its own. The data keeps its label, for the jump to
 * the text and the read mark go by it.
 * @param {unknown} title
 * @param {unknown} partLabel
 * @returns {string | null}
 */
export function displayPartLabel(title, partLabel) {
  const label = typeof partLabel === 'string' ? partLabel.trim() : '';
  if (!label) return null;
  const match = label.match(/^Chapter (\d+)$/);
  if (!match) return label;
  const text = typeof title === 'string' ? title.trim() : '';
  const number = match[1];
  const at = text.length - number.length;
  // A separate trailing word: the digits must end the title AND be preceded by
  // a space (never by another digit, which is what makes "Genesis 12" safe).
  if (at > 0 && text.slice(at) === number && /\s/.test(text.charAt(at - 1))) return null;
  return label;
}

/**
 * Where the playing track stands, counted in recordings: a letter in parts is one. A Bible chapter is one, though the
 * book's chapters share a key; so is a track without a key.
 * @param {ReadonlyArray<{ key?: string | null, partLabel?: string | null } | null | undefined>} queue
 * @param {number} qi
 * @returns {{ at: number, of: number }}
 */
export function queuePlace(queue, qi) {
  let of = 0;
  let at = 0;
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    const before = i > 0 ? queue[i - 1] : null;
    const chapter = !!(t && typeof t.partLabel === 'string' && /^Chapter \d+$/.test(t.partLabel.trim()));
    if (!t || !t.key || chapter || !before || before.key !== t.key) of++;
    if (i === qi) at = of;
  }
  return { at, of };
}

/**
 * What is left, counted the same way ('29 left' under '1 of 30'). Only the playing letter's own parts left: said as
 * parts. '' when nothing is.
 * @param {ReadonlyArray<{ key?: string | null, partLabel?: string | null } | null | undefined>} queue
 * @param {number} qi
 * @returns {string}
 */
export function upNextWord(queue, qi) {
  const entries = Math.max(0, queue.length - (qi + 1));
  if (!entries) return '';
  const p = queuePlace(queue, qi);
  const recordings = p.of - p.at;
  if (recordings > 0) return recordings.toLocaleString('en-US') + ' left';
  return entries + (entries === 1 ? ' part left' : ' parts left');
}

/**
 * The same over what can play without a signal. `onPhone(unit)`: would the player play one? `at` is 0 while the current
 * one is not among them.
 * @param {Array<{ key?: string, partLabel?: string | null }>} queue
 * @param {number} qi
 * @param {(unit: any[]) => boolean} onPhone
 * @returns {{ at: number, of: number, skipped: number }}
 */
export function queuePlaceOnPhone(queue, qi, onPhone) {
  /** @type {any[][]} */
  const units = [];
  let cur = -1;
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    const before = i > 0 ? queue[i - 1] : null;
    const chapter = !!(t && typeof t.partLabel === 'string' && /^Chapter \d+$/.test(t.partLabel.trim()));
    if (!t || !t.key || chapter || !before || before.key !== t.key) units.push([]);
    units[units.length - 1].push(t);
    if (i === qi) cur = units.length - 1;
  }
  let of = 0;
  let at = 0;
  let skipped = 0;
  units.forEach((u, i) => {
    if (onPhone(u)) { of++; if (i === cur) at = of; } else skipped++;
  });
  return { at, of, skipped };
}

/* ── When a recording goes on, and when it starts over ──
   Here and not in the player, for the library's rows say the same ("2:10 left"). */

/** Below this many seconds a recording restarts — dropping a listener into
 *  the middle of an opening line is worse than replaying half a minute. */
export const AUDIO_RESUME_MIN_SEC = 30;
/** At or past this fraction of the length a recording reads as FINISHED: a
 *  place to start again, not a place to return to. */
export const AUDIO_RESUME_END_FRACTION = 0.97;
/** Rewind on resume — a few words of context beat an exact splice. */
export const AUDIO_RESUME_REWIND_SEC = 5;

/** How far back Play steps after a sleep timer ended the listening: past its 20 s fade, and a sentence more. */
export const SLEEP_REWIND_SEC = 30;

/**
 * How far back Play goes after a pause: nothing after a short one, a few words after a minute, a sentence or two after
 * an hour.
 * @param {number} ms @returns {number} seconds
 */
export function rewindAfter(ms) {
  return ms >= 3600000 ? 20 : ms >= 60000 ? AUDIO_RESUME_REWIND_SEC : 0;
}

/** Shortcuts only: any 1% step is allowed. */
export const AUDIO_PLAYBACK_RATES = Object.freeze([0.75, 1, 1.25, 1.5, 1.75, 2]);
/** Below 0.5 speech is mush, above 3 noise. */
export const AUDIO_RATE_MIN = 0.5;
export const AUDIO_RATE_MAX = 3;

/* Published for the Settings screen (Listening → Default Speed), HERE and not in
   the block above, which runs before this initializer. */
if (typeof globalThis !== 'undefined') {
  /** @type {any} */ (globalThis).AUDIO_PLAYBACK_RATES = AUDIO_PLAYBACK_RATES;
}

/**
 * Any value to a 1% step within the range; nonsense is normal speed.
 * @param {unknown} value
 * @returns {number}
 */
export function normalizeAudioRate(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 1;
  return Math.min(AUDIO_RATE_MAX, Math.max(AUDIO_RATE_MIN, Math.round(number * 100) / 100));
}

/** "1×", "1.5×", "1.37×" — the one spelling every readout, chip and
 *  valuetext uses, so a screen reader and the eye agree. */
export function formatAudioRate(rate) {
  return String(Math.round(rate * 100) / 100) + '×';
}
