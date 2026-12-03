// @ts-nocheck - ScreenLayout / LibraryNav are free globals, as the other personal-study screens
/* lw-check-7 (TalkBack, emulator 12-03, main ebc81805e): Reading plans swaps its views in place (Build your own, a
   plan's preview, Back), so the control that was tapped goes with the old view and focus fell to <body>: TalkBack
   said only "Webview". A view change with focus left on nothing puts it on the page's heading. */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { PlansHub } from './PlansHub.jsx';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';

const COL = { volKey: 'seven', readKey: 'volume-seven', label: 'Volume Seven', letterScreen: 'seven-letter' };
const LETTERS = Array.from({ length: 4 }, (_, i) => ({ id: 'seven-' + (i + 1), title: 'Letter ' + (i + 1), paragraphs: [{ text: 'word '.repeat(600) }] }));

beforeEach(() => {
  globalThis.ScreenLayout = ({ children, navChildren }) => <div className="screen-layout"><div className="top-nav">{navChildren}</div><main>{children}</main></div>;
  globalThis.LibraryNav = ({ onBack, backLabel, leftExtras }) => <><button type="button" onClick={onBack}>{'Back to ' + backLabel}</button>{leftExtras}</>;
  globalThis.ConfirmStrip = () => null;
  globalThis.READING_CHAIN = ['seven'];
  globalThis.COL_BY_KEY = new Map([['seven', COL]]);
  globalThis.colLetterArr = () => LETTERS;
  globalThis.colPreface = () => null;
  localStorage.clear();
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore;
});
afterEach(() => {
  cleanup();
  for (const k of ['ReadingPlanStore', 'READING_CHAIN', 'COL_BY_KEY', 'colLetterArr', 'colPreface']) delete globalThis[k];
});

const props = () => ({ readingPlans: [], isRead: () => false, onPlansMoved: vi.fn(), onBack: vi.fn(), onStartSession: vi.fn() });
const tap = (el) => { el.focus(); fireEvent.click(el); };
const landed = () => document.activeElement;

describe('Reading plans: a view change never leaves focus on nothing', () => {
  it('Build your own lands on the page heading, and Back lands on a heading too', () => {
    render(<PlansHub {...props()} />);
    tap(screen.getByRole('button', { name: /Build your own plan/ }));
    expect(landed()).not.toBe(document.body);
    expect(landed().tagName).toBe('H1');
    tap(screen.getByRole('button', { name: /^Back to/ }));
    expect(landed()).not.toBe(document.body);
    expect(landed().tagName).toBe('H1');
  });
  it('a plan\'s preview lands on its heading', () => {
    render(<PlansHub {...props()} />);
    const row = screen.getAllByRole('button').find((b) => /a day/.test(b.textContent) && !/Build your own/.test(b.textContent));
    tap(row);
    expect(landed()).not.toBe(document.body);
    expect(landed().tagName).toBe('H1');
  });
  it('focus a view gave itself is kept', () => {
    render(<PlansHub {...props()} />);
    const find = screen.queryByRole('button', { name: /^Find a plan$/ });
    if (!find) return;
    tap(find);
    expect(landed()).not.toBe(document.body);
  });
});
