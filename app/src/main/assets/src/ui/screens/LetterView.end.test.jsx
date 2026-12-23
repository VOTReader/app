// @ts-nocheck - the screen's free globals, as LetterView.answers-link.test.jsx
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { LetterView } from './LetterView.jsx';
import { LibraryNav } from '../components/LibraryNav.jsx';
import { PageContext } from '../pager/page-context.js';
import { AudioPlayer } from '../../utils/audio-player.js';

const GLOBALS = ['ReactDOM', 'ScreenLayout', 'StickyChapterNav', 'HomeBtn', 'NavButtons',
  'LibraryNav', 'useMarkAsRead', 'useModalRegistry', 'Segments',
  'ProphecyGroup', 'ProphecyExpandToggle', 'letterHlKey', 'StaticSubtree'];

let realAudio;
beforeEach(() => {
  realAudio = { hasAudio: AudioPlayer.hasAudio, playLetter: AudioPlayer.playLetter, prewarm: AudioPlayer.prewarm };
  globalThis.ReactDOM = ReactDOM;
  globalThis.ScreenLayout = ({ children, navChildren }) => <div>{navChildren}{children}</div>;
  globalThis.StickyChapterNav = () => null;
  globalThis.HomeBtn = () => null;
  globalThis.NavButtons = () => null;
  globalThis.LibraryNav = LibraryNav;
  globalThis.useMarkAsRead = () => {};
  globalThis.useModalRegistry = () => {};
  globalThis.Segments = () => null;
  globalThis.ProphecyGroup = () => null;
  globalThis.ProphecyExpandToggle = () => null;
  globalThis.StaticSubtree = ({ children }) => <>{children}</>;
  window.navHandoff = { peek: () => null, clear: () => {} };
  AudioPlayer.hasAudio = () => false;
  AudioPlayer.playLetter = () => {};
  AudioPlayer.prewarm = () => {};
});
afterEach(() => {
  cleanup();
  Object.assign(AudioPlayer, realAudio);
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

const LETTER = {
  id: 'the-wide-path', title: 'The Wide Path', num: 1,
  blocks: [], footnotes: {}, nkjv: {}, prevLetter: { id: 'a', title: 'Before' }, nextLetter: { id: 'b', title: 'After' },
  relatedTopics: [{ label: 'Regarding Pride', url: 'https://example.test/pride' }],
};
const view = (o) => render(<LetterView letter={LETTER} volKey="two" volumeLabel="Volume Two" theme="dark" markAsReadEnabled
  onNavigate={() => {}} onHome={() => {}} {...o} />);

/* U01.3: the order was text, footnotes, the install card, Previous/Next, then Related, Audio and Videos; reaching the
   next letter meant scrolling back up past them. The page now ends on Next letter. */
describe('LetterView: the end of a letter (UX wave 3)', () => {
  it('Related sits above Previous/Next, and nothing comes after Next (no install card in the reading flow, PO2 19)', () => {
    const { container } = view({});
    const order = [...container.querySelectorAll('.related-section, .bottom-nav, .install-card-sentinel, .install-card')].map((e) => e.className);
    expect(order).toEqual(['related-section', 'bottom-nav']);
  });

  /* text-plain D05 (Corbin 2026-11-26 "Go and do the star"): no ✦ divider under the text; an empty gap keeps its space. */
  it('the text ends with no star divider; a plain gap holds the space above Mark as read', () => {
    const { container } = view({ onMarkRead: () => {}, isRead: () => false });
    expect(container.querySelector('.ornament-divider')).toBeNull();
    expect(container.textContent).not.toContain('✦');
    const gap = container.querySelector('.reading-end + .reading-end-gap');
    expect(gap).not.toBeNull();
    expect(gap.textContent).toBe('');
    expect(gap.nextElementSibling.className).toBe('mark-read-row');
  });

  it('Mark as read marks it; once read it says Read and Undo takes it back (U01.1)', () => {
    const onMarkRead = vi.fn();
    const onUnmark = vi.fn();
    const v = view({ onMarkRead, onUnmark, isRead: () => false });
    fireEvent.click(v.getByRole('button', { name: 'Mark as read' }));
    expect(onMarkRead).toHaveBeenCalledTimes(1);
    expect(onMarkRead.mock.calls[0]).toEqual([]);            // a manual claim: no measured payload
    v.unmount();
    const r = view({ onMarkRead, onUnmark, isRead: (id) => id === 'the-wide-path' });
    expect(r.container.querySelector('.mark-read-done').textContent).toBe('✓ Read');
    fireEvent.click(r.getByRole('button', { name: 'Undo: mark as not read' }));
    expect(onUnmark).toHaveBeenCalledTimes(1);
  });

  it('no row with Mark as read switched off in Settings and nowhere to go on to', () => {
    const { container } = view({ markAsReadEnabled: false, onMarkRead: vi.fn(), isRead: () => false });
    expect(container.querySelector('.mark-read-row')).toBeNull();
  });

  /* The Next card stands under the footnotes, the topics and the recordings: a median of 1,047 px, and up to 4,287 px,
     below the last line on a phone (59 letters, 2026-12-22). */
  it('the way on stands right under the last line, beside Mark as read, and the cards still end the page', () => {
    const go = vi.fn();
    const ends = { unit: 'letter', prev: null, next: { label: 'Next letter', title: 'After', place: { id: 'b' }, onClick: go } };
    const page = (o) => <PageContext.Provider value={{ active: true, id: 'p', ends, frame: () => {}, bar: () => null }}>
      <LetterView letter={LETTER} volKey="two" volumeLabel="Volume Two" theme="dark" markAsReadEnabled onNavigate={() => {}} onHome={() => {}} onMarkRead={() => {}} isRead={() => false} {...o} />
    </PageContext.Provider>;
    const v = render(page({}));
    const row = v.container.querySelector('.reading-end-gap').nextElementSibling;
    expect([...row.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Mark as read', 'Next letter']);
    fireEvent.click(v.getByRole('button', { name: 'Next letter: After' }));
    expect(go).toHaveBeenCalledTimes(1);
    expect(v.container.querySelector('.related-section ~ .bottom-nav .bottom-nav-title').textContent).toBe('After');
    v.rerender(page({ markAsReadEnabled: false }));
    expect([...v.container.querySelectorAll('.mark-read-row button')].map((b) => b.textContent)).toEqual(['Next letter']);
    v.rerender(page({ studyMode: true }));
    expect(v.container.querySelector('.mark-read-row')).toBeNull();
  });
});
