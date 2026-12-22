/* srch-memory — what stands open in a search's results is the tab's: a reload finds it, and each tab has its own. */
import { describe, it, expect, afterEach, vi } from 'vitest';

/** The module as a page just loaded has it, on a tab record that outlives it. */
async function page(/** @type {{ on: string, tabs: Record<string, any> }} */ app) {
  vi.resetModules();
  const list = await import('../../utils/reading-list.js');
  const memory = await import('./srch-memory.js');
  list.setReadingHost(/** @type {any} */ ({
    tab: () => app.tabs[app.on],
    patch: (/** @type {any} */ p) => { app.tabs[app.on] = JSON.parse(JSON.stringify({ ...app.tabs[app.on], ...p })); },
  }));
  return memory;
}
const rest = () => new Promise((ok) => setTimeout(ok, 5));

afterEach(() => { vi.resetModules(); });

describe('srch-memory', () => {
  it('a reload finds the groups that stood open', async () => {
    const app = { on: 'a', tabs: { a: { id: 'a' } } };
    const m = await page(app);
    m.remember('flood', 'group|v7', { open: true, shown: 30 });
    m.remember('flood', 'group|v1', { open: false, shown: 30 });
    await rest();
    const again = await page(app);
    expect(again.recall('flood', 'group|v7')).toEqual({ open: true, shown: 30 });
    expect(again.recall('mercy', 'group|v7')).toBeUndefined();
  });

  it('a second tab with a search of its own leaves the first one\'s alone', async () => {
    const app = { on: 'a', tabs: { a: { id: 'a' }, b: { id: 'b' } } };
    const m = await page(app);
    m.remember('flood', 'group|v7', { open: true, shown: 30 });
    await rest();
    app.on = 'b';
    m.remember('mercy', 'group|v7', { open: false, shown: 30 });
    await rest();
    app.on = 'a';
    expect(m.recall('flood', 'group|v7')).toEqual({ open: true, shown: 30 });
  });

  it('a new search forgets the last one\'s, and a record that is not one is nothing kept', async () => {
    const app = { on: 'a', tabs: { a: { id: 'a', searchOpen: { memo: 3 } } } };
    const m = await page(app);
    expect(m.recall('flood', 'k')).toBeUndefined();
    m.remember('flood', 'k', true);
    m.remember('mercy', 'j', true);
    expect(m.recall('flood', 'k')).toBeUndefined();
    expect(m.recall('mercy', 'k')).toBeUndefined();
  });
});
