// @ts-nocheck — free-var globals installed on window, same shape as VolumesHome.counts.test.jsx
/* AnswersHome / AnswersShelf / AnswersMedia — the Answers browse screens on the real corpus and its
   sidecars (AOGCG final design f01-f06, f12, f13; Browse stage 2026-10-22). */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { _resetDeviceWord } from '../../utils/device-word.js';
import { render, cleanup, fireEvent, screen, act, within } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { AnswersHome, resetAnswersLanding, openAnswersLandingFromSearch } from './AnswersHome.jsx';
import { answersFromSearch, setAnswersFromSearch } from '../../utils/answers-from-search.js';
import { AnswersShelf } from './AnswersShelf.jsx';
import { AnswersMedia } from './AnswersMedia.jsx';
import { passageCopy } from '../../utils/passage-copy.js';
import { useFocusTrap } from '../../hooks/use-focus-trap.js';
import { answersMediaIndex, answersShelfByKey, answersCopiedOn } from '../../utils/answers-browse.js';
import { answersSiteOrder } from '../../utils/answers-site.js';
import { setReadingHost } from '../../utils/reading-list.js';
import { _forgetViewsForTests } from '../../utils/tab-view.js';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const ctx = {};
runInNewContext(readFileSync(resolve(DATA, 'answers.js'), 'utf8') + ';this.SITE=ANSWERS_SITE_META;', ctx);
runInNewContext(readFileSync(resolve(DATA, 'answers-meta.js'), 'utf8') + ';this.META=ANSWERS_META;', ctx);
// What screen-routes hands the browse screens: the whole array, the Main Page (last) included.
const ANSWERS = ctx.ANSWERS;
const SITE = ctx.SITE;

const GLOBALS = ['ScreenLayout', 'SheetHandle', 'useFocusTrap', 'ReactDOM', 'ANSWERS_META'];
let navProps, layoutClass;
/** The bar as TopBar draws it, as far as these screens use it: Back, and the field or the title. */
const bar = (u) => { navProps = u; return <div><button type="button" data-testid="nav-back" onClick={u.onBack}>{u.backLabel}</button>{u.field || (u.title ? <h1>{u.title}</h1> : null)}</div>; };
/** The app's tab, which keeps what the landing shows. */
let tab;
/** The page goes, and comes back with what the tab was given. */
const reload = async () => { await act(() => new Promise((r) => setTimeout(r, 330))); cleanup(); tab = JSON.parse(JSON.stringify(tab)); _forgetViewsForTests(); };
beforeEach(() => {
  tab = { id: 't1', screen: 'answers-home' };
  setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
  resetAnswersLanding();
  try { localStorage.clear(); } catch (_e) { /* */ }
  navProps = null;
  window.ScreenLayout = ({ utility, children, className }) => { layoutClass = className; return <div>{bar(utility)}{children}</div>; };
  window.SheetHandle = ({ onClose, glyph }) => <button type="button" onClick={onClose} aria-label="Close">{glyph || '‹'}</button>;
  window.useFocusTrap = () => ({ current: null });
  window.ReactDOM = ReactDOM;
  window.ANSWERS_META = ctx.META;
});
afterEach(() => { cleanup(); for (const g of GLOBALS) delete window[g]; delete window.__screenBack; delete window.__closeSheet; setReadingHost(null); _forgetViewsForTests(); });

const noop = () => {};
// The mockups' sample state (spec 1.3): seven topics read, Regarding Patience finished last.
const READ = new Set(['god-speaks-about-the-sabbath', 'answers-the-volumes-of-truth', 'the-name-of-the-lord',
  'regarding-the-mistranslation-and-misinterpretation-of-the-scriptures', 'regarding-the-ten-commandments',
  'regarding-hell-and-eternal-torment', 'regarding-patience']);
const base = { entries: ANSWERS, site: SITE, isRead: (id) => READ.has(id), pathOn: true, pathLast: 'regarding-patience',
  onBack: noop, onSearch: noop, onHistory: noop, onSettings: noop, theme: 'dark', onThemeChange: noop, onOpenTopic: noop };
// Counted in the data, so a topic or a link the site adds needs no edit here.
const TOPICS = ANSWERS.length - 1;   // all but the Main Page
const texts = (sel, root = document) => [...root.querySelectorAll(sel)].map((n) => n.textContent);
const NB = (s) => s.replace(/\u00a0/g, ' ').replace(/ {2,}/g, ' ');
const field = () => screen.getByLabelText('Search Answers');

describe('AnswersHome — the landing (0125: ask, then browse)', () => {
  // lw-check-a11y: the magnifier only focuses the field beside it; as a button named "Search" it doubled the
  // top bar's Search (which opens the app's search) for a screen reader and took a Tab stop.
  it('the magnifier beside the field is not a second "Search" button', () => {
    render(<AnswersHome {...base} />);
    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
    expect(field()).toBeTruthy();
  });

  it('Browse: Start here, the tablets, the thirteen groups closed, then the index, Charts and videos, Saved answers', () => {
    render(<AnswersHome {...base} />);
    const panel = document.querySelector('.ans-landing-b');
    expect(texts('.ans-sechead .ans-h2', panel)).toEqual(['Browse', 'The Ten Commandments', 'Topics']);
    expect(screen.getByRole('button', { name: 'A–Z' }).closest('.ans-browse-head')).toBeTruthy();
    expect(texts('.ans-tablet .ans-num')).toEqual(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']);
    // Corbin 11-28 22:06: "Get rid of the list of the number of topics": the tablet carries no count, in words or in
    // its name; a lone chevron still says it opens something
    expect(document.querySelectorAll('.ans-tablet .ans-row-sub').length).toBe(0);
    for (const t of document.querySelectorAll('.ans-tablet')) {
      expect(t.textContent).not.toMatch(/topic/);
      expect(t.getAttribute('aria-label')).not.toMatch(/topic/);
      expect(t.querySelectorAll('.ans-tablet-go .ans-chev').length).toBe(1);
    }
    // the thirteen: the site's Other Topics, then its twelve numbered groups by our short names; no counts, all closed
    expect(texts('.ans-group-row .ans-row-title', panel)).toEqual(['The Lord and His Word', 'Signs of this generation', 'Prophets, witnesses & gifts',
      'The nations', 'The churches', 'Scripture & doctrine', 'Holy Days, cross & resurrection', 'Forgiveness to salvation', 'The end & the Kingdom',
      'Warfare, sin, death & judgment', 'The walk of faith', 'Body, marriage & family', 'People of the Bible & creation']);
    expect(panel.querySelectorAll('.ans-group-row .ans-row-sub').length).toBe(0);
    expect([...panel.querySelectorAll('.ans-group-row')].every((b) => b.getAttribute('aria-expanded') === 'false')).toBe(true);
    expect(panel.querySelector('.ans-group-topics')).toBeNull();
    expect(texts('.ans-more-rows .ans-row-title', panel)).toEqual(['False Doctrines Within the Churches (Index)', 'Charts and videos', 'Saved answers']);
    expect(NB(panel.querySelector('.ans-more-rows .ans-row-sub').textContent)).toBe('46 categories');
    expect(NB(screen.getByRole('button', { name: /^Charts and videos/ }).getAttribute('aria-label'))).toBe('Charts and videos, 2 charts, 4 videos, 11 playlists and more');
    // the site's Main Page is Start here, once; no tabs, no jump chips, no Start here card
    expect(texts('.ans-row-title', panel)).not.toContain('Main Page');
    expect(document.querySelector('[role="tab"], .ans-jump-strip, .ans-start, .ans-two')).toBeNull();
    expect(document.body.textContent).not.toMatch(/Most spoken of|Browse by subject|Every Topic, A–Z|The End of This Age|short names are ours|Not in the site’s menu/);
  });

  it('a group opens in place to its topics\' plain names, one at a time; Read all N in order is its last line', () => {
    const onOpenTopic = vi.fn();
    render(<AnswersHome {...base} onOpenTopic={onOpenTopic} />);
    const row = (t) => screen.getByText(t, { selector: '.ans-group-row .ans-row-title' }).closest('button');
    fireEvent.click(row('Scripture & doctrine'));
    expect(row('Scripture & doctrine').getAttribute('aria-expanded')).toBe('true');
    const list = document.getElementById(row('Scripture & doctrine').getAttribute('aria-controls'));
    expect(list.querySelectorAll('.ans-group-topic').length).toBe(9);
    expect(document.querySelector('.ans-group .ans-read')).toBeNull();                  // what has been read is not marked in a list (Corbin 12-22)
    expect(list.querySelector('.ans-group-topic .ans-lead')).toBeTruthy();              // "Regarding" dimmed
    expect(list.querySelector('.ans-group-topic .ans-row-sub')).toBeNull();             // plain names, no counts
    // intuit-fix #41: each name wears the › every other row that opens a page wears, so it reads as a door
    expect(list.querySelectorAll('.ans-group-topic .ans-chev').length).toBe(9);
    fireEvent.click(list.querySelector('.ans-group-topic'));
    expect(onOpenTopic).toHaveBeenLastCalledWith(expect.any(String), null, 'Scripture & doctrine');
    fireEvent.click(within(list).getByText('Read all 9 in order'));
    const [first] = onOpenTopic.mock.calls[onOpenTopic.mock.calls.length - 1];
    expect(READ.has(first)).toBe(false);                                                 // some read: the first one not read
    fireEvent.click(row('The nations'));
    expect(document.querySelectorAll('.ans-group-topics').length).toBe(1);
    expect(row('Scripture & doctrine').getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(row('The nations'));
    expect(document.querySelector('.ans-group-topics')).toBeNull();
  });

  it('the open group and the page\'s scroll come back from a topic; entering from Home starts afresh', () => {
    window.ScreenLayout = ({ utility, children }) => <div className="screen-scroll">{bar(utility)}{children}</div>;
    let top = 0;
    const scrollTop = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    Object.defineProperty(Element.prototype, 'scrollTop', { configurable: true, get: () => top, set: (v) => { top = v; } });
    try {
      const first = render(<AnswersHome {...base} />);
      fireEvent.click(screen.getByText('The churches', { selector: '.ans-group-row .ans-row-title' }));
      top = 900;
      act(() => { document.querySelector('.screen-scroll').dispatchEvent(new Event('scroll')); });
      first.unmount();
      top = 0;
      const second = render(<AnswersHome {...base} />);
      expect(screen.getByText('The churches', { selector: '.ans-group-row .ans-row-title' }).closest('button').getAttribute('aria-expanded')).toBe('true');
      expect(top).toBe(900);
      second.unmount();
      resetAnswersLanding();
      top = 0;
      render(<AnswersHome {...base} />);
      expect(document.querySelector('.ans-group-topics')).toBeNull();
      expect(top).toBe(0);
    } finally {
      if (scrollTop) Object.defineProperty(Element.prototype, 'scrollTop', scrollTop);
    }
  });

  it('the reading path is the first row: Continue in the site\'s order, Start here, or nothing read when it is off', () => {
    const first = render(<AnswersHome {...base} />);
    const path = () => document.querySelector('.ans-start-row');
    expect(path().querySelector('.ans-row-title').textContent).toBe('Continue: Regarding Faith');
    // where Regarding Faith stands in the site's order, the Main Page and the False Doctrines index left out
    const order = answersSiteOrder(ANSWERS).map((e) => e.id);
    expect(NB(path().querySelector('.ans-row-sub').textContent)).toBe(order.indexOf('regarding-faith') + ' of ' + (order.length - 1) + ' topics · in the site’s order');
    first.unmount();
    const second = render(<AnswersHome {...base} isRead={() => false} pathLast={null} />);
    expect(path().querySelector('.ans-row-title').textContent).toBe('Start here');
    expect(NB(path().querySelector('.ans-row-sub').textContent)).toBe('Introduction · 12 min');
    second.unmount();
    render(<AnswersHome {...base} pathOn={false} />);
    expect(path().querySelector('.ans-row-title').textContent).toBe('Start here');
    expect(document.querySelector('.ans-read')).toBeNull();
  });

  it('three questions in one running line, then More questions; Surprise me is the sheet\'s first row', () => {
    const onOpenTopic = vi.fn();
    render(<AnswersHome {...base} onOpenTopic={onOpenTopic} />);
    const line = document.querySelector('.ans-ask .ans-qs');
    expect(line.tagName).toBe('P');                                                      // inline text, no flex box (10-21)
    expect(texts('button', line)).toEqual(['…the Sabbath?', '…the Trinity?', '…hell?', 'More questions']);
    expect(document.querySelector('.ans-ask .ans-chip')).toBeNull();
    fireEvent.click(screen.getByText('…the Trinity?'));
    expect(onOpenTopic).toHaveBeenLastCalledWith('regarding-the-trinity', null, 'Answers');
    expect(document.body.textContent).not.toMatch(/Answer of the day|Read in context/);
    fireEvent.click(screen.getByText('More questions'));
    const rows = [...screen.getByRole('dialog').querySelectorAll('.ans-row')];
    expect(rows.length).toBe(13);
    expect(rows[0].querySelector('.ans-row-title').textContent).toBe('Surprise me');
    fireEvent.click(rows[0]);
    expect(screen.queryByRole('dialog')).toBeNull();
    const [id, para, from] = onOpenTopic.mock.calls[onOpenTopic.mock.calls.length - 1];
    const e = ANSWERS.find((x) => x.id === id);
    expect(e.paragraphs.some((p) => p.text === para && p.align === 'justify')).toBe(true);
    expect(from).toBe('Answers');
  });

  // ANS1: the questions finish "What does The Lord say about…"; when the field falls back, the words stand above them
  it('the lead-in line shows exactly when the field falls back to "Search Answers…"', () => {
    const proto = HTMLCanvasElement.prototype;
    const had = proto.getContext;
    const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
    // a phone of 390 px: the field's own padding and lines; Chrome says an input's clientWidth without its padding, Safari with it
    const css = document.head.appendChild(document.createElement('style'));
    css.textContent = '.ans-search-input{padding:0 48px 0 46px;border:1px solid}';
    const inner = vi.spyOn(Element.prototype, 'clientWidth', 'get');
    const run = (room, chrome = true) => {
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return room + 96; } });
      inner.mockImplementation(() => room + (chrome ? 0 : 94));
      const r = render(<AnswersHome {...base} />);
      const out = { ph: field().getAttribute('placeholder'), lead: document.querySelector('.ans-ask-lead') };
      const next = out.lead ? out.lead.nextElementSibling : null;
      out.beforeQs = !!(next && next.classList.contains('ans-qs'));
      out.text = out.lead ? out.lead.textContent : null;
      r.unmount();
      return out;
    };
    try {
      proto.getContext = function getContext() { return { font: '', measureText: (t) => ({ width: t.length * 8 }) }; };
      const narrow = run(150);
      expect(narrow.ph).toBe('Search Answers…');
      expect(narrow.text).toBe('What does The Lord say about…');
      expect(narrow.beforeQs).toBe(true);
      // 0125: narrower still (360 px at text 2.0), "Search…", never a cut "Search Answer…"
      const tight = run(100);
      expect(tight.ph).toBe('Search…');
      expect(tight.text).toBe('What does The Lord say about…');
      for (const chrome of [true, false]) {
        const wide = run(254, chrome);
        expect(wide.ph).toBe('What does The Lord say about…');
        expect(wide.lead).toBeNull();
      }
    } finally {
      proto.getContext = had;
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', /** @type {PropertyDescriptor} */ (own));
      inner.mockRestore(); css.remove();
    }
  });

  it('while answers.js loads, the head, title, tagline, questions and tablets paint; the path, groups and A–Z wait', () => {
    window.ANSWERS_META = undefined;
    render(<AnswersHome {...base} entries={null} site={null} />);
    expect(document.querySelector('h1').textContent).toBe('Answers Only God Can Give');
    expect(document.querySelector('.sty-hero p').textContent).toBe(SITE.tagline);
    expect(document.querySelectorAll('.ans-qs button').length).toBe(4);
    expect(document.querySelectorAll('.ans-tablet').length).toBe(10);
    expect(document.querySelector('.ans-start-row, .ans-group-row')).toBeNull();
    expect(screen.queryByRole('button', { name: 'A–Z' })).toBeNull();
    // ...but its room is kept, so "Browse" does not drop when the topics come (wave two, 12-26)
    expect(document.querySelector('.ans-browse-head .ans-head-link').style.visibility).toBe('hidden');
    cleanup();
    render(<AnswersHome {...base} />);
    expect(document.querySelector('.ans-browse-head .ans-head-link').style.visibility).toBe('');
  });

  // 12-31: on a slow line the first opening is that long: the page under his question was empty for eight seconds
  it('a question typed while answers.js loads: "Searching…", and the way on, then what it finds', () => {
    const drawn = (/** @type {any} */ entries) => <AnswersHome {...base} entries={entries} onSearchLibrary={() => {}} />;
    const r = render(drawn(null));
    fireEvent.change(field(), { target: { value: 'sabath' } });
    expect(texts('.ans-results .ans-count')).toEqual(['Searching…']);
    expect(screen.getByText(/Search everything for “sabath”/)).toBeTruthy();
    r.rerender(drawn(base.entries));
    expect(screen.queryByText('Searching…')).toBeNull();
    expect(texts('.ans-results .ans-row-title')[0]).toBe('God Speaks About The Sabbath');
  });

  // 10-22 sweep, Discovery views 6: before the sidecar lands the index's row has no count to say, so no line under it
  it('before the sidecar, the index row has no line under its name', () => {
    delete window.ANSWERS_META;
    render(<AnswersHome {...base} />);
    const fd = [...document.querySelectorAll('.ans-row')].find((r) => r.querySelector('.ans-row-title').textContent === 'False Doctrines Within the Churches (Index)');
    expect(fd.querySelector('.ans-row-sub')).toBeNull();
  });

  it('Charts and videos and Saved answers open where they say', () => {
    const onOpenMedia = vi.fn(); const onOpenSaved = vi.fn();
    render(<AnswersHome {...base} onOpenMedia={onOpenMedia} onOpenSaved={onOpenSaved} />);
    fireEvent.click(screen.getByText('Charts and videos').closest('button'));
    expect(onOpenMedia).toHaveBeenCalled();
    fireEvent.click(screen.getByText('Saved answers').closest('button'));
    expect(onOpenSaved).toHaveBeenCalled();
    expect(layoutClass).toContain('ans-wide');
  });
});

describe('AnswersHome — A–Z is a mode of the landing (0125 b)', () => {
  it('the Browse head\'s A–Z enters it; Back and By group leave it, and Back then leaves the screen', () => {
    const onBack = vi.fn();
    render(<AnswersHome {...base} onBack={onBack} />);
    fireEvent.click(screen.getByRole('button', { name: 'A–Z' }));
    expect(document.querySelector('.ans-browse-head .ans-h2').textContent).toBe('All topics, A–Z');
    expect(document.querySelectorAll('#ans-panel-az .ans-row').length).toBe(TOPICS);
    let r;
    act(() => { r = window.__screenBack(); });
    expect(r).toBe(true);
    expect(document.querySelector('.ans-browse-head .ans-h2').textContent).toBe('Browse');
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'A–Z' }));
    fireEvent.click(screen.getByTestId('nav-back'));                                     // the bar's back leaves A–Z first
    expect(document.querySelector('.ans-group-row')).toBeTruthy();
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'A–Z' }));
    fireEvent.click(screen.getByRole('button', { name: 'By group' }));
    expect(document.querySelector('.ans-group-row')).toBeTruthy();
    expect(window.__screenBack == null).toBe(true);
    fireEvent.click(screen.getByTestId('nav-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('AnswersHome — the sheets (f03, f01b, f12)', () => {
  it('a tablet opens its commandment: the site\'s heading, the verse, its topics in the site\'s order', () => {
    const onOpenTopic = vi.fn();
    render(<AnswersHome {...base} onOpenTopic={onOpenTopic} />);
    fireEvent.click(screen.getByRole('button', { name: /^2\. You Shall Not Commit Idolatry\.$/ }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('.ans-k').textContent).toBe('The Second Commandment');
    expect(dialog.querySelector('.ans-sh-m').textContent).toBe('2 of 10');
    expect(dialog.querySelector('.ans-h2').textContent).toBe('You Shall Not Commit Idolatry.');
    expect(dialog.querySelector('.ans-verse').textContent).toMatch(/^You shall not make for yourself a carved image—.*earth;$/);
    expect(texts('.ans-row-title', dialog)).toEqual(['God Speaks About Idolatry', 'God Speaks About Materialism', 'Regarding Another Messiah']);
    fireEvent.click(within(dialog).getByText('Idolatry').closest('button'));
    expect(onOpenTopic).toHaveBeenCalledWith('god-speaks-about-idolatry', null, 'Answers');
    // WA2 (a-cmd): step to the next commandment without closing
    fireEvent.click(screen.getByRole('button', { name: /^Next commandment: III/ }));
    expect(screen.getByRole('dialog').querySelector('.ans-k').textContent).toBe('The Third Commandment');
    expect(window.__closeSheet, 'hooks-1: the sheet is on the modal registry, not the legacy slot').toBeUndefined();
    expect(modalRegistry.peek().id).toMatch(/^ans-sheet:/);
    act(() => { modalRegistry.peek().dismiss('back'); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('with the real focus trap, the sheet opens on its name and Back hands focus back to the tablet', () => {
    window.useFocusTrap = useFocusTrap;
    render(<AnswersHome {...base} />);
    const tablet = document.querySelectorAll('.ans-tablet')[5];
    tablet.focus();
    act(() => { fireEvent.click(tablet); });
    const sheet = screen.getByRole('dialog');
    expect(document.activeElement).toBe(within(sheet).getByRole('heading', { level: 2 }));
    act(() => { modalRegistry.peek().dismiss('back'); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(tablet);
  });

  // MERGE8: SHARE1's default for Scripture is the reference alone ("no version number", Corbin 2026-11-11).
  it('a copy of the commandment ends with its reference, once', () => {
    render(<AnswersHome {...base} onGoToRef={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /^6\. You Shall Not Murder\./ }));
    const words = document.createRange();
    words.selectNodeContents(screen.getByRole('dialog').querySelector('.ans-verse'));
    expect(passageCopy(words).text).toBe('"You shall not murder."\n\nExodus 20:13');
  });

  it('the open sheet survives a round trip to a topic (U5)', () => {
    const first = render(<AnswersHome {...base} />);
    fireEvent.click(screen.getByText('More questions'));
    expect(screen.getByRole('dialog').querySelectorAll('.ans-row').length).toBe(13);   // Surprise me, then the twelve
    first.unmount();
    render(<AnswersHome {...base} />);
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Start with a question');
  });

  /* Fix list 11: Surprise me closes the sheet and opens a passage in one tap; the screen unmounted before the
     sheet's save effect saw null, so Back from the passage brought the closed sheet back. */
  it('Back after Surprise me does not bring the closed More questions sheet back (fix list 11)', () => {
    let first;
    const onOpenTopic = vi.fn(() => first.unmount());   // the route leaves Answers in the same tap
    first = render(<AnswersHome {...base} onOpenTopic={onOpenTopic} />);
    fireEvent.click(screen.getByText('More questions'));
    fireEvent.click(screen.getByRole('dialog').querySelector('.ans-row'));   // Surprise me
    expect(onOpenTopic).toHaveBeenCalledTimes(1);
    render(<AnswersHome {...base} />);                     // Back from the passage
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('About shows the site\'s page, its nine Sister Sites word for word, and which words are ours', () => {
    render(<AnswersHome {...base} />);
    fireEvent.click(screen.getByText('About this collection'));
    const d = screen.getByRole('dialog');
    expect(d.querySelector('.ans-about-t').textContent).toBe('About Answers Only God Can Give');
    // WA2 (a-about): the site's own row first, then the Sister Sites, in one card under their head
    const sister = [...d.querySelectorAll('h3')].find((h) => h.textContent === 'Sister Sites');
    const rows = [...sister.parentNode.nextElementSibling.querySelectorAll('a .ans-row-title')].map((n) => n.textContent).slice(1);
    // ANS1 (mock a-about): the official pages by short names, the address under each; the site's full name stays the label
    expect(rows.slice(0, 4)).toEqual(['TheVolumesofTruth.com', 'YouTube channel', 'Facebook page', 'X page']);
    expect(rows.slice(4)).toEqual(SITE.sisterSites.slice(4).map((s) => s.label));
    const yt = [...sister.parentNode.nextElementSibling.querySelectorAll('a')].find((a) => a.textContent.startsWith('YouTube channel'));
    expect(yt.querySelector('.ans-row-sub').textContent).toBe('youtube.com/AnswersOnlyGodCanGive');
    expect(yt.getAttribute('aria-label')).toBe('Answers Only God Can Give YouTube channel, youtube.com/AnswersOnlyGodCanGive');
    // Corbin 11-18: nothing the sheet draws or says calls a page official
    expect(d.textContent).not.toMatch(/official/i);
    for (const el of d.querySelectorAll('[aria-label], [title], [alt]')) {
      for (const at of ['aria-label', 'title', 'alt']) expect(el.getAttribute(at) || '').not.toMatch(/official/i);
    }
    expect(d.textContent).toContain('Copyright © 2004-2024 ~ All Rights Reserved.');
    expect(answersCopiedOn(SITE.capturedAt)).toMatch(/^[A-Z][a-z]{2} \d{1,2}, 20\d\d$/);
    expect(d.textContent).toContain('Copied on\u00a0' + answersCopiedOn(SITE.capturedAt));   // intuit-fix #67 (was "Captured 2026-10-19")
    expect(d.textContent).toContain('The words, headings and order are the site’s.');
    // 0125 C: the self-explanations the screens carried, said once here
    expect(d.textContent).toContain('The site’s “Other Topics” is called The Lord and His Word here.');
    expect(d.textContent).not.toContain('first main word');   // the A–Z list shows its own order; the sheet no longer explains it
    for (const a of d.querySelectorAll('a[href^="http"]')) expect(a.getAttribute('target')).toBe('_blank');
  });
});

describe('AnswersHome — search (f06)', () => {
  it('groups by topic, title matches first then the site\'s order; the header is the sum', () => {
    const onOpenTopic = vi.fn();
    render(<AnswersHome {...base} onOpenTopic={onOpenTopic} />);
    fireEvent.change(field(), { target: { value: 'sabbath' } });
    expect(NB(document.querySelector('.ans-results .ans-sechead .ans-count').textContent)).toBe('73 matches in 22 topics');
    const subs = texts('.ans-results .ans-res .ans-row-sub').map(NB);
    expect(subs[0]).toBe('The Fourth Commandment · 18 of 19 passages match');
    expect(subs[1]).toBe('The Second Commandment · 1 of 18 passages match');
    expect(subs.length).toBe(8);
    expect(document.querySelector('.ans-res mark').textContent).toBe('Sabbath');
    expect(NB(document.querySelector('.ans-hit-src').textContent)).toBe('“You Shall Not Desecrate the Sabbath” · Volume 3 · 3/29/06');
    // the browse column steps aside (CSS: .ans-landing.is-query; on a desktop it stays beside the results)
    expect(document.querySelector('.ans-landing').classList.contains('is-query')).toBe(true);
    expect(document.querySelector('.ans-landing-a .ans-chips')).toBeNull();
    fireEvent.click(screen.getByText('Show 14 more topics'));
    expect(document.querySelectorAll('.ans-results .ans-res').length).toBe(22);
    fireEvent.click(document.querySelector('.ans-res'));
    const [id, anchor, from, section, find] = onOpenTopic.mock.calls[0];
    expect(id).toBe('god-speaks-about-the-sabbath');
    expect(anchor.toLowerCase()).toContain('sabbath');
    expect(from).toBe('Answers');
    // U8: the topic opens on the passage with find-in-topic preset to the query (the words the hit marked)
    expect(section).toBeNull();
    expect(find.label).toBe('sabbath');
    expect(find.terms).toContain('sabbath');
  });

  it('once the main engine\'s index is ready, its order kept to Answers; the box\'s groups before (search200 h8)', async () => {
    const doc = (id) => { const e = ANSWERS.find((x) => x.id === id); return { kind: 'answers', volumeId: 'answers', letterId: id, title: e.title, text: e.paragraphs.map((p) => p.text).join(' ') }; };
    let current = false;
    let answer;
    const search = vi.fn(() => new Promise((res) => { answer = res; }));
    window.VotSearchMini = { isCurrent: () => current, search, matchExcerpt: () => '' };
    try {
      const view = render(<AnswersHome {...base} />);
      // the index is building: the box answers on its own, title matches first
      fireEvent.change(field(), { target: { value: 'sabbath' } });
      expect(search).not.toHaveBeenCalled();
      expect(texts('.ans-results .ans-row-title')[0]).toBe('God Speaks About The Sabbath');
      // ready now: the list he is about to tap stays as it is, though the field's blur draws the page again
      current = true;
      const row = document.querySelector('.ans-results .ans-res');
      fireEvent.focus(field());
      fireEvent.blur(field());
      view.rerender(<AnswersHome {...base} />);
      expect(search).not.toHaveBeenCalled();
      expect(document.querySelector('.ans-results .ans-res')).toBe(row);
      // Enter asks again: nothing is under his finger then
      fireEvent.keyDown(field(), { key: 'Enter' });
      expect(search.mock.calls.map((c) => c[0])).toEqual(['sabbath']);
      search.mockClear();
      // the next words: the title matches while the engine answers, then the engine's order
      fireEvent.change(field(), { target: { value: 'is sunday' } });
      expect(search).toHaveBeenCalledTimes(1);
      fireEvent.change(field(), { target: { value: 'is sunday the sabbath' } });
      expect(search).toHaveBeenCalledTimes(2);
      expect(search.mock.calls[1][0]).toBe('is sunday the sabbath');
      expect(search.mock.calls[1][1].scope).toEqual({ volumeId: 'answers' });
      // the search called off for the query typed over
      expect(search.mock.calls[0][1].signal.aborted).toBe(true);
      expect(document.querySelector('.ans-results .ans-sechead .ans-count').textContent).toBe('Searching…');
      await act(async () => { answer({ results: [doc('regarding-the-holidays-of-men'), doc('god-speaks-about-the-sabbath')].map((d) => ({ doc: d, terms: [] })) }); });
      expect(texts('.ans-results .ans-row-title').slice(0, 2)).toEqual(['Regarding the Holidays of Men', 'God Speaks About The Sabbath']);
      expect(NB(document.querySelector('.ans-results .ans-sechead .ans-count').textContent)).toMatch(/topic/);
    } finally { delete window.VotSearchMini; }
  });

  it('the main engine is asked as the reader set his search: Related words and Skip small words, on or off', () => {
    const search = vi.fn(() => new Promise(() => {}));
    window.VotSearchMini = { isCurrent: () => true, search, matchExcerpt: () => '' };
    const settings = { searchSynonyms: false, searchUseStopWords: false };
    vi.stubGlobal('StateStore', { get: () => ({ settings }) });
    const asked = () => { const o = search.mock.calls.at(-1)[1]; return [o.synonyms !== false, o.useStopWords !== false]; };
    try {
      render(<AnswersHome {...base} />);
      fireEvent.change(field(), { target: { value: 'charity' } });
      expect(asked()).toEqual([false, false]);
      Object.assign(settings, { searchSynonyms: true, searchUseStopWords: undefined });
      fireEvent.change(field(), { target: { value: 'charity to men' } });
      expect(asked()).toEqual([true, true]);
    } finally { vi.unstubAllGlobals(); delete window.VotSearchMini; }
  });

  it('"Nothing in Answers" is not said while the main engine is still on its way: it is waited for, and asked', async () => {
    const e = ANSWERS.find((x) => x.id === 'regarding-the-holy-days-of-god');
    let current = false, end;
    const init = vi.fn(() => new Promise((res, rej) => { end = { res, rej }; }));
    window.VotSearchMini = { isCurrent: () => current, init, matchExcerpt: () => '',
      search: () => Promise.resolve({ results: [{ doc: { kind: 'answers', volumeId: 'answers', letterId: e.id, title: e.title, text: e.paragraphs.map((p) => p.text).join(' ') }, terms: [] }] }) };
    const count = () => (document.querySelector('.ans-results .ans-sechead .ans-count') || {}).textContent;
    try {
      const q = 'new moon and sabbath';   // no passage holds all of it
      const first = render(<AnswersHome {...base} />);
      fireEvent.change(field(), { target: { value: q } });
      expect(count()).toBe('Searching…');
      expect(screen.queryByText(/^Nothing in Answers/)).toBeNull();
      expect(init).toHaveBeenCalledTimes(1);
      current = true;
      await act(async () => { end.res(true); });
      expect(texts('.ans-results .ans-row-title')[0]).toBe('Regarding The Holy Days of God');
      first.unmount(); resetAnswersLanding();
      // it cannot be made: then the box's own answer stands
      current = false;
      render(<AnswersHome {...base} />);
      fireEvent.change(field(), { target: { value: q } });
      expect(count()).toBe('Searching…');
      await act(async () => { end.rej(new Error('no index')); });
      expect(screen.getByText('Nothing in Answers for “new moon and sabbath”.')).toBeTruthy();
      // a slip of the pen ("abomnation") has its closest topics at once: on a slow line the wait is a minute long
      fireEvent.change(field(), { target: { value: 'abomnation' } });
      expect(screen.getByText('Closest topics')).toBeTruthy();
      cleanup(); resetAnswersLanding(); init.mockClear();
      render(<AnswersHome {...base} />);
      fireEvent.change(field(), { target: { value: 'abomnation' } });
      expect([count(), init.mock.calls.length, texts('.ans-results .ans-box .ans-row-title')[0]]).toEqual(['Searching…', 1, 'Regarding What is an Abomination to The Lord']);
      // words it finds by itself wait for nothing
      fireEvent.change(field(), { target: { value: 'sabbath' } });
      expect(count()).not.toBe('Searching…');
    } finally { delete window.VotSearchMini; }
  });

  it('marks the subject as he typed it, else its words without the small ones, and the topic a tap opens is searched for the same', () => {
    window.VotSearchData = { STOP_WORDS: new Set(['of', 'the', 'what', 'does', 'say', 'about']) };
    try {
      const onOpenTopic = vi.fn();
      render(<AnswersHome {...base} onOpenTopic={onOpenTopic} />);
      fireEvent.change(field(), { target: { value: 'What does The Lord say about the holidays of men' } });
      const marks = texts('.ans-res mark').map((m) => m.toLowerCase());
      expect(marks).toContain('holidays of men');
      expect(marks).not.toContain('of');
      fireEvent.click(document.querySelector('.ans-res'));
      expect(onOpenTopic.mock.calls[0][4]).toEqual({ terms: ['holidays of men', 'holidays', 'men'], typed: ['holidays', 'men'], label: 'What does The Lord say about the holidays of men' });
    } finally { delete window.VotSearchData; }
  });

  it('Back from a topic finds the list the box made, though the engine is ready by then; Enter asks it', () => {
    let current = false;
    const search = vi.fn(() => new Promise(() => {}));
    window.VotSearchMini = { isCurrent: () => current, search, matchExcerpt: () => '' };
    try {
      const first = render(<AnswersHome {...base} />);
      fireEvent.change(field(), { target: { value: 'sabbath' } });
      const was = texts('.ans-results .ans-row-title');
      current = true;
      first.unmount();                                   // a topic opened, read, and left
      render(<AnswersHome {...base} />);
      expect(field().value).toBe('sabbath');
      expect(search).not.toHaveBeenCalled();
      expect(texts('.ans-results .ans-row-title')).toEqual(was);
      fireEvent.keyDown(field(), { key: 'Enter' });
      expect(search).toHaveBeenCalledTimes(1);
    } finally { delete window.VotSearchMini; }
  });

  it('Back with a question typed clears it before leaving the screen', () => {
    const onBack = vi.fn();
    render(<AnswersHome {...base} onBack={onBack} />);
    fireEvent.change(field(), { target: { value: 'pride' } });
    expect(typeof window.__screenBack).toBe('function');
    act(() => { expect(window.__screenBack()).toBe(true); });
    expect(field().value).toBe('');
    expect(window.__screenBack).toBeFalsy();
    fireEvent.click(screen.getByTestId('nav-back'));
    expect(onBack).toHaveBeenCalled();
  });

  it('remembers the question across a round trip to a topic, until the Home card resets it', () => {
    const first = render(<AnswersHome {...base} />);
    fireEvent.change(field(), { target: { value: 'prayer' } });
    first.unmount();
    render(<AnswersHome {...base} />);
    expect(field().value).toBe('prayer');
    cleanup();
    resetAnswersLanding();
    render(<AnswersHome {...base} />);
    expect(field().value).toBe('');
  });

  it('a reload finds the question, and Back still clears it before it leaves', async () => {
    render(<AnswersHome {...base} />);
    fireEvent.change(field(), { target: { value: 'prayer' } });
    await reload();
    render(<AnswersHome {...base} />);
    expect(field().value).toBe('prayer');
    act(() => { expect(window.__screenBack()).toBe(true); });
    expect(field().value).toBe('');
  });

  it('says so when nothing speaks of it, offers the questions and a search of everything', () => {
    const onSearchLibrary = vi.fn();
    render(<AnswersHome {...base} onSearchLibrary={onSearchLibrary} />);
    fireEvent.change(field(), { target: { value: 'xyzzy' } });
    expect(screen.getByText('Nothing in Answers for “xyzzy”.')).toBeTruthy();
    expect(document.querySelectorAll('.ans-results .ans-chip').length).toBe(6);
    fireEvent.click(screen.getByText(/Search everything for “xyzzy”/));
    expect(onSearchLibrary).toHaveBeenCalledWith('xyzzy');
  });

  it('a typo finds its closest topics', () => {
    render(<AnswersHome {...base} />);
    fireEvent.change(field(), { target: { value: 'sabath' } });
    expect(screen.getByText('Nothing in Answers for “sabath”.')).toBeTruthy();
    expect(screen.getByText('Closest topics')).toBeTruthy();
    // the topic he meant stands first, a search of everything after it
    expect(texts('.ans-results .ans-row-title')[0]).toBe('God Speaks About The Sabbath');
  });

  it('recent searches show on an empty focused field, kept on this device, and Clear empties them', () => {
    localStorage.setItem('vot-answers-recent', JSON.stringify(['sabbath', 'holy days']));
    render(<AnswersHome {...base} />);
    fireEvent.focus(field());
    expect(texts('.ans-recent .ans-row-title')).toEqual(['sabbath', 'holy days']);
    // each on a card of its own, as in Search and in every list of the app
    expect(texts('.ans-recent .ans-box > .ans-row')).toEqual(['sabbath', 'holy days']);
    fireEvent.click(screen.getByText('Clear'));
    expect(localStorage.getItem('vot-answers-recent')).toBeNull();
  });

  it('with History off no search is kept, and none shows: Settings says so of "your recent searches"', () => {
    localStorage.setItem('vot-answers-recent', JSON.stringify(['sabbath']));
    const settings = { historyEnabled: false };
    vi.stubGlobal('StateStore', { get: () => ({ settings }) });
    try {
      const off = render(<AnswersHome {...base} />);
      fireEvent.focus(field());
      expect(document.querySelector('.ans-recent')).toBeNull();
      fireEvent.change(field(), { target: { value: 'pride' } });
      fireEvent.click(document.querySelector('.ans-res'));
      off.unmount(); resetAnswersLanding();
      settings.historyEnabled = true;
      render(<AnswersHome {...base} />);
      fireEvent.focus(field());
      expect(texts('.ans-recent .ans-row-title')).toEqual(['sabbath']);
    } finally { vi.unstubAllGlobals(); }
  });

  it('×, Clear and a recent search keep the keyboard up without calling the finger off: Safari then sends no click', () => {
    localStorage.setItem('vot-answers-recent', JSON.stringify(['sabbath']));
    render(<AnswersHome {...base} />);
    fireEvent.focus(field());
    const held = (/** @type {Element} */ el) => {
      expect(fireEvent.pointerDown(el)).toBe(true);
      expect(fireEvent.mouseDown(el)).toBe(false);
    };
    held(screen.getByText('Clear'));
    held(document.querySelector('.ans-recent .ans-row'));
    fireEvent.click(document.querySelector('.ans-recent .ans-row'));
    expect(field().value).toBe('sabbath');
    held(screen.getByRole('button', { name: 'Clear search' }));
  });
});

describe('AnswersHome — opened from the Or ask row of Search (PL-SEARCH 2)', () => {
  it('holds the words typed in Search, and Back goes straight back; an edited box clears first', () => {
    const onBack = vi.fn();
    openAnswersLandingFromSearch('  sabbath ');
    render(<AnswersHome {...base} onBack={onBack} />);
    expect(field().value).toBe('sabbath');
    expect(document.querySelector('.ans-landing').classList.contains('is-query')).toBe(true);
    expect(navProps.backLabel).toBe('Search');
    expect(window.__screenBack || null).toBeNull();
    fireEvent.click(screen.getByTestId('nav-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
    // his own words in the Answers box clear first, as they always did; the emptied box then leaves for Search
    fireEvent.change(field(), { target: { value: 'sabbath day' } });
    expect(navProps.backLabel).toBe('Answers');
    expect(typeof window.__screenBack).toBe('function');
    fireEvent.click(screen.getByTestId('nav-back'));
    expect(field().value).toBe('');
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(navProps.backLabel).toBe('Search');
  });

  it('a reload keeps the way back to Search', async () => {
    openAnswersLandingFromSearch('sabbath');
    render(<AnswersHome {...base} />);
    await reload();
    setAnswersFromSearch(null);   // the page's memory is gone too
    render(<AnswersHome {...base} />);
    expect(navProps.backLabel).toBe('Search');
    expect(answersFromSearch()).toBe('sabbath');   // what the phone's Back reads
  });

  it('entering from Home forgets Search: Back is Read again', () => {
    openAnswersLandingFromSearch('sabbath');
    resetAnswersLanding();
    render(<AnswersHome {...base} />);
    expect(field().value).toBe('');
    expect(navProps.backLabel).toBe('Read');
  });
});

describe('AnswersHome — A–Z (f05)', () => {
  it('files every topic under its letter, with a 27-key strip and the empty letters off', () => {
    render(<AnswersHome {...base} />);
    fireEvent.click(screen.getByRole('button', { name: 'A–Z' }));
    const panel = document.getElementById('ans-panel-az');
    expect(panel.querySelectorAll('.ans-row').length).toBe(TOPICS);
    const letters = texts('.ans-az-letter', panel);
    expect(letters[0]).toBe('#');
    expect(letters.slice(1)).toEqual([...letters.slice(1)].sort());
    const keys = [...panel.querySelectorAll('.ans-az-key')];
    expect(keys.length).toBe(27);
    expect(keys.filter((k) => k.disabled).map((k) => k.textContent)).toEqual(['Q', 'X', 'Y', 'Z']);
    expect(NB(panel.querySelector('.ans-row .ans-row-sub').textContent)).toBe('Prophets, witnesses & gifts · 22 passages');
  });

  it('says where its Back leads: to Answers, and from there to Read', () => {
    const onBack = vi.fn();
    render(<AnswersHome {...base} onBack={onBack} />);
    expect(navProps.backLabel).toBe('Read');
    fireEvent.click(screen.getByRole('button', { name: 'A–Z' }));
    expect(navProps.backLabel).toBe('Answers');
    fireEvent.click(screen.getByTestId('nav-back'));
    expect(document.getElementById('ans-panel-az')).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
    expect(navProps.backLabel).toBe('Read');
  });

  /* The last letter is too short to reach the strip at the end of the list: the scroll reader saw V
     there and took the strip off the W just tapped. Geometry is stubbed: jsdom lays nothing out. */
  it('a tapped last letter stays current through a long travel and at the end, until the reader moves the page', async () => {
    window.ScreenLayout = ({ utility, children }) => <div className="screen-scroll">{bar(utility)}{children}</div>;
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { cb(0); return 0; });
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    try {
      render(<AnswersHome {...base} />);
      fireEvent.click(screen.getByRole('button', { name: 'A–Z' }));
      const scroller = document.querySelector('.screen-scroll');
      Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 5000 });
      Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 800 });
      let top = 4200;                                              // at its end
      Object.defineProperty(scroller, 'scrollTop', { configurable: true, get: () => top, set: (v) => { top = v; } });
      const rect = (top) => () => ({ top, bottom: top + 40, left: 0, right: 0, width: 0, height: 40, x: 0, y: top });
      document.querySelector('.ans-az-strip').getBoundingClientRect = rect(0);
      for (const s of document.querySelectorAll('section[data-az]')) {
        const L = s.getAttribute('data-az');
        s.getBoundingClientRect = rect(L === 'W' ? 300 : (L < 'W' || L === '#' ? -100 : 900)); // V is the last head above the strip
      }
      const key = (L) => [...document.querySelectorAll('.ans-az-key')].find((k) => k.textContent === L);
      fireEvent.click(key('W'));
      expect(into).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
      // The smooth travel from the top takes over a second (12k px on a phone); every frame of it, and the end, read W.
      const t0 = Date.now();
      const clock = vi.spyOn(Date, 'now');
      for (const [t, ms] of [[1000, 400], [3000, 1300], [4200, 1700]]) { clock.mockReturnValue(t0 + ms); top = t; act(() => { scroller.dispatchEvent(new Event('scroll')); }); }
      clock.mockRestore();
      expect(key('W').getAttribute('aria-current')).toBe('true');
      expect(key('V').getAttribute('aria-current')).toBeNull();
      // A finger on the page: its own letter wins again.
      fireEvent.touchStart(scroller);
      top = 3000;
      act(() => { scroller.dispatchEvent(new Event('scroll')); });
      expect(key('V').getAttribute('aria-current')).toBe('true');
    } finally {
      raf.mockRestore();
      delete Element.prototype.scrollIntoView;
    }
  });

  it('a saved A–Z, while answers.js loads, leaves the groups showing', () => {
    const first = render(<AnswersHome {...base} />);
    fireEvent.click(screen.getByRole('button', { name: 'A–Z' }));
    first.unmount();                                                // the mode is kept for the next visit
    const second = render(<AnswersHome {...base} entries={null} />);
    expect(document.querySelector('.ans-browse-head .ans-h2').textContent).toBe('Browse');
    expect(document.getElementById('ans-panel-az')).toBeNull();
    second.unmount();
    render(<AnswersHome {...base} />);
    expect(document.getElementById('ans-panel-az')).toBeTruthy();
  });
});

describe('AnswersShelf — a group of the site (f04, f04b)', () => {
  it('a numbered group: the site\'s label, our short name and the note, its topics in the site\'s order', () => {
    const onOpenTopic = vi.fn();
    render(<AnswersShelf {...base} groupKey="5" onOpenTopic={onOpenTopic} />);
    expect(document.querySelector('.sty-hero .ui-eyebrow').textContent).toBe('5. Thus Says The Lord...');
    expect(document.querySelector('h1').textContent).toBe('Scripture & doctrine');
    expect(document.body.textContent).not.toContain('short names are ours');   // 0125 C: said once, in About
    const group = answersShelfByKey(ANSWERS, '5').topics;
    expect(NB(document.querySelector('.ans-results-sum .ans-count').textContent)).toBe(group.length + ' topics');   // no read count, as in a volume (Corbin 12-22)
    const titles = texts('.ans-row .ans-row-title');
    const trinity = group.findIndex((e) => e.id === 'regarding-the-trinity');
    expect(titles[0]).toBe('Regarding the Mistranslation and Misinterpretation of the Scriptures');
    expect(titles[trinity]).toBe('Regarding The Trinity');
    expect(NB([...document.querySelectorAll('.ans-row .ans-row-sub')][trinity].textContent)).toMatch(/^Answered in 1 study and \d+ topics$/);   // 0125 E
    fireEvent.click(screen.getByText('Read all ' + group.length + ' in order'));
    expect(onOpenTopic).toHaveBeenCalledWith('regarding-adding-to-or-taking-away-from-the-word-of-god', null, 'Scripture & doctrine');
    expect(navProps.backLabel).toBe('Answers');
  });

  it('Other Topics: no eyebrow, its 16 topics, none of them outside the menu', () => {
    render(<AnswersShelf {...base} groupKey="other" />);
    expect(document.querySelector('.sty-hero .ui-eyebrow').textContent).toBe('Topics & Doctrines');
    expect(document.querySelector('h1').textContent).toBe('The Lord and His Word');
    const rows = document.querySelectorAll('.ans-box > .ans-row');   // each a card of its own, as in every list of Answers
    expect(rows.length).toBe(16);
    expect(rows[15].textContent).not.toContain('Not in the site’s menu');   // (the site's menu took in its last one, 2026-12-31)
  });
});

describe('AnswersMedia — Charts & videos (f13)', () => {
  it('says Loading… while the sidecars load, says so if they never arrive (no blank page), and Try again loads them', async () => {
    vi.useFakeTimers();
    try {
      const meta = window.ANSWERS_META;
      window.ANSWERS_META = undefined;                               // no loader in this host: the load resolves empty
      render(<AnswersMedia {...base} />);
      const status = () => document.querySelector('.ans-page [role="status"]');
      expect(status().textContent).toBe('Loading…');
      await act(async () => { await vi.advanceTimersByTimeAsync(3100); });   // the hook's two tries, 3 s apart
      expect(status().textContent).toBe('Couldn’t load the charts and videos. Try again');
      window.ANSWERS_META = meta;
      await act(async () => { fireEvent.click(status().querySelector('button')); await vi.advanceTimersByTimeAsync(0); });
      expect(status()).toBeNull();
      expect(texts('.ans-sechead .ans-h2')[0]).toBe('Charts');
    } finally { vi.useRealTimers(); }
  });
  it('lists every chart, video, playlist, channel, audio and PDF; only charts stay in the app', () => {
    render(<AnswersMedia {...base} />);
    const idx = answersMediaIndex(ANSWERS, ctx.META);
    // WA2 (a-media): three eyebrow heads; three videos, then "All 4 videos"; playlists and audio open in place
    expect(texts('.ans-sechead .ans-h2')).toEqual(['Charts', 'Videos', 'Playlists, audio and PDFs']);
    expect(texts('.ans-sechead .ans-count').map(NB)).toEqual(['Open here · pinch to zoom', 'Open in your browser']);
    expect(document.querySelectorAll('.ans-thumb').length).toBe(2);
    expect(document.querySelectorAll('a.ans-media').length).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: /^All 4.videos/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Playlists/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Audio & PDF/ }));
    const of = (kind) => idx.lists.filter((m) => m.kind === kind).length;
    expect(texts('.ans-media-page .ans-box > .ans-row .ans-row-sub').map(NB)).toEqual([of('playlist') + ' playlists · ' + of('channel') + ' channels', idx.files.length + ' items · By topic']);
    const links = [...document.querySelectorAll('a.ans-media')];
    expect(links.length).toBe(idx.videos.length + idx.lists.length + idx.files.length);
    for (const a of links) { expect(a.getAttribute('target')).toBe('_blank'); expect(a.getAttribute('href')).toMatch(/^https?:\/\//); }
    expect(document.querySelector('iframe')).toBeNull();
    // the site's "OFFICIAL YOUTUBE CHANNEL" is a plain "YouTube channel", its address under it (Corbin 11-18)
    expect(links[4].querySelector('.ans-row-title').textContent).toBe('YouTube channel');
    expect(links[5].querySelector('.ans-row-title').textContent).toBe('The Lord Speaks About The Sabbath (Video-Playlist)');
    fireEvent.click(document.querySelector('.ans-thumb'));
    const viewer = screen.getByRole('dialog');
    expect(viewer.querySelector('img').getAttribute('src')).toBe('answers-chart-chronology.jpg');
    expect(viewer.textContent).toContain('Pinch or double-tap to zoom');
    // keys and the wheel zoom too (idea audit 10-23, s28.5)
    const stage = viewer.querySelector('.ans-zoom');
    const img = viewer.querySelector('img');
    expect(stage.getAttribute('tabindex')).toBe('0');
    fireEvent.keyDown(stage, { key: '+' });
    expect(img.style.transform).toContain('scale(1.25)');
    fireEvent.keyDown(stage, { key: '0' });
    expect(img.style.transform).toBe('');
    fireEvent.wheel(stage, { deltaY: -400, clientX: 0, clientY: 0 });
    expect(img.style.transform).toMatch(/scale\(2\.71/);
  });
  it('the lists he opened stand open after a reload: a phone drops the page while a video plays', async () => {
    const opened = () => [...document.querySelectorAll('.ans-media-page button[aria-expanded]')].map((b) => NB(b.textContent).replace(/\d.*/, '').trim() + ' ' + b.getAttribute('aria-expanded'));
    render(<AnswersMedia {...base} />);
    expect(opened()).toEqual(['All false', 'Playlists false', 'Audio & PDF false']);
    fireEvent.click(screen.getByRole('button', { name: /^All 4.videos/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Playlists/ }));
    const rows = document.querySelectorAll('a.ans-media').length;
    await reload();
    render(<AnswersMedia {...base} />);
    expect(opened()).toEqual(['Playlists true', 'Audio & PDF false']);
    expect(document.querySelectorAll('a.ans-media').length).toBe(rows);
  });
  it('at a computer the open chart says what a mouse does, as the page before it does', () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: q === '(pointer: fine)', media: q, addEventListener() {}, removeEventListener() {} }));
    _resetDeviceWord();
    try {
      render(<AnswersMedia {...base} />);
      expect(NB(texts('.ans-sechead .ans-count')[0])).toBe('Open here · scroll to zoom');
      fireEvent.click(document.querySelector('.ans-thumb'));
      expect(screen.getByRole('dialog').querySelector('.ans-meta').textContent).toBe('Scroll or double-click to zoom');
    } finally { vi.unstubAllGlobals(); _resetDeviceWord(); }
  });

  // A phone upright: the sheet's head is over the stage, the chart lies in the stage's middle. A double tap brought up a place 169 px above the finger.
  it('a double tap zooms at the finger, and leaves no empty band while there is more of the chart', () => {
    render(<AnswersMedia {...base} />);
    fireEvent.click(document.querySelector('.ans-thumb'));
    const sheet = screen.getByRole('dialog'), stage = sheet.querySelector('.ans-zoom'), img = stage.querySelector('img');
    const tall = () => (sheet.querySelector('.ans-meta') ? 556 : 584);   // the line under the stage goes with the first zoom, and the chart stands lower
    for (const [k, v] of Object.entries({ offsetLeft: 24, offsetWidth: 342, offsetHeight: 302 })) Object.defineProperty(img, k, { value: v });
    Object.defineProperty(img, 'offsetTop', { get: () => (tall() - 302) / 2 });   // measured from the stage
    stage.getBoundingClientRect = () => ({ left: 0, top: 168, right: 390, bottom: 168 + tall(), width: 390, height: tall() });
    const at = () => { const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(img.style.transform); return { left: 24 + Number(m[1]), top: 168 + (tall() - 302) / 2 + Number(m[2]) }; };
    const tap = (x, y) => { for (const type of ['pointerDown', 'pointerUp']) fireEvent[type](stage, { pointerId: 1, clientX: x, clientY: y }); };
    tap(195, 476); tap(195, 476);                                        // 171, 181 of the chart
    expect(at().left + 171 * 2.5).toBeCloseTo(195, 0);
    expect(at().top + 181 * 2.5).toBeCloseTo(476, 0);
    const drag = (by) => { fireEvent.pointerDown(stage, { pointerId: 2, clientX: 200, clientY: 400 }); fireEvent.pointerMove(stage, { pointerId: 2, clientX: 200, clientY: 400 + by }); fireEvent.pointerUp(stage, { pointerId: 2 }); };
    drag(900);
    expect(at().top).toBe(168);                                          // its top edge at the stage's
    drag(-1900);
    expect(at().top + 302 * 2.5).toBe(752);                              // its foot at the stage's foot
  });
  it('the chart follows the finger left of a pinch, and two quick drags are no double tap', () => {
    render(<AnswersMedia {...base} />);
    fireEvent.click(document.querySelector('.ans-thumb'));
    const stage = screen.getByRole('dialog').querySelector('.ans-zoom');
    const img = stage.querySelector('img');
    for (const [k, v] of [['offsetWidth', 400], ['offsetHeight', 400]]) Object.defineProperty(img, k, { value: v, configurable: true });
    const put = (type, id, x) => fireEvent[type](stage, { pointerId: id, clientX: x, clientY: 0 });
    put('pointerDown', 1, 100); put('pointerDown', 2, 200);
    put('pointerMove', 2, 300);
    expect(img.style.transform).toContain('scale(2)');
    put('pointerUp', 2, 300);
    const x = () => Number(/translate\((-?[\d.]+)px/.exec(img.style.transform)[1]);
    const from = x();
    put('pointerMove', 1, 60);
    expect(x()).toBe(from - 40);
    put('pointerUp', 1, 60);
    for (let k = 0; k < 2; k++) { put('pointerDown', 1, 100); put('pointerMove', 1, 60); put('pointerUp', 1, 60); }
    expect(img.style.transform).toContain('scale(2)');
    expect(x()).toBe(from - 120);
    Object.defineProperty(img, 'offsetWidth', { value: 100 });   // the phone turned: the chart is smaller now
    fireEvent(window, new Event('resize'));
    expect(x()).toBe(-200);
  });
});

/* intuit-fix #66: the landing had two look-alike magnifiers, the bar's (the whole app) and the field's (Answers only).
   The field now says which it is, in words a reader sees, tied to the field. */
describe('AnswersHome — the field says what it searches (intuit-fix #66)', () => {
  it('a visible "Search Answers" label names the field', () => {
    render(<AnswersHome {...base} />);
    const label = document.querySelector('label.ans-ask-label');
    expect(label.textContent).toBe('Search Answers');
    const input = document.querySelector('.ans-search-input');
    expect(label.getAttribute('for')).toBe(input.id);
    expect(screen.getByLabelText('Search Answers')).toBe(input);
  });
});