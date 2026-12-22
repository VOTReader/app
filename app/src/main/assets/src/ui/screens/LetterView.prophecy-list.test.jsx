// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* studies (12-22): Section Six of More Than a Man is 30 prophecies in one page, two and a half hours of cards, with
   nothing that said which one the reader was at or took him to another. A chapter of four or more has a list. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { LetterView } from './LetterView.jsx';
import { ProphecyGroup } from '../components/ProphecyGroup.jsx';
import { ProphecyExpandToggle } from '../components/ProphecyExpandToggle.jsx';
import { AudioPlayer } from '../../utils/audio-player.js';

const G = {
  ReactDOM, ProphecyGroup, ProphecyExpandToggle,
  ScreenLayout: ({ children, navChildren }) => <div>{navChildren}{children}</div>,
  StickyChapterNav: () => null, HomeBtn: () => null, NavButtons: () => null, LibraryNav: () => null,
  ProphecyCard: () => <div className="prophecy-card" />, Segments: () => null, StaticSubtree: ({ children }) => <>{children}</>,
  useMarkAsRead: () => {}, useModalRegistry: () => {}, useFocusTrap: () => ({ current: null }),
};
let realAudio, landed;
beforeEach(() => {
  Object.assign(globalThis, G);
  realAudio = { hasAudio: AudioPlayer.hasAudio, prewarm: AudioPlayer.prewarm };
  AudioPlayer.hasAudio = () => false; AudioPlayer.prewarm = () => {};
  window.navHandoff = { peek: () => null, clear: () => {} };
  landed = null;
  Element.prototype.scrollIntoView = function () { landed = this; };
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => { f(0); return 1; });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); delete Element.prototype.scrollIntoView; Object.assign(AudioPlayer, realAudio); for (const k of Object.keys(G)) delete globalThis[k]; });

const group = (label) => ({ type: 'prophecy-group', label, ot: { blocks: [{ type: 'para', segments: [] }] }, nt: { blocks: [] } });
const open = (n) => render(<LetterView letter={{ id: 'S', title: 'Section Six', num: 6, footnotes: {}, nkjv: {}, blocks: [{ type: 'para', segments: [] }, ...Array.from({ length: n }, (_, i) => group('Prophecy ' + (i + 1)))] }}
  volKey="study" studyMode theme="dark" markAsReadEnabled={false} onNavigate={() => {}} onHome={() => {}} />);
const places = () => [...document.querySelectorAll('.prophecy-place')];
const rows = () => [...document.querySelectorAll('.ans-sheet .ans-toc-sec')];

describe('LetterView — a study chapter of many prophecies has a list of them', () => {
  it('says how many above the first, and under each which one it is', () => {
    open(5);
    expect(places().map((b) => b.textContent)).toEqual(['5 prophecies', '1 of 5', '2 of 5', '3 of 5', '4 of 5', '5 of 5']);
  });
  it('a tap opens the list where the reader is; a pick closes it and brings that prophecy to the top', () => {
    open(5);
    act(() => fireEvent.click(places()[3]));
    expect(rows().map((r) => r.querySelector('.ans-row-title').textContent)).toEqual(['Prophecy 1', 'Prophecy 2', 'Prophecy 3', 'Prophecy 4', 'Prophecy 5']);
    expect(rows()[2].getAttribute('aria-current')).toBe('location');
    act(() => fireEvent.click(rows()[4]));
    expect(document.querySelector('.ans-sheet')).toBeNull();
    expect(landed).toBe(document.querySelectorAll('.prophecy-group')[4]);
  });
  it('two or three need no list', () => {
    open(3);
    expect(places()).toHaveLength(0);
  });
});
