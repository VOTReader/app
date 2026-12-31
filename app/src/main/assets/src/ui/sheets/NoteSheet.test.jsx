/* NoteSheet — empty-note primary action + honest-Save close semantics.
   ─────────────────────────────────────────────────────────────────
   Part 1 (empty-note action): a note with no body used to show a passive
   hint that made the most common action a two-step discovery. Read mode
   now renders a real "Add note text" button that jumps straight into edit
   mode.

   Part 2 (honest Save, 2026-07-12, owner-reported): every dismissal of an
   edit-mode sheet must behave like Cancel — a fresh never-saved note is
   DISCARDED (not stranded in the store, which made the Save button look
   cosmetic), typed-but-unsaved text is gated behind a discard ConfirmStrip,
   and discarding a note that was attached to a PRE-EXISTING mark removes
   only the note record, never the user's original highlight. The Escape /
   Android-back dispatcher path is pinned via the REAL modalRegistry (the
   sheet registers its own entry now).

   NoteSheet reads bare globals, so we stub them; ConfirmStrip is the REAL
   component (vitest.setup.js supplies useModalRegistry/modalRegistry). */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { NoteSheet } from './NoteSheet.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { _resetToasts } from '../../utils/toast.js';

/** @type {any} */ (globalThis).ConfirmStrip = ConfirmStrip;

function setupStores({ body = '' } = {}) {
  window.HL_COLORS = ['yellow', 'green', 'blue'];
  window.NoteStore = {
    subscribe: () => () => {},
    getVersion: () => 1,
    get: () => ({ groupId: 'g1', color: 'yellow', body, fullText: 'anchor', keys: ['k'], notebookIds: [], created: 1, updated: 2 }),
    update: vi.fn(),
    remove: vi.fn(),
    whenSaved: () => Promise.resolve(true),
  };
  window.AnnotationStore = {
    subscribe: () => () => {},
    getVersion: () => 1,
    get: () => [],
    getByGroup: () => [{ key: 'k', ann: { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'anchor' } }],
    removeGroup: vi.fn(),
    recolorGroup: vi.fn(),
    convertGroup: vi.fn(),
  };
  window.NotebookStore = { get: () => null };
  window.NoteDefaultStore = { set: vi.fn(), get: () => ({ style: 'highlight', color: 'blank' }) };
  window.relativeDate = () => '1w ago';
}

beforeEach(() => {
  _resetToasts();
  modalRegistry._reset();
  localStorage.clear();   // dl4: a sheet unmounted mid-edit leaves a note draft (utils/note-draft.js)
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  modalRegistry._reset();
  delete window.HL_COLORS;
  delete window.NoteStore;
  delete window.AnnotationStore;
  delete window.NotebookStore;
  delete window.NoteDefaultStore;
  delete window.relativeDate;
});

describe('NoteSheet while reading', () => {
  // 2026-12-27: the focus was on the note's sign, which goes with the note: it went on to "Previous chapter", and the Space
  // that was to read on left the chapter.
  it('the note is deleted: the focus goes to its verse; closed with the note still there, to where it was', () => {
    document.body.insertAdjacentHTML('beforeend', '<div class="screen-layout"><h1>John 3</h1><p><span class="verse" id="v-16"><span data-hl-key="k">For God <button id="sign"></button></span></span></p><button>Previous chapter</button></div>');
    const page = document.querySelector('.screen-layout'), sign = document.getElementById('sign');
    setupStores({ body: 'Mine' });
    sign.focus();
    const first = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    first.unmount();
    expect(document.activeElement).toBe(sign);
    const second = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    window.NoteStore.get = () => null;
    sign.remove();
    second.unmount();
    expect(document.activeElement).toBe(document.getElementById('v-16'));
    page.remove();
  });

  // 2026-12-27: from the list the page comes with the focus on its title, and the sheet over it: closed, the next Tab threw
  // the page to its top.
  it('opened from the list and closed: the focus goes to the note’s verse, not to the title at the top', () => {
    document.body.insertAdjacentHTML('beforeend', '<div class="screen-layout"><h1 tabindex="-1">John 3</h1><p><span class="verse" id="v-16"><span data-hl-key="k">For God</span></span></p></div>');
    const page = document.querySelector('.screen-layout');
    setupStores({ body: 'Mine' });
    page.querySelector('h1').focus();
    render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />).unmount();
    expect(document.activeElement.id).toBe('v-16');
    page.remove();
  });

  it('opened to be edited from a row’s menu and closed: the focus is on that row again', () => {
    document.body.insertAdjacentHTML('beforeend', '<div class="screen-layout"><h1>Notes</h1><button id="more">Note options</button></div>');
    const page = document.querySelector('.screen-layout'), more = document.getElementById('more');
    setupStores({ body: 'Mine' });
    more.focus();
    const sheet = render(<NoteSheet groupId="g1" startInEditMode={true} onClose={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
    sheet.unmount();
    expect(document.activeElement).toBe(more);
    page.remove();
  });

  // 2026-12-27: the button pressed goes with what it did, and the focus fell on the page behind the open sheet: a voice
  // read from the top there and never said the question.
  it('after Save, after Delete is pressed and after its question, the focus is still in the sheet', () => {
    setupStores({ body: 'Mine' });
    render(<NoteSheet groupId="g1" startInEditMode={true} onClose={() => {}} />);
    const press = (/** @type {string} */ name) => { const b = screen.getByRole('button', { name }); b.focus(); fireEvent.click(b); };
    press('Save');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Note' }));
    press('Delete');
    expect(document.activeElement).toBe(screen.getByText('Delete this note?'));
    press('Cancel');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Note' }));
    press('Edit');
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
  });

  it('a place written in the note opens, with the note’s page to come back to', () => {
    setupStores({ body: 'Compare with Isa. 40:31.' });
    window._bookmarkSourceLabel = () => 'The Wide Path';
    const onClose = vi.fn(), onNavigate = vi.fn();
    render(<NoteSheet groupId="g1" startInEditMode={false} onClose={onClose} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByText('Isa. 40:31'));
    expect(onClose).toHaveBeenCalled();
    expect(onNavigate).toHaveBeenCalledWith({ type: 'bible', bookId: 'isaiah', chapter: 40, verse: 31 }, { sourceLetterTitle: 'The Wide Path' });
    delete window._bookmarkSourceLabel;
  });
});

describe('NoteSheet while writing', () => {
  it('is titled with the place; a voice still hears whether the note is new', () => {
    const about = (/** @type {string[]} */ ...keys) => { const note = window.NoteStore.get(); window.NoteStore.get = () => ({ ...note, keys }); };
    setupStores();
    about('bible:john:3:16', 'bible:john:3:17');
    render(<NoteSheet groupId="g1" startInEditMode onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'New note, John 3:16-17' })).toBeTruthy();
    expect(/** @type {HTMLElement} */ (document.getElementById('note-sheet-title')).textContent, 'drawn: the place alone').toBe('John 3:16-17');
    cleanup();
    setupStores({ body: 'Saved note' });
    about('bible:john:3:16');
    render(<NoteSheet groupId="g1" startInEditMode onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'Edit note, John 3:16' })).toBeTruthy();
  });
  it('the words it is about stand at the head of what scrolls, right before his own (app.css holds them there)', () => {
    setupStores();
    const { container } = render(<NoteSheet groupId="g1" startInEditMode onClose={() => {}} />);
    expect(container.querySelector('.rd-note-middle > .rd-quote:first-child + .note-sheet-grow')).not.toBeNull();
  });
  it('the box is as tall as its words, and Save stands outside what scrolls', () => {
    setupStores({ body: 'Saved note' });
    const { container } = render(<NoteSheet groupId="g1" startInEditMode onClose={() => {}} />);
    const box = /** @type {HTMLElement} */ (container.querySelector('.note-sheet-grow'));
    fireEvent.change(screen.getByLabelText('Note text'), { target: { value: 'One line\nand another' } });
    expect(box.getAttribute('data-rep')).toBe('One line\nand another');
    const middle = /** @type {HTMLElement} */ (container.querySelector('.rd-note-middle'));
    expect(middle.contains(box)).toBe(true);
    expect(middle.contains(screen.getByRole('button', { name: 'Save' }))).toBe(false);
  });
  it('a line added at the end is brought up whole, also once the sheet is as tall as it gets', () => {
    setupStores({ body: 'Saved note' });
    /** @type {{ cb: () => void, seen: Element[] }[]} */ const made = [];
    vi.stubGlobal('ResizeObserver', class { constructor(cb) { this.seen = []; this.cb = cb; made.push(this); } observe(el) { this.seen.push(el); } unobserve() {} disconnect() {} });
    try {
      const { container } = render(<NoteSheet groupId="g1" startInEditMode onClose={() => {}} />);
      const ta = screen.getByLabelText('Note text');
      const middle = /** @type {HTMLElement} */ (container.querySelector('.rd-note-middle'));
      const ro = made.find((o) => o.seen.includes(ta));
      expect(ro && ro.seen).toEqual([middle, ta]);
      ta.getBoundingClientRect = () => /** @type {any} */ ({ bottom: 300 });
      middle.getBoundingClientRect = () => /** @type {any} */ ({ bottom: 270 });
      ro.cb();
      expect(middle.scrollTop).toBe(34);
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('NoteSheet empty-note action', () => {
  it('is exposed as a labelled modal dialog', () => {
    setupStores({ body: 'Saved note' });
    render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: 'Note' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
  });

  it('the colour dot is drawn inside a button a finger can hit (#10)', () => {
    setupStores({ body: 'Saved note' });
    render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    const btn = screen.getByRole('button', { name: 'Change note color' });
    expect(btn.className).toBe('note-sheet-color-hit');
    expect(btn.querySelector('.note-sheet-color-dot').getAttribute('data-color')).toBe('yellow');
  });

  it('read mode on an EMPTY note renders the "Add note text" button', () => {
    setupStores({ body: '' });
    render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    expect(screen.getByText('Write a note')).toBeTruthy();
  });

  it('tapping the button enters edit mode (textarea appears, button gone)', () => {
    setupStores({ body: '' });
    const { container } = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    fireEvent.click(screen.getByText('Write a note'));
    expect(container.querySelector('.note-sheet-textarea')).toBeTruthy();
    expect(container.querySelector('.note-sheet-empty-btn')).toBeNull();
  });

  it("the note box says the note is optional (Corbin 11-26: 'Text should also say optional')", () => {
    setupStores({ body: '' });
    const { container } = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    fireEvent.click(screen.getByText('Write a note'));
    expect(container.querySelector('.note-sheet-textarea').getAttribute('placeholder')).toBe('Write your note (optional)');
  });

  it('read mode on a note WITH a body renders the body, not the button', () => {
    setupStores({ body: 'my reflection' });
    const { container } = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    expect(screen.getByText('my reflection')).toBeTruthy();
    expect(container.querySelector('.note-sheet-empty-btn')).toBeNull();
  });
});

describe('NoteSheet honest-Save close semantics (2026-07-12)', () => {
  it('backdrop close on a FRESH untyped note (freshGroup) discards the whole group — nothing lingers', () => {
    setupStores({ body: '' });
    const onClose = vi.fn();
    const { container } = render(
      <NoteSheet groupId="g1" startInEditMode={true} freshGroup={true} onClose={onClose} />
    );
    fireEvent.click(container.querySelector('.note-sheet-overlay'));
    expect(window.AnnotationStore.removeGroup).toHaveBeenCalledWith('g1');
    expect(window.NoteStore.remove).toHaveBeenCalledWith('g1');
    expect(window.NoteStore.update).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('discarding a fresh note ATTACHED to a pre-existing mark removes only the note record — the mark survives', () => {
    setupStores({ body: '' });
    const onClose = vi.fn();
    const { container } = render(
      <NoteSheet groupId="g1" startInEditMode={true} freshGroup={false} onClose={onClose} />
    );
    fireEvent.click(container.querySelector('.note-sheet-overlay'));
    expect(window.AnnotationStore.removeGroup).not.toHaveBeenCalled();
    expect(window.NoteStore.remove).toHaveBeenCalledWith('g1');
    expect(onClose).toHaveBeenCalled();
  });

  it('typed-but-unsaved text gates the dismissal behind a discard ConfirmStrip; confirming discards', () => {
    setupStores({ body: '' });
    const onClose = vi.fn();
    const { container } = render(
      <NoteSheet groupId="g1" startInEditMode={true} freshGroup={true} onClose={onClose} />
    );
    fireEvent.change(container.querySelector('.note-sheet-textarea'), { target: { value: 'half a thought' } });
    fireEvent.click(container.querySelector('.note-sheet-overlay'));
    // Nothing destroyed or closed yet — the confirm gate is up instead.
    expect(onClose).not.toHaveBeenCalled();
    expect(window.NoteStore.remove).not.toHaveBeenCalled();
    const confirm = container.querySelector('.note-sheet-discard-confirm');
    expect(confirm).toBeTruthy();
    expect(confirm.textContent).toContain('Discard this note?');
    fireEvent.click(screen.getByText('Yes, discard'));
    expect(window.AnnotationStore.removeGroup).toHaveBeenCalledWith('g1');
    expect(window.NoteStore.remove).toHaveBeenCalledWith('g1');
    expect(onClose).toHaveBeenCalled();
  });

  it('its bar closes it, and asks first where words would go', () => {
    setupStores({ body: '' });
    const onClose = vi.fn();
    const { container } = render(
      <NoteSheet groupId="g1" startInEditMode={true} freshGroup={true} onClose={onClose} />
    );
    const bar = container.querySelector('.sheet-grab');
    fireEvent.change(container.querySelector('.note-sheet-textarea'), { target: { value: 'half a thought' } });
    fireEvent.click(bar);
    expect(onClose).not.toHaveBeenCalled();
    expect(container.querySelector('.note-sheet-discard-confirm')).toBeTruthy();
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.change(container.querySelector('.note-sheet-textarea'), { target: { value: '' } });
    fireEvent.click(bar);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the confirm gate can be cancelled — editing resumes with the text intact', () => {
    setupStores({ body: '' });
    const onClose = vi.fn();
    const { container } = render(
      <NoteSheet groupId="g1" startInEditMode={true} freshGroup={true} onClose={onClose} />
    );
    fireEvent.change(container.querySelector('.note-sheet-textarea'), { target: { value: 'keep me' } });
    fireEvent.click(container.querySelector('.note-sheet-overlay'));
    fireEvent.click(screen.getByText('Cancel'));
    expect(container.querySelector('.note-sheet-discard-confirm')).toBeNull();
    expect(/** @type {HTMLTextAreaElement} */ (container.querySelector('.note-sheet-textarea')).value).toBe('keep me');
    expect(window.NoteStore.remove).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Save commits the typed body — the ONLY path that persists it', async () => {
    setupStores({ body: '' });
    const onClose = vi.fn();
    const { container } = render(
      <NoteSheet groupId="g1" startInEditMode={true} freshGroup={true} onClose={onClose} />
    );
    fireEvent.change(container.querySelector('.note-sheet-textarea'), { target: { value: 'a finished thought' } });
    fireEvent.click(screen.getByText('Save'));
    expect(window.NoteStore.update).toHaveBeenCalledWith('g1', { body: 'a finished thought' });
    expect(window.AnnotationStore.removeGroup).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    // the sheet is gone and a small sign is all the text shows: the app says it is kept, and where, once it is
    expect(document.getElementById('vot-toast-note-saved')).toBeNull();
    await act(async () => {});
    expect(document.getElementById('vot-toast-note-saved').textContent).toBe('Note saved. In Yours, under Notes.');
  });

  // "Note saved" stood beside "Your last change wasn't saved" (Rook and Patch, 2026-12-26).
  it('a note that could not be written is not said to be saved', async () => {
    setupStores({ body: '' });
    window.NoteStore.whenSaved = () => Promise.resolve(false);
    const { container } = render(<NoteSheet groupId="g1" startInEditMode={true} freshGroup={true} onClose={vi.fn()} />);
    fireEvent.change(container.querySelector('.note-sheet-textarea'), { target: { value: 'a finished thought' } });
    fireEvent.click(screen.getByText('Save'));
    await act(async () => {});
    expect(document.getElementById('vot-toast-note-saved')).toBeNull();
  });

  it('the Escape/Android-back dispatcher routes through the SAME cancel semantics (registry-owned dismissal)', () => {
    setupStores({ body: '' });
    const onClose = vi.fn();
    render(<NoteSheet groupId="g1" startInEditMode={true} freshGroup={true} onClose={onClose} />);
    // The sheet registers its own modal entry now; the dispatcher's dismiss
    // must discard the fresh group exactly like the backdrop does — a bare
    // "null the target" here was the stranded-note bug.
    expect(modalRegistry.openIds()).toContain('note-sheet');
    act(() => { modalRegistry.peek().dismiss(); });
    expect(window.AnnotationStore.removeGroup).toHaveBeenCalledWith('g1');
    expect(window.NoteStore.remove).toHaveBeenCalledWith('g1');
    expect(onClose).toHaveBeenCalled();
  });

  // s29.2 (n90): saving an edit of an existing note goes back to reading it, not out of the sheet.
  it('Save on an EXISTING note returns to read mode instead of closing', () => {
    setupStores({ body: 'original words' });
    const onClose = vi.fn();
    const { container } = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={onClose} />);
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.change(container.querySelector('.note-sheet-textarea'), { target: { value: 'changed words' } });
    fireEvent.click(screen.getByText('Save'));
    expect(window.NoteStore.update).toHaveBeenCalledWith('g1', { body: 'changed words' });
    expect(onClose).not.toHaveBeenCalled();
    expect(container.querySelector('.note-sheet-textarea')).toBeNull();
    expect(document.getElementById('vot-toast-note-saved')).toBeNull();   // it is still on screen: nothing to say
  });

  it('Cancel on an EXISTING note with edits gates, then reverts to read mode without writing', () => {
    setupStores({ body: 'original words' });
    const onClose = vi.fn();
    const { container } = render(
      <NoteSheet groupId="g1" startInEditMode={false} onClose={onClose} />
    );
    // Enter edit via ⋯ → Edit note
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.change(container.querySelector('.note-sheet-textarea'), { target: { value: 'changed words' } });
    fireEvent.click(screen.getByText('Cancel'));
    const confirm = container.querySelector('.note-sheet-discard-confirm');
    expect(confirm).toBeTruthy();
    expect(confirm.textContent).toContain('Discard changes?');
    fireEvent.click(screen.getByText('Yes, discard'));
    // Back in read mode, nothing persisted, nothing removed, sheet still open.
    expect(container.querySelector('.note-sheet-textarea')).toBeNull();
    expect(screen.getByText('original words')).toBeTruthy();
    expect(window.NoteStore.update).not.toHaveBeenCalled();
    expect(window.NoteStore.remove).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

/* A15 — the note's Share reports its outcome instead of swallowing it. */
describe('NoteSheet Share outcome (A15)', () => {
  /** @type {PropertyDescriptor | undefined} */ let origClipboard;
  /** @type {PropertyDescriptor | undefined} */ let origShare;
  beforeEach(() => {
    origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    origShare = Object.getOwnPropertyDescriptor(navigator, 'share');
    /** @type {any} */ (globalThis).showToast = vi.fn();
  });
  afterEach(() => {
    delete /** @type {any} */ (globalThis).showToast;
    if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
    else delete /** @type {any} */ (navigator).clipboard;
    if (origShare) Object.defineProperty(navigator, 'share', origShare);
    else delete /** @type {any} */ (navigator).share;
  });
  /** @param {string} prop @param {any} value */
  function setNav(prop, value) {
    Object.defineProperty(navigator, prop, { value, writable: true, configurable: true });
  }
  async function shareFromMenu() {
    setupStores({ body: 'Saved note' });
    render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
        fireEvent.click(screen.getByText('Share'));
    await act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
  }

  it('a refused share AND a refused copy tell the reader, instead of doing nothing', async () => {
    setNav('share', undefined);
    setNav('clipboard', { writeText: () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' })) });
    await shareFromMenu();
    const calls = /** @type {any} */ (globalThis).showToast.mock.calls;
    expect(calls.length).toBe(1);
    expect(calls[0][0].text).toMatch(/Couldn.t share or copy/);
  });

  it('no share sheet: copies instead and says to paste it', async () => {
    setNav('share', undefined);
    setNav('clipboard', { writeText: () => Promise.resolve() });
    await shareFromMenu();
    const calls = /** @type {any} */ (globalThis).showToast.mock.calls;
    expect(calls.length).toBe(1);
    expect(calls[0][0].text).toMatch(/Copied instead/);
  });

  /* n6-08 (sweep 2): the note shared its words with no reference or link;
     the selection Share got both in A8. The link names the passage, never the note. */
  it('(n6-08) a shared note carries its passage reference and a link to it; journal writing does not travel as a link', async () => {
    const sent = /** @type {any[]} */ ([]);
    setNav('share', (d) => { sent.push(d); return Promise.resolve(); });
    for (const key of ['bible:john:3:16', 'journal:abc:0']) {
      setupStores({ body: 'Saved note' });
      window.AnnotationStore.getByGroup = () => [{ key, ann: { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'anchor' } }];
      const { unmount } = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
            fireEvent.click(screen.getByText('Share'));
      await act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
      unmount();
    }
    expect(sent.length).toBe(2);
    // U07.2: quoted and cited, the note marked as the reader's own, so it can't read as Scripture.
    // 2026-11-11: the link stands in for the reference ("Append only the link itself").
    // SHARE1 (2026-11-12): quoted as every share is (ASCII), then My note, then Settings' Scripture choice (the reference and its link).
    expect(sent[0].text).toBe('"anchor"\n\nMy note: Saved note\n\nJohn 3:16\nhttps://votreader.github.io/app/john-3?p=bible:john:3:16');
    expect(sent[1].text).toBe('anchor\n\nSaved note');
  });

  /* A note on a letter sends the app's link (Corbin 2026-12-29, "'share' should point more to the app"), as the
     selection's Share does, or the letter's page on the website where he set that. */
  it('a note on a letter shares the app link by default, the website\'s where he chose it', async () => {
    const g = /** @type {any} */ (globalThis);
    const sent = /** @type {any[]} */ ([]);
    setNav('share', (d) => { sent.push(d); return Promise.resolve(); });
    g.findEntryContext = () => ({ kind: 'letter', screen: 'vot-letter', collection: 'Volume Two', title: 'The Wide Path' });
    try {
      for (const settings of [{ shareLink: 'site', linkHighlight: false }, {}]) {
        g.StateStore = { get: () => ({ settings }) };
        setupStores({ body: 'Saved note' });
        window.AnnotationStore.getByGroup = () => [{ key: 'letter:the-wide-path:1', ann: { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'anchor' } }];
        const { unmount } = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
                fireEvent.click(screen.getByText('Share'));
        await act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
        unmount();
      }
    } finally { delete g.findEntryContext; delete g.StateStore; }
    expect(sent.length).toBe(2);
    expect(sent[0].text.endsWith('\n\nhttps://www.thevolumesoftruth.com/The_Wide_Path')).toBe(true);
    expect(sent[1].text.endsWith('\n\nhttps://votreader.github.io/app/the-wide-path?p=letter:the-wide-path:1')).toBe(true);
  });

  /* ODDS1: a note's Share gets the selection's "Use the other link" note (FEAT1), with the note's own text. */
  it('a note on a letter: a share closed again offers the other link, in the same words', async () => {
    const g = /** @type {any} */ (globalThis);
    const sent = /** @type {any[]} */ ([]);
    setNav('share', (d) => { sent.push(d); return sent.length === 1 ? Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })) : Promise.resolve(); });
    g.findEntryContext = () => ({ kind: 'letter', screen: 'vot-letter', collection: 'Volume Two', title: 'The Wide Path' });
    g.showToast = vi.fn((o) => { const el = document.createElement('div'); el.id = o.id; el.innerHTML = o.html || o.text; document.body.appendChild(el); });
    g.hideToast = vi.fn();
    try {
      g.StateStore = { get: () => ({ settings: {} }) };
      setupStores({ body: 'Saved note' });
      window.AnnotationStore.getByGroup = () => [{ key: 'letter:the-wide-path:1', ann: { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'anchor' } }];
      render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
      fireEvent.click(screen.getByText('Share'));
      await act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
      expect(g.showToast.mock.calls[0][0].html).toMatch(/^Not shared\. Share sends the app link\. .*Use the website link/);
      const btn = /** @type {HTMLElement} */ (document.querySelector('#vot-toast-share-link button'));
      btn.click();
      await act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
    } finally { delete g.findEntryContext; delete g.StateStore; delete g.hideToast; document.getElementById('vot-toast-share-link')?.remove(); }
    expect(sent.length).toBe(2);
    // MERGE8: quoted as SHARE1 quotes every share (ASCII), then Settings' letters choice (the link alone).
    expect(sent[0].text).toBe('"anchor"\n\nMy note: Saved note\n\nhttps://votreader.github.io/app/the-wide-path?p=letter:the-wide-path:1');
    expect(sent[1].text).toBe('"anchor"\n\nMy note: Saved note\n\nhttps://www.thevolumesoftruth.com/The_Wide_Path#:~:text=anchor');
  });

  it('a share the reader cancels stays quiet', async () => {
    setNav('share', () => Promise.reject(Object.assign(new Error('Share canceled'), { name: 'AbortError' })));
    await shareFromMenu();
    expect(/** @type {any} */ (globalThis).showToast).not.toHaveBeenCalled();
  });
});

/* ds2 (2026-10-13): the text being typed lives only in this sheet's state, so an app update
   waits while it is in edit mode (sw-register.js reloads once the hold lets go). */
describe('NoteSheet holds the app-update reload while a note is being typed (ds2)', () => {
  it('edit mode holds it; read mode does not; closing lets go', async () => {
    const { updateHolds } = await import('../../utils/update-hold.js');
    setupStores({ body: 'Saved note' });
    const read = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    expect(updateHolds()).toEqual([]);
    read.unmount();
    const edit = render(<NoteSheet groupId="g1" startInEditMode={true} onClose={() => {}} />);
    expect(updateHolds()).toEqual(['note']);
    edit.unmount();
    expect(updateHolds()).toEqual([]);
  });
});

// Sweep low (mw10): the edit-mode style buttons were all named "A", with no pressed state.
describe('NoteSheet edit-mode style and colour buttons', () => {
  it('are named and say which style and colour are current', () => {
    setupStores();
    render(<NoteSheet groupId="g1" startInEditMode={true} onClose={() => {}} />);
    expect(screen.getByRole('radio', { name: 'Highlight' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: 'Underline' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('radio', { name: 'Wavy underline' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('radio', { name: 'yellow' }).getAttribute('aria-checked')).toBe('true');
  });
});

/* held4 #32 (Corbin 11-28, the hub's ruling): deleting a note asked one question and took the highlight under it
   too. The confirm now offers both, the lighter one gold: "Delete note" leaves the words highlighted as a plain
   highlight; "Delete note and highlight" removes both. Either way a toast's Undo brings back exactly what was there,
   and the words say "highlight", never "mark". */
describe('NoteSheet delete: the note alone, or the note and its highlight (held4 #32)', () => {
  const openDelete = () => { fireEvent.click(screen.getByText('Delete')); };
  const confirm = (container) => container.querySelector('.note-sheet-menu');
  afterEach(() => { _resetToasts(); });

  it('asks "Delete this note?", says the highlight can stay, and makes Delete note the gold button', () => {
    setupStores({ body: 'my reflection' });
    const { container } = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    openDelete();
    const box = confirm(container);
    expect(box.textContent).toContain('Delete this note?');
    expect(box.textContent).toContain('The highlight can stay in the text.');
    expect(box.textContent).not.toMatch(/\bmarks?\b/);
    const keep = screen.getByRole('button', { name: 'Delete note' });
    const both = screen.getByRole('button', { name: 'Delete note and highlight' });
    expect(keep.className).toMatch(/\bis-primary\b/);
    expect(both.className).not.toMatch(/\bis-primary\b/);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });

  it('an underline is called a highlight too', () => {
    setupStores({ body: 'my reflection' });
    window.AnnotationStore.getByGroup = () => [{ key: 'k', ann: { id: 'g1', groupId: 'g1', kind: 'underline', color: 'blue', text: 'anchor' } }];
    const { container } = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    openDelete();
    expect(confirm(container).textContent).toContain('The highlight can stay in the text.');
    expect(screen.getByRole('button', { name: 'Delete note and highlight' })).toBeTruthy();
  });

  it('Delete note keeps the highlight; Undo puts the note back as it was', () => {
    setupStores({ body: 'my reflection' });
    const rec = window.NoteStore.get();
    window.NoteStore.get = () => rec;
    window.NoteStore.restore = vi.fn();
    window.AnnotationStore.add = vi.fn();
    const onClose = vi.fn();
    render(<NoteSheet groupId="g1" startInEditMode={false} onClose={onClose} />);
    openDelete();
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));
    expect(window.NoteStore.remove).toHaveBeenCalledWith('g1');
    expect(window.AnnotationStore.removeGroup).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    const toast = document.getElementById('vot-toast-mark-removed');
    expect(toast.textContent).toMatch(/^Note deleted/);
    fireEvent.click(toast.querySelector('.vot-undo-btn'));
    expect(window.NoteStore.restore).toHaveBeenCalledWith('g1', rec);
  });

  it('a legacy note-kind segment stays as a plain highlight in its colour', () => {
    setupStores({ body: 'my reflection' });
    window.AnnotationStore.getByGroup = () => [{ key: 'k', ann: { id: 'g1', groupId: 'g1', kind: 'note', color: 'green', text: 'anchor' } }];
    render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    openDelete();
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));
    expect(window.AnnotationStore.convertGroup).toHaveBeenCalledWith('g1', 'highlight');
    expect(window.AnnotationStore.recolorGroup).not.toHaveBeenCalled();
  });

  it('Delete note and highlight removes both; Undo puts both back', () => {
    setupStores({ body: 'my reflection' });
    const seg = { key: 'k', ann: { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'anchor' } };
    window.AnnotationStore.getByGroup = () => [seg];
    const rec = window.NoteStore.get();
    window.NoteStore.get = () => rec;
    window.NoteStore.restore = vi.fn();
    window.AnnotationStore.add = vi.fn();
    render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    openDelete();
    fireEvent.click(screen.getByRole('button', { name: 'Delete note and highlight' }));
    expect(window.AnnotationStore.removeGroup).toHaveBeenCalledWith('g1');
    expect(window.NoteStore.remove).toHaveBeenCalledWith('g1');
    const toast = document.getElementById('vot-toast-mark-removed');
    expect(toast.textContent).toMatch(/^Note and highlight deleted/);
    fireEvent.click(toast.querySelector('.vot-undo-btn'));
    expect(window.AnnotationStore.add).toHaveBeenCalledWith('k', seg.ann);
    expect(window.NoteStore.restore).toHaveBeenCalledWith('g1', rec);
  });

  it('an icon-only note (no colour) has no highlight to keep: one Delete note, and it takes both', () => {
    setupStores({ body: 'my reflection' });
    const get = window.NoteStore.get;
    window.NoteStore.get = () => ({ ...get(), color: 'blank' });
    const { container } = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    openDelete();
    const text = confirm(container).textContent;
    expect(text).toContain('Delete this note?');
    expect(text).not.toContain('highlight');
    expect(screen.queryByRole('button', { name: 'Delete note and highlight' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));
    expect(window.AnnotationStore.removeGroup).toHaveBeenCalledWith('g1');
    expect(window.NoteStore.remove).toHaveBeenCalledWith('g1');
  });

  // RC.11 (UX sweep 2026-10-22, sel/21 -> sel/26): the green note's highlight covered an older yellow, which comes back
  // once the highlight goes. The confirm says so, for the button that takes it.
  it('says when the yellow under the note highlight shows again', () => {
    setupStores({ body: 'my reflection' });
    const green = { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'green', text: 'anchor', start: 0, end: 20, created: 2 };
    window.AnnotationStore.getByGroup = () => [{ key: 'k', ann: green }];
    window.AnnotationStore.get = () => [{ id: 'y1', groupId: 'y1', kind: 'highlight', color: 'yellow', start: 5, end: 9, created: 1 }, green];
    const { container } = render(<NoteSheet groupId="g1" startInEditMode={false} onClose={() => {}} />);
    openDelete();
    expect(confirm(container).textContent).toContain('If the highlight goes, the yellow under it shows again.');
  });
});
