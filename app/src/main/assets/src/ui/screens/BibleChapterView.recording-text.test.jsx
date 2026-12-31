// @ts-nocheck — free-var globals stubbed per test; only render-affecting props passed
/* BibleChapterView — the words match the voice, and say so only when they do (W25).
   ──────────────────────────────────────────────────────────────────
   While a book's recording is loaded the chapter shows the recording's edition
   (utils/audio-text-edition.js) under a "KJV text, to match the recording" line.
   Sweep 2026-10-13, W25: the line showed before the edition had loaded (and for
   good when the download failed), over NKJV text; and the sweep the reader's own
   translation switch runs (use-translation-loader -> releaseTranslationsExcept)
   could free the edition under the mounted chapter. The chapter now holds the
   edition while it shows it, and the line waits for the text. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, screen, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { LibraryNav } from '../components/LibraryNav.jsx';

let recording = 'kjv';
let resolveLoad;
vi.mock('../../utils/audio-text-edition.js', async (importOriginal) => {
  const real = /** @type {any} */ (await importOriginal());
  return { ...real, recordingTranslationFor: () => recording };
});
vi.mock('../../data/translations.js', async (importOriginal) => {
  const real = /** @type {any} */ (await importOriginal());
  return { ...real, loadTranslation: vi.fn(() => new Promise((r) => { resolveLoad = r; })) };
});
vi.mock('../components/ReadAlongHighlight.jsx', () => ({ ReadAlongHighlight: ({ textKey, seekTo }) => <i data-read={textKey.split(':')[0]} data-seek={seekTo || 'none'} /> }));

/* BibleChapterView keeps the reader's pick over a loaded recording at module scope (FIXC: `pickedOver`, for the
   module's life), and translations.js its loaded editions and holds; so each test imports both afresh, and a pick
   one test made over John's recording is not still standing in the next. */
let BibleChapterView;
let OnStrip;
let releaseTranslationsExcept;
let _translationLoaded;

const STUBBED = [
  'ReactDOM', 'ScreenLayout', 'StickyChapterNav', 'HomeBtn', 'NavButtons', 'LibraryNav',
  'useMarkAsRead', 'useModalRegistry', 'OT_BOOK_IDS', 'HighlightableText', 'bibleHlKey',
  'LinkIcon', 'TRANSLATION_OPTIONS', 'BIBLE_KJV',
];
let priorScrollIntoView;

beforeEach(async () => {
  vi.resetModules();
  ({ BibleChapterView } = await import('./BibleChapterView.jsx'));
  ({ OnStrip } = await import('../pager/test-utils.jsx'));
  ({ releaseTranslationsExcept, _translationLoaded } = await import('../../data/translations.js'));
  recording = 'kjv';
  globalThis.ReactDOM = ReactDOM;
  globalThis.ScreenLayout = ({ children, navChildren }) => <div>{navChildren}{children}</div>;
  globalThis.StickyChapterNav = () => null;
  globalThis.HomeBtn = () => null;
  globalThis.NavButtons = () => null;
  globalThis.LibraryNav = LibraryNav;
  globalThis.useMarkAsRead = () => {};
  globalThis.useModalRegistry = () => {};
  globalThis.OT_BOOK_IDS = new Set();
  globalThis.HighlightableText = ({ text }) => <span>{text}</span>;
  globalThis.bibleHlKey = (bid, ch, n) => `bible:${bid}:${ch}:${n}`;
  globalThis.LinkIcon = () => null;
  globalThis.TRANSLATION_OPTIONS = [
    { id: 'nkjv', label: 'NKJV', desc: 'x' },
    { id: 'kjv', label: 'KJV', desc: 'x' },
  ];
  priorScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  const toastEl = document.getElementById('vot-toast-audio');
  if (toastEl) toastEl.remove();
  delete _translationLoaded.kjv;
  STUBBED.forEach((k) => { delete globalThis[k]; });
  if (priorScrollIntoView === undefined) delete Element.prototype.scrollIntoView;
  else Element.prototype.scrollIntoView = priorScrollIntoView;
});

const JOHN = { id: 'john', title: 'John', chapters: [{ num: 3, title: 'Ch 3', sections: [{ heading: null, verses: [
  { n: 16, text: 'For God so loved (nkjv)' },
] }] }] };
const view = (props) => (
  <BibleChapterView book={JOHN} chapter={JOHN.chapters[0]} translation="nkjv" theme="dark"
    markAsReadEnabled={false} onNavigate={() => {}} {...props} />
);
const banner = () => document.querySelector('.hero-audio-text');   // the hero line (the RC.12 toast says it too)
const landKjv = async () => {
  globalThis.BIBLE_KJV = { john: { 3: [{ n: 16, text: 'For God so loved (kjv)' }] } };
  _translationLoaded.kjv = true;
  await act(async () => { resolveLoad(); await Promise.resolve(); });
};

describe('BibleChapterView — the recording\'s edition (W25)', () => {
  it('says "KJV text, to match the recording" only once the KJV text is there', async () => {
    const line = () => document.querySelector('.hero-eyebrow').textContent.replace(/\s+/g, ' ');
    render(view());
    expect(banner()).toBeNull();                       // still downloading: the page reads NKJV
    expect(line()).toBe('The Bible · NKJV');
    await landKjv();
    expect(banner()).not.toBeNull();
    expect(line()).toBe('The Bible · KJV');
    expect(screen.getByText('For God so loved (kjv)')).toBeTruthy();
  });

  it('a download that failed never claims the KJV text', async () => {
    render(view());
    await act(async () => { resolveLoad(); await Promise.resolve(); });   // onerror resolves too
    expect(banner()).toBeNull();
  });

  it('the chapter body names the edition its words are in, for a copied reference (rs1), and so do each verse, for its marks, and the read-along, for its numbers', async () => {
    globalThis.HighlightableText = ({ text, edition }) => <span data-edition={edition}>{text}</span>;
    const { container } = render(view({ bibleAudio: { volKey: 'bible-brm-kjv' } }));
    const shown = () => ['translation', 'edition', 'read'].map((said) => container.querySelector(said === 'translation' ? '.chapter-body' : `[data-${said}]`).getAttribute('data-' + said));
    expect(shown()).toEqual(['nkjv', 'nkjv', 'nkjv']);         // still downloading: the words are NKJV
    await landKjv();
    expect(shown()).toEqual(['kjv', 'kjv', 'kjv']);
  });

  it('far down a chapter the verse he is at stays where it was when the other words come', async () => {
    const verses = (/** @type {string} */ ed, /** @type {string} */ words) => [15, 16, 17].map((n) => ({ n, text: words.repeat(20) + n + ed }));
    const ch = { num: 3, title: 'Ch 3', sections: [{ heading: null, verses: verses('nkjv', 'word ') }] };
    globalThis.HighlightableText = ({ text, hlKey }) => <p data-hl-key={hlKey}>{text}</p>;
    globalThis.ScreenLayout = ({ children }) => <div className="screen-scroll">{children}</div>;
    // Each verse as tall as it has letters.
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(/** @this {Element} */ function () {
      const at = [...document.querySelectorAll('p[data-hl-key]')], i = at.indexOf(this), sc = document.querySelector('.screen-scroll');
      const top = i < 0 ? 0 : at.slice(0, i).reduce((y, e) => y + e.textContent.length, 0) - sc.scrollTop, height = i < 0 ? 800 : this.textContent.length;
      return { top, bottom: top + height, height, left: 0, right: 300, width: 300 };
    });
    Range.prototype.getClientRects = function () { const r = this.startContainer.parentElement.getBoundingClientRect(); return [{ ...r, height: 20, bottom: r.top + 20 }, { ...r, height: 20, top: r.bottom - 20 }]; };
    try {
      render(<BibleChapterView book={{ ...JOHN, chapters: [ch] }} chapter={ch} translation="nkjv" theme="dark" markAsReadEnabled={false} onNavigate={() => {}} />);
      const sc = document.querySelector('.screen-scroll'), top = () => document.querySelector('[data-hl-key="bible:john:3:16"]').getBoundingClientRect().top;
      sc.scrollTop = 130;
      const was = top();
      globalThis.BIBLE_KJV = { john: { 3: verses('kjv', 'longer words ') } }; _translationLoaded.kjv = true;
      await act(async () => { resolveLoad(); await Promise.resolve(); });
      expect(document.body.textContent).toContain('longer words');
      expect([sc.scrollTop > 130, top()]).toEqual([true, was]);
    } finally { spy.mockRestore(); delete Range.prototype.getClientRects; }
  });

  it('the reader\'s own translation switch cannot free the edition under the mounted chapter', async () => {
    const { unmount } = render(view());
    await landKjv();
    releaseTranslationsExcept('nkjv');                 // what use-translation-loader runs on a switch
    expect(globalThis.BIBLE_KJV).toBeTruthy();
    expect(banner()).not.toBeNull();
    unmount();
    releaseTranslationsExcept('nkjv');                 // nobody shows it now: freed
    expect(globalThis.BIBLE_KJV).toBeUndefined();
  });
});

/* RC.12 (UX sweep 2026-10-22): the hero line is the only sign of the switch, and a Listen started mid-chapter has it
   off-screen. Each switch says so once in a polite toast: KJV on, and the reader's own edition back on Close. */
describe('BibleChapterView — the edition switch is announced (RC.12)', () => {
  const toast = () => {
    const el = document.getElementById('vot-toast-audio');
    return el && el.classList.contains('show') ? el.textContent : null;
  };
  it('toasts as the KJV text arrives, and again when the recording closes', async () => {
    const { rerender } = render(view());
    expect(toast()).toBeNull();                        // still downloading: nothing switched yet
    await landKjv();
    expect(toast()).toBe('Showing the KJV text, to match the recording.');
    document.getElementById('vot-toast-audio').classList.remove('show');
    recording = '';                                    // Close: the player is idle
    rerender(view());
    expect(toast()).toBe('Back to the NKJV text.');
  });

  /* 2026-12-27: Psalm 119 read in the NET, "Listen from here" at verse 105, Stop: the page stood five verses farther on. */
  it('the line he reads stays where it is as the recording closes', async () => {
    const BOOK = { ...JOHN, chapters: [{ num: 3, title: 'Ch 3', sections: [{ heading: null, verses: [1, 2, 3].map((n) => ({ n, text: 'His own words. '.repeat(20) })) }] }] };
    globalThis.ScreenLayout = ({ children }) => <div className="screen-scroll">{children}</div>;
    globalThis.HighlightableText = ({ text, hlKey }) => <span data-hl-key={hlKey}>{text}</span>;
    const page = () => <BibleChapterView book={BOOK} chapter={BOOK.chapters[0]} translation="nkjv" theme="dark" markAsReadEnabled={false} onNavigate={() => {}} />;
    globalThis.BIBLE_KJV = { john: { 3: [1, 2, 3].map((n) => ({ n, text: 'The words of the recording, which are longer. '.repeat(20) })) } };
    _translationLoaded.kjv = true;
    const { container, rerender } = render(page());
    const col = container.querySelector('.screen-scroll');
    const verse = (n) => col.querySelector('[data-hl-key="bible:john:3:' + n + '"]');
    // one pixel a letter: a verse stands below what the verses before it say
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      const n = this.getAttribute && Number((this.getAttribute('data-hl-key') || '').split(':')[3]);
      if (!n) return { top: 0, bottom: this === col ? 600 : 0, height: this === col ? 600 : 0, left: 0, right: 0, width: 0 };
      let top = -col.scrollTop;
      for (let i = 1; i < n; i++) top += verse(i).textContent.length;
      return { top, bottom: top + this.textContent.length, height: this.textContent.length, left: 0, right: 0, width: 0 };
    });
    expect(verse(3).textContent).toMatch(/^The words/);
    col.scrollTop = verse(1).textContent.length + verse(2).textContent.length;   // verse 3 at the top of the screen
    recording = '';
    rerender(page());
    expect(verse(3).textContent).toMatch(/^His own/);
    expect(verse(3).getBoundingClientRect().top).toBe(0);
    vi.restoreAllMocks();
  });

  it('a chapter that opens already in KJV leaves it to the hero line', () => {
    globalThis.BIBLE_KJV = { john: { 3: [{ n: 16, text: 'For God so loved (kjv)' }] } };
    _translationLoaded.kjv = true;
    render(view());
    expect(banner()).not.toBeNull();
    expect(toast()).toBeNull();
  });

  it('the voice going on to the next book says nothing on the page that turns away, and does on one that stays', async () => {
    const { AudioPlayer } = await import('../../utils/audio-player.js');
    const page = (active) => (
      <OnStrip active={active}><BibleChapterView book={JOHN} chapter={JOHN.chapters[0]} translation="nkjv" theme="dark"
        markAsReadEnabled={false} /></OnStrip>
    );
    const goOn = async () => {                          // John's recording has ended and Acts has begun
      const r = render(page(true));
      await landKjv();
      document.getElementById('vot-toast-audio').classList.remove('show');
      vi.spyOn(AudioPlayer, 'getState').mockReturnValue({ ...AudioPlayer.getState(), status: 'playing' });
      recording = '';
      r.rerender(page(true));
      expect(toast()).toBeNull();
      return r;
    };
    vi.useFakeTimers();
    try {
      const turned = await goOn();
      turned.rerender(page(false));                     // the turn: Acts 1 is read now, in the KJV as well
      act(() => { vi.advanceTimersByTime(5000); });
      expect(toast()).toBeNull();
      cleanup(); recording = 'kjv'; vi.restoreAllMocks();
      await goOn();                                     // "Turn the Page with the Audio" is off
      act(() => { vi.advanceTimersByTime(1600); });
      expect(toast()).toBe('Back to the NKJV text.');
    } finally { vi.useRealTimers(); vi.restoreAllMocks(); }
  });

  it('a plan day\'s Listen that has ended says nothing on the page that turns to "Day 5 is done"', async () => {
    const { AudioPlayer } = await import('../../utils/audio-player.js');
    const page = (active) => (
      <OnStrip active={active}><BibleChapterView book={JOHN} chapter={JOHN.chapters[0]} translation="nkjv" theme="dark"
        markAsReadEnabled={false} /></OnStrip>
    );
    const r = render(page(true));
    await landKjv();
    document.getElementById('vot-toast-audio').classList.remove('show');
    vi.useFakeTimers();
    vi.spyOn(AudioPlayer, 'finished').mockReturnValue(/** @type {any} */ ({ portion: true }));
    try {
      recording = '';                                   // the player is idle, and what ended is still named
      r.rerender(page(true));
      expect(toast()).toBeNull();
      r.rerender(page(false));
      act(() => { vi.advanceTimersByTime(5000); });
      expect(toast()).toBeNull();
    } finally { vi.useRealTimers(); vi.restoreAllMocks(); }
  });

  it('a page beside the one being read never speaks', async () => {
    render(
      <OnStrip active={false}><BibleChapterView book={JOHN} chapter={JOHN.chapters[0]} translation="nkjv" theme="dark"
        markAsReadEnabled={false} /></OnStrip>,
    );
    await landKjv();
    expect(toast()).toBeNull();
  });
});

/* FIXC (REVIEW-readers 3): with the book's recording loaded, a translation picked from the pill or the ⋯ menu did
   nothing: the words followed the voice whatever was picked. The pick now shows, while that recording stays loaded. */
describe('BibleChapterView — a translation picked over a loaded recording shows at once', () => {
  it('the hero line\'s "Read in NKJV" returns to the reader\'s own edition, setting untouched', async () => {
    // its own book: a pick holds per book and recording for the module's life, and the ⋯ test below picks John's
    const MARK = { id: 'mark', title: 'Mark', chapters: [{ num: 1, title: 'Ch 1', sections: [{ heading: null, verses: [
      { n: 1, text: 'The beginning (nkjv)' },
    ] }] }] };
    const markView = () => (
      <BibleChapterView book={MARK} chapter={MARK.chapters[0]} translation="nkjv" theme="dark"
        markAsReadEnabled={false} onNavigate={() => {}} />
    );
    const { rerender } = render(markView());
    globalThis.BIBLE_KJV = { mark: { 1: [{ n: 1, text: 'The beginning (kjv)' }] } };
    _translationLoaded.kjv = true;
    await act(async () => { resolveLoad(); await Promise.resolve(); });
    expect(screen.getByText('The beginning (kjv)')).toBeTruthy();
    const back = document.querySelector('.hero-audio-own');
    expect(back.textContent).toBe('Read in NKJV');
    expect(document.querySelector('.rd-trans-pill')).toBeNull();   // Corbin 11-16: no picker in the header
    act(() => { fireEvent.click(back); });
    rerender(markView());
    expect(screen.getByText('The beginning (nkjv)')).toBeTruthy();
    expect(banner()).toBeNull();
    expect(document.getElementById('vot-toast-audio').textContent).toBe('Back to the NKJV text.');
  });

  it('the ⋯ menu\'s pick (vot:translation-pick): the reader\'s edition replaces the recording\'s, and says so', async () => {
    const { rerender } = render(view());
    await landKjv();
    expect(screen.getByText('For God so loved (kjv)')).toBeTruthy();
    act(() => { document.dispatchEvent(new CustomEvent('vot:translation-pick')); });
    rerender(view());
    expect(screen.getByText('For God so loved (nkjv)')).toBeTruthy();
    expect(banner()).toBeNull();
    expect(document.getElementById('vot-toast-audio').textContent).toBe('Back to the NKJV text.');
  });

  it('his own Bible, its words still on their way as the recording\'s text goes: the notice waits for them and names it', async () => {
    globalThis.TRANSLATION_OPTIONS.push({ id: 'ylt', label: 'YLT', desc: 'x' });
    const own = () => view({ translation: 'ylt' });
    const { rerender } = render(own());
    await landKjv();
    const said = () => document.getElementById('vot-toast-audio').textContent;
    act(() => { document.dispatchEvent(new CustomEvent('vot:translation-pick')); rerender(own()); });
    expect(said()).toBe('Showing the KJV text, to match the recording.');
    globalThis.BIBLE_YLT = { john: { 3: [{ n: 16, text: 'For God so loved (ylt)' }] } }; _translationLoaded.ylt = true;
    try {
      rerender(own());                                 // the app draws again when they are here (use-translation-loader)
      expect(screen.getByText('For God so loved (ylt)')).toBeTruthy();
      expect(said()).toBe('Back to the YLT text.');
    } finally { delete globalThis.BIBLE_YLT; delete _translationLoaded.ylt; }
  });

  it.each(['web', 'kjv'])('another Bible picked there (%s) is no way back: nothing is said, neither of it nor of the NKJV that stands in for it', async (own) => {
    const { rerender } = render(view());
    await landKjv();
    const said = document.getElementById('vot-toast-audio').textContent;
    act(() => { document.dispatchEvent(new CustomEvent('vot:translation-pick')); rerender(view({ translation: own })); });
    rerender(view({ translation: own }));
    expect(banner()).toBeNull();
    expect(document.getElementById('vot-toast-audio').textContent).toBe(said);
  });
});

describe('BibleChapterView — where a landing sends the recording', () => {
  it.each([[[17], ':17'], [[16, 17], 'none']])('verses %j of a chapter of two: %s', (verses, seek) => {
    const chapter = { ...JOHN.chapters[0], sections: [{ heading: null, verses: [{ n: 16, text: 'a' }, { n: 17, text: 'b' }] }] };
    const { container } = render(view({ chapter, bibleAudio: { volKey: 'bible-brm-kjv' }, surpriseAnchor: { type: 'verse', verses } }));
    expect(container.querySelector('[data-seek]').getAttribute('data-seek')).toContain(seek);
  });
});
