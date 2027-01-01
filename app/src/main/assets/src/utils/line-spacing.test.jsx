// @ts-nocheck -- reads index.html with node:fs
/* Line spacing: Compact, Normal or Roomy for what is read; the words keep their look. */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, renderHook } from '@testing-library/react';
import { LINE_SPACINGS } from './line-spacing.js';
import { useSettings } from '../hooks/use-settings.js';
import { StateStore } from '../stores/state-store.js';

const root = document.documentElement, now = () => root.style.getPropertyValue('--lh-k');
afterEach(() => { cleanup(); root.style.removeProperty('--lh-k'); localStorage.removeItem('vot-state'); });

describe('line spacing', () => {
  it('a choice kept is there before the first page is drawn, and a broken one is Normal', () => {
    StateStore._resetForTests?.({ forceLoaded: true });
    const boot = /<script>(try\{var s=JSON\.parse\(localStorage\.getItem\("vot-state"\)[\s\S]*?)<\/script>/.exec(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../index.html'), 'utf8'))[1];
    for (const o of LINE_SPACINGS) {
      StateStore.set({ theme: 'dark', settings: { fontStyle: 'source-serif-4', fontScale: '1', lineSpacing: o.id } });
      root.style.removeProperty('--lh-k');
      new Function(boot)();
      expect([o.id, now()]).toEqual([o.id, o.k === 1 ? '' : String(o.k)]);
    }
    localStorage.setItem('vot-state', JSON.stringify({ settings: { lineSpacing: 'constructor' } }));
    root.style.removeProperty('--lh-k');
    new Function(boot)();
    expect(now()).toBe('');
  });
  it('is Normal until he chooses, and a choice shows at once', () => {
    globalThis.GARDEN_DEFAULT_TIER = 2;
    const { result } = renderHook((p) => useSettings(p), { initialProps: { savedSettings: null, theme: 'dark' } });
    expect([result.current.settings.lineSpacing, now()]).toEqual(['normal', '']);
    cleanup();
    renderHook((p) => useSettings(p), { initialProps: { savedSettings: { lineSpacing: 'compact' }, theme: 'dark' } });
    expect(now()).toBe('0.87');
  });
});
