/* intuit-fix #70: the journal named one thing five ways: photo / image, voice / voice memo / voice recording.
   A reader now meets "photo" and "voice note" everywhere the app speaks of them. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JournalHelpers } from './journal-helpers.js';

vi.mock('./scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_KEY() { return /** @type {any} */ (globalThis).COL_BY_KEY; }, get findEntryContext() { return /** @type {any} */ (globalThis).findEntryContext; } }; });
vi.mock('../stores/note-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get NoteStore() { return /** @type {any} */ (globalThis).NoteStore; } }; });

const img = { id: 'i', type: 'image', mediaId: 'm1', caption: '' };
const voice = { id: 'a', type: 'audio', mediaId: 'm2', caption: '', duration: 42 };

describe('journal helpers say photo and voice note (intuit-fix #70)', () => {
  it('an entry of only a photo or only a voice note previews as one', () => {
    expect(JournalHelpers.previewText({ blocks: [img] }, 160)).toBe('Photo');
    expect(JournalHelpers.entryDisplayTitle({ blocks: [img, { type: 'p', text: '' }] })).toBe('Photo');
    expect(JournalHelpers.previewText({ blocks: [voice] }, 160)).toBe('Voice note');
  });
  it('but its caption names it, as typed, where the reader gave it one', () => {
    const lake = { ...img, caption: ' The lake_2 at  dawn ' };
    expect(JournalHelpers.previewText({ blocks: [lake] }, 160)).toBe('The lake_2 at dawn');
    expect(JournalHelpers.entryDisplayTitle({ blocks: [{ type: 'p', text: '' }, lake] })).toBe('The lake_2 at dawn');
    expect(JournalHelpers.entryDisplayTitle({ blocks: [{ ...voice, caption: 'Mom' }] })).toBe('Mom');
    expect(JournalHelpers.entryDisplayTitle({ blocks: [{ ...voice, caption: 'word '.repeat(20) }] })).toMatch(/^(word ){9}word\u2026$/);
  });
  it('the attachment line counts photos and voice notes', () => {
    const labels = JournalHelpers.attachmentSummary({ blocks: [img, img, voice] }).map((x) => x.label);
    expect(labels).toContain('2 photos');
    expect(labels.join(' ')).not.toMatch(/image|memo/i);
    expect(JournalHelpers.attachmentSummary({ blocks: [img] }).map((x) => x.label)).toContain('1 photo');
    expect(JournalHelpers.attachmentSummary({ blocks: [voice] }).map((x) => x.label)).toEqual(['Voice note · 0:42']);
    expect(JournalHelpers.attachmentSummary({ blocks: [voice, voice] }).map((x) => x.label)).toEqual(['2 voice notes']);
  });
  it('an answer is counted as one, not as a letter', () => {
    const card = (volKey) => ({ type: 'letter-card', volKey, letterId: 'x' });
    expect(JournalHelpers.attachmentSummary({ blocks: [card('answers')] }).map((x) => x.label)).toEqual(['1 answer']);
    expect(JournalHelpers.attachmentSummary({ blocks: [card('answers'), card('two'), card('answers')] }).map((x) => x.label)).toEqual(['1 letter', '2 answers']);
  });
  it('the block picker describes them the same way', () => {
    expect(JournalHelpers.describeBlock(img)).toBe('[Photo]');
    expect(JournalHelpers.describeBlock(voice)).toBe('[Voice note · 0:42]');
  });
});

describe('no journal screen still says voice memo, voice recording or image (intuit-fix #70)', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const FILES = ['../ui/screens/JournalEditorScreen.jsx', '../ui/screens/JournalViewerScreen.jsx', '../ui/screens/JournalHubScreen.jsx',
    '../ui/sheets/JournalInsertSheet.jsx', '../ui/sheets/JournalRecordingSheet.jsx', '../ui/screens/MyProgressScreen.jsx',
    '../ui/screens/AboutScreen.jsx', '../ui/screens/SettingsScreen.jsx', './journal-helpers.js'];
  const OLD = /[Vv]oice memo|[Vv]oice [Rr]ecording|Image removed|'\[Image\]'|' image' :|'Image'|Photos and recordings/;
  for (const f of FILES) {
    it(f, () => {
      const said = readFileSync(resolve(here, f), 'utf8').split('\n')
        .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).map((l) => l.replace(/\/\/.*$/, ''))
        .filter((l) => OLD.test(l));
      expect(said).toEqual([]);
    });
  }
});

it('a length counts as every clock does: a second shows when it is over', () => {
  expect([0, 0.9, 12.6, 59.9, 60, 605].map((s) => JournalHelpers.formatDuration(s))).toEqual(['0:00', '0:00', '0:12', '0:59', '1:00', '10:05']);
});
