/* product-3: a screen given no onSearch (Search switched off) draws no Search button. */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { NavButtons } from './NavButtons.jsx';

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
