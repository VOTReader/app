/* notes-export tests — the "Share as text" composer + delivery shim.
   composeNotesExport/notesExportFilename are pure (deterministic given
   an explicit `now`), so the document shape is pinned exactly here; the
   delivery shim is tested against stubbed navigator.share /
   PlatformBridge.saveToFile globals (the real paths are the OS share
   sheet and the SAF picker / Blob download — not reachable in jsdom). */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { composeNotesExport, notesExportFilename, shareNotesExport, _absoluteDate, notesAsPlainText } from './notes-export.js';

// Local-time construction keeps the absolute-date assertions independent
// of the host timezone (the composer formats in local time).
const EXPORT_TS = new Date(2026, 6, 3).getTime();   // July 3, 2026
const NOTE_TS = new Date(2026, 5, 12).getTime();    // June 12, 2026

const label = (note) => note._label || 'Unknown';

describe('_absoluteDate', () => {
  it('formats an epoch as "Month D, YYYY" and empty for falsy', () => {
    expect(_absoluteDate(EXPORT_TS)).toBe('July 3, 2026');
    expect(_absoluteDate(0)).toBe('');
    expect(_absoluteDate(null)).toBe('');
  });
});

describe('composeNotesExport', () => {
  it('renders a header-only document with "No notes." for an empty notebook', () => {
    const doc = composeNotesExport({ title: 'Devotional', notes: [], resolveLabel: label, now: EXPORT_TS });
    expect(doc).toBe(
      '# Devotional\n' +
      '\n' +
      '0 notes · Exported July 3, 2026 · VOTReader\n' +
      '\n' +
      'No notes.\n'
    );
  });

  it('groups a 3-note notebook by source label with quotes, bodies, and dates', () => {
    const notes = [
      { _label: 'Genesis 1:1-2', fullText: 'In the beginning', body: 'Creation note.', updated: NOTE_TS },
      { _label: 'Genesis 1:1-2', fullText: 'And the earth was without form', body: '', updated: NOTE_TS },
      { _label: 'The Wide Path', fullText: 'Walk the narrow way', body: 'Letter thought.', created: NOTE_TS },
    ];
    const doc = composeNotesExport({ title: 'Devotional', notes, resolveLabel: label, now: EXPORT_TS });
    expect(doc).toBe(
      '# Devotional\n' +
      '\n' +
      '3 notes · Exported July 3, 2026 · VOTReader\n' +
      '\n' +
      '## Genesis 1:1-2\n' +
      '\n' +
      '> “In the beginning”\n' +
      '\n' +
      'Creation note.\n' +
      '\n' +
      '— June 12, 2026\n' +
      '\n' +
      '> “And the earth was without form”\n' +
      '\n' +
      '— June 12, 2026\n' +
      '\n' +
      '## The Wide Path\n' +
      '\n' +
      '> “Walk the narrow way”\n' +
      '\n' +
      'Letter thought.\n' +
      '\n' +
      '— June 12, 2026\n'
    );
  });

  it('words that are a quotation of their own get no second pair of marks', () => {
    const notes = [{ _label: 'Ephesians 5:31', fullText: '"For this reason a man shall leave his father and mother."', body: '', updated: NOTE_TS }];
    expect(composeNotesExport({ title: 'Devotional', notes, resolveLabel: label, now: EXPORT_TS })).toContain('\n> "For this reason a man shall leave his father and mother."\n');
  });

  it('uses the singular "1 note" and defaults the title to Notes', () => {
    const one = [{ _label: 'X', body: 'b', updated: NOTE_TS }];
    const doc = composeNotesExport({ title: '', notes: one, resolveLabel: label, now: EXPORT_TS });
    expect(doc).toContain('# Notes\n');
    expect(doc).toContain('1 note · Exported July 3, 2026 · VOTReader');
  });

  it('omits the quote for a note without an anchor and the body when blank', () => {
    const notes = [{ _label: 'Journal · Morning', fullText: '', body: '  ', updated: NOTE_TS }];
    const doc = composeNotesExport({ title: 'Notes', notes, resolveLabel: label, now: EXPORT_TS });
    expect(doc).not.toContain('>');
    expect(doc).toContain('## Journal · Morning\n\n— June 12, 2026\n');
  });

  it('blockquotes every line of a multi-line anchor', () => {
    const notes = [{ _label: 'Psalm 23', fullText: 'The Lord is my shepherd;\nI shall not want.', updated: NOTE_TS }];
    const doc = composeNotesExport({ title: 'Notes', notes, resolveLabel: label, now: EXPORT_TS });
    expect(doc).toContain('> “The Lord is my shepherd;\n> I shall not want.”');
  });

  it('a note on two verses quotes both as their Bible has them, a line each (passage-copy markedWords)', () => {
    const g = /** @type {any} */ (globalThis), text = /** @type {any} */ ({ 8: 'it is the gift of God,', 9: 'not of works.' });
    g.AnnotationStore = { getByGroup: () => [8, 9].map((n) => ({ key: 'bible:ephesians:2:' + n, ann: { whole: 'nkjv', start: 0, text: text[n].replace(',', '') } })) };
    g.resolveVerseText = (/** @type {any} */ e) => text[e.verse];
    try {
      const notes = [{ groupId: 'g1', fullText: 'it is the gift of God … not of works.', updated: NOTE_TS }];
      expect(composeNotesExport({ title: 'Notes', notes, resolveLabel: label, now: EXPORT_TS })).toContain('> “8 it is the gift of God,\n> 9 not of works.”');
    } finally { delete g.AnnotationStore; delete g.resolveVerseText; }
  });

  it('normalizes collapsed poetry anchors like the rows do (excerpt-display)', () => {
    const notes = [{ _label: 'L', fullText: 'gird up your loins,And become', updated: NOTE_TS }];
    const doc = composeNotesExport({ title: 'Notes', notes, resolveLabel: label, now: EXPORT_TS });
    expect(doc).toContain('> “gird up your loins, And become”');
  });

  it('degrades to the raw key when the resolver throws, and to "Note" without keys', () => {
    const throwing = () => { throw new Error('registry not loaded'); };
    const notes = [
      { keys: ['letter:the-last-trump:3'], body: 'a', updated: NOTE_TS },
      { keys: [], body: 'b', updated: NOTE_TS },
    ];
    const doc = composeNotesExport({ title: 'Notes', notes, resolveLabel: throwing, now: EXPORT_TS });
    expect(doc).toContain('## letter:the-last-trump:3');
    expect(doc).toContain('## Note');
  });

  it('falls back to the raw key when no resolver is passed', () => {
    const doc = composeNotesExport({ title: 'Notes', notes: [{ keys: ['bible:genesis:1:1'], body: 'x', updated: NOTE_TS }], now: EXPORT_TS });
    expect(doc).toContain('## bible:genesis:1:1');
  });
});

describe('notesExportFilename', () => {
  it('appends " notes" + a local date stamp + .md', () => {
    expect(notesExportFilename('Devotional', EXPORT_TS)).toBe('Devotional notes 2026-07-03.md');
  });

  it('skips " notes" when the title already says it', () => {
    expect(notesExportFilename('Notes', EXPORT_TS)).toBe('Notes 2026-07-03.md');
  });

  it('strips filesystem-reserved characters and defaults an empty title', () => {
    expect(notesExportFilename('A/B: "C"?', EXPORT_TS)).toBe('AB C notes 2026-07-03.md');
    expect(notesExportFilename('', EXPORT_TS)).toBe('Notes 2026-07-03.md');
    expect(notesExportFilename('***', EXPORT_TS)).toBe('Notes 2026-07-03.md');
  });
});

describe('shareNotesExport', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.__onExportComplete = null;
  });

  it('prefers navigator.share when the host provides it', () => {
    const share = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { share });
    const saveToFile = vi.fn();
    vi.stubGlobal('PlatformBridge', { saveToFile });
    const out = shareNotesExport({ title: 'Devotional', filename: 'f.md', text: 'doc' });
    expect(out).toBe('share');
    expect(share).toHaveBeenCalledWith({ title: 'Devotional', text: 'doc' });
    expect(saveToFile).not.toHaveBeenCalled();
  });

  it('the share sheet gets plain text, the saved file keeps the Markdown (U07.1)', () => {
    const md = composeNotesExport({ title: 'Devotional', notes: [{ body: 'Mine', fullText: 'For God so loved' }], now: 0 });
    expect(md).toMatch(/^# Devotional/);
    const share = vi.fn((/** @type {any} */ _d) => Promise.resolve());
    vi.stubGlobal('navigator', { share });
    shareNotesExport({ title: 'Devotional', filename: 'f.md', text: md });
    const sent = /** @type {any} */ (share.mock.calls[0])[0].text;
    expect(sent).toBe(notesAsPlainText(md));
    expect(sent).not.toMatch(/^(#|>)/m);
    expect(sent).toMatch(/^Devotional$/m);
    expect(sent).toMatch(/^“For God so loved”$/m);
  });

  it('falls back to PlatformBridge.saveToFile and toasts success via __onExportComplete', () => {
    vi.stubGlobal('navigator', {});
    const saveToFile = vi.fn();
    vi.stubGlobal('PlatformBridge', { saveToFile });
    const toast = vi.fn();
    vi.stubGlobal('showToast', toast);
    const out = shareNotesExport({ title: 'Devotional', filename: 'Devotional notes 2026-07-03.md', text: 'doc' });
    expect(out).toBe('file');
    expect(saveToFile).toHaveBeenCalledWith('Devotional notes 2026-07-03.md', 'doc');
    expect(typeof window.__onExportComplete).toBe('function');
    window.__onExportComplete('ok');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ text: 'Notes saved.' }));
    // One-shot: the handler unregisters itself.
    expect(window.__onExportComplete).toBe(null);
  });

  it('toasts a failure but stays silent on user cancel', () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('PlatformBridge', { saveToFile: vi.fn() });
    const toast = vi.fn();
    vi.stubGlobal('showToast', toast);
    shareNotesExport({ title: 'T', filename: 'f.md', text: 'doc' });
    window.__onExportComplete('cancelled');
    expect(toast).not.toHaveBeenCalled();
    shareNotesExport({ title: 'T', filename: 'f.md', text: 'doc' });
    window.__onExportComplete('error:no-space');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ text: 'Couldn’t save the file. Try again.' }));
  });

  // sweep v086: navigator.share(...).catch(() => {}) discarded every rejection,
  // so a share the host refused (NotAllowedError: activation lapsed or blocked
  // by policy; DataError/TypeError: text too large for the target) left the
  // reader with no file and no message. Only a user cancel is silent now.
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('stays silent when the user cancels the share sheet (AbortError)', async () => {
    const share = vi.fn(() => Promise.reject(new DOMException('Share canceled', 'AbortError')));
    vi.stubGlobal('navigator', { share });
    const saveToFile = vi.fn();
    vi.stubGlobal('PlatformBridge', { saveToFile });
    const toast = vi.fn();
    vi.stubGlobal('showToast', toast);
    expect(shareNotesExport({ title: 'T', filename: 'f.md', text: 'doc' })).toBe('share');
    await settle();
    expect(saveToFile).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('falls back to PlatformBridge.saveToFile when the share is refused (NotAllowedError)', async () => {
    const share = vi.fn(() => Promise.reject(new DOMException('Must be handling a user gesture', 'NotAllowedError')));
    vi.stubGlobal('navigator', { share });
    const saveToFile = vi.fn();
    vi.stubGlobal('PlatformBridge', { saveToFile });
    const toast = vi.fn();
    vi.stubGlobal('showToast', toast);
    shareNotesExport({ title: 'Devotional', filename: 'Devotional notes 2026-07-03.md', text: 'doc' });
    await settle();
    expect(saveToFile).toHaveBeenCalledWith('Devotional notes 2026-07-03.md', 'doc');
    // The fallback save reports through the same one-shot toast contract.
    expect(typeof window.__onExportComplete).toBe('function');
    window.__onExportComplete('ok');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ text: 'Notes saved.' }));
  });

  it('toasts "Export failed" when the share fails and no save path exists', async () => {
    const share = vi.fn(() => Promise.reject(new TypeError('Share data too large')));
    vi.stubGlobal('navigator', { share });
    const toast = vi.fn();
    vi.stubGlobal('showToast', toast);
    shareNotesExport({ title: 'T', filename: 'f.md', text: 'doc' });
    await settle();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ text: 'Couldn’t save the file. Try again.' }));
  });

  it('the Android app opens its own share sheet with the plain text, no .md file (n345)', () => {
    vi.stubGlobal('navigator', {});
    const saveToFile = vi.fn();
    const shareText = vi.fn(() => true);
    vi.stubGlobal('PlatformBridge', { isAndroid: true, saveToFile, shareText });
    const md = composeNotesExport({ title: 'Devotional', notes: [{ body: 'Mine', fullText: 'For God so loved' }], now: 0 });
    const out = shareNotesExport({ title: 'Devotional', filename: 'f.md', text: md });
    expect(out).toBe('share');
    expect(shareText).toHaveBeenCalledWith(notesAsPlainText(md));
    expect(saveToFile).not.toHaveBeenCalled();
  });

  it('a text the Android sheet refuses (too long) is saved as a file instead', () => {
    vi.stubGlobal('navigator', {});
    const saveToFile = vi.fn();
    vi.stubGlobal('PlatformBridge', { isAndroid: true, saveToFile, shareText: vi.fn(() => false) });
    expect(shareNotesExport({ title: 'T', filename: 'f.md', text: 'doc' })).toBe('file');
    expect(saveToFile).toHaveBeenCalledWith('f.md', 'doc');
  });

  it('returns "none" when neither share nor the bridge exists (bare host)', () => {
    vi.stubGlobal('navigator', {});
    const out = shareNotesExport({ title: 'T', filename: 'f.md', text: 'doc' });
    expect(out).toBe('none');
  });
});
