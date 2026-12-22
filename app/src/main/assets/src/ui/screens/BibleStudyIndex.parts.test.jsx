// @ts-nocheck -- classic-global screen contract (ScreenLayout / LibraryNav are bundle globals).
/* The study contents page in the UI pass's parts (second studies pass,
   2026-11-12): a hero that sets the long title in three levels, a card that
   says where to go next, and one grouped list. A part is a row that opens its
   sections under it; a single-section part goes straight to its chapter; the
   part holding the reader's section opens on arrival. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { BibleStudyIndex } from './BibleStudyIndex.jsx';
import { setReadingHost } from '../../utils/reading-list.js';
import { _forgetViewsForTests } from '../../utils/tab-view.js';

const STUDY = {
  id: 's1', slug: 's1', title: 'Purity - Bible/Letter Study', prefaceId: 'pre',
  parts: [
    { num: 1, title: 'The Call', subtitle: 'Who is called', chapterIds: ['ch1', 'ch2'] },
    { num: 2, title: 'The Answer', chapterIds: ['ch3'] },
  ],
  chapters: [
    { id: 'pre', num: 0, title: 'Preface' },
    { id: 'ch1', num: 1, title: 'Section One: The First' },
    { id: 'ch2', num: 2, title: 'Two' },
    { id: 'ch3', num: 3, title: 'Three' },
  ],
};
const common = { study: STUDY, onSelect: vi.fn(), onBack: vi.fn(), theme: 'dark', onThemeChange: vi.fn(), isRead: () => false, markAsReadEnabled: false };

beforeEach(() => {
  common.onSelect.mockClear();
  globalThis.ScreenLayout = ({ children }) => <main>{children}</main>;
  globalThis.LibraryNav = () => null;
});
afterEach(() => { cleanup(); delete globalThis.ScreenLayout; delete globalThis.LibraryNav; });

const q = (sel, root = document) => root.querySelector(sel);
const all = (sel, root = document) => [...root.querySelectorAll(sel)];
/** the list's rows, in order: the preface, the parts, and an open part's sections */
const rows = () => all('.ui-group .sty-row');
const part = (n) => all('.sty-part')[n];
const text = (el, sel) => (q(sel, el) ? q(sel, el).textContent.split('\u00a0').join(' ') : null);

describe('BibleStudyIndex: the hero', () => {
  it('sets the name as the heading and the tag as the label; the title’s tag is not said twice', () => {
    render(<BibleStudyIndex {...common} />);
    expect(text(document, '.sty-hero .ui-eyebrow')).toBe('A study of the Bible and the Letters');   // intuit-fix #65: no slash
    expect(text(document, '.sty-hero h1')).toBe('Purity');
    expect(q('.sty-hero p')).toBeNull();
  });
  it('a long title: the name, the rest under it, and "Extensive" in the label; every word is still on the page', () => {
    const title = 'YAHUSHUA More Than a Man: YahuShua Is The Fulfillment of All Messianic Prophecy (Extensive Bible/Letter Study)';
    render(<BibleStudyIndex {...common} study={{ ...STUDY, title }} />);
    expect(text(document, '.sty-hero .ui-eyebrow')).toBe('An extensive study of the Bible and the Letters');
    expect(text(document, '.sty-hero h1')).toBe('YAHUSHUA More Than a Man');
    expect(text(document, '.sty-hero p')).toBe('YahuShua Is The Fulfillment of All Messianic Prophecy');
  });
  it('a study with its own subtitle shows it under the name', () => {
    render(<BibleStudyIndex {...common} study={{ ...STUDY, title: 'The Lamb of God', subtitle: 'The True Chronology' }} />);
    expect(text(document, '.sty-hero p')).toBe('The True Chronology');
  });
});

describe('BibleStudyIndex: the list', () => {
  it('is one group: the preface, then a row for each part with its number, title and facts', () => {
    render(<BibleStudyIndex {...common} />);
    expect(all('.ui-group').length).toBe(1);
    expect(rows().map((r) => text(r, '.ui-row-title'))).toEqual(['Preface', 'The Call', 'The Answer']);
    expect(text(part(0), '.ui-row-num')).toBe('Part 1');
    expect(text(rows()[0], '.ui-row-num')).toBeNull();   // the preface has no number, its title still stands with the others
    expect(text(part(0), '.ui-row-meta')).toBe('Who is called · 2 sections');
    expect(q('.ui-row-chev', part(0))).not.toBeNull();
    expect(text(document, '.ui-label-aside')).toBe('2 parts');
  });

  it('a part opens and closes, saying so in aria-expanded; its sections sit under it with their label split off', () => {
    render(<BibleStudyIndex {...common} />);
    expect(part(0).getAttribute('aria-expanded')).toBe('false');
    expect(q('.root-sublist')).toBeNull();
    fireEvent.click(part(0));
    expect(part(0).getAttribute('aria-expanded')).toBe('true');
    const subs = all('.root-sublist .sty-row');
    expect(subs.map((r) => text(r, '.ui-row-title'))).toEqual(['The First', 'Two']);
    expect(text(subs[0], '.ui-row-over')).toBe('Section One');
    expect(q('.ui-row-over', subs[1])).toBeNull();
    // "Section One" counts itself; the one that does not wears its number
    expect(text(subs[0], '.ui-row-num')).toBeNull();
    expect(text(subs[1], '.ui-row-num')).toBe('Part 2');
    fireEvent.click(subs[0]);
    expect(common.onSelect).toHaveBeenCalledWith('ch1');
    fireEvent.click(part(0));
    expect(q('.root-sublist')).toBeNull();
  });

  it('a single-section part does not open: it goes straight to its chapter', () => {
    render(<BibleStudyIndex {...common} />);
    const single = rows()[2];
    expect(single.className).not.toContain('sty-part');
    expect(single.hasAttribute('aria-expanded')).toBe(false);
    expect(text(single, '.ui-row-num')).toBe('Part 2');
    fireEvent.click(single);
    expect(common.onSelect).toHaveBeenCalledWith('ch3');
  });

  it('the part holding the current section opens on arrival, and that section is marked current', () => {
    render(<BibleStudyIndex {...common} currentChapter="ch2" />);
    expect(part(0).getAttribute('aria-expanded')).toBe('true');
    const current = all('.sty-row[aria-current="true"]');
    expect(current.map((r) => text(r, '.ui-row-title'))).toEqual(['Two']);
  });

  it('a study without parts is its chapters, the study’s name left out of each label', () => {
    const flat = { id: 'purity', title: 'Purity - Bible/Letter Study', chapters: [{ id: 'a', num: 1, title: 'Purity Part One: Purity is Important to God' }, { id: 'b', num: 2 }] };
    render(<BibleStudyIndex {...common} study={flat} />);
    expect(rows().map((r) => text(r, '.ui-row-title'))).toEqual(['Purity is Important to God', 'Part 2']);
    expect(text(rows()[0], '.ui-row-over')).toBe('Part One');
    expect(q('.ui-row-num')).toBeNull();   // titles that count themselves have no second number
    expect(text(document, '.ui-label-aside')).toBe('2 parts');
  });
});

// 12-22: the page has one part open, and which one was forgotten the moment it left the screen: a part opened to look
// through, a word looked up in Search, Back, and another part was open with the reader's rows gone.
describe('BibleStudyIndex: coming back to it', () => {
  const PARTS = { ...STUDY, id: 's2', parts: [...STUDY.parts, { num: 3, title: 'The Rest', chapterIds: ['ch4', 'ch5'] }],
    chapters: [...STUDY.chapters, { id: 'ch4', num: 4, title: 'Four' }, { id: 'ch5', num: 5, title: 'Five' }] };
  const opened = () => all('.sty-part').filter((p) => p.getAttribute('aria-expanded') === 'true').map((p) => text(p, '.ui-row-title'));
  let tab;
  const reload = () => { vi.advanceTimersByTime(400); cleanup(); tab = JSON.parse(JSON.stringify(tab)); _forgetViewsForTests(); };
  beforeEach(() => {
    vi.useFakeTimers(); _forgetViewsForTests(); tab = { id: 't1' };
    setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
  });
  afterEach(() => { setReadingHost(null); vi.useRealTimers(); });

  it('finds the part he opened, not the part of the section he read last, over a reload too', () => {
    render(<BibleStudyIndex {...common} study={PARTS} currentChapter="ch1" />);
    fireEvent.click(part(1));
    expect(opened()).toEqual(['The Rest']);
    cleanup();
    render(<BibleStudyIndex {...common} study={PARTS} currentChapter="ch1" />);
    expect(opened()).toEqual(['The Rest']);
    reload();
    render(<BibleStudyIndex {...common} study={PARTS} currentChapter="ch1" />);
    expect(opened()).toEqual(['The Rest']);
    fireEvent.click(part(1)); reload();
    render(<BibleStudyIndex {...common} study={PARTS} currentChapter="ch1" />);
    expect(opened()).toEqual([]);   // folded by him: it stays so
  });
  it('reading on in another part opens that one; a part that is one section leaves the list as it was', () => {
    render(<BibleStudyIndex {...common} study={PARTS} currentChapter="ch1" />);
    fireEvent.click(part(1));
    cleanup();
    render(<BibleStudyIndex {...common} study={PARTS} currentChapter="ch3" />);
    expect(opened()).toEqual(['The Rest']);
    cleanup();
    render(<BibleStudyIndex {...common} study={PARTS} currentChapter="ch2" />);
    expect(opened()).toEqual(['The Call']);
  });
  it('another study has its own', () => {
    render(<BibleStudyIndex {...common} study={PARTS} />);
    fireEvent.click(part(1));
    cleanup();
    render(<BibleStudyIndex {...common} study={{ ...PARTS, id: 's3' }} currentChapter="ch1" />);
    expect(opened()).toEqual(['The Call']);
  });
});

describe('BibleStudyIndex: read marks', () => {
  it('a read chapter carries the round tick, named "Read"', () => {
    render(<BibleStudyIndex {...common} markAsReadEnabled isRead={(id) => id === 'ch3'} />);
    const tick = q('.ui-row-mark.is-tick', rows()[2]);
    expect(tick.getAttribute('aria-label')).toBe('Read');
    expect(q('.ui-row-mark', rows()[0])).toBeNull();
  });
  it('read again: still only the tick, no count (the count lives in Settings > Reading progress)', () => {
    render(<BibleStudyIndex {...common} markAsReadEnabled isRead={(id) => id === 'pre'} />);
    const mark = q('.ui-row-mark.is-tick', rows()[0]);
    expect(mark.getAttribute('aria-label')).toBe('Read');
    expect(mark.textContent).not.toContain('×');
  });
  it('with "Mark as read" off nothing is marked and the label counts the parts', () => {
    render(<BibleStudyIndex {...common} isRead={() => true} />);
    expect(q('.ui-row-mark')).toBeNull();
    expect(text(document, '.ui-label-aside')).toBe('2 parts');
    expect(text(part(0), '.ui-row-meta')).toBe('Who is called · 2 sections');
  });
});

describe('BibleStudyIndex: the minute chip', () => {
  afterEach(() => { delete globalThis.countItemWords; delete globalThis.readingMinutes; });
  it('sections and single-section parts show "N min" in their meta line when the counter is there', () => {
    globalThis.countItemWords = () => 460;
    globalThis.readingMinutes = (w) => Math.round(w / 230);
    render(<BibleStudyIndex {...common} />);
    expect(text(rows()[2], '.idx-min-chip')).toBe('2 min');
    expect(q('.idx-min-chip', part(0))).toBeNull();
    fireEvent.click(part(0));
    expect(text(all('.root-sublist .sty-row')[0], '.ui-row-meta .idx-min-chip')).toBe('2 min');
  });
  it('a chapter holding prophecy cards says how many and its time with them (studies 12-22); a part and the list, their whole time', () => {
    const text460 = [{ type: 'para', segments: [{ t: 'text', v: Array(460).fill('word').join(' ') }] }];
    const card = { type: 'prophecy-group', ot: { blocks: text460 }, nt: { blocks: text460 } };
    const chapters = STUDY.chapters.map((c) => ({ ...c, blocks: c.id === 'ch3' ? [card, card] : text460 }));
    render(<BibleStudyIndex {...common} study={{ ...STUDY, chapters }} />);
    expect(text(rows()[2], '.idx-min-chip')).toBe('2 prophecies · 8 min');
    expect(text(part(0), '.ui-row-meta')).toBe('Who is called · 2 sections · 4 min');
    expect(text(document, '.ui-label-aside')).toBe('2 parts · 14 min');
  });
});

describe('BibleStudyIndex: the card that says where to go next', () => {
  const card = () => q('.sty-next');
  it('a study not begun, or read to its end, has no card: the first row says where to start', () => {
    render(<BibleStudyIndex {...common} />);
    expect(card()).toBeNull();
    cleanup();
    render(<BibleStudyIndex {...common} markAsReadEnabled isRead={() => true} />);
    expect(card()).toBeNull();
  });
  it('a chapter left open and not yet read: "Continue", with its part and label', () => {
    render(<BibleStudyIndex {...common} currentChapter="ch1" />);
    expect(text(card(), '.ui-eyebrow')).toBe('Continue');
    expect(text(card(), '.ui-row-title')).toBe('The First');
    expect(text(card(), '.ui-row-meta')).toBe('Part 1 · Section One');
    fireEvent.click(card());
    expect(common.onSelect).toHaveBeenCalledWith('ch1');
  });
  it('the open chapter is read: "Up next" is the first unread one after it', () => {
    render(<BibleStudyIndex {...common} markAsReadEnabled currentChapter="ch1" isRead={(id) => id === 'pre' || id === 'ch1'} />);
    expect(text(card(), '.ui-eyebrow')).toBe('Up next');
    expect(text(card(), '.ui-row-title')).toBe('Two');
    expect(q('.ui-progress', card())).toBeNull();
  });
});

describe('BibleStudyIndex: Listen', () => {
  it('a study with a recording shows a Listen button in its hero, and it opens the recordings', () => {
    const onListen = vi.fn();
    render(<BibleStudyIndex {...common} onListen={onListen} />);
    const btn = q('.sty-hero .ui-btn');
    expect(btn.textContent).toBe('Listen');
    fireEvent.click(btn);
    expect(onListen).toHaveBeenCalledTimes(1);
  });
  it('a study with none shows no button', () => {
    render(<BibleStudyIndex {...common} />);
    expect(q('.sty-hero .ui-btn')).toBeNull();
  });
});
