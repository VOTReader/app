// @ts-nocheck - ScreenLayout / LibraryNav / ConfirmStrip are free globals, as the other personal-study screens
/* intuit-fix #8 (VOTReader intuitiveness walk 11-27, checked by hand): Manage plan's Pause, Start over and Stop were three
   identical pills, the line saying reading stays marked came after them, the length chips re-planned without saying what
   each costs a day, and Finish by sat blank (mm/dd/yyyy) while the line under it named a finish date. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { PlansHub } from './PlansHub.jsx';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { startCatalogPlan } from '../../data/plan-catalog.js';
import { markDay, runStatus } from '../../data/plan-engine.js';
import { _resetPlanNavForTests } from '../../utils/plan-nav.js';

const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(12); return d; };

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

function openManage() {
  const run = markDay(startCatalogPlan('bible-year', null, daysAgo(3)), 0, true, daysAgo(3));
  ReadingPlanStore.put(run);
  render(<PlansHub {...base()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Manage Bible in a Year' }));
  return { run, sheet: screen.getByRole('dialog', { name: 'Manage plan' }) };
}

describe('intuit-fix #8: Manage plan says what each choice does before the tap', () => {
  it('Stop plan is set apart from Pause: its own row, the danger tone; Pause sits alone', () => {
    const { sheet } = openManage();
    const pause = within(sheet).getByRole('button', { name: 'Pause plan' });
    const stop = within(sheet).getByRole('button', { name: 'Stop plan' });
    const over = within(sheet).getByRole('button', { name: 'Start again from day 1' });
    expect(stop.className).toMatch(/\bis-danger\b/);
    expect(pause.className).not.toMatch(/\bis-danger\b/);
    expect(pause.parentElement).not.toBe(stop.parentElement);
    expect(over.parentElement).toBe(stop.parentElement);
  });

  it('the line that reading stays marked comes before the buttons, not after them', () => {
    const { sheet } = openManage();
    const note = within(sheet).getByText('Your reading stays marked whatever you choose here.');
    const pause = within(sheet).getByRole('button', { name: 'Pause plan' });
    // DOCUMENT_POSITION_FOLLOWING: the button comes after the note
    expect(note.compareDocumentPosition(pause) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('each length chip says about how long a day it asks, the shorter length more', () => {
    const { sheet } = openManage();
    const chips = within(within(sheet).getByRole('radiogroup', { name: 'Length' })).getAllByRole('radio');
    expect(chips.map((c) => c.querySelector('.plan-chip-name').textContent)).toEqual(['90 days', '1 year', '2 years']);
    const mins = chips.map((c) => {
      const m = /^about (\d+) min a day$/.exec(c.querySelector('.plan-chip-sub').textContent);
      expect(m, c.textContent).toBeTruthy();
      return Number(m[1]);
    });
    expect(mins[0]).toBeGreaterThan(mins[1]);
    expect(mins[1]).toBeGreaterThan(mins[2]);
    // the radio's name stays the length; its description is the cost
    expect(within(sheet).getByRole('radio', { name: '90 days' })).toBe(chips[0]);
    expect(within(sheet).getByRole('radio', { description: 'about ' + mins[0] + ' min a day' })).toBe(chips[0]);
  });

  it('Finish by shows the date the plan finishes now, and Set waits for a different one', () => {
    const { run, sheet } = openManage();
    const field = within(sheet).getByLabelText('Finish by');
    expect(field.value).toBe(runStatus(run, new Date()).projected);
    const set = within(sheet).getByRole('button', { name: 'Set' });
    expect(set.disabled).toBe(true);
  });
});
