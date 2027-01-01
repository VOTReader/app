/* mark-keys: a block of words by its key, and the marks on one that is drawn at more than one place.

   A study note in Matthew stands after the chapter ("At the end") and at its verses ("In the text"), and each place gave it a
   key of its own: a mark made at one was not to be seen at the other. Each copy now names the others' keys in data-hl-also
   (ui/components/VerseNotes.jsx noteKeys), and a mark kept under any of them is on the words. What is kept stays where it is.
   So it is with three letters that have another id in The Holy Days than in their volume (utils/twin-letters.js). */

import { sharedState } from '../utils/shared-state.js';

/** @returns {typeof import('../utils/twin-letters.js') | undefined} */
const twins = () => /** @type {any} */ (window).twinLetters;

/** The other keys of a block's words. @param {Element | null | undefined} el @returns {string[]} */
export const alsoKeys = (el) => (el ? (el.getAttribute('data-hl-also') || '').split(' ').filter(Boolean).concat(twins()?.blocks(el.getAttribute('data-hl-key')) || []) : []);

/** Every mark on a block's words. @param {Element | null | undefined} el @param {string} key its own @returns {any[]} */
export const marksAt = (el, key) => [key, ...alsoKeys(el)].flatMap((k) => AnnotationStore.get(k).flatMap((a) => twins()?.mark(a, k, key) || a));

/** Every link on a letter block's words. @param {string} key @returns {any[]} */
export const linksAt = (key) => twins()?.links(key) || LinkStore.getForKeyPrefix(key);

/** Two Bibles side by side (ui/components/TwoBibles.jsx) have every verse twice. Which one a key on the page means is said by
 *  whoever takes words up, a tap, a choice or a copy: the one they stand in. */
const _st = sharedState('mark-keys', () => ({ second: false }));
/** @param {any} el @returns {boolean} */
export const inSecond = (el) => (_st.second = el instanceof Element && !!el.closest('.is-beside'));

/** Is it in the Bible words were last taken up in? On a page with one, always. @param {Element} el */
export const inThisBible = (el) => !el.closest('.two-bibles') || !!el.closest('.is-beside') === _st.second;

/** The block whose own key it is. @param {ParentNode} root @param {string} key @returns {HTMLElement | null} */
export const keyedBlock = (root, key) => {
  const is = '[data-hl-key="' + key.replace(/"/g, '\\"') + '"]';
  return /** @type {HTMLElement | null} */ ((_st.second && root === document && root.querySelector('.is-beside ' + is)) || root.querySelector(is));
};

/** The block with a mark's words, under whichever of its keys. @param {ParentNode} root @param {string} key @returns {Element | null} */
export const markedBlock = (root, key) => {
  const is = '="' + key.replace(/"/g, '\\"') + '"]';
  return root.querySelector('[data-hl-key' + is + ',[data-hl-also~' + is);
};

/** The verses a study note is on ("16:18"): its block opens with them, and its words follow right after (StudyPanels, InlineNotes). */
export const NOTE_NUMBER = '.scripture-ref-tag, .inline-note-tag, .vot-note-ref, .inline-vot-ref';

/**
 * Words with a key were drawn after the page was (an Answers topic's body, Matthew's notes in their other place): the
 * annotation pass runs again over them (use-dom-annotation-sync), so the reader's marks are on them. It also makes a jump that
 * waits for it: a link to a passage of the page the reader is on (use-from-letter-stack.js).
 */
export function markedWordsDrawn() {
  const w = /** @type {any} */ (window);
  w.__hlDomV = (w.__hlDomV || 0) + 1;
  window.dispatchEvent(new Event('vot-hl-dom'));
}
