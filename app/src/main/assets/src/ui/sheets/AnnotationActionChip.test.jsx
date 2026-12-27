/* AnnotationActionChip — style switcher (B2).
   ─────────────────────────────────────────────────────────────────
   The chip on a plain highlight had Remove · Color · Convert-to-note
   but no way to restyle (highlight ↔ underline ↔ squiggle). B2 adds a
   Style mode. These lock down: the Style button is on the main row, the
   mode restyles via AnnotationStore.convertGroup, the current kind shows
   active, and restyling a NOTE also updates the last-used note default
   (mirroring the NoteSheet). The chip reads bare globals, so we stub them. */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AnnotationActionChip } from './AnnotationActionChip.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { changeMarks } from '../../utils/annotation-undo.js';

// The chip's confirm mode renders the REAL ConfirmStrip (a bare global at
// runtime) so the confirm-gate test below is non-vacuous.
/** @type {any} */ (globalThis).ConfirmStrip = ConfirmStrip;

afterEach(() => {
  cleanup();
  delete window.AnnotationStore;
  delete window.NoteStore;
  delete window.NoteDefaultStore;
  delete window.HL_COLORS;
});

const chipProps = { x: 100, y: 100, hlKey: 'k', groupId: 'g1' };

function setupStores(ann, { isNote = false } = {}) {
  window.HL_COLORS = ['yellow', 'green', 'blue'];
  window.AnnotationStore = {
    get: () => [ann],
    convertGroup: vi.fn(),
    recolorGroup: vi.fn(),
    removeGroup: vi.fn(),
    getByGroup: () => [{ key: 'k', ann }],
  };
  window.NoteStore = {
    get: () => (isNote ? { groupId: ann.groupId } : null),
    remove: vi.fn(),
    update: vi.fn(),
    set: vi.fn(),
  };
  window.NoteDefaultStore = { set: vi.fn() };
}

describe('AnnotationActionChip style switcher', () => {
  // Sweep low (mw10): the three style buttons were all named "A", and the current style and colour
  // were shown only by colour.
  it('style buttons are named for their style and say which one is current', () => {
    setupStores({ id: 'g1', groupId: 'g1', kind: 'underline', color: 'yellow', text: 'hi' });
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    expect(screen.getByRole('radio', { name: 'Highlight' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('radio', { name: 'Underline' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: 'Wavy underline' }).getAttribute('aria-checked')).toBe('false');
  });

  it('colour swatches say which colour is current', () => {
    setupStores({ id: 'g1', groupId: 'g1', kind: 'highlight', color: 'green', text: 'hi' });
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    expect(screen.getByRole('radio', { name: 'green' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: 'yellow' }).getAttribute('aria-checked')).toBe('false');
  });

  it('r-mark: the sheet shows the words, the style switch and the colours at once', () => {
    setupStores({ id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'hi there' });
    const { container } = render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    expect(container.querySelector('.rd-quote').textContent).toBe('hi there');
    expect(screen.getByTitle('Highlight').textContent).toBe('Highlighter');
    expect(container.querySelectorAll('.rd-colors .sel-color-btn').length).toBe(3);
  });

  it('opens the style mode and restyles a highlight via convertGroup, then closes', () => {
    const ann = { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'hi' };
    setupStores(ann);
    const onClose = vi.fn();
    render(<AnnotationActionChip chip={chipProps} onClose={onClose} onNoteRequest={() => {}} />);
    fireEvent.click(screen.getByTitle('Wavy underline'));
    expect(window.AnnotationStore.convertGroup).toHaveBeenCalledWith('g1', 'squiggle');
    expect(onClose).toHaveBeenCalled();
  });

  it('marks the current kind active in the style switch', () => {
    setupStores({ id: 'g1', groupId: 'g1', kind: 'underline', color: 'yellow', text: 'hi' });
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    expect(screen.getByTitle('Underline').className).toContain('active');
    expect(screen.getByTitle('Highlight').className).not.toContain('active');
    expect(screen.getByTitle('Wavy underline').className).not.toContain('active');
  });

  it('restyling a NOTE updates the last-used note default (mirrors the sheet)', () => {
    const ann = { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'blue', text: 'hi' };
    setupStores(ann, { isNote: true });
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    fireEvent.click(screen.getByTitle('Underline'));
    expect(window.AnnotationStore.convertGroup).toHaveBeenCalledWith('g1', 'underline');
    expect(window.NoteDefaultStore.set).toHaveBeenCalledWith('underline', 'blue');
  });

  it('a regular highlight restyle does NOT touch the note default', () => {
    const ann = { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'hi' };
    setupStores(ann); // not a note
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    fireEvent.click(screen.getByTitle('Underline'));
    expect(window.NoteDefaultStore.set).not.toHaveBeenCalled();
  });

  // Destructive-action placement: Remove is LAST on the main row (after
  // Color/Style/Note) so a tap aimed at the common actions can't land on it.
  it('renders Remove as the LAST main-row button, on a highlight and on a note', () => {
    setupStores({ id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'hi' });
    const { container, unmount } = render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    let labels = [...container.querySelectorAll('.ann-chip-btn')].map(b => b.textContent);
    expect(labels).toEqual(['Add note', 'Copy', 'Share', 'Remove']);
    unmount();
    setupStores({ id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'hi' }, { isNote: true });
    const r2 = render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    labels = [...r2.container.querySelectorAll('.ann-chip-btn')].map(b => b.textContent);
    expect(labels).toEqual(['Copy', 'Share', 'Remove']); // no Add note on an existing note
  });

  it('Add note tapped twice: the second tap never reaches the note sheet that rises there', () => {
    setupStores({ id: 'g1', groupId: 'g1', kind: 'highlight', color: 'green', text: 'hi' });
    const onNoteRequest = vi.fn(), chosen = vi.fn(), at = { detail: 1, clientX: 60, clientY: 700 };
    render(<><AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={onNoteRequest} /><button onClick={chosen}>a color</button></>);
    fireEvent.click(screen.getByTitle('Add a note'), at);
    fireEvent.click(screen.getByText('a color'), at);
    expect(onNoteRequest).toHaveBeenCalledTimes(1);
    expect(chosen).not.toHaveBeenCalled();
  });

  it.each([['color', 'green', 200], ['style', 'Underline', 300]])('another %s tapped twice: the second tap never reaches the words under the sheet', (_what, name, clientX) => {
    setupStores({ id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'hi' });
    const onClose = vi.fn(), opened = vi.fn(), at = { detail: 1, clientX, clientY: 500 };
    render(<><AnnotationActionChip chip={chipProps} onClose={onClose} onNoteRequest={() => {}} /><p>the words</p></>);
    fireEvent.click(screen.getByRole('radio', { name }), at);
    expect(onClose).toHaveBeenCalledTimes(1);
    const words = screen.getByText('the words'), tap = ['pointerdown', 'pointerup', 'click'];
    tap.forEach((type) => words.addEventListener(type, opened));
    tap.forEach((type) => words.dispatchEvent(new MouseEvent(type, { ...at, bubbles: true, cancelable: true, detail: type === 'click' ? 1 : 0 })));
    expect(opened).not.toHaveBeenCalled();
  });

  it('Remove still confirm-gates: tapping it swaps to the ConfirmStrip, not an instant delete', () => {
    setupStores({ id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'hi' });
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    fireEvent.click(screen.getByTitle('Remove'));
    expect(window.AnnotationStore.removeGroup).not.toHaveBeenCalled();
    expect(screen.getByText('Cancel')).toBeTruthy();
    expect(screen.getByText('Yes, remove')).toBeTruthy();
  });

  it('Remove tapped twice: the second tap does not answer "Yes, remove", which rises where Remove stood', () => {
    setupStores({ id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'hi' });
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    fireEvent.click(screen.getByTitle('Remove'), { detail: 1, clientX: 330, clientY: 720 });
    fireEvent.click(screen.getByText('Yes, remove'), { detail: 1, clientX: 332, clientY: 721 });
    expect(window.AnnotationStore.removeGroup).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Yes, remove'), { detail: 1, clientX: 290, clientY: 760 });
    expect(window.AnnotationStore.removeGroup).toHaveBeenCalledTimes(1);
  });

  // RC.11 (UX sweep 2026-10-22): removing a mark that sits over an older one brings the older one back.
  it('the confirm says when an older mark under it shows again', () => {
    const green = { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'green', text: 'draw short, Timothy', start: 0, end: 19, created: 2 };
    const yellow = { id: 'y1', groupId: 'y1', kind: 'highlight', color: 'yellow', text: 'Timothy', start: 12, end: 19, created: 1 };
    setupStores(green);
    window.AnnotationStore.get = () => [yellow, green];
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    fireEvent.click(screen.getByTitle('Remove'));
    expect(screen.getByText('Remove this highlight? The yellow under it shows again.')).toBeTruthy();
  });

  it('nothing under it: the plain question', () => {
    setupStores({ id: 'g1', groupId: 'g1', kind: 'highlight', color: 'green', text: 'hi', start: 0, end: 2, created: 2 });
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    fireEvent.click(screen.getByTitle('Remove'));
    expect(screen.getByText('Remove this highlight?')).toBeTruthy();
  });
});

// FIXC (REVIEW-readers 2): the chip called the app's showToast with a bare string, which it drops with a warning,
// so a tapped mark's Copy never said "Copied" and a failed copy or share said nothing.
describe('AnnotationActionChip: Undo after another color or style', () => {
  it.each([['blue', 'Color changed'], ['Underline', 'Style changed']])('%s: "%s · Undo", and the mark is as it was, with its note', (name, said) => {
    const ann = { id: 'a1', groupId: 'g1', kind: 'highlight', color: 'green', text: 'hi' }, note = { groupId: 'g1', color: 'green' };
    setupStores(ann, { isNote: true });
    Object.assign(window.AnnotationStore, {
      all: () => ({ k: [ann] }),
      recolorGroup: (_g, color) => { ann.color = color; },
      convertGroup: (_g, kind) => { ann.kind = kind; },
      update: (_k, _id, patch) => Object.assign(ann, patch),
    });
    Object.assign(window.NoteStore, { get: () => note, update: (_g, patch) => Object.assign(note, patch) });
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    fireEvent.click(screen.getByRole('radio', { name }));
    expect([ann.kind, ann.color]).not.toEqual(['highlight', 'green']);
    const toast = /** @type {HTMLElement} */ (document.getElementById('vot-toast-mark-added'));
    expect(toast.textContent).toContain(said);
    fireEvent.click(/** @type {HTMLElement} */ (toast.querySelector('.vot-undo-btn')));
    expect([ann.kind, ann.color, note.color]).toEqual(['highlight', 'green', 'green']);
  });
});

describe('AnnotationActionChip: Copy and Share say how it went', () => {
  afterEach(() => { delete /** @type {any} */ (globalThis).showToast; delete /** @type {any} */ (navigator).clipboard; delete /** @type {any} */ (navigator).share; });

  /** @param {string} label @param {{ clipboard?: any, share?: any }} [o] */
  async function tap(label, { clipboard, share } = {}) {
    setupStores({ id: 'a1', groupId: 'g1', kind: 'highlight', color: 'yellow', start: 0, end: 5, text: 'Jesus wept' });
    const show = vi.fn();
    /** @type {any} */ (globalThis).showToast = show;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
    if (share) Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: label }));
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    return show;
  }

  it('Copy that worked: a "Copied" toast, as an options object the toast shows', async () => {
    const show = await tap('Copy', { clipboard: { writeText: vi.fn(() => Promise.resolve()) } });
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ id: expect.any(String), text: 'Copied' }));
  });

  it('Copy refused: "Couldn’t copy"', async () => {
    const show = await tap('Copy', { clipboard: { writeText: vi.fn(() => Promise.reject(new Error('denied'))) } });
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ id: expect.any(String), text: 'Couldn’t copy' }));
  });

  it('Share with no share sheet copies instead and says "Copied"', async () => {
    const show = await tap('Share', { clipboard: { writeText: vi.fn(() => Promise.resolve()) } });
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ id: expect.any(String), text: 'Copied' }));
  });
});

describe('Add note on a mark just made', () => {
  it('"Highlighted · Undo" goes: its Undo would take the words from under the note', () => {
    const ann = { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'hi' };
    setupStores(ann);
    window.AnnotationStore.all = () => [];
    changeMarks(['k'], 'Highlighted', () => 'g1');
    const shown = () => document.getElementById('vot-toast-mark-added').classList.contains('show');
    expect(shown()).toBe(true);
    render(<AnnotationActionChip chip={chipProps} onClose={() => {}} onNoteRequest={() => {}} />);
    fireEvent.click(screen.getByText('Add note'));
    expect(shown()).toBe(false);
  });
});
