/* scroll-place — where a saved reading place puts a column.
   jsdom gives every element a zero getBoundingClientRect, so each element's
   rect is stubbed per test. querySelector('[data-hl-key="..."]') runs against
   real jsdom DOM. */
import { describe, it, expect } from 'vitest';
import { hasBox, anchorContentTop, captureAnchor, isFirstContent, placeTarget, announcePlaced } from './scroll-place.js';

function rect(top, width = 100, height = 20) {
  return { top, left: 0, width, height, right: width, bottom: top + height, x: 0, y: top, toJSON: () => ({}) };
}

function stubRect(el, r) {
  el.getBoundingClientRect = () => r;
}

/** A column at top 100 with scrollTop 50, holding anchored children. */
function column() {
  const el = document.createElement('div');
  stubRect(el, rect(100));
  el.scrollTop = 50;
  return el;
}

function child(el, key, top, width = 100, height = 20) {
  const c = document.createElement('p');
  c.setAttribute('data-hl-key', key);
  stubRect(c, rect(top, width, height));
  el.appendChild(c);
  return c;
}

describe('hasBox', () => {
  it('is true for a laid-out box', () => {
    expect(hasBox({ width: 10, height: 5 })).toBe(true);
  });

  it('is true for width alone', () => {
    expect(hasBox({ width: 10, height: 0 })).toBe(true);
  });

  it('is true for height alone', () => {
    expect(hasBox({ width: 0, height: 5 })).toBe(true);
  });

  it('is false for a zero box', () => {
    expect(hasBox({ width: 0, height: 0 })).toBe(false);
  });
});

describe('captureAnchor', () => {
  // A note's icon sits in its paragraph and carries the paragraph's key: a place kept by the icon came back by the
  // paragraph, up to a paragraph's height away, in every letter with a note or a bookmark in it.
  it('keeps a place by the paragraph, never by a note or bookmark icon in it', () => {
    const el = column();
    stubRect(el, rect(100, 300, 500));
    const p = child(el, 'letter:x:0', -700, 300, 790);   // its last lines are above the top
    child(el, 'letter:x:1', 95, 300, 400);
    const icon = document.createElement('span');
    icon.setAttribute('data-hl-key', 'letter:x:0'); icon.setAttribute('role', 'button');
    stubRect(icon, rect(80, 14, 14)); p.appendChild(icon);
    expect(captureAnchor(el)).toMatchObject({ anchorKey: 'letter:x:1', anchorOff: 5 });
  });

  // 12-27, an Answers topic with one section open: the words of a shut one have boxes too, over what follows them, and the
  // place was kept by one of those. The app opened again, the topic's details not there yet: it stood there, 17 paragraphs away.
  it('never by a paragraph folded away', () => {
    const el = column();
    stubRect(el, rect(100, 300, 500));
    child(el, 'wtlb:x:3', -400, 300, 30);                                // the shut section's name
    const fold = document.createElement('div');
    fold.setAttribute('hidden', 'until-found');
    el.appendChild(fold);
    child(fold, 'wtlb:x:4', -370, 300, 460); child(fold, 'wtlb:x:5', 90, 300, 460);
    child(el, 'wtlb:x:9', -370, 300, 30);
    child(el, 'wtlb:x:10', -340, 300, 420); child(el, 'wtlb:x:11', 80, 300, 200);   // the open one, and he is in it
    expect(captureAnchor(el)).toMatchObject({ anchorKey: 'wtlb:x:11', anchorOff: 20 });
  });

  it('past the last paragraph too', () => {
    const el = column();
    stubRect(el, rect(100, 300, 500));
    const p = child(el, 'letter:x:0', -700, 300, 680);
    const icon = document.createElement('span');
    icon.setAttribute('data-hl-key', 'letter:x:0'); icon.setAttribute('role', 'button');
    stubRect(icon, rect(-30, 14, 14)); p.appendChild(icon);
    expect(captureAnchor(el)).toMatchObject({ anchorKey: 'letter:x:0', anchorOff: 800, anchorH: 680 });
  });
});

describe('anchorContentTop', () => {
  it('returns null when the column is null', () => {
    expect(anchorContentTop(null, 'k1')).toBeNull();
  });

  it('returns null when the anchor key is null', () => {
    expect(anchorContentTop(column(), null)).toBeNull();
  });

  it('returns null when the anchor key is empty', () => {
    expect(anchorContentTop(column(), '')).toBeNull();
  });

  it('returns null when no element carries the key', () => {
    const el = column();
    child(el, 'k1', 300);
    expect(anchorContentTop(el, 'k2')).toBeNull();
  });

  it('returns null when the anchor has no box', () => {
    const el = column();
    child(el, 'k1', 300, 0, 0);
    expect(anchorContentTop(el, 'k1')).toBeNull();
  });

  it('returns (anchor.top - column.top) + scrollTop', () => {
    const el = column();
    child(el, 'k1', 300);
    // (300 - 100) + 50 = 250
    expect(anchorContentTop(el, 'k1')).toBe(250);
  });

  it('finds an anchor key containing a double quote', () => {
    const el = column();
    child(el, 'a"b', 400);
    // (400 - 100) + 50 = 350; the key is escaped into the selector.
    expect(anchorContentTop(el, 'a"b')).toBe(350);
  });
});

describe('isFirstContent', () => {
  it('is false when the column is null', () => {
    expect(isFirstContent(null, 'k1')).toBe(false);
  });

  it('is false when no element is laid out', () => {
    const el = column();
    child(el, 'k1', 300, 0, 0);
    expect(isFirstContent(el, 'k1')).toBe(false);
  });

  it('is true when the key is the first laid-out element', () => {
    const el = column();
    child(el, 'k1', 300);
    child(el, 'k2', 400);
    expect(isFirstContent(el, 'k1')).toBe(true);
  });

  it('is false when the key is laid out but not first', () => {
    const el = column();
    child(el, 'k1', 300);
    child(el, 'k2', 400);
    expect(isFirstContent(el, 'k2')).toBe(false);
  });

  it('skips zero-box elements when finding the first', () => {
    const el = column();
    child(el, 'k0', 250, 0, 0);
    child(el, 'k1', 300);
    expect(isFirstContent(el, 'k1')).toBe(true);
    expect(isFirstContent(el, 'k0')).toBe(false);
  });
});

describe('placeTarget', () => {
  it('returns y 0, unanchored, for a null saved place', () => {
    expect(placeTarget(column(), null)).toEqual({ y: 0, anchored: false });
  });

  it('returns the legacy number when saved is a number', () => {
    expect(placeTarget(column(), 120)).toEqual({ y: 120, anchored: false });
  });

  it('returns the saved y when there is no anchor', () => {
    const el = column();
    child(el, 'k1', 300);
    expect(placeTarget(el, { y: 80, anchorKey: 'missing', anchorOff: 0 })).toEqual({ y: 80, anchored: false });
  });

  it('lets the anchor win over the saved y', () => {
    const el = column();
    child(el, 'k1', 300);
    child(el, 'k2', 400);
    // anchor k2: aTop (400 - 100) + 50 = 350; off 10 -> 360
    expect(placeTarget(el, { y: 80, anchorKey: 'k2', anchorOff: 10 })).toEqual({ y: 360, anchored: true });
  });

  it('rounds the anchored y', () => {
    const el = column();
    const c = child(el, 'k1', 300);
    stubRect(c, { top: 300.4, left: 0, width: 100, height: 20, right: 100, bottom: 320.4, x: 0, y: 300.4, toJSON: () => ({}) });
    // aTop (300.4 - 100) + 50 = 250.4; off 0 -> round 250
    expect(placeTarget(el, { y: 0, anchorKey: 'k1', anchorOff: 0 })).toEqual({ y: 250, anchored: true });
  });

  it('clamps a negative anchored y to 0', () => {
    const el = column();
    child(el, 'k1', 300);
    child(el, 'k2', 400);
    // anchor k2: aTop 350; off -400 -> -50 -> clamped 0
    expect(placeTarget(el, { y: 80, anchorKey: 'k2', anchorOff: -400 })).toEqual({ y: 0, anchored: true });
  });

  it('lets the pixel y win for a negative offset on the first content element', () => {
    const el = column();
    child(el, 'k1', 300);
    // k1 is first content; off -10 means the top sat in the header, so the
    // saved pixel y wins instead of the reflowed anchor position.
    expect(placeTarget(el, { y: 80, anchorKey: 'k1', anchorOff: -10 })).toEqual({ y: 80, anchored: true });
  });

  it('uses the anchor position for a negative offset that is not first content', () => {
    const el = column();
    child(el, 'k1', 300);
    child(el, 'k2', 400);
    // k2 is not first; aTop 350 + off -10 -> 340
    expect(placeTarget(el, { y: 80, anchorKey: 'k2', anchorOff: -10 })).toEqual({ y: 340, anchored: true });
  });

  it('falls back to the saved y when the anchor has no box', () => {
    const el = column();
    child(el, 'k1', 300, 0, 0);
    expect(placeTarget(el, { y: 80, anchorKey: 'k1', anchorOff: 10 })).toEqual({ y: 80, anchored: false });
  });

  it('ignores a non-numeric anchorOff', () => {
    const el = column();
    child(el, 'k1', 300);
    // anchorOff '5' is not a number -> treated as 0; aTop 250
    expect(placeTarget(el, { y: 80, anchorKey: 'k1', anchorOff: '5' })).toEqual({ y: 250, anchored: true });
  });

  describe('a text of another size than when the place was saved', () => {
    /** One long paragraph from the column's top, and a page that goes on `rest` px after it. */
    const letter = (height, rest = 0) => {
      const el = column();
      child(el, 'k1', 50, 100, height);            // aTop (50 - 100) + 50 = 0
      Object.defineProperty(el, 'scrollHeight', { value: height + rest });
      Object.defineProperty(el, 'clientHeight', { value: 800 });
      return el;
    };
    const half = { y: 1000, anchorKey: 'k1', anchorOff: 1000, anchorH: 2000 };

    it('deep in a long paragraph: the same share of it', () => {
      expect(placeTarget(letter(3000), half)).toEqual({ y: 1500, anchored: true });
    });

    it('what stood under the title band stands there again, not what the band covered', () => {
      const el = letter(1000), band = document.createElement('div');
      band.className = 'mini-title';
      stubRect(band, rect(50, 100, 60));
      el.appendChild(band);
      expect(placeTarget(el, half)).toEqual({ y: 470, anchored: true });   // 1060 of 2000 is 530 of 1000
    });

    it('the same size: the exact pixel', () => {
      expect(placeTarget(letter(2000), half)).toEqual({ y: 1000, anchored: true });
    });

    it('a place saved before the height was kept: the pixel, as it always was', () => {
      expect(placeTarget(letter(3000), { y: 1000, anchorKey: 'k1', anchorOff: 1000 })).toEqual({ y: 1000, anchored: true });
    });

    it('past the text: the same share of what comes after it', () => {
      const end = { y: 2300, anchorKey: 'k1', anchorOff: 2300, anchorH: 2000, anchorTail: 1200 };
      expect(placeTarget(letter(3000, 1800), end)).toEqual({ y: 3450, anchored: true });
      expect(placeTarget(letter(2000, 1200), end)).toEqual({ y: 2300, anchored: true });
    });

    it('past the text, with what comes after it not drawn yet: not there yet', () => {
      const end = { y: 2300, anchorKey: 'k1', anchorOff: 2300, anchorH: 2000, anchorTail: 1200 };
      expect(placeTarget(letter(2000, 0), end)).toEqual({ y: 2300, anchored: false });
    });
  });

  it('returns y 0 when saved is an object without y', () => {
    const el = column();
    expect(placeTarget(el, {})).toEqual({ y: 0, anchored: false });
  });
});

describe('a list keeps its place by its row (data-place, 12-22)', () => {
  it('the row goes back to where it was when what is above it has another height', () => {
    const el = column();
    for (const [key, top] of /** @type {[string, number][]} */ ([['best|0', 60], ['v1|4', 400]])) {
      const row = document.createElement('button');
      row.setAttribute('data-place', key);
      stubRect(row, rect(top));
      el.appendChild(row);
    }
    expect(placeTarget(el, { y: 700, anchorKey: 'v1|4', anchorOff: 12, anchorH: 20 })).toEqual({ y: 362, anchored: true });
    expect(isFirstContent(el, 'best|0')).toBe(true);
  });
});

describe('a few pixels down is the top', () => {
  it('a place a nudge left is the top: the page title is never half under the bar', () => {
    const el = column();
    expect(placeTarget(el, { y: 11, anchorKey: null, anchorOff: 0 }).y).toBe(0);
    expect(placeTarget(el, 47).y).toBe(0);
    child(el, 'k1', 60);                               // content at 10: the anchor's own place, 25 px down the page
    expect(placeTarget(el, { y: 25, anchorKey: 'k1', anchorOff: 15 })).toEqual({ y: 0, anchored: true });
    expect(placeTarget(el, { y: 20, anchorKey: 'k1', anchorOff: -5 })).toEqual({ y: 0, anchored: true });
  });
  it('a real place is itself', () => {
    expect(placeTarget(column(), { y: 48, anchorKey: null, anchorOff: 0 }).y).toBe(48);
  });
});

describe('announcePlaced', () => {
  it('dispatches vot:placed on the element', () => {
    const el = column();
    const seen = [];
    el.addEventListener('vot:placed', () => seen.push(1));
    announcePlaced(el);
    expect(seen).toEqual([1]);
  });

  it('does not throw for a null element', () => {
    expect(() => announcePlaced(null)).not.toThrow();
  });

  it('swallows a dispatchEvent that throws', () => {
    const el = column();
    el.dispatchEvent = () => { throw new Error('boom'); };
    expect(() => announcePlaced(el)).not.toThrow();
  });
});
