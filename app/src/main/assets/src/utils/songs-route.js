/* ═══════════════════════════════════════════════════════════════════════
   songs-route — where a reader stands inside Songs of the Letters
   ═══════════════════════════════════════════════════════════════════════
   The Songs screens are ONE routed screen ('audio-library-songs') with a small
   stack of frames kept in the tab's existing `audioColKey` field, so the hub,
   a collection's list, a song page and the "read with music" shelf need no
   new tab field and no app.jsx line (README §7, L2). Back pops a frame; Back
   from the bottom frame leaves through the ordinary navOrigin.

   The stack is JSON after a `songs:` prefix, validated frame by frame on the
   way in: a tab restored from an older build, or any string that is not ours,
   reads as the hub rather than throwing.

   Frames:
     { k: 'hub' }            Songs, its first page
     { k: 'find', q? }       finding: the words typed
     { k: 'list', v, … }     a list. v: 'set:<name>' a sorted set (song-catalog.js songsInSet), 'set:maker:<name>' one person,
                             'snd:<sound>', 'col:<volKey>' a volume, 'top:new', the reader's own 'saved', 'liked', 'recent',
                             'kept' (on this phone), 'letter:<volKey:letterId>' one letter's songs and 'sung:<…>' only those
                             that sing its words; 'makers' is everybody. How it is narrowed rides beside it, so Back returns
                             to it: st a sound, by a person ('?' nobody knows who), w whose words ('0' | '1' | '2'),
                             vol a volume (or 'bible'), sp 'words' | 'about' of a volume
     { k: 'song', v }        a link to one song, or an older build's song page: a version's id or a family's. The screen
                             opens the list it is in with that song's page over it, and this frame goes
     { k: 'down' }           Download songs
     { k: 'readings' }       the letters read with music
   An older tab's frames still open: the hub with a sound is that sound's list, the hub with words is finding, 'shelf:<name>'
   the set of that name, 'top:loved' (gone 12-24) all songs.
   ═══════════════════════════════════════════════════════════════════════ */

export const SONGS_SCREEN = 'audio-library-songs';
const PREFIX = 'songs:';
const KINDS = ['hub', 'find', 'list', 'song', 'down', 'readings'];
/** What narrows a list, and what each may say. @type {Record<string, RegExp>} */
const CUTS = { st: /^[a-z-]{2,24}$/, by: /./, w: /^[012]$/, vol: /^[a-z0-9-]{1,40}$/, sp: /^(words|about)$/ };
/** Deeper than any real path (hub → list → song → another song …); the oldest
 *  frames above the root give way first. */
const MAX_FRAMES = 12;

/** @typedef {{ k: 'hub' | 'find' | 'list' | 'song' | 'down' | 'readings', v?: string, q?: string, st?: string, sp?: string,
 *   by?: string, w?: string, vol?: string }} SongsFrame */

/** @param {unknown} v @returns {string} */
const str = (v) => (typeof v === 'string' ? v.slice(0, 160) : '');

/**
 * One frame, or null when it is not one this build reads.
 * @param {unknown} raw @returns {SongsFrame | null}
 */
function frameOf(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const r = /** @type {any} */ (raw);
  if (KINDS.indexOf(r.k) < 0) return null;
  const q = str(r.q);
  if (r.k === 'hub' && str(r.st)) return { k: 'list', v: 'snd:' + str(r.st) };
  if (r.k === 'find' || (r.k === 'hub' && q.trim())) return q ? { k: 'find', q } : { k: 'find' };
  if (r.k === 'hub' || r.k === 'down' || r.k === 'readings') return { k: r.k };
  const v = str(r.v).replace(/^shelf:/, 'set:').replace(/^top:(?!new$).*/, 'set:all').replace(/^new$/, 'top:new');
  if (!v) return null;
  /** @type {SongsFrame} */
  const f = { k: r.k, v };
  if (r.k === 'list') for (const cut of Object.keys(CUTS)) if (CUTS[cut].test(str(r[cut]))) /** @type {any} */ (f)[cut] = str(r[cut]);
  return f;
}

/**
 * The frames an `audioColKey` holds — never empty: anything unreadable is the hub.
 * @param {unknown} key @returns {SongsFrame[]}
 */
export function decodeSongsRoute(key) {
  if (typeof key !== 'string' || key.lastIndexOf(PREFIX, 0) !== 0) return [{ k: 'hub' }];
  let raw;
  try { raw = JSON.parse(key.slice(PREFIX.length)); } catch (_e) { return [{ k: 'hub' }]; }
  const frames = Array.isArray(raw) ? raw.map(frameOf).filter(Boolean) : [];
  return frames.length ? /** @type {SongsFrame[]} */ (frames).slice(-MAX_FRAMES) : [{ k: 'hub' }];
}

/**
 * The `audioColKey` for a stack of frames.
 * @param {unknown[]} frames @returns {string}
 */
export function encodeSongsRoute(frames) {
  let list = (Array.isArray(frames) ? frames : []).map(frameOf).filter(Boolean);
  if (!list.length) list = [{ k: 'hub' }];
  if (list.length > MAX_FRAMES) list = [list[0]].concat(list.slice(list.length - MAX_FRAMES + 1));
  return PREFIX + JSON.stringify(list);
}

/** @param {unknown} key @param {SongsFrame} frame @returns {string} */
export function pushSongsFrame(key, frame) {
  return encodeSongsRoute(/** @type {unknown[]} */ (decodeSongsRoute(key)).concat([frame]));
}

/**
 * The stack with its top frame popped, or null when the top is the bottom
 * frame (Back then leaves the Songs screens).
 * @param {unknown} key @returns {string | null}
 */
export function popSongsFrame(key) {
  const frames = decodeSongsRoute(key);
  return frames.length > 1 ? encodeSongsRoute(frames.slice(0, -1)) : null;
}

/** The key a list is kept, shared and downloaded by (songsFrameOfKey's way back); '' for a frame without one: a reader's own list, one letter's
 *  songs, a list he has narrowed. @param {SongsFrame} f @returns {string} */
export function songsKeyOf(f) {
  const v = f.v || '';
  if (f.k !== 'list' || f.st || f.by || f.w || f.vol) return '';
  const key = v.startsWith('set:') ? v.slice(4) : /^(snd|col):/.test(v) ? v + (f.sp && v.startsWith('col:') ? ':' + f.sp : '') : '';
  return songsFrameOfKey(key) ? key : '';
}

/**
 * How deep in the Songs screens a tab stands: each page of theirs is a step for the browser's Back (use-history-sync).
 * A song's own frame is none: the screen opens the list it is in, and the frame goes.
 * @param {string} screen @param {unknown} key @returns {number}
 */
export function songsDepth(screen, key) {
  return screen === SONGS_SCREEN ? decodeSongsRoute(key).filter((f) => f.k !== 'song').length - 1 : 0;
}

/**
 * The stack with its top frame replaced (the hub remembering its Find box and
 * chip before a list opens over it, so Back returns to the same results).
 * @param {unknown} key @param {SongsFrame} frame @returns {string}
 */
export function replaceSongsTop(key, frame) {
  return encodeSongsRoute(/** @type {unknown[]} */ (decodeSongsRoute(key).slice(0, -1)).concat([frame]));
}

/**
 * The list frame a playlist key opens (songs-sort: a kept playlist, a ?songs= link): 'col:<vol>' and its chips
 * 'col:<vol>:words' | 'col:<vol>:about', a sorted set ('words', 'spoken' ...) or a maker ('maker:<cr>'). Null for
 * anything else: a key that is not one of these opens nothing.
 * @param {unknown} key @returns {SongsFrame | null}
 */
export function songsFrameOfKey(key) {
  // eslint-disable-next-line no-control-regex -- a key with a control character is refused
  if (typeof key !== 'string' || !key || key.length > 120 || /[\u0000-\u001f]/.test(key)) return null;
  const col = /^(col:[a-z0-9-]{1,40})(:(words|about))?$/.exec(key);
  if (col) return col[3] ? { k: 'list', v: col[1], sp: col[3] } : { k: 'list', v: col[1] };
  if (/^snd:[a-z-]{2,24}$/.test(key)) return { k: 'list', v: key };
  if (/^(maker:.+|[a-z]{3,20})$/.test(key)) return { k: 'list', v: 'set:' + key };
  return null;
}
