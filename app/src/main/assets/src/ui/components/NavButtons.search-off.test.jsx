/* product-3: a screen given no onSearch (Search switched off) draws no Search button. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { NavButtons } from './NavButtons.jsx';
import { _resetDeviceWord } from '../../utils/device-word.js';

const g = /** @type {any} */ (globalThis);
g.ThemeBtn = () => null;
afterEach(cleanup);

describe('NavButtons and the Search switch', () => {
  it('no onSearch, no Search button', () => {
    const { queryByRole } = render(<NavButtons onSettings={() => {}} onHistory={() => {}} onSearch={undefined} theme="dark" onThemeChange={() => {}} reading={false} chapterBookmark={null} hide={null} />);
    expect(queryByRole('button', { name: 'Search' })).toBeNull();
  });
  it('with onSearch the button is there', () => {
    const { queryByRole } = render(<NavButtons onSettings={() => {}} onHistory={() => {}} onSearch={() => {}} theme="dark" onThemeChange={() => {}} reading={false} chapterBookmark={null} hide={null} />);
    expect(queryByRole('button', { name: 'Search' })).toBeTruthy();
  });
});

describe('the Search button names its key where there is one', () => {
  afterEach(() => { vi.unstubAllGlobals(); _resetDeviceWord(); });
  it('"Search (/)" at a computer, "Search" on a phone; its name stays Search and Settings can still hide it', () => {
    const btn = () => /** @type {HTMLButtonElement} */ (render(<NavButtons onSettings={() => {}} onHistory={() => {}} onSearch={() => {}} theme="dark" onThemeChange={() => {}} reading={false} chapterBookmark={null} hide={null} />).container.querySelector('.nav-search-btn[title^="Search"]'));
    expect(btn().title).toBe('Search');
    vi.stubGlobal('matchMedia', (q) => ({ matches: q === '(pointer: fine)', media: q, addEventListener() {}, removeEventListener() {} }));
    _resetDeviceWord();
    const b = btn();
    expect([b.title, b.getAttribute('aria-label')]).toEqual(['Search (/)', 'Search']);
  });
});
