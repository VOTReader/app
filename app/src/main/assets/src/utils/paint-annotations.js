/** The document-wide annotation pass (highlights, links, bookmarks, note icons), for a page put in the DOM outside the screen's
 *  own render: a page beside the one being read, a tab drawn for its picture. Each pass skips what it has painted already. */
export function paintAnnotations() {
  const g = /** @type {any} */ (globalThis);
  for (const pass of ['applyDOMHighlights', 'applyDOMLinks', 'applyDOMBookmarks', 'applyNoteIcons', 'applyActiveNoteState']) {
    try { if (typeof g[pass] === 'function') g[pass](); } catch (e) { console.error(pass + ' failed', e); }
  }
}
