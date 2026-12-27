// @ts-nocheck
/* A new plan, in two steps (Corbin, 2026-12-27: "I started a new plan but it counted everything I had already read, so I was
   like, what the heck?"). And "Choose for yourself": five collections said one letter more than their own page, which counts
   no preface, and the Holy Days held "entries" (12-25). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import { ScreenLayout as RealScreenLayout } from '../components/ScreenLayout.jsx';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { _resetPlanNavForTests } from '../../utils/plan-nav.js';
import { PlansScreen } from './PlansScreen.jsx';
import { PlanBegin, PlanChoose, newDraft, runOfDraft } from './PlanStart.jsx';
import { collectionItems } from '../../data/plan-catalog.js';
import { totalDays } from '../../data/plan-engine.js';

function Choose({ from = [] }) { const [picks, setPicks] = React.useState(from); return <PlanChoose picks={picks} onPicks={setPicks} />; }
const amount = (name) => screen.getByRole('checkbox', { name }).closest('.pl-box-row').querySelector('.pl-box-amount').textContent;
const of = (volKey) => collectionItems(volKey).map((it) => it.k.slice(it.k.indexOf(':') + 1));
afterEach(cleanup);

describe('runOfDraft', () => {
  it('a link that asks for more days than there are readings gives a day to each', () => {
    const days = (n) => totalDays(runOfDraft({ ...newDraft(), kind: 'john', pace: { mode: 'days', n } }, new Date(2026, 11, 22), () => false));
    expect([days(7), days(38)]).toEqual([7, 21]);
  });
  it('long readings at ten minutes a day: one a day, until the date the start page says', () => {
    const now = new Date(2026, 11, 28), run = runOfDraft({ ...newDraft(), kind: 'own', picks: [{ t: 's', id: 'more-than-a-man', some: null }] }, now, () => false);
    expect([totalDays(run), run.target]).toEqual([31, '2027-01-27']);
    expect(totalDays(runOfDraft({ ...newDraft(), kind: 'john', pace: { mode: 'minutes', n: 1 } }, now, () => false))).toBe(21);
  });

  it('a plan of the Volumes begins at the first letter, whatever has been read before; "From where I am" only when it is chosen', () => {
    const letters = collectionItems('one').map((it) => it.k), read = new Set(letters.slice(0, 9));
    const isRead = (bid, cid) => read.has(bid + ':' + cid);
    const first = (draft) => runOfDraft({ ...newDraft(), kind: 'volumes', ...draft }, new Date(2026, 11, 27), isRead).tracks[0].items[0].k;
    expect(first({})).toBe(letters[0]);
    expect(first({ here: true })).toBe(letters[9]);
    // The draft a tab kept from the version before, where "From where I am" was preset and nobody had tapped it.
    expect(first({ kind: 'volumes', picks: [], anywhere: false, pace: null, first: false, serial: false })).toBe(letters[0]);
  });

  it('a page left standing until its finish date had gone by offers the plan as it begins, not in one day', () => {
    const draft = { ...newDraft(), kind: 'john', pace: { mode: 'by', date: '2027-01-05' } };
    const foot = (now) => { cleanup(); render(<PlanBegin draft={draft} onDraft={() => {}} now={now} isRead={() => false} onStart={() => {}} />); return document.querySelector('.pl-foot-when').textContent; };
    const made = (now) => { const run = runOfDraft(draft, now, () => false); return [totalDays(run), run.target]; };
    const late = new Date(2027, 0, 10), last = new Date(2027, 0, 5);
    expect([foot(late), made(late)]).toEqual(['Finishes January 30', [21, '2027-01-30']]);
    expect([foot(last), made(last)]).toEqual(['Finishes January 5', [1, '2027-01-05']]);
  });
});

describe('a new plan, in two steps', () => {
  const NOW = new Date(2026, 11, 27, 9, 30), letters = collectionItems('one'), read = new Set(letters.slice(0, 9).map((it) => it.k));
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const button = (name) => screen.getByRole('button', { name }), radio = (name) => screen.getByRole('radio', { name });
  const press = async (el) => { fireEvent.click(el); await settle(); };
  const text = (el) => el.textContent.replaceAll('\u00a0', ' '), title = () => screen.getByRole('heading', { level: 1 }).textContent;
  const foot = () => text(document.querySelector('.pl-foot-text')), made = () => ReadingPlanStore.all()[0];
  const open = async (isRead = (bid, cid) => read.has(bid + ':' + cid)) => { render(<PlansScreen isRead={isRead} onBack={() => {}} />); await settle(); };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    globalThis.__scrollEl = null;
    globalThis.ScreenLayout = (p) => <RealScreenLayout hideTabsBtn {...p} />;
    ReadingPlanStore._resetForTests({ forceLoaded: true });
    globalThis.ReadingPlanStore = ReadingPlanStore;
    _resetPlanNavForTests();
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); for (const k of ['ScreenLayout', '__scrollEl', 'ReadingPlanStore']) delete globalThis[k]; });

  it('first what to read, each with how long it takes, and nothing else', async () => {
    await open();
    const rows = screen.getAllByRole('button').filter((b) => b.matches('.ui-row')).map((b) => [...b.querySelectorAll('.ui-row-title, .ui-row-meta')].map(text).join(': '));
    expect(rows).toEqual(['The Bible: Genesis to Revelation · a year', 'Old and New Testament: Side by side · a year', 'New Testament: Matthew to Revelation · 90 days', 'Psalms: 150 psalms · 30 days',
      'John: 21 chapters · 21 days', 'The Volumes of Truth: Every letter, in order · about 4 months', 'Everything: Genesis to the last letter · a year', 'Choose for yourself: Any books and letters']);
    expect([screen.queryByRole('button', { name: 'Start' }), screen.queryByRole('radio')]).toEqual([null, null]);
  });

  it('then where it begins, what counts and how much a day; Start, with nothing touched, is the first letter and only its own reading', async () => {
    await open();
    await press(button(/^The Volumes of Truth/));
    expect(title()).toBe('The Volumes of Truth');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Where it begins', 'What counts', 'How much a day']);
    expect(screen.getAllByRole('radio').map((r) => [text(r), r.getAttribute('aria-checked')])).toEqual([
      ['At the first letter' + letters[0].t, 'true'], ['Where I am' + letters[9].t + ', without the 9 before it', 'false'],
      ['Only what I read in this plan', 'true'], ['Everything I read, from today on', 'false']]);
    expect(foot()).toBe('Begins with ' + letters[0].t + 'Finishes April 16');
    expect(document.getElementById(button('Start').getAttribute('aria-describedby')).textContent).toMatch(/^Begins with/);
    await press(button('Start'));
    expect([made().tracks[0].items[0].k, made().countAnywhere, made().ticks, title()]).toEqual([letters[0].k, false, {}, 'The Volumes of Truth']);
  });

  it('"Where I am", when it is chosen: the foot says so before Start does it', async () => {
    await open();
    await press(button(/^The Volumes of Truth/));
    await press(radio(/^Where I am/));
    expect(foot()).toMatch('Begins with ' + letters[9].t);
    await press(button('Start'));
    expect(made().tracks[0].items[0].k).toBe(letters[9].k);
  });

  it('one letter read: "without the one before it"; none read, or a plan of the Bible: nobody asks where', async () => {
    await open((bid, cid) => bid + ':' + cid === letters[0].k);
    await press(button(/^The Volumes of Truth/));
    expect(text(radio(/^Where I am/))).toMatch(/, without the one before it$/);
    await press(button('Back'));
    await press(button(/^The Bible/));
    expect([screen.queryByText('Where it begins'), foot().slice(0, 21)]).toEqual([null, 'Begins with Genesis 1']);
    cleanup(); _resetPlanNavForTests();
    await open(() => false);
    await press(button(/^The Volumes of Truth/));
    expect(screen.queryByText('Where it begins')).toBe(null);
  });

  it('Back to look at the others and in again: what was set is still set; another plan has its own amount', async () => {
    await open();
    await press(button(/^John/));
    const slider = () => screen.getByRole('slider', { name: 'How much a day' });
    const was = slider().value;
    fireEvent.change(slider(), { target: { value: String(Number(was) + 1) } }); await settle();
    const set = slider().getAttribute('aria-valuetext');
    await press(button('Back')); expect(title()).toBe('A reading plan');
    await press(button(/^John/)); expect(slider().getAttribute('aria-valuetext')).toBe(set);
    await press(button('Back')); await press(button(/^Psalms/)); await press(button('Back')); await press(button(/^John/));
    expect(slider().value).toBe(was);
  });

  it('"Choose for yourself": a book and letters go on to the same page, which asks in what order; Back is the choice as it was made', async () => {
    await open(() => false);
    await press(button(/^Choose for yourself/));
    await press(button('Open New Testament')); await press(screen.getByRole('checkbox', { name: 'Jude' })); await press(screen.getByRole('checkbox', { name: 'Letters from Timothy' }));
    await press(button('Use these'));
    expect([title(), foot().slice(0, 18)]).toEqual(['Jude and Letters from Timothy', 'Begins with Jude 1']);
    await press(radio('One, then the other'));
    await press(button('Back'));
    expect([title(), screen.getByRole('checkbox', { name: 'Jude' }).getAttribute('aria-checked')]).toEqual(['What to read', 'true']);
    await press(button('Use these'));
    await press(button('Start'));
    expect([made().share, made().tracks.length]).toEqual(['serial', 1]);
  });
});

describe('PlanChoose counts as the pages do', () => {
  it('a preface is no letter, The Holy Days hold letters, and a study has parts unless it is itself in parts', () => {
    render(<Choose />);
    const own = (volKey) => collectionItems(volKey).filter((it) => !it.p).length;
    expect([amount('Volume One'), amount('Volume Two')]).toEqual([own('one') + ' letters', own('two') + ' letters']);
    expect(own('one')).toBe(collectionItems('one').length - 1);
    expect(own('two')).toBe(collectionItems('two').length);
    expect(amount('Regarding The Holy Days')).toBe('16 letters');
    expect(amount('Words To Live By: Part One')).toMatch(/ entries$/);
    expect([amount('YahuShua The Messiah, The Lamb of God'), amount('YAHUSHUA More Than a Man'), amount('Matthew Study Bible')]).toEqual(['16 parts', '31 chapters', '28 chapters']);
  });

  it('some of a volume: the preface is in neither number', () => {
    const [preface, first] = of('one'), n = collectionItems('one').length - 1;
    render(<Choose from={[{ t: 'l', id: 'one', some: [preface, first] }]} />);
    expect(amount('Volume One')).toBe('1 of ' + n + ' letters');
    cleanup();
    render(<Choose from={[{ t: 'l', id: 'one', some: of('one').slice(0, -1) }]} />);
    expect(amount('Volume One')).toBe(n - 1 + ' of ' + n + ' letters');
    cleanup();
    render(<Choose from={[{ t: 'l', id: 'one', some: [preface] }]} />);
    expect(amount('Volume One')).toBe('Preface');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Volume One' }));
    expect(amount('Volume One')).toBe(n + ' letters');
  });
});
