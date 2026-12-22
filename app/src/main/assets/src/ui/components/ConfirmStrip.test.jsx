/* ConfirmStrip tests.
   ────────────────────
   The component is mechanical (no state, no effects, no store reads), so
   the test surface is small. What we DO want to lock down:

     A) The default yesLabel is exactly "Yes, delete". Every passthrough
        caller in Bucket A relies on the default being right; a typo
        here ("Yes delete" / "yes, delete") would silently regress 8+
        sites at once.

     B) Cancel and Confirm fire independently. The two buttons share the
        same parent .ui-confirm and the same .ui-btn.is-small
        base classes — a careless onClick swap during refactor would route
        the wrong handler to the wrong button without any visual cue.

     C) The wrapping div carries the .ui-confirm class (the kit's one
        confirm, app.css) and forwards className + style
        (so site-specific overrides like padding: 14px 12px on the
        BookmarkRowActionSheet, or bkm-create-edit-confirm on the edit
        sheet, keep working).
*/

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ConfirmStrip } from './ConfirmStrip.jsx';

// vitest-config doesn't set globals: true, so @testing-library/react's auto-
// cleanup doesn't engage. Without this, every test's DOM leaks into the next
// and getByText('Yes, delete') hits N matches across the accumulated rendered
// trees.
afterEach(cleanup);

describe('ConfirmStrip', () => {
  it('renders the question text', () => {
    render(<ConfirmStrip question="Delete this bookmark?" onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByText('Delete this bookmark?')).toBeTruthy();
  });

  it('renders default "Yes, delete" when yesLabel omitted', () => {
    render(<ConfirmStrip question="Q?" onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByText('Yes, delete')).toBeTruthy();
  });

  it('renders custom yesLabel when provided', () => {
    render(<ConfirmStrip question="Q?" yesLabel="Yes, remove" onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByText('Yes, remove')).toBeTruthy();
    expect(screen.queryByText('Yes, delete')).toBeNull();
  });

  it('fires onCancel when Cancel tapped', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmStrip question="Q?" onCancel={onCancel} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('fires onConfirm when Yes tapped', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmStrip question="Q?" onCancel={onCancel} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText('Yes, delete'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  /* 2026-12-22, heard: focus came to a bare "Cancel", and after the answer to nothing at all (<body>). */
  function Row({ label = 'Delete', onGone = () => {} }) {
    const [asking, setAsking] = React.useState(false);
    return asking
      ? <ConfirmStrip question="Delete this link?" lines={['Both ends lose it.']} onCancel={() => setAsking(false)} onConfirm={onGone} />
      : <button type="button" onClick={() => setAsking(true)}>{label}</button>;
  }

  it('the question is said with the button focus comes to, and Cancel gives focus back to the button that asked', async () => {
    render(<div><button type="button">Before</button><Row /></div>);
    screen.getByText('Delete').focus();
    fireEvent.click(screen.getByText('Delete'));
    const cancel = screen.getByText('Cancel');
    expect(document.activeElement).toBe(cancel);
    expect(document.getElementById(cancel.getAttribute('aria-describedby')).textContent).toBe('Delete this link?Both ends lose it.');
    fireEvent.click(cancel);
    await Promise.resolve();
    expect(document.activeElement).toBe(screen.getByText('Delete'));
  });

  it('the row went with the answer: focus is on the row that took its place', async () => {
    function List() {
      const [rows, setRows] = React.useState(['One', 'Two', 'Three']);
      return <ul>{rows.map((r) => <li key={r}><Row label={r} onGone={() => setRows(rows.filter((x) => x !== r))} /></li>)}</ul>;
    }
    render(<List />);
    fireEvent.click(screen.getByText('Two'));
    screen.getByText('Yes, delete').focus();
    fireEvent.click(screen.getByText('Yes, delete'));
    await Promise.resolve();
    expect(document.activeElement).toBe(screen.getByText('Three'));
  });

  it('accepts a ReactNode for question', () => {
    render(
      <ConfirmStrip
        question={<>Delete <strong>My Notebook</strong>?</>}
        onCancel={() => {}}
        onConfirm={() => {}}
      />
    );
    expect(screen.getByText('My Notebook')).toBeTruthy();
  });

  it('applies the .ui-confirm base class on the wrapping div', () => {
    const { container } = render(
      <ConfirmStrip question="Q?" onCancel={() => {}} onConfirm={() => {}} />
    );
    const root = /** @type {HTMLElement} */ (container.firstChild);
    expect(root.className).toBe('ui-confirm');
  });

  it('appends extra className when provided', () => {
    const { container } = render(
      <ConfirmStrip question="Q?" className="my-extra" onCancel={() => {}} onConfirm={() => {}} />
    );
    const root = /** @type {HTMLElement} */ (container.firstChild);
    expect(root.className).toBe('ui-confirm my-extra');
  });

  it('passes through inline style', () => {
    const { container } = render(
      <ConfirmStrip question="Q?" style={{ padding: '14px 12px' }} onCancel={() => {}} onConfirm={() => {}} />
    );
    const root = /** @type {HTMLElement} */ (container.firstChild);
    expect(root.style.padding).toBe('14px 12px');
  });

  it('renders Cancel and Yes as <button> elements (keyboard + a11y)', () => {
    const { container } = render(
      <ConfirmStrip question="Q?" onCancel={() => {}} onConfirm={() => {}} />
    );
    const buttons = container.querySelectorAll('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0].textContent).toBe('Cancel');
    expect(buttons[1].textContent).toBe('Yes, delete');
  });
});

/* n185: opening the strip moves focus to Cancel, the safe answer, so a keyboard or screen-reader user
   lands on the question instead of on a button that has just disappeared. */
describe('ConfirmStrip focus (n185)', () => {
  it('focuses Cancel when it opens', () => {
    render(<ConfirmStrip question="Delete?" onCancel={() => {}} onConfirm={() => {}} />);
    expect(document.activeElement).toBe(screen.getByText('Cancel'));
  });
});

/* The kit's one confirm: the Downloads boxes (Cancel downloads, the Download ask, Remove all songs from this phone) use it as a card
   with lines. */
describe('ConfirmStrip as the one confirm', () => {
  it('draws Cancel as a text button and the act as danger, or primary for a go', () => {
    const { container, rerender } = render(<ConfirmStrip question="Q?" onCancel={() => {}} onConfirm={() => {}} />);
    const [cancel, yes] = Array.from(container.querySelectorAll('button'));
    expect(cancel.className).toBe('ui-btn is-small is-outline ui-confirm-cancel');
    expect(yes.className).toBe('ui-btn is-small ui-confirm-yes is-danger');
    rerender(<ConfirmStrip question="Q?" act="go" onCancel={() => {}} onConfirm={() => {}} />);
    expect(container.querySelectorAll('button')[1].className).toBe('ui-btn is-small ui-confirm-yes is-primary');
  });

  it('card, label, lines (a warn line marked), cancelLabel and disabled', () => {
    const onConfirm = vi.fn();
    render(<ConfirmStrip card label="Download Volume Two" question="Download Volume Two?" act="go" disabled
      lines={['12 recordings · 80 MB', null, { text: 'Not enough room: free some space on the phone first.', warn: true }]}
      cancelLabel="Keep downloading" yesLabel="Download 80 MB" onCancel={() => {}} onConfirm={onConfirm} />);
    const group = screen.getByRole('group', { name: 'Download Volume Two' });
    expect(group.className).toBe('ui-confirm is-card');
    const lines = Array.from(group.querySelectorAll('.ui-confirm-line'));
    expect(lines.map((l) => l.textContent)).toEqual(['12 recordings · 80 MB', 'Not enough room: free some space on the phone first.']);
    expect(lines.map((l) => l.className)).toEqual(['ui-confirm-line', 'ui-confirm-line is-warn']);
    expect(screen.getByRole('button', { name: 'Keep downloading' })).toBeTruthy();
    const go = /** @type {HTMLButtonElement} */ (screen.getByRole('button', { name: 'Download 80 MB' }));
    expect(go.disabled).toBe(true);
  });

  it('no label: no group role', () => {
    const { container } = render(<ConfirmStrip question="Q?" onCancel={() => {}} onConfirm={() => {}} />);
    expect(/** @type {HTMLElement} */ (container.firstChild).getAttribute('role')).toBeNull();
  });

  it('answers Back while it stands', () => {
    const reg = /** @type {any} */ (globalThis).modalRegistry;
    const before = reg.openIds().length;
    const a = render(<ConfirmStrip question="Q?" onCancel={() => {}} onConfirm={() => {}} />);
    expect(reg.openIds().length).toBe(before + 1);
    a.unmount();
    expect(reg.openIds().length).toBe(before);
  });

  it('the button that asked still stands beside it (Cancel all): it has focus again after the answer', async () => {
    function Strip() {
      const [asking, setAsking] = React.useState(false);
      return <div><button type="button">Pause</button><button type="button" onClick={() => setAsking(true)}>Cancel all</button>
        {asking ? <ConfirmStrip card question="Cancel all 3 downloads?" cancelLabel="Keep downloading" onCancel={() => setAsking(false)} onConfirm={() => {}} /> : null}</div>;
    }
    render(<Strip />);
    screen.getByText('Cancel all').focus();
    fireEvent.click(screen.getByText('Cancel all'));
    expect(document.activeElement).toBe(screen.getByText('Keep downloading'));
    fireEvent.click(screen.getByText('Keep downloading'));
    await Promise.resolve();
    expect(document.activeElement).toBe(screen.getByText('Cancel all'));
  });
});
