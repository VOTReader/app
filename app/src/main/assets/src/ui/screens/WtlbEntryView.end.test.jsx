// @ts-nocheck - the screen's free globals, as WtlbEntryView.modal.test.jsx
/* The end of an entry (Words To Live By, The Blessed, the Holy Days) is a letter's end: it could be read, it counted in
   Reading progress and in a plan, and nothing at its end said so or let the reader say so. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { WtlbEntryView } from './WtlbEntryView.jsx';

vi.mock('../../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_KEY() { return /** @type {any} */ (globalThis).COL_BY_KEY; } }; });

const STUBS = {
  ReactDOM, ScreenLayout: ({ children }) => <div>{children}</div>, StickyChapterNav: () => null, HomeBtn: () => null, NavButtons: () => null,
  LibraryNav: () => null, useMarkAsRead: () => {}, WTLB_SCRIPTURES: { 'Matthew 4:4': 'But He answered and said…' }, COL_BY_KEY: new Map(),
  colLetterArr: () => [], colPreface: () => null, lookupVersesFromBooks: () => null, StaticSubtree: ({ children }) => <>{children}</>,
};
beforeEach(() => { Object.assign(globalThis, STUBS); window.navHandoff = { peek: () => null, clear: () => {} }; });
afterEach(() => { cleanup(); Object.keys(STUBS).forEach((k) => { delete globalThis[k]; }); });

const ENTRY = { id: 'e2', title: 'Matters of the Heart', num: 2, paragraphs: [{ align: 'center', text: 'Man lives not by bread alone {{ref:Matthew 4:4}} but by every word' }] };
const view = (o) => render(<WtlbEntryView entry={ENTRY} volKey="wtlb1" partLabel="Part One" theme="dark" markAsReadEnabled footnotesMode
  onNavigate={() => {}} onHome={() => {}} onMarkRead={() => {}} isRead={() => false} {...o} />);

describe('WtlbEntryView: the end of an entry', () => {
  it('Mark as read stands under the last line, over the footnotes, and marks the entry', () => {
    const onMarkRead = vi.fn();
    const v = view({ onMarkRead });
    expect([...v.container.querySelectorAll('.reading-end, .reading-end-gap, .mark-read-row, .footnote-list, .bottom-nav')].map((e) => e.className.split(' ')[0]))
      .toEqual(['reading-end', 'reading-end-gap', 'mark-read-row', 'footnote-list', 'bottom-nav']);
    fireEvent.click(v.getByRole('button', { name: 'Mark as read' }));
    expect(onMarkRead.mock.calls).toEqual([[]]);   // a manual claim: no measured payload
  });
  it('a read entry says so, and Undo takes it back', () => {
    const onUnmark = vi.fn();
    const v = view({ isRead: (id) => id === 'e2', onUnmark });
    expect(v.container.querySelector('.mark-read-done').textContent).toBe('✓ Read');
    fireEvent.click(v.getByRole('button', { name: 'Undo: mark as not read' }));
    expect(onUnmark).toHaveBeenCalledTimes(1);
  });
  it('no row with Mark as read switched off in Settings', () => {
    expect(view({ markAsReadEnabled: false }).container.querySelector('.mark-read-row')).toBeNull();
  });

  /* "fury!        The": an inline text-align held a phone's short lines to both edges; app.css has the say now, by width. */
  it('prose published justified carries a class, not an inline alignment; a centered line keeps its own', () => {
    view({ entry: { ...ENTRY, paragraphs: [{ align: 'justify', text: 'The presence of The Lord' }, { align: 'center', text: 'Who is The King?' }] } });
    const [prose, line] = document.querySelectorAll('.letter-body > p');
    expect([prose.className, prose.style.textAlign]).toEqual(['letter-para is-justify', '']);
    expect([line.className, line.style.textAlign]).toEqual(['letter-poetry', 'center']);
  });

  /* A line that wraps is told from the next one only as a block of its own; marks and copying go by the text and the <br>. */
  it('each line of a centered paragraph is a block of its own, a run of italics over several too, and the words are as before', () => {
    view({ entry: { ...ENTRY, paragraphs: [{ align: 'center', text: '_Listen,\n\nO **My** people_ {{ref:Matthew 4:4}}\nSays The Lord' }] } });
    const p = document.querySelector('.letter-body > p');
    expect([...p.querySelectorAll('.entry-line')].map((e) => e.innerHTML.replace(/<(sup|a|span)[^>]*>.*<\/\1>/g, '[cite]')))
      .toEqual(['<em>Listen,</em><br>', '<br>', '<em>O <strong>My</strong> people</em> [cite]<br>', 'Says The Lord']);
    expect(p.querySelectorAll('br').length).toBe(3);
  });
  it('the comma after a cite stays on its line', () => {
    view({ footnotesMode: false, entry: { ...ENTRY, paragraphs: [{ align: 'center', text: 'Remain in My love {{ref:John 15:10}}, and those\nWho remember {{ref:Genesis 2:3}}...' }] } });
    const p = document.querySelector('.letter-body > p');
    expect([...p.querySelectorAll('.cite-hold')].map((e) => e.textContent)).toEqual(['(John 15:10),', '(Genesis 2:3)...']);
    expect(p.textContent).toBe('Remain in My love (John 15:10), and thoseWho remember (Genesis 2:3)...');
  });

  it('a paragraph published smaller is drawn smaller, and only that one (words-11)', () => {
    view({ entry: { ...ENTRY, paragraphs: [{ align: 'center', text: 'Beloved, this is what My voice' }, { align: 'center', small: true, text: 'A still small voice.' }] } });
    expect([...document.querySelectorAll('.letter-body > p')].map((p) => p.className)).toEqual(['letter-poetry', 'letter-poetry seg-small']);
  });

  /* words-10: "A Psalm of David" and "Bound by The Word" have pages of their own on the website, which end as a letter's does. */
  it('an entry with topics, a recording and films ends with them; every other entry with none', () => {
    const onNavigateToLink = vi.fn(), end = { audioUrl: 'https://thevolumesoftruth.bandcamp.com/track/x', videoVoiceUrl: 'https://www.youtube.com/watch?v=x', relatedTopics: [{ label: 'Regarding Salvation', url: 'https://answersonlygodcangive.com/Regarding_Salvation' }] };
    const v = view({ entry: { ...ENTRY, ...end }, onNavigateToLink });
    expect([...v.container.querySelectorAll('.related-section h2')].map((h) => h.textContent)).toEqual(['Related Topics', 'On the website']);
    expect([...v.container.querySelectorAll('.rd-web a')].map((a) => a.textContent)).toEqual(['Audio recording', 'Video with voice over', 'YouTube channel']);
    fireEvent.click(v.getByRole('button', { name: 'Regarding Salvation' }));
    expect(onNavigateToLink.mock.calls[0]).toEqual([expect.objectContaining({ screen: 'answers-entry', letterId: 'regarding-salvation' }), { sourceLetterTitle: ENTRY.title, sourceVolumeLabel: 'Part One' }]);
    v.unmount();
    expect(view().container.querySelector('.related-section h2')).toBeNull();
  });

  /* words-3: three books open with an "introduction", and all three were marked under one key. */
  it('an Introduction’s paragraphs, its copies and its bookmark go by its own book; every other entry by its id', () => {
    const intro = { ...ENTRY, id: 'introduction' }, keys = () => ['data-hl-key', 'data-copy-key', 'data-mark-entry'].map((a) => document.querySelector('[' + a + ']').getAttribute(a));
    const v = view({ entry: intro });
    expect(keys()).toEqual(['wtlb:introduction:0', 'wtlb:introduction', 'wtlb:introduction:']);
    for (const volKey of ['wtlb2', 'blessed']) {
      v.rerender(<WtlbEntryView entry={intro} volKey={volKey} theme="dark" isRead={() => false} />);
      expect(keys()).toEqual(['wtlb:' + volKey + '-introduction:0', 'wtlb:' + volKey + '-introduction', 'wtlb:' + volKey + '-introduction:']);
    }
    v.rerender(<WtlbEntryView entry={ENTRY} volKey="wtlb2" theme="dark" isRead={() => false} />);
    expect(keys()[0]).toBe('wtlb:e2:0');
  });
});
