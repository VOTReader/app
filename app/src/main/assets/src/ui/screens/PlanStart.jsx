/* ═══════════════════════════════════════════════════════════════════════
   PlanStart — a new plan, in two steps: what to read, then how
   ═══════════════════════════════════════════════════════════════════════
   PlanStart asks what to read and nothing else. PlanBegin then has every
   question open on one page, each with its answer made: where it begins (the
   first letter), what counts (only what is read in the plan), how much a
   day; and its foot says what Start starts. A reader who presses Start
   without touching anything has a good plan, and nothing in it surprises him
   (Corbin 12-27: his began far in, and nothing had said so). Everything can
   be changed later on the plan's page.
   PlanChoose is the page behind "Choose for yourself" (and behind "What you
   read" on a running plan): the app's own lists with a box on each line.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from '../components/UiIcon.jsx';
import { UiButton, SectionLabel, Segmented, ListGroup, ListRow } from '../components/UiParts.jsx';
import { PlanHead, PickRow, WhatCounts, PaceCard } from '../components/PlanParts.jsx';
import { PLAN_KINDS, planKind, startPlan, countChoice, chapterCount, bookTitle, planStudies, LETTER_CHAIN } from '../../data/plan-catalog.js';
import { picksName, picksTracks, picksWhole, wholeItems, itemId, pickItems, OLD_TESTAMENT, NEW_TESTAMENT } from '../../data/plan-builder.js';
import { newRun, resumeAt, startFrom, dayNum, todayKey, itemsWords } from '../../data/plan-engine.js';
import { readingName, count, lengthText, nearDate, nounOf } from '../../utils/plan-now.js';
import { oneADay, paceFacts } from '../../utils/plan-pace.js';
import { useKept } from '../../utils/plan-nav.js';
import { COL_BY_KEY } from '../../data/scripture-resolution.js';
import { chapterName } from '../../utils/chapter-name.js';
import { studyUnit } from '../../utils/reading-order.js';

/** @typedef {import('../../data/plan-builder.js').Pick} Pick */
/**
 * What the start page holds while the reader goes to choose and back.
 * @typedef {{ kind: string, picks: Pick[], anywhere: boolean, pace: import('../../data/plan-engine.js').PlanPace | null, here: boolean, serial: boolean }} PlanDraft
 *   kind a ready-made plan's id, or 'own'; pace null = the one the choice begins with; here: "Where I am", tapped (a tab may
 *   still hold a draft with `first: false`, which the version before 12-27 set by itself: it counts for nothing)
 */
/** A new plan begins at its beginning (Corbin 12-27: his began far in, at the first letter he had not read, and surprised him).
 *  @returns {PlanDraft} */
export const newDraft = () => ({ kind: 'bible', picks: [], anywhere: false, pace: null, here: false, serial: false });

const EVERY_DAY = { weekdays: [true, true, true, true, true, true, true] };

/** What the draft reads, and where it could begin. @param {PlanDraft} d @param {(bid: string, cid: any) => boolean} isRead */
function contentsOf(d, isRead) {
  const kind = planKind(d.kind);
  const tracks = kind ? kind.tracks() : picksTracks(d.picks);
  const resume = kind && kind.letters ? resumeAt(tracks, isRead) : null;
  return { kind, tracks: resume && d.here ? startFrom(tracks, resume.k) : tracks, resume, first: (tracks[0] || { items: [] }).items[0] };
}

/** The pace set on the page, or null for the one the plan begins with: none was set, or it was a finish date that has gone by since (the page left standing).
 * @param {PlanDraft} d @param {Date} now */
const paceSet = (d, now) => (d.pace && d.pace.mode === 'by' && String(d.pace.date) < todayKey(now) ? null : d.pace);

/** The draft as a plan that starts today, or null when nothing is chosen. @param {PlanDraft} d @param {Date} now @param {(bid: string, cid: any) => boolean} isRead */
export function runOfDraft(d, now, isRead) {
  const { kind, tracks, resume } = contentsOf(d, isRead);
  const items = tracks.flatMap((t) => t.items);
  if (!items.length) return null;
  const pace = oneADay(items, paceSet(d, now) || (kind ? kind.pace : OWN_PACE));   // a link, or ten minutes a day of long readings, can ask for more days than there are readings
  if (kind) return startPlan(kind.id, now, { pace, from: resume && d.here ? resume.k : undefined, anywhere: d.anywhere });
  const run = newRun({ plan: 'custom', name: picksName(d.picks), tracks, share: d.serial ? 'serial' : 'side', pace }, now);
  return { ...run, whole: picksWhole(d.picks), ...countChoice(d.anywhere, now) };
}
const OWN_PACE = { mode: /** @type {'minutes'} */ ('minutes'), n: 10 };

/** What to read. @param {{ draft: PlanDraft, now: Date, onKind: (kind: string) => void, onChoose: () => void }} props */
export function PlanStart({ draft, now, onKind, onChoose }) {
  const long = React.useMemo(() => new Map(PLAN_KINDS.map((k) => [k.id, k.pace.mode === 'days' ? Number(k.pace.n)
    : paceFacts(k.tracks().flatMap((t) => t.items), k.pace, EVERY_DAY, /** @type {number} */ (dayNum(todayKey(now)))).days])), [now]);
  return (
    <div className="root-screen pl-page">
      <PlanHead name="A reading plan" line="What will you read?" />
      <ListGroup className="pl-rows">
        {PLAN_KINDS.map((k) => <ListRow key={k.id} noLead title={k.name} meta={k.line + ' · ' + lengthText(long.get(k.id) || 1).replaceAll(' ', '\u00a0')} onClick={() => onKind(k.id)} />)}
        <ListRow noLead title="Choose for yourself" meta={draft.picks.length ? picksName(draft.picks) : 'Any books and letters'} onClick={onChoose} />
      </ListGroup>
    </div>
  );
}

const called = (/** @type {any} */ it) => (it ? readingName({ w: 0, ...it }).name : '');

/** Where it begins, what counts, how much a day; and its foot: what Start starts, and Start, on screen whatever is scrolled.
 * @param {{ draft: PlanDraft, onDraft: (d: PlanDraft) => void, now: Date, isRead: (bid: string, cid: any) => boolean, onStart: () => void }} props */
export function PlanBegin({ draft, onDraft, now, isRead, onStart }) {
  const { kind, tracks, resume, first } = contentsOf(draft, isRead);
  const set = (/** @type {Partial<PlanDraft>} */ p) => onDraft({ ...draft, ...p });
  const items = React.useMemo(() => tracks.flatMap((t) => t.items), [JSON.stringify([draft.kind, draft.here, draft.picks])]);   // eslint-disable-line react-hooks/exhaustive-deps -- what makes the tracks, by content
  const begin = kind ? kind.pace : OWN_PACE, pace = oneADay(items, paceSet(draft, now) || begin), start = /** @type {number} */ (dayNum(todayKey(now)));
  const facts = items.length ? paceFacts(items, pace, EVERY_DAY, start) : null;
  return (<>
    <div className="root-screen pl-page">
      <PlanHead name={kind ? kind.name : picksName(draft.picks) || 'Nothing chosen yet'} line={kind ? kind.line : null} />
      {resume ? (<>
        <SectionLabel>Where it begins</SectionLabel>
        <div className="ui-group pl-picks" role="radiogroup" aria-label="Where it begins">
          <PickRow on={!draft.here} name="At the first letter" line={called(first)} onClick={() => set({ here: false, pace: null })} />
          <PickRow on={draft.here} name="Where I am" line={<>{called(resume)}, <span className="ui-nowrap">without the {resume.skipped > 1 ? resume.skipped.toLocaleString('en-US') : 'one'} before it</span></>} onClick={() => set({ here: true, pace: null })} />
        </div>
      </>) : null}
      {!kind && tracks.length > 1 ? (<>
        <SectionLabel>In what order</SectionLabel>
        <Segmented label="In what order" value={draft.serial ? 'serial' : 'side'} onChange={(v) => set({ serial: v === 'serial' })}
          options={[{ id: 'side', label: 'Side by side' }, { id: 'serial', label: 'One, then the other' }]} />
      </>) : null}
      <SectionLabel>What counts</SectionLabel>
      <WhatCounts anywhere={draft.anywhere} onChange={(anywhere) => set({ anywhere })} />
      {items.length ? (<>
        <SectionLabel>How much a day</SectionLabel>
        <PaceCard items={items} run={EVERY_DAY} start={start} now={now} pace={pace}
          own={begin.mode === 'days' ? { pace: begin, days: Number(begin.n) } : null} onChange={(pace) => set({ pace })} />
      </>) : null}
    </div>
    <div className="pl-foot">
      <p className="pl-foot-text" id="pl-start-what">{facts ? <><span>Begins with {called(items[0])}</span><span className="pl-foot-sub pl-foot-when">Finishes {nearDate(facts.finish, now)}</span></> : null}</p>
      <button type="button" className="ui-btn is-primary" disabled={!facts} aria-describedby="pl-start-what" onClick={onStart}>Start<UiIcon name="go" /></button>
    </div>
  </>);
}

// ── choosing ─────────────────────────────────────────────────────────────

/** What a line of the list has picked: 'all', 'some' or 'none'. @param {Pick[]} picks @param {{ t: string, id: string }} of */
const pickOf = (picks, of) => picks.find((p) => p.t === of.t && p.id === of.id);
/** @param {Pick[]} picks @param {{ t: string, id: string }[]} list */
const stateOf = (picks, list) => {
  const got = list.map((x) => pickOf(picks, x));
  return got.every((p) => p && !p.some) ? 'all' : got.some(Boolean) ? 'some' : 'none';
};
/** Whole lines picked, or taken out. @param {Pick[]} picks @param {{ t: any, id: string }[]} list @param {boolean} on @returns {Pick[]} */
const setAll = (picks, list, on) => picks.filter((p) => !list.some((x) => x.t === p.t && x.id === p.id)).concat(on ? list.map((x) => ({ t: x.t, id: x.id, some: null })) : []);
/** One page of a line picked or taken out. @param {Pick[]} picks @param {{ t: any, id: string }} of @param {number | string} id @returns {Pick[]} */
function toggleOne(picks, of, id) {
  const all = wholeItems(of).map(itemId), p = pickOf(picks, of);
  const had = p ? (p.some || all) : [], next = had.includes(id) ? had.filter((x) => x !== id) : all.filter((x) => x === id || had.includes(x));
  return setAll(picks, [of], false).concat(next.length ? [{ t: of.t, id: of.id, some: next.length === all.length ? null : next }] : []);
}

/** A line of the list: a box, a name, a count, and a chevron that opens what is in it.
 * @param {{ state: 'all' | 'some' | 'none', name: string, amount?: string, open?: boolean, onOpen?: () => void, onToggle: () => void, level?: number }} props */
function BoxRow({ state, name, amount = '', open, onOpen, onToggle, level = 0 }) {
  return (
    <div className="pl-box-row" data-level={level || undefined}>
      <button type="button" role="checkbox" aria-checked={state === 'some' ? 'mixed' : state === 'all'} className="pl-box-main" onClick={onToggle}>
        <span className="pl-box" data-state={state} aria-hidden="true">{state === 'all' ? <UiIcon name="check" size="sm" /> : null}</span>
        <span className="pl-box-name">{name}</span>
      </button>
      {amount ? <span className="pl-box-amount">{amount}</span> : null}
      {onOpen ? <button type="button" className="pl-box-open" aria-expanded={!!open} aria-label={(open ? 'Close ' : 'Open ') + name} onClick={onOpen}><UiIcon name={open ? 'up' : 'down'} size="sm" /></button> : null}
    </div>
  );
}

/** "50 chapters", "2 of 29 letters". A collection's preface is no letter, as on its own page; a study counts its own. @param {Pick[]} picks @param {{ t: any, id: string }} of @param {string} noun */
function amountText(picks, of, noun) {
  const p = pickOf(picks, of), pre = of.t === 'l' ? wholeItems(of).filter((it) => it.p).map(itemId) : [];
  const all = count((of.t === 'b' ? chapterCount(of.id) : wholeItems(of).length) - pre.length, noun);
  if (!p || !p.some) return all;
  const n = p.some.filter((x) => !pre.includes(x)).length;
  return n ? n + ' of ' + all : 'Preface';
}

/** @param {{ picks: Pick[], onPicks: (change: (picks: Pick[]) => Pick[]) => void }} props onPicks takes a change, so two quick taps never undo each other */
export function PlanChoose({ picks, onPicks }) {
  const [open, setOpen] = useKept('open', /** @type {Record<string, boolean>} */ ({}));
  const flip = (/** @type {string} */ k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const books = (/** @type {string[]} */ ids) => ids.map((id) => ({ t: /** @type {'b'} */ ('b'), id }));
  const testament = (/** @type {string} */ name, /** @type {string[]} */ ids) => {
    const list = books(ids), state = stateOf(picks, list), k = 'g:' + name, begun = list.filter((b) => pickOf(picks, b)).length;
    return (
      <React.Fragment key={name}>
        <BoxRow state={state} name={name} amount={(state === 'some' ? begun + ' of ' : '') + count(ids.length, 'book')} open={open[k]} onOpen={() => flip(k)} onToggle={() => onPicks((p) => setAll(p, list, stateOf(p, list) !== 'all'))} />
        {open[k] ? list.map((b) => {
          const bk = 'b:' + b.id, p = pickOf(picks, b);
          return (
            <React.Fragment key={b.id}>
              <BoxRow level={1} state={stateOf(picks, [b])} name={bookTitle(b.id)} amount={amountText(picks, b, b.id === 'psalms' ? 'psalm' : 'chapter')} open={open[bk]} onOpen={() => flip(bk)}
                onToggle={() => onPicks((q) => setAll(q, [b], stateOf(q, [b]) !== 'all'))} />
              {open[bk] ? (
                <div className="pl-chapters" role="group" aria-label={bookTitle(b.id) + ', chapters'}>
                  {Array.from({ length: chapterCount(b.id) }, (_, i) => i + 1).map((c) => (
                    <button key={c} type="button" role="switch" className="pl-chapter" aria-checked={!!p && (!p.some || p.some.includes(c))} aria-label={chapterName(bookTitle(b.id), c)} onClick={() => onPicks((q) => toggleOne(q, b, c))}>{c}</button>
                  ))}
                </div>
              ) : null}
            </React.Fragment>
          );
        }) : null}
      </React.Fragment>
    );
  };
  const line = (/** @type {'l' | 's'} */ t, /** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ noun) => {
    const of = { t, id }, k = t + ':' + id, p = pickOf(picks, of);
    return (
      <React.Fragment key={k}>
        <BoxRow state={stateOf(picks, [of])} name={name} amount={amountText(picks, of, noun)} open={open[k]} onOpen={() => flip(k)} onToggle={() => onPicks((q) => setAll(q, [of], stateOf(q, [of]) !== 'all'))} />
        {open[k] ? wholeItems(of).map((it) => {
          const one = itemId(it);
          return <BoxRow key={it.k} level={1} state={p && (!p.some || p.some.includes(one)) ? 'all' : 'none'} name={readingName(it).name} onToggle={() => onPicks((q) => toggleOne(q, of, one))} />;
        }) : null}
      </React.Fragment>
    );
  };
  return (
    <div className="root-screen pl-page pl-choose">
      <SectionLabel>The Bible</SectionLabel>
      <div className="ui-group">{testament('Old Testament', OLD_TESTAMENT)}{testament('New Testament', NEW_TESTAMENT)}</div>
      <SectionLabel>The letters</SectionLabel>
      <div className="ui-group">{LETTER_CHAIN.map((v) => line('l', v, COL_BY_KEY.get(v).label, nounOf(wholeItems({ t: 'l', id: v }))))}</div>
      <SectionLabel>Studies and answers</SectionLabel>
      <div className="ui-group">{planStudies().map((s) => line('s', s.id, s.name, studyUnit(s.id)))}{line('l', 'answers', COL_BY_KEY.get('answers').label, 'topic')}</div>
    </div>
  );
}

/** What is chosen, how long it takes, and Use these. @param {{ picks: Pick[], onUse: () => void }} props */
export function PlanChooseFoot({ picks, onUse }) {
  const minutes = Math.round(itemsWords(picks.flatMap(pickItems)) / 200), name = picksName(picks);
  const long = minutes < 90 ? count(Math.max(1, minutes), 'minute') : 'about ' + count(Math.round(minutes / 60), 'hour');
  return (
    <div className="pl-foot">
      <p className="pl-foot-text" aria-live="polite"><span>{name || 'Nothing chosen yet'}</span>{name ? <span className="pl-foot-sub">{long + ' of reading'}</span> : null}</p>
      <UiButton kind="primary" disabled={!name} onClick={onUse}>Use these</UiButton>
    </div>
  );
}
