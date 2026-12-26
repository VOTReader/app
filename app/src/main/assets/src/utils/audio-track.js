// @ts-check
/*
   audio-track — trusted VOT release-asset track primitives

   Playback and the Listening Library both accept track-shaped data from
   durable storage. Keeping their URL policy and display normalization here
   means an imported favorite can never turn the app into a generic remote
   audio loader, while the player and library stay in agreement about what a
   valid VOT recording looks like.
*/

/** GitHub release location that owns every shipped VOT audio asset. */
export const AUDIO_RELEASE_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/';

/** Sibling release owning the original whole-book Bible audiobooks
 *  (2026-08-09). A SEPARATE tag: GitHub enforces 1,000 assets per release and
 *  audio-v1 already carries ~729 letter tracks.
 *
 *  LEGACY, AND PERMANENT. Nothing queues from here any more — BRM ships
 *  per-chapter below — but saved Listening Library recordings and pre-switch
 *  resume snapshots hold these immutable URLs, so the tag stays live forever
 *  and the prefix stays in the trust boundary. Append-only; never prune. */
export const AUDIO_BIBLE_RELEASE_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-bible-v1/';

/** The Word of Promise per-chapter releases. 1,189 chapter files exceed the
 *  1,000-asset/release cap, so the edition spans two tags — the testament is
 *  encoded in the asset name ('wop1_' OT / 'wop2_' NT) and picks the tag. */
export const AUDIO_WOP_OT_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-wop-v1/';
export const AUDIO_WOP_NT_PREFIX = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-wop-v2/';

/** BRM KJV per-chapter releases — the same two-tag shape as the Word of
 *  Promise ('brm1_' OT / 'brm2_' NT), and the edition's live source since
 *  2026-08-09. The whole-book tracks it replaced stay reachable through
 *  AUDIO_BIBLE_RELEASE_PREFIX above. */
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

/* ── Songs of the Letters (2026-09-24) ─────────────────────────────────────
   The flock's songs live on GitHub Pages shard sites (Corbin, 2026-09-24:
   "Songs yes on repos"; contract $SWARM/calls/ai-music/catalog-schema.md),
   one URL per recording: https://votreader.github.io/songs-<shard>/<id>.mp3,
   where <id> is the 12-hex frame-hash id the catalog names. The boundary is
   ONE EXACT PATTERN, not a prefix: a prefix would let anything under those
   sites play, and ARCHITECTURE §23.1 calls widening the release list the one
   change that can turn this app into a generic remote loader. A song's
   identity in every store is its id, never its URL (a shard can be re-hosted);
   the URL is derived from { id, sh } by utils/song-catalog.js. */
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

/** Recorded Bible editions the app knows how to stream. Registry lives here
 *  (not in the lazy manifest) so Settings can list editions before the Bible
 *  corpus loads. `volKey` prefixes every BIBLE_AUDIO_MANIFEST key; anything
 *  starting with 'bible-' routes to a Bible release. Future voices:
 *  add an entry + manifest rows + release assets — nothing else.
 *
 *  TWO NAMES, AND THEY ARE NOT INTERCHANGEABLE. The KEY of this registry is
 *  the EDITION ID — the aligner's spelling (tools/batch-align-bible.py's own
 *  EDITIONS keys) — and it is what names the read-along timing file
 *  `src/data/bible-sync-<id>.js` and its global `BIBLE_SYNC_<ID>`. The
 *  `volKey` names audio manifests, queues and settings, and nothing else.
 *  They coincide for brm-kjv and wop-nkjv and DIVERGE for web-ebible
 *  (volKey 'bible-web'), which is exactly why slicing 'bible-' off a volKey
 *  to guess an edition id is a silent 404 waiting for the WEB alignment.
 *  Cross that boundary only through bibleSyncEditionFor/bibleSyncGlobalFor
 *  below; utils/audio-track.editions.test.js gates the two lists against the
 *  shipper so they cannot drift apart again. */
/** The edition every book is guaranteed to be offered in — the fallback when
 *  a selected edition does not carry a book. Named once: resolveBibleAudio
 *  reads it, and a future partial edition must not turn it into a literal at
 *  each call site. */
const BIBLE_AUDIO_DEFAULT = 'brm-kjv';

/**
 * THE edition declaration. tools/gen-bible-audio-manifest.mjs IMPORTS this and
 * drives its per-chapter expansion from it, so the manifest and the registry
 * cannot disagree about which editions exist, what their assets are named, or
 * which books they cover — they used to be two hand-kept lists.
 *
 *   assetPrefix  the <prefix><testament>_<bookId>_<NNN> asset-name stem;
 *                bibleAudioAssetUrl maps it to a release tag.
 *   cover        the edition's name on a lock screen (its picture and second line), where `label` is too long
 *                or `short` says too little (media-session.js).
 *   books        'all' for a whole-Bible edition, or an explicit array of app
 *                book ids for a partial one. REQUIRED — an edition that does
 *                not say what it covers cannot be checked against what it
 *                ships, and a missing book is exactly what a silent 404 looks
 *                like. Held to the manifest as a set difference BOTH ways.
 *   timed        optional, default true. false means "audio, no timings" — the
 *                loader must not keep asking for a sync file that does not
 *                exist (the Gospel of John film is a translation this corpus
 *                does not carry, so it ships as listening only).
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
    // TSOT = The Scriptures of Truth (Corbin 2026-09-21; "Sword" was an
    // expansion invented in cad47afb). The recording is the Matthew Study
    // Bible, Corrected Version, by Timothy with The Lord, read by Benjamin
    // (Drive: "18. TSOT New Testament (read by "Bejamin")", Drive's spelling).
    label: 'TSOT · The Scriptures of Truth (read by Benjamin)',
    short: 'Matthew · TSOT',
    cover: 'The Scriptures of Truth',
    /** One line the Browse row and the Settings picker show under the label. */
    description: 'Corrected Version by Timothy, with The Lord',
    translation: 'vot-matthew',
    volKey: 'bible-tsot-matthew',
    // No assetPrefix: this edition's assets are the archive's Drive ids, not a
    // <prefix><testament>_<book>_<NNN> naming rule, so the manifest rows come
    // from the Drive listing and the tag is DECLARED here instead of being
    // encoded in the asset name (Architect section 11). An opaque id plus a
    // declared tag is more honest than an id that secretly routes itself, and
    // it avoids a permanent duplicate: every release tag is append-only, so a
    // re-upload under bible naming could never have its first copy removed.
    driveFolder: '18. TSOT New Testament',
    releaseTag: AUDIO_RELEASE_PREFIX,
    books: ['matthew'],
  }),
  'john-film': Object.freeze({
    // The first LISTENING-ONLY edition. The Gospel of John film's narration is a
    // translation this corpus does not carry: a CPU probe scored it 0.461 against
    // KJV, BSB, LSV and YLT — four translations TIED at exactly that value, which
    // is a match on function words and not a match at all. Forced-aligning it
    // would paint the wrong words with HIGH confidence, which is worse than
    // painting nothing, so it ships with audio and no timings.
    label: 'John · The Gospel of John (film audio, no read-along)',
    short: 'John · Film',
    cover: 'The Gospel of John',
    description: 'Film audio, listening only',
    volKey: 'bible-john-film',
    assetPrefix: 'gjn',
    // gjn2_ is deliberately NOT in BIBLE_ASSET_STAMPS, and this edition must
    // therefore DECLARE its host. c48 removed bibleAudioAssetUrl's catch-all
    // fall-through to audio-bible-v1 ("a catch-all else is a guess"), so an
    // unstamped name now returns '' rather than a confidently wrong URL — which
    // is why the declaration is the mechanism this file already names: "an
    // edition that ships whole-book assets in future declares a releaseTag the
    // way Matthew does rather than inheriting this."
    releaseTag: AUDIO_BIBLE_RELEASE_PREFIX,
    books: ['john'],
    // NO `translation`, and absent rather than null: nothing in src/ reads an
    // edition's `.translation`, so null vs absent is unobservable today — but a
    // null is a VALUE, and the first consumer to write
    // `edition.translation || 'nkjv'` turns it into a confident wrong answer,
    // while a missing key reads as "not declared". Naming an id here would be
    // worse still: it would promise a text that cannot be produced.
    timed: false,
  }),
});

/** Reader code → the human name every surface prints. ONE registry: the
 *  player's `readerLabel()` reads it, the listening desk's Voice chips render
 *  it, and Settings builds the default-reader options from it — so a new
 *  reader code is one line here, not four scattered string literals.
 *
 *  Order is the app's reader RANK (Benjamin supersedes, then Timothy, then the
 *  synthesized readings), which is the order Settings offers them in. */
export const AUDIO_READERS = Object.freeze({
  B: 'Read by Benjamin',
  T: 'Read by Timothy',
  V: 'Text-to-speech',
  M: 'Read with music',
});

/**
 * Human label for a reader code, or null when unknown. `Object.hasOwn`, not a
 * bare index: 'toString' is not a reader.
 *
 * @param {unknown} code
 * @returns {string | null}
 */
export function audioReaderLabel(code) {
  return (typeof code === 'string' && Object.hasOwn(AUDIO_READERS, code))
    ? AUDIO_READERS[/** @type {keyof typeof AUDIO_READERS} */ (code)]
    : null;
}

/* SettingsScreen is a classic-globals module (no imports) — publish the
   registries the same way AudioLibraryStore bridges across bundles. audio-track
   rides bundles b + d, both booted before the lazy Settings screen loads.
   AUDIO_PLAYBACK_RATES publishes itself beside its own declaration further
   down — reading a `const` before its initializer runs is a TDZ throw, not a
   hoisted undefined, so a registry is published where it is declared. */
if (typeof globalThis !== 'undefined') {
  /** @type {any} */ (globalThis).BIBLE_AUDIO_EDITIONS = BIBLE_AUDIO_EDITIONS;
  /** @type {any} */ (globalThis).AUDIO_READERS = AUDIO_READERS;
  /** @type {any} */ (globalThis).bibleAudioOffered = bibleAudioOffered;
}

/**
 * Whether an edition may be OFFERED — listed, chosen, or resolved for a Listen
 * pill. THE one predicate, so a hidden edition cannot be hidden at four doors
 * and shown at a fifth: the Listening Library's shelf, the desk's Voice chips,
 * Settings' Bible Audio picker (through the globalThis bridge above), the
 * pill's resolver and the desk→settings bridge all ask here. Lookups by volKey
 * — a playing track's edition, its release tag, its sync file — are NOT doors
 * and do not ask: a recording already on the queue keeps its name.
 *
 * `unreleased` is the fact (the assets are not on the release), absent means
 * offered, and it is never written as false.
 *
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
 * The EDITION ID whose entry carries this volKey, or null. This is the
 * translation between the two names the registry holds: 'bible-web' is the
 * queue's name for a recording whose timings ship as 'web-ebible'.
 *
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
 * The global a shipped timings file declares for this volKey's
 * edition — `BIBLE_SYNC_<ID>`, the edition id upper-cased with its hyphens as
 * underscores, exactly as tools/batch-align-bible.py writes it. Null for a
 * volKey no edition claims, which a caller must read as "paint nothing"
 * rather than indexing the globals with an empty name.
 *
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
 * Build the canonical stream URL from a manifest's Drive-derived asset id.
 * Invalid ids become an empty string rather than widening the release path.
 *
 * @param {unknown} id
 * @returns {string}
 */
export function audioAssetUrl(id) {
  const asset = typeof id === 'string' ? id.trim() : '';
  return /^[A-Za-z0-9_-]+$/.test(asset) ? AUDIO_RELEASE_PREFIX + asset + '.mp3' : '';
}

/**
 * Canonical stream URL for a Bible-edition asset. The asset name picks its
 * release: the per-chapter editions carry a '<prefix><testament>_' stamp
 * ('wop1_'/'wop2_', 'brm1_'/'brm2_') routing to that edition's OT/NT tag.
 * Everything else falls through to audio-bible-v1, which is what the legacy
 * whole-book ids ('brm-kjv_genesis') still resolve to — note 'brm-kjv_' does
 * NOT match 'brm1_'/'brm2_', so old saved tracks keep their original host.
 * Same id policy as audioAssetUrl — invalid ids become ''.
 *
 * @param {unknown} id
 * @returns {string}
 */
/**
 * What an asset-name stamp says: which release hosts it, and which EDITION
 * recorded it. ONE table, because these are two readings of the same six
 * characters and a second copy is a second thing to drift — read-along has to
 * ask "which edition is playing" of the very name the URL builder routes on.
 *
 * A name matching no stamp is not a licence to guess: the URL falls through to
 * audio-bible-v1 (which is what the legacy whole-book ids resolve to) and the
 * edition reads as null.
 */
const BIBLE_ASSET_STAMPS = Object.freeze({
  wop1_: Object.freeze({ host: AUDIO_WOP_OT_PREFIX, edition: 'wop-nkjv' }),
  wop2_: Object.freeze({ host: AUDIO_WOP_NT_PREFIX, edition: 'wop-nkjv' }),
  brm1_: Object.freeze({ host: AUDIO_BRM_OT_PREFIX, edition: 'brm-kjv' }),
  brm2_: Object.freeze({ host: AUDIO_BRM_NT_PREFIX, edition: 'brm-kjv' }),
  web1_: Object.freeze({ host: AUDIO_WEB_OT_PREFIX, edition: 'web-ebible' }),
  web2_: Object.freeze({ host: AUDIO_WEB_NT_PREFIX, edition: 'web-ebible' }),
});

/** The stamp entry an asset name carries, or null. Stamps are 5 characters. */
function _stampOf(asset) {
  const stamp = asset.slice(0, 5);
  return Object.hasOwn(BIBLE_ASSET_STAMPS, stamp)
    ? BIBLE_ASSET_STAMPS[stamp] : null;
}

export function bibleAudioAssetUrl(id, tag) {
  const asset = typeof id === 'string' ? id.trim() : '';
  if (!/^[A-Za-z0-9_-]+$/.test(asset)) return '';
  // A DECLARED tag wins. An edition whose ids are opaque (Matthew ships
  // Drive ids) says where its bytes live instead of hiding the routing in
  // the name — and it must still be one of RELEASE_PREFIXES, or the trust
  // boundary would be decided by whoever edits the registry.
  if (typeof tag === 'string' && tag) {
    return RELEASE_PREFIXES.includes(tag) ? tag + asset + '.mp3' : '';
  }
  // The per-chapter editions route by the stamp their names carry.
  const stamp = _stampOf(asset);
  if (stamp) return stamp.host + asset + '.mp3';
  // The whole-book ids are '<editionId>_<book>' — a shape this app shipped and
  // still plays, so it is matched by NAME against the registry rather than
  // being whatever happens when nothing else matched. Derived, so a new
  // edition cannot silently join or leave it.
  //
  // ITS LIMIT, WRITTEN DOWN because deriving it from the registry is the one
  // guess left in an otherwise fact-based function: the loop widens with every
  // future edition, to cover ids that can never exist. 'tsot-matthew_matthew'
  // would route here, and audio-bible-v1 holds brm-kjv's 66 whole-book tracks
  // and nothing else, ever. Nothing constructs such an id today, so this is a
  // limit and not a defect. THIS ROUTE MEANS "legacy whole-book on
  // audio-bible-v1"; an edition that ships whole-book assets in future declares
  // a releaseTag the way Matthew does rather than inheriting this. (Architect,
  // §11 amendment.)
  for (const id of Object.keys(BIBLE_AUDIO_EDITIONS)) {
    if (asset.lastIndexOf(id + '_', 0) === 0) return AUDIO_BIBLE_RELEASE_PREFIX + asset + '.mp3';
  }
  // Everything else returns '', the same answer an invalid id gets. This used
  // to fall through to audio-bible-v1, which turned "I do not know this
  // edition" into a confidently wrong URL: an undeclared edition would 404 on
  // every chapter, at play time, instead of failing once where it was built.
  // A catch-all else is a guess; the two routes above are facts.
  return '';
}

/**
 * The release tag an edition declares, or '' when it routes by asset-name
 * stamp. One lookup, so the URL builder and anything comparing built URLs
 * cannot disagree about where an edition lives.
 *
 * @param {unknown} volKey
 * @returns {string}
 */
export function bibleReleaseTagFor(volKey) {
  const id = bibleSyncEditionFor(volKey);
  // OPTIONAL BY DESIGN: an edition whose asset names carry a stamp needs no
  // declaration, so the property is absent on every per-chapter entry and the
  // frozen literal's inferred type does not have it.
  const ed = id ? /** @type {{releaseTag?: string}} */ (
    BIBLE_AUDIO_EDITIONS[/** @type {keyof typeof BIBLE_AUDIO_EDITIONS} */ (id)]) : null;
  return (ed && ed.releaseTag) || '';
}

/**
 * The edition id THE STAMP TABLE NAMES for this asset id, or null.
 *
 * NOT the answer to "which edition is the reader hearing" — that is
 * resolveBibleAudio's `paint`, which reads the track's own key and proves it
 * against the manifest. This is a fact about the NAME, and it exists so the
 * one-table invariant stays checkable: every stamp bibleAudioAssetUrl routes
 * on also names an edition, so the two readings of an asset name can never
 * disagree.
 *
 * The old docstring said "the EDITION ID that recorded this asset", which is
 * what invited it to be used as identity, and it cannot serve as identity: an
 * edition whose assets are archive ids (TSOT Matthew's 28 Drive ids) carries
 * no stamp, so this returns null for a recording that is playing perfectly
 * well. A wrong comment is part of a defect, so it is part of the fix.
 *
 * @param {unknown} assetId  e.g. 'brm2_john_001'
 * @returns {string | null}  e.g. 'brm-kjv'
 */
export function bibleEditionOfAsset(assetId) {
  const asset = typeof assetId === 'string' ? assetId.trim() : '';
  if (!/^[A-Za-z0-9_-]+$/.test(asset)) return null;
  const stamp = _stampOf(asset);
  return stamp ? stamp.edition : null;
}

/**
 * The edition id of the recording a track holds, or null.
 *
 * Legacy whole-book tracks resolve to null here and that is correct: their
 * clock is book-relative, so per-chapter verse timings would be wrong against
 * them.
 *
 * @param {any} track
 * @param {any} manifest — BIBLE_AUDIO_MANIFEST, or null before the corpus loads
 * @returns {string | null}
 */
function _paintEditionOf(track, manifest) {
  const key = (track && typeof track.key === 'string') ? track.key : '';
  const divider = key.indexOf(':');
  // LOAD-BEARING AGAINST A KEY SHAPE TODAY'S DATA HAPPENS NOT TO CONTAIN, which
  // is a different claim from "unreachable" and the reason not to delete it.
  // A colonless key gives divider === -1, and slice(0, -1) CHOPS ONE CHARACTER:
  // 'bible-webx' becomes 'bible-web', a real volKey that resolves to a real
  // edition. So this stops a name that never said 'bible-web' from painting
  // bible-web's clock. Biting it out leaves the suite green only because all
  // 198 shipped keys carry exactly one interior colon (Verifier, measured, with
  // a control of two planted bad keys reading 2) — it goes live the day a
  // generator emits a key without one.
  if (divider < 1 || divider >= key.length - 1) return null;
  const rows = manifest && manifest[key];
  if (!Array.isArray(rows)) return null;
  const asset = _assetIdOfTrack(track);
  if (!asset || !rows.some((row) => row && row[0] === asset)) return null;
  return bibleSyncEditionFor(key.slice(0, divider));
}

/** The asset id inside a track's stream URL, or ''. */
function _assetIdOfTrack(track) {
  const url = (track && typeof track.url === 'string') ? track.url : '';
  const tail = url.slice(url.lastIndexOf('/') + 1);
  return tail.slice(-4).toLowerCase() === '.mp3' ? tail.slice(0, -4) : '';
}

/**
 * The book id the Bible recordings go by. They have one Matthew, 'matthew'; the app has two pages of it, the Bible's
 * ('matthew-plain') and the Study Bible's ('matthew').
 * @param {string} bookId
 */
export const recordedBookId = (bookId) => (bookId === 'matthew-plain' ? 'matthew' : bookId);

/**
 * The Study Bible's own recording (The Scriptures of Truth, by Timothy). It reads the study's text, and no other recording
 * does: the study is heard in it or not at all, never in an audiobook of the Bible (Timothy and Corbin, 2026-12-24).
 */
export const STUDY_BIBLE_VOL = 'bible-tsot-matthew';

/**
 * The two different questions a Bible surface asks about editions, answered
 * from DIFFERENT inputs and never confused for one another.
 *
 *   offer  — which edition this BOOK is offered in. The selected edition when
 *            BIBLE_AUDIO_MANIFEST carries rows for it, else the default, else
 *            null. Resolves with NOTHING playing, because the Listen pill has
 *            to render before any audio exists. It FALLS BACK, and that is its
 *            whole job: one partial edition must not blank 65 books.
 *   paint  — which edition the recording CURRENTLY PLAYING belongs to, read
 *            from the track's own KEY and PROVED against the manifest row that
 *            key names. Null when nothing plays, when the track carries no
 *            key, when the key names no edition we know, and when the edition
 *            it names does not carry the asset.
 *
 * `paint` NEVER falls back to `offer`. A fallback there would fire on exactly
 * the case the fallback exists for — a reader on a book the selected edition
 * lacks, playing a library track from a third edition — and paint one
 * edition's clock over another's voice.
 *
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
  // A selection whose assets are not on the release stands in as the default
  // — not as 'off', which would blank every book for a reader who chose it,
  // and not as itself, which is a 404 on every chapter. The persisted choice is
  // left alone so it comes back when the edition does.
  let offer = selected && !bibleAudioOffered(selected) ? BIBLE_AUDIO_EDITIONS[BIBLE_AUDIO_DEFAULT] : selected;
  // No bookId asked about → no per-book question to answer, so the selection
  // stands as given. With one, an edition that lacks the book yields to the
  // default rather than removing the pill from that book entirely.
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
  // Paint reads the KEY, not the asset name. The player builds every track's
  // key as `volKey + ':' + letterId`, so the edition is already on the object;
  // reading it out of the NAME instead was reaching for the instrument next to
  // the question, and it cannot see an edition whose assets are archive ids
  // (TSOT Matthew's 28 Drive ids carry no stamp, so paint was null for every
  // one of them and the wash went dead whatever timings shipped).
  //
  // The manifest row is what turns the key from a claim into a fact. A key is
  // stored data and a restored row can name an edition it does not hold; the
  // asset id comes from the URL, so requiring the row that key names to
  // CONTAIN it proves the key rather than trusting it. Without that, a lying
  // key paints one edition's clock over another's voice — the defect this
  // resolver exists to prevent, arriving through a different door.
  const editionId = _paintEditionOf(o.track, manifest);
  return { offer: offer || null, paint: (editionId && BIBLE_AUDIO_EDITIONS[editionId]) || null };
}

/**
 * Is this exactly one of VOT's immutable audio assets? The RELEASE_PREFIXES
 * list plus the one exact song pattern IS the boundary — nothing else
 * qualifies.
 *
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
 * Normalize untrusted persisted data into the public audio-player Track shape.
 * The returned object is always a new value, so callers can safely store it
 * without retaining references into an import payload.
 *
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
 * The part label a player surface should PRINT beside a title — or null when
 * printing it would only echo the title back.
 *
 * Since the per-chapter Bible editions began titling each track by its chapter
 * (2026-08-10, C2-A/A4), a chapter carries BOTH `title` "Genesis 2" and
 * `partLabel` "Chapter 2": the bar read "Genesis 2 · Chapter 2" and the desk's
 * head line said the number a third time in the same glance. The part label is
 * still the authoritative chapter (the jump-to-text, the read credit and the
 * voice switch all parse it), so it is the DISPLAY that suppresses, never the
 * data.
 *
 * The rule is deliberately narrow — TITLE-UNIQUE: suppress only when the title
 * already ends with the exact number the label names, as a separate word. So
 * "Chapter 2" beside "Genesis 12" survives (2 is not that title's last word),
 * as does every non-chapter label ("Part 2", "Addendum") and every Bible track
 * whose title names no chapter (a legacy whole-book recording).
 *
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
 * Where the playing track sits in its queue, counted in RECORDINGS the way the
 * collection screens count them: a letter split into parts is one recording, so
 * Volume One reads "2 of 30", never "2 of 31" (player brief 2026-10-22,
 * section 7). A per-chapter Bible track is a recording of its own although the
 * book's chapters share one key, and a track with no key (a section run's)
 * counts on its own.
 *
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
 * What is left after the playing track, in the unit the head counts (fix list 5): recordings, as queuePlace counts
 * them, so '1 of 30' sits over '29 left', never '30 left' because a letter's Addendum is a second entry. When only
 * the playing letter's own parts are left, they are said as parts. '' when nothing is left.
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
 * queuePlace counted over what can play with no signal (downloads brief 3j, picture 17: "1 of 3 · Skipped 27 not on
 * this phone"): units grouped as queuePlace groups them (a letter's parts once, a Bible chapter each), `onPhone(unit)`
 * says whether the player would play one (it passes over the rest). `at` is 0 while the current unit is not one of them.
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

/* ── durable-resume policy ────────────────────────────────────────────────
   Shared here rather than owned by the player, because the Listening Library
   surfaces have to describe the SAME judgment the player acts on: a row that
   says "2:10 left" and a tap that restarts from zero would be a lie. Pure
   constants, so both bundles import them directly (no runtime bridge). */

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
 * How far back Play steps after a pause of `ms`: nothing after a short one, a few words after a minute, a sentence or
 * two after an hour.
 * @param {number} ms @returns {number} seconds
 */
export function rewindAfter(ms) {
  return ms >= 3600000 ? 20 : ms >= 60000 ? AUDIO_RESUME_REWIND_SEC : 0;
}

/** Quick-chip rates the listening desk offers as SHORTCUTS. Since 2026-09-21
 *  (Corbin: "should be by 1% increments") this is no longer the domain: any
 *  1 % step in [AUDIO_RATE_MIN, AUDIO_RATE_MAX] persists. Nothing may pin the
 *  array's LENGTH. */
export const AUDIO_PLAYBACK_RATES = Object.freeze([0.75, 1, 1.25, 1.5, 1.75, 2]);
/** The product range. Chromium accepts 0.0625..16 and THROWS NotSupportedError
 *  outside it; below 0.5 speech is mush and above 3 it is noise, so the store
 *  clamps here and the element never sees an out-of-range value. */
export const AUDIO_RATE_MIN = 0.5;
export const AUDIO_RATE_MAX = 3;

/* Published for the classic-globals Settings screen (Listening → Default
   Speed), the same bridge BIBLE_AUDIO_EDITIONS / AUDIO_READERS use above.
   Declared HERE, next to the const, because the publish block above runs
   before this initializer. */
if (typeof globalThis !== 'undefined') {
  /** @type {any} */ (globalThis).AUDIO_PLAYBACK_RATES = AUDIO_PLAYBACK_RATES;
}

/**
 * Any value lands on a 1 % step inside the product range: float noise
 * (1.2500000001) resolves to its step, out-of-range clamps, garbage is normal
 * speed. Old persisted presets (0.75..2) pass through unchanged.
 *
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
