// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   use-shared-songs-link — a pasted playlist link opens Songs on it
   (songs-sort slice 2, Corbin 2026-11-27: answer Timothy in Discord with one line)
   ═══════════════════════════════════════════════════════════════════════
   …/app/?songs=<key> (Share on a playlist: a sorted set, a maker, a volume or its
   chip; utils/songs-route.js songsFrameOfKey) opens Songs of the Letters on that
   playlist once, at boot, over whatever route the app restored, the hub beneath
   it so Back goes there. The parameter leaves the address so a reload does not
   open it again. The songs screen's opener (window.__openSongs) is set when the
   routes first draw; until then this waits a little, then gives up quietly.
   ═══════════════════════════════════════════════════════════════════════ */

import { songsFrameOfKey } from '../utils/songs-route.js';
import { openingUp, whenOpened, closeOpening, failOpening } from '../utils/opening.js';

const WAIT_MS = 250;
const TRIES = 40;

/** The playlist key in an address's query, or ''. @param {unknown} search @returns {string} */
export function sharedSongsKey(search) {
  if (typeof search !== 'string' || search.indexOf('songs=') < 0) return '';
  try {
    const k = new URLSearchParams(search).get('songs') || '';
    return songsFrameOfKey(k) ? k : '';
  } catch (_e) { return ''; }
}

/**
 * Open the ?songs= playlist, if the address names one. @param {any} win @returns {string} the key, or ''
 */
export function openSharedSongs(win) {
  const key = sharedSongsKey(win.location && win.location.search);
  if (!key && !openingUp(win, 'songs')) return '';
  whenOpened(() => {
    try {
      const u = new URL(win.location.href);
      u.searchParams.delete('songs');
      win.history.replaceState(win.history.state, '', u.pathname + u.search + u.hash);
    } catch (_e) { /* an address we cannot rewrite still opens the playlist */ }
  }, win);
  const opened = () => {   // the page over the app goes once the songs are drawn (utils/opening.js)
    if (openingUp(win)) win.requestAnimationFrame(() => win.requestAnimationFrame(() => closeOpening(win)));
  };
  /** @param {any[]} frames */
  const open = (frames) => {
    let tries = 0;
    const go = () => {
      if (typeof win.__openSongs === 'function') { win.__openSongs(frames, ''); opened(); return; }
      if (++tries < TRIES) win.setTimeout(go, WAIT_MS); else opened();
    };
    go();
  };
  if (key) open([{ k: 'hub' }, songsFrameOfKey(key)]);
  else failOpening({ text: 'Couldn’t find the songs this link points to. Part of the link may be missing.', button: 'Open Songs', onTap: () => open([{ k: 'hub' }]) }, win);
  return key;
}

/** Once, at boot. @returns {void} */
export function useSharedSongsLink() {
  React.useEffect(() => { openSharedSongs(window); }, []);
}
