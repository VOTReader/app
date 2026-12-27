/* The day of an entry can be another than the day it was typed. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { EntryDate } from './EntryDate.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';

const at = (/** @type {number} */ mo, /** @type {number} */ d, h = 20, m = 15) => new Date(2026, mo, d, h, m, 7).getTime();
beforeEach(() => { vi.useFakeTimers({ now: at(11, 23, 9, 0), toFake: ['Date'] }); /** @type {any} */ (window).JournalHelpers = JournalHelpers; });
afterEach(() => { cleanup(); vi.useRealTimers(); delete /** @type {any} */ (window).JournalHelpers; });

const draw = () => { const pick = vi.fn(); render(<EntryDate at={at(11, 20)} onPick={pick} />); return { pick, field: /** @type {HTMLInputElement} */ (screen.getByLabelText(/^Date of this entry/)) }; };

describe('EntryDate', () => {
  it('moves the day and keeps the time of day', () => {
    const { pick, field } = draw();
    expect(field.value).toBe('2026-12-20');
    fireEvent.change(field, { target: { value: '2026-10-03' } });
    expect(pick.mock.calls).toEqual([[at(9, 3)]]);
    expect(/** @type {HTMLElement} */ (document.querySelector('.jrn-editor-date')).textContent).toBe('October 3, 2026 · 8:15 PM');
  });
  it('today, at an hour still to come, is now', () => {
    const { pick, field } = draw();
    fireEvent.change(field, { target: { value: '2026-12-23' } });
    expect(pick).toHaveBeenCalledWith(at(11, 23, 9, 0) - 0);
  });
  it('a date typed from its month on is the date kept: the field stays empty while the month reads "0"', () => {
    const { pick, field } = draw();
    fireEvent.change(field, { target: { value: '' } });
    expect(field.value).toBe('');
    fireEvent.change(field, { target: { value: '2025-01-15' } });
    expect(pick.mock.calls).toEqual([[new Date(2025, 0, 15, 20, 15, 7).getTime()]]);
    expect(field.value).toBe('2025-01-15');
  });
  it('a year half typed, a day to come and an emptied field change nothing', () => {
    const { pick, field } = draw();
    for (const value of ['0002-12-20', '2026-12-24', '']) fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
    expect(pick).not.toHaveBeenCalled();
    expect(field.value).toBe('2026-12-20');
  });
  it('a "0" and no more, which the browser makes "01" as the field is left, moves nothing', () => {
    const { pick, field } = draw();
    fireEvent.keyDown(field, { key: '0' }); fireEvent.change(field, { target: { value: '' } }); fireEvent.keyUp(field, { key: '0' });
    fireEvent.change(field, { target: { value: '2026-01-20' } }); fireEvent.blur(field);
    expect([pick.mock.calls, field.value]).toEqual([[], '2026-12-20']);
  });
  it('a day to come, typed by way of one that is past, leaves the day it was', () => {
    const { pick, field } = draw();
    fireEvent.focus(field);
    for (const [key, value] of [['3', '2026-12-03'], ['0', '2026-12-30']]) { fireEvent.keyDown(field, { key }); fireEvent.change(field, { target: { value } }); fireEvent.keyUp(field, { key }); }
    fireEvent.blur(field);
    expect([pick.mock.calls.pop(), field.value]).toEqual([[at(11, 20)], '2026-12-20']);
  });
  it('a day picked, and then one to come: the picked day stays', () => {
    const { pick, field } = draw();
    fireEvent.focus(field);
    for (const value of ['2026-12-10', '2026-12-30']) fireEvent.change(field, { target: { value } });   // no key: a phone's picker
    fireEvent.blur(field);
    expect([pick.mock.calls.pop(), field.value]).toEqual([[at(11, 10)], '2026-12-10']);
  });
});
