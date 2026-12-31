// @ts-nocheck
/* A plan's own page and its calendar (Corbin's layout of 12-28), over the real store. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act, fireEvent, within } from '@testing-library/react';
import { ScreenLayout as RealScreenLayout } from '../components/ScreenLayout.jsx';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { _resetPlanNavForTests, openPlanNav } from '../../utils/plan-nav.js';
import { setReadingHost } from '../../utils/reading-list.js';
import { _resetToasts } from '../../utils/toast.js';
import { dayItems, pauseRun, tickItem, todayKey, runStatus } from '../../data/plan-engine.js';
import { startPlan } from '../../data/plan-catalog.js';
import { newSet, planOfSet } from '../../utils/plan-set.js';
import { asRead } from '../components/PlanParts.jsx';
import { PlansScreen } from './PlansScreen.jsx';

const NOW = new Date(2026, 11, 27, 9, 30), at = (n) => new Date(2026, 11, 27 + n, 9, 30);   // a Sunday
const readDay = (run, d, n) => { for (const it of dayItems(run, d)) run = tickItem(run, it.k, todayKey(at(n)), at(n).getTime()); return run; };
const old = (id, kind, n = 0) => ({ ...startPlan(kind, at(n)), id, created: at(n).getTime() });
/** Ruth's four chapters and Jude to 3 John side by side, one of each a day. */
const mixed = (n = 0, over = {}) => ({ ...planOfSet({ ...newSet(), name: 'Two at once', parts: [{ name: 'Ruth', picks: [{ t: 'b', id: 'ruth', some: null }], n: 1, at: null }, { name: 'John', picks: [{ t: 'b', id: 'john', some: null }], n: 2, at: null }], ...over }, at(n)), id: 'two' });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const button = (name) => screen.getByRole('button', { name });
const none = (name) => screen.queryByRole('button', { name }) === null;
const press = async (el) => { fireEvent.click(el); await settle(); };
const text = (sel) => [...document.querySelectorAll(sel)].map((x) => x.textContent.replaceAll('\u00a0', ' '));
const heads = () => text('h2').filter(Boolean);
const saved = (id = 'two') => ReadingPlanStore.get(id);
const undo = () => press(document.querySelector('.vot-undo-btn'));
const open = async (run) => {
  const tab = { id: 't', screen: 'reading-plans', plansAt: null };
  setReadingHost({ tab: () => tab, patch: (p) => { Object.assign(tab, typeof p === 'function' ? p(tab) : p); } });
  ReadingPlanStore.replaceAll([run]); openPlanNav([{ v: 'home' }, { v: 'plan', id: run.id }]); render(<PlansScreen isRead={() => false} onBack={() => {}} />); await settle();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  globalThis.__scrollEl = null;
  globalThis.ScreenLayout = (p) => <RealScreenLayout hideTabsBtn {...p} />;
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore;
  _resetPlanNavForTests();
});
afterEach(() => { cleanup(); setReadingHost(null); _resetToasts(); vi.useRealTimers(); for (const k of ['ScreenLayout', '__scrollEl', 'ReadingPlanStore']) delete globalThis[k]; });

describe('a plan being read', () => {
  it('how far, when it ends, today, the days ahead and its parts', async () => {
    await open(mixed());
    expect(text('.pl-top p')).toEqual(['0%Ends Jan 6, 2027']);
    expect(heads()).toEqual(['Today', 'Ahead', 'Parts']);
    expect(text('.pl-read-name')).toEqual(['Ruth 1', 'John 1', 'John 2']);
    expect(text('.pl-ahead-row')[0]).toBe('Ruth 2, John 3-4Mon, Dec 28');
    expect(text('.pl-ahead-row')).toHaveLength(5);
    expect(text('.pl-step-row')).toEqual(['Ruth0%', 'John0%']);
  });
  it('Pause is on it once, and not under its dots', async () => {
    await open(mixed());
    expect(screen.getAllByRole('button', { name: /Pause/ })).toHaveLength(1);
    await press(button('More'));
    expect([...screen.getByRole('dialog').querySelectorAll('.ui-sheet-action')].map((b) => b.textContent)).toEqual(['Start over', 'Delete']);   // a plan of one's own has no link
  });
  it('a reading checked off is counted, and Undo of a later press keeps it', async () => {
    await open(mixed());
    await press(screen.getByRole('checkbox', { name: 'Ruth 1, read' }));
    expect(text('.ui-label-aside')[0]).toBe('1 of 3');
    await press(button('Skip today'));
    expect([Object.keys(saved().ticks), saved().dates]).toEqual([['ruth:1'], { '2026-12-27': 0 }]);
    await undo();
    expect([Object.keys(saved().ticks), saved().dates || {}]).toEqual([['ruth:1'], {}]);
  });
  it('Read ahead puts the next day\'s readings under today\'s', async () => {
    await open(mixed());
    for (const box of screen.getAllByRole('checkbox')) await press(box);
    expect(text('.ui-label-aside')[0]).toBe('3 of 3');
    await press(button('Read ahead'));
    expect(text('.pl-read-name')).toEqual(['Ruth 1', 'Ruth 2', 'John 1', 'John 2', 'John 3', 'John 4']);
    expect(text('.pl-ahead-row')[0]).toBe('Ruth 3, John 5-6Mon, Dec 28');
  });
  it('Skip today: nothing today, everything a day later', async () => {
    await open(mixed());
    await press(button('Skip today'));
    expect(text('.pl-none')).toEqual(['Skipped']);
    expect([text('.pl-ahead-row')[0], text('.pl-top p')[0]]).toEqual(['Ruth 1, John 1-2Mon, Dec 28', '0%Ends Jan 7, 2027']);
    await press(button('Read ahead'));
    expect(text('.pl-read-name')).toEqual(['Ruth 1', 'John 1', 'John 2']);
  });
});

describe('behind', () => {
  const behind = () => readDay(mixed(-4), 0, -4);   // 23 read; 24, 25 and 26 missed
  it('says so, with four ways to catch up and where each leads', async () => {
    await open(behind());
    expect(text('.pl-late > b')).toEqual(['3 days behind']);
    await press(button('Catch up'));
    const sheet = screen.getByRole('dialog', { name: '3 days behind' });
    expect(sheet.querySelector('.ui-sheet-sub').textContent.replaceAll('\u00a0', ' ')).toBe('9 chapters missed');
    expect([...sheet.querySelectorAll('.ui-row-title')].map((x) => x.textContent)).toEqual(['A little more each day', 'Finish later', 'Read it all today', 'Skip what I missed']);
    expect([...sheet.querySelectorAll('.ui-row-meta')].map((x) => x.textContent.replaceAll('\u00a0', ' '))).toEqual(['Ends Jan 2, 2027', 'Ends Jan 5, 2027', '11 chapters', 'Ends Jan 2, 2027']);
  });
  it.each(['A little more each day', 'Finish later', 'Read it all today', 'Skip what I missed'])('%s: not behind any more, and Undo is behind again', async (way) => {
    const run = behind();
    await open(run);
    await press(button('Catch up')); await press(button(new RegExp('^' + way)));
    expect([text('.pl-late'), Object.keys(run.ticks).every((k) => saved().ticks[k] === run.ticks[k])]).toEqual([[], true]);
    await undo();
    expect(text('.pl-late > b')).toEqual(['3 days behind']);
  });
});

describe('a plan that waits, and one read to its end', () => {
  it('paused: Inactive, its next readings, Start and Change; no Read ahead', async () => {
    await open(pauseRun(readDay(mixed(-3), 0, -3), at(-2)));
    expect([text('.pl-top span')[0], heads(), text('.pl-read-name')]).toEqual(['Inactive', ['Next', 'Parts'], ['Ruth 2', 'John 3', 'John 4']]);
    expect([none('Read ahead'), none('Skip today'), none('Pause')]).toEqual([true, true, true]);
    await press(button('Start'));
    expect([saved().status, saved().paused, text('.pl-late')]).toEqual(['running', undefined, []]);   // none of the days away was missed
  });
  it('its last reading checked off on its page: finished, with how much it was, and Start over', async () => {
    let run = old('a', 'john', -30);
    for (const it of run.tracks[0].items.slice(0, 20)) run = tickItem(run, it.k, '2026-12-26', at(-1).getTime());
    await open(run);
    await press(screen.getByRole('checkbox', { name: 'John 21, read' }));
    expect([saved('a').status, text('.pl-top p')[0], heads()]).toEqual(['finished', '100%Finished Dec 27, 2026', ['Read']]);
    expect([none('Change'), none('Pause')]).toEqual([true, true]);
    await press(button('Start over'));
    expect(ReadingPlanStore.all().map((r) => [r.status, r.start])).toEqual([['finished', old('a', 'john', -30).start], ['running', '2026-12-27']]);
    expect(text('.pl-read-name')).toEqual(['John 1']);
  });
  it('one that starts later says when, and can start today', async () => {
    await open(mixed(0, { start: '2026-12-30' }));
    expect(heads()[0]).toBe('Wednesday, December 30');
    await press(button('Start today'));
    expect([heads()[0], runStatus(saved(), NOW).day, text('.pl-top p')[0]]).toEqual(['Today', 0, '0%Ends Jan 6, 2027']);
  });
});

describe('All days', () => {
  const cell = (day) => button(new RegExp('^' + day + ','));
  it('a date holds so much; more, less and none move the rest, and As planned puts it back', async () => {
    await open(mixed());
    await press(button('All days'));
    expect(cell('Monday, December 28').textContent).toBe('283');
    await press(cell('Monday, December 28'));
    expect(text('.ui-sheet-sub')).toEqual(['Ruth 2, John 3-4']);
    await press(button('More, Monday, December 28'));
    expect([saved().dates, text('.ui-stepper-value')]).toEqual([{ '2026-12-28': 4 }, ['4 chapters']]);
    await press(button('As planned'));
    expect([saved().dates || {}, text('.ui-stepper-value')]).toEqual([{}, ['3 chapters']]);
    await press(button('Skip this day'));
    expect([saved().dates, cell('Monday, December 28').textContent, text('.pl-key > span')[0]]).toEqual([{ '2026-12-28': 0 }, '28–', 'Ends Jan 7, 2027']);
  });
  it('Read it today brings a day\'s readings here', async () => {
    await open(mixed());
    await press(button('All days')); await press(cell('Tuesday, December 29')); await press(button('Read it today'));
    expect(cell('Sunday, December 27').textContent).toBe('276');
  });
  it('Start a break here is a new break from that day, in the plan\'s settings', async () => {
    await open(mixed());
    await press(button('All days')); await press(cell('Thursday, December 31')); await press(button('Start a break here'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Breaks');
    expect([screen.getByLabelText('From').value, screen.getByLabelText('To').value]).toEqual(['2026-12-31', '2027-01-06']);
  });
  it('the days gone by, behind Earlier, have what was read on them', async () => {
    await open(readDay(readDay(mixed(-20), 0, -20), 1, -19));
    await press(button('All days'));
    expect(none(/^Monday, December 7,/)).toBe(true);
    await press(button('Earlier'));
    await press(cell('Monday, December 7'));
    expect(within(screen.getByRole('dialog')).getAllByRole('checkbox', { checked: true }).map((b) => b.getAttribute('aria-label'))).toEqual(['Ruth 1, read', 'John 1, read', 'John 2, read']);
  });
});

it('a line breaks between readings: a book\'s number, its name, its chapters and the comma are one piece', () => {
  render(<p>{asRead('1 Corinthians 10-13, Psalms 1-2 and 2 letters')}</p>);
  expect([...document.querySelectorAll('.ui-nowrap')].map((x) => x.textContent)).toEqual(['1 Corinthians 10-13,', 'Psalms 1-2', 'and 2 letters']);
});

describe('the next week\u2019s audio', () => {
  const connection = (value) => Object.defineProperty(window.navigator, 'connection', { configurable: true, value });
  afterEach(() => connection(undefined));
  it('has its switch under Change where the phone can tell it is on Wi-Fi, and nowhere else: nothing would come', async () => {
    const row = () => screen.queryByRole('switch', { name: /^Download the next week/ });
    await open(mixed()); await press(button('Change'));
    expect(row()).toBe(null);   // an iPhone's browser, a computer
    cleanup(); _resetPlanNavForTests();
    connection({ type: 'cellular' }); await open(mixed()); await press(button('Change'));
    expect(row().getAttribute('aria-checked')).toBe('true');
    await press(row()); await press(button('Save'));
    expect(saved().autoAudio).toBe(false);
  });
  it('has none in a plan of Answers alone, which has no recordings; with a chapter in it, it does', async () => {
    const row = () => screen.queryByRole('switch', { name: /^Download the next week/ }), answers = { name: 'Answers', picks: [{ t: 'a', id: 'answers', some: null }], n: 1, at: null };
    connection({ type: 'wifi' });
    for (const [parts, there] of [[[answers], false], [[answers, { name: 'Ruth', picks: [{ t: 'b', id: 'ruth', some: null }], n: 1, at: null }], true]]) {
      await open({ ...planOfSet({ ...newSet(), parts }, NOW), id: 'two' }); await press(button('Change'));
      expect([parts.length, !!row()]).toEqual([parts.length, there]);
      cleanup(); _resetPlanNavForTests();
    }
  });
});
