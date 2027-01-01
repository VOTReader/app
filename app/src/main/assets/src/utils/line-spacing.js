// @ts-check
/* line-spacing — the space between the lines of what is read: Compact, Normal or Roomy (settings.lineSpacing).
   app.css multiplies the line heights of a letter, a chapter, a study and an answer by --lh-k, which stands on <html>: put
   there by index.html before the first page is drawn, and by use-settings when he changes it. The words keep their look. */

export const LINE_SPACINGS = /** @type {const} */ ([
  { id: 'compact', label: 'Compact', k: 0.87 },   // (a letter's 1.8 to 1.57: a highlight is 1.556 high, in closer rows two would lie on each other)
  { id: 'normal', label: 'Normal', k: 1 },
  { id: 'roomy', label: 'Roomy', k: 1.16 },
]);

/** A stored value as one of the three; anything else (a newer app's backup) is Normal. @param {unknown} v */
export const lineSpacingOf = (v) => LINE_SPACINGS.find((o) => o.id === v) || LINE_SPACINGS[1];

/** Put a choice on <html>. @param {unknown} v @param {HTMLElement} [root] @returns {(() => void) | null} what would do it, null when it stands there already */
export function lineSpacingStep(v, root = document.documentElement) {
  const { k } = lineSpacingOf(v);
  if ((Number(root.style.getPropertyValue('--lh-k')) || 1) === k) return null;
  return () => { if (k === 1) root.style.removeProperty('--lh-k'); else root.style.setProperty('--lh-k', String(k)); };
}
