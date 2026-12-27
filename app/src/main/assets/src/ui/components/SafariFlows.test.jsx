/* W2.7e — SafariFlows tests
   ─────────────────────────
   Tests Safari7DayModal + IosPwaWelcomeCard components.
*/

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { Safari7DayModal, IosPwaWelcomeCard } from './SafariFlows.jsx';
import { StateStore } from '../../stores/state-store.js';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { BookmarkStore } from '../../stores/bookmark-store.js';
import { JournalStore } from '../../stores/journal-store.js';
import { NoteStore } from '../../stores/note-store.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
let _listeners;
let _version;
let _report;
let _dismissed;

function _makeReport(overrides) {
  return {
    tier: 'healthy',
    quota: 2_400_000_000,
    usage: 45_000_000,
    persisted: false,
    lastAssessedAt: Date.now(),
    risks: [],
    platform: 'chrome',
    writeFailedThisSession: false,
    privateModeLikely: false,
    safariGateBlocked: false,
    ...overrides,
  };
}

beforeEach(() => {
  _listeners = new Set();
  _version = 1;
  _report = _makeReport({});
  _dismissed = new Set();

  /** @type {any} */ (globalThis).StorageHealth = {
    subscribe: (cb) => { _listeners.add(cb); return () => _listeners.delete(cb); },
    getVersion: () => _version,
    getReport: () => _report,
    getPlatform: () => _report.platform,
    isDismissed: (id) => _dismissed.has(id),
    dismissScenario: vi.fn((id) => { _dismissed.add(id); _version++; _listeners.forEach((cb) => cb()); }),
    requestPersistence: vi.fn(async () => true),
  };

  /** @type {any} */ (globalThis).useModalRegistry = vi.fn();
  /** @type {any} */ (globalThis).ReactDOM = ReactDOM;
  Object.defineProperty(navigator, 'userAgent', { value: IPHONE, configurable: true });

  // W13 (sweep 2026-10-13): the REAL stores, not mocks of an API none of them has. The old mocks
  // gave StateStore a keyed get/set and the data stores a getAll(); the real StateStore.get()
  // returns the whole vot-state and set() replaces it, and no store has getAll().
  for (const s of [StateStore, AnnotationStore, BookmarkStore, JournalStore, NoteStore]) {
    s._resetForTests({ forceLoaded: true });
  }
  Object.assign(globalThis, { StateStore, AnnotationStore, BookmarkStore, JournalStore, NoteStore });
  StateStore.set(/** @type {any} */ ({ theme: 'dark', fontStyle: 'serif', tabs: [{ key: 'vol-two:1' }], read: { 'vol-two:1': 1 } }));
  try { localStorage.removeItem('vot-ios-pwa-welcomed'); } catch (_e) { /* jsdom always has it */ }
});

afterEach(() => {
  cleanup();
  delete /** @type {any} */ (navigator).userAgent;
  delete /** @type {any} */ (globalThis).StorageHealth;
  delete /** @type {any} */ (globalThis).useModalRegistry;
  delete /** @type {any} */ (globalThis).ReactDOM;
  delete /** @type {any} */ (globalThis).AnnotationStore;
  delete /** @type {any} */ (globalThis).BookmarkStore;
  delete /** @type {any} */ (globalThis).JournalStore;
  delete /** @type {any} */ (globalThis).NoteStore;
  delete /** @type {any} */ (globalThis).StateStore;
});

describe('Safari7DayModal', () => {
  it('renders nothing when safariGateBlocked is false', () => {
    _report = _makeReport({ safariGateBlocked: false });
    var { container } = render(<Safari7DayModal />);
    expect(container.querySelector('.sh-modal-backdrop')).toBeNull();
  });

  it('renders modal when safariGateBlocked is true', () => {
    _report = _makeReport({ safariGateBlocked: true });
    var { container } = render(<Safari7DayModal />);
    expect(container.querySelector('.sh-modal-backdrop')).not.toBeNull();
    expect(container.querySelector('.sh-modal-title').textContent).toBe('Keep what you save here');
    const dialog = screen.getByRole('dialog', { name: 'Keep what you save here' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('renders nothing when gate blocked but already dismissed', () => {
    _report = _makeReport({ safariGateBlocked: true });
    _dismissed.add('safari-7day');
    var { container } = render(<Safari7DayModal />);
    expect(container.querySelector('.sh-modal-backdrop')).toBeNull();
  });

  it('"Don’t ask again" calls dismissScenario', () => {
    _report = _makeReport({ safariGateBlocked: true });
    var { container } = render(<Safari7DayModal />);
    var btns = container.querySelectorAll('.sh-modal-btn');
    var riskBtn = Array.from(btns).find((b) => b.textContent.includes('Don’t ask again'));
    act(() => { /** @type {HTMLElement} */ (riskBtn).click(); });
    expect(/** @type {any} */ (globalThis).StorageHealth.dismissScenario).toHaveBeenCalledWith('safari-7day', 'understood');
  });

  /* newcomer (2026-11-27): a plain way out beside the warning, and the answer outlasts the session (storage-health). */
  it('"Not now" sits beside it and answers for a while', () => {
    _report = _makeReport({ safariGateBlocked: true });
    var { container } = render(<Safari7DayModal />);
    var labels = Array.from(container.querySelectorAll('.sh-modal-btn')).map((b) => b.textContent.trim());
    expect(labels).toEqual(['Show me how', 'Don’t ask again', 'Not now']);
    var later = Array.from(container.querySelectorAll('.sh-modal-btn')).find((b) => b.textContent.trim() === 'Not now');
    act(() => { /** @type {HTMLElement} */ (later).click(); });
    expect(/** @type {any} */ (globalThis).StorageHealth.dismissScenario).toHaveBeenCalledWith('safari-7day', 'later');
  });

  it('keeps its data-safety sentences word for word', () => {
    _report = _makeReport({ safariGateBlocked: true });
    var { container } = render(<Safari7DayModal />);
    expect(container.querySelector('.sh-modal-text').textContent).toBe("Safari may delete everything you save here if you don’t open VOTReader for 7 days. To keep it, add VOTReader to your Home Screen and open it from there.");
  });

  it('"Show me how" is the steps with their pictures; Done with them is his answer, for good', () => {
    _report = _makeReport({ safariGateBlocked: true });
    var { container } = render(<Safari7DayModal />);
    act(() => { screen.getByRole('button', { name: 'Show me how' }).click(); });
    expect(container.querySelector('.sh-modal')).toBeNull();
    // Where Share is differs by the iPhone's version: the steps say it for this one, the one line here did not.
    expect(screen.getByRole('dialog', { name: 'Add to Home Screen' }).textContent).toContain('Tap Add to Home Screen');
    act(() => { screen.getByRole('button', { name: 'Done' }).click(); });
    expect(/** @type {any} */ (globalThis).StorageHealth.dismissScenario).toHaveBeenCalledWith('safari-7day', 'understood');
  });

  it('the steps closed halfway: the card is there again, unanswered', () => {
    _report = _makeReport({ safariGateBlocked: true });
    render(<Safari7DayModal />);
    act(() => { screen.getByRole('button', { name: 'Show me how' }).click(); });
    act(() => { /** @type {HTMLElement} */ (document.querySelector('.install-steps-backdrop')).click(); });
    expect(screen.getByRole('button', { name: 'Not now' })).toBeTruthy();
    expect(/** @type {any} */ (globalThis).StorageHealth.dismissScenario).not.toHaveBeenCalled();
  });

  // Sweep v065: iPadOS Safari reports navigator.platform 'MacIntel', so a platform-only test
  // handed iPad readers the Mac menu path ("File > Add to Dock"), which does not exist on iPad.
  // A touch screen is what tells the two apart (a Mac reports maxTouchPoints 0).
  describe('instructions per device', () => {
    /** @param {string} ua @param {number} maxTouchPoints */
    function _openInstructions(ua, maxTouchPoints) {
      Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
      Object.defineProperty(navigator, 'maxTouchPoints', { value: maxTouchPoints, configurable: true });
      _report = _makeReport({ safariGateBlocked: true, platform: 'safari-tab' });
      var { container } = render(<Safari7DayModal />);
      var said = container.querySelector('.sh-modal-text').textContent;
      act(() => { screen.getByRole('button', { name: 'Show me how' }).click(); });
      return said + screen.getByRole('dialog').textContent;
    }
    const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';

    afterEach(() => {
      Object.defineProperty(navigator, 'userAgent', { value: IPHONE, configurable: true });
      delete /** @type {any} */ (navigator).maxTouchPoints;
    });

    it('an iPad (a Macintosh with a touch screen) gets the Home Screen steps', () => {
      var text = _openInstructions(MAC, 5);
      expect(text).toContain('Tap Add to Home Screen');
      expect(text).not.toContain('Dock');
    });

    it('a Mac (no touch) gets File > Add to Dock', () => {
      var text = _openInstructions(MAC, 0);
      expect(text).toContain('Choose Add to Dock');
      expect(text).not.toContain('Home Screen');
    });
  });

  it('registers with useModalRegistry', () => {
    _report = _makeReport({ safariGateBlocked: true });
    render(<Safari7DayModal />);
    expect(/** @type {any} */ (globalThis).useModalRegistry).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'safari-7day-modal', active: true })
    );
  });
});

describe('IosPwaWelcomeCard', () => {
  it('renders nothing when platform is not safari-pwa', () => {
    _report = _makeReport({ platform: 'chrome' });
    var { container } = render(<IosPwaWelcomeCard onBringOver={() => {}} />);
    expect(container.querySelector('.sh-welcome-card')).toBeNull();
  });

  it.each([
    ['a highlight', () => AnnotationStore.replaceAll(/** @type {any} */ ({ 'vol-two:1': [{ id: 'a1', type: 'highlight' }] }))],
    ['a bookmark', () => BookmarkStore.replaceAll(/** @type {any} */ ([{ id: 'b1', hlKey: 'vol-two:1' }]))],
    ['a journal entry', () => JournalStore.replaceAll(/** @type {any} */ ({ list: [{ id: 'j1', created: 1 }] }))],
    ['a note', () => NoteStore.replaceAll(/** @type {any} */ ({ g1: { id: 'g1', text: 'x' } }))],
  ])('renders nothing on safari-pwa when the reader already has %s', (_what, seed) => {
    _report = _makeReport({ platform: 'safari-pwa' });
    seed();
    var { container } = render(<IosPwaWelcomeCard onBringOver={() => {}} />);
    expect(container.querySelector('.sh-welcome-card')).toBeNull();
  });

  it('an empty journal ({ list: [] }) and empty maps are not data: the card shows', () => {
    _report = _makeReport({ platform: 'safari-pwa' });
    AnnotationStore.replaceAll(/** @type {any} */ ({ 'vol-two:1': [] }));
    var { container } = render(<IosPwaWelcomeCard onBringOver={() => {}} />);
    expect(container.querySelector('.sh-welcome-card')).not.toBeNull();
  });

  it('renders nothing while a data store has not really loaded (degraded reads as empty, not as no data)', () => {
    _report = _makeReport({ platform: 'safari-pwa' });
    /** @type {any} */ (JournalStore)._state = 'degraded';
    var { container } = render(<IosPwaWelcomeCard onBringOver={() => {}} />);
    expect(container.querySelector('.sh-welcome-card')).toBeNull();
  });

  it('renders nothing when safari-pwa but already welcomed', () => {
    _report = _makeReport({ platform: 'safari-pwa' });
    localStorage.setItem('vot-ios-pwa-welcomed', '1');
    var { container } = render(<IosPwaWelcomeCard onBringOver={() => {}} />);
    expect(container.querySelector('.sh-welcome-card')).toBeNull();
  });

  it('renders nothing when localStorage throws (it could not remember a skip)', () => {
    _report = _makeReport({ platform: 'safari-pwa' });
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('SecurityError'); });
    try {
      var { container } = render(<IosPwaWelcomeCard onBringOver={() => {}} />);
      expect(container.querySelector('.sh-welcome-card')).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('renders welcome card when safari-pwa + empty + not welcomed', () => {
    _report = _makeReport({ platform: 'safari-pwa' });
    var { container } = render(<IosPwaWelcomeCard onBringOver={() => {}} />);
    expect(container.querySelector('.sh-welcome-card')).not.toBeNull();
    expect(container.querySelector('.sh-modal-title').textContent).toBe('Welcome to VOTReader');
    const dialog = screen.getByRole('dialog', { name: 'Welcome to VOTReader' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('"skip" remembers itself in its own key, hides the card, and leaves vot-state exactly as it was', () => {
    _report = _makeReport({ platform: 'safari-pwa' });
    const before = JSON.parse(JSON.stringify(StateStore.get()));
    var { container } = render(<IosPwaWelcomeCard onBringOver={() => {}} />);
    var skipBtn = Array.from(container.querySelectorAll('.sh-modal-btn')).find(
      (b) => b.textContent.includes('new here')
    );
    act(() => { /** @type {HTMLElement} */ (skipBtn).click(); });
    expect(container.querySelector('.sh-welcome-card')).toBeNull();
    expect(localStorage.getItem('vot-ios-pwa-welcomed')).toBe('1');
    // set('ios-pwa-welcomed', true) on the real StateStore would have made vot-state a string,
    // losing the reader's tabs, settings and read marks.
    expect(StateStore.get()).toEqual(before);
    cleanup();
    var again = render(<IosPwaWelcomeCard onBringOver={() => {}} />);
    expect(again.container.querySelector('.sh-welcome-card')).toBeNull();
  });

  it('"import" remembers itself, leaves vot-state alone and calls onBringOver', () => {
    _report = _makeReport({ platform: 'safari-pwa' });
    const before = JSON.parse(JSON.stringify(StateStore.get()));
    var nav = vi.fn();
    var { container } = render(<IosPwaWelcomeCard onBringOver={nav} />);
    var importBtn = Array.from(container.querySelectorAll('.sh-modal-btn')).find(
      (b) => b.textContent.includes('Bring my data')
    );
    act(() => { /** @type {HTMLElement} */ (importBtn).click(); });
    expect(localStorage.getItem('vot-ios-pwa-welcomed')).toBe('1');
    expect(StateStore.get()).toEqual(before);
    expect(nav).toHaveBeenCalled();
  });

  it('registers with useModalRegistry when visible', () => {
    _report = _makeReport({ platform: 'safari-pwa' });
    render(<IosPwaWelcomeCard onBringOver={() => {}} />);
    expect(/** @type {any} */ (globalThis).useModalRegistry).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ios-pwa-welcome', active: true })
    );
  });
});
