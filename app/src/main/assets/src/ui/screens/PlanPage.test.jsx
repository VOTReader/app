// @ts-nocheck
/* A plan's own page (Corbin, 2026-12-27: "it's hard for me to tell [...] how to pause one, how to start one, how to change one"):
   everything there is to do with a plan stands on it in words, for a plan being read as for one that has ended. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as ReactDOM from 'react-dom';
import { render, screen, cleanup, act, fireEvent, within } from '@testing-library/react';
import { ScreenLayout as RealScreenLayout } from '../components/ScreenLayout.jsx';
import { asRead } from '../components/PlanParts.jsx';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { _resetPlanNavForTests } from '../../utils/plan-nav.js';
import { _resetToasts } from '../../utils/toast.js';
import { dayItems, pauseRun, tickItem, todayKey, totalDays } from '../../data/plan-engine.js';
import { startPlan } from '../../data/plan-catalog.js';
import { stopped } from '../../utils/plan-runs.js';
import { unmeteredNow } from '../../utils/auto-download.js';
import { PlansScreen } from './PlansScreen.jsx';

const NOW = new Date(2026, 11, 27, 9, 30), at = (n) => new Date(2026, 11, 27 + n, 9, 30);
const read = (run, days, from) => { for (let d = 0; d < days; d++) for (const it of dayItems(run, d)) run = tickItem(run, it.k, todayKey(at(from + d)), at(from + d).getTime()); return run; };
let n = 0;
const plan = (kind, from = 0, over = {}) => ({ ...startPlan(kind, at(from), over), id: 'pp' + (++n), created: at(from).getTime() });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const button = (name) => screen.getByRole('button', { name }), none = (name) => screen.queryByRole('button', { name }) === null;
const press = async (el) => { fireEvent.click(el); await settle(); };
const text = (el) => el.textContent.replaceAll('\u00a0', ' ');
const undo = () => press(document.querySelector('.vot-undo-btn'));
const line = () => text(document.querySelector('.pl-line')), title = () => screen.getByRole('heading', { level: 1 }).textContent;
const open = async (run) => { ReadingPlanStore.replaceAll([run]); render(<PlansScreen isRead={() => false} onBack={() => {}} />); await settle(); await press(document.querySelector('.pl-card .ui-row-main')); };
const kept = (run) => ReadingPlanStore.get(run.id);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  globalThis.ReactDOM = ReactDOM;
  globalThis.__scrollEl = null;
  globalThis.ScreenLayout = (p) => <RealScreenLayout hideTabsBtn {...p} />;
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore;
  _resetPlanNavForTests();
});
afterEach(() => { cleanup(); _resetToasts(); vi.useRealTimers(); for (const k of ['ScreenLayout', '__scrollEl', 'ReadingPlanStore']) delete globalThis[k]; });

describe('its name', () => {
  it('comes to stand in the bar once its heading has gone up behind it: what is stopped or deleted at the foot of the page', async () => {
    let seen = null;
    const was = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = class { constructor(fn) { seen = fn; } observe(el) { this.el = el; } disconnect() {} };
    try {
      await open(plan('john', -2));
      const bar = document.querySelector('.top-nav .bar-title');
      expect([bar.textContent, bar.className]).toEqual(['John', 'bar-title is-hero']);
      act(() => seen([{ isIntersecting: false, boundingClientRect: { top: -80 } }]));
      expect(bar.className).toBe('bar-title is-hero is-on');
    } finally { globalThis.IntersectionObserver = was; }
  });
});

describe('what can be changed says what is set', () => {
  it('how much a day, what it reads and what counts, under "Change this plan"', async () => {
    await open(read(plan('john', -2), 2, -2));
    const rows = within(screen.getByRole('group', { name: 'Change this plan' }));
    expect(rows.getAllByRole('button').map((b) => [...b.querySelectorAll('.ui-row-title, .ui-row-meta')].map(text))).toEqual([
      ['How much a day', '5 minutes, every day'], ['What you read', 'John'], ['What counts', 'Only what you read in this plan']]);
    await press(button(/^How much a day/));
    expect(text(document.querySelector('.pl-pace-amount'))).toBe('5 minutes a day');   // the same number behind the row
  });

  it('a plan of the Volumes begun further on says from where', async () => {
    const far = startPlan('volumes', NOW).tracks[0].items[450];
    await open(plan('volumes', 0, { from: far.k }));
    expect(text(button(/^What you read/))).toBe('What you readThe Volumes of Truth, from ' + far.t);
  });

  it('what counts: the wider choice counts from today on, and says from when once it is made; chosen again it keeps its day', async () => {
    const run = plan('john', -2);
    await open(run);
    await press(button(/^What counts/));
    const names = () => screen.getAllByRole('radio').map((r) => r.textContent);
    expect(names()).toEqual(['Only what I read in this plan', 'Everything I read, from today on']);
    await press(screen.getByRole('radio', { name: 'Everything I read, from today on' }));
    expect([kept(run).countAnywhere, kept(run).countFrom, names()[1]]).toEqual([true, '2026-12-27', 'Everything I read, since December 27']);
    vi.setSystemTime(at(4));
    await press(screen.getByRole('radio', { name: 'Everything I read, since December 27' }));
    expect(kept(run).countFrom).toBe('2026-12-27');
    await press(button('Done'));
    expect(text(button(/^What counts/))).toBe('What countsEverything you read, since December 27');
  });
});

describe('Pause, Stop, Start again and Delete, for a plan being read', () => {
  it('Pause this plan: the page says since when, offers to continue, and Undo takes it back', async () => {
    const run = read(plan('john', -2), 2, -2);
    await open(run);
    await press(button('Pause this plan'));
    expect([line(), none('Pause this plan'), text(button(/^Continue/))]).toEqual(['Paused December 27 · day 3 of 21', true, 'Continue John 3']);
    await undo();
    expect([kept(run).status, kept(run).ticks]).toEqual(['running', run.ticks]);
    expect(none('Pause this plan')).toBe(false);
  });

  it('Stop this plan: it has ended, nothing is left to change, and Undo takes it back', async () => {
    const run = read(plan('john', -2), 2, -2);
    await open(run);
    await press(button('Stop this plan'));
    expect([line(), screen.queryByText('Change this plan'), none('Stop this plan'), none('Delete this plan')]).toEqual(['Stopped December 27 · day 3 of 21', null, true, false]);
    expect(document.body.textContent).not.toMatch(/Waiting for you/);   // it read like a paused one
    await undo();
    expect(kept(run).status).toBe('running');
  });

  it('Start again from day 1: a new round begins, the one it was in stays with what was read in it; Undo is as before', async () => {
    const run = read(plan('john', -5), 5, -5);
    await open(run);
    await press(button('Start again from day 1'));
    const [was, now] = ReadingPlanStore.all();
    expect([was.id, was.status, was.ticks]).toEqual([run.id, 'stopped', run.ticks]);
    expect([now.status, now.ticks, totalDays(now), now.countAnywhere, line().slice(0, 11)]).toEqual(['running', {}, 21, false, 'Day 1 of 21']);
    await undo();
    expect(ReadingPlanStore.all().map((r) => [r.id, r.status, r.ticks])).toEqual([[run.id, 'running', run.ticks]]);
    expect(title()).toBe('Reading plans');
  });

  it('nothing read yet: there is nothing to start again', async () => { await open(plan('john')); expect(none('Start again from day 1')).toBe(true); });

  it('Delete this plan asks, then the list is there without it, and Undo brings it back', async () => {
    const run = read(plan('john', -2), 2, -2);
    ReadingPlanStore.replaceAll([run, plan('bible')]);
    render(<PlansScreen isRead={() => false} onBack={() => {}} />); await settle();
    await press(button(/^John/));
    await press(button('Delete this plan'));
    expect(kept(run)).toBeTruthy();
    await press(within(screen.getByRole('dialog', { name: 'Delete this plan?' })).getByRole('button', { name: 'Delete' }));
    expect([kept(run), title()]).toEqual([null, 'Reading plans']);
    await undo();
    expect([kept(run).status, kept(run).ticks]).toEqual(['running', run.ticks]);
  });
});

describe('a plan that has ended', () => {
  it('stopped: it can go on, start again or be deleted', async () => {
    await open(stopped(read(plan('john', -9), 3, -9), at(-3)));
    expect([line(), none(/^Continue/), none('Start again from day 1'), none('Delete this plan'), none('Pause this plan'), none('Stop this plan')]).toEqual(['Stopped December 24 · day 4 of 21', false, false, false, true, true]);
  });
  it('paused: everything can still be changed, and it can be stopped', async () => {
    await open(pauseRun(read(plan('john', -9), 3, -9), at(-3)));
    expect([none(/^Continue/), none(/^How much a day/), none('Stop this plan'), none('Pause this plan')]).toEqual([false, false, false, true]);
  });
});

describe('every day of it, on a page of its own', () => {
  it('the days read behind one line, then today and what comes; the row says what comes tomorrow', async () => {
    await open(read(plan('john', -2), 2, -2));
    expect(text(button(/^All 21 days/))).toBe('All 21 daysTomorrow: John 4');
    await press(button(/^All 21 days/));
    expect(title()).toBe('All 21 days');
    const rows = [...document.querySelectorAll('.pl-day-row')].map((r) => text(r.querySelector('.pl-day-when')) + ' | ' + text(r.querySelector('.pl-day-what')));
    expect([rows.length, ...rows.slice(0, 3)]).toEqual([20, 'Days 1-2 | John 1-2', 'Today | John 3', 'Tomorrow | John 4']);
    await press(button('Back'));
    expect(title()).toBe('John');
  });

  it('a line breaks between readings: a book\'s number, its name, its chapters and the comma are one piece', () => {
    const { container } = render(<p>{asRead('Deuteronomy 32-34, 1 Corinthians 2-6 and 3 letters')}</p>);
    expect([...container.querySelectorAll('.ui-nowrap')].map((x) => x.textContent)).toEqual(['Deuteronomy 32-34,', '1 Corinthians 2-6', 'and 3 letters']);
  });
});

describe('the next week’s audio', () => {
  const connection = (value) => Object.defineProperty(window.navigator, 'connection', { configurable: true, value });
  afterEach(() => connection(undefined));

  it('has its switch where the phone can tell it is on Wi-Fi, and nowhere else: nothing would come', async () => {
    const run = plan('john'), row = () => screen.queryByRole('switch', { name: /^Download the next week/ });
    await open(run);
    expect([unmeteredNow(), row()]).toEqual([false, null]);   // an iPhone's browser, a computer
    cleanup(); _resetPlanNavForTests();
    connection({ type: 'cellular' }); await open(run);
    expect(row().getAttribute('aria-checked')).toBe('true');
    await press(row());
    expect([kept(run).autoAudio, row().getAttribute('aria-checked')]).toEqual([false, 'false']);
  });
});
