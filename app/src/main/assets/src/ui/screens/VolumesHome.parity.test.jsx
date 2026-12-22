// @ts-nocheck — free-var globals installed on window, same shape as VolumesHome.counts.test.jsx
/* A Read tile says what its collection holds (zones L4, 2026-10-05). The two tabs once disagreed (Volume One
   29 vs 30: the preface counted as a letter; "Little Flock" vs "Lord's Little Flock"). Both read ONE list
   (colLetterArr, the preface apart via colPreface) and ONE noun (utils/item-noun.js); this gate holds the tile to
   them for every collection, from the REAL registry. */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { VolumesHome } from './VolumesHome.jsx';
import { itemNoun } from '../../utils/item-noun.js';
import { COLLECTIONS } from '../../data/scripture-resolution.js';

const TILED = COLLECTIONS.filter((c) => c.cardId);
const GLOBALS = ['COL_BY_KEY', 'colLetterArr', 'ScreenLayout', 'LibraryNav', '__votCorpus', '__loadVotCorpus'];
// A distinct letter count per collection, so a tile reading a neighbour's list cannot pass.
const countOf = (col) => 20 + TILED.indexOf(col);
const lettersOf = (col) => Array.from({ length: countOf(col) }, (_, i) => ({ id: col.volKey + '-' + i }));

function install() {
  window.COL_BY_KEY = new Map(TILED.map((c) => [c.volKey, c]));
  const lists = new Map(TILED.map((c) => [c, lettersOf(c)]));
  window.colLetterArr = (col) => (col && lists.get(col)) || [];
  window.ScreenLayout = ({ children }) => <div>{children}</div>;
  window.LibraryNav = () => null;
  window.__votCorpus = { subscribe: () => () => {}, getVersion: () => 1, loaded: true };
  window.__loadVotCorpus = () => Promise.resolve();
}
afterEach(() => { cleanup(); for (const g of GLOBALS) delete window[g]; });

const noop = () => {};
function readTiles() {
  render(<VolumesHome onSelect={noop} onBack={noop} onSearch={noop} onHistory={noop} onSettings={noop} theme="dark" onThemeChange={noop} />);
  return [...document.querySelectorAll('.ui-group .sty-row')]
    .filter((t) => !/Return to The Garden/.test(t.textContent))
    .map((t) => {
      const title = t.querySelector('.ui-row-title').textContent;
      const text = t.textContent.replace(title, ' ');
      const m = text.match(/(\d+) (Letters?|Entries|Entry|Chapters?)/i);
      return { title, n: m && Number(m[1]), noun: m && m[2].toLowerCase() };
    });
}

describe('a Read tile and its collection', () => {
  it('DERIVED: each tile is its collection by name, and states its letters, the preface apart', () => {
    install();
    const tiles = readTiles();
    expect(tiles.length, 'a tile per tiled collection').toBe(TILED.length);
    const wrong = [];
    for (const col of TILED) {
      const tile = tiles.find((t) => t.title === col.label);
      if (!tile) { wrong.push(`${col.label}: no Read tile carries this name`); continue; }
      const noun = itemNoun(col, countOf(col));
      if (tile.n !== countOf(col) || tile.noun !== noun) wrong.push(`${col.label}: the tile says ${tile.n} ${tile.noun}, the list holds ${countOf(col)} ${noun}`);
    }
    expect(wrong).toEqual([]);
  });

});
