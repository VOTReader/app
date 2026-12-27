/**
 * The annotation pass runs again over the page as it stands (use-dom-annotation-sync), and makes a jump that waits for it.
 * For what changes nothing it watches: an Answers topic's paragraphs mounted anew (the body painted, decorated, folded or
 * unfolded), and a link to a passage of the page the reader is on.
 */
export function hlDomChanged() {
  const w = /** @type {any} */ (window);
  w.__hlDomV = (w.__hlDomV || 0) + 1;
  w.dispatchEvent(new Event('vot-hl-dom'));
}
