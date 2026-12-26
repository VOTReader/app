// @ts-nocheck
/* The website's videos of the Garden, offered on its page in the reading order and under its list of pages. */
import { it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { GardenWebLinks } from './GardenWebLinks.jsx';

afterEach(cleanup);
it('opens the playlist on the website', () => {
  const { container } = render(<GardenWebLinks />);
  expect(container.querySelector('h2').textContent).toBe('On the website');
  const a = container.querySelector('a[target="_blank"]');
  expect([a.textContent, a.getAttribute('href')]).toEqual(['Videos on YouTube', 'https://www.youtube.com/playlist?list=PLSVchFJ22QYLFnEgsgioj_Lej_q1CzyfH']);
});
