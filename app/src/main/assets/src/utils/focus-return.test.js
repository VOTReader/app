/* focus-return — a place given focus lets go of it when it stops being that place (lw-check-fix-6).
   React reuses a chapter's verse spans for the next chapter: Genesis 1's v-3 became Genesis 2's v-4 and kept
   focus (and tabindex -1) across Next chapter, found on the emulator under TalkBack. When the element is
   renamed (id or data-hl-key), the focus and the tabindex go. */
import { describe, it, expect, afterEach } from 'vitest';
import { focusPlace } from './focus-return.js';

afterEach(() => { document.body.innerHTML = ''; });

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('focusPlace', () => {
  it('focuses a verse without making it a Tab stop for longer than it holds focus', () => {
    document.body.innerHTML = '<span id="v-3" class="verse">3 Then God said</span><button>next</button>';
    const v = document.getElementById('v-3');
    expect(focusPlace(v)).toBe(true);
    expect(document.activeElement).toBe(v);
    document.querySelector('button').focus();
    expect(v.hasAttribute('tabindex')).toBe(false);
  });

  it('a place the app landed on says so while it holds focus, so no ring is drawn round it', () => {
    document.body.innerHTML = '<span id="v-3" class="verse">3 Then God said</span><span id="v-4">4</span><button>next</button>';
    const v = document.getElementById('v-3');
    focusPlace(v, true);
    expect(v.hasAttribute('data-landed')).toBe(true);
    document.querySelector('button').focus();
    expect(v.hasAttribute('data-landed')).toBe(false);
    const back = document.getElementById('v-4');   // a sheet closed gives a verse its focus back: a keyboard's ring stays
    focusPlace(back);
    expect(back.hasAttribute('data-landed')).toBe(false);
  });

  it('a verse reused for another verse (React keeps the span, its id changes) lets go of focus', async () => {
    document.body.innerHTML = '<span id="v-3" class="verse">3 Then God said</span>';
    const v = document.getElementById('v-3');
    focusPlace(v);
    v.id = 'v-4';
    v.textContent = '4 This is the history';
    await flush();
    expect(document.activeElement).not.toBe(v);
    expect(v.hasAttribute('tabindex')).toBe(false);
  });

  it('a mark added inside the verse (a saved note) keeps the focus', async () => {
    document.body.innerHTML = '<span id="v-3" class="verse"><span data-hl-key="k">3 Then God said</span></span>';
    const v = document.getElementById('v-3');
    focusPlace(v);
    v.firstElementChild.appendChild(document.createElement('mark'));
    await flush();
    expect(document.activeElement).toBe(v);
  });
});
