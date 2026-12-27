// @ts-nocheck
/* The docked panel's CSS against its law (w3 panel stream).
   ─────────────────────────────────────────────────────────────────────
   app.css cannot import utils/scripture-web/sw-ink.js, so the panel's ink is
   written there twice: the TABLE (the spec 4.6 numbers) and the --sw-* tokens
   on .sw-root. sw-ink.js's header promises "a test holds the two together":
   this is it. Plus the layout the spec fixes in CSS (spec section 3): the
   panel's full height and slide, the sheet, the collapse, and what moves while
   the panel is open. jsdom computes no styles, so these read the text. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { INK } from '../../utils/scripture-web/sw-ink.js';
import { WEB_FONT_FAMILY } from '../../utils/scripture-web/label-engine.js';
import { DISTANCE_RAMP, DISTANCE_RAMP_AT } from '../../utils/scripture-web/palette.js';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', '..', 'app.css'), 'utf8');
const BARE = CSS.replace(/\/\*[\s\S]*?\*\//g, '');

/** The body of the first rule whose selector list is exactly `selector` (not one it only ends). */
function rule(selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp('(?:^|[{}\\n])\\s*' + esc + '\\s*\\{([^}]*)\\}').exec(BARE);
  return m ? m[1] : null;
}

/** The .sw-root rule that declares the panel's tokens. */
function tokenRule() {
  const re = /\.sw-root\s*\{([^}]*--sw-panel:[^}]*)\}/;
  const m = re.exec(BARE);
  return m ? m[1] : null;
}

/** 'rgba(28, 37, 39, 0.88)' or '#1C2527' -> { hex, alpha } */
function parse(value) {
  const v = value.trim();
  const rgba = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/i.exec(v);
  if (rgba) {
    const hex = '#' + [1, 2, 3].map((i) => Number(rgba[i]).toString(16).padStart(2, '0')).join('').toUpperCase();
    return { hex, alpha: Number(rgba[4]) };
  }
  if (/^#[0-9a-f]{6}$/i.test(v)) return { hex: v.toUpperCase(), alpha: 1 };
  return null;
}

// token -> TABLE row (spec 4.6; sw-ink.js "chrome (§4.1), go-to (§4.5), the panel (§4.6)")
const ROWS = {
  '--sw-gold': 'gold', '--sw-title': 'title', '--sw-text': 'text', '--sw-text-body': 'textBody',
  '--sw-text-meta': 'textMeta', '--sw-text-muted': 'textMuted', '--sw-overline': 'overline',
  '--sw-control-fill': 'controlFill', '--sw-control-border': 'controlBorder',
  '--sw-control-border-hover': 'controlBorderHover', '--sw-active-fill': 'activeFill',
  '--sw-active-border': 'activeBorder', '--sw-panel': 'panel', '--sw-panel-edge': 'panelEdge',
  '--sw-hairline': 'hairline', '--sw-cite-rule': 'citeRule',
  // the canvas's black, which the root, the loader and the load error paint (Q4, w3 panel step 2)
  '--sw-canvas': 'canvas',
  // the legend's cited tick and prophecy thread, the marks the canvas paints (w3 panel step 2);
  // the thread is keyed in the canvas's gold at legend weight (w4 INK item 5: at the canvas's .35
  // a 1.5 px arc did not read)
  '--sw-cited': 'cited', '--sw-prophecy': 'prophecyKey',
};

describe('the panel\'s ink: app.css --sw-* tokens are sw-ink.js TABLE rows', () => {
  const body = tokenRule();
  it('the tokens live on .sw-root', () => {
    expect(body, 'a .sw-root rule declaring --sw-panel').toBeTruthy();
  });

  it.each(Object.entries(ROWS))('%s is INK.%s', (token, row) => {
    const m = new RegExp(token.replace(/-/g, '\\-') + ':\\s*([^;]+);').exec(body || '');
    expect(m, token + ' declared').toBeTruthy();
    const got = parse(m[1]);
    expect(got, token + ' parses').toBeTruthy();
    expect(got.hex).toBe(INK[row].hex.toUpperCase());
    expect(got.alpha).toBeCloseTo(INK[row].alpha, 3);
  });

  it('the legend\'s prophecy arc is the canvas\'s prophecy gold, at a weight its 1.5 px stroke reads by', () => {
    expect(INK.prophecyKey.hex).toBe(INK.prophecy.hex);
    expect(INK.prophecyKey.alpha).toBeGreaterThanOrEqual(0.85);
    // a finger's room round a 14 px cue: over the credit line under it, no nearer to the book names above
    expect(rule('.sw-chip::after')).toMatch(/left: -6px; right: -6px; top: -6px; bottom: -16px;/);
    expect(rule('.sw-key-arc')).toMatch(/border:\s*1\.5px solid var\(--sw-prophecy\)/);
  });

  it('the legend\'s ramp is the shader\'s distance ramp, stop for stop, each at its own t (palette DISTANCE_RAMP, DISTANCE_RAMP_AT)', () => {
    const m = /linear-gradient\(to right,\s*([^)]*)\)/.exec(rule('.sw-key-gradient') || '');
    expect(m).not.toBeNull();
    const stops = m[1].split(',').map((x) => x.trim().toUpperCase());
    const want = DISTANCE_RAMP.map((c, i) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
      + ' ' + +(DISTANCE_RAMP_AT[i] * 100).toFixed(3) + '%');
    expect(stops).toEqual(want);
  });

  /* The web spoke two faces: its title, cards and labels in Garamond, its buttons in the interface's
     Source Serif. One now, the interface's, on the page and on the canvas. */
  it('the face is the interface\'s: the DOM reads --font-ui, and the canvas asks for the same list', () => {
    const m = /--sw-font:\s*([^;]+);/.exec(body || '');
    expect(m && m[1].trim()).toBe('var(--font-ui)');
    const ui = /--font-ui:\s*([^;]+);/.exec(CSS);
    expect(ui && ui[1].trim()).toBe(WEB_FONT_FAMILY);
  });

  it('the go-to box, its field and its edge chips are in the web\'s face, not the reading font', () => {
    for (const sel of ['.sw-goto', '.sw-goto-input', '.sw-goto-edge']) {
      const r = rule(sel);
      expect(r, sel).toBeTruthy();
      expect(r, sel).toMatch(/font-family:\s*var\(--sw-font\)/);
    }
  });

  it('every --sw-* colour the panel reads is one of those tokens (no stray hex in the panel rules)', () => {
    // the panel's own rules: from the docked-panel rule to the collapse's last line
    const start = BARE.indexOf('.sw-panel, .sw-sheet, .sw-list {');
    const end = BARE.indexOf('.sw-more-btn svg');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const block = BARE.slice(start, end);
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    const used = new Set([...block.matchAll(/var\((--sw-[a-z-]+)/g)].map((m) => m[1]));
    for (const t of used) {
      if (t === '--sw-panel-w' || t === '--sw-sheet-h') continue; // measured, written by use-panel-layout.js
      if (t === '--sw-ts') continue; // not a colour: the panel's Text Size multiplier (w4, 'panel density' below)
      if (t === '--sw-scrolled') continue; // not a colour: how far the band has come in, written by web-panel.jsx
      if (t === '--sw-chrome-top' || t === '--sw-topbar-floor') continue; // not colours: the header's floor, which the go-to's edge chips keep under over a sheet
      if (/^--sw-safe-(top|right|bottom|left)$/.test(t)) continue; // not a colour: the glass's insets by the frame's edges (sw-rotated-insets.test.js)
      expect(Object.keys(ROWS).concat('--sw-font'), t).toContain(t);
    }
  });
});

describe('the docked panel (spec section 3)', () => {
  it('is full height at the right edge, opaque, edged, measured; its slide is the web\'s own room being made, not an animation', () => {
    const r = rule('.sw-panel, .sw-sheet, .sw-list');
    expect(r).toBeTruthy();
    expect(r).toMatch(/position:\s*absolute/);
    expect(r).toMatch(/\btop:\s*0;/);
    expect(r).toMatch(/\bright:\s*0;/);
    expect(r).toMatch(/\bbottom:\s*0;/);
    expect(r).toMatch(/width:\s*var\(--sw-panel-w/);
    expect(r).toMatch(/background:\s*var\(--sw-panel\)/);
    expect(r).toMatch(/border-left:\s*1px solid var\(--sw-panel-edge\)/);
    // use-panel-layout.js paintCover moves it with the web, by one number (and not at all under reduced
    // motion: use-web-camera.js coverTo); an animation of its own would part from it
    expect(r).not.toMatch(/animation|transform|transition/);
    expect(BARE).not.toMatch(/@keyframes sw-(?:panel|sheet)-in/);
    expect(r, 'the panel scrolls by touch (scripture-web-2/8)').toMatch(/touch-action:\s*pan-y/);
  });

  // dead-control hunt (2026-10-22): turned, the reader's up and down is the glass's width
  it('nothing scrolls the web itself: a stop shown in a panel still sliding in moved the whole web by the panel\'s width', () => {
    expect(rule('.sw-root')).toMatch(/overflow: hidden; overflow: clip;/);
  });
  it('turned (.sw-rotated), the panel lets a finger pan either way, so it scrolls along the reader\'s up and down', () => {
    const r = rule('.sw-root.sw-rotated .sw-panel, .sw-root.sw-rotated .sw-panel-body');
    expect(r).not.toBeNull();
    expect(r).toMatch(/touch-action:\s*pan-x pan-y/);
  });

  it('on an upright root it is a sheet at the foot, of the measured height, Filters as well', () => {
    const r = rule('.sw-root[data-panel="sheet"] :is(.sw-panel, .sw-filter-sheet)');
    expect(r).toMatch(/top:\s*auto/);
    expect(r).toMatch(/left:\s*0/);
    expect(r).toMatch(/height:\s*var\(--sw-sheet-h/);
    expect(r).toMatch(/border-top:\s*1px solid var\(--sw-panel-edge\)/);
  });

  it('beside a card too wide for a small phone the switch gives the ⋯ its place, two pills the zoom theirs', () => {
    expect(rule('.sw-root[data-panel="tight"] .sw-wname')).toMatch(/display: none/);
    expect(rule('.sw-root[data-panel="tight"] .sw-wbot:has(.sw-whole) .sw-wpills .sw-btn + .sw-btn')).toMatch(/display: none/);
    expect(rule('.sw-sec-note'), '"5 places" on one line').toMatch(/white-space: nowrap/);
  });

  /* Filters lies over an open card in the same box: Tab went through every row of the card nobody saw */
  it('a card under Filters is out of sight for the keyboard and a screen reader too, and keeps its place', () => {
    expect(rule('.sw-panel:has(~ .sw-filter-sheet)')).toMatch(/visibility:\s*hidden/);
  });

  /* Everything of the page that lies over the web stands in its own box, which is what the panel
     leaves; no rule steps a control aside for a panel by hand any more. */
  it('the web\'s chrome has a box of its own, and nothing in it is placed by the panel\'s size', () => {
    const area = rule('.sw-area');
    for (const side of ['left', 'top', 'right', 'bottom']) expect(area).toMatch(new RegExp('\\b' + side + ':\\s*0;'));
    expect(area, 'no layer of its own: the go-to box still stands over the panel').not.toMatch(/z-index|transform|isolation|will-change/);
    const users = [...BARE.matchAll(/([^{}]+)\{([^{}]*var\(--sw-(?:panel-w|sheet-h)[^{}]*)\}/g)].map((m) => m[1].trim());
    expect(users.sort()).toEqual(['.sw-filter-sheet', '.sw-panel, .sw-sheet, .sw-list', '.sw-root[data-panel="sheet"] :is(.sw-panel, .sw-filter-sheet)']);
  });

  // beside Whole web on an iPhone on its side (844 and 852 px) it read "OpenBible.info (CC-" / "BY)"
  it('the credit short of room breaks at its space, not at the hyphen in CC-BY', () => {
    expect(rule('.sw-root .sw-wbot .sw-legend-sub .sw-credit')).toMatch(/white-space:\s*normal;\s*text-wrap:\s*balance/);
  });

  /* the CC-BY credit stays on screen, a licence obligation (ink F8): with a panel open the bar's key
     keeps its credit line, and only its cue line and count give way */
  it('with a panel open the bottom bar keeps the credit', () => {
    expect(rule('.sw-root.sw-panel-open .sw-wbot .sw-legend-line')).toMatch(/display:\s*none/);
    expect(rule('.sw-root.sw-panel-open .sw-wbot .sw-legend-count')).toMatch(/display:\s*none/);
    for (const sel of ['.sw-root.sw-panel-open .sw-wbot .sw-legend-sub', '.sw-root.sw-panel-open .sw-legend', '.sw-root.sw-panel-open .sw-wbot .sw-legend']) {
      expect(rule(sel), sel + ' hides nothing').toBeNull();
    }
  });

  it('beside a panel a phone\'s bottom buttons drop their words at once, not at an ease', () => {
    expect(rule('.sw-root.sw-compact.sw-panel-open .sw-wpills .sw-btn')).toMatch(/font-size:\s*0/);
    const btn = rule('.sw-root .sw-wbot .sw-btn');
    expect(/transition-property:\s*([^;]+);/.exec(btn)[1]).not.toMatch(/all|font-size|width|padding/);
  });

  it('a cue that gives way is gone at once: a chip\'s ease kept it drawn at the row\'s start, over Go to and Filters', () => {
    expect(rule('.sw-chip')).toMatch(/transition:/);
    for (const s of ['.sw-root.sw-cues-off .sw-wbot .sw-legend-line',
      '.sw-root.sw-cues-1 .sw-wbot .sw-legend-line > :nth-child(n + 2),\n    .sw-root.sw-cues-2 .sw-wbot .sw-legend-line > :nth-child(n + 3)']) {
      expect(rule(s), s).toMatch(/visibility: hidden;[^}]*transition: none;/);
    }
    // a chip inside a row that gives way eases its own inherited visibility
    expect(rule('.sw-root.sw-cues-off .sw-wbot .sw-legend-line .sw-chip')).toMatch(/transition: none;/);
  });
  it('collapsed, the menu hides and drops down from the more button', () => {
    expect(rule('.sw-root.sw-collapse .sw-menu')).toMatch(/display:\s*none/);
    const open = rule('.sw-root.sw-collapse.sw-menu-open .sw-menu');
    expect(open).toMatch(/display:\s*flex/);
    expect(open).toMatch(/position:\s*absolute/);
    // the strip itself keeps no box (sw-dark-nobox): the drop-down is the menu's own
    expect(open).toMatch(/background:\s*var\(--sw-panel\)/);
  });

  // Corbin, 2026-10-29: one small credit, the legend's; the panel's band is gone
  it('has no credit band of its own', () => {
    expect(rule('.sw-panel-credit')).toBeNull();
    expect(BARE).not.toMatch(/\.sw-panel-credit\b/);
  });
});

describe('what the w3 screenshots caught (PC 1600x900, phone 891x411)', () => {
  it('a row\'s reference never breaks inside itself; its tag drops under it when the two do not fit', () => {
    // the phone shot: "Genesis / 3:15" beside "57 votes", the reference broken at its space by the tag
    expect(rule('.sw-row-ref')).not.toMatch(/overflow-wrap:\s*anywhere/);
    expect(rule('.sw-row-ref')).toMatch(/white-space:\s*nowrap/);
    expect(rule('.sw-row-top')).toMatch(/flex-wrap:\s*wrap/);
  });

  /* w4 review: the loader's Back is the compact topbar's 40 px; the error page (no .sw-compact
     until w4) drew its Back at 44, so Back grew when a load failed (sw-states.test.jsx). */
  it('on a phone the error page\'s Back is the topbar\'s compact 40 px, in the topbar\'s own rule', () => {
    const round = /([^{}]*\.sw-fallback\.sw-compact \.sw-fallback-back[^{}]*)\{([^}]*)\}/.exec(BARE);
    expect(round, 'a compact rule for the error page\'s Back').toBeTruthy();
    expect(round[1]).toMatch(/\.sw-root\.sw-compact :is\(\.sw-topbar \.sw-btn-icon/);
    expect(round[2]).toMatch(/width:\s*40px/);
    expect(round[2]).toMatch(/height:\s*40px/);
  });

  it('the close X is filled with the panel, so the text that scrolls under it never shows through', () => {
    expect(rule('.sw-sheet-close')).toMatch(/background:\s*var\(--sw-panel\)/);
  });

  /* w4 review (s04b phone): the X's own box hid the top of the Cited head's chevron and left a
     sliver showing under it. Scrolled, a full-width band lies under the X (web-panel.jsx sets
     data-scrolled), so what scrolls up passes under one edge the width of the panel. */
  it('scrolled, a full-width band under the close X: nothing is left half-hidden beside it', () => {
    const band = rule('.sw-panel[data-scrolled]::before');
    expect(band, 'the band').toBeTruthy();
    expect(band).toMatch(/position:\s*absolute/);
    expect(band).toMatch(/left:\s*0/);
    expect(band).toMatch(/right:\s*0/);
    expect(band).toMatch(/var\(--sw-panel\)/);
    expect(band).toMatch(/pointer-events:\s*none/);
    const z = (body) => Number(/z-index:\s*(\d+)/.exec(body)[1]);
    expect(z(rule('.sw-sheet-close'))).toBeGreaterThan(z(band));
    // it reaches the X's foot: PC top 10 + 44, compact top 4 + 44
    const h = (body) => Number(/height:\s*(\d+)px/.exec(body)[1]);
    expect(h(band)).toBeGreaterThanOrEqual(54);
    expect(h(rule('.sw-root.sw-compact .sw-panel[data-scrolled]::before'))).toBeGreaterThanOrEqual(48);
  });

  /* w4 review round 2 (major): whole at 2 px of scroll, the band hid the trail a 3 px nudge had
     barely moved, and a control the keyboard reached could sit hidden under it (WCAG 2.4.11). The
     band takes its opacity from the scroll (web-panel.jsx --sw-scrolled), and the body's scroll
     padding keeps the band's height clear, so a focused control scrolls out from under it. */
  it('the band comes in with the scroll, and a control the keyboard reaches scrolls clear of it', () => {
    expect(rule('.sw-panel[data-scrolled]::before')).toMatch(/opacity:\s*var\(--sw-scrolled\b/);
    const h = (body) => Number(/height:\s*(\d+)px/.exec(body)[1]);
    const pad = (body) => Number((/scroll-padding-top:\s*(\d+)px/.exec(body || '') || [])[1]);
    expect(pad(rule('.sw-panel-body')), 'PC').toBeGreaterThanOrEqual(h(rule('.sw-panel[data-scrolled]::before')));
    expect(pad(rule('.sw-root.sw-compact .sw-panel-body')), 'compact')
      .toBeGreaterThanOrEqual(h(rule('.sw-root.sw-compact .sw-panel[data-scrolled]::before')));
  });

  /* A META LINE BREAKS ONLY BETWEEN ITS ITEMS AND LEAVES NO "·" HANGING (w3 review round 2, w4).
     The phone verse shot read "48 connections · cited in the Volumes 5 / times"; keeping each item
     whole (84da5587c) then left "48 connections ·" / "cited in the Volumes 5 times". Now each item
     after the first carries its separator in a padding at its head, the row is pulled left by that
     padding, and the line clips it: whatever item starts a line, its dot is in the clipped strip.
     (This rewrites the w3 pin on `.sw-panel-meta > span { nowrap }` to its intent; the geometry
     itself is measured headlessly in the w4 shots, every dot with words on both sides.) */
  it('a meta line breaks only between its items, and a wrap leaves no dangling dot', () => {
    const dots = rule('.sw-dots');
    expect(dots).toMatch(/display:\s*flex/);
    expect(dots).toMatch(/flex-wrap:\s*wrap/);
    const pull = /margin-left:\s*-([\d.]+em)/.exec(dots);
    expect(pull, 'the row is pulled left by the separator’s width').toBeTruthy();
    const item = rule('.sw-dot-item');
    // an item goes to the next line whole, and only one longer than a line wraps inside itself: at 180% text
    // "cited in the Volumes 3 times" was cut at the panel's edge
    expect(item).toMatch(/flex:\s*0 1 auto/);
    expect(item).toMatch(/min-width:\s*0/);
    expect(item).not.toMatch(/nowrap/);
    expect(item).toMatch(/position:\s*relative/);
    expect((/padding-left:\s*([\d.]+em)/.exec(item) || [])[1], 'the item’s head is that wide').toBe(pull[1]);
    const sep = rule('.sw-dot-sep');
    expect(sep).toMatch(/position:\s*absolute/);
    expect(sep).toMatch(/left:\s*0/);
    expect((/(?:^|[;\s])width:\s*([\d.]+em)/.exec(sep) || [])[1], 'the dot sits in that head').toBe(pull[1]);
    // every line that holds one clips the strip the dots are pulled into
    expect(rule('.sw-panel-meta, .sw-cite-source, .sw-sec-title')).toMatch(/overflow:\s*hidden/);
  });

  it('the way back keeps a space after its chevron, and a long title stays on one line, clear of the close X', () => {
    expect(rule('.sw-pbar-back')).toMatch(/gap:\s*\d+px/);
    expect(rule('.sw-pbar-back span')).toMatch(/text-overflow:\s*ellipsis;\s*white-space:\s*nowrap/);
    expect(rule('.sw-back-link')).toMatch(/max-width:\s*calc\(100% - 40px\)/);
  });
});

/* PANEL DENSITY (w4, r2-02 and r2-06). The w3 panel was set in rem, and the root grows on a wide
   desktop (125 % at 1600 px, for the reading column), so the 1600x900 panel ran at 1.25x the
   spec: verse text 25 px at 1.5, a 37.5 px title, and "More from" at 1531 px, 631 below the fold.
   On the phone the Cited heading sat at 616 of 411. The panel's type is now the token's px times
   the reader's own Text Size (--font-scale), the same size at every window width, leading
   tightened, and its links 32 px to see and 44 to hit (the rows' rule). The geometry (Cited
   peeks on the phone, More from begins on the first PC screen) is measured headlessly in the w4
   shots; these pin the rules that produce it. */
describe('panel density (w4)', () => {
  const start = BARE.indexOf('.sw-panel, .sw-sheet, .sw-list {');
  const end = BARE.indexOf('.sw-root[data-panel="sheet"] .sw-goto-edge');
  const BLOCK = BARE.slice(start, end);
  const rules = () => {
    const out = [];
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    while ((m = re.exec(BLOCK))) out.push({ sel: m[1].trim(), body: m[2] });
    return out;
  };
  const px = (body) => {
    const m = /font-size:\s*calc\(var\(--fsc-(\d+)\)\s*\*\s*var\(--sw-ts\)\)/.exec(body);
    return m ? Number(m[1]) : null;
  };

  it('CONTROL: the block is found', () => {
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
  });

  it('every size is a token\'s px times the reader\'s Text Size, so a wide window does not grow it', () => {
    expect(rule('.sw-panel, .sw-sheet, .sw-list')).toMatch(/--sw-ts:\s*calc\(var\(--font-scale,\s*1\) \* 0\.93\)/);
    const off = rules().filter((r) => /font-size:/.test(r.body) && px(r.body) === null).map((r) => r.sel);
    expect(off, 'a font-size that is not calc(var(--fsc-N) * var(--sw-ts))').toEqual([]);
  });

  it('no size of the card falls under 12 px on default Text Size', () => {
    const small = rules().filter((r) => px(r.body) !== null && px(r.body) * 0.93 < 12).map((r) => r.sel);
    expect(small).toEqual([]);
  });

  it('the card\'s small lines grow with Text Size too: a row\'s first words, a stop\'s note, a section\'s label', () => {
    for (const sel of ['.sw-panel .sw-panel-over', '.sw-panel .sw-cite-source', '.sw-vr-text', '.sw-vr-note', '.sw-sec-note', '.sw-sec-books .sw-sec-title, .sw-vlist-title']) {
      const all = [...BARE.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter((m) => m[1].trim() === sel && /font-size:/.test(m[2]));
      expect(all.length, sel).toBeGreaterThan(0);
      for (const m of all) expect(m[2], sel).toMatch(/font-size:\s*calc\([^;]*var\(--(?:font-scale|sw-ts)/);
    }
  });

  it('the title stays the largest line, on PC and compact', () => {
    const all = rules().filter((r) => px(r.body) !== null);
    const pc = all.filter((r) => !/sw-compact/.test(r.sel));
    const compact = all.filter((r) => /sw-compact/.test(r.sel));
    const title = (list) => px(list.find((r) => /\.sw-panel-title/.test(r.sel)).body);
    for (const [name, list] of [['PC', pc], ['compact', compact]]) {
      const t = title(list);
      const others = list.filter((r) => !/\.sw-panel-title/.test(r.sel)).map((r) => px(r.body));
      expect(Math.max(...others), name).toBeLessThan(t);
    }
  });

  it('the verse text: 18 at 1.45 on PC, 16 at 1.4 compact (the scale has no 17)', () => {
    expect(px(rule('.sw-verse-text'))).toBe(18);
    expect(rule('.sw-verse-text')).toMatch(/line-height:\s*1\.45/);
    const c = rules().find((r) => /sw-compact/.test(r.sel) && /\.sw-verse-text/.test(r.sel));
    expect(px(c.body)).toBe(16);
    expect(rules().some((r) => /sw-compact/.test(r.sel) && /\.sw-verse-text/.test(r.sel) && /line-height:\s*1\.4\b/.test(r.body))).toBe(true);
  });

  it('a link is 32 px to see and 44 to hit', () => {
    const link = rule('.sw-link');
    expect(link).toMatch(/min-height:\s*32px/);
    expect(link).toMatch(/position:\s*relative/);
    const hit = rule('.sw-link::after');
    expect(hit).toMatch(/top:\s*-6px/);
    expect(hit).toMatch(/bottom:\s*-6px/);
    // links that wrap to a second row keep their targets apart
    expect(rule('.sw-links')).toMatch(/gap:\s*12px 20px/);
  });

  /* w4 review: one row read three ways, "Open letter ›" gold, "Verses it cites ›" quiet grey and
     "more" grey and underlined. r2-02 shows a plain link; "more" is the row's quiet link now. */
  it('a quote\'s "more" is never underlined at rest: it is a quiet link, underlined on hover', () => {
    const underlined = [];
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    while ((m = re.exec(BARE))) {
      if (/\.sw-quote-more(?![\w-])/.test(m[1]) && !/:hover/.test(m[1]) && /text-decoration:\s*underline/.test(m[2])) underlined.push(m[1].trim());
    }
    expect(underlined).toEqual([]);
    expect(rule('.sw-link:hover')).toMatch(/text-decoration:\s*underline/);
    expect(rule('.sw-link-quiet')).toMatch(/color:\s*var\(--sw-text-meta\)/);
  });

  it('a citation’s quote clamps at two lines, as r2-02 shows it', () => {
    expect(rule('.sw-cite-quote.is-clamped')).toMatch(/-webkit-line-clamp:\s*2/);
  });

  /* the path's bar (12-23): pinned over the scroll, so the way back never scrolls away */
  it('the path\'s bar is pinned over the scroll, its way back and its path 44 px to hit', () => {
    const bar = rule('.sw-pbar');
    expect(bar).toMatch(/flex:\s*none/);
    expect(bar).toMatch(/background:\s*var\(--sw-panel\)/);
    // at a large text size the path's button goes under the way back, never over the X
    expect(bar).toMatch(/flex-wrap:\s*wrap/);
    expect(rule('.sw-pbar-back')).toMatch(/min-height:\s*44px/);
    // with the bar the X sits in its row: nothing scrolls up under it, the head needs no room for it
    expect(rule('.sw-panel[data-trail]::before')).toMatch(/content:\s*none/);
    expect(rule('.sw-panel[data-trail] .sw-panel-head')).toMatch(/padding-right:\s*0/);
    expect(rule('.sw-root.sw-compact .sw-pbar')).toMatch(/min-height:\s*52px/);
  });

  it('a verse in a list is one row to hit; its first words are one line, and open it is whole', () => {
    expect(rule('.sw-vr-head')).toMatch(/min-height:\s*60px/);
    expect(rule('.sw-vr-text')).toMatch(/text-overflow:\s*ellipsis/);
    expect(rule('.sw-vr-full')).not.toMatch(/ellipsis|line-clamp|nowrap|overflow/);
    expect(px(rule('.sw-vr-full')), 'read as the panel\'s own verse is').toBe(px(rule('.sw-verse-text')));
  });
});

/* h1104-7 (w4/w5 minor "the s08 phone subtitle crosses the gold bundle"): on a landscape phone the
   count sits inline beside the title, right over the chosen verse's gold fan, and with a panel open
   it says nothing about what the reader chose. There it steps aside; the title stays. */
describe('the web count with a verse open on a phone', () => {
  // WA4: the count left the title for the key's second line (.sw-legend-sub), at the canvas area's
  // foot beside the panel, never over the chosen verse's fan; with the credit it stays there, wrapping
  // rather than clipping
  it('steps aside on compact with the panel open, and only the canon count', () => {
    expect(BARE).not.toMatch(/\.sw-title-count\b/);
    const sub = rule('.sw-legend-sub');
    expect(sub).toMatch(/text-align:\s*center/);
    expect(sub).not.toMatch(/white-space:\s*nowrap|text-overflow:\s*ellipsis|overflow:\s*hidden/);
    expect(rule('.sw-root.sw-panel-open .sw-wbot .sw-legend-count')).toMatch(/display:\s*none/);
  });
});

describe('a zoomed phone gives its deep band the room (WA4)', () => {
  // WA4: zoomed in on a phone the key drops its cue line, keeping the count and credit line, so the
  // deep band keeps its verse numerals (overlay-canvas.test.js r3-03)
  it('.sw-compact.sw-zoomed hides the key\'s cue line only, never the credit line', () => {
    expect(rule('.sw-root.sw-compact.sw-zoomed .sw-wbot .sw-legend-line')).toMatch(/display:\s*none/);
    expect(rule('.sw-root.sw-compact.sw-zoomed .sw-wbot .sw-legend-sub')).toBeNull();
    expect(rule('.sw-root.sw-compact.sw-zoomed .sw-wbot .sw-legend')).toBeNull();
    expect(rule('.sw-root.sw-zoomed .sw-wbot .sw-legend-line'), 'a PC keeps both lines').toBeNull();
  });
});

describe('Text size (access, 12-23): Go to and Filters grow with it, as the panel does', () => {
  it('their words follow --font-scale', () => {
    for (const sel of ['.sw-goto-ref', '.sw-goto-text', '.sw-goto-hint', '.sw-goto.is-compact .sw-goto-ref', '.sw-filter-name']) expect(rule(sel), sel).toMatch(/font-size:\s*calc\(var\(--fsc-\d+\) \* var\(--font-scale, 1\)\)/);
  });
  it('at large text a pair of verses wraps, never "Isaiah 55:8 ↔ Jerem…", and the head of Filters keeps its height', () => {
    expect(rule('.vot-large-text .sw-row-ref, .vot-large-text .sw-goto-ref')).toMatch(/white-space:\s*normal/);
    expect(rule('.vot-large-text .sw-filter-head')).toMatch(/flex:\s*none;\s*flex-wrap:\s*wrap/);
  });
});

/* In high contrast (Windows) the browser puts its own colors in place of the page's: Filters said "1 on" and none of
   its choices looked chosen, the key had no colors, and the cream + and - stood on white */
describe('high contrast', () => {
  const block = /@media \(forced-colors: active\) \{([^@]*?\.sw-root[^@]*?)\n {4}\}/.exec(BARE);
  it('the colors that say something stay, what is chosen takes the system\'s chosen pair, and a line icon its button\'s', () => {
    expect(block, 'the web\'s own block').toBeTruthy();
    expect(block[1]).toMatch(/:is\(\.sw-key-gradient, \.sw-key-tick, \.sw-key-arc, \.sw-key-line, \.sw-filter-dot\) \{ forced-color-adjust: none; \}/);
    expect(block[1]).toMatch(/\.is-on:is\(\.sw-btn, \.sw-seg-btn, \.sw-toggle, \.sw-chip\) \{ forced-color-adjust: none; background: Highlight !important; color: HighlightText !important; \}/);
    expect(block[1]).toMatch(/\.sw-btn svg \{ color: inherit !important; \}/);
  });
});
