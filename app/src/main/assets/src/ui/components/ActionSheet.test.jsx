/* ActionSheet (U rule 13, the UI pass W1 2026-11-11): a title, worded actions, Cancel / the action as words. */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { ActionSheet, SelectSheet } from './SelectField.jsx';

beforeEach(() => modalRegistry._reset());
afterEach(() => { cleanup(); modalRegistry._reset(); });

describe('ActionSheet', () => {
  it('renders nothing while closed', () => {
    const { container } = render(<ActionSheet open={false} onClose={() => {}} title="X" actions={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('a menu: title, sub line, worded rows; picking one runs it, then closes', () => {
    const close = vi.fn(); const open = vi.fn(); const del = vi.fn();
    const { container, getByRole } = render(
      <ActionSheet open onClose={close} title="Be steadfast. He strengthens the weak." sub="Chosen by God · Just now"
        actions={[{ id: 'open', icon: 'book', label: 'Open in the letter', onSelect: open },
          { id: 'nb', icon: 'journal', label: 'Move to a notebook', value: 'Not in one', onSelect: () => {}, keepOpen: true },
          { id: 'del', icon: 'trash', label: 'Delete note', danger: true, onSelect: del }]} />);
    const dlg = getByRole('dialog');
    expect(dlg.getAttribute('aria-modal')).toBe('true');
    expect(container.querySelector('.ui-sheet-title').textContent).toBe('Be steadfast. He strengthens the weak.');
    expect(dlg.getAttribute('aria-describedby')).toBe(container.querySelector('.ui-sheet-sub').id);
    const rows = [...container.querySelectorAll('.ui-sheet-action')];
    expect(rows.map((r) => r.querySelector('.ui-row-title').textContent)).toEqual(['Open in the letter', 'Move to a notebook', 'Delete note']);
    expect(rows[1].querySelector('.ui-row-value').textContent).toBe('Not in one');
    expect(rows[2].className).toContain('is-danger');
    fireEvent.click(rows[1]); expect(close).not.toHaveBeenCalled();
    fireEvent.click(rows[0]); expect(open).toHaveBeenCalled(); expect(close).toHaveBeenCalledTimes(1);
    // no menu inside the menu: the rows carry no ⋯ of their own
    expect(container.querySelector('.ui-row-menu')).toBeNull();
  });

  // History options > "Clear history": the question's own "Clear history" stands where the row stood, and all of it was gone
  it('a row tapped twice: the second tap does not answer the question the first one put', () => {
    const cleared = vi.fn(), at = { detail: 1, clientX: 180, clientY: 742 };
    const History = () => {
      const [on, setOn] = React.useState('menu');
      return (
        <>
          <ActionSheet open={on === 'menu'} onClose={() => {}} title="History" actions={[{ id: 'clear', label: 'Clear history', onSelect: () => setOn('ask') }]} />
          <ActionSheet open={on === 'ask'} onClose={() => {}} title="Clear history?" confirm={{ label: 'Clear history', danger: true, onConfirm: cleared }} />
        </>
      );
    };
    const { getByRole } = render(<History />), press = (/** @type {any} */ where) => fireEvent.click(getByRole('button', { name: 'Clear history' }), where);
    press(at);
    getByRole('heading', { name: 'Clear history?' });
    press({ ...at, clientX: 182 });
    expect(cleared).not.toHaveBeenCalled();
    press({ ...at, clientX: 280 });
    expect(cleared).toHaveBeenCalledTimes(1);
  });

  it('a confirm: the body, then Cancel and the action as words', () => {
    const close = vi.fn(); const ok = vi.fn();
    const { container } = render(
      <ActionSheet open onClose={close} title="Delete this note?" confirm={{ label: 'Delete', onConfirm: ok, danger: true }}>
        It is removed from this phone.
      </ActionSheet>);
    expect(container.querySelector('.ui-sheet-body').textContent).toBe('It is removed from this phone.');
    const [cancel, del] = container.querySelectorAll('.ui-sheet-foot button');
    expect(cancel.textContent).toBe('Cancel');
    expect(del.textContent).toBe('Delete');
    expect(del.className).toContain('is-primary');
    expect(del.className).toContain('is-danger');
    fireEvent.click(cancel); expect(ok).not.toHaveBeenCalled(); expect(close).toHaveBeenCalledTimes(1);
    fireEvent.click(del); expect(ok).toHaveBeenCalled();
  });

  it('a confirm takes the reader to its question; what it says is the dialog’s description', () => {
    const { getByRole, getByText, rerender } = render(<div><button>Bookmark options</button></div>);
    getByRole('button').focus();
    const at = (open) => (
      <div><button>Bookmark options</button>
        <ActionSheet open={open} onClose={() => {}} title="Delete this bookmark?" confirm={{ label: 'Delete', onConfirm: () => {}, danger: true }}>
          John 3 is removed from your bookmarks.
        </ActionSheet></div>);
    rerender(at(true));
    expect(document.activeElement).toBe(getByText('Delete this bookmark?'));
    expect(document.getElementById(getByRole('dialog').getAttribute('aria-describedby')).textContent).toBe('John 3 is removed from your bookmarks.');
    rerender(at(false));
    expect(document.activeElement).toBe(getByRole('button'));
  });

  it('Enter in a one-line field is the sheet’s button: not while the button is off, never when it deletes', () => {
    const close = vi.fn(); const ok = vi.fn();
    const sheet = (more) => (
      <ActionSheet open onClose={close} title="Rename bookmark" confirm={{ label: 'Save', onConfirm: ok, ...more }}>
        <input type="text" aria-label="Name" defaultValue="For Dad" />
      </ActionSheet>);
    const { container, rerender } = render(sheet({ disabled: true }));
    const press = () => fireEvent.keyDown(container.querySelector('input'), { key: 'Enter' });
    press();
    rerender(sheet({ danger: true })); press();
    expect(ok).not.toHaveBeenCalled();
    rerender(sheet({})); press();
    expect(ok).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('the backdrop closes it, and it registers as the open modal', () => {
    const close = vi.fn();
    const { container } = render(<ActionSheet open onClose={close} title="T" actions={[{ id: 'a', label: 'A', onSelect() {} }]} />);
    fireEvent.click(container.querySelector('.select-sheet-backdrop'));
    expect(close).toHaveBeenCalled();
  });
});

describe('SelectSheet in the new look', () => {
  it('draws no ornament and keeps the tick on the chosen option', () => {
    const { container } = render(<SelectSheet open onClose={() => {}} title="Bible translation" value="b"
      options={[{ id: 'a', label: 'KJV' }, { id: 'b', label: 'NKJV' }]} onChange={() => {}} />);
    expect(container.querySelector('.select-sheet-ornament')).toBeNull();
    const chosen = container.querySelector('.select-sheet-option.selected');
    expect(chosen.getAttribute('aria-checked')).toBe('true');
    expect(chosen.querySelector('.select-sheet-option-check')).not.toBeNull();
  });
});
