/* app-css.paper.test.js — what a printed page says of itself (12-25). A chapter was "The Bible, John 3" and not which Bible; a topic had the
   shelf it stands on over its name ("The walk of faith") and nowhere whose it is, its minutes and the arrows that open things; and the
   dot between a chapter's two headings, a ground, was missing: "Nicodemus and the New Birth  John the Baptist's Final Witness". */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (/** @type {string} */ p) => readFileSync(resolve(here, '..', p), 'utf8');
const css = read('../app.css').replace(/\/\*[\s\S]*?\*\//g, '');
const from = css.lastIndexOf('@media print');
/** The rules for paper, to the brace that closes them. */
const paper = (() => { let deep = 0, i = css.indexOf('{', from); const start = i; do { if (css[i] === '{') deep++; else if (css[i] === '}') deep--; i++; } while (deep); return css.slice(start, i); })();
const rule = (/** @type {string} */ sel) => (paper.split(sel + ' {')[1] || '').split('}')[0];
/** What paper leaves out. */
const hidden = (/([^{}]*)\{ display: none !important; \}/.exec(paper) || [])[1] || '';

describe('on paper', () => {
  it('a chapter names its Bible, and only there', () => {
    expect(rule('[data-on-paper]::after')).toContain('content: " · " attr(data-on-paper)');
    expect(css.split('data-on-paper').length, 'nowhere on the screen').toBe(paper.split('data-on-paper').length);
    expect(read('ui/screens/BibleChapterView.jsx')).toContain('<HeroPlace><span data-on-paper={shownTranslation === \'orig\' ? tongueAt({ bookId: book.id, chapter: chapter.num }) : citedLabel(translationLabel(shownTranslation))}>The Bible</span></HeroPlace>');
  });
  it('a word taken from an attribute stands on the very element whose ::after or ::before says it: read off its parent it is empty', () => {
    const said = [...paper.matchAll(/([^{}]*?)::(?:after|before) \{[^}]*attr\(([\w-]+)\)/g)];
    expect(said.length).toBeGreaterThan(0);
    for (const [, sel, name] of said) expect(sel.trim().split(/[\s>+~]+/).pop()).toContain('[' + name + ']');
  });
  it('a topic names Answers Only God Can Give, and leaves out its shelf, its minutes and what is only there to be pressed', () => {
    expect(rule('.ans-hero::before')).toContain('content: "Answers Only God Can Give"');
    expect(hidden).toContain('.ans-hero :is(.hero-eyebrow, .ans-meta)');
    expect(rule('[data-copy-key="wtlb:answers-main-page"] .ans-hero::before'), 'the page of that name says it once').toContain('display: none');
    expect(hidden, 'an icon, the ring round it, and "Tap to zoom"').toContain('.ans-topic :is(.ans-chev, .ans-disc, .ans-ico, .ans-bare, .ans-figcap, .ui-inline-chev)');
  });
  it('the room a screen keeps for its bar under the last line is no part of the paper: it printed one sheet more, an empty one', () => {
    expect(rule('.page-wrapper, .jrn-viewer, .jrn-viewer-blocks')).toContain('padding-bottom: 0 !important');
  });
  it('a study leaves out what is only there to be pressed: "Collapse all cards", "Open chart · pinch to zoom", the arrows of its rows', () => {
    expect(hidden.split(/[\s,]+/)).toEqual(expect.arrayContaining(['.prophecy-expand-row', '.study-figure-hint', '.prophecy-card-chevron', '.scripture-ref-chevron', '.vot-note-chevron', '.inline-vot-chevron', '.inline-note-chevron']));
  });

  it('nor is the space under the last block, where nothing follows it: Matthew 5 on A4 had one sheet more for 25 px', () => {
    expect(rule(':has(+ .reading-end):not(:has(~ .footnote-list)), :has(+ .reading-end) :is(.verse, .study-panel-group):last-child')).toContain('margin-bottom: 0 !important');
  });
  it('the dot between two headings is written', () => {
    expect(rule('.heading-dot')).toMatch(/background: none/);
    expect(rule('.one-heading:not(:last-child)::after')).toContain('content: "\\00a0·"');
  });
});
