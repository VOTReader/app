// @ts-nocheck
/* intuit-fix #45 (VOTReader intuitiveness walk 11-27, checked by hand): the restore confirm counted notes, highlights,
   journal entries, bookmarks and photos (and, since edfd0d602, links, notebooks, plans and read marks), but a backup
   also carries settings and open tabs, reading history, the streak and stats, Listen's library and places, the
   Garden's place and which tips were seen, and the restore replaces each of those the file carries without a word.
   The sheet now names them, from the same summary as the counts. Wording only: what the restore writes is unchanged. */
import { describe, it, expect, afterEach } from 'vitest';
import 'fake-indexeddb/auto';
import { render, cleanup } from '@testing-library/react';
import { RestoreAlsoNote } from './SettingsScreen.jsx';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { summarizeBackupManifest, ALSO_REPLACED } from '../../utils/backup-verify.js';

afterEach(() => cleanup());

const sum = (stores) => summarizeBackupManifest({ exportVersion: 2, data: {}, stores, media: {} });

describe('intuit-fix #45: the restore confirm names the other kinds a backup replaces', () => {
  it('the summary lists, in plain words, each other kind the file carries and the restore writes', () => {
    const s = sum({
      'vot-notes': {},
      'vot-state': { theme: 'dark', tabs: [], settings: {} },
      'vot-history': [],
      'vot-reading-streak': {},
      'vot-tour-done': true,
    });
    expect(s.alsoReplaced).toEqual(['settings and open tabs', 'reading history', 'reading streak and stats', 'which tips you have seen']);
  });

  it('a kind the file leaves out, or that the restore will skip, is not named', () => {
    const s = sum({ 'vot-notes': {}, 'vot-garden-pos': 'junk' });
    expect(s.skippedStores).toContain('vot-garden-pos');
    expect(s.alsoReplaced).toEqual([]);
  });

  it('kinds with a count row of their own are not named again', () => {
    const s = sum({ 'vot-notes': {}, 'vot-bookmarks': [], 'vot-links': {}, 'vot-reading-plans': [] });
    expect(s.alsoReplaced).toEqual([]);
  });

  it('the sheet says it in one line', () => {
    const s = sum({ 'vot-notes': {}, 'vot-state': { theme: 'dark', tabs: [], settings: {} }, 'vot-history': [] });
    const { container } = render(<RestoreAlsoNote s={s} />);
    expect(container.textContent).toBe('The backup also replaces: settings and open tabs · reading history.');
  });

  it('each kind is kept whole between dots', () => {
    const s = sum({ 'vot-state': { theme: 'dark', tabs: [], settings: {} }, 'vot-history': [], 'vot-reading-streak': {} });
    const { container } = render(<RestoreAlsoNote s={s} />);
    expect(container.textContent).toBe('The backup also replaces: settings and open tabs · reading history · reading streak and stats.');
  });

  it('every part the backup carries has a count row or a name here (a new store cannot go unnamed)', () => {
    const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'utils', 'backup-flow.js'), 'utf8');
    const block = (start, end) => { const i = src.indexOf(start); return src.slice(i, src.indexOf(end, i)); };
    const names = (block('const _exportableStores = () => {', 'return stores;') + block('const _flagStores = () => ({', '});'))
      .match(/'vot-[\w-]+'/g).map((q) => q.slice(1, -1));
    expect(names.length).toBeGreaterThanOrEqual(25);
    const rows = ['vot-notes', 'vot-annotations', 'vot-journal', 'vot-bookmarks', 'vot-links', 'vot-reading-plans', 'vot-notebooks', 'vot-journal-notebooks'];
    const helpers = ['vot-journal-index', 'vot-journal-stats'];   // the journal's own index and stats go with it
    const named = ALSO_REPLACED.flatMap(([, n]) => n);
    for (const n of names) expect(rows.includes(n) || helpers.includes(n) || named.includes(n), n).toBe(true);
  });

  it('nothing when there is nothing else', () => {
    expect(render(<RestoreAlsoNote s={sum({ 'vot-notes': {} })} />).container.innerHTML).toBe('');
  });
});
