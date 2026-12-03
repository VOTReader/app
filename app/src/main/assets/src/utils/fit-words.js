/* ═══════════════════════════════════════════════════════════════════════
   fit-words — a heading's size so its widest word fits its line whole (lw-ui-15)
   ═══════════════════════════════════════════════════════════════════════
   At large text a landing heading (.sty-hero h1, var(--ts-display)) can hold a
   word wider than the screen: at 411 px / 300 % in Android's serif (Noto Serif,
   wider than Times) 'Volumes' and 'Matthew' broke mid-word ('Volume / s').
   A heading shrinks to fit instead, as History's SEPTEMBER does
   (app.css, @container vot-history): the widest word is measured in the face
   the phone really paints, and the heading takes at most the size at which
   that word fits its line. Where it already fits (every phone at 100 %) the
   scale is 1 and nothing changes.

   Pure parts here (testable without layout); HeroTitle (UiParts.jsx) runs them.
   ═══════════════════════════════════════════════════════════════════════ */

/** The words a line could break between (spaces only: a heading has no other break points we keep).
 * @param {string} text @returns {string[]} */
export function headingWords(text) {
  return String(text || '').split(/\s+/).filter(Boolean);
}

/** The next scale: the widest word, measured at the current scale, fits `avail` px whole; never above 1.
 * Width grows linearly with font size, so measuring once at any scale is enough.
 * @param {number} current the scale the widths were measured at (0 < current <= 1)
 * @param {number} widest px of the widest word at `current`
 * @param {number} avail px of the heading's line
 * @param {number} [floor] the smallest scale it may take
 * @returns {number} */
export function nextFitScale(current, widest, avail, floor = 0.35) {
  if (!(widest > 0) || !(avail > 0) || !(current > 0)) return 1;
  const s = Math.min(1, (current * avail) / widest);
  return Math.max(floor, Math.floor(s * 1000) / 1000);
}

/** Measure el's widest word at its current size (an off-flow nowrap span per word, in el's own font) and return
 * the scale at which it fits el's content box. jsdom has no layout: widths read 0 and the scale stays 1.
 * @param {HTMLElement} el @param {number} current @returns {number} */
export function measureFitScale(el, current) {
  const words = headingWords(el.textContent);
  if (!words.length) return 1;
  const box = document.createElement('span');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;white-space:nowrap;font:inherit;letter-spacing:inherit;';
  for (const w of words) {
    const s = document.createElement('span');
    s.style.cssText = 'display:inline-block;white-space:nowrap;';
    s.textContent = w;
    box.appendChild(s);
  }
  el.appendChild(box);
  let widest = 0;
  for (const s of box.children) widest = Math.max(widest, s.getBoundingClientRect().width);
  el.removeChild(box);
  const cs = getComputedStyle(el);
  // 2 px short of the line: room for glyph rounding and the step HeroTitle skips
  const avail = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - 2;
  return nextFitScale(current, widest, avail);
}
