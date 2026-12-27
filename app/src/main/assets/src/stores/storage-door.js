/* ═══════════════════════════════════════════════════════════════
   STORAGE DOOR — the page's way back to its storage
   ═══════════════════════════════════════════════════════════════
   An iPhone may end Safari's storage process while the app is in the background. What was saved is whole, but every
   connection to it is dead, and until Safari 26.5 (WebKit bug 309386) the page's own indexedDB and caches stay dead with
   it: each open is refused ("Connection to Indexed Database server lost") until the page is loaded again. A fresh empty
   frame has a way in of its own. So when a connection has ended, the page's indexedDB and caches become a new frame's, and
   whoever asks for them after that is let in. Frames are kept: their connections live as long as they do. A blob read
   before is dead too, and its address: 'vot-new-door' tells whoever holds one to read it again.
   Driven by ending the process under a page, in Safari's engine of 16.4 and of 27. */

/** Whether an error says that the storage behind a connection, or behind the way in, has ended. Safari has two sentences for it: "Connection
 *  to Indexed Database server lost", and for what was still unanswered "An internal error was encountered in the Indexed Database server".
 *  @param {any} err */
export const isEnded = (err) => !!err && (err.name === 'InvalidStateError' || /Indexed Database server/i.test(err.message));

/** Ways in made since the storage last answered, and when the last one was. One that is broken refuses them all, so there are only a few, and
 *  after those one a minute. */
let _made = 0, _at = 0;

/**
 * A new way in, once a connection opened through `from` has ended (or never came: null). Databases end together: the first
 * one makes the frame.
 * @param {IDBDatabase | null} db
 * @param {IDBFactory} from
 */
export function newDoor(db, from) {
  try {
    if (db) db.close();
    if (from !== indexedDB || (_made > 7 && Date.now() - _at < 60000)) return;
    _made++; _at = Date.now();
    const f = document.createElement('iframe');
    f.hidden = true;
    document.body.appendChild(f);
    const w = /** @type {any} */ (f.contentWindow);
    for (const k of ['indexedDB', 'caches']) if (w[k]) Object.defineProperty(window, k, { value: w[k], configurable: true });
    window.dispatchEvent(new Event('vot-new-door'));
  } catch (_e) { /* no frame to be had: the page's own way is tried */ }
}

/**
 * Run on an open database. One that turns out to have ended (its close event may come later, or never), or that ends again
 * while it is being opened, runs it once more on the next.
 * @template T
 * @param {() => Promise<IDBDatabase>} open
 * @param {(db: IDBDatabase) => void} ended
 * @param {(db: IDBDatabase) => T | Promise<T>} run
 * @returns {Promise<T>}
 */
export function onLive(open, ended, run) {
  const go = () => open().then((db) => new Promise((res) => { res(run(db)); }).catch((err) => { if (isEnded(err)) ended(db); throw err; })).then((v) => { _made = 0; return v; });
  return go().catch((err) => { if (isEnded(err)) return go(); throw err; });
}
