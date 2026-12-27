/* mark-keys: a block of words by its key, and the marks on one that is drawn at more than one place.

   A study note in Matthew stands after the chapter ("At the end") and at its verses ("In the text"), and each place gave it a
   key of its own: a mark made at one was not to be seen at the other. Each copy now names the others' keys in data-hl-also
   (ui/components/VerseNotes.jsx noteKeys), and a mark kept under any of them is on the words. What is kept stays where it is. */

/** The other keys of a block's words. @param {Element | null | undefined} el @returns {string[]} */
export const alsoKeys = (el) => ((el && el.getAttribute('data-hl-also')) || '').split(' ').filter(Boolean);

/** Every mark on a block's words. @param {Element | null | undefined} el @param {string} key its own @returns {any[]} */
export const marksAt = (el, key) => [key, ...alsoKeys(el)].flatMap((k) => AnnotationStore.get(k));

/** The block whose own key it is. @param {ParentNode} root @param {string} key @returns {HTMLElement | null} */
export const keyedBlock = (root, key) => root.querySelector('[data-hl-key="' + key.replace(/"/g, '\\"') + '"]');

/** The block with a mark's words, under whichever of its keys. @param {ParentNode} root @param {string} key @returns {Element | null} */
export const markedBlock = (root, key) => {
  const is = '="' + key.replace(/"/g, '\\"') + '"]';
  return root.querySelector('[data-hl-key' + is + ',[data-hl-also~' + is);
};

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
