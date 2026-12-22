// @ts-nocheck — free-var globals stubbed per test; only render-affecting props passed
/* intuit-fix #79: the Matthew Study (ChapterView) lost its name once the hero scrolled away, while a Bible chapter
   keeps "John 3" (MiniTitleBand). The study chapter carries the same band, in its hero's own words: "Matthew Study
   Bible" over "Matthew 2". */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { ChapterView } from './ChapterView.jsx';

const STUBBED = [
  'ScreenLayout', 'StickyChapterNav', 'LibraryNav', 'HighlightableText', 'LinkIcon', 'BookmarkIcon', 'InlineEcho',
  'InlineNotes', 'StudyPanels', 'studyHlKey', 'useMarkAsRead', 'useModalRegistry',
];
let priorIO;
class FakeIO {
  constructor(cb, opts) { this.cb = cb; this.opts = opts; this.els = []; FakeIO.all.push(this); }
  observe(el) { this.els.push(el); }
  unobserve() {}
  disconnect() { this.disconnected = true; }
  fire(isIntersecting, bottom) {
    this.cb(this.els.map((target) => ({ target, isIntersecting, boundingClientRect: { top: bottom - 200, bottom }, rootBounds: { top: 72 } })));
  }
}
FakeIO.all = [];
const liveIO = () => FakeIO.all.filter((o) => !o.disconnected && o.els.includes(document.querySelector('.hero'))).pop();

beforeEach(() => {
  FakeIO.all = [];
  globalThis.ScreenLayout = ({ children, navChildren }) => <div className="screen-scroll">{navChildren}{children}</div>;
  globalThis.StickyChapterNav = () => null;
  globalThis.LibraryNav = () => null;
  globalThis.HighlightableText = ({ text }) => <span>{text}</span>;
  globalThis.LinkIcon = () => null;
  globalThis.BookmarkIcon = () => null;
  globalThis.InlineEcho = () => null;
  globalThis.InlineNotes = () => null;
  globalThis.StudyPanels = () => null;
  globalThis.studyHlKey = (id, n) => `study:${id}:${n}`;
  globalThis.useMarkAsRead = () => {};
  globalThis.useModalRegistry = () => {};
  priorIO = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver');
  globalThis.IntersectionObserver = FakeIO;
});
afterEach(() => {
  cleanup();
  STUBBED.forEach((k) => { delete globalThis[k]; });
  if (priorIO) Object.defineProperty(globalThis, 'IntersectionObserver', priorIO);
  else delete globalThis.IntersectionObserver;
});

const CH = (num, title) => ({ num, title, verses: [{ n: 1, text: 'The book of the genealogy' }], sections: [{ heading: null, verses: [{ n: 1, text: 'The book of the genealogy' }] }] });
const MT = { id: 'matthew', title: 'Matthew', subtitle: 'The Gospel According to Matthew', chapters: [CH(1, 'The Genealogy'), CH(2, 'The Wise Men'), CH(3, 'John the Baptist')] };
const at = (num, extra = {}) => (
  <ChapterView book={MT} chapter={MT.chapters[num - 1]} mode="pdf" theme="dark" markAsReadEnabled={false}
    onNavigate={() => {}} showChapterTitle={true} {...extra} />
);
const band = () => document.querySelector('.mini-title');

describe('ChapterView (Matthew Study) — the sticky mini title (intuit-fix #79)', () => {
  it('names the study over the chapter, shown once the hero has gone', () => {
    render(at(2));
    expect(band().querySelector('.mini-title-eyebrow').textContent).toBe('Matthew Study Bible');
    expect(band().querySelector('.mini-title-name').textContent).toBe('Matthew 2');
    expect(document.querySelector('.hero-title').textContent).toBe('Matthew 2');
    expect(band().parentElement.className).toBe('mini-title-anchor');
    const io = liveIO();
    expect(io).toBeTruthy();
    act(() => io.fire(true, 300));
    expect(band().classList.contains('shown')).toBe(false);
    act(() => io.fire(false, 40));
    expect(band().classList.contains('shown')).toBe(true);
  });

  it('hangs under the "Back to" row when there is one, once', () => {
    render(at(2, { backHint: { title: 'results', plain: true }, onTapThroughBack: () => {} }));
    expect(band().parentElement.classList.contains('back-hint-row')).toBe(true);
    expect(document.querySelectorAll('.mini-title')).toHaveLength(1);
  });
});
