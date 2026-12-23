// @ts-nocheck
/* The deep dive's adds (2026-10-23): a long press on a book name filters to it (holdBook), and the
   saved spot keeps the filters and the reader's paths for the next visit, checked as they come back. */
import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useWebFilters, validFilters } from './web-filters.jsx';
import { readSavedSpot, saveSpot, _resetWebPlace } from '../screens/ScriptureWebScreen.jsx';
import { arrive, EMPTY_TRAIL, restoreTrail, trailForStorage } from './use-journey.js';
import { NO_FILTERS } from '../../utils/scripture-web/filters.js';

afterEach(() => _resetWebPlace());

const hook = (initial) => renderHook(() => useWebFilters({ graph: null, mode: 'canonical', density: 'famous',
  schedule: () => {}, setAnnounce: () => {}, initial }));

describe('a book name held: the web keeps that book', () => {
  it('holdBook keeps one book, and the same book held again lets it go', () => {
    const { result } = hook();
    act(() => { result.current.holdBook(22); });
    expect(result.current.filters).toMatchObject({ fromBook: 22, toBook: -1 });
    act(() => { result.current.holdBook(39); });
    expect(result.current.filters).toMatchObject({ fromBook: 39, toBook: -1 });
    act(() => { result.current.holdBook(39); });
    expect(result.current.filters.fromBook).toBe(-1);
  });
});

describe('the saved spot', () => {
  it('keeps the filters and the paths, and gives them back', () => {
    const filters = { ...NO_FILTERS, prophecy: true, fromBook: 22 };
    const trail = arrive(EMPTY_TRAIL, { verse: 300, label: 'Isaiah 7:14', open: { mode: 'verse', verse: 300 } });
    saveSpot(filters, trailForStorage(trail));
    const back = readSavedSpot();
    expect(validFilters(back.filters)).toEqual(filters);
    expect(hook(back.filters).result.current.filters).toEqual(filters);
    expect(restoreTrail(back.trail, 31102).stops.map((s) => s.label)).toEqual(['Isaiah 7:14']);
  });

  /* 12-23: a visit opens on the whole web, so the camera is no longer kept; what an earlier version
     kept beside it is still the reader's */
  it('a spot an earlier version kept, with its camera, gives its filters and its paths', () => {
    const filters = { ...NO_FILTERS, cited: true };
    const trail = { v: 1, at: 1, stops: [
      { id: 0, verse: 0, label: 'the whole web', parent: -1, last: 1, open: null, span: [0, 31102] },
      { id: 1, verse: 300, label: 'Isaiah 7:14', parent: 0, last: -1, open: { mode: 'verse', verse: 300 }, via: { arc: 5 } }] };
    localStorage.setItem('vot-sw-spot', JSON.stringify({ cam: { x: 300, ppv: 12, y: 0, total: 31102 }, filters, trail }));
    const back = readSavedSpot();
    expect(validFilters(back.filters)).toEqual(filters);
    expect(restoreTrail(back.trail, 31102).stops).toHaveLength(2);
  });

  it('a broken spot or none opens the web with no filters and no path', () => {
    localStorage.setItem('vot-sw-spot', '{not json');
    expect(readSavedSpot()).toBeNull();
    _resetWebPlace();
    expect(readSavedSpot()).toBeNull();
    expect(validFilters({ ...NO_FILTERS, distance: 'sideways' })).toBeNull();
    expect(validFilters({ ...NO_FILTERS, fromBook: 99 })).toBeNull();
    expect(hook({ distance: 'sideways' }).result.current.filters).toEqual(NO_FILTERS);
  });
});
