// @vitest-environment node
// @ts-nocheck -- reads the corpus through node's fs + vm
/* footnote-note (share-fn, Corbin 2026-10-25): a note footnote's markers, the
 * lines they point at, its Bible references and its source letter become
 * pieces the sheet can make followable; the words stay exactly as published. */

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { runInNewContext } from 'vm';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

import { parseFootnoteNote, joinFootnoteNote, inAppTitleForUrl, findTitleIn, titleKey, studyPartFor } from './footnote-note.js';
import { COLLECTIONS } from '../data/scripture-resolution.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = resolve(HERE, '..', 'data');

/* ── The corpus (census 2026-10-25) ───────────────────────────────────── */
const ran = new Map();
function globalsOf(file) {
  if (!ran.has(file)) { const ctx = {}; runInNewContext(readFileSync(resolve(DATA, file), 'utf8'), ctx); ran.set(file, ctx); }
  return ran.get(file);
}
const FILES = readdirSync(DATA).filter((f) => /^(volume-[a-z]+|letters-[a-z]+|lords-rebuke|holy-days|bible-studies|wtlb-[a-z]+|the-blessed)\.js$/.test(f));
function noteFootnotes() {
  const out = [];
  const walk = (v) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(walk); return; }
    for (const [k, val] of Object.entries(v)) {
      if (k === 'footnotes' && val && typeof val === 'object') Object.values(val).forEach((fn) => { if (fn && fn.type === 'note') out.push(fn); });
      else walk(val);
    }
  };
  FILES.forEach((f) => walk(globalsOf(f)));
  return out;
}
/** The registry index.html builds (VOT_LETTER_REGISTRY), from the corpus files. */
function registryKeys() {
  const keys = [];
  const add = (label, v) => (Array.isArray(v) ? v : [v]).forEach((e) => { if (e && e.title && e.id) keys.push(label + '::' + e.title); });
  for (const col of COLLECTIONS) {
    const file = FILES.concat(['answers.js']).find((f) => { try { return col.globalName in globalsOf(f); } catch (_e) { return false; } });
    if (!file) continue;
    const g = globalsOf(file);
    add(col.registryLabel, g[col.globalName]);
    if (col.prefaceGlobal && g[col.prefaceGlobal]) add(col.registryLabel, g[col.prefaceGlobal]);
  }
  for (const s of globalsOf('bible-studies.js').BIBLE_STUDIES) if (s.title && s.slug) keys.push(s.title + '::' + s.title);
  return keys;
}

describe('footnote-note over every note footnote in the corpus', () => {
  const notes = noteFootnotes();

  it('keeps every note word for word', () => {
    expect(notes.length).toBeGreaterThan(120);
    expect(notes.filter((fn) => joinFootnoteNote(parseFootnoteNote(fn.text)) !== fn.text).map((fn) => fn.text.slice(0, 60))).toEqual([]);
  });

  it('every source letter and every Answers or letter page a note links to is in the app', () => {
    const keys = registryKeys();
    const missing = [];
    for (const fn of notes) {
      for (const p of parseFootnoteNote(fn.text).body) if (p.t === 'letter' && !findTitleIn(keys, p.title)) missing.push(p.title);
      const page = fn.link ? null : inAppTitleForUrl(fn.url);   // a note with its own in-app link keeps it
      if (!page) continue;
      const hit = findTitleIn(keys, page.title, page.answers);
      if (!hit || (page.answers && hit.collection !== 'Answers Only God Can Give')) missing.push(fn.url);
    }
    expect(missing).toEqual([]);
  });

  it('every link to one part of a Bible study lands on that part (reader-behaviour-n1)', () => {
    const studies = globalsOf('bible-studies.js').BIBLE_STUDIES;
    const landed = [];
    for (const fn of notes) {
      const page = inAppTitleForUrl(fn.url);   // with or without its own in-app link (fn.link): the #section is in the url
      if (!page || !page.part) continue;
      const study = studies.find((s) => titleKey(s.title) === titleKey(fn.link ? fn.link.letterTitle : page.title));
      if (!study) continue;
      const ch = studyPartFor(study, page.part);
      landed.push(page.part + ' -> ' + (ch ? ch.id : 'NOTHING'));
    }
    expect([...new Set(landed)].sort()).toEqual([
      '(*Verses Often Stumbled Over) -> state-of-the-dead-ch3',
      '(State of the dead) -> state-of-the-dead-ch2',
      'PART 1 - Q & A: What is the State of the Dead? -> state-of-the-dead-ch2',
      'PART 2 - Q & A: What is the Fate of the Wicked? -> state-of-the-dead-ch3',
      'You Shall Not Add to nor Take Away -> trinity-exposed-ch5',
    ]);
  });
});
