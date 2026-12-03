// @ts-nocheck
/* utilityNav — Back says where it goes back to (lw-check-6, TalkBack pass 2026-12-03). Settings (and History) pass
   the last screen's title as backLabel, so TalkBack read the bar's first control as "Genesis · Ch. 1, Button", with
   nothing saying it goes back; every other bar says "Back to X". */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { utilityNav } from './RootNav.jsx';

afterEach(cleanup);
const back = (backLabel) => {
  render(<div>{utilityNav({ title: 'Settings', onBack: () => {}, backLabel })}</div>);
  return document.querySelector('.bar-back');
};

describe('utilityNav — the Back button', () => {
  it("a place's name is read as 'Back to' it", () => {
    const b = back('Genesis · Ch. 1');
    expect(b.getAttribute('aria-label')).toBe('Back to Genesis · Ch. 1');
    expect(b.getAttribute('title')).toBe('Back to Genesis · Ch. 1');
  });
  it("a label that already says Back is kept, and the default stays 'Back'", () => {
    expect(back('Back to Settings').getAttribute('aria-label')).toBe('Back to Settings');
    cleanup();
    expect(back(undefined).getAttribute('aria-label')).toBe('Back');
  });
});
