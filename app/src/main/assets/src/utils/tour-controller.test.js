/* TourController: it goes through the stops, and every way out puts the reader back. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TourController as T } from './tour-controller.js';
import { TOUR_STEPS } from './tour-steps.js';
import { TourDoneFlagStore } from '../stores/app-flag-stores.js';
import { modalRegistry } from '../hooks/use-modal-registry.js';

/** @type {any} */ let nav; /** @type {any} */ let log;
beforeEach(() => {
  T._resetForTests();
  TourDoneFlagStore._resetForTests({ forceLoaded: true });
  log = [];
  nav = { home: () => log.push('home'), letter: () => log.push('letter'), listen: () => log.push('listen'), hold: () => { log.push('hold'); return (/** @type {boolean} */ stay) => log.push(stay ? 'stays' : 'back where he was'); } };
  T.attachNav(nav);
});
const id = () => T.getState().step.id;

describe('TourController', () => {
  it('holds the reader\'s place before it opens a page of its own, and always begins at the first stop', () => {
    T.start();
    expect(log).toEqual(['hold', 'home']);
    expect(T.getState()).toMatchObject({ active: true, index: 0 });
    T.next(); T.skip(); T.start();
    expect(id()).toBe('read');
  });

  it('Next goes through them all, opening a page only where it changes, and the last one ends it', () => {
    T.start();
    const seen = [id()];
    while (seen.length < T.count()) { T.next(); seen.push(id()); }
    expect(seen).toEqual(TOUR_STEPS.map((s) => s.id));
    T.next();
    expect(T.getState().active).toBe(false);
    expect(log).toEqual(['hold', 'home', 'letter', 'home', 'back where he was']);
  });

  it('Back goes one stop back, and not before the first', () => {
    T.start(); T.back();
    expect(id()).toBe('read');
    T.next(); T.back();
    expect(id()).toBe('read');
    expect(log).toEqual(['hold', 'home', 'letter', 'home']);
  });

  it('Skip at any stop puts him back once, and remembers only that the tour was seen', () => {
    for (let at = 0; at < T.count(); at++) {
      log.length = 0;
      T.start();
      for (let i = 0; i < at; i++) T.next();
      T.skip(); T.skip();
      expect(log.filter((/** @type {string} */ x) => x === 'back where he was')).toHaveLength(1);
      expect(log[log.length - 1]).toBe('back where he was');
    }
    expect(TourDoneFlagStore.is()).toBe(true);
  });

  it('is over before the pages go back, so what may not write during the tour sees the reader\'s own page', () => {
    /** @type {boolean | null} */ let during = null;
    T.attachNav({ ...nav, hold: () => () => { during = T.getState().active; } });
    T.start(); T.skip();
    expect(during).toBe(false);
  });

  it('started twice it does not start over; Next, Back and Skip do nothing without a tour', () => {
    T.next(); T.back(); T.skip();
    expect(log).toEqual([]);
    expect(TourDoneFlagStore.is()).toBe(false);
    T.start(); T.next(); T.start();
    expect(id()).toBe('words');
    expect(log).toEqual(['hold', 'home', 'letter']);
  });

  it('a task is one card at its own page, and Done puts him back; it is not the tour, so the tour is not seen', () => {
    T.show('songs');
    expect(T.getState()).toMatchObject({ active: true, task: { id: 'songs' }, step: { title: 'Hear the songs' } });
    T.back();
    expect(id()).toBe('songs');
    T.next();
    expect(T.getState().active).toBe(false);
    expect(log).toEqual(['hold', 'listen', 'back where he was']);
    expect(TourDoneFlagStore.is()).toBe(false);
  });

  it('take() leaves him on the task\'s page; the tour has no such way out', () => {
    T.show('songs'); T.take(); T.take();
    expect(log).toEqual(['hold', 'listen', 'stays']);
    T.start(); T.take();
    expect(T.getState().active).toBe(true);
  });

  it('a task no version has any more, or a second one over the first, is nothing', () => {
    T.show('the-garden');
    expect(T.getState().active).toBe(false);
    T.show('songs'); T.show('hear');
    expect(id()).toBe('songs');
    expect(log).toEqual(['hold', 'listen']);
    T.skip(); T.start();
    expect(id()).toBe('read');
  });

  it('closes the sheets over the page first', () => {
    const shut = vi.fn();
    modalRegistry.register({ id: 'sheet', dismiss: shut });
    T.start();
    expect(shut).toHaveBeenCalledTimes(1);
    modalRegistry.unregister('sheet');
  });

  it('a page that cannot be opened does not hold the tour', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    T.attachNav({ hold: () => { throw new Error('no tabs'); } });
    T.start(); T.next(); T.skip();
    expect(T.getState().active).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('tells its listeners, and lends the first-run hint its words and the first letter', () => {
    const heard = vi.fn();
    const off = T.subscribe(heard), v = T.getVersion();
    T.start(); off(); T.skip();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(T.getVersion()).toBe(v + 2);
    expect(T.highlightWords()).toMatch(/highlight/);
    expect(T.firstLetter().id).toBe('chosen-by-god');
  });
});
