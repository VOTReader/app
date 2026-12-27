// @ts-nocheck — reads app.jsx source (node fs), like use-tabs.journal-app.test.js.
/* Sweep 2026-10-14, v093: goHome clears every return breadcrumb only if App() hands useNav the
   setters. App() has no render harness, so this pins the wiring; use-nav.test.js pins what goHome
   does with them. A setter left out here would make goHome's typeof guard skip it in silence. */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

describe('App() useNav wiring (v093)', () => {
  it('passes every breadcrumb setter goHome clears', () => {
    const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../app.jsx'), 'utf8');
    const call = src.match(/\buseNav\(\{([\s\S]*?)\}\);/);
    expect(call).not.toBeNull();
    const passed = new Set(call[1].split(/[\s,]+/).filter(Boolean));
    for (const setter of ['setFromSearch', 'setFromWtlb', 'setFromLetterStack', 'setFromSurprise', 'setFromStudies', 'setFromMatthewCh']) {
      expect(passed, setter).toContain(setter);
    }
  });

  // Search -> a chapter -> its book's contents -> Yours -> Genesis 3 -> its contents: the arrow there still said
  // "Back to results" and led into the old search (2026-12-27). A tab at the bottom ends the trail as Home does.
  it('the bottom tabs start afresh by goHome, then open their own page', () => {
    const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../app.jsx'), 'utf8');
    const bar = src.match(/<TabBar screen=\{screen\} onOpen=\{\((\w+), (\w+)\) => \{([\s\S]*?)\}\} \/>/);
    expect(bar).not.toBeNull();
    const calls = [];
    // App() has no harness, so its own handler is run with its calls recorded.
    new Function(bar[1], bar[2], 'goHome', 'setScreen', 'setNavOrigin', bar[3])('library', 'library', () => calls.push('home'), (s) => calls.push(s), () => {});
    expect(calls).toEqual(['home', 'library']);
  });

  // 2026-12-27: read to page 100 in a second tab, that tab closed: the reading order's door said "You were on page 100",
  // and opened page 5, where this tab had last been. One turn there, and the 100 was gone from the phone.
  it('The Garden opens on the page kept on the phone, which its doors name, not on this tab\'s own', () => {
    const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../app.jsx'), 'utf8');
    const fn = src.match(/const handleVolumeSelect = \((\w+)\) => \{([\s\S]*?)\n {2}\};/);
    expect(fn).not.toBeNull();
    const opened = (kept, tab) => {
      let page = tab, to = '';
      new Function(fn[1], 'COL_BY_CARD', 'setScreen', 'setGardenPage', 'GardenPosStore', fn[2])('garden', new Map(), (s) => { to = s; },
        (v) => { page = typeof v === 'function' ? v(page) : v; }, { get: () => kept });
      return [to, page];
    };
    expect(opened(100, 5)).toEqual(['garden-view', 100]);
    expect(opened(0, 5)).toEqual(['garden-view', 5]);
  });

  it('a link followed puts away every sheet over the page, also when it stays on the page (use-sheet-orchestration.js)', () => {
    const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../app.jsx'), 'utf8');
    expect(/\buseNavigateToLink\(\{([\s\S]*?)\}\);/.exec(src)[1]).toContain('closeLinkSidebar: closeForLink');
  });
});
