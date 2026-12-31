/* ScripturesHome — the Bible's own page (12-22): one testament's books under their groups, the other a tap away, and the
   chapter the reader left open. */

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { ScripturesHome, forgetTestament } from './ScripturesHome.jsx';
import { StudyIntroduction } from '../components/StudyIntroduction.jsx';
import { BgDrawContext } from '../components/bg-draw.js';
import { setReadingHost } from '../../utils/reading-list.js';
import { _forgetViewsForTests, keepView } from '../../utils/tab-view.js';
import { OfflineEditions } from '../../utils/offline-editions.js';

const GENRES = {
  ot: [{ id: 'law', label: 'The Law', books: [{ id: 'genesis', title: 'Genesis' }, { id: 'exodus', title: 'Exodus' }] }],
  nt: [{ id: 'gospels', label: 'Gospels', books: [{ id: 'matthew-plain', title: 'Matthew' }, { id: 'john', title: 'John' }] }, { id: 'acts', label: 'Acts', books: [{ id: 'acts', title: 'Acts' }] }],
};

beforeEach(() => {
  window.SCRIPTURE_GENRES = GENRES;
  window.ScreenLayout = ({ children, utility }) => <div data-bar={utility.heroTitle}>{children}</div>;
  window.__loadBibleCorpus = vi.fn(() => Promise.resolve());
});
afterEach(() => {
  cleanup(); forgetTestament();
  for (const g of ['SCRIPTURE_GENRES', 'ScreenLayout', '__loadBibleCorpus']) delete window[g];
});

const renderAt = (extra = {}) => render(<ScripturesHome onSelect={() => {}} onBack={() => {}} onSearch={() => {}} translation="nkjv" {...extra} />);
const books = (c) => [...c.querySelectorAll('.book-cell')].map((e) => e.textContent);
const JOHN = { type: 'chapter', bookId: 'john', bookTitle: 'John', chapterNum: 3, ts: 1 };

describe('ScripturesHome — every book of a testament, one tap away', () => {
  it('opens on the Old Testament, its books under their group; a book opens with the group cleared', () => {
    const onSelect = vi.fn();
    const { container, getByRole } = renderAt({ onSelect });
    expect(getByRole('heading', { level: 1, name: 'The Bible' })).toBeTruthy();
    expect(getByRole('heading', { level: 2, name: 'The Law' })).toBeTruthy();
    expect(books(container)).toEqual(['Genesis', 'Exodus']);
    act(() => { fireEvent.click(getByRole('button', { name: 'Exodus' })); });
    expect(onSelect).toHaveBeenCalledWith('exodus', true);
    expect(window.__loadBibleCorpus).toHaveBeenCalledTimes(1);
  });

  it('a group of one book stands with the group before it, under both names, and is said once', () => {
    const { container, getByRole, getAllByText } = renderAt();
    act(() => { fireEvent.click(getByRole('radio', { name: 'New Testament' })); });
    expect([...container.querySelectorAll('h2')].map((e) => e.textContent)).toEqual(['Gospels & Acts']);
    expect(books(container)).toEqual(['Matthew', 'John', 'Acts']);
    expect(getAllByText('Acts')).toHaveLength(1);
  });

  it('opens on the testament of the chapter last read, until the reader picks the other, which then holds', () => {
    const first = renderAt({ history: [{ type: 'letter' }, JOHN] });
    expect(books(first.container)).toEqual(['Matthew', 'John', 'Acts']);
    act(() => { fireEvent.click(first.getByRole('radio', { name: 'Old Testament' })); });
    expect(books(first.container)).toEqual(['Genesis', 'Exodus']);
    cleanup();
    expect(books(renderAt({ history: [JOHN] }).container)).toEqual(['Genesis', 'Exodus']);
  });

  it('after the Matthew Study Bible it is still the testament of the Bible chapter Continue names; with none, the New', () => {
    const study = { type: 'chapter', bookId: 'matthew', bookTitle: 'Matthew', chapterNum: 5, ts: 2 };
    const { container } = renderAt({ history: [study, { ...JOHN, bookId: 'genesis', bookTitle: 'Genesis' }], onContinue: () => {} });
    expect(container.querySelector('.sty-next .ui-row-title').textContent).toBe('Genesis 3');
    expect(books(container)).toEqual(['Genesis', 'Exodus']);
    cleanup();
    expect(books(renderAt({ history: [study] }).container)).toEqual(['Matthew', 'John', 'Acts']);
  });

  it('a reload keeps the testament he picked, in this tab', async () => {
    let tab = { id: 't1', screen: 'scriptures-home' };
    setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
    try {
      const first = renderAt();
      act(() => { fireEvent.click(first.getByRole('radio', { name: 'New Testament' })); });
      await new Promise((r) => setTimeout(r, 330));
      cleanup(); forgetTestament(); _forgetViewsForTests(); tab = JSON.parse(JSON.stringify(tab));
      expect(books(renderAt().container)).toEqual(['Matthew', 'John', 'Acts']);
    } finally { setReadingHost(null); _forgetViewsForTests(); }
  });

  it('a tab left as it opened stays on that testament, whatever is picked in another tab since', () => {
    let tab = { id: 'a', screen: 'scriptures-home' };
    setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
    try {
      renderAt(); cleanup();
      tab = { id: 'b', screen: 'scriptures-home' };
      const other = renderAt();
      act(() => { fireEvent.click(other.getByRole('radio', { name: 'New Testament' })); });
      cleanup();
      tab = { id: 'a', screen: 'scriptures-home' };
      expect(books(renderAt().container)).toEqual(['Genesis', 'Exodus']);
    } finally { setReadingHost(null); _forgetViewsForTests(); }
  });

  it('drawn for another tab\'s card, it is as that tab was left, not as the one on screen; so is the study Bible\'s introduction', () => {
    setReadingHost({ tab: () => ({ id: 'on-screen', screen: 'scriptures-home' }), patch: () => {} });
    const drawn = (views, page) => render(<BgDrawContext.Provider value={{ restore: null, views }}>{page}</BgDrawContext.Provider>).container;
    const bible = <ScripturesHome onSelect={() => {}} onBack={() => {}} translation="nkjv" />;
    const intro = <StudyIntroduction preface={{ title: 'Introduction', blocks: [{ segments: [{ t: 'text', v: 'One' }] }, { segments: [{ t: 'text', v: 'Two' }] }] }} onInAppLink={() => {}} />;
    try {
      keepView('scriptures-home', { half: 'ot' });
      expect(books(drawn({ 'scriptures-home': { half: 'nt' } }, bible))).toEqual(['Matthew', 'John', 'Acts']);
      expect(drawn({ 'matthew-idx': { intro: true } }, intro).textContent).toContain('Two');
      keepView('matthew-idx', { intro: true });
      expect(drawn({}, intro).textContent).not.toContain('Two');
    } finally { setReadingHost(null); _forgetViewsForTests(); }
  });

  it('a tab left on a group, from before the groups moved in here, opens on that group\'s testament, until he picks the other', () => {
    setReadingHost({ tab: () => ({ id: 't1', screen: 'scriptures-home', genreId: 'gospels' }), patch: () => {} });
    try {
      const page = renderAt({ group: 'gospels' });
      expect(books(page.container)).toEqual(['Matthew', 'John', 'Acts']);
      act(() => { fireEvent.click(page.getByRole('radio', { name: 'Old Testament' })); });
      cleanup();   // to another tab and back
      expect(books(renderAt({ group: 'gospels' }).container)).toEqual(['Genesis', 'Exodus']);
    } finally { setReadingHost(null); _forgetViewsForTests(); }
  });

  it('Continue is the newest Bible chapter, whatever was read since (a study, the Matthew Study Bible); none without History', () => {
    const onContinue = vi.fn();
    const { container } = renderAt({ history: [{ type: 'study-chapter', studyTitle: 'Purity', chapterNum: 1 }, { type: 'chapter', bookId: 'matthew', bookTitle: 'Matthew', chapterNum: 5 }, JOHN], onContinue });
    const card = container.querySelector('.sty-next');
    expect(card.querySelector('.ui-row-title').textContent).toBe('John 3');
    act(() => { fireEvent.click(card); });
    expect(onContinue).toHaveBeenCalledWith(JOHN);
    cleanup();
    expect(renderAt({ history: null, onContinue }).container.querySelector('.sty-next')).toBeNull();
  });

  /* Judged by the Bible's own rows alone, a letter read in between is not seen, and a chapter he opened himself passes for one a
     link had once opened: Home would offer John 4, and this card Genesis 5. */
  it('Continue judges a visit by all of the History, as Home does', () => {
    const at = (bookId, bookTitle, chapterNum, more) => ({ type: 'chapter', bookId, bookTitle, chapterNum, ...more });
    const letter = { type: 'letter', letterId: 'watch', volumeScreen: 'vot-one-index', letterTitle: 'Watch', volumeLabel: 'Volume One' };
    const genesis = at('genesis', 'Genesis', 5), look = at('john', 'John', 3, { aside: true }), stayed = at('john', 'John', 3, { aside: false });
    const goesOnWith = (...history) => {
      const { container } = renderAt({ history, onContinue: () => {} });
      const title = container.querySelector('.sty-next .ui-row-title').textContent;
      cleanup();
      return title;
    };
    expect(goesOnWith({ ...stayed, done: true }, look, letter, genesis), 'a link opened it, and he read it').toBe('Genesis 5');
    expect(goesOnWith({ ...JOHN, done: true }, letter, stayed, look, letter, genesis), 'and later he opened it himself').toBe('John 4');
  });
});

describe('ScripturesHome — the translation pill (mw17 A02.1, r-bindex)', () => {
  const OPTS = [{ id: 'nkjv', label: 'NKJV', desc: 'New King James Version — default' }, { id: 'rvr', label: 'RVR1960', desc: 'Reina-Valera 1960 (Español) — Spanish · menus stay in English' }];
  beforeEach(() => {
    window.TRANSLATION_OPTIONS = OPTS;
    window.ReactDOM = ReactDOM;
  });
  afterEach(() => { delete window.TRANSLATION_OPTIONS; });

  it('is a button that opens "Bible translation" and switches the translation', () => {
    const onTranslation = vi.fn();
    const { getByRole } = renderAt({ onTranslation });
    const btn = getByRole('button', { name: /Bible translation: .*Change/ });
    expect(btn.textContent).toContain('NKJV');
    act(() => { fireEvent.click(btn); });
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog && dialog.textContent).toMatch(/Bible translation/);
    expect(dialog.textContent).toContain('The default');
    const rvr = [...dialog.querySelectorAll('button')].find((b) => /Reina-Valera/.test(b.textContent));
    expect(rvr.textContent).toContain('RVR1960');
    act(() => { fireEvent.click(rvr); });
    expect(onTranslation).toHaveBeenCalledWith('rvr');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('says whose words the Bible shows while the picked translation is not on this phone', async () => {
    const sw = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', { value: { controller: {} }, configurable: true });
    vi.stubGlobal('caches', { match: async () => undefined });
    try {
      const { getByRole } = renderAt({ onTranslation: () => {}, translation: 'rvr' });
      await act(async () => { await OfflineEditions.check(); });
      const pill = getByRole('button', { name: 'Bible translation: Reina-Valera 1960 (Español) · NKJV until it downloads. Change' });
      expect(pill.querySelector('.rd-trans-name').textContent).toMatch(/^Reina-Valera.* · NKJV until it downloads$/);
    } finally {
      vi.unstubAllGlobals(); OfflineEditions._reset();
      if (sw) Object.defineProperty(navigator, 'serviceWorker', sw); else delete /** @type {any} */ (navigator).serviceWorker;
    }
  });

  it('stays plain text without a writer', () => {
    const { container } = renderAt();
    expect(container.querySelector('span.rd-trans-pill')).not.toBeNull();
    expect(container.querySelector('button.rd-trans-pill')).toBeNull();
  });
});
