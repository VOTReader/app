// @ts-nocheck
/* "Bookmark" in a plan's ⋯ menu keeps the page under the key its own page lights its ribbon by. Five short pieces of The Holy
   Days were kept as letters: they opened from Bookmarks with a dark ribbon, and a press there kept them a second time (12-27). */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { BookmarkStore } from '../../stores/bookmark-store.js';
import { newRun } from '../../data/plan-engine.js';
import { collectionItems } from '../../data/plan-catalog.js';
import { pageMenu } from '../../utils/page-menu.js';
import { placeOfKey } from '../../utils/reading-order.js';
import { _resetPlanModeForTests } from '../../utils/plan-mode.js';
import { PlanBar } from './PlanMode.jsx';

const HOLY = new Function(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../data/holy-days.js'), 'utf8') + ';return HOLY_DAYS;')();
/** What "Bookmark" keeps on a reading of a plan. */
function kept(k) {
  BookmarkStore.replaceAll([]);
  render(<PlanBar list="plan:p1:0" place={placeOfKey(k)} />);
  act(() => pageMenu().find((i) => i.key === 'plan-mark').onSelect());
  cleanup();
  return BookmarkStore.all().map((b) => [b.hlKey, b.label]);
}

beforeEach(() => {
  ReadingPlanStore._resetForTests({ forceLoaded: true }); BookmarkStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore; globalThis.BookmarkStore = BookmarkStore;
  const items = [...collectionItems('holydays'), ...['one', 'wtlb1', 'blessed', 'answers'].map((c) => collectionItems(c)[1])];
  ReadingPlanStore.put(newRun({ id: 'p1', plan: 'custom', tracks: [{ kind: 'letters', by: 'count', items }], pace: { mode: 'days', n: 1 } }, new Date()));
});
afterEach(() => { cleanup(); _resetPlanModeForTests(); delete globalThis.ReadingPlanStore; delete globalThis.BookmarkStore; });

describe('a bookmark made in a plan', () => {
  it('is the page\u2019s own, for each piece of The Holy Days as its page draws it', () => {
    expect(HOLY.filter((e) => e.type === 'wtlb')).toHaveLength(5);
    for (const e of HOLY) expect(kept('holy-days:' + e.id)).toEqual([[(e.type === 'wtlb' ? 'wtlb:' : 'letter:') + e.id, e.title]]);
  });

  it('and for a letter, an entry, a blessing and an answer', () => {
    const own = (col, space) => { const k = collectionItems(col)[1].k; return [kept(k)[0][0], space + k.slice(k.indexOf(':') + 1)]; };
    for (const [col, space] of [['one', 'letter:'], ['wtlb1', 'wtlb:'], ['blessed', 'wtlb:'], ['answers', 'wtlb:']]) { const [has, wants] = own(col, space); expect(has).toBe(wants); }
  });
});
