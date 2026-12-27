// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   song-places — the lists Songs offers: their names, what each holds and in what order, and how it narrows (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   Songs is one page of covers and one page for every list behind them (Corbin 2026-12-24: "more navigable ... I have to
   drill so far down"). A list is named by its frame's `v` (songs-route.js); the lists that stand side by side on a list's
   strip are a GROUP. What is in a list comes from the catalog (SongCatalog.songsForKey) and nowhere else, so a list,
   what Play all plays, what Download takes and what a shared link opens are always the same songs.
   A row is one SONG, whoever and however many made it; its versions stand behind its cover. */

import { OWN_LETTER_COLS } from '../data/scripture-resolution.js';
import { deviceCopy } from './device-word.js';
import { NetStatus } from './net-status.js';
import { SongCatalog, bySong, rowKeyOf, songsBySeveral } from './song-catalog.js';
import { SongKeep } from './song-keep.js';
import { NAME_UNKNOWN, plainTitle, songClock, songFromLine, songPart, songPeople, songPlace, songTongue, soundWord, versionWord } from './song-people.js';
import { GENRES } from './song-sort.js';
import { SongVotes } from './song-votes.js';

/** @typedef {import('./song-catalog.js').Song} Song */
/** @typedef {import('./songs-route.js').SongsFrame} SongsFrame */
/** @typedef {{ v: string, name: string }} SongPlace  a list: its frame's v, and its name */
/** @typedef {{ id: string, lead: Song, list: Song[], all: Song[], lit: Song[], title: string, count: string, line: string, sub: string, part: string, word: (s: Song) => string, others: Song[], people: boolean, label: string }} SongLine
 *   one song in a list. lead: the version that plays (leadNow); list: its versions that belong here; all: the lead's versions
 *   (SongCatalog.takesOf) that go by its name; count: how many versions its page has, where these are all of them; lit: those
 *   that light its row while they play; others: the ones behind its cover; line: who made it; sub: where its words come from;
 *   part: "Part of the letter", when every one of them sings only that; word: what one is told from another by;
 *   people: two or more made it, each their own way; label: the heading it stands under */
/** @typedef {{ way: string, any: string, options: { k: string, name: string, n: number }[] }} SongWay  one way to narrow a list */

export const WORD_ONLY = 'The Lord’s Word only';
/** Whose words, in three: how the lists by sound and by person are parted. */
const RANKS = [WORD_ONLY, 'Partly the Word', 'In the flock’s own words'];
/** The strip's names, and the longer one a list goes by where its neighbors do not stand beside it (a download, a kept
 *  playlist, a shared link). @type {Record<string, [string, string, string?][]>} */
const GROUPS = {
  word: [['set:only', WORD_ONLY], ['set:words', 'Sung', 'The Letters, sung'], ['set:several', 'Sung by several'], ['set:spoken', 'Spoken', 'Spoken word'],
    ['set:scripture', 'Scripture', 'Scripture, sung'], ['set:partly', 'Partly the Word']],
  own: [['set:about', 'About a Letter'], ['set:passage', 'About a Bible passage'], ['set:inspired', 'Inspired by the Letters'],
    ['set:prayers', 'Prayers'], ['set:originals', 'Flock originals']],
  all: [['top:new', 'New'], ['set:all', 'All songs']],
  yours: [['saved', 'Saved', 'Saved songs'], ['liked', 'Liked', 'Liked songs'], ['recent', 'Recently played'], ['kept', deviceCopy('On this phone')]],
};
/** Lists an older build offered: read, never offered again. @type {Record<string, string>} */
const OLD = { 'set:bible': 'Bible songs', 'set:unsorted': 'Not sorted yet' };
/** The sorted sets that have files of their own, in Songs' order: together they hold every sorted song once. */
export const FILE_SETS = ['words', 'spoken', 'scripture', 'partly', 'about', 'passage', 'inspired', 'prayers', 'originals'];
/** What a list can be narrowed by, and its button when it is not. */
const ANY = /** @type {Record<string, string>} */ ({ vol: 'Any volume', st: 'Any sound', by: 'Everyone', w: 'Any words', sp: 'Any words' });
const WAYS = /** @type {Record<string, string[]>} */ ({ word: ['vol', 'st', 'by'], sound: ['by', 'w'], person: ['st', 'w'], col: ['sp', 'st', 'by'], own: ['st', 'by'], all: ['st', 'by'] });
/** `by` of the recordings that came without a name. */
const NOBODY = '?';
/** Songs on New. */
const NEW_SONGS = 60;
const MAKER = 'set:maker:', SEVERAL = 'set:several';

/** The letters' own version: their order and names arrive after the catalog. */
const letters = () => { const c = /** @type {any} */ (globalThis).__votCorpus; return c && c.getVersion ? c.getVersion() : 0; };
/** @type {{ key: string, map: Map<string, any> }} */
let _memo = { key: '', map: new Map() };
/** Work something out once for the catalog and letters loaded now. @template T @param {string} name @param {() => T} make @returns {T} */
function once(name, make) {
  const key = SongCatalog.getVersion() + ':' + letters();
  if (_memo.key !== key) _memo = { key, map: new Map() };
  if (!_memo.map.has(name)) _memo.map.set(name, make());
  return _memo.map.get(name);
}

/** The group whose strip a list stands on; '' for one that stands alone (a letter's songs). @param {string} v */
export function groupOf(v) {
  if (v.startsWith('snd:')) return 'sound';
  if (v.startsWith('col:')) return 'col';
  if (v.startsWith(MAKER) || v === 'set:noname') return 'person';
  return Object.keys(GROUPS).find((g) => GROUPS[g].some((x) => x[0] === v)) || '';
}

/** A volume's name. @param {string} col */
function volumeName(col) {
  const reg = /** @type {any} */ (globalThis).COL_BY_KEY, entry = reg && reg.get ? reg.get(col) : null;
  return (entry && entry.label) || '';
}

/** The lists side by side on a strip, those with songs in them (a reader's own always stand all four). @param {string} group @returns {SongPlace[]} */
export function placesIn(group) {
  return once('in:' + group, () => {
    if (group === 'sound') {
      const styles = SongCatalog.styles();
      return Object.keys(GENRES).concat('spanish', 'instrumental').filter((k) => styles[k]).map((k) => ({ v: 'snd:' + k, name: styles[k] })).filter((p) => songsOf(p.v).length);
    }
    if (group === 'person') {
      const names = SongCatalog.songMakers().map((m) => m.name).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
      return names.map((name) => ({ v: MAKER + name, name })).concat(songsOf('set:noname').length ? [{ v: 'set:noname', name: NAME_UNKNOWN }] : []);
    }
    if (group === 'col') return OWN_LETTER_COLS.map((col) => ({ v: 'col:' + col, name: volumeName(col) })).filter((p) => p.name && songsOf(p.v).length);
    return (GROUPS[group] || []).map(([v, name]) => ({ v, name })).filter((p) => group === 'yours' || songsOf(p.v).length);
  });
}

/** What a list is called. `full`: where its neighbors do not stand beside it. @param {string} v @param {boolean} [full] @returns {string} */
export function placeName(v, full = false) {
  if (v.startsWith(MAKER)) return v.slice(MAKER.length);
  if (v === 'set:noname') return NAME_UNKNOWN;
  if (v === 'makers') return 'People';
  if (v.startsWith('snd:')) return SongCatalog.styles()[v.slice(4)] || GENRES[v.slice(4)] || 'Songs';
  if (v.startsWith('col:')) return volumeName(v.slice(4)) || 'Songs';
  if (/^(letter|sung):/.test(v)) {
    const at = songPlace({ src: { k: 'letter', id: v.slice(v.indexOf(':') + 1), c: 'h' } });
    return (at && at.title) || 'Songs from this letter';
  }
  for (const g of Object.keys(GROUPS)) for (const [key, name, long] of GROUPS[g]) if (key === v) return (full && long) || name;
  return OLD[v] || 'Songs';
}

/** The key a list is kept, shared and downloaded by; '' for one that has none (a reader's own, a letter's, New) or is narrowed.
 *  @param {SongsFrame} f @returns {string} */
export function keyOf(f) {
  const v = f.v || '';
  if (f.st || f.by || f.w || f.vol) return '';
  const key = v.startsWith('set:') ? v.slice(4) : /^(snd|col):/.test(v) ? v + (f.sp && v.startsWith('col:') ? ':' + f.sp : '') : '';
  return SongCatalog.isPlaylistKey(key) ? key : '';
}

/** A list's name by that key: a kept playlist's row, a download's. @param {string} key @returns {string} */
export function keyName(key) {
  const [, col, sp] = /^col:([^:]+):?(.*)$/.exec(key) || [];
  if (col) return placeName('col:' + col) + (sp ? ' · ' + (sp === 'words' ? 'The Letter’s words' : 'About the Letter') : '');
  return placeName(/^snd:/.test(key) ? key : 'set:' + key, true);
}

/** Stored ids as the songs they name, a hidden duplicate as its kept twin. @param {string[]} ids @returns {Song[]} */
export function songsOfIds(ids) {
  /** @type {Map<string, Song>} */
  const out = new Map();
  for (const id of ids) {
    let s = SongCatalog.songById(id);
    if (s && s.hid && s.dup) s = SongCatalog.songById(s.dup);
    if (s && !s.hid && s.sh) out.set(s.id, out.get(s.id) || s);
  }
  return [...out.values()];
}

/** The newest recording of each song, the newest first. @returns {Song[]} */
function newest() {
  const all = SongCatalog.songs().map((s, i) => ({ s, i })).filter(({ s }) => !s.hid && s.sh);
  all.sort((a, b) => (a.s.fs < b.s.fs ? 1 : a.s.fs > b.s.fs ? -1 : b.i - a.i));
  return SongCatalog.leadsOf(all.map((x) => x.s)).slice(0, NEW_SONGS);
}

/**
 * The songs of a list, every version, a song's versions together and its lead first.
 * @param {string} v @param {string} [sp] a volume's part @param {any} [library] the reader's own (AudioLibraryStore) @returns {Song[]}
 */
export function songsOf(v, sp = '', library = null) {
  if (v === 'saved' || v === 'recent') return library ? songsOfIds(v === 'saved' ? library.songSaved() : library.songRecent()) : [];
  if (v === 'liked') return songsOfIds(SongVotes.likedIds());
  // A song on the phone that the catalog has since hidden still shows, so it can be taken off.
  if (v === 'kept') return /** @type {Song[]} */ (SongKeep.keptIds().map((id) => SongCatalog.songById(id)).filter(Boolean));
  return once(v + '|' + sp, () => {
    if (v === 'top:new') return newest();
    if (v.startsWith('letter:')) return SongCatalog.songsForLetter(v.slice(7));
    if (v.startsWith('sung:')) return SongCatalog.songsForLetter(v.slice(5), { verbatim: true });
    const list = SongCatalog.songsForKey(v.startsWith('set:') ? v.slice(4) : v + (sp ? ':' + sp : ''), false);
    return groupOf(v) === 'word' ? byVolume(list) : list;
  });
}

/** 0 the Lord's Word only, 1 partly, 2 in the flock's own words. @param {Song} s */
export const rankOf = (s) => (SongCatalog.isWordOnly(s) ? 0 : SongCatalog.songTier(s) === 'partly' ? 1 : 2);

/** The volume a song's words are from, 'bible' for Scripture, '' for neither. @param {Song} s */
function volumeOf(s) {
  const { k, id, c } = s.src;
  return c === 'l' ? '' : k === 'bible' ? 'bible' : k === 'letter' ? id.split(':')[0] : '';
}

const VOLUMES = OWN_LETTER_COLS.concat('holydays', 'bible', '');
/** The Word's songs in the order of the volumes and their letters, by the version that leads each (the catalog goes by the
 *  song's own letter, and stood one volume inside another). @param {Song[]} list @returns {Song[]} */
function byVolume(list) {
  const spot = (/** @type {Song} */ s) => { const vol = volumeOf(s), at = vol && vol !== 'bible' ? songPlace(s) : null; return VOLUMES.indexOf(vol) * 1000 + (at ? Number(/\d+$/.exec(at.line)) : 0); };
  return bySong(list).map((l) => ({ l, at: spot(l[0]) })).sort((a, b) => a.at - b.at).flatMap((x) => x.l);
}

/** Does a song answer to what a list is narrowed by? @type {Record<string, (s: Song, k: string) => boolean>} */
const CUT = {
  st: (s, k) => SongCatalog.songSounds(s, k),
  by: (s, k) => (s.cr || NOBODY) === k,
  w: (s, k) => String(rankOf(s)) === k,
  vol: (s, k) => volumeOf(s) === k,
};

/** @param {string} way @returns {{ k: string, name: string }[]} everything a list could be narrowed to that way */
function choices(way) {
  if (way === 'st') return placesIn('sound').map((p) => ({ k: p.v.slice(4), name: p.name }));
  if (way === 'by') return placesIn('person').map((p) => ({ k: p.v === 'set:noname' ? NOBODY : p.name, name: p.name }));
  if (way === 'w') return RANKS.map((name, i) => ({ k: String(i), name }));
  if (way === 'sp') return [{ k: 'words', name: 'The Letter’s words' }, { k: 'about', name: 'About the Letter' }];
  return OWN_LETTER_COLS.map((col) => ({ k: col, name: volumeName(col) })).concat({ k: 'bible', name: 'Scripture' });
}

/** Who made it, in one line: "Yah’s Beats", "Isaiah and Taylor", "Yah’s Beats and others" (one more take without a name: "and another"). @param {Song[]} list */
export function castLine(list) {
  const people = songPeople(list), named = people.filter((p) => p.name);
  if (!named.length) return NAME_UNKNOWN;
  const rest = list.length - named[0].songs.length;
  return named.length > 2 || people.length > named.length ? named[0].name + (rest > 1 ? ' and others' : ' and another') : named.map((p) => p.name).join(' and ');
}

/** "December 24", with its year when that is not this one. @param {string} day */
function dayName(day) {
  const d = new Date(day.slice(0, 10) + 'T12:00:00');
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

/** What plays of a song: the first of these versions; with no signal, the first of them on the phone. @param {Song[]} list */
export const leadNow = (list) => (NetStatus.isOffline() && list.find((s) => SongKeep.isKept(s.id))) || list[0];

/** A list's songs as its page has them, a row each: sung by several, all the versions of a letter's words are one. @param {string} v @param {Song[]} [list] @returns {Song[][]} */
const rowsOf = (v, list = songsOf(v)) => (v === SEVERAL ? together(several(), list) : bySong(list));
const several = () => once('several', songsBySeveral);
/** Those of `sets` that `list` still has. @param {Song[][]} sets @param {Song[]} list */
function together(sets, list) {
  const has = new Set(list);
  return sets.map((l) => l.filter((s) => has.has(s))).filter((l) => l.length);
}

/** How many songs a list holds. @param {string} v @param {Song[]} [list] what is left of it */
export const countOf = (v, list) => rowsOf(v, list).length;

/** What plays of each song of a list, in its order. @param {string} v */
export const leadsNow = (v) => rowsOf(v).map(leadNow);

/** Songs that sing the words of several people's own takes stand as the letter's card; a row otherwise. @param {Song[]} list */
export const bySeveral = (list) => list.length > 1 && songPeople(list).filter((p) => p.name).length > 1;

/**
 * One song's row. @param {Song[]} list its versions that belong here, the one that leads first
 * @param {{ group?: string, label?: string, one?: boolean, several?: boolean }} [o] group: the list it stands in; one: the list
 *   is of single recordings (a reader's own), not of songs; several: two or more people's takes get the letter's card
 * @returns {SongLine}
 */
export function songLine(list, { group = '', label = '', one = false, several = false } = {}) {
  const lead = leadNow(list), takes = SongCatalog.takesOf(lead), mine = group === 'person', own = takes.filter((s) => s.f === lead.f);
  // Those of them that go by this name; on a person's page, the ones they made. How many there are is said where these are
  // all: others have the letter by names of their own, in rows of their own, and its page counts every one.
  const all = one || mine ? list : own, count = all.length > 1 && (mine || all.length === takes.length) ? all.length + '\u00a0versions' : '';
  return {
    id: one ? lead.id : rowKeyOf(lead), lead, list, all, lit: one ? list : own, title: one ? lead.t : SongCatalog.songTitle(lead), label, count,
    line: [mine ? '' : castLine(all), count].filter(Boolean).join(' · '),
    // A letter's own songs (group '') all come from it: how each sounds is what tells them apart.
    sub: (group && songFromLine(lead) ? [songFromLine(lead) + (lead.pt ? ', in part' : ''), songTongue(lead)].filter(Boolean).join(' · ') : '') || (group === 'sound' ? '' : versionWord(lead)),
    part: all.every((s) => s.pt) ? songPart(lead) : '', word: versionWord,
    others: (mine ? all : takes).filter((s) => s !== lead).slice(0, 2), people: several && bySeveral(list),
  };
}

/**
 * All the songs of a letter's own words as the letter's page has them: versions of one thing, whatever each is called. Where they
 * go by several names the card has the letter's, and a cover for each.
 * @param {Song[]} list in the order Next has them @param {string} title the letter's @param {(s: Song) => string} [word] @returns {SongLine}
 */
export function letterLine(list, title, word = versionWord) {
  const row = songLine(list, { several: true }), all = SongCatalog.takesOf(row.lead);
  const names = (/** @type {Song[]} */ of) => new Set(of.map((s) => plainTitle(SongCatalog.songTitle(s)))).size;
  const part = all.every((s) => s.pt) ? songPart(all[0]) : '', count = all.length > 1 ? all.length + '\u00a0versions' : '';
  return {
    ...row, all, lit: all, title: (names(all) > 1 && title) || row.title, count, part, word, people: names(list) > 1 || row.people,
    line: [castLine(all), count].filter(Boolean).join(' · '), sub: [word(row.lead), part].filter(Boolean).join(' · '),
  };
}

/** A letter's or a chapter's words, sung by several people. @param {Song[]} list its versions that belong here @param {string} [label] @returns {SongLine} */
export function severalLine(list, label = '') {
  const at = songPlace(list[0]);
  return { ...letterLine(list, at ? at.title || at.line : ''), label };
}

/** Rows of the same name get what else tells them apart: how each sounds (or its language), of those still alike whether
 *  one is read aloud, and then how long each is. @param {SongLine[]} rows */
export function tellApart(rows) {
  const look = (/** @type {SongLine} */ r) => [plainTitle(r.title), r.line, r.sub].join('|');
  const add = (/** @type {(r: SongLine) => string} */ keyOf, /** @type {(s: Song) => string} */ word) => {
    /** @type {Map<string, SongLine[]>} */
    const by = new Map();
    for (const r of rows) { const k = keyOf(r), own = by.get(k); if (own) own.push(r); else by.set(k, [r]); }
    for (const same of by.values()) if (same.length > 1) for (const r of same) {
      const w = word(r.lead);
      if (w && ![r.line, r.sub].join(' · ').split(' · ').includes(w)) r.line = [r.line, w].filter(Boolean).join(' · ');
    }
  };
  add((r) => plainTitle(r.title), versionWord);
  add(look, soundWord);
  add(look, (s) => songClock(s.d));
  return rows;
}

/**
 * A list as its page draws it: its songs, their rows, and the ways it narrows with what each choice would leave.
 * @param {SongsFrame} f @param {any} [library] @returns {{ songs: Song[], rows: SongLine[], ways: SongWay[] }}
 */
export function listOf(f, library = null) {
  const v = f.v || '', group = groupOf(v), one = group === 'yours';
  const cuts = /** @type {any} */ (f), all = songsOf(v, f.sp, library);
  const ways = (WAYS[group] || []).filter((w) => v !== 'top:new' && (w !== 'sp' || songsOf(v, 'words').length));
  const cut = (/** @type {Song[]} */ list, /** @type {string} */ but) => ways.reduce((l, w) => (w !== but && w !== 'sp' && cuts[w] ? l.filter((s) => CUT[w](s, cuts[w])) : l), list);
  const songs = cut(all, '');
  const label = (/** @type {Song} */ s) => (group === 'word' ? volumeName(volumeOf(s)) || (volumeOf(s) === 'bible' ? 'Scripture' : 'More of the Letters')
    : group === 'sound' || group === 'person' ? RANKS[rankOf(s)] : v === 'top:new' ? dayName(s.fs) : '');
  const rows = (one ? songs.map((s) => [s]) : rowsOf(v, songs)).map((l) => (v === SEVERAL ? severalLine(l, label(l[0]))
    : songLine(l, { group, label: label(l[0]), one, several: group === 'word' || !group })));
  return {
    songs, rows: tellApart(rows),
    ways: ways.map((way) => ({
      way, any: ANY[way],
      options: choices(way).map((c) => ({ ...c, n: countOf(v, way === 'sp' ? cut(songsOf(v, c.k), '') : cut(all, way).filter((s) => CUT[way](s, c.k))) })).filter((c) => c.n),
    })).filter((w) => w.options.length > 1 || cuts[w.way]),
  };
}

/* ── the covers the lists are known by ─────────────────────────────────── */

/** A cover each, one of the list's own songs, picked by eye: calm ones, no two alike. @type {Record<string, string>} */
const FACES = {
  'set:only': '940263e17930', 'set:words': 'edf0f7bd2eb9', 'set:several': '5c06a2e7b11d', 'set:spoken': 'a30576b87f93', 'set:scripture': 'd012436d0fae',
  'set:partly': '086ca1f67f03', 'set:about': 'c76c4b3c9d28', 'set:passage': '61119f4bc33c', 'set:inspired': 'fc2f62881e78', 'set:prayers': 'cf3b02b4e6e2',
  'set:originals': 'f2fe03d090a8', 'set:all': 'e61397c6f341',
  'snd:worship': '0e9fc93cbe76', 'snd:folk': '5445608ae01a', 'snd:country': '6b00548117a1', 'snd:rock': '9a97e3ee106c', 'snd:metal': '3e64985ec0b3',
  'snd:pop': '05064e1f48e2', 'snd:hip-hop': 'ba45bd23f45a', 'snd:rnb': '77bf1b6faa17', 'snd:dance': '41928875b747', 'snd:ambient': '9cd98f77d9c4',
  'snd:cinematic': 'fea7f11bd88b', 'snd:world': 'd8fa1021915b', 'snd:latin': '0fd0b0c97bba', 'snd:reggae': 'a329af55f58d', 'snd:a-cappella': '2f2b70c66d78',
  'snd:spanish': '8e014959c40f', 'set:noname': '7598d5927fb5',
  'col:one': 'bc59a8fc731f', 'col:two': '432c2047ba46', 'col:three': 'bf728161ec44', 'col:four': '4a1bb465b72a', 'col:five': 'cd3ee97bdb38',
  'col:six': '7fe401ded6ca', 'col:seven': '60972abf0a6f', 'col:rebuke': 'e470a7b874ca', 'col:wtlb1': 'a428d7d12961', 'col:wtlb2': 'fff560651f2a',
  'col:blessed': '19a062367000', 'col:flock': '0bc428d2ae5a', 'col:timothy': 'ff87aa6a382d',
};
/** The same for each person. @type {Record<string, string>} */
const PEOPLE = {
  CaiAsher13: '264372589c3b', DelightinTheWay: '8a210fc9c2ad', 'Eran & YahuShua': '5b38290abfba', EscrituraModerna: 'fed7d3ced311', hmarie777: '85623a38b1c2',
  'Hot Mess Daughter Of The KING!': 'db321c9517d5', Isaiah: 'ed76966f4e76', keeljerry69: '30de4ad0e32c', penniwoodz: '717e520fb190', 'Sariah & Eliana': 'f83e7dffbd2f',
  SharetheGospel: '3bf66ced3518', 'Sky of Sapphire': 'd2600402ef2d', 'Son Of A Doug': '9958969a1f58', SteadfastRepetition0776: '254ffc3895ea', Taylor: '36d843b753f2',
  'Trumpet Is Blaring': '05023dd86421', 'unrelenting siren': '756906fce4ba', WarnThemFromMe: '202fbb1b0abc', 'YahuShua & The Volumes of Truth': 'bebd61dfbec1',
  'YahuShua Reign': 'a80a4a11bf04', 'Yah’s Beats': 'ac7838b54fbe', 'Zimri YahuShua': '48bd9572f72f',
};
for (const name of Object.keys(PEOPLE)) FACES[MAKER + name] = PEOPLE[name];

/**
 * The song whose cover a list wears: the one picked for it, else its first that no other list wears.
 * @param {string} v @returns {Song | null}
 */
export function faceOf(v) {
  return once('face:' + v, () => {
    const list = songsOf(v), picked = list.find((s) => s.id === FACES[v]);
    if (picked) return picked;
    const worn = once('worn', () => new Set(Object.values(FACES))), face = list.find((s) => !worn.has(s.id) && !SongCatalog.isSpokenSong(s)) || list[0] || null;
    if (face) worn.add(face.id);
    return face;
  });
}

/** The first day the letter's card stood on Songs, and the song it began with. */
const FIRST = { day: Date.UTC(2026, 11, 24) / 864e5, song: 'come-love-awaits-you' };

/** The song of the day on Songs: of the Lord's Word only, sung by two or more, another each day. @param {Date} [now] @returns {Song[]} */
export function songOfTheDay(now = new Date()) {
  const all = several();
  if (!all.length) return [];
  const n = Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5) - FIRST.day + Math.max(0, all.findIndex((l) => l[0].f === FIRST.song));
  return all[((n % all.length) + all.length) % all.length];
}

/** The bytes of some songs. @param {Song[]} songs */
export const bytesOf = (songs) => songs.reduce((n, s) => n + s.b, 0);
