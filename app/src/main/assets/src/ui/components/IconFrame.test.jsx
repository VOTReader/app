/* IconFrame: what a picture stands in that one place alone draws. About ninety of them wrote these attributes out by hand. */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { IconFrame } from './UiIcon.jsx';

afterEach(cleanup);
/** @param {any} el @returns {Record<string, string>} what stands on the svg */
const on = (el) => {
  const svg = /** @type {Element} */ (render(el).container.firstElementChild);
  return Object.fromEntries([...svg.attributes].map((a) => [a.name, a.value]));
};
const GRID = { viewBox: '0 0 24 24', 'aria-hidden': 'true' };
const LINES = { ...GRID, fill: 'none', stroke: 'currentColor' };

describe('IconFrame', () => {
  it('lines of a width, round at their ends and corners, at the ends alone, or square', () => {
    expect(on(<IconFrame w="1.6" round />)).toEqual({ ...LINES, 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    expect(on(<IconFrame w="1.6" cap />)).toEqual({ ...LINES, 'stroke-width': '1.6', 'stroke-linecap': 'round' });
    expect(on(<IconFrame w="1.6" />)).toEqual({ ...LINES, 'stroke-width': '1.6' });
  });
  it('filled, or left to its CSS', () => {
    expect(on(<IconFrame solid />)).toEqual({ ...GRID, fill: 'currentColor' });
    expect(on(<IconFrame className="offline-icon" />)).toEqual({ ...GRID, class: 'offline-icon' });
  });
  it('a size is both sides, and what else is given goes on the svg, before what the frame says itself', () => {
    expect(on(<IconFrame w="1.5" size="20" strokeLinejoin="round" focusable="false" />)).toEqual({ ...LINES, width: '20', height: '20', 'stroke-width': '1.5', 'stroke-linejoin': 'round', focusable: 'false' });
  });
  it('holds the picture', () => {
    const { container } = render(<IconFrame solid><path d="M8 5v14l11-7z" /></IconFrame>);
    expect(container.innerHTML).toBe('<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M8 5v14l11-7z"></path></svg>');
  });
});
