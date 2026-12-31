// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   use-shared-songs-link — a pasted playlist link opens Songs on it
   (songs-sort slice 2, Corbin 2026-11-27: answer Timothy in Discord with one line)
   ═══════════════════════════════════════════════════════════════════════
   …/app/?songs=<key> (Share on a playlist: a sorted set, a maker, a volume or its
   chip; utils/songs-route.js songsFrameOfKey) opens Songs of the Letters on that
   playlist once, at boot, over whatever route the app restored, the hub beneath
   it so Back goes there. With &song=<id> after it (Share on a song, 12-23) that
   version's page is over the list, silent till Play (utils/song-link.js). A reload does not open it again (settleAddress). The songs screen's opener (window.__openSongs) is set when the
   routes first draw; until then this waits a little, then gives up quietly.
   ═══════════════════════════════════════════════════════════════════════ */

import { songsFrameOfKey } from '../utils/songs-route.js';
import { askedFor, openingUp, settleAddress, closeOpening, failOpening } from '../utils/opening.js';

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
  const asked = askedFor(win), key = sharedSongsKey(asked);
  if (!key && !openingUp(win, 'songs')) return '';
  const song = /[?&]song=([0-9a-f]{12})(&|$)/.exec(asked);
  settleAddress(win);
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
  if (key) open([{ k: 'hub' }, songsFrameOfKey(key)].concat(song ? { k: 'song', v: song[1] } : []));
  else failOpening({ text: 'Couldn’t find the songs this link points to. Part of the link may be missing.', button: 'Open Songs', onTap: () => open([{ k: 'hub' }]) }, win);
  return key;
}

/**
 * ?garden=<page> (Share on a picture of the Garden), ?plan=<plan> (Share on a reading plan, utils/plan-link.js) and ?page=<name> (an
 * address of the app's other pages, utils/page-names.js): each has its own door in ui/screen-routes.jsx, which says no to what
 * the app does not have. @param {any} win
 */
export function openSharedPlace(win) {
  const q = new URLSearchParams(askedFor(win).split('#')[0]), kind = ['garden', 'plan', 'page'].find((k) => q.get(k));
  if (!kind || q.get('p')) return;   // `page` beside a passage: its page as a whole (use-shared-passage-link.js)
  settleAddress(win);
  let tries = 0;
  const go = () => {
    const door = kind === 'plan' ? win.__openPlan : kind === 'page' ? win.__openPage : win.__openGarden;
    if (typeof door !== 'function' && ++tries < TRIES) win.setTimeout(go, WAIT_MS);
    else if (door && door(q.get(kind))) win.requestAnimationFrame(() => win.requestAnimationFrame(() => closeOpening(win)));
    else failOpening({ text: 'Couldn’t find what this link points to. Part of the link may be missing.', button: 'Open VOTReader', onTap: () => closeOpening(win) }, win);
  };
  go();
}

/** Once, at boot. @returns {void} */
export function useSharedSongsLink() {
  React.useEffect(() => { openSharedSongs(window); openSharedPlace(window); }, []);
}
