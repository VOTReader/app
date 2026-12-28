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
import { newRun, todayKey } from '../../data/plan-engine.js';
import { startPlan } from '../../data/plan-catalog.js';
import { guardDoubleTaps } from '../../utils/tap-guard.js';
import { PlansScreen } from './PlansScreen.jsx';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const press = async (el) => { fireEvent.keyDown(el, { key: 'Enter' }); el.focus(); fireEvent.click(el); await settle(); };
const button = (name) => screen.getByRole('button', { name });
/** A plan of the Bible in the list, and its own page. */
const start = async () => { await act(async () => { ReadingPlanStore.put({ ...startPlan('bible', new Date()), id: 'b' }); }); await settle(); await press(button(/^The Bible/)); };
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
    await start(); await press(button('Change')); await press(button(/^Pace/));
    expect(title()).toBe('Pace');
    await act(async () => { const run = ReadingPlanStore.active()[0]; ReadingPlanStore.put({ ...run, ticks: Object.fromEntries(run.tracks.flatMap((t) => t.items).map((it) => [it.k, '2026-12-22'])), status: 'finished', finished: '2026-12-22', seen: false }); });
    await settle();
    expect(document.body.textContent).not.toMatch(/Infinity|Amount a day|Pause|Save/);
    expect(title()).toBe('The Bible');
  });
});

describe('Back, when the pages under this one have become the same page', () => {
  const day = todayKey(new Date());
  const end = (id) => act(async () => { const run = ReadingPlanStore.get(id); ReadingPlanStore.put({ ...run, ticks: Object.fromEntries(run.tracks.flatMap((t) => t.items).map((it) => [it.k, day])), status: 'finished', finished: day }); });
  const title = () => screen.getByRole('heading', { level: 1 }).textContent;
  it.each([['the bar\'s', () => press(button(/^Back/))], ['the phone\'s', () => act(async () => { if (!window.__screenBack || !window.__screenBack()) screen.getByRole('button', { name: /^Back/ }).click(); })]])('%s: a plan finished over its Pace is left at the first press', async (_whose, back) => {
    const onBack = vi.fn();
    render(<PlansScreen isRead={() => false} onBack={onBack} />); await settle();
    await start(); await press(button('Change')); await press(button(/^Pace/));
    await end(ReadingPlanStore.active()[0].id); await settle();
    expect(title()).toBe('The Bible');
    await back();
    expect([title(), onBack.mock.calls.length]).toEqual(['Reading plans', 0]);
    await back();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('from "What to read" too', async () => {
    ReadingPlanStore.put({ ...startPlan('psalms', new Date()), id: 'p' }); ReadingPlanStore.put({ ...startPlan('john', new Date()), id: 'j' });
    const onBack = vi.fn();
    render(<PlansScreen isRead={() => false} onBack={onBack} />); await settle();
    await press(button(/^John/)); await press(button('Change')); await press(button(/^What to read/));
    await end('j'); await settle();
    expect(title()).toBe('John');
    await press(button('Back'));
    expect([title(), onBack.mock.calls.length]).toEqual(['Reading plans', 0]);
  });
});

describe('the last reading of the only plan, checked off by its circle', () => {
  it('the page stays the plan\'s and says that it is finished; Back is the list, where it stands under Finished', async () => {
    ReadingPlanStore.put(newRun({ id: 'jude', plan: 'custom', name: 'Jude', tracks: [{ kind: 'bible', by: 'count', items: [{ k: 'jude:1', w: 600 }] }], pace: { mode: 'days', n: 1 } }, new Date()));
    render(<App />);
    await settle();
    await press(button('Reading plans')); await press(button(/^Jude/));
    await press(screen.getByRole('checkbox'));
    expect(ReadingPlanStore.get('jude').status).toBe('finished');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Jude');
    expect(document.activeElement).not.toBe(document.body);   // its circle went with the day's readings
    await press(button('Back'));
    expect([screen.getByRole('heading', { level: 1 }).textContent, screen.getAllByRole('heading', { level: 2 }).pop().textContent]).toEqual(['Reading plans', 'Finished']);
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); });   // its card says something else now: the page's heading
    expect(heading()).toBe('Reading plans');
  });
});

describe('Pause, tapped twice by a finger', () => {
  it('is Pause: the second tap is not the Start that comes to stand there', async () => {
    const off = guardDoubleTaps();
    render(<PlansScreen isRead={() => false} onBack={() => {}} />);
    await settle(); await start();
    fingerTap(button('Pause'), 100, 240); await settle();
    fingerTap(button('Start'), 103, 238); await settle();
    expect(ReadingPlanStore.all().map((r) => r.status)).toEqual(['paused']);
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
      await press(button('All days'));
      expect(__scrollEl.scrollTop).toBe(0);
      requestAnimationFrame(() => { longest = 642; });
      await press(button('Back'));
      expect(__scrollEl.scrollTop).toBe(600);
    } finally { Object.defineProperty(Element.prototype, 'scrollTop', own); }
  });
});

describe('focus follows the reader through Reading plans', () => {
  it('a page opened from another, on its heading; Back, on the button that opened it', async () => {
    ReadingPlanStore.put({ ...startPlan('bible', new Date()), id: 'b' });
    render(<App />); await settle();
    await press(button('Reading plans'));
    expect(heading()).toBe('Reading plans');
    await press(button(/^The Bible/));
    expect(heading()).toBe('The Bible');
    await press(button('Change'));
    expect(heading()).toBe('Change plan');
    await press(button(/^Pace/));
    expect(heading()).toBe('Pace');
    await press(button('Back'));
    expect(document.activeElement).toBe(button(/^Pace/));
    await press(button('Back'));
    expect(document.activeElement).toBe(button('Change'));
    await press(button('Back')); await press(button(/^Back to Yours|^Yours/));
    expect(document.activeElement).toBe(button('Reading plans'));
  });
  it('a new plan started: the list, on the button that opened it, and "Started" is said', async () => {
    render(<App />); await settle();
    await press(button('Reading plans')); await press(button('New')); await press(screen.getByRole('checkbox', { name: /^Studies/ })); await press(button('Add')); await press(button('Done')); await press(button('Start'));
    expect([document.activeElement, ReadingPlanStore.all().length]).toEqual([button('New'), 1]);
    expect(document.getElementById('vot-toast-plan').textContent).toBe('Started');
  });
  it('Pause by the keyboard: the focus is on Start, in its place', async () => {
    render(<App />); await settle();
    await press(button('Reading plans')); await start(); await press(button('Pause'));
    expect(document.activeElement).toBe(button('Start'));
  });
  it('a check leaves the focus on its circle, the last one of the day too', async () => {
    render(<App />); await settle();
    await press(button('Reading plans')); await start();
    for (const box of screen.getAllByRole('checkbox')) { await press(box); expect(document.activeElement).toBe(box); }
  });
  it('the last plan deleted on its page: the list, on its heading', async () => {
    render(<App />); await settle();
    await press(button('Reading plans')); await start();
    await press(button('More')); await press(button('Delete'));
    expect([heading(), ReadingPlanStore.all().length]).toEqual(['Reading plans', 0]);
  });
});
