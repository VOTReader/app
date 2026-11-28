// walk #46 (2026-11-27): a plan day's first note, stopped by Safari's "Before you start saving", is written once
// the reader answers; it was dropped and had to be made again.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { writePlanNote } from './PlansHub.jsx';

const g = /** @type {any} */ (globalThis);

describe('a plan-day note through the Safari 7-day warning', () => {
  afterEach(() => { delete g.StorageHealth; delete g.JournalStore; });

  it('waits for the answer, then writes the note and opens it, once', () => {
    /** @type {any} */ let resume = null; let blocked = true;
    g.StorageHealth = { checkFirstDataCreation: (fn) => { if (!blocked) return { shouldBlock: false }; resume = fn; return { shouldBlock: true }; } };
    const add = vi.fn(() => ({ id: 'j1' }));
    g.JournalStore = { add };
    const openEditor = vi.fn();
    const run = { id: 'bible-year', plan: 'bible-year', notes: {} };
    writePlanNote(run, 5, openEditor);
    expect(add).not.toHaveBeenCalled();
    expect(typeof resume).toBe('function');
    blocked = false; resume();   // the reader answered: the gate runs the gesture it kept
    expect(add).toHaveBeenCalledTimes(1);
    expect(openEditor).toHaveBeenCalledWith('j1');
  });
});
