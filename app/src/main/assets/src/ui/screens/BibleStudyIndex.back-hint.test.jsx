// @ts-nocheck -- classic-global screen contract (ScreenLayout / LibraryNav are bundle globals).
/* A study's index opened from the Listening Library's Studies screen (item 4b,
   2026-09-24: a study with no recording yet opens to READ) carries the same
   "‹ Back to …" pill every other tap-through does (BibleChapterView,
   LetterView), so a listener is one tap from where they were. Android back
   matches it (use-android-back.test.js). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { BibleStudyIndex } from './BibleStudyIndex.jsx';

const STUDY = { id: 'grace-and-law', slug: 'grace-and-law', title: 'Grace AND The Law', chapters: [{ id: 'grace-and-law-ch1', num: 1, title: 'One' }, { id: 'grace-and-law-ch2', num: 2, title: 'Two' }] };
const common = { study: STUDY, onSelect: vi.fn(), onBack: vi.fn(), onSearch: vi.fn(), onHistory: vi.fn(), onSettings: vi.fn(), theme: 'dark', onThemeChange: vi.fn(), isRead: () => false, markAsReadEnabled: false };

beforeEach(() => {
  globalThis.ScreenLayout = ({ children, utility }) => <main><button className="bar" onClick={utility.onBack}>{utility.backLabel}</button>{children}</main>;
  globalThis.LibraryNav = () => null;
});
afterEach(() => { cleanup(); delete globalThis.ScreenLayout; delete globalThis.LibraryNav; });

describe('BibleStudyIndex — the tap-through Back pill', () => {
  it('shows "Back to Studies" when it was opened as a tap-through, and the pill takes the reader back', () => {
    const onTapThroughBack = vi.fn();
    render(<BibleStudyIndex {...common} backHint={{ title: 'Studies' }} onTapThroughBack={onTapThroughBack} />);
    const pill = document.querySelector('.back-hint-pill');
    expect(pill).not.toBeNull();
    expect(pill.textContent.replace(/\s+/g, ' ').trim()).toBe('Back to Studies');
    fireEvent.click(pill);
    expect(onTapThroughBack).toHaveBeenCalledTimes(1);
  });

  it('control: an index reached the ordinary way shows no pill', () => {
    render(<BibleStudyIndex {...common} />);
    expect(document.querySelector('.back-hint-pill')).toBeNull();
  });

  // The Studies arrow left the Answers topic whose link had opened the study, over a pill that led back to it (12-26).
  it('the arrow in the bar goes where the pill goes, as on a volume\'s contents page; with no link behind it, to Studies', () => {
    const onTapThroughBack = vi.fn(), onBack = vi.fn();
    const bar = () => document.querySelector('.bar');
    const { unmount } = render(<BibleStudyIndex {...common} onBack={onBack} backHint={{ title: 'The Messiah' }} onTapThroughBack={onTapThroughBack} />);
    expect(bar().textContent).toBe('Back to The Messiah');
    fireEvent.click(bar());
    expect([onTapThroughBack.mock.calls.length, onBack.mock.calls.length]).toEqual([1, 0]);
    unmount();
    render(<BibleStudyIndex {...common} onBack={onBack} />);
    expect(bar().textContent).toBe('Back to Studies');
    fireEvent.click(bar());
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
