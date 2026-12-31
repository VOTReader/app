/* focus-return — a place given focus lets go of it when it stops being that place (lw-check-fix-6).
   React reuses a chapter's verse spans for the next chapter: Genesis 1's v-3 became Genesis 2's v-4 and kept
   focus (and tabindex -1) across Next chapter, found on the emulator under TalkBack. When the element is
   renamed (id or data-hl-key), the focus and the tabindex go. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { focusPlace, offerFocusReturn, takeFocusReturn, pageHeading, focusHeading, OFFER_MS } from './focus-return.js';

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

describe('offerFocusReturn / takeFocusReturn', () => {
  afterEach(() => { vi.restoreAllMocks(); takeFocusReturn(); });

  it('hands the offered element to the next dialog once, then it is gone', () => {
    document.body.innerHTML = '<span id="v-3">3</span>';
    const v = document.getElementById('v-3');
    offerFocusReturn(v);
    expect(takeFocusReturn()).toBe(v);
    expect(takeFocusReturn()).toBeNull();
  });

  it('an offer of nothing, or of a non-element, takes as nothing', () => {
    offerFocusReturn(null);
    expect(takeFocusReturn()).toBeNull();
    offerFocusReturn(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
    expect(takeFocusReturn()).toBeNull();
  });

  it('an offer older than OFFER_MS no longer steers a later dialog', () => {
    document.body.innerHTML = '<span id="v-3">3</span>';
    const now = vi.spyOn(Date, 'now').mockReturnValue(100000);
    offerFocusReturn(document.getElementById('v-3'));
    now.mockReturnValue(100000 + OFFER_MS + 1);
    expect(takeFocusReturn()).toBeNull();
  });
});

describe('pageHeading', () => {
  it('no screen layout, or only an off-stage one, has no heading to focus', () => {
    document.body.innerHTML = '<h1>Loose</h1>';
    expect(pageHeading()).toBeNull();
    document.body.innerHTML = '<div aria-hidden="true"><div class="screen-layout"><h1>Card copy</h1></div></div>';
    expect(pageHeading()).toBeNull();
  });

  it('skips the off-stage copy and takes the live screen top bar heading', () => {
    document.body.innerHTML =
      '<div class="tab-bg-draw" aria-hidden="true" inert=""><div class="screen-layout"><h1>Card</h1></div></div>' +
      '<div class="screen-layout"><div class="top-nav"><h1>Genesis</h1></div><h1>Chapter</h1></div>';
    expect(pageHeading().textContent).toBe('Genesis');
  });

  it('a live screen whose heading is blank offers nothing rather than the next screen', () => {
    document.body.innerHTML =
      '<div class="screen-layout"><div class="top-nav"><h1>   </h1></div></div>' +
      '<div class="screen-layout"><h1>Next</h1></div>';
    expect(pageHeading()).toBeNull();
    document.body.innerHTML = '<div class="screen-layout"><h1></h1></div>';
    expect(pageHeading()).toBeNull();
  });
});

describe('focusHeading', () => {
  it('nothing, or a heading no longer on the page, cannot take focus', () => {
    expect(focusHeading(null)).toBe(false);
    const h = document.createElement('h1');
    h.textContent = 'Gone';
    expect(focusHeading(h)).toBe(false);
  });

  it('gives the heading tabindex -1 for good and focuses it', () => {
    document.body.innerHTML = '<h1>Genesis</h1>';
    const h = document.querySelector('h1');
    expect(focusHeading(h)).toBe(true);
    expect(h.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(h);
  });

  it('keeps a tabindex the heading already has', () => {
    document.body.innerHTML = '<h1 tabindex="0">Genesis</h1>';
    const h = document.querySelector('h1');
    expect(focusHeading(h)).toBe(true);
    expect(h.getAttribute('tabindex')).toBe('0');
  });
});

describe('focusPlace, the edges', () => {
  it('nothing, or a place no longer on the page, cannot take focus', () => {
    expect(focusPlace(null)).toBe(false);
    const v = document.createElement('span');
    expect(focusPlace(v)).toBe(false);
  });

  it('a place that already had a tabindex keeps it after blur', () => {
    document.body.innerHTML = '<span id="v-3" tabindex="0">3</span><button>next</button>';
    const v = document.getElementById('v-3');
    expect(focusPlace(v)).toBe(true);
    document.querySelector('button').focus();
    expect(v.getAttribute('tabindex')).toBe('0');
  });

  it('when focus does not land, it reports false and takes its tabindex back', () => {
    document.body.innerHTML = '<span id="v-3">3</span>';
    const v = document.getElementById('v-3');
    v.focus = () => {};
    expect(focusPlace(v)).toBe(false);
    expect(v.hasAttribute('tabindex')).toBe(false);
  });

  it('without MutationObserver it still focuses and cleans up on blur', () => {
    const real = globalThis.MutationObserver;
    globalThis.MutationObserver = undefined;
    try {
      document.body.innerHTML = '<span id="v-3">3</span><button>next</button>';
      const v = document.getElementById('v-3');
      expect(focusPlace(v)).toBe(true);
      document.querySelector('button').focus();
      expect(v.hasAttribute('tabindex')).toBe(false);
    } finally {
      globalThis.MutationObserver = real;
    }
  });

  it('a second watch on the same place stands down once the first has let go', async () => {
    document.body.innerHTML = '<span id="v-3">3</span>';
    const v = document.getElementById('v-3');
    focusPlace(v);
    focusPlace(v);
    v.id = 'v-4';
    await flush();
    expect(document.activeElement).not.toBe(v);
    expect(v.hasAttribute('tabindex')).toBe(false);
  });
});
