/* ═══════════════════════════════════════════════════════════════════════
   usePlanLine — the reading plan's one line on Home
   ═══════════════════════════════════════════════════════════════════════
   Corbin, 12-22: the plan and his own reading are two things. So Continue
   reading is never the plan, and the plan never fills that card: it has its
   own quiet card under it, and stands first only while nothing else has been
   read. Home draws the card; the words are the plan's (one running plan: the
   first that is not paused).
   ═══════════════════════════════════════════════════════════════════════ */

import { useTodayRows } from './TodayCard.jsx';

/** What today asks, short: "Day 6 · Genesis 17-20". @param {any} r  a plan's row (plan-runs-view runRow) */
function todayWords(r) {
  if (r.finished) return 'Finished';
  if (r.paused) return 'Paused';
  if (r.notStarted) return r.status && r.status.text ? r.status.text : 'Not started';
  if (r.rest && r.nextWhen) return 'Next reading ' + r.nextWhen;
  const day = 'Day ' + (r.day + 1);
  return day + (r.done ? ' · done today' : r.label ? ' · ' + r.label : '');
}

/**
 * @param {{ readingPlans?: any, isRead?: any, onPlansMoved?: (left: any[]) => void, onOpenPlan?: (planId: string) => void }} o
 * @returns {{ title: string, sub: string, done: boolean, open: () => void } | null}  null with no plan
 */
export function usePlanLine({ readingPlans, isRead, onPlansMoved, onOpenPlan }) {
  const rows = useTodayRows(readingPlans, isRead, onPlansMoved);
  const r = rows.find((x) => !x.paused && !x.finished) || rows[0];
  if (!r) return null;
  return { title: r.name, sub: todayWords(r), done: !!r.done, open: () => { if (onOpenPlan) onOpenPlan(r.id); } };
}
