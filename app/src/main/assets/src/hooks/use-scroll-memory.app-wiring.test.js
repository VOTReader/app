// @ts-nocheck — reads app.jsx source (node fs), like use-nav.app-wiring.test.js.
/* heart-3 review (2026-12-02): useScrollMemory tells a tab switch from an in-tab nav by tab object identity and
   files a switch's unsaved place into the tab being LEFT through setTabs. Both come from App(); a call that drops
   either falls back to the index compare (the Undo-into-the-same-index loss) or commits nothing on a switch. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { landingMade, scrollKeyForTabWith } from '../utils/scroll-key.js';
import { placesUnder, registerReadingList } from '../utils/reading-list.js';

describe('App() useScrollMemory wiring (heart-3)', () => {
  it('hands the hook setTabs and tabs', () => {
    const app = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app.jsx'), 'utf8');
    const at = app.indexOf('useScrollMemory({');
    expect(at).toBeGreaterThan(-1);
    const call = app.slice(at, app.indexOf('});', at));
    expect(call).toMatch(/setTabs:\s*tabState\.setTabs/);
    expect(call).toMatch(/\btabs\b(?!\w)/);
  });
});

/* App() cannot be rendered here, so its Back from Settings, Library, History (goNavOrigin) runs as it stands in the
   source, with a tab and setters of the test's own. */
describe('App() goNavOrigin: a landing is made once', () => {
  const page = { screen: 'bible-ch', bookId: 'john', chapterNum: 3, letterId: null, studyId: null, studyChapterId: null };
  const anchor = { type: 'verse', verses: [16] };
  const backFromSettings = (/** @type {any} */ scrollPositions, plan = {}) => {
    const app = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app.jsx'), 'utf8');
    const at = app.indexOf('const goNavOrigin = () => {');
    expect(at).toBeGreaterThan(-1);
    let tab = /** @type {any} */ ({ ...page, screen: 'settings', surpriseAnchor: anchor, scrollPositions, ...plan });
    const set = (/** @type {string} */ k) => (/** @type {any} */ v) => { tab = { ...tab, [k]: v }; };
    const own = {
      navOriginRef: { current: page }, landingMade, placesUnder, COL_BY_LETTER_SC: new Map(),
      // The phone's Back keeps the first render's goNavOrigin for good (use-android-back.js): that render's own updateActiveTab
      // writes to the tab that stood open then, the host to the one on screen (use-page-turns.js).
      updateActiveTab: () => {}, readingHost: () => ({ patch: (/** @type {any} */ f) => { tab = { ...tab, ...f(tab) }; } }),
      setNavOrigin: set('navOrigin'), setScreen: set('screen'), setBookId: set('bookId'), setChapterNum: set('chapterNum'),
      setLetterId: set('letterId'), setStudyId: set('studyId'), setStudyChapterId: set('studyChapterId'),
    };
    new Function(...Object.keys(own), app.slice(app.indexOf('{', at) + 1, app.indexOf('\n  };', at)))(...Object.values(own));
    return tab;
  };

  it('the chapter a bookmark or a search opened at a verse comes back where it was read to', () => {
    const tab = backFromSettings({ [scrollKeyForTabWith(page, new Map())]: { y: 3163 } });
    expect(tab.screen).toBe('bible-ch');
    expect(tab.surpriseAnchor).toEqual({ ...anchor, landed: true });
  });

  it('in a reading plan by the place that page has there: the plan\'s own page, one a verse opened, one Search opened', () => {
    registerReadingList('plan', (id) => /** @type {any} */ ({ id, next: () => null, prev: () => null }));
    const at = { y: 3163 }, made = { ...anchor, landed: true };
    const own = { listId: 'plan:p1:0', listAt: 'john:3' }, look = { listId: 'plan:p1:0', listAt: 'genesis:16' };
    const side = { ...look, fromLetterStack: [{ sourceScreen: 'bible-ch', sourceBookId: 'genesis', sourceChapterNum: 16 }] };
    expect(backFromSettings({ 'plan:p1:0/john-3': at }, own).surpriseAnchor).toEqual(made);
    expect(backFromSettings({ 'plan:p1:0/side/john-3': at }, side).surpriseAnchor).toEqual(made);
    expect(backFromSettings({ 'john-3': at }, look).surpriseAnchor).toEqual(made);
    expect(backFromSettings({ 'john-3': at }, side).surpriseAnchor).toBe(anchor);   // that place is his own reading's, before the plan
  });

  it('one left before it stood at its verse still opens there', () => {
    expect(backFromSettings({}).surpriseAnchor).toBe(anchor);
    expect(backFromSettings({ [scrollKeyForTabWith(page, new Map())]: { y: 900, onWay: true } }).surpriseAnchor).toBe(anchor);
  });
});
