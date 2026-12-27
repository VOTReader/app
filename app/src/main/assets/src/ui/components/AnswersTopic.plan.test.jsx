// @ts-nocheck
/* The foot of an Answers topic read in a plan. It drew "Next" only when a topic came next, so a topic that ends its day, or has
   a chapter after it, had "Keep reading" over nothing but "All answers", and that went out of the plan (12-27). */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { newRun } from '../../data/plan-engine.js';
import { bibleItems, collectionItems } from '../../data/plan-catalog.js';
import { readingHost, setReadingHost, tabNavOf } from '../../utils/reading-list.js';
import { placeOfKey } from '../../utils/reading-order.js';
import { _resetPlanModeForTests } from '../../utils/plan-mode.js';
import { ANSWERS_FD_INDEX_ID } from '../../utils/answers-site.js';
import { AnswersTopic } from './AnswersTopic.jsx';
import './PlanMode.jsx';   // the plan's day as a list

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const ctx = {};
runInNewContext(readFileSync(resolve(DATA, 'answers.js'), 'utf8'), ctx);
runInNewContext(readFileSync(resolve(DATA, 'answers-meta.js'), 'utf8'), ctx);
const A = ctx.ANSWERS, M = ctx.ANSWERS_META;
const topic = (id) => collectionItems('answers').find((i) => i.k === 'answers:' + id);
const IDOLS = 'god-speaks-about-idolatry', MONEY = 'god-speaks-about-materialism';

const prior = readingHost();
let tab, nav;
/** A topic's page, in the plan's `day`, or (null) in the reader's own reading. */
function page(k, day) {
  tab = { ...tabNavOf(placeOfKey(k)), ...(day == null ? {} : { listId: 'plan:p1:' + day, listAt: k }) };
  nav = { openLanding: vi.fn(), openGroup: vi.fn(), openTopic: vi.fn(), go: vi.fn() };
  const entry = A.find((e) => 'answers:' + e.id === k);
  render(<AnswersTopic entry={entry} entries={A} meta={M[entry.id]} metaAll={M} site={null} ready={true} ts2={false} landedPara={-1}
    mainRef={{ current: null }} isRead={() => false} pathOn={false} findOn={false} act={{ cite() {}, jump() {}, source() {}, letter() {} }} nav={nav} />);
  return [...document.querySelectorAll('.ans-foot-nav button, .ans-foot-nav a')];
}
const words = (rows) => rows.map((r) => (r.querySelector('.ans-row-title') || r).textContent);

beforeEach(() => {
  globalThis.ReactDOM = ReactDOM;
  globalThis.StaticSubtree = ({ children }) => <>{children}</>;
  window.AnnotationStore = { get: () => [] }; window.NoteStore = { get: () => null };
  ReadingPlanStore._resetForTests({ forceLoaded: true }); globalThis.ReadingPlanStore = ReadingPlanStore;
  setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
});
afterEach(() => {
  cleanup(); setReadingHost(prior); _resetPlanModeForTests();
  delete globalThis.ReadingPlanStore; delete globalThis.StaticSubtree; delete window.AnnotationStore; delete window.NoteStore;
});
const plan = (items, n) => ReadingPlanStore.put(newRun({ id: 'p1', plan: 'custom', tracks: [{ kind: 'mixed', by: 'count', items }], pace: { mode: 'items', n } }, new Date()));

describe('an Answers topic read in a plan', () => {
  it('that ends its day leads on to the end of the day, as every page of a plan does, and not out of the plan', () => {
    plan([topic(IDOLS), topic(MONEY)], 1);
    const first = page('answers:' + IDOLS, 0);
    expect(words(first)).toEqual(['End of day 1']);
    fireEvent.click(first[0]);
    expect([tab.screen, tab.listId]).toEqual(['plan-end', 'plan:p1:0']);
    cleanup();
    expect(words(page('answers:' + MONEY, 1))).toEqual(['End of the plan', 'Previous page']);
  });

  it('with a chapter after it leads on to the chapter; with a topic, to the topic', () => {
    plan([topic(IDOLS), topic(MONEY), bibleItems('jude')[0]], 3);
    expect(words(page('answers:' + IDOLS, 0))).toEqual(['God Speaks About Materialism']);
    cleanup();
    expect(words(page('answers:' + MONEY, 0))).toEqual(['Jude 1', 'Previous topic']);
  });

  it('the website\u2019s own way on from its last topic is a side trip: the way back to the plan is kept', () => {
    const all = collectionItems('answers'), i = all.findIndex((it) => it.k === 'answers:' + ANSWERS_FD_INDEX_ID);
    plan([all[i - 1], all[i]], 1);
    const rows = page(all[i - 1].k, 0);
    expect(words(rows)[0]).toBe('End of day 1');
    fireEvent.click(rows[1]);
    expect(nav.openTopic).toHaveBeenCalledWith(all[i].k.slice(8), null);
    expect(nav.go).not.toHaveBeenCalled();
  });

  it('outside a plan nothing changes: the next topic, the one before, all answers', () => {
    expect(words(page('answers:' + IDOLS, null))).toEqual(['God Speaks About Materialism', 'Previous topic', 'All answers']);
  });
});
