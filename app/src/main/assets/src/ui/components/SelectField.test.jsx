/* SelectField: the row's line, its sheet, and the page about the choice that opens from the sheet's foot (the Bible
   translation's Restored Name editions; the real copy is TranslationInfoDesc in SettingsScreen.jsx). */

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SelectField, SelectSheet } from './SelectField.jsx';

beforeEach(() => modalRegistry._reset());
afterEach(() => { cleanup(); modalRegistry._reset(); });

const OPTIONS = [
  { id: 'a', label: 'Alpha', desc: 'first option' },
  { id: 'b', label: 'Beta', desc: 'second option' },
];

// WS1 settings (U 8.7): the row's plain line is always shown, with no "i" button.
describe('SelectField — description', () => {
  it('shows a plain string desc under the name', () => {
    render(<SelectField title="Row" label="Row" desc="plain string desc" value="a" options={OPTIONS} onChange={() => {}} />);
    expect(screen.getByText('plain string desc')).toBeTruthy();
    expect(screen.queryByLabelText('Show description for Row')).toBeNull();
  });

  it('a page about the choice opens from the foot of the picker, and the row stays one button', () => {
    render(<SelectField label="Row" desc="one plain line" about={<p>Prepared with AI assistance.</p>} aboutTitle="The Restored editions" aboutSub="A · B"
      value="a" options={OPTIONS} onChange={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByText(/AI assistance/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Row: Alpha' }));
    fireEvent.click(screen.getByRole('button', { name: 'About the Restored editions' }));
    expect(screen.getByRole('dialog', { name: 'The Restored editions' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Row' })).toBeNull();
    expect(screen.getByText(/AI assistance/)).toBeTruthy();
  });
});

describe('SelectField sheet accessibility', () => {
  it('registers and traps a labelled dialog, then restores focus on close', () => {
    const onChange = vi.fn();
    const { container } = render(<SelectField title="Choose a value" label="Row" desc={null} value="a" options={OPTIONS} onChange={onChange} />);
    const trigger = /** @type {HTMLElement} */ (container.querySelector('.settings-select-trigger'));
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Choose a value' });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(modalRegistry.peek().id).toContain('select-sheet-');

    fireEvent.click(screen.getByText('Beta'));
    expect(onChange).toHaveBeenCalledWith('b');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

// Sweep low (mw10): the sheet's options showed the current one only by a class and a ✓ glyph.
describe('SelectField options state', () => {
  it('each option says whether it is the current value; the ✓ is decoration', () => {
    const { container } = render(<SelectField title="Choose a value" label="Row" desc={null} value="a" options={OPTIONS} onChange={() => {}} />);
    fireEvent.click(/** @type {HTMLElement} */ (container.querySelector('.settings-select-trigger')));
    const opts = [...document.querySelectorAll('.select-sheet-option')];
    // s15.4: one choice of several is a radio group, not a row of toggle buttons.
    expect(document.querySelector('.select-sheet-options').getAttribute('role')).toBe('radiogroup');
    expect(opts.map((b) => b.getAttribute('role'))).toEqual(OPTIONS.map(() => 'radio'));
    expect(opts.map((b) => b.getAttribute('aria-checked'))).toEqual(OPTIONS.map((o) => String(o.id === 'a')));
    expect(opts.some((b) => b.hasAttribute('aria-pressed'))).toBe(false);
    expect(opts.every((b) => b.getAttribute('type') === 'button')).toBe(true);
    expect(document.querySelector('.select-sheet-option-check').getAttribute('aria-hidden')).toBe('true');
  });
});

describe('SelectField radio group keys and links (s15.4, s15.9)', () => {
  it('names the group by the sheet title, and arrows move focus between the options', () => {
    const { container } = render(<SelectField title="Choose a value" label="Row" desc={null} value="a" options={OPTIONS} onChange={() => {}} />);
    fireEvent.click(/** @type {HTMLElement} */ (container.querySelector('.settings-select-trigger')));
    expect(screen.getByRole('radiogroup', { name: 'Choose a value' })).toBeTruthy();
    const [alpha, beta] = screen.getAllByRole('radio');
    alpha.focus();
    fireEvent.keyDown(alpha, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(beta);
    fireEvent.keyDown(beta, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(alpha);
    fireEvent.keyDown(alpha, { key: 'End' });
    expect(document.activeElement).toBe(beta);
  });

  it('the trigger controls the sheet only while it is open, and the description describes it', () => {
    const { container } = render(<SelectField title="Choose" label="Row" desc="what it does" value="a" options={OPTIONS} onChange={() => {}} />);
    const trigger = /** @type {HTMLElement} */ (container.querySelector('.settings-select-trigger'));
    expect(trigger.hasAttribute('aria-controls')).toBe(false);
    const descId = trigger.getAttribute('aria-describedby');
    expect(document.getElementById(descId).textContent).toBe('what it does');
    fireEvent.click(trigger);
    expect(document.getElementById(trigger.getAttribute('aria-controls'))).toBeTruthy();
  });

  // lw-check-a11y: Sharing's two "From the Scriptures" rows (When I copy, When I share) were heard alike.
  it('heard names the row for a screen reader without changing what is shown', () => {
    const { container } = render(<SelectField title="Choose" label="From the Scriptures" heard="When I share, from the Scriptures" desc={null} value="a" options={OPTIONS} onChange={() => {}} />);
    const trigger = /** @type {HTMLElement} */ (container.querySelector('.settings-select-trigger'));
    expect(trigger.getAttribute('aria-label')).toBe('When I share, from the Scriptures: Alpha');
    expect(container.textContent).toContain('From the Scriptures');
  });

  it('valueLabel replaces only the value on the closed row, never the option in the sheet', () => {
    const { container } = render(<SelectField title="Choose" label="Row" desc={null} value="a" valueLabel="Alpha · later" options={OPTIONS} onChange={() => {}} />);
    const trigger = /** @type {HTMLElement} */ (container.querySelector('.settings-select-trigger'));
    expect(trigger.textContent).toContain('Alpha · later');
    expect(trigger.getAttribute('aria-label')).toBe('Row: Alpha · later');
    fireEvent.click(trigger);
    expect(screen.getAllByRole('radio')[0].textContent).toContain('Alpha');
    expect(screen.getAllByRole('radio')[0].textContent).not.toContain('later');
  });
});

describe('where a long list opens', () => {
  const seen = (/** @type {any} */ props, large = false) => {
    const into = vi.fn(), rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      return /** @type {any} */ ({ bottom: /** @type {Element} */ (this).getAttribute('role') === 'radio' ? 900 : 700 });
    });
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = into;
    document.documentElement.classList.toggle('vot-large-text', large);
    try {
      render(<SelectSheet open title="Month" value="b" options={[{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]} onChange={() => {}} onClose={() => {}} {...props} />).unmount();
      return into.mock.calls.length;
    } finally { rect.mockRestore(); Element.prototype.scrollIntoView = was; document.documentElement.classList.remove('vot-large-text'); }
  };

  it('at what is picked; with large text at its buttons over the rows, which do not stay in sight there', () => {
    expect([seen({}), seen({}, true), seen({ top: <button type="button">Edit</button> })]).toEqual([1, 1, 1]);
    expect(seen({ top: <button type="button">Edit</button> }, true)).toBe(0);
  });
});
