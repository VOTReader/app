// @ts-nocheck
/**
 * Headings: a chapter's headings in one line, each whole where the line breaks (12-23).
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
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
});
