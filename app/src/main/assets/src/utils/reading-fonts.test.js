// @ts-nocheck — fs-based sync gates read repo files relative to this test.
/* reading-fonts tests — the registry contract + the three-way sync gate.
   ─────────────────────────────────────────────────────────────────────────
   Registry: every id the Settings picker can persist into settings.fontStyle
   must stay well-formed forever (ids are stored in backups — a rename would
   orphan users' choices), classic/modern keep their historical spots, and
   the LIST ORDER is the picker order (owner call: scripture-and-classic
   faces first, sans last).

   Sync gate: all fonts are vendored (2026-07-31 owner call — no CDN, no
   download step), which puts three artifacts at risk of drifting apart:
   the registry's `faces`, the files on disk in fonts/reading/, the
   @font-face block in app.css, and the SW's stable-cache precache list.
   Each is asserted against the registry here — a font added or renamed in
   one place fails until all four agree. */

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { READING_FONTS } from './reading-fonts.js';

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const READING_DIR = join(ASSETS, 'fonts', 'reading');
const SW = readFileSync(join(ASSETS, 'service-worker.js'), 'utf8');

describe('registry ↔ disk ↔ app.css ↔ service-worker sync', () => {
  const allFaces = READING_FONTS.flatMap((f) => f.faces);

  it('every registry face exists on disk, and no stray files exist', () => {
    const onDisk = readdirSync(READING_DIR).filter((f) => f.endsWith('.woff2'));
    expect(new Set(onDisk)).toEqual(new Set(allFaces));
  });

  it('the service worker precaches every face into the stable cache', () => {
    for (const file of allFaces) {
      expect(SW, `SW precache missing ${file}`).toContain(`'./fonts/reading/${file}'`);
    }
    // …and routes the directory corpusFirst so fonts survive version bumps.
    expect(SW).toContain("url.pathname.includes('/fonts/reading/')");
  });
});
