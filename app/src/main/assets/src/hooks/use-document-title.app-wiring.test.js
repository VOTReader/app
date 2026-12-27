// @ts-nocheck — reads app.jsx source (node fs), like use-nav.app-wiring.test.js.
/* The browser names an entry by the title the page has while it stands on it. Back held down showed the Bible's page as
   "Exodus" and Exodus as "Exodus 3" (2026-12-27): the title changed before the next page had its entry. App() has no render
   harness, so the two hooks run here in the order App() has them. */

import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderHook } from '@testing-library/react';
import { useDocumentTitle } from './use-document-title.js';
import { _resetHistoryEntries, useHistorySync } from './use-history-sync.js';

describe('App() names a page after making its entry', () => {
  it('in the browser\'s own list each page keeps its name', () => {
    const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../app.jsx'), 'utf8');
    const hooks = [['useDocumentTitle({', (tab) => useDocumentTitle({ activeTab: tab })], ['useHistorySync({', (tab) => useHistorySync(tab)]];
    for (const [call] of hooks) expect(src.split(call)).toHaveLength(2);
    hooks.sort((a, b) => src.indexOf(a[0]) - src.indexOf(b[0]));
    const was = window.describeTab, list = [];
    window.describeTab = (tab) => ({ title: tab.name });
    const push = vi.spyOn(history, 'pushState').mockImplementation(() => { list.push(document.title); });
    _resetHistoryEntries();
    try {
      const { rerender } = renderHook((tab) => hooks.forEach(([, run]) => run(tab)), { initialProps: { screen: 'home', name: 'Read' } });
      rerender({ screen: 'scriptures-home', name: 'The Bible' });
      rerender({ screen: 'bible-idx', bookId: 'exodus', name: 'Exodus' });
      expect(list).toEqual(['VOTReader', 'The Bible — VOTReader']);
      expect(document.title).toBe('Exodus — VOTReader');
    } finally { push.mockRestore(); _resetHistoryEntries(); window.describeTab = was; }
  });
});
