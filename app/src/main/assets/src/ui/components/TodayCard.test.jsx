// @ts-nocheck
/* TodayCard (rp1): Home's up-next card, slim rows to the layout mock read.png (2026-11-10). */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, act } from '@testing-library/react';
import { TodayCard, useNow } from './TodayCard.jsx';

afterEach(cleanup);

const row = (o) => ({ id: 'bible-year', name: 'Bible in a Year', loading: false, label: 'Genesis 47-50', done: false,
  day: 46, totalDays: 365, behind: 0, finished: false, next: { bid: 'genesis', cid: 47 }, again: null,
  listen: [{ bid: 'genesis', cid: 47 }, { bid: 'genesis', cid: 48 }], todayTicked: 0, todayCount: 4, minutes: 13, tomorrow: '', ...o });

describe('TodayCard (the up-next card)', () => {
  it('shows nothing with no plan, no offer and no Continue row', () => {
    const { container } = render(<TodayCard rows={[]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('one plan: one slim row, "Bible in a Year · Day 47 of 365" (walk #37: the plan is named), the portion, Read, and a Listen pill for today’s portion', () => {
    const onRead = vi.fn(), onListen = vi.fn();
    const { container } = render(<TodayCard rows={[row({ todayTicked: 2, listen: [{ bid: 'genesis', cid: 49 }, { bid: 'genesis', cid: 50 }], next: { bid: 'genesis', cid: 49 } })]}
      onRead={onRead} onListen={onListen} onOpenPlans={vi.fn()} markAsReadEnabled />);
    expect(container.querySelectorAll('.upnext-row')).toHaveLength(1);
    expect(container.querySelector('.upnext-eyebrow').textContent).toBe('Bible in a Year · Day 47 of 365');
    expect(screen.getByText('Genesis 47-50')).toBeTruthy();
    expect(container.textContent).not.toMatch(/%|Plans/);   // C10: no percentage; plans live in the Library
    fireEvent.click(screen.getByRole('button', { name: 'Read Genesis 47-50' }));
    expect(onRead).toHaveBeenCalledWith({ bid: 'genesis', cid: 49 }, 'bible-year');
    const listen = screen.getByRole('button', { name: 'Listen to Genesis 47-50' });
    expect(listen.className).toBe('upnext-pill');
    expect(listen.textContent).toBe('Listen');   // not a bare '18 min' beside '15 min left' (2320 five-second test)
    fireEvent.click(listen);
    expect(onListen).toHaveBeenCalledWith([{ bid: 'genesis', cid: 49 }, { bid: 'genesis', cid: 50 }], 'bible-year');
  });

  it('a day read through is one row: "Done today", tomorrow\'s reading on its own line, and Read ahead, no pills', () => {
    const onRead = vi.fn();
    const { container } = render(<TodayCard rows={[row({ done: true, tomorrow: 'Exodus 1-4', next: { bid: 'exodus', cid: 1 }, again: { bid: 'genesis', cid: 47 } })]}
      onRead={onRead} onListen={vi.fn()} onOpenPlans={vi.fn()} markAsReadEnabled />);
    expect(container.querySelectorAll('.upnext-row')).toHaveLength(1);
    expect(container.querySelector('.upnext-title').textContent).toBe('Done today');
    expect(container.querySelector('.upnext-sub').textContent).toBe('Tomorrow: Exodus 1-4');
    fireEvent.click(screen.getByRole('button', { name: 'Read ahead' }));
    expect(onRead).toHaveBeenLastCalledWith({ bid: 'exodus', cid: 1 }, 'bible-year');
    expect(screen.queryByRole('button', { name: /Listen|^Read Genesis/ })).toBeNull();
  });

  it('two plans: a row each, named by plan and day; a third waits on the Reading plans screen', () => {
    const onRead = vi.fn();
    const rows = [row(), row({ id: 'volumes', name: 'The Volumes in Order', label: 'Volume Two, Letters 14-15', day: 11, totalDays: 120, next: { bid: 'volume-two', cid: 'x' }, listen: [{ bid: 'volume-two', cid: 'x' }] }),
      row({ id: 'third', name: 'Third', label: 'Psalm 1' })];
    const { container } = render(<TodayCard rows={rows} onRead={onRead} onListen={vi.fn()} onOpenPlans={vi.fn()} markAsReadEnabled />);
    expect(container.querySelectorAll('[data-plan]')).toHaveLength(2);
    expect([...container.querySelectorAll('[data-plan] .upnext-eyebrow')].map((e) => e.textContent)).toEqual(['Bible in a Year · Day 47 of 365', 'The Volumes in Order · Day 12 of 120']);
    expect(screen.queryByText('Psalm 1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Read Volume Two, Letters 14-15' }));
    expect(onRead).toHaveBeenCalledWith({ bid: 'volume-two', cid: 'x' }, 'volumes');
  });

  it('never scores or nags: a plan behind says nothing of it here, and its text opens the plan’s page (plans2 3.8, 3.9)', () => {
    const onOpenPlan = vi.fn();
    const { container } = render(<TodayCard rows={[row({ behind: 3 })]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={vi.fn()} onOpenPlan={onOpenPlan} markAsReadEnabled={false} />);
    expect(container.textContent).not.toMatch(/streak|catch up|behind|Mark as read/i);
    expect(container.querySelectorAll('.upnext-row')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /^Open Bible in a Year: / }));
    expect(onOpenPlan).toHaveBeenCalledWith('bible-year');
  });

  it('a paused plan is one quiet line with Resume, after the running ones; one not started says when it starts (2235)', () => {
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    const key = tomorrow.getFullYear() + '-' + String(tomorrow.getMonth() + 1).padStart(2, '0') + '-' + String(tomorrow.getDate()).padStart(2, '0');
    const { container } = render(<TodayCard rows={[row({ id: 'p', name: 'Psalms', paused: true }), row({ id: 'n', notStarted: true, start: key, status: { key: 'starts', text: 'Starts tomorrow', behind: 0 } })]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={vi.fn()} />);
    expect([...container.querySelectorAll('[data-plan]')].map((el) => el.getAttribute('data-plan'))).toEqual(['n', 'p']);
    // 2310: the eyebrow is the status, the title the first day's reading (it said 'Today' over 'Starts ...').
    expect(container.querySelector('[data-plan="n"] .upnext-eyebrow').textContent).toBe('Bible in a Year · Starts tomorrow');
    expect(container.querySelector('[data-plan="n"] .upnext-title').textContent).toBe('Genesis 47-50');
    expect(container.querySelector('.upnext-paused').textContent).toBe('Psalms · PausedResume plan');
    expect(screen.getByRole('button', { name: 'Resume Psalms' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Read / })).toBeNull();
  });

  it('the eyebrow is the plan\'s status: On track, or N days behind, which opens the plan on Catch up (2235)', () => {
    const onOpenPlan = vi.fn();
    const { container, rerender } = render(<TodayCard rows={[row({ status: { key: 'ontrack', text: 'On track', behind: 0 } })]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={vi.fn()} onOpenPlan={onOpenPlan} />);
    expect(container.querySelector('.upnext-eyebrow').textContent).toBe('Bible in a Year · Day 47 of 365');
    rerender(<TodayCard rows={[row({ status: { key: 'behind', text: '3 days behind · finishes Nov 14', behind: 3 } })]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={vi.fn()} onOpenPlan={onOpenPlan} />);
    fireEvent.click(screen.getByRole('button', { name: 'Bible in a Year: 3 days behind · finishes Nov 14. Catch up' }));
    expect(onOpenPlan).toHaveBeenCalledWith('bible-year', { catchUp: true });
    expect(screen.getByRole('button', { name: /^Read / })).toBeTruthy();
  });

  it('walk #37 at 180%: "Day 47 of 365" stays on one line after the plan name (it broke as "Day 47 of" / "365")', () => {
    const { container } = render(<TodayCard rows={[row({ status: { key: 'ontrack', text: 'On track', behind: 0 } })]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={vi.fn()} onOpenPlan={vi.fn()} />);
    const eb = container.querySelector('.upnext-eyebrow');
    expect(eb.textContent).toBe('Bible in a Year · Day 47 of 365');
    expect(eb.querySelector('.upnext-keep').textContent).toBe('Day 47 of 365');
  });

  it("0130: 'Manage ›' ends the eyebrow and opens the plan on Manage; the behind status keeps Catch up without a chevron", () => {
    const onOpenPlan = vi.fn();
    const { container } = render(<TodayCard rows={[row({ status: { key: 'behind', text: '3 days behind · finishes Nov 14', behind: 3 } })]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={vi.fn()} onOpenPlan={onOpenPlan} />);
    // stack-check (2026-11-28): with #37's name in front, the finish date wrapped the eyebrow at phone width and put
    // Manage on a line alone (the behind card 178 px vs on track 146 px); Home names the slip, the date stays in the
    // button's name, the plan list and Catch up.
    expect(container.querySelector('.upnext-status-btn').textContent).toBe('Bible in a Year · 3 days behind');
    expect(container.querySelector('.upnext-status-btn').getAttribute('aria-label')).toBe('Bible in a Year: 3 days behind · finishes Nov 14. Catch up');
    fireEvent.click(screen.getByRole('button', { name: 'Manage Bible in a Year' }));
    expect(onOpenPlan).toHaveBeenCalledWith('bible-year', { manage: true });
    expect(container.querySelector('.upnext-manage').textContent).toBe('Manage ›');
  });

  it('a plan just finished keeps a row until it is opened or dismissed (plans2 3.7)', () => {
    const onOpenPlan = vi.fn();
    const { container } = render(<TodayCard rows={[row({ finished: true })]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={vi.fn()} onOpenPlan={onOpenPlan} />);
    // 0430: its eyebrow says it is a plan, as every plan card on Home does (CSS draws it PLAN FINISHED)
    expect(container.querySelector('.upnext-offer .upnext-eyebrow').textContent).toBe('Plan finished');
    fireEvent.click(screen.getByRole('button', { name: /You finished Bible in a Year/ }));
    expect(onOpenPlan).toHaveBeenCalledWith('bible-year');
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
  });

  it('with no plan, offers one in one row: "Start a reading plan ›" opens the plans, × (Not now) hides it (C8)', () => {
    const onOpenPlans = vi.fn(), onHideOffer = vi.fn();
    const { container } = render(<TodayCard rows={[]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={onOpenPlans} offerStart onHideOffer={onHideOffer} />);
    expect(container.querySelectorAll('.upnext-row')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Start a reading plan/ }));
    expect(onOpenPlans).toHaveBeenCalled();
    const x = screen.getByRole('button', { name: 'Not now' });
    expect(x.textContent).toBe('×');
    fireEvent.click(x);
    expect(onHideOffer).toHaveBeenCalled();
  });

  it('Continue (the children) is the card’s last row, and holds the card up alone', () => {
    const cont = <button type="button" className="upnext-row upnext-go">Continue</button>;
    const { container } = render(<TodayCard rows={[row()]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={vi.fn()} markAsReadEnabled>{cont}</TodayCard>);
    const rowsNow = container.querySelectorAll('.upnext-row');
    expect(rowsNow).toHaveLength(2);
    expect(rowsNow[1].textContent).toBe('Continue');
    cleanup();
    const alone = render(<TodayCard rows={[]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={vi.fn()}>{cont}</TodayCard>);
    expect(alone.container.querySelectorAll('.upnext-row')).toHaveLength(1);
  });

  it('a Volumes plan waiting for the letters to load says so, with nothing to press yet', () => {
    render(<TodayCard rows={[row({ id: 'volumes', name: 'The Volumes in Order', loading: true, label: '', next: null })]} onRead={vi.fn()} onListen={vi.fn()} onOpenPlans={vi.fn()} markAsReadEnabled />);
    expect(screen.getByText('Loading the Volumes…')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

// Sweep low (mw9): the date was read again only on a return to the front, so a Home screen left open
// across midnight kept yesterday's portion, day number and 'behind' count.
describe('useNow', () => {
  function NowProbe() { return <span data-testid="now">{useNow().getDate()}</span>; }

  it('turns over at local midnight while the app stays open, and drops its timer on unmount', () => {
    vi.useFakeTimers({ now: new Date(2026, 9, 13, 23, 59, 30), toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      const { unmount } = render(<NowProbe />);
      expect(screen.getByTestId('now').textContent).toBe('13');
      act(() => { vi.advanceTimersByTime(29_000); });
      expect(screen.getByTestId('now').textContent).toBe('13');
      act(() => { vi.advanceTimersByTime(2_000); });
      expect(screen.getByTestId('now').textContent).toBe('14');
      // ... and again the next night.
      act(() => { vi.advanceTimersByTime(24 * 3600_000); });
      expect(screen.getByTestId('now').textContent).toBe('15');
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
