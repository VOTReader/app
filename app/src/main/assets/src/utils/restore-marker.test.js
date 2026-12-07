// @vitest-environment jsdom
// @ts-nocheck — reads the source files with node:fs (no node types in the app tsconfig) and imports this module twice (?copy=)
/* lw-data-25 piece 2 (audit item 9): the restore marker says which build wrote it in a version field, not by its
   shape; one key constant serves every file; and what the boot guard removes is still seen by the boot's Undo sheet. */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { RESTORE_INFLIGHT_KEY, newRestoreMarker, parseRestoreMarker, bootRestoreMarker, removeDeadRestoreMarker, forgetBootRestoreMarker } from './restore-marker.js';

beforeEach(() => { localStorage.clear(); forgetBootRestoreMarker(); });

describe('restore marker', () => {
  it('this build writes an explicit version, and reads it back', () => {
    const m = newRestoreMarker('restore', 1796353414000);
    expect(parseRestoreMarker(m)).toEqual({ v: 3, at: 1796353414000, by: 'restore' });
    expect(parseRestoreMarker(newRestoreMarker('undo', 5))).toEqual({ v: 3, at: 5, by: 'undo' });
    expect(newRestoreMarker('restore', 1)).not.toBe(newRestoreMarker('restore', 1));   // each restore its own
  });

  it('no build still out there takes this build\'s marker for an old build\'s try (their test is /^\\d+:\\d/)', () => {
    expect(/^\d+:\d/.test(newRestoreMarker('restore', 1796353414000))).toBe(false);
    expect(/^\d+:\d/.test(newRestoreMarker('undo', 1796353414000))).toBe(false);
  });

  it('older markers read as the build that wrote them', () => {
    expect(parseRestoreMarker('1796353414255:0.9510721798627296')).toEqual({ v: 1, at: 1796353414255, by: 'restore' });  // before lw-data-16
    expect(parseRestoreMarker('1796353414255:n12345')).toEqual({ v: 2, at: 1796353414255, by: 'restore' });             // lw-data-16..24
    expect(parseRestoreMarker('1796353414255:undo')).toEqual({ v: 2, at: 1796353414255, by: 'undo' });
    expect(parseRestoreMarker('1234')).toEqual({ v: 0, at: 1234, by: 'restore' });                                      // a bare time
    for (const junk of [null, '', 'x', '{"v":"3"}', '{bad', 'NaN:1']) expect(parseRestoreMarker(junk)).toBeNull();
  });

  it('what the boot guard removed is still the boot\'s marker; a new page has none', () => {
    localStorage.setItem(RESTORE_INFLIGHT_KEY, '1796353414255:0.5');
    removeDeadRestoreMarker('1796353414255:0.5');
    expect(localStorage.getItem(RESTORE_INFLIGHT_KEY)).toBeNull();
    expect(bootRestoreMarker()).toBe('1796353414255:0.5');
    forgetBootRestoreMarker();
    expect(bootRestoreMarker()).toBeNull();
  });

  it('a marker set after the guard ran (a restore running now) is the one read, over the removed one', () => {
    removeDeadRestoreMarker('1796353414255:0.5');
    const live = newRestoreMarker('restore', 1796353500000);
    localStorage.setItem(RESTORE_INFLIGHT_KEY, live);
    expect(bootRestoreMarker()).toBe(live);
    localStorage.removeItem(RESTORE_INFLIGHT_KEY);
    expect(bootRestoreMarker()).toBe('1796353414255:0.5');
  });

  // refute-undo-1 HIGH: bundle-b (use-restore-guard) and bundle-d (MergeResultSheet) each carry their own copy of
  // this module; Vite gives a module imported with another query its own instance, the same split (shared-state.test.js).
  it('the marker the guard\'s copy (bundle b) removed is read by the sheet\'s copy (bundle d)', async () => {
    const b = await import('./restore-marker.js?copy=b');
    const d = await import('./restore-marker.js?copy=d');
    expect(b).not.toBe(d);
    localStorage.setItem(b.RESTORE_INFLIGHT_KEY, '1796353414255:0.5');
    b.removeDeadRestoreMarker('1796353414255:0.5');
    expect(localStorage.getItem(b.RESTORE_INFLIGHT_KEY)).toBeNull();
    expect(d.bootRestoreMarker()).toBe('1796353414255:0.5');
    d.forgetBootRestoreMarker();
    expect(b.bootRestoreMarker()).toBeNull();
  });

  it('one key: the files that read or write the marker take it from restore-marker.js, none spells it', () => {
    const src = resolve(process.cwd(), 'app/src/main/assets/src');
    for (const f of ['utils/merge-undo.js', 'utils/backup-flow.js', 'ui/components/MergeResultSheet.jsx', 'hooks/use-restore-guard.js', 'hooks/use-journal-media-sweep.js']) {
      const text = readFileSync(resolve(src, f), 'utf8');
      expect([f, text.includes("'vot-restore-inflight'")]).toEqual([f, false]);
      expect([f, /from '[./]+(utils\/)?restore-marker\.js'/.test(text)]).toEqual([f, true]);
    }
    expect(RESTORE_INFLIGHT_KEY).toBe('vot-restore-inflight');
  });
});
