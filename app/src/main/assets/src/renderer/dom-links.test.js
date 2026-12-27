// @ts-nocheck — tests construct partial link records + DOM fixtures
/* dom-links — inline chain-icon injection over [data-hl-dom] containers.
   ──────────────────────────────────────────────────────────────────────
   applyDOMLinks() reads LinkStore and inserts a tappable chain icon at the
   END of each linked text range inside a container, distinguishing source
   (full gold) from target (dim) and merging links that end at the same
   offset. It had ZERO tests; U15 brings renderer/ under coverage. These
   exercise the placement, the source/target class, merge counting, the
   legacy end-of-block fallback, removal-on-rerun, and the tap handler. */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { applyDOMLinks } from './dom-links.js';

let links;
beforeEach(() => {
  links = [];
  window.LinkStore = { getForKeyPrefix: () => links };
  window.__openLinkSidebar = () => {};
});
afterEach(() => {
  document.body.innerHTML = '';
  delete window.LinkStore;
  delete window.__openLinkSidebar;
});

const setup = (text, key = 'k', dom = true) => {
  document.body.innerHTML = '<div id="c" data-hl-key="' + key + '"' + (dom ? ' data-hl-dom' : '') + '>' + text + '</div>';
  return document.getElementById('c');
};
const icons = (c) => c.querySelectorAll('.inline-link-icon');

describe('applyDOMLinks', () => {
  it('inserts no icon when there are no links', () => {
    const c = setup('Hello world');
    applyDOMLinks();
    expect(icons(c).length).toBe(0);
  });

  it('ignores containers without data-hl-dom', () => {
    links = [{ source: { key: 'k', start: 0, end: 5 }, target: { key: 'x:1:1-2' } }];
    const c = setup('Hello world', 'k', /* dom */ false);
    applyDOMLinks();
    expect(icons(c).length).toBe(0);
  });

  it('places a target-side icon (dim) at the range end, text preserved', () => {
    links = [{ source: { key: 'other:1', end: 2 }, target: { key: 'k:0-5' } }];
    const c = setup('Hello world');
    applyDOMLinks();
    const icon = c.querySelector('.inline-link-icon');
    expect(icon).not.toBeNull();
    expect(icon.classList.contains('inline-link-icon-source')).toBe(false); // target → dim
    expect(icon.title).toBe('1 link');
    expect(icon.hasAttribute('data-count')).toBe(false);   // one link: no badge
    expect(c.textContent).toBe('Hello world');
  });

  it('marks a source-side icon with the source class (full gold)', () => {
    links = [{ source: { key: 'k', start: 0, end: 5 }, target: { key: 'x:2:2-3' } }];
    const c = setup('Hello world');
    applyDOMLinks();
    const icon = c.querySelector('.inline-link-icon');
    expect(icon.classList.contains('inline-link-icon-source')).toBe(true);
  });

  it('merges two links ending at the same offset into one icon with a count', () => {
    links = [
      { source: { key: 'other:1', end: 1 }, target: { key: 'k:0-5' } },
      { source: { key: 'k', start: 0, end: 5 }, target: { key: 'z:1:1-2' } },
    ];
    const c = setup('Hello world');
    applyDOMLinks();
    expect(icons(c).length).toBe(1);
    const icon = c.querySelector('.inline-link-icon');
    expect(icon.title).toBe('2 links');
    expect(icon.classList.contains('inline-link-icon-source')).toBe(true); // any source → gold
    // s06.4: the count shows on the icon (the note icon's badge), not only in the tooltip
    expect(icon.classList.contains('inline-link-icon-badge')).toBe(true);
    expect(icon.getAttribute('data-count')).toBe('2');
  });

  it('counts a passage linked to itself once', () => {
    links = [{ source: { key: 'k', start: 0, end: 5 }, target: { key: 'k:0-5', start: 0, end: 5 } }];
    const c = setup('Hello world');
    applyDOMLinks();
    expect(icons(c).length).toBe(1);
    expect(c.querySelector('.inline-link-icon').title).toBe('1 link');
  });

  it('falls back to a single end-of-block icon for a legacy link (no position)', () => {
    links = [{ source: { key: 'k' }, target: { key: 'other' } }];
    const c = setup('Hello world');
    applyDOMLinks();
    expect(icons(c).length).toBe(1);
    expect(c.lastChild.classList.contains('inline-link-icon')).toBe(true); // appended at end
  });

  // A letter linked to by its title is linked at its first paragraph: words linked there took that link's icon away.
  it('a link to the whole block has its icon at the end, beside those of the words linked in it', () => {
    links = [
      { source: { key: 'other:1', start: 0, end: 4 }, target: { key: 'k' } },
      { source: { key: 'k', start: 0, end: 5 }, target: { key: 'z:1' } },
    ];
    const c = setup('Hello world');
    applyDOMLinks();
    expect([...icons(c)].map((i) => [i.previousSibling.textContent, i.title, i.classList.contains('inline-link-icon-source')]))
      .toEqual([['Hello', '1 link', true], [' world', '1 link', false]]);
  });

  // A study chapter that begins with a prophecy: its first block is no passage, its verses and words are, each with a key under it.
  it('a link to a block whose words stand in passages of their own has one icon, at the first of them', () => {
    links = [{ source: { key: 'other:1', start: 0, end: 4 }, target: { key: 'letter:ch:0' } }];
    const page = document.createElement('div');
    page.innerHTML = ['0:intro:0', '0:ot:0', '1'].map((k) => '<p data-hl-dom="1" data-hl-key="letter:ch:' + k + '">Some words</p>').join('');
    document.body.appendChild(page);
    window.LinkStore = { getForKeyPrefix: (/** @type {string} */ k) => (k.startsWith('letter:ch:0') ? links : []) };
    applyDOMLinks(); applyDOMLinks();
    expect([...page.children].map((p) => icons(p).length)).toEqual([1, 0, 0]);
  });

  // "At the end" and "In the text" each give a study note of Matthew a key of its own, and name the other's.
  it('a study note shows the links made at its other place, and its icon opens the panel that lists them', () => {
    const kept = { 'n-s1': [], 'panel-s4': [{ source: { key: 'panel-s4', start: 6, end: 11, text: 'world' }, target: { key: 'z:1' } }] };
    window.LinkStore = { getForKeyPrefix: (k) => kept[k] || [] };
    const opened = [];
    window.__openLinkSidebar = (k) => opened.push(k);
    const c = setup('Hello world', 'n-s1');
    c.setAttribute('data-hl-also', 'panel-s4');
    applyDOMLinks(); applyDOMLinks();
    expect([...icons(c)].map((i) => i.previousSibling.textContent)).toEqual(['Hello world']);
    icons(c)[0].click();
    expect(opened).toEqual(['panel-s4']);
  });

  it('removes stale icons before re-applying', () => {
    const c = setup('Hello world');
    const stale = document.createElement('span');
    stale.className = 'inline-link-icon';
    c.appendChild(stale);
    links = []; // nothing to re-add
    applyDOMLinks();
    expect(icons(c).length).toBe(0);
  });

  it('opens the link sidebar for the block on tap', () => {
    let opened = null;
    window.__openLinkSidebar = (k) => { opened = k; };
    links = [{ source: { key: 'k', start: 0, end: 5 }, target: { key: 'x:1:1-2' } }];
    const c = setup('Hello world');
    applyDOMLinks();
    c.querySelector('.inline-link-icon').dispatchEvent(new window.Event('click', { bubbles: true }));
    expect(opened).toBe('k');
  });
});

/* T4 — icon-placement / slide-off edge coverage for _insertLinkIconAt.
   ─────────────────────────────────────────────────────────────────────
   The suite above placed every icon at a clean word boundary in bare text,
   so the slide-off logic (the bulk of the file — and the code that runs on
   EVERY Android annotation render) was untested. These pin the documented
   placement rules at the offsets that actually trigger them: mid-word/punct
   slide, skip-element jump (adjacent + when the offset lands inside one),
   cross-text-node flow through inline <em>, the block-boundary stop, the two
   end-of-block fallbacks (offset past all text; nextInsertionPoint climbing
   out to the container), multi-offset placement, the dim legacy target-only
   link, and removal-on-rerun when the stale icon is nested inside a <mark>
   (the real production DOM, where applyDOMHighlights has already wrapped the
   text in marks before the link/bookmark pass runs). */
describe('applyDOMLinks — icon placement & slide-off (T4)', () => {
  // One source-side link whose range ends at global offset `end`.
  const linkEndingAt = (end) => { links = [{ source: { key: 'k', start: 0, end } }]; };
  const firstIcon = (c) => c.querySelector('.inline-link-icon');

  it('slides a mid-word end forward to the word boundary', () => {
    linkEndingAt(2); // mid-"Hello"
    const c = setup('Hello world');
    applyDOMLinks();
    const icon = firstIcon(c);
    expect(icon.previousSibling.nodeValue).toBe('Hello');
    expect(icon.nextSibling.nodeValue).toBe(' world');
    expect(c.textContent).toBe('Hello world');
  });

  it('slides past closing punctuation so the icon hugs the word', () => {
    linkEndingAt(4); // right after "word", before "."
    const c = setup('word. Next');
    applyDOMLinks();
    const icon = firstIcon(c);
    expect(icon.previousSibling.nodeValue).toBe('word.');
    expect(icon.nextSibling.nodeValue).toBe(' Next');
  });

  it('slides PAST an adjacent skip element (fn-ref) instead of landing before it', () => {
    linkEndingAt(7); // end of "written", directly before the fn-ref bubble
    const c = setup('written<span class="fn-ref">1</span> more');
    applyDOMLinks();
    const icon = firstIcon(c);
    expect(icon.previousSibling.className).toContain('fn-ref'); // landed AFTER the fn-ref
    expect(icon.nextSibling.nodeValue).toBe(' more');
  });

  it('slides past the whole skip element when the end lands INSIDE it', () => {
    linkEndingAt(3); // inside the fn-ref's "12" text node
    const c = setup('go<span class="fn-ref">12</span>end');
    applyDOMLinks();
    const icon = firstIcon(c);
    expect(icon.previousSibling.className).toContain('fn-ref');
    expect(icon.nextSibling.nodeValue).toBe('end');
  });

  it('flows the icon through an inline <em> phrase across the text-node boundary', () => {
    linkEndingAt(4); // boundary before <em>; follows "same?" into the em
    const c = setup('the <em>same?</em> Then');
    applyDOMLinks();
    const icon = firstIcon(c);
    expect(icon.previousSibling.tagName).toBe('EM');
    expect(icon.nextSibling.nodeValue).toBe(' Then');
  });

  it('stops the slide at a block boundary (does not cross a <br>)', () => {
    linkEndingAt(4); // end of "done"; a <br> follows
    const c = setup('done<br>next');
    applyDOMLinks();
    const icon = firstIcon(c);
    expect(icon.previousSibling.nodeValue).toBe('done');
    expect(icon.nextSibling.tagName).toBe('BR'); // before the br, not after it
  });

  it('appends an end-of-block icon when the end offset is past all text', () => {
    linkEndingAt(99);
    const c = setup('Hi');
    applyDOMLinks();
    expect(icons(c).length).toBe(1);
    expect(c.lastChild.classList.contains('inline-link-icon')).toBe(true);
  });

  it('climbs out to the container and appends when the final node has no next sibling', () => {
    // end-of-"written." inside a wrapper span; the only following node is a skip
    // fn-ref, so nextInsertionPoint walks up and out, then appends at block end.
    linkEndingAt(8);
    const c = setup('<span>written.</span><span class="fn-ref">1</span>');
    applyDOMLinks();
    const icon = firstIcon(c);
    expect(c.lastChild).toBe(icon);
    expect(icon.previousSibling.className).toContain('fn-ref');
  });

  it('places two links at distinct offsets, each correctly', () => {
    links = [
      { source: { key: 'k', start: 0, end: 3 } }, // → after "abc"
      { source: { key: 'k', start: 4, end: 7 } }, // → after "def"
    ];
    const c = setup('abc def ghi');
    applyDOMLinks();
    const all = icons(c);
    expect(all.length).toBe(2);
    expect(all[0].previousSibling.nodeValue).toBe('abc');
    expect(all[1].previousSibling.nodeValue).toBe(' def');
    expect(c.textContent).toBe('abc def ghi');
  });

  it('appends a DIM end-of-block icon for a legacy target-only link', () => {
    links = [{ source: { key: 'other' }, target: { key: 'k' } }]; // bare key, no position
    const c = setup('Hello world');
    applyDOMLinks();
    const icon = firstIcon(c);
    expect(icon).not.toBeNull();
    expect(icon.classList.contains('inline-link-icon-source')).toBe(false); // target → dim
    expect(c.lastChild).toBe(icon);
  });

  it('removes a stale icon nested inside a <mark> and re-places cleanly', () => {
    const c = setup('<mark class="hl-yellow" data-hl-id="x">Hello</mark> world');
    const stale = document.createElement('span');
    stale.className = 'inline-link-icon';
    c.querySelector('mark').appendChild(stale); // stale icon nested inside the mark
    links = [{ source: { key: 'k', start: 0, end: 5 } }];
    applyDOMLinks();
    const all = icons(c);
    expect(all.length).toBe(1);
    expect(all[0].parentNode).toBe(c); // re-placed outside the mark, at the boundary
    expect(c.textContent).toBe('Hello world');
  });

  it('appends when the end is inside a skip element that is the last node', () => {
    // fn-ref at end of block, nothing insertable after it → append to container.
    linkEndingAt(3); // inside the trailing fn-ref's "12"
    const c = setup('go<span class="fn-ref">12</span>');
    applyDOMLinks();
    const icon = firstIcon(c);
    expect(c.lastChild).toBe(icon);
    expect(icon.previousSibling.className).toContain('fn-ref');
  });
});

describe('applyDOMLinks with a malformed link (s06.9)', () => {
  it('skips the bad link and still places icons in later containers', () => {
    document.body.innerHTML =
      '<div id="a" data-hl-key="a" data-hl-dom>Alpha text</div>' +
      '<div id="b" data-hl-key="b" data-hl-dom>Beta text</div>';
    window.LinkStore = {
      getForKeyPrefix: (k) => k === 'a'
        ? [{ source: {}, target: { key: 'a' } }, { source: { key: 5 }, target: { key: 'a:0-5' } }]
        : [{ source: { key: 'other:1', end: 2 }, target: { key: 'b:0-4' } }],
    };
    expect(() => applyDOMLinks()).not.toThrow();
    expect(document.getElementById('a').querySelectorAll('.inline-link-icon').length).toBe(2);   // each one's good end
    expect(document.getElementById('b').querySelectorAll('.inline-link-icon').length).toBe(1);
  });
});

/* ci-cov (n231 follow-up): the placement walk moved to icon-placement.js; this file's own branches are pinned. */
describe('applyDOMLinks — its own branches', () => {
  const after = (icon) => (icon.previousSibling ? icon.previousSibling.textContent : '');

  it('an end that recorded its words follows them when the text before it changed (W48)', () => {
    links = [{ source: { key: 'other:1' }, target: { key: 'k:0-5', text: 'world' } }];
    const c = setup('Hello world');
    applyDOMLinks();
    expect(after(c.querySelector('.inline-link-icon'))).toBe('Hello world');
  });

  it('words that are gone keep the stored offset; a second end with words reuses the view', () => {
    links = [
      { source: { key: 'other:1' }, target: { key: 'k:0-5', text: 'nowhere' } },
      { source: { key: 'other:2' }, target: { key: 'k:6-11', text: 'world' } },
    ];
    const c = setup('Hello world');
    applyDOMLinks();
    const all = icons(c);
    expect(all.length).toBe(2);
    expect(after(all[0])).toBe('Hello');
  });

  it('a source end carried as start/end fields (no key suffix) places at its end, at full gold', () => {
    links = [{ source: { key: 'k', start: 0, end: 5 }, target: { key: 'z:1' } }];
    const c = setup('Hello world');
    applyDOMLinks();
    const icon = c.querySelector('.inline-link-icon');
    expect(after(icon)).toBe('Hello');
    expect(icon.classList.contains('inline-link-icon-source')).toBe(true);
  });

  it('an end field with no start still places (the start falls back to the end)', () => {
    links = [{ source: { key: 'k', end: 5, text: 'Hello' }, target: { key: 'z:1' } }];
    const c = setup('Hello world');
    applyDOMLinks();
    expect(after(c.querySelector('.inline-link-icon'))).toBe('Hello');
  });

  it('ignores endpoints with no key, an empty key, or another block\'s key; a null link is skipped', () => {
    links = [null, { source: { key: '' }, target: { key: 'kx:0-5' } }, { source: null, target: { key: 'k:0-5' } }];
    const c = setup('Hello world');
    applyDOMLinks();
    expect(icons(c).length).toBe(1);
  });

  it('a legacy link from this block draws its end-of-block icon at full gold', () => {
    links = [{ source: { key: 'k' }, target: { key: 'z:1' } }];
    const c = setup('Hello world');
    applyDOMLinks();
    const icon = c.querySelector('.inline-link-icon');
    expect(icon.nextSibling).toBeNull();
    expect(icon.classList.contains('inline-link-icon-source')).toBe(true);
  });

  it.each([
    ['a letter', '<div class="poetry-line">Turn from this</div><div class="poetry-line">Kiss The <em>Son</em></div>', 'DIV'],
    ['a short writing', '<style>.entry-line { display: block }</style><span class="entry-line">Turn from this<br></span><span class="entry-line">Kiss The <em>Son</em></span>', 'SPAN'],
  ])('a poem in %s keeps the icon in the line the words end, not on a row of its own under it', (_, lines, tag) => {
    const c = setup(lines);
    const at = c.textContent.indexOf('Turn'), rows = c.querySelectorAll(':scope > ' + tag);
    links = [{ source: { key: 'k', start: at, end: at + 14 } }, { source: { key: 'k', start: at + 14, end: at + 26 } }];
    applyDOMLinks();
    expect([...rows].map((r) => [icons(r).length, r.textContent])).toEqual([[1, 'Turn from this'], [1, 'Kiss The Son']]);
    expect(icons(c).length).toBe(2);
    links = [{ source: { key: 'k' }, target: { key: 'z:1' } }];   // the whole of it: at its last word
    applyDOMLinks();
    expect([...rows].map((r) => icons(r).length)).toEqual([0, 1]);
  });
});
