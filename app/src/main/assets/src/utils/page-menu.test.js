import { afterEach, describe, expect, it } from 'vitest';
import React from 'react';
import { renderHook } from '@testing-library/react';
import { pageMenu, usePageMenu } from './page-menu.js';

/** @type {any} */ (globalThis).React = React;
const row = (key, label = key) => ({ key, label, onSelect: () => {} });
const labels = () => (pageMenu() || []).map((i) => i.label);
const offer = (items) => renderHook(({ list }) => usePageMenu(list), { initialProps: { list: items } });

describe('usePageMenu: what the parts of a page offer in the menu', () => {
  afterEach(() => { globalThis.__votPageMenu = null; });

  it('stands in the order the parts came, and a row whose words change keeps its place', () => {
    const plan = offer([row('mark', 'Bookmark'), row('search')]), find = offer([row('find')]);
    expect(labels()).toEqual(['Bookmark', 'search', 'find']);
    plan.rerender({ list: [row('mark', 'Bookmark options'), row('search')] });
    expect(labels()).toEqual(['Bookmark options', 'search', 'find']);
    plan.unmount(); expect(labels()).toEqual(['find']);
    find.unmount(); expect(pageMenu()).toBe(null);
  });

  it('null offers nothing', () => {
    const one = offer(null); expect(pageMenu()).toBe(null);
    one.rerender({ list: [row('find')] }); expect(labels()).toEqual(['find']);
    one.rerender({ list: null }); expect(pageMenu()).toBe(null);
    one.unmount();
  });
});
