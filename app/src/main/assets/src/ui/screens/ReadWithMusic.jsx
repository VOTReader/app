/*
   ReadWithMusic -- "Letters read with music" (README §3.8, L7; picture final-06).

   A frame of the Songs screen ({ k: 'readings' }). These are READINGS, not
   songs: letters read aloud over music (reader M, now labelled "Read with
   music"). The list is the catalog's `readings` joined with every letter the
   app ships a reader-M rendition of (AUDIO_ALTERNATES, or AUDIO_MANIFEST where
   M is the only reader). A row's length is the whole reading's, every part of it
   (r11: two letters in two parts stated the first part's), and a reading that
   leaves out some of its letter says so. A row's ▶ plays the READING with M as the start
   voice, so read-along paints and the queue carries on through the collection
   like any letter; READ-ALONG plays it and opens the letter to read with it.

   The player, the catalog and the song pieces are read as free globals.
*/

import { READING_CHAIN } from '../../data/scripture-resolution.js';
import { useOnline } from '../components/OfflineAudioControls.jsx';
import { lengthsStore } from '../../utils/audio-lengths.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { tracksSeconds } from './AudioCollectionScreen.jsx';

/** @param {string} key @returns {{ volKey: string, id: string }} */
function splitKey(key) {
  const at = key.indexOf(':');
  return { volKey: key.slice(0, at), id: key.slice(at + 1) };
}

/** "the-water-of-siloam" → "The Water Of Siloam", until the letters land. @param {string} id */
function slugTitle(id) {
  return id.split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
}

/**
 * Every letter read with music, in reading order, with the length of what its ▶ plays (the build's lengths over every
 * part; until they land the catalog's own, which knows the first part only) and its note ("Part of the letter").
 * @returns {{ key: string, volKey: string, id: string, title: string, colLabel: string, index: number, d: number, note?: string }[]}
 */
export function readingLetters() {
  /** @type {string[]} */
  const keys = [];
  /** @type {Record<string, number>} */
  const dur = {};
  const add = (key, d) => {
    if (typeof key !== 'string' || key.indexOf(':') < 1) return;
    if (keys.indexOf(key) < 0) { keys.push(key); dur[key] = 0; }
    dur[key] += Number(d) || 0;
  };
  const cat = typeof SongCatalog !== 'undefined' && SongCatalog.loaded ? SongCatalog : null;
  if (cat) for (const r of cat.readings()) add(r.key, r.d);
  const g = /** @type {any} */ (globalThis);
  const alternates = g.AUDIO_ALTERNATES || {};
  for (const key of Object.keys(alternates)) {
    const list = alternates[key];
    if (Array.isArray(list) && list.some((r) => Array.isArray(r) && r[0] === 'M')) add(key, 0);
  }
  const manifest = g.AUDIO_MANIFEST || {};
  for (const key of Object.keys(manifest)) {
    const rows = manifest[key];
    if (Array.isArray(rows) && rows.length && rows.every((r) => Array.isArray(r) && r[1] === 'M')) add(key, 0);
  }
  const reg = g.COL_BY_KEY;
  // In reading order; a collection this build does not register is left out (its letters cannot open).
  const rank = (/** @type {string} */ volKey) => READING_CHAIN.indexOf(volKey);
  return keys.map((key) => {
    const { volKey, id } = splitKey(key);
    const col = reg && typeof reg.get === 'function' ? reg.get(volKey) : null;
    const letters = col && typeof g.colLetterArr === 'function' ? g.colLetterArr(col) : [];
    const index = Array.isArray(letters) ? letters.findIndex((l) => l && l.id === id) : -1;
    const letter = index >= 0 ? letters[index] : null;
    const reading = typeof AudioPlayer !== 'undefined' ? AudioPlayer.renditionsFor(volKey, { id }, null).find((r) => r.reader === 'M') : null;
    const tracks = reading ? reading.tracks : [];
    return {
      key, volKey, id, title: (letter && letter.title) || slugTitle(id), colLabel: (col && col.label) || '', index,
      d: tracksSeconds(tracks) || (tracks.length > 1 ? 0 : dur[key]), note: reading && reading.note ? reading.note.replace(/ /g, '\u00a0') : undefined,
    };
  }).filter((r) => rank(r.volKey) >= 0).sort((a, b) => {
    const ca = rank(a.volKey), cb = rank(b.volKey);
    return ca !== cb ? ca - cb : a.index - b.index;
  });
}

/**
 * @param {{ state: any }} props
 */
export function ReadWithMusic({ state }) {
  const online = useOnline();
  useStoreVersion(lengthsStore);
  const rows = readingLetters();
  const cur = Array.isArray(state.queue) ? state.queue[state.qi] : null;
  const active = playerIsActive(state);
  const play = (row) => {
    if (cur && cur.key === row.key && cur.readerCode === 'M') { AudioPlayer.toggle(); return; }
    AudioPlayer.playLetter({ volKey: row.volKey, letter: { id: row.id, title: row.title }, collectionLabel: row.colLabel || null, reader: 'M' });
  };
  const readAlong = (row) => {
    if (!(cur && cur.key === row.key && cur.readerCode === 'M' && active)) play(row);
    if (typeof window.__openAudioText === 'function') window.__openAudioText({ key: row.key, title: row.title }, true);   // picked here to read
  };
  return (
    <>
      <header className="songs-hero songs-list-hero">
        <p className="songs-intro">The words light up as they are read.</p>
      </header>
      <section className="songs-section reading-list" aria-label="Letters read with music">
        {rows.length ? rows.map((row) => {
          const here = !!(cur && cur.key === row.key && cur.readerCode === 'M');
          // Offline, a reading not on this phone cannot play (2026-10-05); the one playing can always pause.
          const off = !online && !here && !AudioPlayer.playableNow(row.volKey, row.id);
          return (
            <div key={row.key} className={'reading-row' + (here ? ' is-current' : '') + (off ? ' is-unavailable' : '')}>
              <SongPlayButton playing={here && active} label={row.title + ', read with music'} onClick={() => play(row)} disabled={off} />
              <button type="button" className="songs-row-main reading-row-main" onClick={() => play(row)} disabled={off}>
                <span className="songs-row-copy"><strong>{row.title}</strong><small>{[row.colLabel, row.d ? songClock(row.d) : '', row.note].filter(Boolean).join(' · ')}</small></span>
              </button>
              <button type="button" className="reading-along" onClick={() => readAlong(row)} disabled={off} aria-label={'Read along with ' + row.title}>Read-along</button>
            </div>
          );
        }) : <p className="songs-empty">The letters are still loading.</p>}
      </section>
    </>
  );
}
