/* ═══════════════════════════════════════════════════════════════════════
   PlanChange — a plan's settings: Change, and a new plan before it starts
   ═══════════════════════════════════════════════════════════════════════
   Corbin's layout of 12-28: what it reads, where the reader is, how much a
   day or an end date, each weekday, the breaks, its name; and under them the
   days that makes. The pages change a PlanSet (utils/plan-set.js) that the
   screen holds; the plan itself changes with Save, and the foot says all the
   while when it ends, before and after.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from '../components/UiIcon.jsx';
import { UiButton, SectionLabel, Segmented, ListGroup, ListRow } from '../components/UiParts.jsx';
import { SelectSheet } from '../components/SelectField.jsx';
import { Stepper, StepRow, DateBox, PlanFoot, asRead } from '../components/PlanParts.jsx';
import { dayNum, dateOf, todayKey, remainingFrom, runStatus, planDays, itemsWords, minutesFor, readingDaysBetween } from '../../data/plan-engine.js';
import { dayCount, endOf } from '../../data/plan-lay.js';
import { planDates } from '../../utils/plan-dates.js';
import { partItems, placeIn, paceBy, withSet, planOfSet, unitOfSet, paceSaid, weekSaid, placeSaid, breakSaid } from '../../utils/plan-set.js';
import { readingName, readingsLabel, count, unitOf, weekDate, fullDate, bidOf, chOf } from '../../utils/plan-now.js';
import { COL_BY_READ_KEY } from '../../data/scripture-resolution.js';
import { bookTitle } from '../../data/plan-catalog.js';
import { pushPlanView, popPlanView, keptHere, useKept } from '../../utils/plan-nav.js';
import { supported as canRemind } from '../../utils/plan-reminder.js';
import { canTell } from '../../utils/download-gate.js';
import { deviceCopy } from '../../utils/device-word.js';

/** @typedef {import('../../data/plan-engine.js').PlanRun} PlanRun */
/** @typedef {import('../../utils/plan-set.js').PlanSet} PlanSet */
/**
 * What every page here is given. run: the plan being changed, null for a new one; as: the plan the set makes, null while it reads nothing;
 *   edit: takes a change of the set, so two quick taps never undo each other
 * @typedef {{ id: string, run: PlanRun | null, set: PlanSet, as: PlanRun | null, now: Date, edit: (change: (set: PlanSet) => PlanSet) => void, isRead: (bid: string, cid: any) => boolean }} Editing
 */

/** What is to be read next, date by date. @param {PlanRun | null} as @param {Date} now @param {number} many */
function nextDays(as, now, many) {
  if (!as) return [];
  const waits = as.status !== 'running' || as.paused, live = waits ? /** @type {PlanRun} */ ({ ...as, status: 'running', paused: undefined }) : as, dates = planDates(live, now), d = dates.on(todayKey(now));
  return [...(d.items.some((it) => !(it.k in as.ticks)) ? [d] : []), ...dates.next(many + 9).filter((x) => x.items.length)].slice(0, many);
}

/** What has no recordings: Answers, and the Garden's pictures. */
const NO_SOUND = /^(answers|garden):/;

/** @param {Editing & { children?: any }} props children: a new plan's Keep for later */
export function PlanChange({ id, run, set, as, now, edit, children }) {
  const to = (/** @type {any} */ v) => pushPlanView({ v, id }), row = (/** @type {string} */ v, /** @type {string} */ icon, /** @type {string} */ title, /** @type {string} */ value) => <ListRow icon={icon} title={title} value={value} onClick={() => to(v)} className="pl-set" />;
  const [name, setName] = React.useState(set.name), days = React.useMemo(() => nextDays(as, now, 3), [as, now]);
  const heard = React.useMemo(() => set.parts.some((p) => partItems(p, run).some((it) => !NO_SOUND.test(it.k))), [set.parts, run]);
  return (
    <div className="root-screen pl-page">
      <ListGroup label="Reading" className="pl-sets-list">
        {row('what', 'book', 'What to read', set.parts.length > 2 ? set.parts.length + ' parts' : set.parts.map((p) => p.name).join(', ') || 'Nothing yet')}
        {row('place', 'spot', 'Where you are', placeSaid(set, run))}
      </ListGroup>
      <ListGroup label="Schedule" className="pl-sets-list">
        {row('pace', 'pace', 'Pace', set.parts.length ? paceSaid(set, run) : '')}
        {row('week', 'cal', 'Week', weekSaid(set.week))}
        {row('breaks', 'moon', 'Breaks', set.breaks.map(breakSaid).join(', ') || 'None')}
      </ListGroup>
      <SectionLabel>What counts</SectionLabel>
      <Segmented label="What counts" value={set.anywhere ? 'all' : 'plan'} onChange={(v) => edit((s) => ({ ...s, anywhere: v === 'all' }))} options={[{ id: 'plan', label: 'Only this plan' }, { id: 'all', label: 'All I read' }]} />
      <SectionLabel><label htmlFor="pl-name">Name</label></SectionLabel>
      <input id="pl-name" type="text" className="pl-field" autoComplete="off" maxLength={60} value={name} onChange={(e) => { const v = e.target.value; setName(v); edit((s) => ({ ...s, name: v })); }} />
      {run ? null : <><SectionLabel>Starts</SectionLabel><DateBox label="" said="Starts" value={set.start || todayKey(now)} min={todayKey(now)} onChange={(day) => edit((s) => ({ ...s, start: day > todayKey(now) ? day : '' }))} /></>}
      {/* It waits for Wi-Fi (auto-download.js): only where the phone can tell, and with something to hear. A reminder is for whoever still has one; none can be set any more. */}
      {(heard && canTell()) || (set.remind && canRemind()) ? (
        <ListGroup label={deviceCopy('On this phone')}>
          {heard && canTell() ? <ListRow noLead title="Download the next week’s audio" meta="On Wi-Fi only" switchOn={set.audio} onClick={() => edit((s) => ({ ...s, audio: !s.audio }))} /> : null}
          {set.remind && canRemind() ? <ListRow noLead title={'Daily reminder at ' + set.remind} switchOn onClick={() => edit((s) => ({ ...s, remind: '' }))} /> : null}
        </ListGroup>
      ) : null}
      <SectionLabel>Next days</SectionLabel>
      <ul className="ui-group is-whole pl-ahead">{days.map((d) => <li key={d.key} className="pl-ahead-row"><span className="pl-ahead-what">{asRead(readingsLabel(d.items))}</span><span className="pl-ahead-when">{weekDate(d.key, now)}</span></li>)}{days.length ? null : <li className="pl-ahead-row">None</li>}</ul>
      {children}
    </div>
  );
}

/** When it ends, before the change and after, and the button. @param {{ run: PlanRun | null, as: PlanRun | null, now: Date, children: any }} props */
export function EndsFoot({ run, as, now, children }) {
  const was = run && fullDate(endOf(run, now)), is = as && fullDate(endOf(as, now));
  return <PlanFoot label="Ends" was={was && is && was !== is ? was : ''} value={is || 'Nothing yet'}>{children}</PlanFoot>;
}

/** What it reads: its parts, in the order they are read. @param {Editing} props */
export function PlanWhat({ id, run, set, edit }) {
  const move = (/** @type {number} */ i, /** @type {number} */ by) => edit((s) => { const l = s.parts.slice(); [l[i], l[i + by]] = [l[i + by], l[i]]; return { ...s, parts: l }; }), n = set.parts.length;
  return (
    <div className="root-screen pl-page">
      {n > 1 ? <><SectionLabel>Order</SectionLabel><Segmented label="Order" value={set.order} onChange={(v) => edit((s) => orderBy(s, /** @type {any} */ (v)))} options={[{ id: 'side', label: 'Side by side' }, { id: 'serial', label: 'One by one' }]} /></> : null}
      <SectionLabel>Parts</SectionLabel>
      {n ? <ul className="pl-parts">{set.parts.map((p, i) => {
        const items = partItems(p, run), left = items.length - placeIn(p, run);
        return (
          <li key={(p.of ?? 'n') + p.name} className="ui-card pl-part">
            <span className="pl-part-text"><span className="pl-part-name">{p.name}</span><span className="pl-part-sub">{count(left, unitOf(items))} left</span></span>
            <span className="pl-part-acts">{n > 1 ? <><button type="button" className="pl-part-act" aria-label={'Move ' + p.name + ' up'} disabled={!i} onClick={() => move(i, -1)}><UiIcon name="to-top" /></button>
              <button type="button" className="pl-part-act" aria-label={'Move ' + p.name + ' down'} disabled={i === n - 1} onClick={() => move(i, 1)}><UiIcon name="to-foot" /></button></> : null}
            <button type="button" className="pl-part-act" aria-label={'Remove ' + p.name} onClick={() => edit((s) => ({ ...s, parts: s.parts.filter((_x, j) => j !== i) }))}><UiIcon name="x" /></button></span>
          </li>
        );
      })}</ul> : <p className="pl-none">Nothing yet</p>}
      <UiButton wide icon="plus" onClick={() => pushPlanView({ v: 'add', id })}>Add</UiButton>
    </div>
  );
}
/** The parts read another way: a day is as long as it was. @param {PlanSet} s @param {'side' | 'serial'} order @returns {PlanSet} */
export const orderBy = (s, order) => (order === s.order ? s : { ...s, order, pace: s.pace.mode === 'items' && order === 'serial' ? { ...s.pace, n: s.parts.reduce((a, p) => a + p.n, 0) } : s.pace });

/** A choice of one of several, behind a row that says it. @param {{ label: string, value: number, options: string[], onChange: (i: number) => void }} props */
function Choice({ label, value, options, onChange }) {
  const [open, setOpen] = React.useState(false);
  return (<>
    <ListGroup><ListRow noLead one title={options[value] || ''} ariaLabel={label + ': ' + (options[value] || '')} onClick={() => setOpen(true)} /></ListGroup>
    <SelectSheet id={'pl-choice-' + label.toLowerCase()} open={open} onClose={() => setOpen(false)} title={label} value={String(value)} options={options.map((o, i) => ({ id: String(i), label: o }))} onChange={(v) => onChange(Number(v))} />
  </>);
}

/** Where the reader is: a part, a book of it, and the next reading. @param {Editing} props */
export function PlanPlace({ run, set, edit, isRead }) {
  const [at, setAt] = useKept('part', 0), [sec, setSec] = useKept('book', -1), i = Math.min(at, set.parts.length - 1), part = set.parts[i];
  if (!part) return <div className="root-screen pl-page"><p className="pl-none pl-hits">Nothing yet</p></div>;
  const items = partItems(part, run), place = placeIn(part, run), ticks = (run && part.of != null && run.ticks) || {};
  /** @type {{ bid: string, from: number, to: number }[]} */ const books = [];
  items.forEach((it, j) => { const bid = bidOf(it), last = books[books.length - 1]; if (last && last.bid === bid) last.to = j + 1; else books.push({ bid, from: j, to: j + 1 }); });
  const b = sec >= 0 && sec < books.length ? sec : Math.max(0, books.findIndex((x) => place < x.to)), of = books[b], chapters = !items[of.from].t || of.bid === 'garden';
  const go = (/** @type {number} */ j) => edit((s) => ({ ...s, parts: s.parts.map((p, k) => (k === i ? { ...p, at: j } : p)) }));
  const state = (/** @type {number} */ j) => (j === place ? 'next' : part.at != null ? (j < place ? 'read' : '') : items[j].k in ticks ? 'read' : j < place ? 'read' : '');
  const mine = items.findIndex((it) => !isRead(bidOf(it), it.t ? it.k.slice(it.k.lastIndexOf(':') + 1) : chOf(it)));
  const named = (/** @type {{ bid: string, from: number }} */ x) => (COL_BY_READ_KEY.get(x.bid) || {}).label || bookTitle(x.bid) || items[x.from].s || x.bid;
  return (
    <div className="root-screen pl-page">
      {set.parts.length > 1 ? <><SectionLabel>Part</SectionLabel><Choice label="Part" value={i} options={set.parts.map((p) => p.name)} onChange={(n) => { setAt(n); setSec(-1); }} /></> : null}
      {books.length > 1 ? <><SectionLabel>{chapters ? 'Book' : 'Volume'}</SectionLabel><Choice label={chapters ? 'Book' : 'Volume'} value={b} options={books.map(named)} onChange={setSec} /></> : null}
      <SectionLabel aside={place < items.length ? readingName(items[place]).name : null}>Next to read</SectionLabel>
      {chapters ? (
        <div className="pl-grid is-place" role="group" aria-label={named(of)}>{items.slice(of.from, of.to).map((it, k) => { const j = of.from + k; return <button key={it.k} type="button" className="pl-num" data-state={state(j)} aria-current={state(j) === 'next' || undefined} aria-label={readingName(it).name + (state(j) === 'read' ? ', read' : '')} onClick={() => go(j)}>{chOf(it)}</button>; })}</div>
      ) : (
        <ul className="ui-group is-whole pl-titles">{items.slice(of.from, of.to).map((it, k) => { const j = of.from + k; return <li key={it.k}><button type="button" className="pl-title" data-state={state(j)} aria-current={state(j) === 'next' || undefined} aria-label={readingName(it).name + (state(j) === 'read' ? ', read' : '')} onClick={() => go(j)}><span className="pl-title-n">{k + 1}</span><span>{readingName(it).name}</span></button></li>; })}</ul>
      )}
      {mine > 0 && mine !== place ? <UiButton wide onClick={() => { go(mine); setSec(-1); }}>From where I am</UiButton> : null}
    </div>
  );
}

const MINUTES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90, 120, 150, 180, 240];

/** How much a day: so many readings, so many minutes, or an end date. @param {Editing} props */
export function PlanPace({ run, set, as, now, edit }) {
  const { mode, n } = set.pace, unit = unitOfSet(set, run), setN = (/** @type {number} */ x) => edit((s) => ({ ...s, pace: { ...s.pace, n: x } }));
  const less = [...MINUTES].reverse().find((m) => m < n), more = MINUTES.find((m) => m > n), first = as ? dateOf(/** @type {number} */ (dayNum(set.start || todayKey(now)))) : '';
  // The last date it can end on: one reading a day.
  const last = React.useMemo(() => { if (mode !== 'by') return ''; const far = { ...set, pace: { ...set.pace, date: '2100-01-01' } }, r = run ? withSet(run, far, now) : planOfSet(far, now); return r ? endOf(r, now) : ''; }, [mode, run, now, set]);
  const each = as && mode === 'by' ? perPart(as, now) : [], one = set.order === 'serial' || set.parts.length < 2;
  return (
    <div className="root-screen pl-page">
      <SectionLabel>Set by</SectionLabel>
      <Segmented label="Set by" value={mode} onChange={(v) => as && edit((s) => paceBy(s, /** @type {any} */ (v), as, now))} options={[{ id: 'items', label: 'Amount a day' }, { id: 'minutes', label: 'Minutes' }, { id: 'by', label: 'End date' }]} />
      {mode === 'by' ? <><SectionLabel>Finish by</SectionLabel><DateBox label="" said="Finish by" value={set.pace.date} min={first} max={last} onChange={(day) => edit((s) => ({ ...s, pace: { ...s.pace, date: day } }))} /></> : null}
      {set.parts.length ? <><SectionLabel>Each day</SectionLabel>
        <div className="ui-group is-whole pl-steps">
          {mode === 'minutes' ? <StepRow name="Reading time"><Stepper what="Reading time" value={count(n, 'minute')} onLess={less ? () => setN(less) : null} onMore={more ? () => setN(more) : null} /></StepRow>
            : mode === 'by' ? each.map((x) => <StepRow key={x.name} name={x.name}><span className="pl-ahead-when">{x.said}</span></StepRow>)
              : one ? <StepRow name={set.parts.length > 1 ? 'All parts' : set.parts[0].name}><Stepper what="Each day" value={count(set.order === 'serial' ? n : set.parts[0].n, unit)} {...steps(set.order === 'serial' ? n : set.parts[0].n, (x) => edit((s) => ({ ...s, parts: s.parts.length > 1 ? s.parts : s.parts.map((p) => ({ ...p, n: x })), pace: { ...s.pace, n: x } })))} /></StepRow>
                : set.parts.map((p, i) => <StepRow key={p.name + i} name={p.name}><Stepper what={p.name} value={count(p.n, unitOf(partItems(p, run)))} {...steps(p.n, (x) => edit((s) => { const parts = s.parts.map((q, j) => (j === i ? { ...q, n: x } : q)); return { ...s, parts, pace: { ...s.pace, n: parts.reduce((a, q) => a + q.n, 0) } }; }))} /></StepRow>)}
        </div></> : null}
    </div>
  );
}
/** One more and one less of a number a day, from 1 to 60. @param {number} n @param {(n: number) => void} to */
const steps = (n, to) => ({ onLess: n > 1 ? () => to(n - 1) : null, onMore: n < 60 ? () => to(n + 1) : null });
/** What an end date comes to: how much of each part on a usual day. @param {PlanRun} as @param {Date} now */
function perPart(as, now) {
  const st = runStatus({ ...as, status: as.status === 'finished' ? 'finished' : 'running', paused: undefined }, now), at = remainingFrom(as, st.day), days = Math.max(1, planDays(as).length - st.day), live = as.tracks.map((t, i) => ({ t, left: t.items.slice(at[i]) })).filter((x) => !x.t.gone && x.left.length);
  const said = (/** @type {import('../../data/plan-engine.js').PlanItem[]} */ items) => { const n = items.length / days; return n < 0.75 ? 'every ' + count(Math.max(2, Math.round(1 / n)), 'day') : (Math.abs(n - Math.round(n)) < 0.05 ? '' : 'about ') + count(Math.round(n), unitOf(items)); };
  const all = live.flatMap((x) => x.left), time = { name: 'Reading time', said: 'about ' + count(minutesFor(itemsWords(all) / days), 'minute') };
  return as.share === 'serial' && live.length > 1 ? [{ name: 'All parts', said: said(all) }, time] : [...live.map((x) => ({ name: x.t.name || '', said: said(x.left) })), time];
}

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], TIMES = [0, 0.5, 1, 1.5, 2, 3];
/** How much on each day of the week: a reading more or less, or minutes; the last day with any keeps some. @param {Editing} props */
export function PlanWeek({ run, set, as, now, edit }) {
  const { mode } = set.pace, unit = unitOfSet(set, run), base = !as ? 1 : mode === 'items' ? dayCount(as) : mode === 'minutes' ? set.pace.n : minutesFor((as.laid && as.laid.per) || 200);
  const put = (/** @type {number} */ i, /** @type {number} */ w) => edit((s) => ({ ...s, week: s.week.map((x, j) => (j === i ? w : x)) }));
  return (
    <div className="root-screen pl-page">
      <SectionLabel>How much on each day</SectionLabel>
      <div className="ui-group is-whole pl-steps">{WEEK.map((name, i) => {
        const w = set.week[i], n = w ? Math.max(1, Math.round(base * w)) : 0, last = !!w && set.week.filter((x) => x > 0).length === 1;
        const at = TIMES.findIndex((t) => t >= w - 1e-6), down = mode === 'items' ? (n - 1) / base : TIMES[at - 1], up = mode === 'items' ? (n + 1) / base : TIMES[at + 1];
        return <StepRow key={name} name={name}><Stepper what={name} off={!w} value={!w ? 'Rest' : count(n, mode === 'items' ? unit : 'minute')} onLess={w && !(last && !(down > 0)) ? () => put(i, Math.max(0, down)) : null} onMore={up && n < 90 ? () => put(i, up) : null} /></StepRow>;
      })}</div>
      {as && mode === 'by' ? <p className="pl-key">{count(readingDaysBetween({ ...as, paused: undefined }, /** @type {number} */ (dayNum(todayKey(now))), dayNum(set.pace.date) ?? 0), 'reading day')}</p> : null}
    </div>
  );
}

/** Days with no reading, from one date to another. @param {Editing} props */
export function PlanBreaks({ set, now, edit }) {
  const [day, setDay] = useKept('new', /** @type {string[]} */ (['', ''])), today = todayKey(now);
  return (
    <div className="root-screen pl-page">
      {set.breaks.length ? <><SectionLabel>Set</SectionLabel>
        <ul className="pl-parts">{set.breaks.map((b, i) => (
          <li key={b.join()} className="ui-card pl-part">
            <span className="pl-part-text"><span className="pl-part-name">{breakSaid(b)}</span><span className="pl-part-sub">{count(/** @type {number} */ (dayNum(b[1])) - /** @type {number} */ (dayNum(b[0])) + 1, 'day')}</span></span>
            <button type="button" className="pl-part-act" aria-label={'Remove ' + breakSaid(b)} onClick={() => edit((s) => ({ ...s, breaks: s.breaks.filter((_x, j) => j !== i) }))}><UiIcon name="x" /></button>
          </li>
        ))}</ul></> : null}
      <SectionLabel>New break</SectionLabel>
      <div className="pl-dates">
        <DateBox label="From" value={day[0]} min={today} onChange={(d) => setDay([d, day[1] && day[1] < d ? d : day[1]])} />
        <DateBox label="To" value={day[1]} min={day[0] || today} onChange={(d) => setDay([day[0], d])} />
      </div>
      <UiButton wide disabled={!isWhole(day)} onClick={() => { edit(withBreak(day)); setDay(['', '']); }}>Add break</UiButton>
    </div>
  );
}
const isWhole = (/** @type {string[]} */ day) => !!day[0] && day[1] >= day[0], withBreak = (/** @type {string[]} */ day) => (/** @type {PlanSet} */ s) => ({ ...s, breaks: joined([...s.breaks, day]) });
/** Breaks in their order, those that touch as one. @param {string[][]} breaks */
export function joined(breaks) {
  /** @type {string[][]} */ const out = [];
  for (const b of breaks.slice().sort((a, c) => (a[0] < c[0] ? -1 : 1))) {
    const last = out[out.length - 1];
    if (last && /** @type {number} */ (dayNum(b[0])) <= /** @type {number} */ (dayNum(last[1])) + 1) { if (b[1] > last[1]) last[1] = b[1]; } else out.push([b[0], b[1]]);
  }
  return out;
}

/** Back to the page of all the settings. A new break with both its dates in is one, though Add was not pressed. @param {{ edit: Editing['edit'] }} props */
export function DoneButton({ edit }) {
  return <UiButton kind="primary" onClick={() => { const day = keptHere().open.new; if (day && isWhole(day)) edit(withBreak(day)); popPlanView(); }}>Done</UiButton>;
}
