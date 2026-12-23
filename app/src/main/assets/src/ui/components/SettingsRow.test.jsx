/* SettingsRow tests: the line is always shown under the name, the toggle fires onToggle, and it is a NAMED switch
   (P1-9, Wave 0): without an explicit accessible name TalkBack announced "checkbox, checked" on every settings toggle.
   Access, 12-23: the row is one stop for a screen reader and one target for a finger. */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SettingsRow } from './SettingsRow.jsx';

// vitest-config doesn't set globals:true, so RTL auto-cleanup doesn't engage.
afterEach(cleanup);

describe('SettingsRow (compact + ⓘ reveal)', () => {
  // WS1 settings (U 8.7, 2026-11-11): a row is its name, its plain line and the control; no "i" to open.
  it('shows the description under the name, always', () => {
    render(<SettingsRow label="Modern Fonts" desc="Use Cinzel headings." checked={false} onToggle={() => {}} />);
    expect(screen.getByText('Use Cinzel headings.')).toBeTruthy();
    expect(screen.queryByLabelText('Show description for Modern Fonts')).toBeNull();
  });

  it('renders no description line when there is none', () => {
    const { container } = render(<SettingsRow label="Bare" checked={false} onToggle={() => {}} />);
    expect(container.querySelector('.settings-row-desc')).toBeNull();
  });

  it('fires onToggle when the switch is changed', () => {
    const onToggle = vi.fn();
    render(<SettingsRow label="X" desc="d" checked={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole('switch'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

});

describe('SettingsRow — one row, one stop, one target (access)', () => {
  it('a tap on the row’s own words turns the switch', () => {
    const onToggle = vi.fn();
    render(<SettingsRow label="Tabs" desc="Run many places at once." checked={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByText('Run many places at once.'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('the words are not read a second and a third time beside the switch that says them', () => {
    render(<SettingsRow label="Tabs" desc="Run many places at once." checked={false} onToggle={() => {}} />);
    for (const words of ['Tabs', 'Run many places at once.']) expect(screen.getByText(words).closest('[aria-hidden="true"]')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Tabs', description: 'Run many places at once.' })).toBeTruthy();
  });
});

describe('SettingsRow — P1-9 named switch (TalkBack)', () => {
  it('exposes the row label as the switch’s accessible name', () => {
    render(<SettingsRow label="Modern Fonts" desc="d" checked={false} onToggle={() => {}} />);
    expect(screen.getByRole('switch', { name: 'Modern Fonts' })).toBeTruthy();
  });

  it('announces switch semantics with an explicit aria-checked state', () => {
    const { rerender } = render(<SettingsRow label="X" checked={false} onToggle={() => {}} />);
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
    rerender(<SettingsRow label="X" checked={true} onToggle={() => {}} />);
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true');
  });

  it('keeps the native checkbox semantics underneath (CSS :checked + form behavior)', () => {
    render(<SettingsRow label="X" checked={true} onToggle={() => {}} />);
    const input = screen.getByRole('switch');
    // The app.css track/thumb styling keys off input:checked — the fix must
    // not trade the visual switch for the accessible one.
    expect(input.getAttribute('type')).toBe('checkbox');
    expect(/** @type {HTMLInputElement} */ (input).checked).toBe(true);
  });
});

// s15.9: a shown description is tied to the ⓘ that opened it and describes the switch; hidden, nothing points at it.
describe('SettingsRow — description links', () => {
  it('the description describes the switch', () => {
    render(<SettingsRow label="Tabs" desc="Run many places at once." checked={false} onToggle={() => {}} />);
    const id = screen.getByRole('switch', { name: 'Tabs' }).getAttribute('aria-describedby');
    expect(document.getElementById(id).textContent).toBe('Run many places at once.');
  });
});
