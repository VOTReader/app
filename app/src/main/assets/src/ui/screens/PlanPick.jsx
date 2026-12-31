/* PlanPick — what to read, for a new plan or one that goes on: everything there is on six shelves, a shelf's works, a work's
   pages, and Find over all of it (Corbin's layout of 12-28). What is chosen is a list of picks (data/plan-shelves.js) the
   screen holds; Add makes them parts of the plan. */

import { UiButton, SectionLabel, Chip } from '../components/UiParts.jsx';
import { PickRow, PlanFoot } from '../components/PlanParts.jsx';
import { shelves, allWorks, workOf, workKey, unitOf, stateOf, pickedIn, setAll, toggleOne, findWorks } from '../../data/plan-shelves.js';
import { wholeItems, itemId, pickItems, OLD_TESTAMENT } from '../../data/plan-builder.js';
import { chapterName } from '../../utils/chapter-name.js';
import { readingName, count, unitOf as unitOfItems } from '../../utils/plan-now.js';
import { useKept, pushPlanView } from '../../utils/plan-nav.js';

/** @typedef {import('../../data/plan-builder.js').Pick} Pick */
/** @typedef {import('../../data/plan-shelves.js').Work} Work */
/** @typedef {(change: (picks: Pick[]) => Pick[]) => void} OnPicks takes a change, so two quick taps never undo each other */

const all = (/** @type {number} */ n) => n.toLocaleString('en-US');

/** @param {{ id: string, w: Work, picks: Pick[], onPicks: OnPicks, has: Set<string> }} props has: the works the plan reads already */
function WorkRow({ id, w, picks, onPicks, has }) {
  const size = wholeItems(w).length, n = pickedIn(picks, w), on = stateOf(picks, [w]);
  return (
    <PickRow on={on} name={w.name} sub={has.has(workKey(w)) ? 'In this plan' : null} amount={(on === 'some' ? all(n) + ' of ' : '') + all(size)} openLabel={'Choose from ' + w.name}
      onToggle={() => onPicks((p) => setAll(p, [w], stateOf(p, [w]) !== true))} onOpen={size > 1 ? () => pushPlanView({ v: 'add', id, work: workKey(w) }) : null} />
  );
}

/** Pages of a work, by number for chapters and the Garden, by title for the rest. @param {{ w: Work, picks: Pick[], onPicks: OnPicks }} props */
function WorkPages({ w, picks, onPicks }) {
  const items = wholeItems(w), p = picks.find((x) => x.t === w.t && x.id === w.id), on = (/** @type {any} */ id) => !!p && (!p.some || p.some.includes(id)), unit = unitOf(w);
  return (<>
    <ul className="ui-group is-whole pl-picks"><PickRow on={stateOf(picks, [w])} name="All" amount={count(items.length, unit)} onToggle={() => onPicks((q) => setAll(q, [w], stateOf(q, [w]) !== true))} /></ul>
    {w.t === 'b' || w.t === 'g' ? (
      <div className="pl-grid" role="group" aria-label={w.name}>
        {items.map((it, i) => { const id = itemId(it); return <button key={it.k} type="button" role="switch" className="pl-num" aria-checked={on(id)} aria-label={w.t === 'b' ? chapterName(w.name, i + 1) : 'Page ' + (i + 1)} onClick={() => onPicks((q) => toggleOne(q, w, id))}>{i + 1}</button>; })}
      </div>
    ) : <ul className="ui-group is-whole pl-picks">{items.map((it) => <PickRow key={it.k} on={on(itemId(it))} name={readingName(it).name} onToggle={() => onPicks((q) => toggleOne(q, w, itemId(it)))} />)}</ul>}
  </>);
}

/** @param {{ id: string, shelf?: string, work?: string, picks: Pick[], onPicks: OnPicks, has: Set<string> }} props */
export function PlanPick({ id, shelf, work, picks, onPicks, has }) {
  const [find, setFind] = useKept('find', ''), row = { id, picks, onPicks, has }, w = work ? workOf(work) : null, on = shelves().find((s) => s.id === shelf);
  const rows = (/** @type {Work[]} */ works) => <ul className="ui-group is-whole pl-picks">{works.map((x) => <WorkRow key={workKey(x)} w={x} {...row} />)}</ul>;
  const hits = React.useMemo(() => (w || on ? { works: [], pages: [] } : findWorks(find)), [find, w, on]);
  if (w) return <div className="root-screen pl-page"><WorkPages w={w} picks={picks} onPicks={onPicks} /></div>;
  if (on) {
    const old = on.works.filter((x) => OLD_TESTAMENT.includes(x.id)), rest = on.works.filter((x) => !old.includes(x));
    return (
      <div className="root-screen pl-page">
        {on.sets.length ? <><SectionLabel>Sets</SectionLabel><div className="pl-sets">{on.sets.map((s) => <Chip key={s.name} on={stateOf(picks, s.works) === true} onClick={() => onPicks((p) => setAll(p, s.works, stateOf(p, s.works) !== true))}>{s.name}</Chip>)}</div></> : null}
        {old.length ? <><SectionLabel>Old Testament</SectionLabel>{rows(old)}<SectionLabel>New Testament</SectionLabel>{rows(rest)}</> : <>{on.sets.length ? <SectionLabel>One by one</SectionLabel> : null}{rows(rest)}</>}
      </div>
    );
  }
  const finding = find.trim().length > 1, every = allWorks();
  return (
    <div className="root-screen pl-page">
      <SectionLabel><label htmlFor="pl-find">Find</label></SectionLabel>
      <input id="pl-find" type="search" className="pl-field" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} />
      {finding ? (<>
        {hits.works.length ? <div className="pl-hits">{rows(hits.works)}</div> : null}
        {hits.pages.length ? <ul className="ui-group is-whole pl-picks pl-hits">{hits.pages.map((h) => { const p = picks.find((x) => x.t === h.w.t && x.id === h.w.id); return (
          <PickRow key={workKey(h.w) + h.id} on={!!p && (!p.some || p.some.includes(h.id))} name={h.name} sub={h.w.t === 'b' ? null : h.w.name} onToggle={() => onPicks((q) => toggleOne(q, h.w, h.id))} />
        ); })}</ul> : null}
        {hits.works.length + hits.pages.length ? null : <p className="pl-none pl-hits">None</p>}
      </>) : (<>
        <SectionLabel>What to read</SectionLabel>
        <ul className="ui-group is-whole pl-picks">{shelves().map((s) => {
          const st = stateOf(picks, s.works), some = s.works.reduce((n, x) => n + pickedIn(picks, x), 0);
          return <PickRow key={s.id} on={st} name={s.name} sub={st === 'some' ? all(some) + ' chosen' : s.sub} openLabel={'Open ' + s.name}
            onToggle={() => onPicks((p) => setAll(p, s.works, stateOf(p, s.works) !== true))} onOpen={() => pushPlanView(s.works.length > 1 ? { v: 'add', id, shelf: s.id } : { v: 'add', id, work: workKey(s.works[0]) })} />;
        })}</ul>
        <ul className="ui-group is-whole pl-picks pl-every"><PickRow on={stateOf(picks, every)} name="Everything" amount={count(every.reduce((n, x) => n + wholeItems(x).length, 0), 'reading')} onToggle={() => onPicks((p) => setAll(p, every, stateOf(p, every) !== true))} /></ul>
      </>)}
    </div>
  );
}

/** @param {{ picks: Pick[], onAdd: () => void }} props */
export function PlanPickFoot({ picks, onAdd }) {
  const items = React.useMemo(() => picks.flatMap(pickItems), [picks]);
  return <PlanFoot label={items.length ? 'Chosen' : ''} value={items.length ? count(items.length, unitOfItems(items)) : 'None chosen'}><UiButton kind="primary" disabled={!items.length} onClick={onAdd}>Add</UiButton></PlanFoot>;
}
