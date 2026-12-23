/* device-word — what the app calls the device it runs on (visual2-6, audit 11-23).
   ─────────────────────────────────────────────────────────────────────────────
   The copy said "this phone" everywhere, and Corbin reads on a PC too, where "On this phone" and "free some
   space on the phone" are wrong. One helper names the device: 'phone' on a phone (and in the Android app on a
   phone), 'tablet' on a touch screen with a tablet's short side, 'computer' where the main pointer is a mouse.
   With no way to tell (no matchMedia: jsdom, an old WebView) it says 'phone', the words the app has always used.
   deviceCopy(s) rewrites the word "phone" in a line of copy, keeping its case ("This phone" -> "This computer").
   The answer is decided once per page: a device does not change what it is while the app runs. */

/** The short side, CSS px, past which a touch screen is a tablet (as use-forced-landscape's PHONE_SHORT_SIDE). */
const TABLET_SHORT_SIDE = 600;

/** @type {'phone' | 'tablet' | 'computer' | null} */
let _word = null;

/** @param {string} q */
function _mq(q) {
  try { return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !!window.matchMedia(q).matches; } catch (_e) { return false; }
}

/** @returns {'phone' | 'tablet' | 'computer'} */
export function deviceWord() {
  if (_word) return _word;
  let w = /** @type {'phone' | 'tablet' | 'computer'} */ ('phone');
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const touch = _mq('(pointer: coarse)');
    const mouse = _mq('(pointer: fine)');
    const s = typeof screen !== 'undefined' && screen ? Math.min(screen.width || 0, screen.height || 0) : 0;
    if (touch) w = s >= TABLET_SHORT_SIDE ? 'tablet' : 'phone';
    else if (mouse) w = 'computer';
  }
  _word = w;
  return w;
}

/** The device word in the case of the word it replaces ("Phone" -> "Computer", "PHONE" -> "COMPUTER").
 * @param {string} like @param {string} word */
function _cased(like, word) {
  if (like === like.toUpperCase()) return word.toUpperCase();
  if (like[0] === like[0].toUpperCase()) return word[0].toUpperCase() + word.slice(1);
  return word;
}

/** A line of copy with the word "phone" (and "phones") naming this device instead; anything else is left as written.
 * @param {string} s @returns {string} */
export function deviceCopy(s) {
  const word = deviceWord();
  if (word === 'phone' || typeof s !== 'string') return s;
  return s.replace(/\b(phone)(s?)\b/gi, (_m, p, plural) => _cased(p, word) + plural);
}

/** What a hand does here, in a line of copy. At a computer nothing answers a press and hold: words are dragged across,
 *  a card is dragged, a tab right-clicked. @param {string} finger @param {string} mouse @returns {string} */
export const byHand = (finger, mouse) => (deviceWord() === 'computer' ? mouse : finger);

/** Tests only: forget the decided word, so the next call looks again. */
export function _resetDeviceWord() { _word = null; }
