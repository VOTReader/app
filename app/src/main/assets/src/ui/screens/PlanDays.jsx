/* PlanDays — a plan on the calendar (Corbin's layout of 12-28): every date with how much it holds, and a date's own sheet to
   read more on it, less or nothing, to read it today, or to begin a break there. The dates gone by stand behind Earlier. */

import { ActionSheet } from '../components/SelectField.jsx';
import { DayReadings, Stepper, asRead } from '../components/PlanParts.jsx';
import { UiButton } from '../components/UiParts.jsx';
import { dayNum, dateOf, todayKey, weekdayOf, dayItems, totalDays } from '../../data/plan-engine.js';
import { planDates } from '../../utils/plan-dates.js';
import { readingsLabel, readingOf, dayDate, fullDate, count, unitOf } from '../../utils/plan-now.js';
import { act } from '../../utils/plan-runs.js';
import { setDate, skipDate, readToday } from '../../utils/plan-acts.js';
import { settingsOf, paceSaid, unitOfSet } from '../../utils/plan-set.js';
import { toggleCheck, openReading } from '../../utils/plan-mode.js';
import { useKept } from '../../utils/plan-nav.js';
import { MONTHS } from '../../utils/day-words.js';

/** @typedef {import('../../data/plan-engine.js').PlanRun} PlanRun */

const WHY = { break: 'Break', skip: 'Skipped', rest: 'Rest', out: '', read: '' };

/** One date of a plan, and what can be done with it. @param {{ run: PlanRun, now: Date, date: string, onClose: () => void, onBreak: (from: string) => void }} props date: '' for none */
export function DateSheet({ run, now, date, onClose, onBreak }) {
  const today = todayKey(now), d = React.useMemo(() => (date ? planDates(run, now).on(date) : null), [run, now, date]);
  if (!d) return <ActionSheet id="plan-date" open={false} onClose={onClose} title="" />;
  if (date < today) {
    return (
      <ActionSheet id="plan-date" open onClose={onClose} title={dayDate(date)} sub={count(d.items.length, unitOf(d.items))} className="pm-sheet" confirm={{ only: true, label: 'Close', onConfirm: () => true }}>
        <DayReadings key={date} readings={d.items.map((it) => readingOf(run, it))} now={now} onOpen={(r) => openReading(run.id, dayOfKey(run, r.k), r.k)} onToggle={(r) => toggleCheck(run.id, r.k)} />
      </ActionSheet>
    );
  }
  const n = d.items.length, unit = n ? unitOf(d.items) : unitOfSet(settingsOf(run, now), run), read = d.items.filter((it) => it.k in run.ticks).length, first = d.items.find((it) => !(it.k in run.ticks));
  const to = (/** @type {number} */ x) => act(run, (as, at) => setDate(as, date, x, at));
  const waits = run.status !== 'running' || !!run.paused;
  return (
    <ActionSheet id="plan-date" open onClose={onClose} title={dayDate(date)} sub={n ? asRead(readingsLabel(d.items)) : WHY[d.why]}
      actions={[
        first ? { id: 'open', icon: 'book', label: 'Open', onSelect: () => openReading(run.id, /** @type {number} */ (d.day), first.k) } : null,
        first && date !== today && !waits ? { id: 'today', icon: 'to-top', label: 'Read it today', onSelect: () => act(run, (as, at) => readToday(as, date, n, at), 'Moved to today') } : null,
        n && read < n ? { id: 'skip', icon: 'next', label: 'Skip this day', onSelect: () => act(run, (as, at) => skipDate(as, date, at), 'Skipped') } : null,
        d.own ? { id: 'plan', icon: 'reset', label: 'As planned', keepOpen: true, onSelect: () => act(run, (as, at) => setDate(as, date, null, at)) } : null,
        { id: 'break', icon: 'moon', label: 'Start a break here', onSelect: () => onBreak(date) },
      ].filter(Boolean)}>
      <div className="pl-date-step"><Stepper what={dayDate(date)} value={n ? count(n, unit) : 'Nothing'} off={!n} onLess={n > read ? () => to(n - 1) : null} onMore={() => to(n + 1)} /></div>
    </ActionSheet>
  );
}
/** The plan's day a reading is on, or its first. @param {PlanRun} run @param {string} k */
const dayOfKey = (run, k) => Math.max(0, Array.from({ length: totalDays(run) }, (_, d) => d).findIndex((d) => dayItems(run, d).some((it) => it.k === k)));

/** @param {{ run: PlanRun, now: Date, onBreak: (from: string) => void }} props */
export function PlanDays({ run, now, onBreak }) {
  const dates = React.useMemo(() => planDates(run, now), [run, now]), today = todayKey(now), n0 = /** @type {number} */ (dayNum(today));
  const [past, setPast] = useKept('past', false), [years, setYears] = useKept('years', 1), [open, setOpen] = React.useState('');
  const month = (/** @type {string} */ key) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1;
  const week = dateOf(n0 - weekdayOf(n0)), from = past ? month(dates.start) : month(today), last = month(dates.end || today), to = Math.min(last, month(today) + 12 * years);
  const ends = dates.end;
  return (
    <div className="root-screen pl-page">
      <p className="pl-key"><span>{ends ? 'Ends ' + fullDate(ends) : 'Finished'}</span><span>{paceSaid(settingsOf(run, now), run)}</span>
        {!past && dates.start < (week < today.slice(0, 8) + '01' ? today.slice(0, 8) + '01' : week) ? <button type="button" className="ui-link" onClick={() => setPast(true)}>Earlier</button> : null}</p>
      {Array.from({ length: Math.max(1, to - from + 1) }, (_, i) => {
        const m = from + i, y = Math.floor(m / 12), first = y + '-' + String(m % 12 + 1).padStart(2, '0') + '-', a = /** @type {number} */ (dayNum(first + '01')), size = new Date(Date.UTC(y, m % 12 + 1, 0)).getUTCDate();
        // This month begins with this week; the days before it are behind Earlier.
        const begin = !past && !i && week > first + '01' ? Number(week.slice(8)) : 1;
        return (
          <section key={m} data-place={first} aria-label={MONTHS[m % 12] + ' ' + y}>
            <h2 className="pl-month">{MONTHS[m % 12] + ' ' + y}</h2>
            <div className="pl-cal">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((l, j) => <span key={'w' + j} aria-hidden="true">{l}</span>)}
              {Array.from({ length: begin === 1 ? weekdayOf(a) : 0 }, (_x, j) => <i key={'e' + j} />)}
              {Array.from({ length: size - begin + 1 }, (_x, j) => {
                const key = dateOf(a + begin - 1 + j), d = dates.on(key), n = d.items.length;
                if (d.why === 'out' && key !== today) return <span key={key} className="pl-out">{begin + j}</span>;
                return (
                  <button key={key} type="button" className={'pl-cell is-' + d.why + (key < today ? ' is-past' : '')} aria-current={key === today ? 'date' : undefined} data-last={d.last || undefined}
                    disabled={key < today && !n} aria-label={dayDate(key) + ', ' + (n ? count(n, unitOf(d.items)) + (key < today ? ' read' : '') : WHY[d.why] || 'Nothing')} onClick={() => setOpen(key)}>
                    {begin + j}<small>{n || (key < today ? '' : '\u2013')}</small>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
      {to < last ? <UiButton wide onClick={() => setYears((x) => x + 1)}>Later</UiButton> : null}
      <DateSheet run={run} now={now} date={open} onClose={() => setOpen('')} onBreak={onBreak} />
    </div>
  );
}
