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
  it('keeps each heading in one piece, its dot with it, and changes no word', () => {
    const { container } = render(<p><Headings text="The Beatitudes · Adultery in the Heart · Love Your Enemies" /></p>);
    expect([...container.querySelectorAll('.one-heading')].map((e) => e.textContent)).toEqual(['The Beatitudes\u00a0·', 'Adultery in the Heart\u00a0·', 'Love Your Enemies']);
    expect(container.textContent.replace(/\u00a0/g, ' ')).toBe('The Beatitudes · Adultery in the Heart · Love Your Enemies');
  });
  it('one heading is plain words', () => {
    const { container } = render(<p><Headings text="Chapter 5" /></p>);
    expect(container.innerHTML).toBe('<p>Chapter 5</p>');
  });
  it('an apostrophe is the one the verses have', () => {
    const { container } = render(<p><Headings text="The Widow's Son at Nain Raised · The Sinful Woman Anoints Jesus' Feet" /></p>);
    expect(container.textContent.replace(/\u00a0/g, ' ')).toBe('The Widow’s Son at Nain Raised · The Sinful Woman Anoints Jesus’ Feet');
  });
  it('a heading longer than its line wraps inside', () => {
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'app.css'), 'utf8');
    expect(css).toMatch(/\.one-heading \{ display: inline-block; max-width: 100%; \}/);
  });
});
