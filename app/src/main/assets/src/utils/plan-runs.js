/* ═══════════════════════════════════════════════════════════════════════
   plan-runs — the stored plans, kept in order and handed to the screens
   ═══════════════════════════════════════════════════════════════════════
   usePlanKeeper, mounted once with the app, does what nobody should have to
   ask for: moves rp1's plans in once, takes a new letter into the plans that
   read its collection (utils/plan-edit.js), and lets what a missed day moves
   move (utils/plan-now.js settle). It runs when the plans have loaded, when
   one changes and when the day does, and saves only what really changed.

   The run store is bundle-b's ReadingPlanStore, read at call time.
   ═══════════════════════════════════════════════════════════════════════ */

import { todayKey, dayNum, pauseRun, resumeRun, newRun, againPace, totalDays } from '../data/plan-engine.js';
import { runName, migrateRp1, isMovedRp1 } from '../data/plan-catalog.js';
import { planNow, settle, told, answered, lastRead } from './plan-now.js';
import { oneADay } from './plan-pace.js';
import { withNewLetters } from './plan-edit.js';
import { supported as reminderSupported, syncPlanReminders, onReminderOpen } from './plan-reminder.js';
import { openPlanNav, keptHere } from './plan-nav.js';
import { showUndoToast } from './toast.js';
import { useStoreVersion } from '../hooks/use-store-version.js';
import { planHost, planStore, openReading } from './plan-mode.js';

/** @typedef {import('../data/plan-engine.js').PlanRun} PlanRun */

/** The time now, new when the app comes back to the front and at midnight. */
export function useNow() {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const onShow = () => { if (document.visibilityState === 'visible') setNow(new Date()); };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, []);
  // Re-armed from each new `now`; setHours(24) is the next local midnight, DST included. A timer that wakes early reads
  // the same day and simply re-arms.
  React.useEffect(() => {
    const midnight = new Date(now.getTime());
    midnight.setHours(24, 0, 0, 50);
    const t = setTimeout(() => setNow(new Date()), Math.max(0, midnight.getTime() - Date.now()));
    return () => clearTimeout(t);
  }, [now]);
  return now;
}

/** The store's version: a component that reads plans renders again on every change. */
export const usePlanVersion = () => useStoreVersion(planStore());

/** Every stored plan. @returns {PlanRun[]} */
const all = () => { const s = planStore(); return s ? s.all() : []; };

/** The plans being followed, the one read last first; and the ones finished or stopped, newest first. */
export function usePlans() {
  const version = usePlanVersion();
  return React.useMemo(() => {
    const runs = all(), when = (/** @type {PlanRun} */ r) => r.finished || r.stopped || '';
    // A plan nothing was read in yet stands by the day it was begun: new, it leads; left lying, it gives way to the one that is read.
    const touched = (/** @type {PlanRun} */ r) => (lastRead(r) || todayKey(new Date(r.created || 0))) + '|' + String(r.created || 0).padStart(15, '0');
    return { running: runs.filter((r) => r.status === 'running' || r.status === 'paused').sort((a, b) => (touched(a) < touched(b) ? 1 : -1)),
      earlier: runs.filter((r) => r.status === 'finished' || r.status === 'stopped').sort((a, b) => (when(a) < when(b) ? 1 : -1)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- version is the trigger: the store's array is read at call time
  }, [version]);
}

/** The plan as the store has it: with what was read in it in another window, which no page of this one has drawn yet. @param {PlanRun} run */
const held = (run) => planStore()?.get(run.id) || run;

/** Save a plan's settings. What is checked off in it stays as the store has it. @param {PlanRun} run */
export function saveRun(run) { const s = planStore(), { ticks, own = run.own } = held(run); if (s) s.put({ ...run, ticks, ...(own ? { own } : {}) }); }

/** The change he is at: `from` the plan before it, `left` when it was last saved, `of` what it changes, `page` the visit it is made on.
 *  @type {{ from: PlanRun, left: number, of: string, page: any, day: string } | null} */
let _change = null;
const byDate = (/** @type {PlanRun} */ r) => (r.pace && r.pace.mode === 'by' ? r.pace.date : '');

/** Change what a plan has left. Read on into tomorrow's, today is done all the same, as the plan's page has it: what is left
 *  begins tomorrow. A slider saves every stop it passes, and a weekday is taken off and put back: each is made to the plan
 *  as it stood, and back where it was, that is the plan. @param {PlanRun} run @param {(as: PlanRun, at: Date) => PlanRun} to */
export function changeRun(run, to) {
  const at = new Date(), day = todayKey(at), page = keptHere(), now = held(run), was = _change;
  let from = now, next = to(told(from, at), at);
  const of = next.tracks !== now.tracks ? 'contents' : String(next.weekdays) !== String(now.weekdays) ? 'days' : 'pace';
  if (was && was.from.id === now.id && was.left === now.updated && was.page === page && was.day === day && was.of === of) { from = was.from; next = to(told(from, at), at); }
  if (next.tracks === from.tracks && String(next.weekdays) === String(from.weekdays) && byDate(next) === byDate(from) && totalDays(next) === totalDays(from)) next = { ...from, updated: at.getTime() };
  saveRun(answered(next, at));
  _change = { from, left: held(run).updated, of, page, day };
}

/** What one press did to a plan, said, with a way back: paused, continued, stopped, deleted. A plan still there keeps what was
 *  checked off meanwhile, and is newer than what another window kept of the press. @param {PlanRun} run as it was @param {string} did
 *  @param {string} [made] the plan the press made, which goes again */
function sayDone(run, did, made) {
  showUndoToast('vot-toast-plan', runName(run) + ' ' + did, () => {
    const s = planStore(), at = s && s.get(run.id);
    if (s && made) s.remove(made);
    saveRun(at ? { ...run, updated: Date.now() } : run);
  }, { durationMs: 8000 });
}

/** Pause a plan. @param {PlanRun} run */
export function pausePlan(run) { saveRun(pauseRun(run, new Date())); sayDone(run, 'paused'); }

/** Go on with a paused plan. @param {PlanRun} run */
export function continuePlan(run) { saveRun(goOn(run, new Date())); sayDone(run, 'continued'); }

/** Stop a plan: it has ended, with what was read in it. @param {PlanRun} run */
export function stopPlan(run) { saveRun(stopped(run, new Date())); sayDone(run, 'stopped'); }

/** Start a plan again from day 1. The round it was in ends there and stays, with what was read in it. @param {PlanRun} run @returns {PlanRun} the new round */
export function startOver(run) {
  const now = new Date(), next = startAgain(run, now);
  if (run.status === 'running' || run.status === 'paused') saveRun(stopped(run, now));
  saveRun(next);
  sayDone(run, 'started again', next.id);
  return next;
}

/** Delete a plan; what was read in it stays read in the app. @param {PlanRun} run */
export function deleteRun(run) {
  const s = planStore();
  if (!s) return;
  s.remove(run.id);
  sayDone(run, 'deleted');
}

/** A plan stopped: it stays, with what was read, among the ended ones. @param {PlanRun} run @param {Date} now */
export const stopped = (run, now) => ({ ...run, status: /** @type {'stopped'} */ ('stopped'), updated: now.getTime(), stopped: todayKey(now) });

/**
 * Go on with a plan that waits: a paused one resumes; a stopped one goes on where it stopped, its days away a pause, so
 * none of them was missed. @param {PlanRun} run @param {Date} now @returns {PlanRun}
 */
export function goOn(run, now) {
  if (run.status !== 'stopped') return resumeRun(run, now);
  const { stopped: on, ...rest } = run;
  // Stopped while paused: the pause began first, so it runs from there.
  const from = rest.paused && (!on || rest.paused <= on) ? rest.paused : (on || todayKey(now));
  return resumeRun(/** @type {PlanRun} */ ({ ...rest, status: 'paused', paused: from }), now);
}

/** The same plan from day 1, as a new one: its readings, pace, days and choices. @param {PlanRun} run @param {Date} now */
export function startAgain(run, now) {
  const pace = oneADay(run.tracks.flatMap((t) => t.items), /** @type {any} */ (againPace(run)));
  const next = newRun({ plan: run.plan, name: runName(run), tracks: run.tracks, share: run.share, pace, weekdays: run.weekdays }, now);
  if (run.whole) next.whole = run.whole;
  if (run.autoAudio === false) next.autoAudio = false;
  next.countAnywhere = run.countAnywhere === true;
  if (next.countAnywhere) next.countFrom = todayKey(now);
  return next;
}

/** The plan Read and Yours name: the one whose reading waits today, else the one read last. @param {PlanRun[]} running usePlans' @param {Date} now */
export function leadPlan(running, now) {
  const views = running.map((r) => ({ r, v: planNow(r, now) }));
  return views.find((x) => x.v.state === 'today') || views.find((x) => x.v.state !== 'paused') || views[0];
}

/**
 * Home's plan row, or null when no plan is followed (leadPlan). Always a row
 * of its own, never the Continue card (Corbin 12-22).
 * @param {PlanRun[]} running @param {Date} now
 * @returns {{ id: string, label: string, title: string, sub: string, done: boolean, next?: { day: number, k: string } } | null} next: today's next reading
 */
export function planLine(running, now) {
  const pick = leadPlan(running, now);
  if (!pick) return null;
  const { r, v } = pick, id = r.id;
  if (v.state === 'done') return { id, label: 'Reading plan', title: v.label, sub: v.name + (v.title ? ' · ' + v.when.toLowerCase().replace(/^(?!tomorrow)./, (c) => c.toUpperCase()) + ' ' + v.title : ''), done: true };
  if (v.state === 'today') return { id, label: 'Reading plan · Day ' + v.of.toLocaleString('en-US'), title: v.rest, sub: v.name + ' · ' + v.right, done: false, ...(v.next ? { next: { day: v.day, k: v.next.k } } : {}) };
  if (v.state === 'paused') return { id, label: 'Reading plan · Paused', title: v.title, sub: v.name, done: false };
  return { id, label: 'Reading plan', title: v.title, sub: v.name + ' · ' + v.when, done: false };
}

/** With no other plan: one whose last reading was read outside it, today or yesterday, until its row is opened. The page after a
 *  plan's last day says it; this one's reader has not been there. @param {PlanRun[]} earlier usePlans' @param {Date} now */
export function overLine(earlier, now) {
  const r = earlier.find((x) => x.status === 'finished' && /** @type {any} */ (x).seen === false && /** @type {number} */ (dayNum(todayKey(now))) - (dayNum(x.finished || '') ?? 0) < 2);
  return r ? { id: r.id, label: 'Reading plan', title: 'You finished it', sub: runName(r), done: true, next: undefined } : null;
}

/** planLine for a component, with its two taps: open, the plan's own page; read, today's next reading, in the plan (null: none waits).
 * @param {string} [except] a plan left out: the one whose day has just ended */
export function usePlanLine(except = '') {
  const now = useNow(), { running, earlier } = usePlans();
  const line = planLine(except ? running.filter((r) => r.id !== except) : running, now) || overLine(earlier.filter((r) => r.id !== except), now);
  if (!line) return null;
  const { id, next } = line;
  return { ...line, open: () => { const h = planHost(), over = earlier.find((r) => r.id === id); if (over) saveRun({ ...over, seen: true }); if (h) h.openPlans([{ v: 'plan', id }]); }, read: next ? () => openReading(id, next.day, next.k) : null };
}

/**
 * Keep the stored plans as they should be today (this file's header). Mounted once.
 * @param {{ legacy: any, onLegacyMoved: (left: any[]) => void }} o rp1's plans in the settings, and what lets them go
 */
export function usePlanKeeper({ legacy, onLegacyMoved }) {
  const store = planStore(), version = usePlanVersion(), now = useNow(), day = todayKey(now);
  React.useEffect(() => {
    if (!store || store.getState() !== 'loaded') return;
    const at = new Date(), host = planHost();
    const old = (Array.isArray(legacy) ? legacy : []).filter((p) => p && (p.id === 'bible-year' || p.id === 'volumes'));
    if (old.length && host) {
      for (const r of migrateRp1(old, host.isRead, store.all(), at)) store.put(r);
      const left = old.filter((p) => !store.all().some((/** @type {PlanRun} */ r) => isMovedRp1(r, p)));
      // Settings let go of the old plans only once the runs are on disk: a failed save keeps them to move next time.
      if (left.length < old.length) void store.whenSaved().then((/** @type {boolean} */ ok) => { if (ok) onLegacyMoved(left); }, () => {});
    }
    for (const run of store.all()) {
      let next = run;
      try { next = settle(withNewLetters(run, at), at); } catch (e) { console.warn('plan kept as it was', e); }
      // The app's own doing, not the reader's: it keeps the run's stamp, so in a window left open since before it never
      // wins over a plan he paused, stopped or changed in another (mergePlanStore takes the newer copy whole).
      if (next !== run) store.put({ ...next, updated: run.updated });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- version and the day are the triggers; the rest is read when it runs
  }, [store, version, day, Array.isArray(legacy) ? legacy.length : 0]);
}

/**
 * The daily Android reminder (PlanReminder.kt) of a reader who has one on: it follows the plans, and a tapped one opens
 * its plan. The app offers no reminder any more (Corbin 12-22: "We do not need to send out notifications"); the plan's page
 * has the off switch for whoever still has one. A no-op on the web. @param {() => void} openPlans
 */
export function usePlanReminders(openPlans) {
  const store = planStore(), version = usePlanVersion();
  React.useEffect(() => {
    if (!store || !reminderSupported()) return;
    // Before the store has loaded its runs are not known yet: an empty list now would cancel every reminder.
    if (store.getState() !== 'loaded') return;
    syncPlanReminders(store.all(), { nameOf: runName });
  }, [store, version]);
  const openRef = React.useRef(openPlans);
  React.useEffect(() => { openRef.current = openPlans; });
  React.useEffect(() => onReminderOpen((id) => { openRef.current(); openPlanNav([{ v: 'home' }, { v: 'plan', id }]); }), []);   // the door opens the list; then its plan
}
