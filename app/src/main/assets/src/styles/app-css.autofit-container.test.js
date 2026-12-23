/* app-css.autofit-container.test.js — Safari 16.4 (seen in WebKit, 2026-12-23) takes every column of an auto-fit grid for
   empty when the grid is a size container itself: the links at a letter's end stood 27 px wide, without their words.
   A .ui-group at a page's end is a size container, so a grid laid on one writes auto-fill. jsdom computes no layout: this reads app.css. */
import { it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

it('the links to the website, a grid on a .ui-group, never write auto-fit', () => {
  expect(CSS).toMatch(/\.related-section[^{]*\.ui-group \{[^}]*container: vot-rows \/ inline-size/);
  expect(CSS).toMatch(/\.rd-web \{[^}]*repeat\(auto-fill, minmax/);
  expect(CSS).not.toMatch(/\.rd-web \{[^}]*auto-fit/);
});
