// @ts-nocheck - globals stubbed per test
/* A note of the Matthew study stands after the chapter ("At the end") and at its verses ("In the text"), under a key at each
   place. A mark made at one was not to be seen at the other: 18-s0 in Matthew 16 was kept, and panel-s0 stayed plain. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { StudyPanels } from './StudyPanels.jsx';
import { InlineNotes } from './InlineNotes.jsx';
import { noteKeys, notesOnVerse } from './VerseNotes.jsx';
import { applyDOMHighlights, applyNoteIcons, StaticSubtree } from '../../renderer/annotation-engine.jsx';
import { getNotesForVerse } from '../../utils/scripture-parse.js';

const g = globalThis;
const data = (file, name) => new Function(readFileSync('app/src/main/assets/src/data/' + file, 'utf8') + ';return ' + name)();
const MATTHEW = data('matthew.js', 'MATTHEW'), NKJV = data('matthew-nkjv.js', 'MATTHEW_NKJV');
let marks, notes;

beforeEach(() => {
  marks = {}; notes = {};
  Object.assign(g, { MATTHEW_NKJV: NKJV, StaticSubtree, resolveVotLetter: () => null, votNoteVolLabel: (n) => n.vol,
    AnnotationStore: { get: (k) => marks[k] || [] }, NoteStore: { get: (id) => notes[id] || null }, NotebookStore: undefined });
});
afterEach(() => { cleanup(); ['MATTHEW_NKJV', 'StaticSubtree', 'resolveVotLetter', 'votNoteVolLabel', 'AnnotationStore', 'NoteStore', 'NotebookStore'].forEach((k) => { delete g[k]; }); });

/** The chapter's notes as ChapterView draws them: the panels after it, and every verse's, both at once. */
function draw(ch, notesAt = notesOnVerse) {
  const base = 'study:matthew-' + ch.num + ':', keysOf = (n) => noteKeys(ch, base, n);
  return render(<div className="screen-scroll">
    {ch.verses.map((v) => <InlineNotes key={v.n} {...notesAt(ch, v.n)} hlKeyBase={base + v.n} keysOf={keysOf} />)}
    <StudyPanels scriptures={ch.scriptures || []} votNotes={ch.votNotes || []} hlKeyBase={base + 'panel'} keysOf={keysOf} />
  </div>);
}
const blocks = () => [...document.querySelectorAll('[data-hl-key][data-hl-dom]')];
const block = (key) => document.querySelector('[data-hl-key="' + key + '"]');
const mark = (key, words, id = 'm1') => { const start = block(key).textContent.indexOf(words); marks[key] = [{ id, groupId: id, kind: 'highlight', color: 'yellow', start, end: start + words.length, text: words, created: 1 }]; };
const painted = (key) => [...block(key).querySelectorAll('mark')].map((m) => m.textContent).join('');

describe('one study note, one set of marks', () => {
  it('every copy of every note names the others, and they have the same words', () => {
    let copies = 0;
    for (const ch of MATTHEW.chapters) {
      draw(ch);
      for (const el of blocks()) {
        const own = el.getAttribute('data-hl-key'), also = (el.getAttribute('data-hl-also') || '').split(' ');
        expect(also.length + ' ' + also[0], own).toMatch(/^[1-9]\d* study:/);
        for (const k of also) {
          expect(block(k)?.textContent, own + ' -> ' + k).toBe(el.textContent);
          expect(block(k).getAttribute('data-hl-also').split(' '), k).toContain(own);
          copies++;
        }
      }
      cleanup();
    }
    expect(copies).toBeGreaterThan(1000);
  });

  it('"In the text" gives a note the key it has under its verse "At the end"', () => {
    for (const ch of MATTHEW.chapters) {
      draw(ch, getNotesForVerse);
      const text = Object.fromEntries(blocks().map((b) => [b.getAttribute('data-hl-key'), b.textContent]));
      cleanup(); draw(ch);
      for (const k in text) expect(block(k).textContent, k).toBe(text[k]);
      cleanup();
    }
  });

  it('a mark made at the verse shows after the chapter, and one made there at the verse', () => {
    const ch = MATTHEW.chapters[15];
    draw(ch);
    mark('study:matthew-16:18-s0', 'ekklesia');
    applyDOMHighlights();
    expect([painted('study:matthew-16:18-s0'), painted('study:matthew-16:panel-s0')]).toEqual(['ekklesia', 'ekklesia']);
    marks = {};
    mark('study:matthew-16:panel-s0', 'an assembly');
    applyDOMHighlights();
    expect([painted('study:matthew-16:18-s0'), painted('study:matthew-16:panel-s0')]).toEqual(['an assembly', 'an assembly']);
    marks = {};
    applyDOMHighlights();
    expect(painted('study:matthew-16:18-s0') + painted('study:matthew-16:panel-s0')).toBe('');
  });

  it('a note has its sign on both copies', () => {
    draw(MATTHEW.chapters[15]);
    mark('study:matthew-16:18-s0', 'ekklesia');
    notes.m1 = { body: 'mine' };
    applyDOMHighlights(); applyNoteIcons();
    for (const k of ['study:matthew-16:18-s0', 'study:matthew-16:panel-s0']) expect(block(k).querySelectorAll('.hl-note-icon').length, k).toBe(1);
  });

  it('a note over two study notes in a row has one sign after the chapter, at its end, and one at the verses', () => {
    draw(MATTHEW.chapters[10]);
    const run = blocks().map((b) => b.getAttribute('data-hl-key')).filter((k) => k.includes(':panel-s')).slice(0, 2);
    run.forEach((k, i) => mark(k, block(k).textContent.slice(0, 12), 'm' + i));
    run.forEach((k) => { marks[k][0].groupId = 'g'; });
    notes.g = { body: 'mine' };
    applyDOMHighlights(); applyNoteIcons();
    const signs = [...document.querySelectorAll('.hl-note-icon')].map((s) => s.closest('[data-hl-dom]').getAttribute('data-hl-key'));
    expect(signs.filter((k) => k.includes(':panel-'))).toEqual([run[1]]);
    expect(signs.length).toBe(2);
  });
});
