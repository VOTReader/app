// @ts-nocheck
/**
 * Headings: a chapter's headings in one line, each whole where the line breaks (12-23).
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { Headings } from './Headings.jsx';

globalThis.React = React;
afterEach(cleanup);

describe('Headings', () => {
  it('keeps each heading in one piece and changes no word; the dot is on the space between two', () => {
    const { container } = render(<p><Headings text="The Beatitudes · Adultery in the Heart · Love Your Enemies" /></p>);
    expect([...container.querySelectorAll('.one-heading')].map((e) => e.textContent)).toEqual(['The Beatitudes,', 'Adultery in the Heart,', 'Love Your Enemies']);
    expect([...container.querySelectorAll('.one-heading > .sr-only')].map((e) => e.textContent)).toEqual([',', ',']);
    expect([...container.querySelectorAll('.heading-dot')].map((e) => e.textContent)).toEqual([' ', ' ']);
    expect(container.textContent).toBe('The Beatitudes, Adultery in the Heart, Love Your Enemies');
  });
  it('one heading is plain words', () => {
    const { container } = render(<p><Headings text="Chapter 5" /></p>);
    expect(container.innerHTML).toBe('<p>Chapter 5</p>');
  });
  it('an apostrophe is the one the verses have', () => {
    const { container } = render(<p><Headings text="The Widow's Son at Nain Raised · The Sinful Woman Anoints Jesus' Feet" /></p>);
    expect(container.textContent).toBe('The Widow’s Son at Nain Raised, The Sinful Woman Anoints Jesus’ Feet');
  });
  it('a heading longer than its line wraps inside, and a dot is only ever drawn on a space', () => {
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'app.css'), 'utf8');
    expect(css).toMatch(/\.one-heading \{ display: inline-block; max-width: 100%; \}/);
    expect(css).toMatch(/\.heading-dot \{ word-spacing: [\d.]+em; background: radial-gradient\(circle, currentColor/);
    // At large text most of them wrap: a dot after each says where one ends. At the usual size a second line hangs instead.
    expect(css).toMatch(/\.vot-large-text \.one-heading:not\(:last-child\)::after \{ content: "\\00a0·"; \}/);
    expect(css).toMatch(/:root:not\(\.vot-large-text\) \.ui-row \.one-heading \{ padding-left: 0\.9em; text-indent: -0\.9em; \}/);
  });
});
