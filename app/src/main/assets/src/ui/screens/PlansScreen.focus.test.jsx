// @ts-nocheck
/* Reading plans is one screen holding pages of its own (utils/plan-nav.js). 2026-12-22, by keyboard and by ear: Start
   dropped the focus to <body>, and nothing said that a plan had begun. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as ReactDOM from 'react-dom';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { ScreenLayout as RealScreenLayout } from '../components/ScreenLayout.jsx';
import { RouteFocusScope } from '../../hooks/use-route-focus.js';
import { fingerTap } from '../pager/test-utils.jsx';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { _resetPlanNavForTests } from '../../utils/plan-nav.js';
import { changePace, dayItems, newRun, tickItem, todayKey } from '../../data/plan-engine.js';
import { startPlan } from '../../data/plan-catalog.js';
import { longDate } from '../../utils/plan-now.js';
import { guardDoubleTaps } from '../../utils/tap-guard.js';
import { PlansScreen } from './PlansScreen.jsx';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const press = async (el) => { fireEvent.keyDown(el, { key: 'Enter' }); el.focus(); fireEvent.click(el); await settle(); };
const button = (name) => screen.getByRole('button', { name });
/** A new plan of the Bible, from the start page. */
const start = async () => { await press(button(/^The Bible/)); await press(button(/^Start/)); };
const heading = () => { const h = document.activeElement; return h && h.tagName === 'H1' ? h.textContent : h && h.outerHTML.slice(0, 90); };

function App() {
  const [at, go] = React.useState('library');
  return (
    <RouteFocusScope screen={at} tab="0">
      {at === 'library' ? (
        <div className="screen-layout"><nav className="top-nav"><h1>Yours</h1></nav>
          <button type="button">Notes</button><button type="button" onClick={() => go('reading-plans')}>Reading plans</button></div>
      ) : <PlansScreen isRead={() => false} onBack={() => go('library')} />}
    </RouteFocusScope>
  );
}

beforeEach(() => {
  globalThis.ReactDOM = ReactDOM;
  globalThis.__scrollEl = null;
  globalThis.ScreenLayout = (p) => <RealScreenLayout hideTabsBtn {...p} />;
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore;
  _resetPlanNavForTests();
});
afterEach(() => { cleanup(); for (const k of ['ScreenLayout', '__scrollEl', 'ReadingPlanStore']) delete globalThis[k]; });

describe('a plan a friend\'s link opened over the pages he was on (break2)', () => {
  it('the phone\'s Back is those pages: the screen stays, so the press is said to be used here', async () => {
    const onBack = vi.fn();
    const { rerender } = render(<PlansScreen isRead={() => false} onBack={onBack} over />);
    expect(window.__screenBack()).toBe(true);
    expect(onBack).toHaveBeenCalledTimes(1);
    rerender(<PlansScreen isRead={() => false} onBack={onBack} />);   // opened from anywhere else, its Back leaves the screen
    expect(window.__screenBack).toBeFalsy();
  });
});

describe('a plan finished meanwhile (its last reading heard to the end, or read in another tab)', () => {
  it('the page of what can be changed is its own page: there is nothing left to change ("a psalm every Infinity days")', async () => {
    render(<PlansScreen isRead={() => false} onBack={() => {}} />);
    await settle();
    const title = () => screen.getByRole('heading', { level: 1 }).textContent;
    await start(); await press(button(/^How much a day/));
    expect(title()).toBe('How much a day');
    await act(async () => { const run = ReadingPlanStore.active()[0]; ReadingPlanStore.put({ ...run, ticks: Object.fromEntries(run.tracks.flatMap((t) => t.items).map((it) => [it.k, '2026-12-22'])), status: 'finished', finished: '2026-12-22', seen: false }); });
    await settle();
    expect(document.body.textContent).not.toMatch(/Infinity|How much a day|Pause this plan|Stop this plan/);
    expect(title()).toBe('The Bible');
  });
});

describe('Back, when the pages under this one have become the same page', () => {
  const day = todayKey(new Date());
  const end = (id) => act(async () => { const run = ReadingPlanStore.get(id); ReadingPlanStore.put({ ...run, ticks: Object.fromEntries(run.tracks.flatMap((t) => t.items).map((it) => [it.k, day])), status: 'finished', finished: day }); });
  const title = () => screen.getByRole('heading', { level: 1 }).textContent;
  it.each([['the bar\'s', () => press(button(/^Back/))], ['the phone\'s', () => act(async () => { if (!window.__screenBack || !window.__screenBack()) screen.getByRole('button', { name: /^Back/ }).click(); })]])('%s: a plan finished over "How much a day" is left at the first press', async (_whose, back) => {
    const onBack = vi.fn();
    render(<PlansScreen isRead={() => false} onBack={onBack} />); await settle();
    await start(); await press(button(/^How much a day/));
    await end(ReadingPlanStore.active()[0].id); await settle();
    expect(title()).toBe('The Bible');
    await back();
    expect([title(), onBack.mock.calls.length]).toEqual(['Reading plans', 0]);
    await back();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('from "What you read" too', async () => {
    ReadingPlanStore.put({ ...startPlan('psalms', new Date()), id: 'p' }); ReadingPlanStore.put({ ...startPlan('john', new Date()), id: 'j' });
    const onBack = vi.fn();
    render(<PlansScreen isRead={() => false} onBack={onBack} />); await settle();
    await press(button(/^John/)); await press(button(/^What you read/));
    await end('j'); await settle();
    expect(title()).toBe('John');
    await press(button('Back'));
    expect([title(), onBack.mock.calls.length]).toEqual(['Reading plans', 0]);
  });
});

describe('the last reading of the only plan, checked off by its circle', () => {
  it('the page stays the plan\'s and says that it is finished; Back is the list, where it stands under Ended', async () => {
    ReadingPlanStore.put(newRun({ id: 'jude', plan: 'custom', name: 'Jude', tracks: [{ kind: 'bible', by: 'count', items: [{ k: 'jude:1', w: 600 }] }], pace: { mode: 'days', n: 1 } }, new Date()));
    render(<App />);
    await settle();
    await press(button('Reading plans')); await press(button(/^Jude/));
    await press(screen.getByRole('checkbox'));
    expect(ReadingPlanStore.get('jude').status).toBe('finished');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Jude');
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'You finished it' }));
    await press(button('Back'));
    expect([screen.getByRole('heading', { level: 1 }).textContent, screen.getByRole('heading', { level: 2 }).textContent]).toEqual(['Reading plans', 'Ended']);
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); });   // its card says something else now: the page's heading
    expect(heading()).toBe('Reading plans');
  });
});

describe('"What you read" changed with today read and tomorrow begun', () => {
  it('the plan finishes by the date it was given, on its own page as on "How much a day"', async () => {
    const now = new Date(), day = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return todayKey(d); };
    let run = changePace(startPlan('john', now), { mode: 'by', date: day(13) }, now);
    for (const it of [...dayItems(run, 0), dayItems(run, 1)[0]]) run = tickItem(run, it.k, day(0), now.getTime());
    ReadingPlanStore.put(run);
    render(<PlansScreen isRead={() => false} onBack={() => {}} />);
    await settle(); await press(button(/^John/));
    const line = () => document.querySelector('.pl-line').textContent, by = 'finishes ' + longDate(day(13), now);
    expect(line()).toContain(by);
    await press(button(/^What you read/));
    await press(screen.getByRole('checkbox', { name: 'Volume One' })); await press(button('Use these'));
    expect(line()).toContain(by);
    await press(button(/^How much a day/));
    expect(screen.getByLabelText(/^Finish date/).value).toBe(day(13));
    expect(Object.keys(ReadingPlanStore.get(run.id).ticks)).toEqual(Object.keys(run.ticks));
  });
});

describe('Pause and Stop, tapped twice by a finger', () => {
  it.each([
    ['stopped', /^Stop this plan/, /^Delete this plan/, 610],
    ['paused', /^Pause this plan/, /^How much a day/, 540],
  ])('it is %s, and the second tap is not the button that comes to stand there', async (status, row, there, y) => {
    const off = guardDoubleTaps();
    render(<PlansScreen isRead={() => false} onBack={() => {}} />);
    await settle();
    await start();
    fingerTap(button(row), 180, y);
    await settle();
    fingerTap(button(there), 183, y - 4);
    await settle();
    expect(ReadingPlanStore.all().map((r) => r.status)).toEqual([status]);
    expect([screen.getByRole('heading', { level: 1 }).textContent, screen.queryByRole('dialog')]).toEqual(['The Bible', null]);
    off(); delete document.elementFromPoint;
  });
});

describe('a page of the plan he comes back to', () => {
  it('stands where he left it: the room for the bar at the foot, which comes a frame on, is counted', async () => {
    const at = new WeakMap(), own = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    let longest = 562;
    Object.defineProperty(Element.prototype, 'scrollTop', { configurable: true,
      get() { return at.get(this) || 0; },
      set(y) { at.set(this, Math.min(y, longest)); } });
    try {
      render(<PlansScreen isRead={() => false} onBack={() => {}} />);
      await start();
      at.set(__scrollEl, 600); fireEvent.scroll(__scrollEl);
      await press(button(/^How much a day/));
      expect(__scrollEl.scrollTop).toBe(0);
      requestAnimationFrame(() => { longest = 642; });
      await press(button('Back'));
      expect(__scrollEl.scrollTop).toBe(600);
    } finally { Object.defineProperty(Element.prototype, 'scrollTop', own); }
  });
});

describe('focus follows the reader through Reading plans', () => {
  it('Start lands on the plan it began; a page opened from it, on its heading; Back, on the button that opened it', async () => {
    render(<App />);
    await settle();
    await press(button('Reading plans'));
    expect(heading()).toBe('A reading plan');
    await start();
    expect(heading()).toBe('The Bible');
    await press(button(/^How much a day/));
    expect(heading()).toBe('How much a day');
    await press(button('Back'));
    expect(document.activeElement).toBe(button(/^How much a day/));
    // out of the screen by the list, which the plan is on now; the row that opened Reading plans has it again
    await press(button('Back'));
    expect(heading()).toBe('Reading plans');
    await press(button(/^Back to Yours|^Yours/));
    expect(document.activeElement).toBe(button('Reading plans'));
  });

  it('the last check of a day: the card has the focus and its name is "Day 1 is done"; a day read is said to be read', async () => {
    render(<App />);
    await settle();
    await press(button('Reading plans'));
    await start();
    const boxes = () => screen.queryAllByRole('checkbox', { checked: false });
    const n = boxes().length;
    for (let i = 0; i < n; i++) {
      const box = boxes()[0];
      await press(box);
      if (i < n - 1) expect(document.activeElement, 'a check that leaves more to read stays where it is').toBe(box);
    }
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Day 1 is done' }));
    await press(button(/^All \d+ days/));
    expect(heading()).toMatch(/^All \d+ days$/);
    expect(button(/Day 1.*, read/)).toBeTruthy();
    // "All 297 days" goes with its own press: the first day that was not there before
    await press(button(/^All \d+ days$/));
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    const days = [...document.querySelectorAll('.pl-days')].pop().querySelectorAll('.pl-day-row');
    expect([...days].indexOf(document.activeElement)).toBe(31);
  });

  it('the last plan deleted from the list: the start page is the bottom page again, not one under an empty list', async () => {
    render(<App />);
    await settle();
    await press(button('Reading plans'));
    await start();
    await press(button('Back'));
    await press(button('Pause The Bible'));
    await press(button(/^The Bible/));
    await press(button('Delete this plan')); await press(button('Delete'));
    expect(document.querySelector('h1').textContent).toBe('A reading plan');
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    await press(button(/^Back to Yours|^Yours/));
    expect(document.activeElement).toBe(button('Reading plans'));
  });

  it('how much a day is a slider with a name, and its value is said once', async () => {
    render(<App />);
    await press(button('Reading plans')); await press(button(/^The Bible/));
    const s = screen.getByRole('slider', { name: 'How much a day' });
    expect(s.getAttribute('aria-valuetext')).toMatch(/minutes a day, .*finishes /);
  });
});
