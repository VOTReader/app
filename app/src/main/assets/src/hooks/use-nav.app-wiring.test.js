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
});
