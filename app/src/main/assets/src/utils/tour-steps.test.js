/* tour-steps: the stops, their order and their words, as plain data. */
import { describe, it, expect, afterEach } from 'vitest';
import { TOUR_STEPS, TOUR_TASKS, TOUR_LENGTH, FIRST_LETTER, HIGHLIGHT_GESTURE_WORDS, findPart } from './tour-steps.js';

const said = (/** @type {any} */ s) => s.text || s.parts.map((/** @type {any} */ p) => p.words).join(' ');

describe('tour-steps', () => {
  it('six stops: the books, larger words, listening, marking, the three tabs, search and Settings', () => {
    expect(TOUR_STEPS.map((s) => s.id)).toEqual(['read', 'words', 'listen', 'mark', 'tabs', 'find']);
    expect(TOUR_STEPS.map((s) => s.go)).toEqual(['home', 'letter', 'letter', 'letter', 'home', 'home']);
    expect(TOUR_LENGTH).toBe('A short tour, about a minute');
  });

  it('a card is a title and at most three short sentences', () => {
    for (const s of TOUR_STEPS) {
      expect(s.title.split(' ').length, s.id).toBeLessThanOrEqual(3);
      const words = said(s);
      expect(words.split(' ').length, s.id).toBeLessThanOrEqual(22);
      expect(words, s.id).not.toMatch(/[!'"]|please|simply|official/i);
    }
  });

  it('every stop rings something, and speaks of a part only in that part\'s own sentence where it can be switched off', () => {
    for (const s of TOUR_STEPS) {
      expect(s.parts.length, s.id).toBeGreaterThan(0);
      if (!s.text) for (const p of s.parts) expect(p.words, s.id).toMatch(/\.$/);
    }
  });

  it('songs are not said to be on Home', () => {
    expect(said(TOUR_STEPS[0])).not.toMatch(/song/i);
    expect(said(TOUR_STEPS[4])).toMatch(/Listen has the recordings and songs/);
  });

  it('the letter is Volume One, Letter 1, and the hint\'s words name the bar\'s own buttons', () => {
    expect(FIRST_LETTER).toEqual({ volKey: 'one', id: 'chosen-by-god', screen: 'vot-one-letter' });
    expect(HIGHLIGHT_GESTURE_WORDS).toMatch(/tap a color to highlight it, or tap Note, Link, Copy or Share\.$/);
  });
});

describe('what you can do', () => {
  it('thirteen tasks in three groups, each with its own page and one thing to ring there', () => {
    expect(TOUR_TASKS.map((t) => t.id)).toEqual(['larger', 'continue', 'find', 'translation', 'bookmark', 'plan', 'hear', 'voice', 'offline', 'songs', 'highlight', 'journal', 'backup']);
    expect([...new Set(TOUR_TASKS.map((t) => t.group))]).toEqual(['Reading', 'Listening', 'What you write']);
    for (const t of TOUR_TASKS) {
      expect(t.parts, t.id).toHaveLength(1);
      expect(['home', 'letter', 'scriptures', 'listen', 'yours', 'journal', 'data'], t.id).toContain(t.go);
    }
  });

  it('each is named by what the reader wants, and says how in a line or two', () => {
    for (const t of TOUR_TASKS) {
      expect(t.title.split(' ').length, t.id).toBeLessThanOrEqual(7);
      expect(t.title, t.id).toMatch(/^[A-Z][^.]*$/);
      expect(String(t.text).split(' ').length, t.id).toBeLessThanOrEqual(17);
      expect(t.text, t.id).toMatch(/\.$/);
      expect([t.title, t.text, t.meta].join(' '), t.id).not.toMatch(/[!'"]|please|simply|official/i);
    }
  });
});

describe('findPart', () => {
  afterEach(() => { document.body.innerHTML = ''; });
  const at = (/** @type {Element | null} */ el, /** @type {number} */ x, w = 50) => { /** @type {any} */ (el).getBoundingClientRect = () => ({ left: x, right: x + w, top: 10, bottom: 40, width: w, height: 30 }); };

  it('the one on the screen, not the copy the pager keeps beside it', () => {
    document.body.innerHTML = '<button class="p" id="a"></button><button class="p" id="b"></button><button class="p" id="c"></button>';
    at(document.getElementById('a'), -400); at(document.getElementById('b'), 0, 0); at(document.getElementById('c'), 20);
    expect(findPart({ selector: '.p' })?.id).toBe('c');
  });

  it('by its words where the selector alone does not say which', () => {
    document.body.innerHTML = '<a class="t" id="a">Scripture Web</a><a class="t" id="b">The Bible</a>';
    at(document.getElementById('a'), 0); at(document.getElementById('b'), 0);
    expect(findPart({ selector: '.t', text: 'The Bible' })?.id).toBe('b');
    expect(findPart({ selector: '.t', text: 'The Garden' })).toBeNull();
  });
});
