// @ts-nocheck
/* intuit-fix #18 (VOTReader intuitiveness walk 11-27, checked by hand): a plan's preview schedule, before the plan is
   started, was titled like a live one: row 1 read "Today" with "0 of 3", and nothing said the plan had not started. */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { PlanSchedule } from './PlanSchedule.jsx';
import { startCatalogPlan } from '../../data/plan-catalog.js';

afterEach(() => cleanup());

const draft = () => startCatalogPlan('bible-year', null, new Date());

describe('intuit-fix #18: a plan not yet started reads as a preview', () => {
  it('says it has not started and how to start it', () => {
    render(<PlanSchedule run={draft()} now={new Date()} preview onRead={() => {}} />);
    expect(screen.getByText('Not started yet. Go back and tap Start plan to begin.')).toBeTruthy();
  });

  it('row 1 is Day 1 with its minutes, not "Today" with "0 of 3"', () => {
    render(<PlanSchedule run={draft()} now={new Date()} preview onRead={() => {}} />);
    const first = document.querySelector('.plan-sched .plan-day-btn');
    expect(first.querySelector('.plan-day-n').textContent).toBe('Day 1');
    expect(first.querySelector('.plan-day-min').textContent).toMatch(/^\d+ min$/);
    expect(first.getAttribute('aria-label')).toMatch(/^Day 1, /);
    expect(document.querySelector('.plan-sched-item.is-today')).toBeNull();
  });

  it("a running plan's schedule still says Today", () => {
    render(<PlanSchedule run={draft()} now={new Date()} onRead={() => {}} />);
    expect(document.querySelector('.plan-sched .plan-day-n').textContent).toBe('Today');
  });

  it("the preview's Day sheet says the plan has not started", () => {
    render(<PlanSchedule run={draft()} now={new Date()} preview onRead={() => {}} />);
    fireEvent.click(document.querySelector('.plan-sched .plan-day-btn'));
    expect(document.querySelector('#plan-day-sheet .plan-sheet-sub').textContent).toMatch(/ · not started$/);
  });
});
