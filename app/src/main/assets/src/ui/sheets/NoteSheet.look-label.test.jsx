/* intuit-fix #78: the note sheet's style switch (Highlighter / Underline / Squiggle) and its colours sat under the one
   word "Colour", which names only half of what the reader picks there. The label says what the choices change. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { NoteSheet } from './NoteSheet.jsx';

/** @type {any} */ (globalThis).ConfirmStrip = ConfirmStrip;

afterEach(() => {
  cleanup();
  for (const k of ['HL_COLORS', 'NoteStore', 'AnnotationStore', 'NotebookStore', 'NoteDefaultStore', 'relativeDate']) delete (/** @type {any} */ (window))[k];
});

describe('NoteSheet: the look of the marked words', () => {
  it('heads the style switch and the colours "How it looks in the text", not "Colour"', () => {
    const w = /** @type {any} */ (window);
    w.HL_COLORS = ['yellow'];
    w.NoteStore = { subscribe: () => () => {}, getVersion: () => 1, get: () => ({ groupId: 'g1', color: 'yellow', body: 'Saved', fullText: 'anchor', keys: ['k'], notebookIds: [], created: 1, updated: 2 }), update: vi.fn(), remove: vi.fn() };
    w.AnnotationStore = { subscribe: () => () => {}, getVersion: () => 1, getByGroup: () => [{ key: 'k', ann: { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'anchor' } }], removeGroup: vi.fn(), recolorGroup: vi.fn(), convertGroup: vi.fn() };
    w.NotebookStore = { get: () => null };
    w.NoteDefaultStore = { set: vi.fn(), get: () => ({ style: 'highlight', color: 'blank' }) };
    w.relativeDate = () => '1w ago';
    render(<NoteSheet groupId="g1" startInEditMode={true} onClose={() => {}} />);
    const seg = document.querySelector('.rd-seg[aria-label="Style"]');
    expect(seg).not.toBeNull();
    const label = /** @type {Element} */ (seg).previousElementSibling;
    expect(label && label.textContent).toBe('How it looks in the text');
  });
});
