/* A verse the chosen Bible lacks stands in the NKJV's words after a small "NKJV" the style sheet draws (12-24). A tap on that word
   opened nothing: it is in the verse's box, and in no range over its words. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { verseAt } from './verse-tap.js';

const rect = (/** @type {number} */ left) => /** @type {any} */ ({ left, right: 300, top: 100, bottom: 120, width: 300 - left, height: 20 });
const had = Range.prototype.getClientRects;
beforeEach(() => { Range.prototype.getClientRects = () => /** @type {any} */ ([rect(94)]); });
afterEach(() => { Range.prototype.getClientRects = had; document.body.innerHTML = ''; });

describe('a tap before the words of a verse', () => {
  it.each([['is-lent', true], ['', false]])('on the drawn "NKJV" of a borrowed verse it is that verse’s ("%s")', (cls, its) => {
    document.body.innerHTML = '<div class="screen-scroll"><div class="verses-block"><span class="verse ' + cls + '"><span class="verse-num">44 </span><span data-hl-key="bible:mark:9:44">where Their worm does not die</span></span></div></div>';
    const words = /** @type {HTMLElement} */ (document.querySelector('[data-hl-key]'));
    words.getClientRects = () => /** @type {any} */ ([rect(53)]);
    expect(verseAt(words, 60, 110)).toBe(its ? words : null);
    expect(verseAt(words, 120, 110)).toBe(words);
  });
});
