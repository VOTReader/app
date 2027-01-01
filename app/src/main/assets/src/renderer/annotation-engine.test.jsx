// @ts-nocheck
/* Marks, notes and links drawn on a page, by both painters: which mark shows where two meet, and where their icons stand. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { marksWholeVerse } from '../utils/whole-verse.js';
import { HighlightableText, applyDOMHighlights, applyNoteIcons, snapRangeToWords, snapSelectionRange } from './annotation-engine.jsx';
import { AnnotationStore } from '../stores/annotation-store.js';
import { NoteStore } from '../stores/note-store.js';
import { applyDOMLinks } from './dom-links.js';
import { LinkIcon } from '../ui/components/LinkIcon.jsx';
import { paintAnnotations } from '../utils/paint-annotations.js';

describe('marks', () => {
  describe('snapRangeToWords (A2 + sticky word/punctuation snap)', () => {
    it('expands BOTH ends of a mid-word selection to whole words', () => {
      // "the quick brown" — start mid-"quick", end mid-"brown" → "quick brown"
      expect(snapRangeToWords('the quick brown', 5, 12)).toEqual({ start: 4, end: 15 });
    });
    it('treats the typographic apostrophe U+2019 as a word char too', () => {
      expect(snapRangeToWords('don’t stop', 4, 5).start).toBe(0);
    });
    it('trims a trailing comma the drag overshot ("Love," → "Love")', () => {
      // end lands after the comma (index 5); the comma is non-word, so it trims back.
      expect(snapRangeToWords('Love, joy', 0, 5)).toEqual({ start: 0, end: 4 });
    });
    it('collapses an all-punctuation/whitespace selection to start===end (caller bails)', () => {
      const r = snapRangeToWords('... , ;', 0, 7);
      expect(r.start).toBe(r.end);
    });

    // Line-break seams: on the imperative DOM path a poetry block flattens two
    // on-screen lines into one textContent run with NO separating character
    // ("…captiveThat…"). The `boundaries` set marks those seams so the
    // expand-outward step can't swallow the next line's first word — the
    // owner-reported "highlight jumps tracks".
    it('does NOT expand the END across a hard line boundary ("captive" | "That")', () => {
      const text = 'Take your every thought captiveThat you may be fully set apart';
      const boundaries = new Set([31]);                 // break sits before "That"
      expect(snapRangeToWords(text, 0, 31, boundaries).end).toBe(31);
      // Proof the guard is load-bearing: without it the end leaks through "That".
      expect(snapRangeToWords(text, 0, 31).end).toBe(35);
    });
  });

  describe('blockBoundaryOffsets + snapSelectionRange (poetry / <br> line-break seams)', () => {
    afterEach(() => { document.body.innerHTML = ''; });

    it('snapSelectionRange stops the highlight at the line break (regression: "Set Apart")', () => {
      document.body.innerHTML =
        '<div data-hl-key="k" data-hl-dom>' +
          'Take your every thought captive<br><br>That you may be fully set apart...' +
        '</div>';
      const c = document.querySelector('[data-hl-key="k"]');
      const text = c.textContent;                       // "…captiveThat…"
      const snapped = snapSelectionRange(c, text, 0, 31);
      expect(snapped.end).toBe(31);
      expect(text.slice(snapped.start, snapped.end)).toBe('Take your every thought captive');
      expect(snapRangeToWords(text, 0, 31).end).toBe(35); // the unguarded snap still leaks
    });
  });

  /** Minimal annotation factory. */
  const ann = (o) => ({
    id: o.id,
    groupId: o.groupId || o.id,
    kind: o.kind || 'highlight',
    color: o.color,
    start: o.start,
    end: o.end,
    created: o.created || 0,
    text: o.text || '',
  });

  // ── React path: HighlightableText ──────────────────────────────
  describe('HighlightableText overlap precedence', () => {
    let store;
    beforeEach(() => {
      store = {};
      window.AnnotationStore = {
        get: (k) => store[k] || [],
        subscribe: () => () => {},
        getVersion: () => 0,
        getVersionForKey: () => 0,
      };
      window.NoteStore = {
        _notes: {},
        get: (gid) => window.NoteStore._notes[gid] || null,
        subscribe: () => () => {},
        getVersion: () => 0,
        getVersionForKey: () => 0,
      };
    });
    afterEach(() => {
      cleanup();
      delete window.AnnotationStore;
      delete window.NoteStore;
    });

    it('newest visible wins in the overlap; the older is suppressed to hl-blank there but still paints elsewhere', () => {
      store['k'] = [
        ann({ id: 'blue', color: 'blue', start: 0, end: 11, created: 1 }),
        ann({ id: 'yellow', color: 'yellow', start: 0, end: 5, created: 2 }),
      ];
      const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
      // Yellow (newest) paints in the [0,5] overlap.
      expect(container.querySelector('mark.hl-yellow[data-hl-id="yellow"]')).not.toBeNull();
      // Blue still paints in its non-overlapped [5,11] tail.
      expect(container.querySelector('mark.hl-blue[data-hl-id="blue"]')).not.toBeNull();
      // ...and is suppressed to hl-blank in the overlap (clean override, not a blend).
      expect(container.querySelector('mark.hl-blank[data-hl-id="blue"]')).not.toBeNull();
      // No single mark blends both colors.
      expect(container.querySelector('mark.hl-blue.hl-yellow')).toBeNull();
    });
  });

  // ── DOM path: applyDOMHighlights ───────────────────────────────
  describe('applyDOMHighlights overlap precedence', () => {
    let store;
    beforeEach(() => {
      store = {};
      window.AnnotationStore = { get: (k) => store[k] || [] };
      window.NoteStore = { _notes: {}, get: (gid) => window.NoteStore._notes[gid] || null };
    });
    afterEach(() => {
      document.body.innerHTML = '';
      delete window.AnnotationStore;
      delete window.NoteStore;
    });

    const setup = (text) => {
      document.body.innerHTML = '<span data-hl-key="k" data-hl-dom>' + text + '</span>';
      return document.querySelector('[data-hl-key="k"]');
    };

    it('newest visible wins cleanly in the overlap; older suppressed there, painted elsewhere; text intact', () => {
      store['k'] = [
        ann({ id: 'blue', color: 'blue', start: 0, end: 11, created: 1 }),
        ann({ id: 'yellow', color: 'yellow', start: 0, end: 5, created: 2 }),
      ];
      const c = setup('Hello world');
      applyDOMHighlights();
      expect(c.querySelector('mark.hl-yellow[data-hl-id="yellow"]')).not.toBeNull();
      expect(c.querySelector('mark.hl-blue[data-hl-id="blue"]')).not.toBeNull();
      expect(c.querySelector('mark.hl-blank[data-hl-id="blue"]')).not.toBeNull();
      expect(c.textContent).toBe('Hello world');
    });

    // A7: the DOM path now clamps stored offsets to the current text length (and
    // drops empties) exactly like the React path, so a corpus edit that shortened
    // the text can't make the two paths diverge or leave a stray/oversize mark.
    it('A7: clamps an offset that runs past the end (no oversize mark, text intact)', () => {
      store['k'] = [ann({ id: 'over', color: 'yellow', start: 6, end: 999, created: 1 })];
      const c = setup('Hello world');
      applyDOMHighlights();
      const m = c.querySelector('mark.hl-yellow[data-hl-id="over"]');
      expect(m).not.toBeNull();
      expect(m.textContent).toBe('world');        // clamped to [6, 11]
      expect(c.textContent).toBe('Hello world');  // no duplication / loss
    });
  });

  // ── DUAL-RENDER EQUIVALENCE (U11) ──────────────────────────────
  /* The two painters (React for verses and cards, the DOM pass for letters) split overlapping marks differently, and must still
     draw every character alike: the same color, the same mark under a tap, the same note. */
  describe('dual-render equivalence: HighlightableText ≡ applyDOMHighlights (U11)', () => {
    let store;
    beforeEach(() => {
      store = {};
      window.AnnotationStore = {
        get: (k) => store[k] || [],
        subscribe: () => () => {},
        getVersion: () => 0,
        getVersionForKey: () => 0,
      };
      window.NoteStore = {
        _notes: {},
        get: (gid) => window.NoteStore._notes[gid] || null,
        subscribe: () => () => {},
        getVersion: () => 0,
        getVersionForKey: () => 0,
      };
    });
    afterEach(() => {
      cleanup();
      document.body.innerHTML = '';
      delete window.AnnotationStore;
      delete window.NoteStore;
    });

    const COLOR_RX = /\bhl-(yellow|green|pink|red|orange|blue|purple|teal|brown|gray|cyan|blank)\b/;
    /** Per-character signature over a container's annotation DOM: the innermost
        covering mark's color + id, and whether any covering mark has a note. */
    const signature = (container) => {
      const out = [];
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
      let node;
      while ((node = walker.nextNode())) {
        const marks = [];
        let p = /** @type {any} */ (node.parentNode);
        while (p && p !== container) { if (p.tagName === 'MARK') marks.push(p); p = p.parentNode; }
        const inner = marks[0] || null;             // closest MARK ancestor = newest = painted = tap target
        const color = inner ? ((inner.className.match(COLOR_RX) || [])[0] || null) : null;
        const id = inner ? inner.getAttribute('data-hl-id') : null;
        const note = marks.some((m) => m.classList.contains('hl-note'));
        const t = node.nodeValue;
        for (let i = 0; i < t.length; i++) out.push({ color, id, note });
      }
      return out;
    };

    const renderReact = (text, hlKey) => {
      const { container } = render(<HighlightableText text={text} hlKey={hlKey} />);
      return container.querySelector('[data-hl-key="' + hlKey + '"]');
    };
    const renderDom = (text, hlKey) => {
      document.body.innerHTML = '<span id="domc" data-hl-key="' + hlKey + '" data-hl-dom>' + text + '</span>';
      const c = document.getElementById('domc');
      applyDOMHighlights();
      return c;
    };

    // text indices: H0 e1 l2 l3 o4 ,5 _6 w7 o8 r9 l10 d11 !12 _13 G14 o15 o16 d17 _18 d19 a20 y21 .22
    const TEXT = 'Hello, world! Good day.';

    // The canonical 3-way staggered overlap.
    const A = ann({ id: 'A', color: 'yellow', start: 0,  end: 20, created: 1 });
    const B = ann({ id: 'B', color: 'blue',   start: 5,  end: 15, created: 2 });
    const C = ann({ id: 'C', color: 'pink',   start: 8,  end: 12, created: 3 });

    it('marks over each other, one with a note, an underline and a blank one: every character alike on both, the newest under a tap', () => {
      const N = ann({ id: 'N', color: 'green', start: 8, end: 12, created: 0 });
      const U = ann({ id: 'U', kind: 'underline', color: 'red', start: 3, end: 18, created: 4 });
      const BL = ann({ id: 'BL', color: 'blank', start: 8, end: 12, created: 9 });
      for (const set of [[A, B, C, N], [A, B, C, U], [A, B, BL]]) {
        store['k'] = set;
        window.NoteStore._notes = { N: { groupId: 'N', text: 'memo' } };
        const both = [signature(renderReact(TEXT, 'k')), signature(renderDom(TEXT, 'k'))];
        expect(both[0].length).toBe(TEXT.length);
        expect(both[0]).toEqual(both[1]);
        cleanup();
      }
      store['k'] = [A, B, C];
      const sigReact = signature(renderReact(TEXT, 'k'));
      const sigDom = signature(renderDom(TEXT, 'k'));
      // characters 8 to 11 lie under all three: the newest is the innermost, so a tap gets it
      for (let i = 8; i < 12; i++) {
        expect(sigReact[i].id).toBe('C');
        expect(sigDom[i].id).toBe('C');
        expect(sigReact[i].color).toBe('hl-pink');
        expect(sigDom[i].color).toBe('hl-pink');
      }
    });
  });

  // ── F1+F2: keyed re-render fan-out (the 176→1 regression lock) ──
  describe('HighlightableText — F1+F2 keyed re-render fan-out', () => {
    beforeEach(() => {
      AnnotationStore._resetForTests({ forceLoaded: true });
      NoteStore._resetForTests({ forceLoaded: true });
      /** @type {any} */ (window).AnnotationStore = AnnotationStore;
      /** @type {any} */ (window).NoteStore = NoteStore;
    });
    afterEach(() => {
      cleanup();
      AnnotationStore._resetForTests({ forceLoaded: true });
      NoteStore._resetForTests({ forceLoaded: true });
      delete (/** @type {any} */ (window)).AnnotationStore;
      delete (/** @type {any} */ (window)).NoteStore;
    });

    // HighlightableText calls AnnotationStore.get(hlKey) once per render, so a
    // re-render is observable as a fresh get(key). getSnapshot reads
    // getVersionForKey (not get), so only real RE-RENDERS land in the spy.
    it('adding an annotation to one verse re-renders ONLY that verse, not its sibling', () => {
      render(
        <div>
          <HighlightableText text="alpha alpha" hlKey="k:A" />
          <HighlightableText text="beta beta" hlKey="k:B" />
        </div>
      );
      const getSpy = vi.spyOn(AnnotationStore, 'get');
      act(() => { AnnotationStore.add('k:A', { id: 'x1', start: 0, end: 5 }); });
      const reRead = getSpy.mock.calls.map((c) => c[0]);
      expect(reRead).toContain('k:A');     // the edited verse re-rendered
      expect(reRead).not.toContain('k:B'); // the sibling did NOT (was all-verses on the old global counter)
      getSpy.mockRestore();
    });
  });

  // ── A1+A5: inline note icon on the React verse path ──
  describe('HighlightableText — A1+A5 inline note icon', () => {
    beforeEach(() => {
      /** @type {any} */ (window).AnnotationStore = {
        get: (k) => (k === 'k:v' ? [{ id: 'a1', groupId: 'g1', kind: 'highlight', color: 'yellow', start: 0, end: 5 }] : []),
        subscribe: () => () => {},
        getVersion: () => 0,
        getVersionForKey: () => 0,
      };
      /** @type {any} */ (window).NoteStore = {
        _notes: { g1: { groupId: 'g1', body: 'a note' } },
        get: (gid) => window.NoteStore._notes[gid] || null,
        subscribe: () => () => {},
        getVersion: () => 0,
        getVersionForKey: () => 0,
      };
    });
    afterEach(() => {
      cleanup();
      delete (/** @type {any} */ (window)).AnnotationStore;
      delete (/** @type {any} */ (window)).NoteStore;
    });

    it('clicking the icon opens the note', () => {
      const opened = [];
      /** @type {any} */ (window).__openNote = (gid) => opened.push(gid);
      const { container } = render(<HighlightableText text="hello world" hlKey="k:v" />);
      fireEvent.click(container.querySelector('.hl-note-icon'));
      expect(opened).toEqual(['g1']);
      delete (/** @type {any} */ (window)).__openNote;
    });
  });

  // ── A4: per-container signature scopes the re-apply ──
  describe('applyDOMHighlights — A4 signature skip', () => {
    let store;
    beforeEach(() => {
      store = {};
      window.AnnotationStore = { get: (k) => store[k] || [] };
      window.NoteStore = { _notes: {}, get: (gid) => window.NoteStore._notes[gid] || null };
    });
    afterEach(() => {
      document.body.innerHTML = '';
      delete window.AnnotationStore;
      delete window.NoteStore;
    });
    const setup = (text) => {
      document.body.innerHTML = '<span data-hl-key="k" data-hl-dom>' + text + '</span>';
      return document.querySelector('[data-hl-key="k"]');
    };

    it('a re-apply with the SAME annotations skips (does not re-create the marks)', () => {
      store['k'] = [ann({ id: 'a', color: 'yellow', start: 0, end: 5, created: 1 })];
      const c = setup('Hello world');
      applyDOMHighlights();
      const mark = c.querySelector('mark.hl-yellow[data-hl-id="a"]');
      expect(mark).not.toBeNull();
      expect(c.getAttribute('data-hl-sig')).not.toBe('');
      mark.setAttribute('data-sentinel', '1'); // a re-process would replace this node
      applyDOMHighlights();                     // unchanged anns → skip
      expect(c.querySelector('mark[data-hl-id="a"]').getAttribute('data-sentinel')).toBe('1');
    });

    it('a re-apply after an annotation CHANGE re-processes (sentinel gone, new paint)', () => {
      store['k'] = [ann({ id: 'a', color: 'yellow', start: 0, end: 5, created: 1 })];
      const c = setup('Hello world');
      applyDOMHighlights();
      c.querySelector('mark[data-hl-id="a"]').setAttribute('data-sentinel', '1');
      store['k'] = [ann({ id: 'a', color: 'blue', start: 0, end: 5, created: 1 })]; // recolor → sig changes
      applyDOMHighlights();
      const m = c.querySelector('mark[data-hl-id="a"]');
      expect(m.classList.contains('hl-blue')).toBe(true);
      expect(m.getAttribute('data-sentinel')).toBeNull();
    });

    it('a re-apply after a NOTE is toggled on the group re-processes (hl-note appears)', () => {
      store['k'] = [ann({ id: 'a', color: 'yellow', groupId: 'g', start: 0, end: 5, created: 1 })];
      const c = setup('Hello world');
      applyDOMHighlights();
      expect(c.querySelector('mark.hl-note')).toBeNull();
      window.NoteStore._notes['g'] = { groupId: 'g', text: 'memo' }; // note-ness → sig changes
      applyDOMHighlights();
      expect(c.querySelector('mark.hl-note[data-hl-id="a"]')).not.toBeNull();
    });
  });

  describe('HighlightableText — ANN1 multi-verse note paints one icon (the last verse)', () => {
    beforeEach(() => {
      /** @type {any} */ (window).AnnotationStore = {
        get: (k) => [{ id: 'a_' + k, groupId: 'g1', kind: 'highlight', color: 'yellow', start: 0, end: 5 }],
        subscribe: () => () => {},
        getVersion: () => 0,
        getVersionForKey: () => 0,
      };
      /** @type {any} */ (window).NoteStore = {
        // one note spanning two verses, anchored in document order
        get: (gid) => (gid === 'g1' ? { groupId: 'g1', body: 'a note', keys: ['k:v1', 'k:v2'] } : null),
        subscribe: () => () => {},
        getVersion: () => 0,
        getVersionForKey: () => 0,
      };
    });
    afterEach(() => {
      cleanup();
      delete (/** @type {any} */ (window)).AnnotationStore;
      delete (/** @type {any} */ (window)).NoteStore;
    });

    it('the LAST spanned verse renders exactly one note icon', () => {
      const { container } = render(<HighlightableText text="world" hlKey="k:v2" />);
      expect(container.querySelectorAll('.hl-note-icon').length).toBe(1);
    });
  });

  describe('ANN4 — applyNoteIcons normalizes the imperative container', () => {
    afterEach(() => {
      document.querySelectorAll('[data-hl-dom]').forEach((c) => c.remove());
    });

    it('a note over passages that stand on two pages now has its sign on each: the page beside is drawn too (r10)', () => {
      const page = (words) => '<div class="screen-scroll">' + words.map((w, i) => '<p data-hl-dom data-hl-key="letter:' + w + ':' + i + '"><mark class="hl-mark hl-note hl-yellow" data-group-id="gn">' + w + '</mark></p>').join('') + '</div>';
      const host = document.createElement('div');
      host.innerHTML = page(['one', 'two']) + page(['three']);
      document.body.appendChild(host);
      applyNoteIcons();
      expect([...host.querySelectorAll('.hl-note-icon')].map((i) => i.closest('p').getAttribute('data-hl-key'))).toEqual(['letter:two:1', 'letter:three:0']);
      host.remove();
    });
  });

  /* votreader-tests-7 item 11: branch edges the overlap suites never reached —
     legacy/squiggle kinds, unplaceable anchors, multi-note badges, icon
     insertion points, signature fallbacks. */
  describe('annotation-engine branch edges (tests-7 item 11)', () => {
    let store;
    beforeEach(() => {
      store = {};
      /** @type {any} */ (window).marksWholeVerse = marksWholeVerse;
      window.AnnotationStore = {
        get: (k) => store[k] || [],
        subscribe: () => () => {},
        getVersion: () => 0,
        getVersionForKey: () => 0,
      };
      window.NoteStore = {
        _notes: {},
        get: (gid) => window.NoteStore._notes[gid] || null,
        subscribe: () => () => {},
        getVersion: () => 0,
        getVersionForKey: () => 0,
      };
    });
    afterEach(() => {
      cleanup();
      document.body.innerHTML = '';
      delete window.AnnotationStore;
      delete window.NoteStore;
      delete (/** @type {any} */ (window)).__openNote;
      delete (/** @type {any} */ (window)).__showMultiNote;
      delete (/** @type {any} */ (window)).__activeNoteGroup;
    });

    // A mark kept in another translation (2026-12-24): the verse keeps it, its words are never painted over others.
    const KJV = 'For God so loved the world, that he gave his only begotten Son.';
    const marksOf = (/** @type {Element} */ c) => [...c.querySelectorAll('mark')].map((m) => [m.getAttribute('data-hl-id'), m.className.replace(/hl-mark |hl-cont-[lr]| hl-note| (first|last)-segment/g, '').trim(), m.textContent]);

    it('React path: words this translation does not have: a dotted line under the verse, in the mark’s color, whatever its style', () => {
      store['bible:john:3:16'] = [ann({ id: 'a', kind: 'highlight', color: 'green', start: 90, end: 109, created: 1, text: 'should not perish' })];
      const { container, rerender } = render(<HighlightableText text={KJV} hlKey="bible:john:3:16" />);
      expect(marksOf(container)).toEqual([['a', 'hl-underline hl-green hl-approx', KJV]]);
      expect(store['bible:john:3:16'][0]).toMatchObject({ kind: 'highlight', start: 90, end: 109, text: 'should not perish' });   // as it was kept
      rerender(<HighlightableText text="whoever believes should not perish" hlKey="bible:john:3:16" />);
      expect(marksOf(container)).toEqual([['a', 'hl-green', 'should not perish']]);
    });

    it('React path: a verse marked whole is painted whole, in its own style', () => {
      store['bible:john:3:16'] = [{ ...ann({ id: 'a', kind: 'squiggle', color: 'blue', start: 0, end: 20, created: 1, text: 'God loved the world.' }), whole: 1 }];
      const { container } = render(<HighlightableText text={KJV} hlKey="bible:john:3:16" />);
      expect(marksOf(container)).toEqual([['a', 'hl-squiggle hl-blue hl-whole', KJV]]);
    });

    it('React path: an unplaceable NOTE stays reachable as a whole-verse approx blank', () => {
      window.NoteStore._notes['gone'] = { groupId: 'gone', text: 'memo' };
      store['k'] = [ann({ id: 'gone', color: 'blank', start: 0, end: 5, created: 1, text: 'ZZZ nowhere' })];
      const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
      const m = container.querySelector('mark.hl-approx[data-hl-id="gone"]');
      expect(m).not.toBeNull();
      expect(m.classList.contains('hl-blank')).toBe(true);
      // the keep wrapper splits the last word into its own piece of the same mark
      const joined = [...container.querySelectorAll('mark.hl-approx[data-hl-id="gone"]')].map((x) => x.textContent).join('');
      expect(joined).toBe('Hello world');
      expect(container.querySelector('.hl-note-icon')).not.toBeNull();
    });

    it('React path: two notes ending on one segment collapse to one badge icon that opens the multi sheet', () => {
      window.NoteStore._notes['g1'] = { groupId: 'g1', text: 'one' };
      window.NoteStore._notes['g2'] = { groupId: 'g2', text: 'two' };
      store['k'] = [
        ann({ id: 'a1', groupId: 'g1', color: 'yellow', start: 0, end: 5, created: 1 }),
        ann({ id: 'a2', groupId: 'g2', start: 0, end: 5, created: 2 }),
      ];
      const multi = [];
      (/** @type {any} */ (window)).__showMultiNote = (gids, x, y) => multi.push([gids, x, y]);
      const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
      const icons = container.querySelectorAll('.hl-note-icon');
      expect(icons.length).toBe(1);
      expect(icons[0].classList.contains('hl-note-icon-badge')).toBe(true);
      expect(icons[0].getAttribute('data-count')).toBe('2');
      expect(icons[0].getAttribute('data-group-ids')).toBe('g1,g2');
      expect(icons[0].getAttribute('title')).toBe('2 notes here');
      fireEvent.click(icons[0]);
      expect(multi.length).toBe(1);
      expect(multi[0][0]).toEqual(['g1', 'g2']);
    });

    it('DOM path: a stored text re-anchors the mark onto its words; one that is nowhere is a dotted line where it stood', () => {
      store['k'] = [
        ann({ id: 'moved', color: 'yellow', start: 0, end: 5, created: 1, text: 'world' }),
        ann({ id: 'stuck', color: 'blue', start: 0, end: 5, created: 2, text: 'ZZZ nowhere' }),
      ];
      document.body.innerHTML = '<span data-hl-key="k" data-hl-dom>Hello world</span>';
      const c = document.querySelector('[data-hl-key="k"]');
      applyDOMHighlights();
      expect(c.querySelector('mark[data-hl-id="moved"]').textContent).toBe('world');
      const stuck = c.querySelector('mark[data-hl-id="stuck"]');
      expect(stuck.textContent).toBe('Hello');
      expect(stuck.className.split(' ')).toEqual(expect.arrayContaining(['hl-underline', 'hl-approx', 'hl-blue']));   // no blue box over words he never marked
      expect(c.textContent).toBe('Hello world');
    });

    it('applyNoteIcons: two groups ending together badge into one icon that opens the multi sheet', () => {
      document.body.innerHTML =
        '<p data-hl-dom data-hl-key="letter:x:0">' +
        // nested marks share one charEnd, so both groups land on one target
        '<mark class="hl-mark hl-note hl-yellow" data-group-id="g1">no<mark class="hl-mark hl-note" data-group-id="g2">ted</mark></mark> tail</p>';
      const c = document.querySelector('[data-hl-dom]');
      const multi = [];
      (/** @type {any} */ (window)).__showMultiNote = (gids) => multi.push(gids);
      applyNoteIcons();
      const icons = c.querySelectorAll('.hl-note-icon');
      expect(icons.length).toBe(1);
      expect(icons[0].classList.contains('hl-note-icon-badge')).toBe(true);
      expect(icons[0].getAttribute('data-count')).toBe('2');
      expect(icons[0].getAttribute('data-group-ids')).toBe('g1,g2');
      expect(icons[0].getAttribute('title')).toBe('2 notes here');
      fireEvent.click(icons[0]);
      expect(multi).toEqual([['g1', 'g2']]);
    });
  });
});

describe('marks on words that moved', () => {
  const ann = (o) => ({ id: o.id, groupId: o.id, kind: 'highlight', color: 'yellow', start: o.start, end: o.end, created: 1, text: o.text || '' });

  /** The words a mark paints, footnote digits left out (what the reader sees marked). */
  function painted(c, id) {
    return [...c.querySelectorAll('mark[data-hl-id="' + id + '"]')]
      .filter((m) => !m.closest('.fn-ref'))
      .map((m) => m.textContent).join('|');
  }

  describe('applyDOMHighlights re-anchors onto the text on screen (v05-02)', () => {
    let store;
    beforeEach(() => {
      store = {};
      window.AnnotationStore = { get: (k) => store[k] || [] };
      window.NoteStore = { get: () => null };
    });
    afterEach(() => {
      document.body.innerHTML = '';
      delete window.AnnotationStore;
      delete window.NoteStore;
    });
    const setup = (html) => {
      document.body.innerHTML = '<div data-hl-key="k" data-hl-dom>' + html + '</div>';
      return document.querySelector('[data-hl-key="k"]');
    };

    it('text typed in front of a mark does not move it onto other words', () => {
      // Marked when the block read "Be strong and of good courage." (0-9 = "Be strong").
      store.k = [ann({ id: 'a', start: 0, end: 9, text: 'Be strong' })];
      const c = setup('<p>Today I read Joshua. Be strong and of good courage.</p>');
      applyDOMHighlights();
      expect(painted(c, 'a')).toBe('Be strong');
      expect(c.textContent).toBe('Today I read Joshua. Be strong and of good courage.');
    });

    it('unchanged text keeps the stored offsets, a footnote digit inside the mark included', () => {
      // textContent "The Lord1 is my shepherd": "Lord1 is my" = 4-15; the stored text leaves the digit out.
      store.k = [ann({ id: 'a', start: 4, end: 15, text: 'Lord is my' })];
      const c = setup('<p>The Lord<sup class="fn-ref">1</sup> is my shepherd</p>');
      applyDOMHighlights();
      expect(painted(c, 'a')).toBe('Lord| is my');
    });

    it('a mark across a footnote moves with its words', () => {
      store.k = [ann({ id: 'a', start: 4, end: 15, text: 'Lord is my' })];
      const c = setup('<p>Now the Lord<sup class="fn-ref">1</sup> is my shepherd</p>');
      applyDOMHighlights();
      expect(painted(c, 'a')).toBe('Lord| is my');
    });

    it('a mark across two poem lines moves with its words (the stored text has the line break)', () => {
      // Marked in "<div>line one</div><div>line two</div>": textContent "line oneline two", "one"+"line" = 5-12.
      store.k = [ann({ id: 'a', start: 5, end: 12, text: 'one\nline' })];
      const c = setup('<div>A first line</div><div>line one</div><div>line two</div>');
      applyDOMHighlights();
      expect(painted(c, 'a')).toBe('one|line');
    });

    it('a mark whose own words were edited covers the passage as it reads now, on whole words', () => {
      // Marked "break down every barrier" (4-28); the author has put a word in it, and one in front of it.
      store.k = [ann({ id: 'a', start: 4, end: 28, text: 'break down every barrier' })];
      const c = setup('<p>And they break down <em>truly</em><sup class="fn-ref">1</sup> every barrier.</p>');
      applyDOMHighlights();
      expect(painted(c, 'a')).toBe('break down |truly| every barrier');
    });

    it('text that is nowhere any more keeps the clamped offsets - the mark is never dropped', () => {
      store.k = [ann({ id: 'a', start: 0, end: 5, text: 'Vanished words' })];
      const c = setup('<p>Hello world</p>');
      applyDOMHighlights();
      expect(painted(c, 'a')).toBe('Hello');
    });

    it('a record with no stored text (pre-text backups) paints its offsets as before', () => {
      store.k = [ann({ id: 'a', start: 6, end: 11 })];
      const c = setup('<p>Hello world</p>');
      applyDOMHighlights();
      expect(painted(c, 'a')).toBe('world');
    });
  });
});

describe('note icons on words that moved', () => {
  let links;
  beforeEach(() => {
    links = [];
    window.LinkStore = { getForKeyPrefix: () => links };
  });
  afterEach(() => {
    document.body.innerHTML = '';
    delete window.LinkStore;
  });

  const setup = (html) => {
    document.body.innerHTML = '<div id="c" data-hl-key="k" data-hl-dom>' + html + '</div>';
    return document.getElementById('c');
  };
  /** The reading text in front of an icon, footnote digits left out. */
  function textBefore(c, selector) {
    const icon = c.querySelector(selector);
    const range = document.createRange();
    range.setStart(c, 0);
    range.setEndBefore(icon);
    const frag = range.cloneContents();
    frag.querySelectorAll('.fn-ref').forEach((el) => el.remove());
    return frag.textContent;
  }
  const LINK = '.inline-link-icon';

  describe('link icons follow their words (W48)', () => {
    it("a link's source end stays on its words after text is typed in front of it", () => {
      // Linked when the block read "Be strong and of good courage." (0-9 = "Be strong").
      links = [{ source: { key: 'k', start: 0, end: 9, text: 'Be strong' }, target: { key: 'x:1' } }];
      const c = setup('<p>Today I read Joshua. Be strong and of good courage.</p>');
      applyDOMLinks();
      expect(textBefore(c, LINK)).toBe('Today I read Joshua. Be strong');
      expect(c.textContent).toBe('Today I read Joshua. Be strong and of good courage.');
    });

    it('an end across a footnote moves with its words', () => {
      // Made in "The Lord1 is my shepherd": "Lord1 is my" = 4-15, recorded without the digit.
      links = [{ source: { key: 'k', start: 4, end: 15, text: 'Lord is my' }, target: { key: 'x:1' } }];
      const c = setup('<p>Now the Lord<sup class="fn-ref">1</sup> is my shepherd</p>');
      applyDOMLinks();
      expect(textBefore(c, LINK)).toBe('Now the Lord is my');
    });

    it('an end with no recorded words, or words that are gone, keeps its offsets', () => {
      links = [
        { source: { key: 'k', start: 0, end: 5 }, target: { key: 'x:1' } },
        { source: { key: 'k', start: 6, end: 11, text: 'Vanished words' }, target: { key: 'x:2' } },
      ];
      const c = setup('<p>Hello world again</p>');
      applyDOMLinks();
      const before = [...c.querySelectorAll(LINK)].map((icon) => {
        const range = document.createRange();
        range.setStart(c, 0);
        range.setEndBefore(icon);
        return range.toString();
      });
      expect(before).toEqual(['Hello', 'Hello world']);
    });
  });
});

describe('link icons', () => {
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

    it('falls back to a single end-of-block icon for a legacy link (no position)', () => {
      links = [{ source: { key: 'k' }, target: { key: 'other' } }];
      const c = setup('Hello world');
      applyDOMLinks();
      expect(icons(c).length).toBe(1);
      expect(c.lastChild.classList.contains('inline-link-icon')).toBe(true); // appended at end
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
  });
});

describe('icons under a screen reader and the keyboard', () => {
  const key = (el, k) => fireEvent.keyDown(el, { key: k });

  /** The shape every icon must have. */
  function expectNamedButton(el, label) {
    expect(el, 'icon rendered').not.toBeNull();
    expect(el.getAttribute('role')).toBe('button');
    expect(el.getAttribute('tabindex')).toBe('0');
    expect(el.getAttribute('aria-label')).toBe(label);
    expect(el.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
  }

  let links;
  beforeEach(() => {
    links = [];
    window.LinkStore = { getForKeyPrefix: () => links, getForKey: () => links, getTouching: () => links, subscribe: () => () => {}, getVersion: () => 0 };
  });
  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    delete window.LinkStore; delete window.AnnotationStore; delete window.NoteStore;
    delete window.__openLinkSidebar;
    delete window.__openNote; delete window.__showMultiNote;
  });

  const block = (html) => {
    document.body.innerHTML = '<div id="c" data-hl-key="k" data-hl-dom>' + html + '</div>';
    return document.getElementById('c');
  };

  describe('W65: the DOM-built icons (letters, WTLB, journal)', () => {
    it('a link icon is a named button; Enter and Space open the links, other keys do nothing', () => {
      links = [
        { source: { key: 'k', start: 0, end: 9, text: 'Be strong' }, target: { key: 'x:1' } },
        { source: { key: 'k', start: 0, end: 9, text: 'Be strong' }, target: { key: 'x:2' } },
      ];
      const c = block('<p>Be strong and of good courage.</p>');
      applyDOMLinks();
      const icon = c.querySelector('.inline-link-icon');
      expectNamedButton(icon, 'Open 2 links');
      window.__openLinkSidebar = vi.fn();
      key(icon, 'Tab');
      expect(window.__openLinkSidebar).not.toHaveBeenCalled();
      key(icon, 'Enter');
      key(icon, ' ');
      expect(window.__openLinkSidebar).toHaveBeenCalledTimes(2);
      expect(window.__openLinkSidebar).toHaveBeenCalledWith('k');
    });

    it('a note icon is a named button; Enter opens the note', () => {
      const c = block('<p><mark class="hl-mark hl-note hl-yellow" data-group-id="gn">noted</mark> tail</p>');
      applyNoteIcons();
      const icon = c.querySelector('.hl-note-icon');
      expectNamedButton(icon, 'Open note');
      window.__openNote = vi.fn();
      key(icon, 'Enter');
      expect(window.__openNote).toHaveBeenCalledWith('gn');
    });
  });

  describe('W65: the React-rendered icons (Bible, Matthew Study, chapters)', () => {
    it('the verse note icon is a named button; Enter opens the note', () => {
      window.AnnotationStore = {
        get: (k) => (k === 'k:v' ? [{ id: 'a1', groupId: 'g1', kind: 'highlight', color: 'yellow', start: 0, end: 5 }] : []),
        subscribe: () => () => {}, getVersion: () => 0, getVersionForKey: () => 0,
      };
      window.NoteStore = {
        get: (gid) => (gid === 'g1' ? { groupId: 'g1', body: 'a note' } : null),
        subscribe: () => () => {}, getVersion: () => 0, getVersionForKey: () => 0,
      };
      const { container } = render(<HighlightableText text="hello world" hlKey="k:v" />);
      const icon = container.querySelector('.hl-note-icon');
      expectNamedButton(icon, 'Open note');
      window.__openNote = vi.fn();
      key(icon, 'Enter');
      expect(window.__openNote).toHaveBeenCalledWith('g1');
    });

    it('LinkIcon is a named button; Space opens the links', () => {
      links = [{ source: { key: 'bible:john:3:16' }, target: { key: 'x:1' } }, { source: { key: 'bible:john:3:16' }, target: { key: 'x:2' } }];
      const onClick = vi.fn();
      const { container } = render(<LinkIcon hlKey="bible:john:3:16" onClick={onClick} />);
      const icon = container.querySelector('.verse-link-icon');
      expectNamedButton(icon, 'Open 2 links');
      key(icon, 'a');
      expect(onClick).not.toHaveBeenCalled();
      key(icon, ' ');
      expect(onClick).toHaveBeenCalledWith('bible:john:3:16');
    });
  });
});

describe('the pass over the page', () => {
  const icon = (cls, label) => { const s = document.createElement('span'); s.className = cls; s.tabIndex = 0; s.setAttribute('role', 'button'); s.setAttribute('aria-label', label); return s; };
  /** What renderer/dom-links.js does: every icon out, and one in again at the end of its words. */
  const redraw = (cls, label) => () => document.querySelectorAll('[data-hl-dom]').forEach((p) => {
    p.querySelectorAll('.' + cls).forEach((e) => e.remove());
    if (p.dataset.marked) p.appendChild(icon(cls, label));
  });

  afterEach(() => { document.body.innerHTML = ''; delete globalThis.applyDOMLinks; });

  describe('paintAnnotations', () => {
    it('an icon drawn anew keeps the focus; what else had it is left alone', () => {
      document.body.innerHTML = '<div class="screen-layout"><h1>A letter</h1><button>Listen</button>'
        + '<p data-hl-dom="1" data-marked="1">One </p><p data-hl-dom="1">Two </p><p data-hl-dom="1" data-marked="1">Three </p></div>';
      globalThis.applyDOMLinks = redraw('inline-link-icon', 'Open link');
      paintAnnotations();
      const was = document.querySelectorAll('.inline-link-icon')[1];
      was.focus();
      paintAnnotations();
      expect(was.isConnected).toBe(false);
      expect(document.activeElement).toBe(document.querySelectorAll('.inline-link-icon')[1]);
      const listen = document.querySelector('button');
      listen.focus();
      paintAnnotations();
      expect(document.activeElement).toBe(listen);
      listen.blur();
      paintAnnotations();
      expect(document.activeElement).toBe(document.body);
    });
  });
});
