// @ts-nocheck
/* A note published in bold or italics is drawn so on its card (r10): two notes of "YAHUSHUA More Than a Man" stood plain. */
import { it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { FootnoteNoteText, emphasized } from './FootnoteNoteText.jsx';
import { VerseWithNumbers } from './VerseWithNumbers.jsx';

afterEach(cleanup);
const looks = (host) => [...host.querySelectorAll('.bold-text, .italic-text, .bold-italic')].map((e) => [e.className, e.textContent]);

it('draws the segments of a plain note, and the bare string of one without', () => {
  const { container } = render(<FootnoteNoteText text="His name is Yahushua." segments={[{ t: 'italic', v: 'His name is ' }, { t: 'bold-italic', v: 'Yahushua.' }]} />);
  expect(looks(container)).toEqual([['italic-text', 'His name is '], ['bold-italic', 'Yahushua.']]);
  expect(container.textContent).toBe('His name is Yahushua.');
  expect(emphasized('as it was')).toBe('as it was');
});

it('emphasis that begins inside a reference and runs on keeps the reference a link and every word in its place', () => {
  const text = 'Read Acts 17:30 again. Indeed I am calling.', onRef = vi.fn();
  const { container } = render(<FootnoteNoteText text={text} segments={[{ t: 'text', v: 'Read Acts ' }, { t: 'bold', v: '17:30 again. Indeed' }, { t: 'text', v: ' I am calling.' }]} onRef={onRef} />);
  expect(container.textContent).toBe(text);
  expect(looks(container).map((x) => x[1]).join('')).toBe('17:30 again. Indeed');
  fireEvent.click(container.querySelector('.fn-note-ref'));
  expect(onRef).toHaveBeenCalledWith('Acts 17:30');
});

it('the two notes of the book have it: Section Two in italics, Section Five from "Indeed I am calling" to "says The Lord." in bold', () => {
  const box = {};
  runInNewContext(readFileSync(resolve('app/src/main/assets/src/data/bible-studies.js'), 'utf8'), box);
  const book = box.BIBLE_STUDIES.find((s) => s.id === 'more-than-a-man'), note = (id) => book.chapters.find((c) => c.id === id).footnotes['1'];
  const two = note('more-than-a-man-ch2'), five = note('more-than-a-man-ch5');
  expect(two.segments.every((s) => /italic/.test(s.t))).toBe(true);
  expect(two.segments.filter((s) => s.t === 'bold-italic').map((s) => s.v.trim())).toContain('Yahushua');
  const bold = five.segments.filter((s) => s.t === 'bold').map((s) => s.v).join('').trim();
  expect(bold).toMatch(/^Indeed I am calling all tribes, tongues, peoples and nations[\s\S]*says The Lord\.["”]?$/);
});

it('the Hebrew name in the note on Zechariah 6:11 opens its card, in a study and in a letter; the words stay as published', () => {
  const note = 'In Zechariah 6:11, the original Hebrew word for Joshua is Yahushua (יהושע).';
  const name = (box) => [...box.querySelectorAll('[data-ow]')].map((e) => [e.dataset.ow, e.textContent]);
  const study = render(<FootnoteNoteText text={note} segments={[{ t: 'italic', v: 'In Zechariah 6:11, the original Hebrew word for Joshua is ' }, { t: 'bold-italic', v: 'Yahushua' }, { t: 'italic', v: ' (יהושע).' }]} />).container;
  const letter = render(<VerseWithNumbers text={note} refStr="" />).container;
  for (const box of [study, letter]) { expect(name(box)).toEqual([['bible:zechariah:6:11', 'יהושע']]); expect(box.textContent).toBe(note); }
});
