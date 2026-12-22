/* SettingsScreen — the two rows the tour names, by the words the reader sees elsewhere.
   ─────────────────────────────────────────────────────────────────────────
   RED 2026-09-10 (settings-builder, Orchestrator's ruling on the review). The dice had two names:
   the Home button says "Surprise Me" and the Settings row said "Random Letter Button", so a reader
   sent here by the tour ("the Surprise Me button on Home") would not find it. And "Reading Position
   Dot — a pulsing gold dot" describes the marker's shape, which the resume-icon branch changes to a
   bookmark ribbon; the row now names what it DOES and fits both. The Find box must still reach the
   marker row by its new word. WS2 settings (U 8.7): the names are sentence case now. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { setupSettingsGlobals, teardownSettingsGlobals, renderSettings, row, rowLabels } from './settings-harness.jsx';

beforeEach(() => { setupSettingsGlobals(); });
afterEach(() => { cleanup(); teardownSettingsGlobals(); });

describe('SettingsScreen — the dice and the reading marker rows carry their on-screen names', () => {
  it('the dice row is "Surprise me button", the name the Home button shows; "Random Letter Button" is gone', () => {
    renderSettings();
    expect(row('Surprise me button')).toBeTruthy();
    expect(rowLabels()).not.toContain('Random Letter Button');
  });

  // product-8 (audit 11-23): the line names the button by its own words, not by a shape ("A dice").
  it('the Surprise me line says Surprise me, not "A dice"', () => {
    renderSettings();
    const desc = row('Surprise me button').querySelector('.settings-row-desc').textContent;
    expect(desc).toBe('On the Read tab. It opens a chapter or letter picked by chance.');
    expect(desc).not.toMatch(/dice/i);
  });

  it('the marker row is "Reading position marker" and says what it does, not what shape it is', () => {
    renderSettings();
    const r = row('Continue button');
    expect(r).toBeTruthy();
    expect(rowLabels()).not.toContain('Reading Position Dot');
    const desc = r.querySelector('.settings-row-desc').textContent;
    expect(desc).toMatch(/where you left off/);
    expect(desc).toMatch(/top bar/);
    expect(desc).not.toMatch(/\bdot\b/i);
  });

  /* search200 UX D7: the row said the marker "follows you the moment you open any chapter or letter", but one
     opened from a search is a look and moves nothing until the reader reads it (utils/search-visit.js
     SEARCH_LOOK_MS). */
  it('D7: the marker row no longer promises it follows the moment you open a page', () => {
    renderSettings();
    const r = row('Continue button');
    const desc = r.querySelector('.settings-row-desc').textContent;
    expect(desc).not.toMatch(/the moment you open/);
    // WS2 settings: the row carries the design's short line (U 8.7)
    expect(desc).toBe('In the top bar. It takes you back to where you left off.');
  });

  it('typing "marker" into Find settings still reaches the row, with its place', () => {
    renderSettings({}, {}, { expandGroups: false });
    fireEvent.change(screen.getByLabelText('Find settings'), { target: { value: 'marker' } });
    const r = row('Continue button');
    expect(r).toBeTruthy();
    expect(r.querySelector('.ws2-place').textContent).toBe('Reading · Your place');
  });
});

// product-settings-n1 (audit 11-23): History off also takes Continue off the Read tab (HomeScreen) and the
// recent searches (SearchScreen); the row says so, so turning it off holds no surprise.
describe('SettingsScreen — the History row says what turning it off also hides', () => {
  it('names Continue and recent searches', () => {
    renderSettings();
    const desc = row('History').querySelector('.settings-row-desc').textContent;
    expect(desc).toBe('The chapters and letters you have opened. Off also hides Continue on the Read tab and your recent searches.');
  });
});

// #24 (held4): a reader who never chose a text size starts at the phone's own. 2026-12-22: that was a paragraph under
// the slider, there for everybody; now it is said beside the number, while the size is the phone's.
describe('SettingsScreen — the text size says when it is the phone’s own', () => {
  const value = () => document.querySelector('.txtsize-value').textContent;
  afterEach(() => { delete (/** @type {any} */ (window)).AndroidBridge; vi.restoreAllMocks(); });
  const apk = (/** @type {any} */ bridge) => { /** @type {any} */ (globalThis).PlatformBridge.isAndroid = true; /** @type {any} */ (window).AndroidBridge = bridge; };
  it('in the APK, at the size the phone asked for', () => {
    apk({ getFontScale: () => 1.3 });
    renderSettings({ fontScale: '1.3' });
    expect(value()).toBe('130% · Your phone’s own size');
  });
  it('not once the reader has chosen another', () => {
    apk({ getFontScale: () => 1.3 });
    renderSettings({ fontScale: '1.5' });
    expect(value()).toBe('150%');
  });
  it('nothing about the phone at the standard size, or where the phone cannot be read', () => {
    apk({ getFontScale: () => 1 });
    renderSettings();
    expect(value()).toBe('Standard · 100%');
    cleanup();
    apk({});
    renderSettings({ fontScale: '1.2' });
    expect(value()).toBe('120%');
  });
});
