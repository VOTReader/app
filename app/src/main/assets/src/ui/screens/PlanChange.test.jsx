// @ts-nocheck
/* Change, its pages, and a new plan (Corbin's layout of 12-28), over the real store. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act, fireEvent, within } from '@testing-library/react';
import { ScreenLayout as RealScreenLayout } from '../components/ScreenLayout.jsx';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { _resetPlanNavForTests, openPlanNav, planNavStack } from '../../utils/plan-nav.js';
import { setReadingHost } from '../../utils/reading-list.js';
import { usePageTurns } from '../../hooks/use-page-turns.js';
import { _resetToasts } from '../../utils/toast.js';
import { dayItems, tickItem, todayKey, dayNum, dateOf } from '../../data/plan-engine.js';
import { startPlan } from '../../data/plan-catalog.js';
import { newSet, planOfSet, setOfKind } from '../../utils/plan-set.js';
import { PlansScreen } from './PlansScreen.jsx';
import { joined } from './PlanChange.jsx';

const NOW = new Date(2026, 11, 27, 9, 30), at = (n) => new Date(2026, 11, 27 + n, 9, 30);   // a Sunday
const readDay = (run, d, n) => { for (const it of dayItems(run, d)) run = tickItem(run, it.k, todayKey(at(n)), at(n).getTime()); return run; };
const book = (id) => ({ t: 'b', id, some: null });
const mixed = (n = 0, over = {}) => ({ ...planOfSet({ ...newSet(), name: 'Two at once', parts: [{ name: 'Ruth', picks: [book('ruth')], n: 1, at: null }, { name: 'John', picks: [book('john')], n: 2, at: null }], ...over }, at(n)), id: 'two' });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const button = (name) => screen.getByRole('button', { name });
const press = async (el) => { fireEvent.click(el); await settle(); };
const to = (name) => press(button(new RegExp('^' + name)));
const text = (sel) => [...document.querySelectorAll(sel)].map((x) => x.textContent.replaceAll('\u00a0', ' '));
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const saved = () => ReadingPlanStore.get('two');
const set = (row) => text('.pl-set').find((x) => x.startsWith(row)).slice(row.length);
const ends = () => text('.pl-foot-text')[0];
let onBack, tab;
const show = async (views, draft) => {
  tab = { id: 't', screen: 'reading-plans', plansAt: null };
  setReadingHost({ tab: () => tab, patch: (p) => { Object.assign(tab, typeof p === 'function' ? p(tab) : p); } });
  openPlanNav(views, draft); onBack = vi.fn();
  render(<PlansScreen isRead={(b, c) => b === 'john' && Number(c) <= 5} onBack={onBack} />); await settle();
};
const change = async (run) => { ReadingPlanStore.replaceAll([run]); await show([{ v: 'home' }, { v: 'plan', id: run.id }]); await press(button('Change')); };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  globalThis.__scrollEl = null;
  globalThis.ScreenLayout = (p) => <RealScreenLayout hideTabsBtn {...p} />;
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore;
  _resetPlanNavForTests();
});
afterEach(() => { cleanup(); setReadingHost(null); _resetToasts(); vi.useRealTimers(); for (const k of ['ScreenLayout', '__scrollEl', 'ReadingPlanStore']) delete globalThis[k]; });

describe('Change', () => {
  it('says what is set, and Save waits for a change', async () => {
    await change(mixed());
    expect(['What to read', 'Where you are', 'Pace', 'Week', 'Breaks'].map(set)).toEqual(['Ruth, John', 'Ruth 1, John 1', '3 chapters a day', 'Every day', 'None']);
    expect([ends(), button('Save').disabled, text('.pl-ahead-row')]).toEqual(['EndsJan 6, 2027', true, ['Ruth 1, John 1-2Sun, Dec 27', 'Ruth 2, John 3-4Mon, Dec 28', 'Ruth 3, John 5-6Tue, Dec 29']]);
  });
  it('the pace of one part: the foot says the end before and after, nothing is kept before Save, and Undo has it back', async () => {
    const run = mixed();
    await change(run);
    await to('Pace');
    await press(button('More, John')); await press(button('More, John'));
    expect(ends()).toBe('Endswas Jan 6, 2027Jan 1, 2027');
    await press(button('Done'));
    expect([set('Pace'), saved()]).toEqual(['5 chapters a day', run]);
    await press(button('Save'));
    expect([title(), text('.pl-read-name'), text('.pl-top p')]).toEqual(['Two at once', ['Ruth 1', 'John 1', 'John 2', 'John 3', 'John 4'], ['0%Ends Jan 1, 2027']]);
    await press(document.querySelector('.vot-undo-btn'));
    expect(dayItems(saved(), 0).map((it) => it.k)).toEqual(['ruth:1', 'john:1', 'john:2']);
  });
  it('an end date: how much a day it makes, and today stays as it was read', async () => {
    await change(readDay(mixed(), 0, 0));
    await to('Pace'); await press(screen.getByRole('radio', { name: 'End date' }));
    fireEvent.change(document.querySelector('.pl-date input'), { target: { value: '2027-01-15' } }); await settle();
    expect([text('.pl-step-name')[0], text('.pl-step-row').at(-1).startsWith('Reading time')]).toEqual(['Ruth', true]);
    await press(button('Done')); await press(button('Save'));
    expect([saved().pace.mode, saved().target, Object.keys(saved().ticks), text('.pl-top span')[0]]).toEqual(['by', '2027-01-15', ['ruth:1', 'john:1', 'john:2'], 'Ends Jan 15, 2027']);
  });
  it('an end date past one reading a day is the last there can be', async () => {
    await change({ ...planOfSet({ ...newSet(), name: 'Ruth', parts: [{ name: 'Ruth', picks: [book('ruth')], n: 1, at: null }] }, NOW), id: 'two' });
    await to('Pace'); await press(screen.getByRole('radio', { name: 'End date' }));
    fireEvent.change(document.querySelector('.pl-date input'), { target: { value: '2027-03-01' } }); await settle(); fireEvent.blur(document.querySelector('.pl-date input')); await settle();
    expect([document.querySelector('.pl-date input').value, ends()]).toEqual(['2026-12-30', 'EndsDec 30, 2026']);
  });
  it('a weekday with none, and one with more; the last day with any keeps some', async () => {
    await change(mixed());
    await to('Week');
    for (let i = 0; i < 3; i++) await press(button('Less, Saturday'));
    await press(button('More, Sunday'));
    expect(text('.ui-stepper-value')).toEqual(['4 chapters', '3 chapters', '3 chapters', '3 chapters', '3 chapters', '3 chapters', 'Rest']);
    for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) for (let i = 0; i < 3; i++) await press(button('Less, ' + day));
    for (let i = 0; i < 3; i++) await press(button('Less, Sunday'));
    expect([text('.ui-stepper-value')[0], button('Less, Sunday').disabled]).toEqual(['1 chapter', true]);
    await press(button('Done'));
    expect(set('Week')).toBe('Sun');
  });
  it('a break: its days are left out and the end moves; removed again, nothing has changed', async () => {
    await change(mixed());
    await to('Breaks');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-29' } }); fireEvent.change(screen.getByLabelText('To'), { target: { value: '2027-01-02' } }); await settle();
    await press(button('Add break'));
    expect([text('.pl-part-name'), text('.pl-part-sub'), ends()]).toEqual([['Dec 29 to Jan 2'], ['5 days'], 'Endswas Jan 6, 2027Jan 11, 2027']);
    await press(button('Remove Dec 29 to Jan 2')); await press(button('Done'));
    expect([set('Breaks'), button('Save').disabled]).toEqual(['None', true]);
    expect(joined([['2027-01-03', '2027-01-04'], ['2026-12-29', '2027-01-02'], ['2027-02-01', '2027-02-02']])).toEqual([['2026-12-29', '2027-01-04'], ['2027-02-01', '2027-02-02']]);
  });
  it('a break whose two dates are in is one when Done is pressed instead of Add; one date is none yet', async () => {
    await change(mixed());
    await to('Breaks');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-29' } }); await settle();
    await press(button('Done'));
    expect(set('Breaks')).toBe('None');
    await to('Breaks');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-29' } }); fireEvent.change(screen.getByLabelText('To'), { target: { value: '2027-01-02' } }); await settle();
    await press(button('Done'));
    expect([title(), set('Breaks')]).toEqual(['Change plan', 'Dec 29 to Jan 2']);
  });
  it('the place in a part: put on by hand, or where he is in the app', async () => {
    await change(mixed());
    await to('Where you are');
    await press(button('Part: Ruth')); await press(screen.getByRole('radio', { name: 'John' }));
    expect(text('.pl-num')).toHaveLength(21);
    await press(button('From where I am'));
    expect(text('.pl-num[aria-current]')).toEqual(['6']);
    await press(button('John 9')); await press(button('Done')); await press(button('Save'));
    expect([dayItems(saved(), 0).map((it) => it.k), saved().ticks['john:8']]).toEqual([['ruth:1', 'john:9', 'john:10'], '']);   // passed over: read, on no day
  });
  it('the parts: one by one, moved, taken out, and one put in from the shelves', async () => {
    await change(mixed());
    await to('What to read');
    await press(button('Move John up')); await press(screen.getByRole('radio', { name: 'One by one' })); await press(button('Remove Ruth'));
    expect(text('.pl-part-name')).toEqual(['John']);
    await press(button('Add'));
    await press(button('Open Collections')); await press(screen.getByRole('checkbox', { name: /^The Blessed/ })); await press(button('Add'));
    expect([title(), text('.pl-part-name'), text('.pl-part-sub')]).toEqual(['What to read', ['John', 'The Blessed'], ['21 chapters left', '8 entries left']]);
    await press(button('Done')); await press(button('Save'));
    expect([saved().share, saved().tracks.filter((t) => !t.gone).map((t) => t.name), dayItems(saved(), 0).map((it) => it.k)]).toEqual(['serial', ['John', 'The Blessed'], ['john:1', 'john:2', 'john:3']]);
  });
  it('a part taken out and chosen again is the one it was, with what is read in it', async () => {
    await change(readDay(mixed(), 0, 0));
    await to('What to read'); await press(button('Remove Ruth')); await press(button('Add'));
    await press(button('Open The Bible')); await press(screen.getByRole('checkbox', { name: /^Ruth/ })); await press(button('Add'));
    expect(text('.pl-part-sub')).toEqual(['19 chapters left', '3 chapters left']);
  });
  it('nothing left to read: there is nothing to save', async () => {
    await change(mixed());
    await to('What to read'); await press(button('Remove Ruth')); await press(button('Remove John'));
    expect([text('.pl-none'), ends()]).toEqual([['Nothing yet'], 'EndsNothing yet']);
    await press(button('Done'));
    expect(button('Save').disabled).toBe(true);
  });
});

describe('leaving Change', () => {
  const rename = () => { fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Mornings' } }); };
  it('nothing changed: Back is the plan', async () => { await change(mixed()); await press(button('Back')); expect(title()).toBe('Two at once'); });
  it.each([['the bar\'s', () => press(button('Back'))], ['the phone\'s', () => act(async () => { expect(window.__screenBack()).toBe(true); })]])('something changed, and %s Back asks: Don\'t save, or Save', async (_whose, back) => {
    await change(mixed()); rename(); await back(); await settle();
    await press(within(screen.getByRole('dialog', { name: 'Save the changes?' })).getByRole('button', { name: 'Don’t save' }));
    expect([title(), saved().name]).toEqual(['Two at once', 'Two at once']);
    await press(button('Change')); expect(screen.getByLabelText('Name').value).toBe('Two at once');
    rename(); await back(); await settle(); await press(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }));
    expect([title(), saved().name]).toEqual(['Mornings', 'Mornings']);
  });
  it('away to another tab and back, or the page reloaded: what he had changed is still there', async () => {
    await change(mixed()); rename(); await to('Pace'); await press(button('More, John'));
    cleanup(); await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    render(<PlansScreen isRead={() => false} onBack={() => {}} />); await settle();
    expect([title(), text('.ui-stepper-value')]).toEqual(['Pace', ['1 chapter', '3 chapters']]);
    await press(button('Done')); expect(screen.getByLabelText('Name').value).toBe('Mornings');
  });
  it('read in another window meanwhile: what was read there stays read', async () => {
    const run = mixed(); await change(run); rename();
    ReadingPlanStore.put(tickItem(run, 'ruth:1', '2026-12-27', NOW.getTime()));
    await press(button('Save'));
    expect([saved().name, Object.keys(saved().ticks)]).toEqual(['Mornings', ['ruth:1']]);
  });
});

describe('a new plan', () => {
  const check = (name) => press(screen.getByRole('checkbox', { name }));
  it('the whole corpus is there: six shelves, and everything', async () => {
    await show([{ v: 'home' }]); await press(button('New'));
    expect(text('.pl-pick-name')).toEqual(['The Bible', 'The Volumes of Truth', 'Collections', 'Studies', 'Answers Only God Can Give', 'A Return to The Garden', 'Everything']);
    expect(ends()).toBe('None chosen');
    await press(button('Open Collections'));
    expect(text('.pl-pick-name')[0]).toMatch(/^The Lord.s Rebuke$/);
    await press(button('Back')); await press(button('Open Studies'));
    expect(text('.pl-pick-name')).toHaveLength(8);
  });
  it('one book: Add is its settings, Start begins it today, and it is in the list', async () => {
    await show([{ v: 'home' }]); await press(button('New')); await press(button('Open The Bible')); await check(/^Ruth/); await press(button('Add'));
    expect([title(), screen.getByLabelText('Name').value, set('Pace'), ends()]).toEqual(['New plan', 'Ruth', '3 chapters a day', 'EndsDec 28, 2026']);
    await press(button('Start'));
    const [run] = ReadingPlanStore.all();
    expect([title(), run.name, run.start, run.countAnywhere, run.status]).toEqual(['Reading plans', 'Ruth', '2026-12-27', false, 'running']);   // only what is read in the plan counts, until he says more
    expect(planNavStack()).toEqual([{ v: 'home' }]);
  });
  it('several: their parts first; a chapter and a title alone; kept for later it is Inactive, and starts when it is started', async () => {
    await show([{ v: 'home' }]); await press(button('New'));
    await press(button('Open The Bible')); await press(button('Choose from Psalms')); await press(screen.getByRole('switch', { name: 'Psalm 23' })); await press(button('Back')); await press(button('Back'));
    await press(button('Open Answers Only God Can Give')); await check(/^God Speaks About Idolatry/); await press(button('Add'));
    expect([title(), text('.pl-part-sub')]).toEqual(['What to read', ['1 psalm left', '1 topic left']]);
    await press(button('Done')); await press(button('Keep for later'));
    const [run] = ReadingPlanStore.all();
    expect([title(), run.status, run.paused]).toEqual(['Reading plans', 'paused', '2026-12-27']);
    vi.setSystemTime(at(9)); await press(button(/^Start /));
    expect([ReadingPlanStore.all()[0].status, dayItems(ReadingPlanStore.all()[0], 0).length]).toEqual(['running', 2]);
  });
  it('Back from what was chosen asks: kept it is Inactive, else it is gone; a link\'s plan nothing was changed in goes without a word', async () => {
    const chosen = async () => { await press(button('New')); await press(button('Open The Bible')); await check(/^Ruth/); await press(button('Add')); await press(button('Back')); expect(document.querySelector('[role="dialog"]').textContent).toMatch(/Keep this plan\?/); };
    await show([{ v: 'home' }]);
    await chosen(); await press(button('Don’t keep'));
    expect([title(), ReadingPlanStore.all()]).toEqual(['Reading plans', []]);
    await chosen(); await press(button('Keep'));
    expect([title(), ReadingPlanStore.all().map((r) => [r.name, r.status])]).toEqual(['Reading plans', [['Ruth', 'paused']]]);
    cleanup(); const link = setOfKind('psalms', undefined, NOW);
    await show([{ v: 'change', id: 'new' }], { id: 'new', set: link, was: JSON.stringify(link), picks: [] }); await press(button(/^Back to Yours|^Yours/));
    expect([document.querySelector('[role="dialog"]'), onBack.mock.calls.length]).toEqual([null, 1]);
  });
  it('found by a few words, or as "John 3"', async () => {
    await show([{ v: 'home' }]); await press(button('New'));
    fireEvent.change(screen.getByLabelText('Find'), { target: { value: 'john 3' } }); await settle();
    await check(/^John 3/);
    expect(ends()).toBe('Chosen1 chapter');
    fireEvent.change(screen.getByLabelText('Find'), { target: { value: 'zzzz' } }); await settle();
    expect(text('.pl-none')).toEqual(['None']);
  });
  it('a start date to come', async () => {
    await show([{ v: 'home' }]); await press(button('New')); await press(button('Open The Bible')); await check(/^Ruth/); await press(button('Add'));
    fireEvent.change(document.querySelector('.pl-date input'), { target: { value: '2027-01-03' } }); await settle();
    await press(button('Start'));
    expect([ReadingPlanStore.all()[0].start, text('.pl-card-sub')]).toEqual(['2027-01-03', ['Starts Jan 3, 2027']]);
  });
  it('from a friend\'s link: its settings, ready to start; Back is where he was', async () => {
    await show([{ v: 'change', id: 'new' }], { id: 'new', set: setOfKind('john', null, NOW), picks: [] });
    expect([title(), screen.getByLabelText('Name').value]).toEqual(['New plan', 'John']);
    await press(button(/^Back/));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('a tap on a bottom tab in the middle of a new plan', () => {
  const check = (name) => press(screen.getByRole('checkbox', { name }));
  let go;
  /** The app around Reading plans: the tab on screen, and what it lets go of when he is elsewhere. */
  function App() {
    const [t, setT] = React.useState({ id: 't', screen: 'reading-plans', plansAt: null, fromLetterStack: [], navOrigin: { screen: 'library' } });
    const patch = (p) => setT((was) => ({ ...was, ...(typeof p === 'function' ? p(was) : p) }));
    usePageTurns({ activeTab: t, updateActiveTab: patch }); tab = t;
    go = async (screen, link) => { await act(async () => { patch({ screen, navOrigin: screen === 'reading-plans' ? { screen: 'library' } : null }); if (link) openPlanNav([{ v: 'change', id: 'new' }], { id: 'new', set: link, was: JSON.stringify(link), picks: [] }); }); await settle(); };
    return t.screen === 'reading-plans' ? <PlansScreen isRead={() => false} onBack={() => patch({ screen: 'library', navOrigin: null })} /> : <h1>{t.screen}</h1>;
  }
  const away = async () => { await go('listen'); await go('library'); await go('reading-plans'); expect(title()).toBe('Reading plans'); };
  it('what he had set is under New, until it is started or he does not keep it', async () => {
    render(<App />); await settle();
    await press(button('New')); await press(button('Open The Bible')); await check(/^Ruth/); await press(button('Add'));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'With Anna' } }); await settle();
    await away(); await press(button('New'));
    expect([title(), screen.getByLabelText('Name').value, set('What to read')]).toEqual(['New plan', 'With Anna', 'Ruth']);
    await press(button('Back')); await press(button('Don’t keep'));
    await away(); await press(button('New'));
    expect([title(), ends()]).toEqual(['New plan', 'None chosen']);
  });
  it('and so is what he had only chosen; Back out of it, New is a new one', async () => {
    render(<App />); await settle();
    await press(button('New')); await press(button('Open The Bible')); await check(/^Ruth/);
    await away(); await press(button('New'));
    expect([title(), ends()]).toEqual(['New plan', 'Chosen4 chapters']);
    await press(button('Back')); await press(button('New'));
    expect(ends()).toBe('None chosen');
  });
  it.each([['started', 'Start'], ['kept for later', 'Keep for later']])('%s, it is not under New again', async (_what, name) => {
    render(<App />); await settle();
    await press(button('New')); await press(button('Open The Bible')); await check(/^Ruth/); await press(button('Add')); await press(button(name));
    await away(); await press(button('New'));
    expect([ReadingPlanStore.all().length, ends()]).toEqual([1, 'None chosen']);
  });
  it('another plan changed meanwhile, or a friend\'s plan opened, it is still there', async () => {
    ReadingPlanStore.replaceAll([mixed()]); render(<App />); await settle();
    await press(button('New')); await press(button('Open The Bible')); await check(/^Ruth/); await press(button('Add'));
    await away(); await press(button(/^Two at once/)); await press(button('Change')); await to('Pace'); await press(button('More, John'));
    await go('home'); await go('reading-plans', setOfKind('psalms', undefined, NOW));
    expect(screen.getByLabelText('Name').value).toBe('Psalms');
    await away(); await press(button('New'));
    expect([title(), screen.getByLabelText('Name').value]).toEqual(['New plan', 'Ruth']);
  });
  it('a friend\'s plan he changed and did not keep is not under New', async () => {
    render(<App />); await settle(); await go('home'); await go('reading-plans', setOfKind('psalms', undefined, NOW));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Mornings' } }); await settle();
    await press(button(/^Back/)); await press(button('Don’t keep')); expect(title()).toBe('library');
    await go('reading-plans'); await press(button('New'));
    expect(ends()).toBe('None chosen');
  });
  it('with nothing chosen the tab keeps nothing; a plan\'s changes he did not save are under its Change, until he saves them or not', async () => {
    ReadingPlanStore.replaceAll([mixed()]); render(<App />); await settle();
    await press(button('New')); await go('library');
    expect(tab.plansAt).toBe(null);
    await go('reading-plans'); await press(button(/^Two at once/)); await press(button('Change')); await to('Pace'); await press(button('More, John')); await away();
    const again = async () => { await press(button(/^Two at once/)); await press(button('Change')); };
    await again();
    expect([set('Pace'), button('Save').disabled]).toEqual(['4 chapters a day', false]);
    await press(button('Back')); await press(button('Don’t save')); await away(); await again();
    expect([set('Pace'), button('Save').disabled]).toEqual(['3 chapters a day', true]);
    await to('Pace'); await press(button('More, John')); await away();
    ReadingPlanStore.replaceAll([mixed(0, { name: 'With Anna' })]); await settle(); await press(button(/^With Anna/)); await press(button('Change'));
    expect([screen.getByLabelText('Name').value, set('Pace')], 'the plan changed elsewhere since').toEqual(['With Anna', '3 chapters a day']);
  });
});

describe('a plan from the app before 12-28', () => {
  it('its settings read true, and a pace is kept only when one is set', async () => {
    const run = { ...readDay(startPlan('john', at(-1)), 0, -1), id: 'two' };
    await change(run);
    expect([set('What to read'), set('Where you are'), set('Week'), button('Save').disabled]).toEqual(['John', 'John 2', 'Every day', true]);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Evenings' } }); await press(button('Save'));
    expect([saved().name, saved().segs, saved().target, saved().ticks]).toEqual(['Evenings', run.segs, run.target, run.ticks]);
    expect(dateOf(dayNum(run.start) + 20)).toBe(run.target);
  });
});
