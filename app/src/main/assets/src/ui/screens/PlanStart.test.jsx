// @ts-nocheck
/* "Choose for yourself": five collections said one letter more than their own page, which counts no preface, and the Holy
   Days held "entries" (12-25). */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { PlanChoose, PlanStart, newDraft, runOfDraft } from './PlanStart.jsx';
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
    const foot = (now) => { cleanup(); render(<PlanStart draft={draft} onDraft={() => {}} now={now} isRead={() => false} onChoose={() => {}} onStart={() => {}} />); return document.querySelector('.pl-foot-when').textContent; };
    const made = (now) => { const run = runOfDraft(draft, now, () => false); return [totalDays(run), run.target]; };
    const late = new Date(2027, 0, 10), last = new Date(2027, 0, 5);
    expect([foot(late), made(late)]).toEqual([', finishes January 30', [21, '2027-01-30']]);
    expect([foot(last), made(last)]).toEqual([', finishes January 5', [1, '2027-01-05']]);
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
