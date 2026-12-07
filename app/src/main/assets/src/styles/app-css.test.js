/* app-css.test.js — static contract tests for app.css (Wave-0 UX fixes).
   ─────────────────────────────────────────────────────────────────────
   jsdom doesn't compute styles, so these tests read the stylesheet TEXT
   and assert the rules the UI contract depends on actually exist. The
   flagship case: the journal's milestone toast (since removed, 2026-10-05) lost ALL of its rules when the
   journal injected-stylesheet was dismantled (2db70f5) — the toast became
   an unstyled, never-dismissing div while every JS caller kept working.
   A text-level guard would have caught it at commit time.

   Covers (Wave-0 STYLES batch):
     1. Every showToast({ className }) literal has a rule in app.css
        (plan P1-5 guard).
     2. .ann-hint-pill coach-mark is click-through (pointer-events:none on
        the container, auto restored on the ✕ close only) and its text is
        not selectable (long-press under the pill must not raise the native
        Copy menu on the pill's own text).
     3. The gold :focus-visible ring reaches the non-button/link
        interactive families (tabs, switches, radios, sliders, combobox
        select triggers) — same token, no new colors.
     4. A standard .sr-only visually-hidden utility exists (the app had
        none; several aria patterns need it). */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { resolve, dirname, join } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8');
const SRC_ROOT = resolve(here, '..');

/* Extract the declaration block of the FIRST rule whose selector list
   mentions `selector` (e.g. '.ann-hint-pill'). Comment-stripped so a
   mention inside a /* comment *\/ can't false-positive as a rule. */
function ruleBlock(css, selector) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // Selector may appear inside a comma list; anchor on the literal text,
  // then take everything up to the closing brace of that rule.
  const idx = bare.indexOf(selector);
  if (idx === -1) return null;
  const open = bare.indexOf('{', idx);
  const close = bare.indexOf('}', open);
  if (open === -1 || close === -1) return null;
  return bare.slice(open + 1, close);
}

/* Every className string literal passed to showToast({...}) anywhere in
   src/ (multi-class values split to individual classes). Scoped to the
   showToast( call site (window of 400 chars after the call) so unrelated
   `className: 'x'` object literals in renderers don't false-positive. */
function toastClassNames() {
  const found = new Set();
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === 'vendor') continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      if (!/\.(js|jsx)$/.test(name) || /\.test\.(js|jsx)$/.test(name)) continue;
      const src = readFileSync(p, 'utf8');
      const callRe = /\bshowToast\s*\(\s*\{/g;
      let call;
      while ((call = callRe.exec(src))) {
        const window = src.slice(call.index, call.index + 400);
        const m = /className:\s*'([^']+)'/.exec(window);
        if (m) m[1].split(/\s+/).filter(Boolean).forEach((c) => found.add(c));
      }
    }
  })(SRC_ROOT);
  return [...found];
}

describe('app.css — toast rules (P1-5)', () => {
  it('every showToast className literal has a rule in app.css', () => {
    const missing = toastClassNames().filter((c) => ruleBlock(CSS, '.' + c) === null);
    expect(missing).toEqual([]);
  });
  it('carries no milestone rules (Milestones removed 2026-10-05)', () => {
    expect(CSS).not.toMatch(/\.jrn-milestone-toast|\.milestones-|\.prg-milestone|\.prg-next/);
  });
});

describe('app.css — the update toast\'s tap (utils/update-toast.js showListeningToast)', () => {
  it('lw-data-7: at large text an action toast wraps its button under the words', () => {
    expect(ruleBlock(CSS, '.vot-large-text .vot-toast-action {')).toContain('flex-wrap:wrap');
  });

  it('.vot-toast is not a target; .vot-toast-action is — the "Tap to continue listening." toast carries the second class', () => {
    // The first `.vot-toast {` in the file is the base rule (L35); the second is a theme override.
    expect(ruleBlock(CSS, '.vot-toast {')).toContain('pointer-events: none');
    expect(ruleBlock(CSS, '.vot-toast-action {')).toContain('pointer-events:auto');
  });
  it('a FADED action toast is not a target (W55): hideToast only drops .show, the same trap .vot-toast-undo closed', () => {
    expect(ruleBlock(CSS, '.vot-toast-action:not(.show)')).toContain('pointer-events:none');
  });
});

describe('app.css — gold :focus-visible ring coverage', () => {
  it.each([
    '[role="tab"]',
    '[role="switch"]',
    '[role="radio"]',
    '[role="slider"]',
    '[role="combobox"]',
  ])('%s gets the keyboard-only gold ring', (sel) => {
    const block = ruleBlock(CSS, sel + ':focus-visible');
    expect(block).not.toBeNull();
    expect(block).toContain('outline: 2px solid var(--gold)');
  });
  it('mouse/touch focus on those families stays ring-free', () => {
    const block = ruleBlock(CSS, '[role="tab"]:focus:not(:focus-visible)');
    expect(block).not.toBeNull();
    expect(block).toContain('outline: none');
  });
  it('settings switch projects the ring onto its visible track (the input is 0×0 opacity-0)', () => {
    const block = ruleBlock(CSS, '.settings-toggle input:focus-visible ~ .settings-toggle-track');
    expect(block).not.toBeNull();
    expect(block).toContain('outline: 2px solid var(--gold)');
  });
});

describe('app.css — Scripture Web panel scrolling (scripture-web-2/8)', () => {
  // `.sw-root` is `touch-action: none` (it owns pan/zoom); a panel with
  // real content — the detail sheet, the connection chooser, Nearby's list
  // — needs its OWN touch-action or a finger landing on it pans the canon
  // underneath instead of scrolling the panel.
  it('the detail sheet scrolls by touch instead of the root swallowing the gesture', () => {
    const block = ruleBlock(CSS, '.sw-sheet');
    expect(block).toContain('touch-action: pan-y');
    expect(block).toContain('overscroll-behavior: contain');
  });
  it('the chooser and Nearby list scroll by touch the same way', () => {
    // The literal selector text, not bare '.sw-choice' — the rotated
    // max-height override below also mentions '.sw-choice' and sits
    // earlier in the file, so a loose search would find that block instead.
    const block = ruleBlock(CSS, '.sw-choice, .sw-list');
    expect(block).toContain('touch-action: pan-y');
    expect(block).toContain('overscroll-behavior: contain');
  });
  it('a rotated phone sizes panels against the rotated root (100vw tall), not the physical viewport', () => {
    // `.sw-root.sw-rotated` is `height: 100vw`, so a panel capped in vh against
    // the PHYSICAL viewport is taller than the instrument and overflows before
    // touch-action ever gets a chance to help. The docked panel (w3, rewritten
    // to that intent: the old floating panels' 46vw / 62vw caps went with
    // them) takes no viewport unit at all: it is top 0 / bottom 0 of the root,
    // the rotated root's own height, and the sheet's height is --sw-sheet-h,
    // measured from the root's own box (use-panel-layout.js).
    const dock = ruleBlock(CSS, '.sw-panel, .sw-sheet, .sw-choice, .sw-list');
    expect(dock).not.toBeNull();
    expect(dock).toMatch(/\btop:\s*0;/);
    expect(dock).toMatch(/\bbottom:\s*0;/);
    const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(bare, 'no panel is capped in vh').not.toMatch(/\.sw-(?:panel|sheet|choice|list)\b[^{}]*\{[^}]*max-height:\s*[\d.]+vh/);
    const sheet = ruleBlock(CSS, '.sw-root[data-panel="sheet"] .sw-panel');
    expect(sheet).toMatch(/height:\s*var\(--sw-sheet-h/);
  });
});

/* WHOLE WORDS IN A SETTINGS GROUP LINE (redesign, 2026-09-25). The header
   summary strip (design-perf 09-05 fixed its mid-word breaks at 180 % type)
   retired: each collapsed group's own line now carries its current values
   ("Dark · Standard text · System Serif", utils/settings-glance.js). Those
   are the facts a reader opened Settings to check, so the line wraps at a
   word and is never cut off with an ellipsis, at any Text Size. */
describe('app.css — a Settings group line shows its values whole', () => {
  it('wraps rather than truncating', () => {
    const sub = ruleBlock(CSS, '.settings-group-sub {');
    expect(sub).toMatch(/overflow-wrap:\s*break-word/);
    expect(sub).not.toMatch(/white-space:\s*nowrap/);
    expect(sub).not.toMatch(/text-overflow:\s*ellipsis/);
  });
  it('the strip is gone, rules and all', () => {
    expect(CSS).not.toMatch(/\.settings-summary/);
  });
});

/* The browse tiles (Volumes, 2026-09-25) are gone: the Volumes page is grouped rows (vot-ui, 2026-11-15). */

/* THE PERSONAL-STUDY HEADER HOLDS STILL (redesign, 2026-09-25). The eight screens share .study-head
   (src/ui/screens/study-head.test.js checks the markup); their containers padded their tops 1.1 to
   1.65rem, so the title jumped up to 9 px moving between siblings. One top inset now: measured at
   top 87 px on all eight at 360 px. */
describe('app.css — the personal-study header starts at one height', () => {
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const block = (sel) => {
    const m = new RegExp('(?:^|\\n)\\s*' + sel.replace(/[.]/g, '\\.') + ' \\{([^}]*)\\}').exec(bare);
    return m ? m[1] : '';
  };
  // Notes, Bookmarks and Links left for the UI pass's .lib-screen (W2): their title is the bar's, with no page header.
  it.each(['.library-screen', '.plans-screen'])(
    '%s pads its top 1.25rem', (sel) => {
      expect(block(sel)).toMatch(/padding:\s*1\.25rem\s/);
    });
  it('the inset header (Journal, Highlights) pads the same 1.25rem itself', () => {
    expect(block('.study-head.inset')).toMatch(/padding:\s*1\.25rem\s/);
  });
});

/* EVERY READING PAGE OPENS ON PLAIN BLACK (Corbin 2026-11-01: "get rid of blue banner on each
   letter", then the amber ones on studies and Bible chapters, "one consistent page top"). The
   navy band over letters and Words To Live By entries and the amber band over Bible, Matthew and
   study chapters are gone: the same centred title, ornament and Listen on plain black, with the
   band's padding taken back (measured at 412 px: a letter's first words 76 px higher). */
describe('app.css — no reading page draws a banner', () => {
  it('has no banner rule left, and the hero keeps only the plain padding', () => {
    const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(bare).not.toMatch(/\.hero-bg\b/);
    expect(ruleBlock(CSS, '.hero {')).toMatch(/padding:\s*var\(--sp-2\)/);   // W2d r-letter: the calm top
  });
  it('none of the four reading views draws one', () => {
    for (const f of ['LetterView.jsx', 'WtlbEntryView.jsx', 'BibleChapterView.jsx', 'ChapterView.jsx']) {
      const src = readFileSync(resolve(here, '..', 'ui', 'screens', f), 'utf8');
      expect(src, f).not.toMatch(/hero-bg/);
      expect(src, f).toMatch(/className="hero"/);
    }
  });
});

/* THE REDESIGN WALK'S LARGE-TYPE FIXES (2026-09-25). An Opus walk of the night's screens at 180 %
   on 360 px found: Progress's "12 of 89 reached" running 66 px off the screen (the page scrolled
   sideways), its chart heading doing the same, header counts dropping under a title's start, a
   notebook's title cut to "Study o…", Settings leaving its words a 100 px column, and the index
   lists' top line sitting 1rem above row 1 and wider than the rows. */
describe('app.css — the redesign walk\'s large-type fixes hold', () => {
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const block = (sel) => {
    const m = new RegExp('(?:^|\\n)\\s*' + sel.replace(/[.()]/g, (c) => '\\' + c) + ' \\{([^}]*)\\}').exec(bare);
    return m ? m[1] : '';
  };
  it('Progress headings wrap, their figures to the right', () => {
    expect(block('.prg-days-head')).toMatch(/flex-wrap:\s*wrap/);
  });
  it('a wrapped header count stays at the right', () => {
    expect(block('.study-head-count')).toMatch(/margin-left:\s*auto/);
  });
  it('Settings keeps its icon, chevron and gaps in px', () => {
    expect(ruleBlock(CSS, '.settings-group-chevron {')).toMatch(/width:\s*24px/);
    expect(ruleBlock(CSS, '.settings-group-head {')).toMatch(/gap:\s*12px/);
  });
});

/* r-sel (the UI pass, mock v2 readers): the selection is one bottom sheet docked at the foot, its six
   actions worded tiles in the UI face over surface-2, a pair row under them, solid in both themes. */
describe('app.css — the selection sheet (r-sel)', () => {
  it('docks at the foot on the sheet surface, never placed against the words', () => {
    const sheet = ruleBlock(CSS, '.rd-sheet {');
    expect(sheet).toMatch(/position:\s*fixed/);
    expect(sheet).toMatch(/bottom:\s*0/);
    expect(sheet).toMatch(/background:\s*var\(--surface-1\)/);
  });
  it('words its actions in tiles: UI face, sentence case, a gold icon', () => {
    const tile = ruleBlock(CSS, '.rd-tile, .rd-pair-btn, .sel-link-choice-btn {');
    expect(tile).toMatch(/font-family:\s*var\(--font-ui\)/);
    expect(tile).toMatch(/background:\s*var\(--surface-2\)/);
    expect(ruleBlock(CSS, '.rd-tile svg, .rd-pair-btn svg {')).toMatch(/color:\s*var\(--accent\)/);
  });
  it('Listen from here and the pair row take a full finger', () => {
    expect(ruleBlock(CSS, '\n    .rd-pair-btn, .sel-link-choice-btn {')).toMatch(/min-height:\s*var\(--tap\)/);
  });
});

/* THE NOTEBOOKS ARE ROWS: since the UI pass (W2) they are the shared ListRow in a ListGroup (UiParts), so the
   old .nb-card rules are gone; no eyebrow and no dashed box can come back. */
describe('app.css — the Notebooks tab is rows', () => {
  it('no notebook card, eyebrow or dashed box is left', () => {
    expect(CSS).not.toMatch(/\.nb-card/);
  });
});

/* THE INDEX LISTS ARE THE KIT'S ROWS (vot-ui, 2026-11-15). A volume's letters, a book's chapters and a genre's books
   are ListRow in a ListGroup (UiParts); the old card and hairline rules (.chapter-card*, .vol-index*) are gone. */
describe('app.css — the index lists are the kit rows', () => {
  it('no chapter card, index header or read check is left', () => {
    expect(CSS).not.toMatch(/\.chapter-card|\.vol-index|\.read-check|\.idx-note-/);
  });
});

/* PROGRESS IS SECTIONS OF ROWS (redesign, 2026-09-25, Codex mockup r5 take 1). Up to eight
   gold-outlined stat boxes and boxed cards became one summary sentence and label / value rows on
   hairlines; its 10 and 11 px labels grew to 12 or more. */
describe('app.css — Progress is sections of rows, not boxes', () => {
  it('has no stat-box rules left', () => {
    expect(CSS).not.toMatch(/\.prg-hero|\.prg-stat|\.prg-listen-hero/);
  });
  it('sets its rows in cards, split by hairlines (mock v2 l-prog)', () => {
    expect(ruleBlock(CSS, '.prg-row + .prg-row::before, .prg-row + .ui-row::before {')).toMatch(/background:\s*var\(--hairline\)/);
  });
  it('keeps every Progress type size at 12 px or more', () => {
    const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    const re = /([^{}]*\.prg-[^{}]*)\{([^{}]*)\}/g;
    const small = [];
    let m;
    while ((m = re.exec(bare))) {
      const fs = /font-size:\s*var\(--fs-(\d+)\)/.exec(m[2]);
      if (fs && Number(fs[1]) < 12) small.push(m[1].trim());
    }
    expect(small).toEqual([]);
  });
});

/* (The old Library list's rules, .library-grid / .library-tile*, were removed with the UI pass (W1, 2026-11-11);
   LibraryScreen draws the shared .root-* rows, pinned by their own tests.) */

/* REM-SCALED CHROME MUST NOT SCALE PAST THE SCREEN (design-perf, launch-day live
   read 2026-09-05, measured through the real slider with --font-scale asserted
   at each site). At Text Size 1.8 on a 360x800 phone: the "New here?" strip was
   350 px, 44 % of the screen, its buttons wrapping to three lines (218 px, 27 %
   at 1); the letter hero was 615 px, 77 %, from 5.5rem/4rem padding that grew
   to 158/115 px (294 px, 37 % at 1); and at 1 the Listen pill's hit band was
   its 25 px paint. Three caps, one rule: the strip's type and height, the
   hero's padding, and a 44 px hit band on the pill with the paint unchanged. */
describe('app.css — large-type caps on rem-scaled chrome', () => {
  it('the "New here?" strip\'s type stops growing, and its height is its words (no cap of its own)', () => {
    // The strip's own rule, not the `.tour-card, .tour-prompt` block it shares with the tour card.
    // Until 2026-09-12 this pinned `max-height: 33vh` here. Journey F1.1 measured what that cap
    // did: the strip scrolled INSIDE itself with no scrollbar on touch and "Don't show this again"
    // sat off the frame — on every landscape phone at any text size (194 px of words in a 117 px
    // box at 800x360) and on a portrait phone at Text Size 3 (298 in 262). The type caps below are
    // what bound the words now; the Home scroller reserves the strip's measured height; and
    // tools/e2e-tour.mjs (stripGeometry) pins the geometry that a rule's presence cannot. What a
    // cap-free strip costs is measured there too: 274 / 290 / 356 px of 800 at Text Size 1 / 1.8 / 3.
    // MERGE2b: the strip is an inline card in the page's flow (W1), so it has no float rule and no height cap.
    expect(ruleBlock(CSS, '\n      .tour-prompt {'), 'no floating strip rule').toBeFalsy();
    // Each selector's OWN rule (the title and text also appear in comma lists shared with the tour
    // card, which keep growing: the card is the only way out of the tour and must stay readable).
    const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const sel of ['\\.tour-inline \\.tour-prompt-text', '\\.tour-inline \\.tour-prompt-title']) {
      expect(bare, sel).toMatch(new RegExp('[\\n\\r]\\s*' + sel + ' \\{[^}]*font-size:\\s*var\\(--ts-'));
    }
    // The strip's button: its own rule's size is the later px cap; the base var(--ts-value) under it was dead CSS,
    // removed by tools/css-dead-base.py (vot-ui 11-15).
    expect(bare, '.tour-inline .tour-btn').toMatch(/[\n\r]\s*\.tour-inline \.tour-btn \{[^}]*font-size:\s*min\(var\(--fs-14\),\s*18px\)/);
  });
  /* THE TOUR CARD'S OWN LINES (the Tour Reviewer, 2026-09-13, five measured defects on 5fc80c69): the
     card's type had no caps (the strip's were added 09-12), so at Text Size 3 on a 360x800 phone the
     Listen card showed 4 of its 15 lines; its button row had no wrap and no font cap, so Next sat 13 px
     past the card at 1.8 on a 360 and at 3 the welcome card could not be started; in landscape the
     card kept its 520 px width over 800 and cut the promise; and the never-link grew to 48 px. Rules
     as text here — tools/e2e-tour.mjs measures the geometry these cannot (every button's box inside
     the card and the frame, at 1.8 and 3, portrait and landscape). */
  it('the tour card\'s eyebrow, title, text, tip, buttons and never-link stop growing at a px ceiling', () => {
    const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    const capped = (sel, token) => new RegExp('[\\n\\r]\\s*' + sel + '[^{]*\\{[^}]*font-size:\\s*min\\(var\\(--' + token + '\\),\\s*\\d+px\\)');
    expect(bare).toMatch(capped('\\.tour-eyebrow', 'fs-11'));
    expect(bare).toMatch(capped('\\.tour-title', 'fs-20'));
    expect(bare).toMatch(capped('\\.tour-text', 'fs-18'));
    expect(bare).toMatch(capped('\\.tour-tip', 'fs-16'));
    expect(bare).toMatch(capped('\\.tour-card \\.tour-btn', 'fs-14'));
    expect(bare).toMatch(capped('\\.tour-never', 'fs-16'));
    // CONTROL: the matcher sees a cap that is there and not one that is not.
    expect(bare).toMatch(capped('\\.tour-inline \\.tour-btn', 'fs-14'));
    expect(bare).not.toMatch(capped('\\.tour-wait', 'fs-16'));
  });
  it('the tour card\'s button row wraps between whole buttons, and the card takes the width a short frame has', () => {
    const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    const row = ruleBlock(bare, '\n      .tour-card .tour-row {');
    const btn = ruleBlock(bare, '\n      .tour-card .tour-btn {');
    expect(row, 'a .tour-card .tour-row rule of its own').toBeTruthy();
    expect(btn, 'a .tour-card .tour-btn rule of its own').toBeTruthy();
    expect(row).toMatch(/flex-wrap:\s*wrap/);
    expect(btn).toMatch(/white-space:\s*nowrap/);
    const short = bare.match(/@media \(max-height: 480px\) \{\s*\.tour-card \{([^}]*)\}/);
    expect(short, 'a max-height: 480px rule for .tour-card').toBeTruthy();
    expect(short[1]).toMatch(/max-width:\s*calc\(100vw - 24px\)/);
    /* And the card is COMPACT there (measured 2026-09-13, 800x360 at Text Size 1): the width alone left
       every docked card at its 160 px floor with lines hidden, because ~110 of those px are chrome —
       paddings, the eyebrow's own line, margins, the row. The eyebrow shares the title's line, the
       gaps halve, the buttons keep 44 px. The media block is read whole, braces counted. */
    const at = bare.indexOf('@media (max-height: 480px) {');
    let depth = 0, end = at;
    for (let i = at; i < bare.length; i++) { if (bare[i] === '{') depth++; else if (bare[i] === '}') { depth--; if (depth === 0) { end = i; break; } } }
    const block = bare.slice(at, end);
    expect(block).toMatch(/\.tour-card \.tour-eyebrow \{[^}]*display:\s*inline\b/);
    expect(block).toMatch(/\.tour-card \.tour-title \{[^}]*display:\s*inline\b/);
    expect(block).toMatch(/\.tour-card \.tour-btn \{[^}]*min-height:\s*44px/);
    expect(block).not.toMatch(/\.tour-prompt/);                       // the strip keeps its own shape
  });
  /* THE PLAYER BAR'S CHROME IS PINNED IN PX (measured 2026-09-13, probe-bar3x.mjs: at Text Size 3 on a
     320x640 phone the bar's 0.5rem gap read 24 px and its 0.6rem side padding 28.8, so 44 + 40 + 40 + 40
     of buttons, four gaps and two paddings came to 318 of the bar's 304 px and `.audio-bar-main` — the
     title, the summary button the tour's player stop rings, the seek — measured 0 px wide). Type scales;
     chrome is pinned, as the rest of the app's chrome has been since the Text Size control (06-03). */
  it('the player bar\'s gap and padding grow with Text Size only up to a px ceiling', () => {
    const bar = ruleBlock(CSS, '\n      .audio-bar {');
    expect(bar, 'the .audio-bar rule').toBeTruthy();
    expect(bar).toMatch(/gap:\s*min\(0\.5rem,\s*\d+px\)/);
    expect(bar).toMatch(/padding:\s*min\(0\.5rem,\s*\d+px\)\s+min\(0\.6rem,\s*\d+px\)/);
    // CONTROL: the matcher sees a bare rem that is there.
    expect(bar).not.toMatch(/gap:\s*0\.5rem;/);
  });
  it('the hero pads in rem up to a px ceiling, never past it', () => {
    const hero = ruleBlock(CSS, '.hero {');
    // Sides too (2026-09-22): 1.8rem, capped at the phone size (29 px, or 7vw
    // where that is wider) — 86 px a side at Text Size 3 left a 187 px title.
    // Top and bottom are fixed px since W2d (mock v2 r-letter), so Text Size cannot grow them at all.
    expect(hero).toMatch(/padding:\s*var\(--sp-2\)\s+min\(1\.8rem,\s*max\(var\(--gutter\),\s*\d+vw\)\)\s+\d+px/);
  });
  it('the reading column pads in rem up to the phone size, never past it', () => {
    const wrap = ruleBlock(CSS, '.page-wrapper {');
    // 24 px / 7vw wherever --tight is 8 px (every phone at 100 %); 8 px less on a narrow screen at large text (lw-ui-14b)
    expect(wrap).toMatch(/padding:\s*2rem\s+min\(1\.5rem,\s*max\(calc\(16px \+ var\(--tight\)\),\s*calc\(7vw - 8px \+ var\(--tight\)\)\)\)\s+6rem/);
  });
  it('the hero pill owns a 44 px hit band around its paint', () => {
    const pill = ruleBlock(CSS, '.hero-play-pill {');
    expect(pill).toMatch(/position:\s*relative/);
    const band = ruleBlock(CSS, '.hero-play-pill::after {');
    expect(band).toMatch(/content:\s*['"]{2}/);
    expect(band).toMatch(/position:\s*absolute/);
    // Centred on the paint and never narrower than 44 px: inset calc(50% - 22px) top and bottom.
    expect(band).toMatch(/calc\(50% - 22px\)/);
  });
});

/* THE NEXT CARD MUST STAY ON THE SCREEN AT LARGE TYPE (design-perf, launch-day
   live read part 2, 2026-09-05). `.bottom-nav` was `grid-template-columns: 1fr
   1fr`; `1fr` is minmax(auto, 1fr), so the Cinzel caps label's min-content
   pushed the tracks to 197 + 165 px in a 274 px row at Text Size 1.8 and the
   Next card ran 74 px past a 360 px screen behind overflow-x: hidden ("Next
   Lett"), on every letter and chapter. minmax(0, 1fr) lets the track shrink
   below its content and the label wraps instead. */
describe('app.css — bottom-nav cards fit the row at large type', () => {
  it('the two tracks can shrink below their content', () => {
    const nav = ruleBlock(CSS, '.bottom-nav {');
    expect(nav).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/);
  });
  it('the words inside a card wrap rather than running past it (label and title alike)', () => {
    // The card's own rule: `.pager-peek-boundary .bottom-nav-card {` sits earlier in the file.
    const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    const card = (bare.match(/[\n\r]\s*\.bottom-nav-card \{([^}]*)\}/) || [])[1] || '';
    expect(card).toMatch(/overflow-wrap:\s*(anywhere|break-word)/);
    expect(card).toMatch(/min-width:\s*0/);
    const label = ruleBlock(CSS, '.bottom-nav-label {');
    expect(label).toMatch(/overflow-wrap:\s*(anywhere|break-word)/);
  });
});

/* WS1 settings (2026-11-11): the Settings ⓘ button is gone (each row's plain line is always shown); its
   hit-area-is-not-paint test went with it. */

/* SELECTION IN A GOLD-ON-BLACK APP (design-perf, cut 6 read). Native text
   selection painted in Chrome's blue in the picker (a literal
   rgba(31,121,165)) and in whatever the engine chose everywhere else. One
   app-wide ::selection in the gold family, per theme; no blue literal left. */
describe('app.css — ::selection is gold in both themes, app-wide', () => {
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  it('one app-wide rule per theme, in the gold family', () => {
    // The dark gold is the calmer #d6b35f (214,179,95) since 2026-09-25; the selection tint follows it.
    expect(bare).toMatch(/\n\s*::selection\s*\{[^}]*rgba\(214,\s*179,\s*95,/);
    expect(bare).toMatch(/body\.light ::selection\s*\{[^}]*rgba\(122,\s*92,\s*16,/);
  });
  it('the picker no longer carries its own blue ::selection (the link-blue chips beside it are a different family and stay)', () => {
    const selectionBlocks = [...bare.matchAll(/[^{}]*::selection[^{]*\{([^}]*)\}/g)].map((m) => m[1]);
    expect(selectionBlocks.length).toBe(2);
    for (const b of selectionBlocks) expect(b).not.toMatch(/31,\s*121,\s*165|64,\s*153,\s*198/);
    expect(bare).not.toMatch(/\.picker-[a-z-]+ ::selection/);
  });
});

describe('app.css — .sr-only utility', () => {
  it('exists with the standard visually-hidden pattern', () => {
    const block = ruleBlock(CSS, '.sr-only');
    expect(block).not.toBeNull();
    expect(block).toContain('position: absolute');
    expect(block).toContain('width: 1px');
    expect(block).toContain('height: 1px');
    expect(block).toContain('overflow: hidden');
    expect(block).toContain('clip: rect(0, 0, 0, 0)');
    expect(block).toContain('white-space: nowrap');
  });
});

/* The My Web empty-state notice, on the frame a phone reader actually uses.
   ─────────────────────────────────────────────────────────────────────
   ScriptureWebScreen locks landscape on a coarse pointer, so the reader's
   frame is 800x360 CSS, not portrait — and .sw-narrow (clientWidth <= 560) is
   ABSENT there, so the wide control strip is in play. design-perf measured the
   panel at top: 42 % landing under .sw-controls, with the 44 px Dismiss button
   overlapping the strip by 44x40 and the zoom group by 16x34. The notice was
   drawn on top of the controls, so the buttons under it could not be pressed.

   jsdom computes no layout, so the rect gate is design-perf's (Dismiss
   intersects no control rect; every .sw-controls button's centre still
   resolves to itself while the notice is up). What is pinned HERE is the rule
   that produces it, and that the portrait placement it does not apply to is
   left alone. */
describe('app.css — the My Web notice clears the control strip', () => {
  const pct = (block, prop) => {
    const m = new RegExp(prop + '\\s*:\\s*([^;]+);').exec(block || '');
    if (!m) return null;
    const p = /(\d+(?:\.\d+)?)\s*%/.exec(m[1]);
    return p ? parseFloat(p[1]) : null;
  };

  it('the wide layout gives the notice its own vertical placement', () => {
    const wide = ruleBlock(CSS, '.sw-root:not(.sw-narrow) .sw-empty');
    expect(wide, 'no wide-layout rule for .sw-empty — the panel still sits at the base 42 % '
      + 'on the 360 px-tall landscape frame, under .sw-controls').toBeTruthy();
    expect(pct(wide, 'top'), 'the wide rule sets no top').not.toBeNull();
  });

  it('moves it DOWN, past the strip, rather than merely restating the base', () => {
    // Derived, not restated: a rule that repeats 42 % would satisfy the case
    // above and change nothing on the frame that is broken.
    const base = pct(ruleBlock(CSS, '.sw-empty'), 'top');
    const wide = pct(ruleBlock(CSS, '.sw-root:not(.sw-narrow) .sw-empty'), 'top');
    expect(base, 'the base .sw-empty top went missing').toBe(42);
    expect(wide).toBeGreaterThan(base);
    // 360 CSS px tall frame: the controls end at 117 and the panel is ~132 tall,
    // so its centre has to sit at 183 or lower for the top edge to clear them.
    expect((wide / 100) * 360, 'centre on the 360 px frame').toBeGreaterThanOrEqual(183);
  });

  it('the px floor clears the strip on the 320 px-tall landscape frame', () => {
    // The case above reads the PERCENTAGE, so it cannot see the floor at all --
    // and the floor is what decides on a short frame. 568x320 is iPhone SE /
    // iPhone 8 landscape, EIGHT px above the .sw-narrow breakpoint
    // (clientWidth <= 560), so this wide rule fires; at 320 tall the 58 % is
    // 185.6 and the floor wins. At 190px the Verifier measured the Dismiss
    // button's top edge at 116 against .sw-controls running to 117 -- a 44x1
    // overlap on a shipping device. centre - half the ~132 px panel - the close
    // button's own -8px offset must clear 117, so the floor has to be >= 191.
    const CONTROLS_BOTTOM = 117;   // .sw-controls, measured on the locked frame
    const HALF_PANEL = 66;         // ~132 px tall, translate(-50%, -50%)
    const CLOSE_OFFSET = 8;        // .sw-empty-close { top: -8px }
    const wide = ruleBlock(CSS, '.sw-root:not(.sw-narrow) .sw-empty');
    const floor = /max\([^)]*?(\d+(?:\.\d+)?)px\s*\)/.exec(wide || '');
    expect(floor, 'the wide rule has no px floor -- 58 % alone is 185.6 on a 320 px '
      + 'frame and the notice slides back under the strip').toBeTruthy();
    expect(parseFloat(floor[1]) - HALF_PANEL - CLOSE_OFFSET,
      'the Dismiss button still overlaps .sw-controls on the 320 px frame')
      .toBeGreaterThanOrEqual(CONTROLS_BOTTOM);
  });

  it('leaves the portrait placement alone', () => {
    // design-perf re-measured every portrait row as green at 42 %. This fix is
    // the wide layout's, and a fix that moved both would be changing a frame
    // that was already right.
    expect(pct(ruleBlock(CSS, '.sw-empty'), 'top')).toBe(42);
  });

  it('the Dismiss control is still the 44 px target, wherever the panel sits', () => {
    // The control that says the placement fix did not quietly resize it.
    const close = ruleBlock(CSS, '.sw-empty-close');
    expect(close).toContain('width: 44px');
    expect(close).toContain('height: 44px');
  });
});

/* ── sw-chrome-fit (design-perf, 2026-09-10) ──────────────────────────────
   Corbin's Pixel, one minute after the trim went live: the right-anchored pill
   cluster, the CC-BY credit and the hide-all button cut off by the glass in the
   CSS-rotated landscape. `.sw-root.sw-rotated { width: 100vh }` sizes the
   rotated root's long side from the LARGE viewport on mobile Chrome (URL bar
   hidden), taller than the visible one while the bar shows. Headless Chrome
   has no browser controls, so the cut cannot be produced by a walk here
   (tools/e2e-sw-chrome.mjs says why); what is pinned is the LAW: the dynamic
   unit sizes the root, with the old unit on the line before it as the
   fallback for engines without it. */
describe('app.css — the rotated Scripture Web root is sized by the dynamic viewport', () => {
  const block = () => ruleBlock(CSS, '.sw-root.sw-rotated');
  it('the long side is 100dvh, declared after a 100vh fallback', () => {
    const b = block();
    expect(b, 'no .sw-root.sw-rotated rule').toBeTruthy();
    const widths = [...b.matchAll(/width\s*:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(widths, 'the rotated root has no 100dvh width; the URL bar cuts the cluster off the glass').toContain('100dvh');
    expect(widths.indexOf('100vh'), 'the 100vh fallback must come BEFORE 100dvh or it overrides it').toBeLessThan(widths.indexOf('100dvh'));
  });
  it('the short side is 100dvw, declared after a 100vw fallback', () => {
    const heights = [...block().matchAll(/height\s*:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(heights).toContain('100dvw');
    expect(heights.indexOf('100vw')).toBeLessThan(heights.indexOf('100dvw'));
  });
});

describe('app.css — one pill grammar in the Scripture Web strip', () => {
  it('the density select paints like every other pill, not a solid box', () => {
    // The phone showed FAMOUS in solid --bg3 beside see-through pills. One
    // resting fill for .sw-btn, .sw-seg and .sw-select; the active fill is
    // .is-on's alone.
    const btn = /background\s*:\s*([^;]+);/.exec(ruleBlock(CSS, '.sw-btn {') || '');
    const sel = /background\s*:\s*([^;]+);/.exec(ruleBlock(CSS, '.sw-select {') || '');
    const seg = /background\s*:\s*([^;]+);/.exec(ruleBlock(CSS, '.sw-seg {') || '');
    expect(btn && sel && seg, 'a pill rule has no background').toBeTruthy();
    expect(sel[1].trim()).toBe(btn[1].trim());
    expect(seg[1].trim()).toBe(btn[1].trim());
  });

  it('the seg\'s un-selected option is inked like every other resting pill', () => {
    // The Verifier's phone-pixel pass on sw-chrome-fit: the "Which web" seg's
    // resting option was --cream-muted (204,196,180) while its siblings are
    // --cream-dim; under the worst ground (the canvas's own cream labels panning
    // under the 50 % scrim, ground ~121,118,114) that is 2.58:1, below the 3:1
    // label bar, where --cream-dim reads 3.83:1. One resting ink for the strip;
    // the selected option keeps --gold-bright on --gold-faint.
    const btn = /(?:^|\s)color\s*:\s*([^;]+);/.exec(ruleBlock(CSS, '.sw-btn {') || '');
    const opt = /(?:^|\s)color\s*:\s*([^;]+);/.exec(ruleBlock(CSS, '.sw-seg-btn {') || '');
    expect(btn && opt, 'a pill rule has no color').toBeTruthy();
    expect(opt[1].trim()).toBe(btn[1].trim());
  });
});

/* The live Answers walk (2026-09-24, 360 px, both themes) measured two targets under a finger:
   the A–Z jump letters (36.8 x 44 px) and ExpandableVerse's "Read more" (98 x 12 px), which sits in
   a footnote card whose own tap scrolls away to the bubble. */
describe('app.css — the Answers A–Z letters and the footnote "Read more" are full-finger targets', () => {
  // The AOGCG redesign (2026-10-20): the letters live in the sticky strip (.ans-az-key) at the kit's 48 x 48.
  it('each A–Z jump letter is at least 48 x 48 px', () => {
    const block = ruleBlock(CSS, '.ans-az-key{');
    expect(block).toMatch(/min-width:\s*max\(48px,/);
    expect(block).toMatch(/(^|;)height:\s*48px/);
  });

  it('"Read more" keeps its 12 px label and gains a 44 px-tall halo (12 + 16 + 16)', () => {
    const toggle = ruleBlock(CSS, '.footnote-verse-toggle {');
    expect(toggle).toMatch(/font-size:\s*var\(--fs-12\)/);
    expect(toggle).toMatch(/line-height:\s*1;/);
    expect(toggle).toMatch(/position:\s*relative/);
    const halo = ruleBlock(CSS, '.footnote-verse-toggle::before {');
    expect(halo).toMatch(/content:\s*''/);
    expect(halo).toMatch(/inset:\s*-16px -4px/);
  });

  it('ExpandableVerse wears that class rather than an inline style the halo cannot reach', () => {
    const src = readFileSync(resolve(SRC_ROOT, 'ui', 'components', 'ExpandableVerse.jsx'), 'utf8');
    expect(src).toContain('className="footnote-verse-toggle"');
    expect(src).not.toMatch(/style=\{\{\s*display:\s*"inline-block"/);
  });
});

/* The compact top bar (the redesign, 2026-09-25; ui/components/MoreMenu.jsx): the three icons it
   moves into the ⋯ menu leave the bar only under body.compact-topbar, matched the way the per-icon
   toggles match them, and the menu's rows keep a full finger. */
describe('app.css — the compact top bar and its ⋯ menu', () => {
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  it('the reader bar hides exactly Settings, History and the theme switch, with no switch left to undo it (W2d)', () => {
    expect(bare).toMatch(/\.top-nav :is\(\.settings-gear-btn, \.nav-search-btn\[title="History"\], \.nav-theme-btn\) \{\s*display:\s*none;\s*\}/);
    expect(bare).not.toMatch(/compact-topbar|history-in-nav|no-theme-nav|no-gear/);
  });
  it('the ⋯ button and every menu row are at least 44 px', () => {
    expect(ruleBlock(CSS, '.nav-more-btn {')).toMatch(/min-width:\s*44px;[^}]*min-height:\s*44px/);
    // pinned with the other bar icons: a rem padding grew the bar with Text Size, under the fixed --dock-nav-bottom
    expect(bare).toMatch(/\.nav-theme-btn, \.nav-search-btn, \.nav-more-btn, \.settings-gear-btn \{\s*padding:\s*8px;\s*\}/);
    expect(ruleBlock(CSS, '.more-menu-item {')).toMatch(/min-height:\s*48px/);
    expect(ruleBlock(CSS, '.more-menu-row {')).toMatch(/min-height:\s*52px/);
    // 48 x 48 since L3 (zones, 2026-10-05; tools/e2e-phone-fit.mjs T1): A−/A+ measured 46 x 40.
    expect(ruleBlock(CSS, '.more-menu-seg button, .more-menu-step button {')).toMatch(/min-width:\s*48px;\s*min-height:\s*48px/);
  });
});

/* The label pass (the redesign, 2026-09-25): the most visible letter-spaced capital labels sit at
   the 12 px step or more, with their tracking capped at 0.18em. */
describe('app.css — labels in spaced capitals are 12 px or more', () => {
  const LABELS = [
    '.select-sheet-eyebrow',
    '.footnote-list-header', '.settings-section-label',
    '.srch-section-label', '.srch-group-header', '.ans-label',
    '.section-heading',
    // Label pass 2 (2026-09-25): the personal-study screens, the index lists, and the back and Listen pills.
    '.back-hint-pill', '.note-row-date', '.note-row-nb',
    '.coverage-badge', '.coverage-badge-detail',
    '.hero-play-pill',
    // The kit's eyebrow (contents-page heroes, the Next card; replaced .vol-index-eyebrow and .chapter-card-label).
    '.root-eyebrow',
  ];
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const blocksOf = (sel) => {
    const out = [];
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    while ((m = re.exec(bare))) if (m[1].trim().split(/\s+/).join(' ') === sel) out.push(m[2]);
    return out;
  };
  // A kit role token (--ts-label, --track-label) is read through to its value, so a label sized by role is checked too.
  const token = (name) => { const m = new RegExp('--' + name + ':\\s*([^;]+);').exec(bare); return m ? m[1].replace(/\/\*.*$/, '').trim() : null; };
  const through = (v) => { let m; while (v && (m = /^var\(--((?:ts|track)-[\w-]+)\)$/.exec(v.trim()))) v = token(m[1]); return v; };
  it.each(LABELS)('%s', (sel) => {
    const blocks = blocksOf(sel);
    expect(blocks.length, 'rule present').toBeGreaterThan(0);
    for (const b of blocks) {
      const fsv = through((/font-size:\s*([^;]+)/.exec(b) || [])[1]);
      const fs = /^var\(--fs-(\d+)\)$/.exec((fsv || '').trim());
      if (fs) expect(Number(fs[1])).toBeGreaterThanOrEqual(12);
      const ls = /^([\d.]+)em$/.exec((through((/letter-spacing:\s*([^;]+)/.exec(b) || [])[1]) || '').trim());
      if (ls) expect(Number(ls[1])).toBeLessThanOrEqual(0.18);
    }
  });
  it('.root-eyebrow resolves to 12 px or more and .09em', () => {
    const b = blocksOf('.root-eyebrow')[0];
    expect(through(/font-size:\s*([^;]+)/.exec(b)[1])).toBe('var(--fs-12)');
    expect(through(/letter-spacing:\s*([^;]+)/.exec(b)[1])).toBe('0.09em');
  });
  // Below 334 px, 3.6vw alone fell under the 12 px floor for spaced capitals (the Browse review, 10-22).
  // The floor is the FIXED 12 px (--fsc-12): --fs-12 follows Text Size, so at Text Size 3 it made every
  // label 36 px (the Topic stage's f07-ts3 capture; the design caps it at 3.6vw, 12.96 px at 360).
  it('the Answers label (Cinzel, .14em) never drops under 12 px nor grows with Text Size: clamp(--fsc-12, 3.6vw, --fs-13)', () => {
    const block = ruleBlock(CSS, '.ans-label{');
    expect(block).toMatch(/font-size:\s*clamp\(var\(--fsc-12\),\s*3\.6vw,\s*var\(--fs-13\)\)/);
    expect(block).toMatch(/letter-spacing:\s*\.14em/);
  });
  it('the letter hero eyebrow never drops under 12 px on a phone', () => {
    expect(ruleBlock(CSS, '.hero-eyebrow {')).toMatch(/font-size:\s*var\(--ts-meta\)/);   // 13 px, sentence case since W2d
  });
});

/* cz1 (zones, 2026-10-05): one bottom dock owns where every floating control sits. Eleven pairwise lifts
   (+58/+72/+130/7.5rem) each kept ONE pair apart and everything else collided (hub overlay audit). These pin
   the stack's expressions; tools/e2e-dock-geometry.mjs measures every co-visible combination. */
describe('bottom dock stack (cz1)', () => {
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const ws = (s) => s.replace(/\s+/g, ' ');
  const decl = (sel, prop) => {
    const b = ruleBlock(CSS, sel);
    const m = b && new RegExp('(?:^|;|\\s)' + prop + ':\\s*([^;]+)').exec(b);
    return m ? ws(m[1].trim()) : null;
  };
  it('the rows live on :root, and body states fill them', () => {
    expect(decl(':root {\n        --dock-sys', '--dock-sys')).toBe('max(env(safe-area-inset-bottom, 0px), var(--inset-bottom, 0px))');
    expect(bare).toMatch(/--dock-floor:\s*max\(1\.4rem, calc\(var\(--dock-sys\) \+ 0\.4rem\)\)/);
    expect(decl('body.audio-bar-open {', '--dock-player')).toBe('var(--audio-bar-h, 65px)');   // the bar's measured height (AudioPlayerBar)
    expect(decl('body.autoscroll-on {', '--dock-transport')).toBe('60px');
    expect(decl('body:has(.jrn-fab) {', '--dock-context')).toBe('72px');
  });
  it('each control stands on the rows under it', () => {
    expect(decl('\n    .ascroll-pill {', 'bottom')).toBe('calc(var(--dock-floor) + var(--dock-player))');
    expect(decl('\n    .find-pill {', 'bottom')).toBe('calc(var(--dock-floor) + var(--dock-player) + var(--dock-transport))');
    expect(decl('.vot-toast {', 'bottom')).toBe('var(--dock-toast-bottom)');
    expect(decl('.vot-toast {', 'top')).toBe('var(--dock-toast-top)');
    // MERGE2b: the tour offer is an inline card in the Read tab, never on the dock (no --dock-tour row).
    expect(bare).not.toMatch(/--dock-tour/);
  });
  it('the pairwise lifts are gone', () => {
    expect(bare).not.toMatch(/body\.audio-bar-open \.ascroll-pill/);
    expect(bare).not.toMatch(/\.find-pill \{ bottom: calc\(max\(1\.4rem/);
    expect(bare).not.toMatch(/\+ (58|72|130)px\)/);
  });
  it('a full-screen Garden image hides the player and the whole dock (cz5)', () => {
    expect(decl('body:has(.garden-fullscreen, .sw-root, .sw-fallback) :is(.audio-bar, .ascroll-pill, .find-pill) {', 'display')).toBe('none');
    expect(decl('body:has(.garden-fullscreen, .sw-root, .sw-fallback) {', '--dock-player')).toBe('0px');
  });
  /* Corbin 2026-10-22 23:4x: "media player should not be present on certain screen like scripture web". The web is
     a full-screen view like the Garden: the same rule hides the bar over it (and over its load-error panel, the
     screen's root when WebGL fails). Entering either also pauses the audio (useNoAudioHere, 23:5x). */
  it('the Scripture Web hides the player and the whole dock, as the Garden does', () => {
    const rule = bare.match(/body:has\(([^)]*)\) :is\(\.audio-bar, \.ascroll-pill, \.find-pill\)\s*\{\s*display:\s*none/);
    expect(rule && rule[1].split(',').map((s) => s.trim())).toEqual(['.garden-fullscreen', '.sw-root', '.sw-fallback']);
    expect(decl('body:has(.garden-fullscreen, .sw-root, .sw-fallback) {', '--dock-transport')).toBe('0px');
  });
  it('every dock surface is opaque, and the reading text scrolls clear of the stack (cz7)', () => {
    expect(decl('\n    .find-pill {', 'background')).toBe('var(--bg)'); // r-find (W2h): the find row is the page's own ground
    for (const sel of ['\n    .ascroll-pill {']) {
      expect(decl(sel, 'background'), sel).toBe('var(--surface-1)'); // vot-ui 1e: the kit's opaque float surface (was --bg3)
    }
    expect(decl('.vot-toast {', 'background')).toBe('var(--surface-3)'); // MERGE2: the notice pill, an opaque surface
    expect(bare).not.toMatch(/\.ascroll-pill\.is-dim\s*\{\s*opacity/);
    expect(decl('body:is(.audio-bar-open, .autoscroll-on, :has(.jrn-fab, .find-pill)) .screen-scroll {', 'padding-bottom'))
      .toBe('calc(var(--dock-floor) + var(--dock-player) + var(--dock-transport) + var(--dock-find) + var(--dock-context) + 8px)');
  });
  /* lw-check-12: a storage-full toast rose in the bottom lane over an open sheet's Discard / Save (voice-note review).
     While a bottom sheet is open the toast takes the top lane, over the dimmed page; full-screen layers keep the bottom
     lane, and the tour and selection-bar lanes (written after this rule) still win. */
  it('a toast waits above an open sheet, never over its action row', () => {
    const sel = 'body:has(:where([aria-modal="true"]:not(.tabs-overview-layer, .picker-screen, .plan-daydone))) {';
    expect(decl(sel, '--dock-toast-bottom')).toBe('auto');
    expect(decl(sel, '--dock-toast-top')).toBe('calc(var(--inset-top, 0px) + 8px)');
    const at = bare.indexOf(sel);
    expect(at).toBeGreaterThan(bare.indexOf('--dock-toast-bottom: var(--dock-message)'));
    expect(at).toBeLessThan(bare.indexOf('body.tour-open { --dock-toast-bottom'));
    expect(at).toBeLessThan(bare.indexOf('body:has(.sel-toolbar) { --dock-toast-bottom'));
  });
  it('the root-exit toast and the journal FAB ride the same stack', () => {
    const exit = readFileSync(join(SRC_ROOT, 'utils', 'root-exit-toast.js'), 'utf8');
    expect(exit).toContain("'bottom:var(--dock-toast-bottom, calc(env(safe-area-inset-bottom, 0px) + 2rem))'");
    expect(exit).toContain("'top:var(--dock-toast-top, auto)'");
    const jrn = readFileSync(join(SRC_ROOT, 'styles', 'journal-styles.js'), 'utf8');
    expect(jrn).toContain('.jrn-fab { position: fixed; bottom: calc(16px + max(var(--dock-tabbar, 0px), var(--dock-sys, env(safe-area-inset-bottom, 0px))) + var(--dock-player, 0px));');
    expect(jrn).not.toContain('body.audio-bar-open .jrn-fab');
  });
});

/* search200 B3 gave the search box role="combobox" (the ARIA 1.2 pattern), and the app-wide ring for a custom
   combobox ([role="combobox"]:focus-visible) drew a second gold frame round it, a look it never had. The box
   keeps its own focus look, the border that brightens (no visible redesign in that round). */
describe('app.css — the search box keeps its own focus look', () => {
  // The box keeps its 6px corners under the app's one focus ring (search200 audit 201 replaced B3's outline:none,
  // which left only a faint border change; app-css.focus-ring.test.js holds the ring).
  // WA3: the box is a pill now, so the ring follows the pill's corners (var(--r-pill)), not 4px ones.
  it('the combobox ring does not frame the search input with 4px corners', () => {
    expect(ruleBlock(CSS, '.search-input:focus-visible {')).toMatch(/outline:\s*2px solid var\(--gold\);[^}]*border-radius:\s*var\(--r-pill\)/);
    expect(CSS.indexOf('.search-input:focus-visible {'), 'after the app-wide ring, so it wins').toBeGreaterThan(CSS.indexOf('[role="combobox"]:focus-visible { outline: 2px'));
  });
});

/* Corbin's phone, 2026-10-21: a Format B poem read "Behold,My namealone stands throughout". The spaces were in the
   DOM (whitespace-only text nodes between <em> and <strong>), but .letter-poetry was display:table, and Chromium and
   the Android WebView give no layout box to a whitespace-only text child of a table, flex or grid box, so each space
   drew 0 px wide. A box whose direct children are a paragraph's inline runs must stay a block. */
describe('app.css — a box that holds a paragraph\'s inline runs never drops the spaces between them', () => {
  const INLINE_TEXT_HOSTS = ['.letter-poetry'];
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: m[1].split(',').map((s) => s.trim()), body: m[2] }));
  for (const host of INLINE_TEXT_HOSTS) {
    it(host + ' is never a table, flex or grid box', () => {
      const own = rules.filter((r) => r.selectors.some((s) => s === host || s.endsWith(' ' + host) || s.endsWith('>' + host)));
      expect(own.length, 'a rule styles ' + host).toBeGreaterThan(0);
      for (const r of own) expect(r.body, r.selectors.join(', ')).not.toMatch(/display\s*:\s*(inline-)?(table|flex|grid)\b/);
    });
  }
});
/* ── pf2 top bar under Chrome's toolbar (readalong, 2026-10-22) ────────────
   Corbin's S22, Chrome, 18:41: a letter opened from search showed only the
   lower half of the top bar, the rest under Chrome's toolbar. `body
   { min-height: 100vh }` is the LARGE viewport on mobile Chrome (toolbar
   hidden), so while the toolbar shows the document is taller than the glass
   (705 vs 649 px there) and has room to scroll. Every jump to a hit (search,
   Find next/prev, deep links, a returning Scripture Web, a focused field)
   is a scrollIntoView, which scrolls each scrollable ancestor, the document
   too: 35.7 px on the S22, and the fixed-height screen slid up with it. The
   body is sized by the dynamic viewport, so the document never outgrows the
   glass and has nothing to scroll; the 100vh line stays first as the
   fallback for engines without dvh. Headless Chrome has no toolbar, so the
   law is pinned here and the S22 measures the effect. */
describe('app.css — the document is never taller than the visible viewport', () => {
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const bodyBlocks = [...bare.matchAll(/(?:^|[}\s])body\s*\{([^}]*)\}/g)].map((m) => m[1]);
  it('body min-height is 100dvh, after a 100vh fallback', () => {
    const mins = bodyBlocks.flatMap((b) => [...b.matchAll(/min-height\s*:\s*([^;]+);/g)].map((m) => m[1].trim()));
    expect(mins, 'body is sized by 100vh alone: the document outgrows the glass under Chrome\'s toolbar and a jump scrolls the top bar off').toContain('100dvh');
    expect(mins.indexOf('100vh'), 'the 100vh fallback must come BEFORE 100dvh or it overrides it').toBeLessThan(mins.lastIndexOf('100dvh'));
    expect(mins[mins.length - 1]).toBe('100dvh');
  });
  it('no html/body/#root rule sizes the document by 100vh without a dvh line after it', () => {
    const roots = [...bare.matchAll(/(?:^|[}\s,])(html|body|#root)\s*\{([^}]*)\}/g)];
    for (const [, sel, block] of roots) {
      const decls = [...block.matchAll(/(?<![\w-])(min-height|height)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]);
      for (const prop of ['height', 'min-height']) {
        const vals = decls.filter(([p]) => p === prop).map(([, v]) => v);
        if (vals.some((v) => /\b100vh\b/.test(v))) expect(vals[vals.length - 1], `${sel} { ${prop} } ends on 100vh`).toMatch(/dvh/);
      }
    }
  });
});

/* s00.3: in a mobile browser 100vh is the viewport with the URL bar hidden, so
   a box sized by it runs under the bar while the bar shows: the tour card's
   Skip/Next and the Answers sheet's buttons went out of reach. Each sizes by
   100dvh, after its 100vh fallback line. */
describe('app.css — tour and Answers boxes are sized by the visible viewport (s00.3)', () => {
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks = [...bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => /\.(tour-card|tour-prompt|ans-sheet\.is-tall|ans-card|ans-rail)\b/.test(m[1]) && /100vh/.test(m[2]));
  // MERGE2b: 4, the floating tour strip's max-height went with the strip (the offer is an inline card).
  it('found the boxes', () => { expect(blocks.length).toBeGreaterThanOrEqual(4); });
  it('every 100vh line has a 100dvh line for the same property after it', () => {
    for (const [, sel, body] of blocks) {
      const decls = [...body.matchAll(/(?<![\w-])([a-z-]+)\s*:\s*([^;]+)/g)].map((m) => [m[1], m[2].trim()]);
      decls.forEach(([prop, val], i) => {
        if (!/100vh/.test(val)) return;
        const later = decls.slice(i + 1).find(([p, v]) => p === prop && v === val.replace(/100vh/g, '100dvh'));
        expect(later, sel.trim() + ' { ' + prop + ' } has no 100dvh line after its 100vh fallback').toBeTruthy();
      });
    }
  });
});

/* THE MINI PLAYER'S NAME WRAPS (hub, 2026-11-18). At 360 px the bar's title box is ~110 px, so a one-line
   title with an ellipsis read "Come, Love A..." with room in the bar for a second line. The name wraps at
   a word to two lines at every text size; only a name longer than two lines takes an ellipsis. */
describe('app.css — the mini player title wraps before it cuts', () => {
  it('wraps to two lines, never one line with an ellipsis', () => {
    const t = ruleBlock(CSS, '\n      .audio-bar-title {');
    expect(t).not.toMatch(/white-space:\s*nowrap/);
    expect(t).toMatch(/-webkit-line-clamp:\s*2/);
    expect(t).toMatch(/overflow-wrap:\s*break-word/);
  });
});

/* THE PLAN CARD'S TEXT HAS THE ROW AT LARGE TEXT (hub, 2026-11-18). At text 2.0 on 360 px the 92 px ring
   beside it left "Day 1 of 30 / 0 of 150 chapters read" a few words wide, one or two words a line. At large
   text the ring takes a row of its own above the words, and Today's head lets "5 min left" go under its eyebrow. */
describe('app.css — the plan card gives its words the row at large text', () => {
  it('the ring stacks above the text', () => {
    expect(ruleBlock(CSS, '.vot-large-text .plan-progress {')).toMatch(/flex-direction:\s*column/);
  });
  it("Today's head wraps", () => {
    expect(ruleBlock(CSS, '.vot-large-text .plan-today-head {')).toMatch(/flex-wrap:\s*wrap/);
  });
});

/* CATCH UP KEEPS ITS DATES (app map, 2026-11-18). The sheet's choice lines took the row kit's one-line ellipsis and
   lost the year ('still finishes Nov 12, …'); they wrap like the plan list's rows, and a fact between ' · ' moves
   to the next line whole (.plan-part), so 'finishes Nov 12, 2027' never breaks off its date. */
describe('app.css — Catch up lines wrap and keep each fact whole', () => {
  it('the choice lines wrap', () => {
    expect(CSS).toMatch(/:is\(\.plan-list, \.plan-choices\) :is\(\.root-row-title, \.root-row-sub\) \{ white-space: normal; \}/);
  });
  it('a fact is an inline-block no wider than the line', () => {
    const b = ruleBlock(CSS, '.plan-part {');
    expect(b).toMatch(/display:\s*inline-block/);
    expect(b).toMatch(/max-width:\s*100%/);
  });
});

/* MANAGE PLAN READS DOWN THE SHEET (app map, 2026-11-18). Length's label sat centred against a four-line stack and
   lined up with none of it, while Days had its label above; the foot's row wrapped Stop plan alone to the right. */
describe('app.css — Manage plan: labels over stacks, one grid at the foot', () => {
  it('a row of days or a row that always stacks puts its label above; a row whose note comes and goes does not', () => {
    expect(CSS).toMatch(/\.plan-opt:has\(\.plan-days, \.plan-chips \+ \.plan-opt-line, \.plan-own-only-text\) \{ flex-direction: column;/);
    expect(CSS).not.toMatch(/\.plan-opt:has\([^)]*\.plan-opt-note/);
  });
  it('the actions are a two-column grid, one column at large text, and Stop is not pushed right', () => {
    expect(ruleBlock(CSS, '\n    .plan-sheet-actions {')).toMatch(/grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
    expect(ruleBlock(CSS, '.vot-large-text .plan-sheet-actions {')).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    // intuit-fix C2: 'Start again from day 1' (#62) filled its half of the row edge to edge at 360 px; a narrower phone or a long label wraps inside the button
    expect(ruleBlock(CSS, '.plan-sheet-actions > .ui-btn {')).toMatch(/white-space:\s*normal/);
    expect(CSS).not.toMatch(/\.plan-stop-btn \{ margin-left: auto/);
    expect(CSS).not.toMatch(/\.plan-danger/);
  });
});

/* THE HANDLE ROW LETS TAPS THROUGH (vot-ui walk, 2026-11-18). The grabber's row is position: relative, so it paints
   over the head under it; POL4 raised Up next's Clear level with the title, and the row's empty, handler-less area
   covered Clear's top 23 px and its centre (a tap on the word grabbed nothing and cleared nothing). The row passes
   taps on; its grab and x keep theirs. */
describe('app.css — a sheet handle row never swallows a tap meant for the head', () => {
  it('the row is pointer-events: none and its buttons take taps', () => {
    expect(ruleBlock(CSS, '\n    .sheet-handle-row { position: relative;')).toMatch(/pointer-events:\s*none/);
    expect(ruleBlock(CSS, '.sheet-handle-row > * {')).toMatch(/pointer-events:\s*auto/);
  });
});

/* SONGS' PLAY ALL AND SHUFFLE STACK AT LARGE TEXT (vot-ui walk, 2026-11-18). A collection's or shelf's list
   (AudioSongsScreen) keeps .ui-btn-row's two 1fr columns, and at text 2.0 'Play all' + 'Shuffle' ran past the
   screen's right edge; Listen's own collection row already stacked (.listen-coll-actions). Both stack now. */
describe('app.css — the Songs list buttons stack at large text', () => {
  it('one column for both Listen rows', () => {
    expect(CSS).toMatch(/\.vot-large-text :is\(\.listen-coll-actions, \.songs-list-actions\) \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  });
});

/* A KEPT SONG'S NAME GETS THE ROW (vot-ui walk, 2026-11-18). On Kept on this phone each row carries Remove, the star
   and the menu, and at 360 they left the name a ~60 px column ('Honor / Me!', its line four lines tall). The name
   takes the row; Remove, star and menu sit together on the line under it, at the right. */
describe('app.css — a kept song row wraps its actions under the name', () => {
  it('the row wraps, the main part takes the line, Remove leads the actions to the right', () => {
    expect(ruleBlock(CSS, '.songs-row:has(> .song-keep-remove) {')).toMatch(/flex-wrap:\s*wrap/);
    expect(ruleBlock(CSS, '.songs-row:has(> .song-keep-remove) > .ui-row-main {')).toMatch(/flex:\s*1 1 100%/);
    expect(ruleBlock(CSS, '.songs-row > .song-keep-remove {')).toMatch(/margin-left:\s*auto/);
  });
});

/* A PLAN ROW'S LABEL SITS ON ITS FIRST CHIPS LINE (vot-ui walk, 2026-11-18). The preview's Start chips run to two lines at 360
   (Today, Tomorrow / Pick a day) and the label sat centred between them. The row tops its items, the label's line is a chip
   tall, and 13 px over keeps a one-line row where centring put it. Not at large text (label over choices) nor the stacking rows. */
describe('app.css — a plan row label sits on its first chips line', () => {
  const SEL = 'html:not(.vot-large-text) .plan-opt:has(> .plan-opt-body > .plan-chips:first-child):not(:has(.plan-days, .plan-chips + .plan-opt-line, .plan-own-only-text))';
  it('the chips row tops its items with 13 px over, the label a chip tall', () => {
    expect(ruleBlock(CSS, SEL + ' {')).toMatch(/align-items:\s*flex-start/);
    expect(ruleBlock(CSS, SEL + ' {')).toMatch(/padding-top:\s*13px/);
    expect(ruleBlock(CSS, SEL + ' > .plan-opt-label {')).toMatch(/line-height:\s*var\(--chip-h\)/);
  });
});

/* A SETTINGS GROUP'S PILL GOES UNDER ITS LINE AT LARGE TEXT (vot-ui walk, 2026-11-18). At Text 2.0 the home row "Your data"
   kept its Back up pill beside the title, and the title and "Last backup: never" broke a word per line. At large text the
   row is a grid: icon, words, chevron; the pill takes its own line under the words. */
describe('app.css — a settings group pill sits under its words at large text', () => {
  const SEL = '.vot-large-text .settings-group-head.ui-row:has(> .ws1-tag)';
  it('the row is a grid and the pill takes the second line of the words column', () => {
    expect(ruleBlock(CSS, SEL + ' {')).toMatch(/display:\s*grid/);
    expect(ruleBlock(CSS, SEL + ' > .ws1-tag {')).toMatch(/grid-row:\s*2/);
    expect(ruleBlock(CSS, SEL + ' > .ws1-tag {')).toMatch(/grid-column:\s*2/);
    expect(ruleBlock(CSS, SEL + ' > .ui-row-chev {')).toMatch(/grid-row:\s*1 \/ span 2/);
  });
});

/* THE PLAN'S NEXT BUTTON KEEPS ITS LABEL INSIDE (Corbin's phone, 2026-11-21: "Fix the text overflow in this screenshot").
   At a reading's end the plan card's gold button names the next reading: "Next · Volume One: Honor Not the Day of the
   Dead... →". A shared button is one line (white-space: nowrap) and centred, so a long letter title ran out of the
   button on both sides. The card's wide button wraps its label and grows instead. */
describe('app.css — the plan end card\'s button wraps a long reading name', () => {
  const SEL = '.plan-end > .ui-btn.is-wide {';
  it('the label wraps, centred, and the button grows with it', () => {
    const block = ruleBlock(CSS, SEL);
    expect(block).not.toBeNull();
    expect(block).toMatch(/white-space:\s*normal/);
    expect(block).toMatch(/text-align:\s*center/);
    expect(block).toMatch(/height:\s*auto/);
    expect(block).not.toMatch(/overflow:\s*hidden/);   // nothing of the name is cut
    expect(block).toMatch(/border-radius:\s*28px/);     // a tall button is a rounded box: a full pill's curve crowds the words
  });
  /* intuit-fix C2 pictures: at 180% the stopped page's "Continue where I stopped" ran past both pill edges ("ontinue
     where I stoppe"); a finished or stopped plan page's wide buttons wrap the same way. */
  it('the wide buttons of a finished or stopped plan page wrap too', () => {
    const block = ruleBlock(CSS, '.plan-finished > .ui-btn.is-wide {');
    expect(block).not.toBeNull();
    expect(block).toMatch(/white-space:\s*normal/);
    expect(block).toMatch(/height:\s*auto/);
    expect(block).not.toMatch(/overflow:\s*hidden/);
  });
  it('the shared button stays one line everywhere else', () => {
    expect(ruleBlock(CSS, '\n    .ui-btn {')).toMatch(/white-space:\s*nowrap/);
  });
});

/* arch-9 (the audit, 2026-11-23): 64 classes no screen, component, page or test-rendered markup draws any more.
   Their rules went; this keeps them gone. A class built at run time ('pc-' + type, 'coverage-badge-' + state,
   `pager-peek-${side}`, 'plan-ring-' + size, 'sel-color-' + style, 'dl-level-' + n) was left alone. */
describe('app.css — the dead classes stay deleted (arch-9)', () => {
  const DEAD = [
    'ans-names', 'ans-sec-strip', 'ans-start', 'audio-library-disclosure', 'audio-library-empty',
    'audio-library-eyebrow', 'audio-library-hero', 'audio-library-intro', 'audio-library-list',
    'audio-library-more', 'audio-library-retry', 'audio-library-search', 'audio-library-section',
    'audio-library-section-head', 'audio-library-shelf-copy', 'audio-library-shelf-row',
    'audio-library-shelf-tail', 'bkm-popover-btn-primary', 'bkm-popover-thought-edit', 'canon-card-body',
    'compact-list', 'compact-list-group', 'empty-cta', 'hero-subtitle-tappable', 'home-eyebrow',
    'home-ornament', 'home-sub', 'home-title', 'link-action-btn', 'link-action-btn-danger',
    'link-action-overlay', 'link-action-sheet', 'nav-btn', 'notes-empty', 'notes-index-controls',
    'notes-index-search', 'notes-index-sort', 'notes-index-sort-btn', 'np-tool-rate', 'picker-confirm',
    'plan-late', 'progress-divider', 'progress-table', 'root-row-plain', 'select-field', 'songs-shuffle',
    'studies-empty', 'surprise-fab', 'sw-fallback-row', 'sw-key-dot', 'sw-key-pin', 'tabs-nav-btn-glyph',
    'today-actions', 'today-btn', 'today-check', 'today-eyebrow', 'today-percent', 'today-progress',
    'ui-play', 'ui-tile', 'ui-tile-title', 'ui-tiles', 'volumes-landing', 'whats-new-none'
  ];
  const bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  it.each(DEAD)('.%s has no rule', (c) => {
    expect(new RegExp('\\.' + c.replace(/-/g, '\\-') + '(?![\\w-])').test(bare)).toBe(false);
  });
  it('only the dead member left a shared list: the live ones keep their rules', () => {
    expect(bare).toMatch(/body\.light :is\(\.coverage-badge-no-recording, \.idx-min-chip\) \{ opacity: 1; \}/);
    expect(bare).toMatch(/:is\(\.ui-btn\.is-primary, \.listen-play\):active/);
    expect(bare).toMatch(/\.ans-az-strip:not\(\.ans-jump-strip\) \.ans-az-key\{padding:0\}/);
  });
});

/* intuit-fix-180 (hub 04:33): at 180% a Search shortcut row cut its name to "Fai..." beside "Hebrews 11". From the
   large-text step the row is a grid: icon, then the name (wrapping, never cut) over its hint, then the chevron. */
describe('app.css — a Search shortcut row keeps its whole name at large text', () => {
  it('is a three-column grid with the name over the hint', () => {
    const row = ruleBlock(CSS, '.vot-large-text .srch-suggest-item {');
    expect(row).toMatch(/display:\s*grid/);
    expect(row).toMatch(/grid-template-columns:\s*auto minmax\(0, 1fr\) auto/);
    const label = ruleBlock(CSS, '.vot-large-text .srch-suggest-item > .srch-suggest-label {');
    expect(label).toMatch(/white-space:\s*normal/);
    expect(label).toMatch(/grid-row:\s*1/);
    expect(ruleBlock(CSS, '.vot-large-text .srch-suggest-item > .srch-suggest-hint, .vot-large-text .srch-suggest-item > .srch-kbd {')).toMatch(/grid-row:\s*2/);
  });
});

/* intuit-fix-180 (hub 04:33): at 180% "thevolumesoftruth.bandcamp.com" under a sister-site row in Answers' About sheet
   ran past the card (one word, nowhere to break). A link row's address line breaks anywhere it must. */
describe('app.css — an Answers link row breaks a long address inside the card', () => {
  it('a.ans-row .ans-row-sub wraps anywhere', () => {
    expect(ruleBlock(CSS, '\na.ans-row .ans-row-sub{')).toMatch(/overflow-wrap:\s*anywhere/);
  });
});

/* intuit-fix-180 (hub 04:33): at 180% "Move to a notebook" pushed Create past the sheet's edge: the name field kept
   its input's natural width. The field may shrink, and below ~10em it lets Create wrap under it. */
describe('app.css — New notebook keeps Create on the sheet', () => {
  it('the row wraps and the field may shrink', () => {
    expect(ruleBlock(CSS, '\n    .nb-picker-new {')).toMatch(/flex-wrap:\s*wrap/);
    const f = ruleBlock(CSS, '\n    .nb-picker-new .ui-field {');
    expect(f).toMatch(/flex:\s*1 1 10em/);
    expect(f).toMatch(/min-width:\s*0/);
  });
});

/* intuit-fix-180 (hub 04:33): at 180% the Garden's "Page 1 of 209" pill pushed Zoom out to a sliver at the screen's
   edge and Zoom in off it. From the large-text step the bar wraps: page controls, then the zoom pair centred under. */
describe('app.css — the Garden bar keeps both zoom buttons on screen at large text', () => {
  it('wraps, and the spacer becomes a line break', () => {
    const bar = ruleBlock(CSS, '.vot-large-text .garden-ctl {');
    expect(bar).toMatch(/flex-wrap:\s*wrap/);
    expect(bar).toMatch(/justify-content:\s*center/);
    expect(ruleBlock(CSS, '.vot-large-text .garden-ctl-gap {')).toMatch(/flex:\s*0 0 100%/);
  });
});

/* intuit-fix-180, after 9c90ba6af's pictures: at 200% "Page 1 of 209" still left no room for the next-page arrow,
   which wrapped alone onto its own line. From the large-text step the page pill's words stop at 5.6vw (20 px at 360). */
describe('app.css — the Garden page pill leaves room for both arrows at large text', () => {
  it('caps its size and inline padding', () => {
    const b = ruleBlock(CSS, '.vot-large-text .garden-page-counter {');
    expect(b).toMatch(/font-size:\s*min\(var\(--ts-value\), 5\.6vw\)/);
    expect(b).toMatch(/padding:\s*0 var\(--sp-2\)/);
  });
});
