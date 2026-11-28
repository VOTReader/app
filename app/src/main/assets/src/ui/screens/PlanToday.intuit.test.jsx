// @ts-nocheck - ScreenLayout / LibraryNav / ConfirmStrip are free globals, as the other personal-study screens
/* intuit-fix #10 (VOTReader intuitiveness walk 11-27, checked by hand): a plan's Today rows led with an empty gold circle,
   which reads as a tick box, but a tap on the row opens the chapter and nothing ticks; the only hand tick was "Mark day
   as read" inside the Day sheet. Now an unread row leads with a book (it opens the reading), a read one keeps the filled
   tick, and the Today card has its own "Mark today as read". */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, within, act } from '@testing-library/react';
import { PlansHub } from './PlansHub.jsx';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { startCatalogPlan } from '../../data/plan-catalog.js';
import { tickItem, todayKey, runStatus } from '../../data/plan-engine.js';
import { _resetPlanNavForTests } from '../../utils/plan-nav.js';

beforeEach(() => {
  globalThis.ScreenLayout = ({ children, navChildren }) => <main>{navChildren}{children}</main>;
  globalThis.LibraryNav = ({ onBack, leftExtras, rightExtras }) => <div><button type="button" onClick={onBack}>Back</button>{leftExtras}{rightExtras}</div>;
  globalThis.ConfirmStrip = ({ question, yesLabel, onConfirm, onCancel }) => (
    <div><span>{question}</span><button type="button" onClick={onConfirm}>{yesLabel || 'Yes'}</button><button type="button" onClick={onCancel}>No</button></div>
  );
  localStorage.clear();
  _resetPlanNavForTests();
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore;
});
afterEach(() => { cleanup(); delete globalThis.ReadingPlanStore; });

const base = (o) => ({ readingPlans: [], isRead: () => false, onPlansMoved: vi.fn(), onStartSession: vi.fn(), onBack: vi.fn(), ...o });

function openPlan({ tickFirst = false } = {}) {
  let run = startCatalogPlan('bible-year', null, new Date());
  if (tickFirst) run = tickItem(run, run.tracks[0].items[0].k, todayKey(new Date()), 1);
  ReadingPlanStore.put(run);
  render(<PlansHub {...base()} />);
  fireEvent.click(screen.getByRole('button', { name: /^Bible in a Year: (On track|Not started)/ }));
  return run;
}

describe('intuit-fix #10: Today rows do not look like tick boxes', () => {
  it('an unread row leads with a book, not an empty circle; a read row keeps the filled tick', () => {
    openPlan({ tickFirst: true });
    const today = screen.getByRole('list', { name: 'Today' });
    expect(today.querySelectorAll('.plan-tick[data-done="0"]').length).toBe(0);
    const rows = [...today.querySelectorAll('.plan-item-row')];
    expect(rows[0].querySelector('.plan-tick[data-done="1"]')).toBeTruthy();
    for (const r of rows.slice(1)) expect(r.querySelector('.plan-item-glyph svg')).toBeTruthy();
  });

  it('the Today card has its own Mark today as read, and it marks the day', () => {
    const run = openPlan();
    const btn = screen.getByRole('button', { name: 'Mark today as read' });
    act(() => { fireEvent.click(btn); });
    expect(runStatus(ReadingPlanStore.active()[0], new Date()).doneToday).toBe(true);
    expect(ReadingPlanStore.active()[0].id).toBe(run.id);
    expect(document.querySelector('.plan-today-done .plan-today-title').textContent).toBe('Done today');
    expect(screen.getByRole('button', { name: 'Not read yet' })).toBeTruthy();
  });

  it("the Day sheet's unread rows lead with the book too", () => {
    openPlan();
    fireEvent.click(screen.getByRole('button', { name: 'Whole schedule' }));
    fireEvent.click(document.querySelectorAll('.plan-sched .plan-day-btn')[1]);
    const sheet = document.getElementById('plan-day-sheet');
    expect(sheet.querySelectorAll('.plan-tick[data-done="0"]').length).toBe(0);
    expect(within(sheet).getAllByRole('button', { name: /^Read / })[0].querySelector('.plan-item-glyph')).toBeTruthy();
  });
});
