/* app-css.search200-b10.test.js — the stylesheet half of search200 UX batch B10
   (D:/Swarm/lanes/search200/out/ux/mockups/PICKS.md; its numbers win over its pictures).
   ─────────────────────────────────────────────────────────────────────────────
   jsdom computes no styles, so these read app.css TEXT: each rule is found by its exact
   selector (one of a comma list) and the at-rule it sits in, and its declarations are
   checked against the pick's numbers. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8');

/* Every style rule in the sheet: its selectors, its declarations, and the at-rule
   preludes it is nested in ('' at top level). Comments stripped first. */
function parseRules(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const stack = [];
  let buf = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '{') {
      const head = buf.trim();
      buf = '';
      if (head.startsWith('@')) { stack.push(head); continue; }
      const close = src.indexOf('}', i);
      rules.push({ selectors: head.split(',').map((s) => s.trim().replace(/\s+/g, ' ')), body: src.slice(i + 1, close), at: stack.join(' ') });
      i = close;
    } else if (c === '}') {
      stack.pop();
      buf = '';
    } else if (c === ';') {
      buf = ''; // a statement at-rule (@import) or a declaration in an at-rule's own body (@font-face)
    } else buf += c;
  }
  return rules;
}
const RULES = parseRules(CSS);

/** The declarations of every rule naming exactly `selector`, inside an at-rule matching `at`. */
function decls(selector, at = '') {
  const out = {};
  for (const r of RULES) {
    if (!r.selectors.includes(selector)) continue;
    if (at ? !r.at.includes(at) : r.at !== '') continue;
    for (const d of r.body.split(';')) {
      const k = d.indexOf(':');
      if (k > 0) out[d.slice(0, k).trim()] = d.slice(k + 1).trim();
    }
  }
  return out;
}

describe('B10 item 1 — the mini title band', () => {
  it('hangs from a zero-height sticky anchor at its bottom edge, taking no room', () => {
    const anchor = decls('.mini-title-anchor');
    expect(anchor.position).toBe('sticky');
    expect(anchor.top).toBe('0');   // not --sel-under: the band sat 186 px down in the text while a handle was held
    expect(anchor.height).toBe('0');
    const band = decls('.mini-title');
    expect(band.position).toBe('absolute');
    expect(band.top).toBe('100%');
    expect(band['pointer-events']).toBe('none');
  });

  it('is a solid --bg band with room for a two-line name (70px), closed by a gold hairline, not a solid rule', () => {
    const band = decls('.mini-title');
    expect(band.background).toBe('var(--bg)');
    expect(band['max-height']).toBe('70px');
    expect(band['border-bottom']).toBe('1px solid var(--gold-border)');
    expect(band.padding).toBe('6px 16px');
  });

  /* Studies pass 3 (2026-11-18): the band wears the hero's own type, not the letter-spaced Cinzel capitals it kept
     after the heroes changed; and a long name takes a second line where it used to end in an ellipsis. */
  it('says the eyebrow in the UI sans over the name in the serif, at frozen sizes: the eyebrow one line, the name up to two', () => {
    const eb = decls('.mini-title-eyebrow');
    expect(eb['font-family']).toBe('var(--font-ui)');
    expect(eb['font-size']).toBe('var(--fsc-12)');
    expect(eb['letter-spacing']).toBeUndefined();
    expect(eb.color).toBe('var(--text-2)');
    expect(eb['white-space']).toBe('nowrap');
    expect(eb['text-overflow']).toBe('ellipsis');
    const name = decls('.mini-title-name');
    expect(name['font-family']).toBe('var(--font-serif)');
    expect(name['font-size']).toBe('var(--fsc-16)');
    expect(name.color).toBe('var(--text-1)');
    expect(name['white-space']).toBe('normal');
    expect(name['-webkit-line-clamp']).toBe('2');
  });

  it('shown, it takes the finger itself, so a tap or long-press on it never reaches a link hidden under it', () => {
    // A band that let touches through sent a tap on it to whatever it covered: a "Go to
    // Scripture" card or a footnote marker the reader could not see opened, and a long-press
    // selected hidden text. Shown, it is opaque to the finger too; hidden, it lets all through.
    expect(decls('.mini-title.shown')['pointer-events']).toBe('auto');
    expect(decls('.mini-title')['pointer-events']).toBe('none');
    // and it is chrome, not text: a long-press on it starts no selection of its own
    const band = decls('.mini-title');
    expect(band['user-select']).toBe('none');
    expect(band['-webkit-user-select']).toBe('none');
    expect(band['-webkit-touch-callout']).toBe('none');
  });

  it('shows by a ~150ms fade, and not at all when hidden', () => {
    expect(decls('.mini-title').visibility).toBe('hidden');
    expect(decls('.mini-title').opacity).toBe('0');
    const shown = decls('.mini-title.shown');
    expect(shown.visibility).toBe('visible');
    expect(shown.opacity).toBe('1');
    expect(shown.transition).toMatch(/opacity 0\.15s/);
  });
});

/* "44px" or larger from a min-height declaration; WA3: the --tap token (44px) and the one-line row
   token --row-h-1 (54px) count too, and their values are pinned below. */
const TOKEN_PX = { 'var(--tap)': 44, 'var(--row-h-1)': 54 };
const atLeast44 = (v) => (v in TOKEN_PX ? TOKEN_PX[v] >= 44 : /^\d+px$/.test(v || '') && parseInt(v, 10) >= 44);

describe('B10 item 3 — real 44px search tap targets, paid for by trimmed padding', () => {
  it('the tokens the targets name hold their sizes: --tap 44px, --row-h-1 54px', () => {
    expect(CSS).toMatch(/--tap:\s*44px;/);
    expect(CSS).toMatch(/--row-h-1:\s*54px;/);
  });

  /* WA3: the corpus tabs are a segmented control: each half draws its lit segment inside a transparent
     border (background-clip:padding-box), so the 44px target is bigger than the segment it shows. */
  it('the corpus pills are 44px, rounded, sized by a --ts token, the lit segment inside a transparent border', () => {
    const b = decls('.srch-corpus-btn');
    expect(atLeast44(b['min-height'])).toBe(true);
    expect(b['border-radius']).toBe('var(--r-field)');
    expect(b['font-size']).toBe('var(--ts-value)');
    expect(b.border).toMatch(/^\d+px solid transparent$/);
    expect(b['background-clip']).toBe('padding-box');
  });

  it('the corpus row is the segmented control\'s track, rounded to match', () => {
    const row = decls('.srch-corpus-row');
    expect(row.display).toBe('flex');
    expect(row.border).toBe('1px solid var(--line)');
    expect(row['border-radius']).toBe('var(--r-field)');
  });

  it('the order is the kit\'s own value tool: the page has no rule of its own for it', () => {
    expect(RULES.filter((x) => x.selectors.some((q) => q.includes('.srch-sort'))).map((x) => x.selectors)).toEqual([]);
    expect(decls('.srch-list-head')['min-height']).toBe('34px');   // the tool's own height; its ::after makes the target 46
  });

  it('group headers are one-line rows (54px), the label sized by a --ts token', () => {
    const h = decls('.srch-group-header');
    expect(atLeast44(h['min-height'])).toBe(true);
    expect(h['min-height']).toBe('var(--row-h-1)');
    expect(h['font-size']).toBe('var(--ts-body)');
    expect(h.padding).toBe('0 var(--card-pad)');
  });

  it('the quick chips are 44px; the recent rows are 54px, their remove button 44x44; a suggestion is 50px', () => {
    const chip = decls('.srch-quick-chip');
    expect(atLeast44(chip['min-height'])).toBe(true);
    expect(chip['align-items']).toBe('center');
    expect(chip.border).toBe('1px solid var(--line)');   // the outline is the chip's own edge: what shows is the whole target
    expect(decls('.srch-recent-go')['min-height']).toBe('var(--row-h-1)');
    const rm = decls('.srch-chip-remove');
    expect([rm.width, rm.height]).toEqual(['var(--tap)', 'var(--tap)']);
    const x = decls('.srch-clear-btn');
    // 48 x 48 (L3, 2026-10-05; e2e:phone T1), overhanging the 44px pill by 2px top and bottom.
    expect([x.width, x.height]).toEqual(['48px', '48px']);
    expect(decls('.srch-row')['min-height']).toBe('var(--row-h-1)');
    expect(atLeast44(decls('.srch-suggest-item')['min-height'])).toBe(true);
  });
});

describe('B10 item 2 — a reprint folds under its original as "Also in N places"', () => {
  /* WA3: both rows read in the UI face at the meta size, sentence case, the accent colour, a hairline above. */
  it('the row is styled exactly as the more-places row: --ts-meta, sentence case, the accent, 44px, a hairline above, the triangle at the right', () => {
    for (const sel of ['.srch-also-toggle', '.srch-places-toggle']) {
      const d = decls(sel);
      expect(atLeast44(d['min-height']), sel).toBe(true);
      expect(d['font-size'], sel).toBe('var(--ts-meta)');
      expect(d['letter-spacing'], sel).toBe('0');
      expect(d['text-transform'], sel).toBe('none');
      expect(d.color, sel).toBe('var(--accent)');
      expect(d['border-top'], sel).toBe('1px solid var(--gold-border)');
      expect(d['border-top-color'], sel).toBe('var(--hairline)');
      expect(d['justify-content'], sel).toBe('space-between');
    }
  });

  it('open, each reprint is a 44px sub-row some 16px in, ruled 2px --gold on its left, its title over its collection', () => {
    const list = decls('.srch-also');
    expect(list['list-style']).toBe('none');
    expect(list.margin).toBe('0');
    const item = decls('.srch-also-item');
    expect(atLeast44(item['min-height'])).toBe(true);
    expect(item.display).toBe('flex');
    expect(item['flex-direction']).toBe('column');
    expect(item['border-left']).toBe('2px solid var(--gold)');
    // the card's 1.1rem gutter, then 16px in
    expect(item['margin-left']).toBe('calc(1.1rem + 16px)');
    // WA3: the title reads at the value size in the first text colour, the collection under it recedes to meta / --text-2
    const title = decls('.srch-also-title');
    expect(title['font-size']).toBe('var(--ts-value)');
    expect(title.color).toBe('var(--text-1)');
    const where = decls('.srch-also-where');
    expect(where['font-size']).toBe('var(--ts-meta)');
    expect(where.color).toBe('var(--text-2)');
  });
});

describe('B10 item 4 — the tabs and a list\'s head at a large Text Size, no sideways scroll', () => {
  it('the head keeps the count and the order at either end, and wraps when they do not fit', () => {
    const head = decls('.srch-list-head');
    expect(head).toMatchObject({ display: 'flex', 'flex-wrap': 'wrap', gap: '8px', 'justify-content': 'space-between' });
    expect(head['overflow-x']).toBeUndefined();
  });

  it('the tabs share the row by their words, a number never cut; only the kinds of text scroll sideways, on one line', () => {
    expect(decls('.srch-corpus-row').display).toBe('flex');
    expect(decls('.srch-corpus-btn').width).toBe('min-content');
    expect(decls('.srch-corpus-row')['overflow-x']).toBeUndefined();
    expect(decls('.srch-kinds.ui-chips')).toMatchObject({ 'flex-wrap': 'nowrap', 'overflow-x': 'auto' });
  });
});

/* WA3: the lit tab is a raised segment on the track, coloured by tokens that carry the
   light theme themselves, so the body.light special rule is gone. */
describe('B10 item 5 — the chosen pill is a raised segment in either theme', () => {
  it('no body.light rule for a lit tab: the tokens carry the light theme', () => {
    expect(decls('body.light .srch-corpus-btn.active')).toEqual({});
  });

  it('lit: the segment of the kit (--accent-soft, --accent); unlit, no fill and --text-2', () => {
    expect(decls('.srch-corpus-btn.active')).toMatchObject({ 'background-color': 'var(--accent-soft)', color: 'var(--accent)' });
    expect(decls('.srch-corpus-btn')).toMatchObject({ background: 'none', color: 'var(--text-2)' });
  });
});

describe('B10 item 6 — group headers pin under the search bar while their own cards scroll', () => {
  it('a card in a list stands apart as one in a group does; All\'s few show two lines each', () => {
    expect(decls('.srch-cards')).toMatchObject({ display: 'grid', gap: 'var(--apart)', margin: '0 var(--gutter)' });
    expect(decls('.srch-cards.is-few .srch-snippet-scroll')['max-height']).toBe('3em');
  });

  it('every label on the page sits on its gutter', () => {
    for (const sel of ['.srch-hint', '.srch-line']) expect(decls(sel).margin, sel).toBe('14px calc(var(--gutter) + 2px) 0');
    expect(CSS).toMatch(/\.search-screen > :is\(\.ui-label, \.ui-label-row\), \.srch-yours > \.ui-label \{ margin-left:calc\(var\(--gutter\) \+ 2px\);/);
  });

  it('the heading round each header sticks at the column top (under the search bar) above the cards', () => {
    const h = decls('.srch-group-h');
    expect(h.position).toBe('sticky');
    expect(h.top).toBe('0');
    expect(Number(h['z-index'])).toBeGreaterThanOrEqual(2);
    // WA3: the suggestions no longer drop over the results (they sit in the flow above them), so no header
    // can paint over them: neither the anchor nor the list is positioned out of the flow.
    expect(decls('.srch-suggest-anchor').position).toBeUndefined();
    expect(decls('.srch-suggest').position).toBeUndefined();
  });

  it('its band is solid (the page\'s own ground behind a card), and it and each result are cards that stand apart (Corbin 12-22)', () => {
    expect(CSS).toMatch(/\n\s*\.srch-group-h \{ background:var\(--bg\); \}/);
    for (const card of ['.srch-group-header', '.srch-group-items > *', '.srch-group-more'].map((s) => decls(s))) {
      expect(card.background).toBe('var(--surface-1)');
      expect(card.border).toBe('1px solid var(--line)');
    }
    expect([decls('.srch-group').gap, decls('.srch-group-items').gap]).toEqual(['var(--apart)', 'var(--apart)']);
    // no brown ground behind an open section ("take away the golden glow on the search feature boxes")
    expect(CSS).not.toMatch(/\.srch-group[^{}]*\{[^}]*var\(--(?:surface-2|accent-soft)\)/);
  });

  it('the "show more" row is a one-line 54px card in the accent', () => {
    const m = decls('.srch-group-more');
    expect(m['min-height']).toBe('var(--row-h-1)');
    expect(m['text-align']).toBe('left');
    expect(m['font-size']).toBe('var(--ts-value)');
    expect(m.color).toBe('var(--accent)');
  });

  it('the results end clear of the system nav bar, so the last group\'s "show more" row takes a tap', () => {
    // On the S22 (edge to edge, 3-button nav, Kotlin --inset-bottom 48px) the last row sat
    // at 736-780 of a 780px column, under the Home button: a tap on it went home (land-E look).
    expect(decls('.search-screen')['padding-bottom']).toBe('var(--dock-sys)');
  });
});

describe('a related word\'s dotted line (12-26)', () => {
  it('has its line, style and color each by its own name: Safari before 26.2 draws nothing of the three in one text-decoration', () => {
    for (const sel of ['.search-related', ':root::highlight(vot-find-related)']) {
      const body = RULES.filter((r) => r.selectors.includes(sel)).map((r) => r.body).join(';');
      expect(body, sel).not.toMatch(/text-decoration\s*:/);
      expect(body, sel).toMatch(/text-decoration-line\s*:\s*underline/);
      expect(body, sel).toMatch(/text-decoration-style\s*:\s*dotted/);
    }
  });
});
