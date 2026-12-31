// @ts-nocheck — the harness installs free-var globals for this screen
/* SettingsScreen — the auto-scroll disclosure contract.
   ═══════════════════════════════════════════════════════════════════════
   Rendering this screen at all requires 73 runtime globals; ./settings-
   harness.jsx pays that cost once so assertions here stay cheap. The rows
   under test are the REAL SettingsRow / SelectField components, so this
   fails if their markup or wiring rots — not just if the gate does.

   WHAT IT PINS: the screen's rows, their writes, the find, and the
   dependency gates that still unmount (Search's sub-settings, Restored
   names, Follow the voice). WS2 settings (st-auto): auto-scroll's rows
   are always shown now, so its old collapse contract is gone. */

import { OfflineAudio } from '../../utils/offline-audio.js';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import 'fake-indexeddb/auto';
import { screen, cleanup, fireEvent, within, act, waitFor } from '@testing-library/react';
import {
  setupSettingsGlobals, teardownSettingsGlobals, renderSettings, rowLabels, row,
  groupHeads, groupHead, groupRowLabels, fakeAudioLibrary,
} from './settings-harness.jsx';
import { classifyV3ImportBegin as realClassifyV3 } from '../../utils/backup-android.js';
import { showToast as realShowToast, hideToast as realHideToast, _resetToasts } from '../../utils/toast.js';
import { passageLinkFor, wordsPicked } from '../../utils/passage-link.js';

beforeEach(() => {
  setupSettingsGlobals();
  if (!window.matchMedia) {
    /** @type {any} */ (window).matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  }
});
afterEach(() => { cleanup(); teardownSettingsGlobals(); vi.restoreAllMocks(); });

const slider = (label) => document.querySelector(`input[type="range"][aria-label*="${label}"]`);

describe('Mark as Read loads the studies it counts (mw17 A09.3)', () => {
  it('opening the group loads Matthew and the Bible studies, and the Studies rows fill in when they land', async () => {
    let landStudies;
    window.loadBibleStudies = vi.fn(() => new Promise((r) => { landStudies = r; }));
    window.__loadMatthewCorpus = vi.fn(() => Promise.resolve());
    const STUDIES = { id: 'studies', label: 'Studies', genres: [{ label: 'Bible/Letter Studies', books: [{ id: 'bible-study-purity', label: 'Purity', total: 7 }] }] };
    window.buildProgressGroups = () => (window.BIBLE_STUDIES ? [STUDIES] : []);
    try {
      renderSettings({ markAsRead: true }, {}, { expandGroups: false });
      fireEvent.click(groupHead('Reading progress'));
      expect(window.loadBibleStudies).toHaveBeenCalledTimes(1);
      expect(window.__loadMatthewCorpus).toHaveBeenCalledTimes(1);
      const studiesSection = () => [...document.querySelectorAll('.progress-section-toggle')].find((t) => /Studies/.test(t.textContent));
      expect(studiesSection()).toBeUndefined();
      window.BIBLE_STUDIES = [{ slug: 'purity' }];
      await act(async () => { landStudies(); });
      await waitFor(() => expect(studiesSection().textContent).toMatch(/0 of 7/));
    } finally {
      delete window.loadBibleStudies;
      delete window.__loadMatthewCorpus;
      delete window.BIBLE_STUDIES;
    }
  });
});

/* WS2 settings (st-find): the find draws only the ROWS that match every typed word (by the start of a word), each
   with its place above its name; no group heads while finding. */
const foundPlaces = () => [...document.querySelectorAll('[data-found] .ws2-place')].map((p) => p.textContent);
const findSettings = (value) => fireEvent.change(screen.getByLabelText('Find a setting'), { target: { value } });

describe('settings filter and lazy progress', () => {
  it('finds backup settings as rows with their place, then the clear restores the root', () => {
    renderSettings({}, {}, { expandGroups: false });
    findSettings('backup');
    expect(groupHeads()).toHaveLength(0);
    expect(row('Check a backup file')).toBeTruthy();
    for (const place of foundPlaces()) expect(place).toMatch(/^Your data/);
    expect(screen.getByRole('status').textContent).toBe(foundPlaces().length + ' settings');
    // The Also section offers the backup itself, and the big backup card stays out of the found rows (WS5, mock st-find).
    expect(screen.getByRole('button', { name: /^Back up now/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back up now' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(groupHeads()).toHaveLength(8);   // the root's eight group rows
    expect(groupHead('Appearance').getAttribute('aria-expanded')).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('Find a setting'));
  });

  it('"a" does not match every row; "keep" and "marker" find their rows', () => {
    renderSettings();
    const all = rowLabels().length;
    cleanup();
    renderSettings({}, {}, { expandGroups: false });
    findSettings('a');
    expect(rowLabels().length).toBeGreaterThan(0);
    expect(rowLabels().length).toBeLessThan(all);
    findSettings('keep');
    expect(row('Keep screen on while reading')).toBeTruthy();
    expect(row('Keep screen on while reading').querySelector('.ws2-place').textContent).toBe('Reading · The page');
    expect(row('Chapter titles')).toBeUndefined();
    findSettings('marker');
    expect(row('Continue button')).toBeTruthy();
    expect(row('Bible translation')).toBeUndefined();
  });

  it('finds the Show me around door by "tour", so a lost reader can get the tour back through the find box', () => {
    // RED on 47355cc1: matchesGroup('help') threw on SETTINGS_TOPICS['help'] for any query; the
    // defensive `|| []` would have hidden Help from every search instead.
    renderSettings({}, {}, { expandGroups: false });
    findSettings('tour');
    expect(groupHeads()).toHaveLength(0);
    expect(foundPlaces()).toEqual(['Help']);
    expect(screen.getByRole('button', { name: 'Show me around' })).toBeTruthy();
  });

  it('handles hyphenated queries and explains no results', () => {
    renderSettings({}, {}, { expandGroups: false });
    findSettings('read-along');
    expect(row('Highlight the words')).toBeTruthy();
    expect(row('Follow the voice')).toBeTruthy();
    for (const place of foundPlaces()) expect(place).toMatch(/^Listening · /);
    expect(foundPlaces().filter((p) => p === 'Listening · Read-along')).toHaveLength(3);
    findSettings('nothing-matches-this');
    expect(foundPlaces()).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toContain('No settings match');
  });

  it('offers to search the library for the typed words when the screen can', () => {
    const onSearchLibrary = vi.fn();
    renderSettings({}, { onSearchLibrary }, { expandGroups: false });
    findSettings('mercy');
    fireEvent.click(screen.getByRole('button', { name: /^Search for “mercy”/ }));
    expect(onSearchLibrary).toHaveBeenCalledWith('mercy');
  });

  it('does not load corpora for Appearance; opens them for Mark as Read', () => {
    window.__loadVotCorpus = vi.fn(() => Promise.resolve());
    window.__loadBibleCorpus = vi.fn(() => Promise.resolve());
    try {
      renderSettings({}, {}, { expandGroups: false });
      fireEvent.click(groupHead('Appearance'));
      expect(window.__loadVotCorpus).not.toHaveBeenCalled();
      expect(window.__loadBibleCorpus).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }));
      fireEvent.click(groupHead('Reading progress'));
      expect(window.__loadVotCorpus).toHaveBeenCalledTimes(1);
      expect(window.__loadBibleCorpus).toHaveBeenCalledTimes(1);
    } finally {
      delete window.__loadVotCorpus;
      delete window.__loadBibleCorpus;
    }
  });
});

describe('harness', () => {
  it('renders the whole screen with the real row components', () => {
    renderSettings();
    expect(screen.getByTestId('screen-layout')).toBeTruthy();
    expect(rowLabels()).toContain('Auto-scroll button on reading pages');
    expect(rowLabels().length).toBeGreaterThan(10);
  });
});

describe('settings preference folio', () => {
  it('summarizes the current visual reading choices', () => {
    renderSettings(
      { fontScale: '1.5', fontStyle: 'literata' },
      { theme: 'light' },
      { expandGroups: false }
    );
    // The header strip retired 2026-09-25: the Appearance group's line carries its current values.
    const summary = document.querySelector('[data-settings-group="appearance"] .settings-group-sub');
    expect(summary.textContent).toContain('Light');
    expect(summary.textContent).toContain('150%');
    expect(summary.textContent).toContain('Literata');
  });

  it('switches to the single-column large-type flow at 180% and above', () => {
    renderSettings({ fontScale: '1.75' }, {}, { expandGroups: false });
    expect(document.querySelector('.settings-screen').classList.contains('settings-large-type')).toBe(false);
    cleanup();
    renderSettings({ fontScale: '1.8' }, {}, { expandGroups: false });
    expect(document.querySelector('.settings-screen').classList.contains('settings-large-type')).toBe(true);
  });

  it('connects each expanded group header to its mounted body', () => {
    renderSettings({}, {}, { expandGroups: false });
    fireEvent.click(groupHead('Appearance'));
    const controlledId = groupHead('Appearance').getAttribute('aria-controls');
    expect(controlledId).toBe('settings-group-appearance');
    expect(document.getElementById(controlledId)).toBeTruthy();
  });
});

/* WS2 settings (st-auto): the auto-scroll rows NO LONGER vanish while auto-scroll is off. The pill switch, the speed,
   Go on to the next page and Wait before going on are always shown, and each control writes its own key. */
describe('auto-scroll settings (every row always shown)', () => {
  const speedRow = () => document.querySelector('.ws2-speed');

  it('shows every auto-scroll row whatever the switches say', () => {
    for (const settings of [{ autoScroll: false }, { autoScroll: true }, { autoScroll: false, autoScrollNext: true }, { autoScroll: true, autoScrollNext: true }]) {
      renderSettings(settings);
      expect(row('Auto-scroll button on reading pages')).toBeTruthy();
      expect(speedRow()).toBeTruthy();
      expect(row('Continue to the next page')).toBeTruthy();
      expect(row('Wait before the next page')).toBeTruthy();
      cleanup();
    }
  });

  it('the row count does not change with the switches', () => {
    const seen = [];
    renderSettings({ autoScroll: false }); seen.push(rowLabels().length); cleanup();
    renderSettings({ autoScroll: true }); seen.push(rowLabels().length); cleanup();
    renderSettings({ autoScroll: true, autoScrollNext: true }); seen.push(rowLabels().length);
    expect(seen[1]).toBe(seen[0]);
    expect(seen[2]).toBe(seen[0]);
  });

  it('each control writes its own key, even with auto-scroll off', () => {
    const onToggle = vi.fn();
    const onSetting = vi.fn();
    renderSettings({ autoScroll: false, autoScrollLpm: '16', autoScrollEndMs: '2500' }, { onToggle, onSetting });
    fireEvent.click(within(row('Auto-scroll button on reading pages')).getByRole('switch'));
    expect(onToggle).toHaveBeenCalledWith('autoScroll');
    fireEvent.click(within(row('Continue to the next page')).getByRole('switch'));
    expect(onToggle).toHaveBeenCalledWith('autoScrollNext');
    fireEvent.change(slider('Auto-scroll speed'), { target: { value: '24' } });
    expect(onSetting).toHaveBeenLastCalledWith('autoScrollLpm', '24');
    fireEvent.click(screen.getByRole('button', { name: 'Faster' }));
    expect(onSetting).toHaveBeenLastCalledWith('autoScrollLpm', '17');
    fireEvent.click(screen.getByRole('button', { name: 'Slower' }));
    expect(onSetting).toHaveBeenLastCalledWith('autoScrollLpm', '15');
    fireEvent.click(within(row('Wait before the next page')).getByRole('button', { name: 'Longer wait' }));
    expect(onSetting).toHaveBeenLastCalledWith('autoScrollEndMs', '3000');
    fireEvent.click(within(row('Wait before the next page')).getByRole('button', { name: 'Shorter wait' }));
    expect(onSetting).toHaveBeenLastCalledWith('autoScrollEndMs', '2000');
  });

  // Sweep low (mw10): the pause slider's name said "in seconds" while it announced 3000 (ms), and
  // Text Size announced 1.5 where the row shows 150%. The pause is a stepper now, showing seconds.
  it('the pause stepper and the text-size slider show what they hold', () => {
    const { container } = renderSettings({ autoScrollEndMs: '3000', fontScale: '1.5' });
    expect(row('Wait before the next page').querySelector('.ui-stepper-value').textContent).toBe('3 s');
    expect(container.querySelector('input[aria-label="Text size"]').getAttribute('aria-valuetext')).toBe('150 percent');
  });

  // Sweep low (mw10): the Tabs row promised 999 reading places; the cap is 50 (use-tab-actions MAX_TABS).
  it('the Tabs row states the real tab cap', () => {
    renderSettings({});
    expect(screen.queryByText(/up to 999/)).toBeNull();
    expect(row('Tabs').querySelector('.settings-row-desc').textContent).toMatch(/^Keep up to 50 pages/);
  });
});

/* Read-along. Two keys, both default ON, and the SAME disclosure discipline:
   with no sentence wash there is nothing to follow, so the scroll row is
   unmounted rather than greyed. Behaviour lives in
   ui/components/ReadAlongHighlight.jsx (+ its own suite).
   These rows moved Reading → Listening (2026-08-09); the group-membership
   assertions live in the 'Listening group' block below. */
describe('read-along settings disclosure', () => {
  it('shows both rows checked when the settings have never been touched', () => {
    renderSettings();
    expect(row('Highlight the words')).toBeTruthy();
    expect(row('Follow the voice')).toBeTruthy();
    for (const label of ['Highlight the words', 'Follow the voice']) {
      expect(within(row(label)).getByRole('switch').getAttribute('aria-checked')).toBe('true');
    }
  });

  it('compat-floor-n2: without the CSS Highlight API (Safari before 17.2) neither row is offered; Turn the page stays', () => {
    const css = globalThis.CSS;
    const had = css && css.highlights;
    if (css) delete css.highlights;
    const H = globalThis.Highlight;
    delete globalThis.Highlight;
    try {
      renderSettings();
      expect(row('Highlight the words')).toBeUndefined();   // pre-fix: offered, and did nothing
      expect(row('Follow the voice')).toBeUndefined();
      expect(row('Turn the page with the audio')).toBeTruthy();
    } finally {
      if (css && had) css.highlights = had;
      if (H) globalThis.Highlight = H;
    }
  });

  it('COLLAPSES the follow row while the wash is off — even if follow was saved on', () => {
    renderSettings({ readAlongHighlight: false, readAlongFollow: true });
    expect(row('Highlight the words')).toBeTruthy();
    expect(row('Follow the voice')).toBeUndefined();
  });

  it('keeps the wash while only the follow-scroll is switched off', () => {
    renderSettings({ readAlongHighlight: true, readAlongFollow: false });
    expect(within(row('Highlight the words')).getByRole('switch').getAttribute('aria-checked')).toBe('true');
    expect(within(row('Follow the voice')).getByRole('switch').getAttribute('aria-checked')).toBe('false');
  });

  it('writes through the settings keys the reading views read', () => {
    const onToggle = vi.fn();
    renderSettings({}, { onToggle });
    fireEvent.click(within(row('Follow the voice')).getByRole('switch'));
    expect(onToggle).toHaveBeenCalledWith('readAlongFollow');
    fireEvent.click(within(row('Highlight the words')).getByRole('switch'));
    expect(onToggle).toHaveBeenCalledWith('readAlongHighlight');
  });
});

/* Sharing. Share opens VOTReader at the words, a copy names the page on the website (Corbin 2026-12-29), and each is
   set on its own, where he looks for it. */
describe('Copy & Share group', () => {
  const link = (/** @type {'share' | 'copy'} */ action) => screen.getByRole('button', { name: new RegExp('^When I ' + action + ', the link opens: ') });
  const at = (/** @type {string} */ what) => within(row('Open at the words you ' + what)).getByRole('switch');
  const says = () => [link('share').getAttribute('aria-label'), at('shared').getAttribute('aria-checked'), link('copy').getAttribute('aria-label'), at('copied').getAttribute('aria-checked')];

  it('a share opens VOTReader at the words, a copy the website', () => {
    renderSettings();
    expect(says()).toEqual(['When I share, the link opens: VOTReader', 'true', 'When I copy, the link opens: The website', 'false']);
    expect(groupHead('Sharing').textContent).toMatch(/Links open VOTReader, at the words you shared$/);
  });

  it('each says what is set for it and writes its own key', () => {
    const onToggle = vi.fn(), onSetting = vi.fn();
    renderSettings({ shareLink: 'site', linkHighlight: false, copyLink: 'app', copyHighlight: true }, { onToggle, onSetting });
    expect(says()).toEqual(['When I share, the link opens: The website', 'false', 'When I copy, the link opens: VOTReader', 'true']);
    expect(groupHead('Sharing').textContent).toMatch(/Links open the website$/);
    fireEvent.click(at('shared'));
    fireEvent.click(at('copied'));
    expect(onToggle.mock.calls.map((c) => c[0])).toEqual(['linkHighlight', 'copyHighlight']);
    fireEvent.click(link('share'));
    fireEvent.click(screen.getByRole('radio', { name: /^VOTReader/ }));
    fireEvent.click(link('copy'));
    fireEvent.click(screen.getByRole('radio', { name: /^The website/ }));
    expect(onSetting.mock.calls).toEqual([['shareLink', 'app'], ['copyLink', 'site']]);
  });

  // 2026-12-22: "Shared links open" needed a paragraph (the Bible has no page on the website; three ways to send the
  // other link once). The choice itself says where a Bible passage opens and what a friend without the app gets.
  it('the choice of link needs no paragraph under it', () => {
    renderSettings();
    expect(document.querySelector('[data-settings-group="share"] .ws1-note')).toBeNull();
    fireEvent.click(link('share'));
    expect(screen.getByRole('radio', { name: /^The website/ }).textContent).toContain('Bible passages still open in VOTReader');
    expect(screen.getByRole('radio', { name: /^VOTReader/ }).textContent).toContain('Anyone can read it in the browser');
  });

  // SHARE1 (Corbin 2026-11-12, "make it controllable"): When I copy and When I share each have From the
  // Scriptures and From the letters, and under each a preview drawn from the same function the real text is.
  it('previews what Copy and Share send, from the same function, for every choice and link setting', async () => {
    const { sharePreviewText, SHARE_PREVIEW_VERSE } = await import('./SettingsScreen.jsx');
    const site = 'https://www.thevolumesoftruth.com/The_Wide_Path';
    const app = 'https://votreader.github.io/app/the-wide-path?p=letter:the-wide-path:1';
    const cases = [
      [{}, 'copy', 'letter', '"The words you picked"\n\n' + site],
      [{}, 'share', 'letter', '"The words you picked"\n\n' + passageLinkFor('letter:the-wide-path:1', wordsPicked(0, ['The words you picked']))],
      [{ linkHighlight: false }, 'share', 'letter', '"The words you picked"\n\n' + app],
      [{ shareLink: 'site', linkHighlight: false, shareLetters: 'title' }, 'share', 'letter', '"The words you picked"\n\nThe Wide Path\n' + site],
      [{ copyLetters: 'citation' }, 'copy', 'letter', '"The words you picked"\n\nVolume Two, Letter 1: The Wide Path · 3/28/05\n' + site],
      [{ shareLetters: 'none' }, 'share', 'letter', 'The words you picked'],
      [{ shareLink: 'site' }, 'share', 'letter', '"The words you picked"\n\n' + site + '#:~:text=The%20words%20you%20picked'],
      [{ copyHighlight: true }, 'copy', 'letter', '"The words you picked"\n\n' + site + '#:~:text=The%20words%20you%20picked'],
      [{ copyLink: 'app' }, 'copy', 'letter', '"The words you picked"\n\n' + app],
    ];
    for (const [settings, action, kind, want] of cases) {
      expect(sharePreviewText(/** @type {any} */ (action), /** @type {any} */ (kind), settings), JSON.stringify(settings)).toBe(want);
    }
    // Scripture: the reference by default, its translation (the NKJV's words are never called another Bible's), its link (the app's: the Bible has no page on the site), nothing.
    expect(sharePreviewText('copy', 'scripture', {})).toMatch(/^"For God so loved the world that He gave His only begotten Son"\n\n\S.* 3:16$/);
    const g = /** @type {any} */ (globalThis), had = [g.TRANSLATION_OPTIONS, g.StateStore];
    g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'bsb', label: 'BSB' }];
    g.StateStore = { get: () => ({ settings: { translation: 'bsb' } }) };
    try {
      expect(sharePreviewText('share', 'scripture', { shareScripture: 'translation' })).toMatch(/ 3:16 \(NKJV\)$/);
      const link = 'https://votreader.github.io/app/john-3?p=bible:john:3:16';
      expect(sharePreviewText('share', 'scripture', {}).split('\n').pop()).toBe(passageLinkFor('bible:john:3:16', wordsPicked(0, [SHARE_PREVIEW_VERSE])));
      expect(sharePreviewText('share', 'scripture', { linkHighlight: false }).split('\n').pop()).toBe(link);
    } finally { [g.TRANSLATION_OPTIONS, g.StateStore] = had; }
    expect(sharePreviewText('copy', 'scripture', { copyScripture: 'none' })).toBe('For God so loved the world that He gave His only begotten Son');
    // The cards show exactly those texts, both kinds in each: one card while a copy is the same as a share, else one for each.
    for (const settings of [{ copyScripture: 'link', shareLink: 'site', linkHighlight: false }, {}]) {
      cleanup();
      const { container } = renderSettings(settings);
      const cards = Array.from(container.querySelectorAll('.ws2-share-preview'));
      expect(cards.length).toBe(Object.keys(settings).length ? 1 : 2);
      cards.forEach((card, i) => {
        const action = i === 0 ? 'share' : 'copy';
        const samples = Array.from(card.querySelectorAll('.ws2-share-sample')).map((el) =>
          Array.from(el.querySelectorAll('p')).map((p) => Array.from(p.childNodes).map((n) => n.textContent).join('\n')).join('\n\n'));
        expect(samples).toEqual([sharePreviewText(action, 'scripture', settings), sharePreviewText(action, 'letter', settings)]);
      });
    }
  });

  it('writes the four choices to their own keys', () => {
    const onSetting = vi.fn();
    renderSettings({}, { onSetting });
    // lw-check-a11y: each row is heard with its section (When I copy / When I share), so the two are told apart.
    const field = (/** @type {string} */ name) => screen.getAllByRole('button', { name: new RegExp('^When I (copy|share), ' + name + ': ') });
    expect(field('from the Bible').map((b) => b.getAttribute('aria-label'))).toEqual(['When I share, from the Bible: Reference and link', 'When I copy, from the Bible: Reference']);
    expect(field('from the letters').map((b) => b.getAttribute('aria-label'))).toEqual(['When I share, from the letters: Link', 'When I copy, from the letters: Link']);
    fireEvent.click(field('from the Bible')[0]);
    fireEvent.click(screen.getByRole('radio', { name: /^Reference and translation/ }));
    expect(onSetting).toHaveBeenCalledWith('shareScripture', 'translation');
    fireEvent.click(field('from the letters')[1]);
    fireEvent.click(screen.getByRole('radio', { name: /^Full citation and link/ }));
    expect(onSetting).toHaveBeenCalledWith('copyLetters', 'citation');
  });

  it('is found by "copy", "reference" and "citation"', () => {
    renderSettings({}, {}, { expandGroups: false });
    for (const word of ['copy', 'reference', 'citation', 'version']) {
      findSettings(word);
      expect(foundPlaces(), word).toEqual(expect.arrayContaining([expect.stringMatching(/^Sharing · When I (copy|share)/)]));
    }
  });

  it('is found by "share", "link" and "highlight"', () => {
    renderSettings({}, {}, { expandGroups: false });
    for (const word of ['share', 'link', 'highlight']) {
      findSettings(word);
      expect(foundPlaces(), word).toEqual(expect.arrayContaining([expect.stringMatching(/^Sharing · /)]));
    }
  });
});

/* Listening (2026-08-09). Everything that shapes what you HEAR moved into
   one group between Reading and Auto-Scroll: the two voice pickers left
   Reading, and the read-along pair left the comment that promised this.
   Default Speed is the one row with no settings key — it reads and writes
   AudioLibraryStore.rate, the same preference the listening desk writes. */
describe('Listening group', () => {
  const LISTENING_ROWS = ['Bible voice', 'Letter voice', 'Speed',
    'Highlight the words', 'Follow the voice'];

  it('houses every listening row, and Reading houses none of them', () => {
    renderSettings();
    const listening = groupRowLabels('Listening');
    const reading = groupRowLabels('Reading');
    for (const label of LISTENING_ROWS) {
      expect(listening).toContain(label);
      expect(reading).not.toContain(label);
    }
    // Reading kept its own rows — this was a move, not a transplant of the group.
    expect(reading).toContain('Bible translation');
    expect(reading).toContain('Chapter titles');
  });

  it('sits between Reading and Search, tabs and history', () => {
    renderSettings({}, {}, { expandGroups: false });
    const labels = groupHeads().map((h) => h.querySelector('.settings-section-label').textContent.trim());
    expect(labels.indexOf('Listening')).toBe(labels.indexOf('Reading') + 1);
    expect(labels.indexOf('Search, tabs and history')).toBe(labels.indexOf('Listening') + 1);
  });

  it('keeps the read-along disclosure discipline inside its new group', () => {
    renderSettings({ readAlongHighlight: false });
    expect(groupRowLabels('Listening')).toContain('Highlight the words');
    expect(groupRowLabels('Listening')).not.toContain('Follow the voice');
  });

  it('Songs kept on this phone: how many and how big, and Manage opens the Kept list (K1)', () => {
    teardownSettingsGlobals();
    const keep = {
      subscribe: () => () => {}, getVersion: () => 0, availability: () => 'ok',
      keptIds: () => ['aaaaaaaaaaa1', 'aaaaaaaaaaa2', 'bbbbbbbbbbb1'], missing: () => [], bytesOf: (ids) => ids.length * 47e6,
    };
    setupSettingsGlobals({ SongKeep: keep, formatSongBytes: (n) => Math.round(n / 1e6) + ' MB' });
    window.__openSongs = vi.fn();
    try {
      renderSettings();
      expect(groupRowLabels('Listening')).toContain('Songs on this phone');
      const button = within(row('Songs on this phone')).getByRole('button');
      expect(button.textContent).toContain('3 · 141 MB · Manage');
      fireEvent.click(button);
      expect(window.__openSongs).toHaveBeenCalledWith([{ k: 'list', v: 'kept' }], 'Settings');
    } finally { delete window.__openSongs; }
  });

  it('(K3) Your data does not claim the downloaded songs: they are the Downloads row’s', async () => {
    teardownSettingsGlobals();
    setupSettingsGlobals({
      useStorageInfo: () => ({ status: 'ready', usage: 5e8, quota: 2e9, persisted: true }),
      measureUserData: () => Promise.resolve({ total: 2e6, structured: 2e6, media: 0, mediaCount: 0 }),
    });
    renderSettings();
    await act(async () => { await Promise.resolve(); });
    expect(row('Your data').textContent).not.toContain('songs');
  });

  it('in a Safari tab the Protection row says what Safari does, not that the data is kept', async () => {
    teardownSettingsGlobals();
    setupSettingsGlobals({
      useStorageInfo: () => ({ status: 'ready', usage: 5e8, quota: 2e9, persisted: false, persistDenied: false, persistable: false, safariWeek: true }),
      measureUserData: () => Promise.resolve({ total: 2e6, structured: 2e6, media: 0, mediaCount: 0 }),
    });
    renderSettings();
    await act(async () => { await Promise.resolve(); });
    const protection = row('Protection');
    expect(protection.textContent).toContain('Safari may delete what you save here if you don’t open VOTReader for 7 days');
    expect(within(protection).getByText('Not protected', { exact: true })).toBeTruthy();
  });

  it('in the Home Screen app the Protection row does not say the browser may clear it', async () => {
    teardownSettingsGlobals();
    setupSettingsGlobals({
      useStorageInfo: () => ({ status: 'unavailable', usage: null, quota: null, persisted: false, persistDenied: false, persistable: false, safariWeek: false }),
      measureUserData: () => Promise.resolve({ total: 2e6, structured: 2e6, media: 0, mediaCount: 0 }),
    });
    const was = StorageHealth.getPlatform;
    StorageHealth.getPlatform = /** @type {any} */ (() => 'safari-pwa');
    try {
      renderSettings();
      await act(async () => { await Promise.resolve(); });
      expect(row('Protection').textContent).toContain('If you delete VOTReader from this phone, your data goes too, so keep a backup.');
      expect(row('Protection').textContent).not.toContain('by itself');
    } finally { StorageHealth.getPlatform = was; }
  });

  it('in Chrome on Android the Protection row does not call the data Protected: a nearly full phone is cleared all the same', async () => {
    const nav = /** @type {any} */ (navigator);
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36');
    const look = async (persisted = true) => {
      teardownSettingsGlobals();
      setupSettingsGlobals({
        useStorageInfo: () => ({ status: 'ready', usage: 5e8, quota: 2e9, persisted, persistDenied: false, persistable: false }),
        measureUserData: () => Promise.resolve({ total: 2e6, structured: 2e6, media: 0, mediaCount: 0 }),
      });
      const was = StorageHealth.getPlatform;
      StorageHealth.getPlatform = /** @type {any} */ (() => 'chrome');
      try {
        cleanup();
        renderSettings();
        await act(async () => { await Promise.resolve(); });
        return row('Protection').textContent;
      } finally { StorageHealth.getPlatform = was; }
    };
    try {
      expect(await look()).toContain('This browser may clear your data by itself.');            // no buckets: the copies would go too
      Object.defineProperty(nav, 'storageBuckets', { configurable: true, value: {} });
      const said = await look();
      expect(said).toContain('The automatic copies bring it back, all but photos and voice notes.');
      expect(said).not.toContain('Protected');
      expect(await look(false)).toContain('This browser may clear your data by itself.');       // not granted: the copies' place is not kept either
      ua.mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36');
      expect(await look()).toContain('Protected');
    } finally { ua.mockRestore(); delete nav.storageBuckets; }
  });

  it('the Protection row does not call an unbacked phone Saved: the APK has no persistence lever, so it says On this device', async () => {
    teardownSettingsGlobals();
    setupSettingsGlobals({
      useStorageInfo: () => ({ status: 'ready', usage: 5e8, quota: 2e9, persisted: false, persistDenied: false, persistable: false }),
      measureUserData: () => Promise.resolve({ total: 2e6, structured: 2e6, media: 0, mediaCount: 0 }),
    });
    renderSettings();
    await act(async () => { await Promise.resolve(); });
    const protection = row('Protection');
    expect(within(protection).queryByText('Saved', { exact: true })).toBeNull();
    expect(within(protection).getByText('On this phone', { exact: true })).toBeTruthy();
  });

  // product-9 (audit 11-23): the Wi-Fi and keep-ready switches have one home, the Downloads screen's "By themselves"
  // (ra6's switch, Corbin 2026-10-14, and dl-d5's), where a reader looks for them. Settings keeps no copy; its Downloads
  // row opens that screen, and finding "wifi" or "ready" in Settings lands on that row.
  it('Settings carries no copy of the download switches; its Downloads row is found by their words', () => {
    window.AndroidBridge = { offlineAudioState: () => '{}', offlineAudioWifiOnly: vi.fn() };
    window.__openDownloads = vi.fn();
    try {
      OfflineAudio._reset();
      renderSettings();
      const labels = groupRowLabels('Listening');
      expect(labels).not.toContain('Download only on Wi-Fi');
      expect(labels).not.toContain('Download the next 3');
      cleanup();
      renderSettings({}, {}, { expandGroups: false });
      findSettings('ready');
      expect(screen.queryAllByRole('button').filter((b) => /DownloadsNone yet$/.test(b.textContent)).length).toBeGreaterThan(0);
    } finally { delete window.AndroidBridge; delete window.__openDownloads; }
  });

  // hub 09:56: where the phone cannot tell Wi-Fi from mobile data (canTell false: a desktop or iPhone browser) Downloads
  // draws no switches, so their words must not lead there; the row's own words still find it.
  it('"wifi" finds the Downloads row only where its switches are drawn', () => {
    window.AndroidBridge = { offlineAudioState: () => '{}' };
    window.__openDownloads = vi.fn();
    // Two places draw the row (Listening and Your data); a found row's name leads with its place.
    const downloadRows = () => screen.queryAllByRole('button').filter((b) => /DownloadsNone yet$/.test(b.textContent));
    try {
      OfflineAudio._reset();
      renderSettings({}, {}, { expandGroups: false });
      findSettings('wifi');
      expect(downloadRows()).toHaveLength(0);
      findSettings('storage');
      expect(downloadRows()).toHaveLength(2);
      cleanup();
      Object.defineProperty(window.navigator, 'connection', { configurable: true, value: { type: 'wifi', addEventListener: vi.fn(), removeEventListener: vi.fn() } });
      renderSettings({}, {}, { expandGroups: false });
      findSettings('wifi');
      expect(downloadRows()).toHaveLength(2);
    } finally {
      Object.defineProperty(window.navigator, 'connection', { configurable: true, value: undefined });
      delete window.AndroidBridge; delete window.__openDownloads;
    }
  });

  // player-1025 (Corbin 10-25): "Make the 15s forward/backward button 10s by default, adjustable in settings (typed
  // number, or incremented)". Under Default Speed; − and + move by 5, a typed number is kept to 5-60.
  it('Skip length: 10 s by default, a stepper and a typed number, writing its own key', () => {
    const onSetting = vi.fn();
    renderSettings({}, { onSetting });
    const labels = groupRowLabels('Listening');
    expect(labels.indexOf('Skip length')).toBe(labels.indexOf('Speed') + 1);
    const r = row('Skip length');
    const box = within(r).getByRole('spinbutton', { name: 'Skip length in seconds' });
    expect(box.value).toBe('10');
    const said = r.querySelector('[aria-live="polite"]');
    expect(said.textContent).toBe('');
    fireEvent.click(within(r).getByRole('button', { name: 'Longer skip' }));
    expect(onSetting).toHaveBeenLastCalledWith('skipSeconds', 15);
    expect(said.textContent).toBe('15 seconds');   // access (12-23): the press said nothing to a screen reader
    fireEvent.click(within(r).getByRole('button', { name: 'Shorter skip' }));
    expect(onSetting).toHaveBeenLastCalledWith('skipSeconds', 5);
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '12' } });
    fireEvent.blur(box);
    expect(onSetting).toHaveBeenLastCalledWith('skipSeconds', 12);
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '500' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onSetting).toHaveBeenLastCalledWith('skipSeconds', 60);
    cleanup();
    renderSettings({ skipSeconds: 60 });
    expect(within(row('Skip length')).getByRole('button', { name: 'Longer skip' }).disabled).toBe(true);
  });

  // Downloads brief 3a, picture 18: the Downloads row, with what is on the phone, opens On this phone.
  it('Downloads says what is on the phone and opens On this phone', () => {
    window.AndroidBridge = { offlineAudioState: () => JSON.stringify({ items: [{ url: 'https://x.test/a.mp3', key: 'one:a', title: 'A', bytes: 251e6, savedAt: 1 }], totalBytes: 251e6, freeBytes: 10.7e9 }), offlineAudioWifiOnly: vi.fn() };
    window.__openDownloads = vi.fn();
    try {
      OfflineAudio._reset();
      renderSettings();
      const labels = groupRowLabels('Listening');
      expect(labels).toContain('Downloads');   // product-9: the Wi-Fi switch that sat under it now lives on the Downloads screen
      expect(row('Downloads').querySelector('.settings-row-desc').textContent).toBe('1 recording · 251 MB · 10.7 GB free');
      const btn = within(row('Downloads')).getByRole('button');
      fireEvent.click(btn);
      expect(window.__openDownloads).toHaveBeenCalledWith({ tab: 'phone' }, 'Settings');
    } finally { delete window.AndroidBridge; delete window.__openDownloads; }
  });

  it('no keep store on this browser, no Songs kept row', () => {
    renderSettings();
    expect(groupRowLabels('Listening')).not.toContain('Songs on this phone');
  });

  it('shows the speed the listening library already holds — no settings key', () => {
    teardownSettingsGlobals();
    setupSettingsGlobals({ AudioLibraryStore: fakeAudioLibrary(1.5) });
    renderSettings();   // settings object carries NO audioRate — deliberately
    expect(within(row('Speed')).getByRole('button', { name: /1.5/ })).toBeTruthy();
  });

  it('writes the chosen speed THROUGH to the library store', () => {
    teardownSettingsGlobals();
    const library = fakeAudioLibrary(1);
    setupSettingsGlobals({ AudioLibraryStore: library });
    const onSetting = vi.fn();
    renderSettings({}, { onSetting });
    fireEvent.click(within(row('Speed')).getByRole('button', { name: /1×/ }));
    fireEvent.click(screen.getByText('1.25×'));
    expect(library.getPlaybackRate()).toBe(1.25);
    // The row re-reads the store it just wrote — one source of truth, live.
    expect(within(row('Speed')).getByRole('button', { name: /1.25/ })).toBeTruthy();
    // …and no parallel settings key was invented for it.
    expect(onSetting).not.toHaveBeenCalled();
  });

  it('prefers the player, which retimes live playback AND persists', () => {
    teardownSettingsGlobals();
    const library = fakeAudioLibrary(1);
    const applied = [];
    setupSettingsGlobals({
      AudioLibraryStore: library,
      // The real AudioPlayer.setPlaybackRate writes this same store; the stub
      // stands in for "the player is loaded", which is what the row branches on.
      AudioPlayer: { setPlaybackRate: (r) => { applied.push(r); library.setPlaybackRate(r); } },
    });
    renderSettings();
    fireEvent.click(within(row('Speed')).getByRole('button', { name: /1×/ }));
    fireEvent.click(screen.getByText('2×'));
    expect(applied).toEqual([2]);
    expect(library.getPlaybackRate()).toBe(2);
  });

  it('shows a fine rate the desk left (1.37×) as the current choice beside the presets', () => {
    teardownSettingsGlobals();
    setupSettingsGlobals({ AudioLibraryStore: fakeAudioLibrary(1.37) });
    renderSettings();
    fireEvent.click(within(row('Speed')).getByRole('button', { name: /1\.37×/ }));
    // Presets still offered; the odd value is listed once, not lost or rounded away.
    expect(screen.getAllByText('1.37×').length).toBeGreaterThan(0);
    expect(screen.getByText('1.25×')).toBeTruthy();
  });

  it('hides the speed row entirely when the library store is absent', () => {
    teardownSettingsGlobals();
    setupSettingsGlobals({ AudioLibraryStore: undefined });
    renderSettings();
    // Hidden, not a lying "1×": with no store there is nothing to read or write.
    expect(row('Speed')).toBeUndefined();
    expect(row('Bible voice')).toBeTruthy();
  });
});

describe('mark-as-read section disclosure', () => {
  it('uses a keyboard-native disclosure button beside the separate Clear action', () => {
    teardownSettingsGlobals();
    setupSettingsGlobals({
      buildProgressGroups: () => [{
        id: 'scripture', label: 'Scriptures',
        genres: [{ label: 'Books', books: [{ id: 'genesis', label: 'Genesis', total: 50 }] }],
      }],
    });
    renderSettings({ markAsRead: true });

    const toggle = screen.getByRole('button', { name: /Scriptures\s*0 of 50/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Genesis')).toBeTruthy();
  });

  it('lets a partial-only reader clear saved positions even with zero read marks', () => {
    teardownSettingsGlobals();
    setupSettingsGlobals({
      buildProgressGroups: () => [{
        id: 'scripture', label: 'Scriptures',
        genres: [{ label: 'Books', books: [{ id: 'genesis', label: 'Genesis', total: 50 }] }],
      }],
      ReadingStatsStore: {
        subscribe: () => () => {}, getVersion: () => 0,
        get: () => ({ progress: { 'v1:genesis:1': { b: 3, c: [0], t: 1 } } }),
      },
    });
    const onClearBook = vi.fn();
    renderSettings({ markAsRead: true }, { onClearBook });
    fireEvent.click(screen.getByRole('button', { name: /Scriptures\s*0 of 50/ }));
    // Each Clear is named for what it clears (a11y pass 2026-11-01): the section's, then the book's.
    const clears = [screen.getByRole('button', { name: 'Clear Scriptures' }), screen.getByRole('button', { name: 'Clear Genesis' })];
    expect(clears.every((button) => !button.disabled)).toBe(true);
    fireEvent.click(clears[1]);
    expect(screen.getByText('Clear the read marks and saved places in “Genesis”?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, clear' }));
    expect(onClearBook).toHaveBeenCalledWith('genesis');
  });
});

describe('clearing a collection whose letters stand in another too', () => {
  it('the question says they are cleared in both; of any other it does not (12-25)', () => {
    teardownSettingsGlobals();
    setupSettingsGlobals({
      countReadFor: (/** @type {Record<string, any>} */ items, /** @type {string} */ bid) => Object.keys(items).filter((k) => k.startsWith('v1:' + bid + ':')).length,
      buildProgressGroups: () => [{
        id: 'vot', label: 'The Volumes of Truth',
        genres: [{ label: 'Letters', books: [{ id: 'holy-days', label: 'Regarding The Holy Days', total: 16 }, { id: 'volume-one', label: 'Volume One', total: 29 }] }],
      }],
    });
    renderSettings({ markAsRead: true }, { readItems: { 'v1:holy-days:unleavened': 1, 'v1:volume-one:x': 1 } });
    fireEvent.click(screen.getByRole('button', { name: /^The Volumes of Truth/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear Regarding The Holy Days' }));
    expect(screen.getByText('Clear the read marks and saved places in “Regarding The Holy Days”? Letters that stand in two places are cleared in both.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear Volume One' }));
    expect(screen.getByText('Clear the read marks and saved places in “Volume One”?')).toBeTruthy();
  });
});

describe('auto-scroll controls', () => {
  it('the speed slider is bounded to the transport’s real range', () => {
    renderSettings({ autoScroll: true, autoScrollLpm: '16' });
    const s = slider('Auto-scroll speed');
    expect(s.min).toBe('4');
    expect(s.max).toBe('40');
    expect(s.value).toBe('16');
  });

  // WS2 settings (st-auto): the wait is a "− 2.5 s +" stepper, half a second a step, 0 to 15 s.
  const waitValue = () => row('Wait before the next page').querySelector('.ui-stepper-value').textContent;
  const waitBtn = (name) => within(row('Wait before the next page')).getByRole('button', { name });

  it('the wait stepper spans no wait to a long sit, in half seconds', () => {
    const onSetting = vi.fn();
    renderSettings({ autoScroll: true, autoScrollNext: true, autoScrollEndMs: '2500' }, { onSetting });
    expect(waitValue()).toBe('2.5 s');
    fireEvent.click(waitBtn('Longer wait'));
    expect(onSetting).toHaveBeenLastCalledWith('autoScrollEndMs', '3000');
    cleanup();
    renderSettings({ autoScrollEndMs: '15000' });
    expect(waitBtn('Longer wait').disabled).toBe(true);
    expect(waitBtn('Shorter wait').disabled).toBe(false);
    cleanup();
    renderSettings({ autoScrollEndMs: '0' });
    expect(waitBtn('Shorter wait').disabled).toBe(true);
  });

  it('reads 0 as "None" rather than "0 s"', () => {
    renderSettings({ autoScroll: true, autoScrollNext: true, autoScrollEndMs: '0' });
    expect(waitValue()).toBe('None');
  });

  it('still renders a legacy preset dwell value from before the slider', () => {
    renderSettings({ autoScroll: true, autoScrollNext: true, autoScrollEndMs: '6000' });
    expect(waitValue()).toBe('6 s');
  });

  it('clamps a corrupt persisted speed instead of rendering it', () => {
    renderSettings({ autoScroll: true, autoScrollLpm: '9999' });
    expect(slider('Auto-scroll speed').value).toBe('40');
  });

  it('writes speed changes back through onSetting', () => {
    const onSetting = vi.fn();
    renderSettings({ autoScroll: true, autoScrollLpm: '16' }, { onSetting });
    fireEvent.change(slider('Auto-scroll speed'), { target: { value: '24' } });
    expect(onSetting).toHaveBeenCalledWith('autoScrollLpm', '24');
  });

  it('writes dwell changes back through onSetting', () => {
    const onSetting = vi.fn();
    renderSettings({ autoScroll: true, autoScrollNext: true, autoScrollEndMs: '9000' }, { onSetting });
    fireEvent.click(waitBtn('Shorter wait'));
    expect(onSetting).toHaveBeenCalledWith('autoScrollEndMs', '8500');
  });

  it('toggling auto-scroll goes through onToggle so the key stays canonical', () => {
    const onToggle = vi.fn();
    renderSettings({ autoScroll: false }, { onToggle });
    fireEvent.click(row('Auto-scroll button on reading pages').querySelector('.settings-toggle input[type="checkbox"]'));
    expect(onToggle).toHaveBeenCalledWith('autoScroll');
  });

  // WS2 settings (st-auto): the speed row reads "16 lines a minute"; Reset appears only off 16.
  it('offers Reset only when the value has moved off standard', () => {
    const onSetting = vi.fn();
    renderSettings({ autoScroll: true, autoScrollLpm: '16' });
    expect(row('16 lines a minute')).toBeTruthy();
    expect(row('16 lines a minute').querySelector('.txtsize-reset')).toBeNull();
    cleanup();
    renderSettings({ autoScroll: true, autoScrollLpm: '30' }, { onSetting });
    const reset = row('30 lines a minute').querySelector('.txtsize-reset');
    expect(reset).toBeTruthy();
    fireEvent.click(reset);
    expect(onSetting).toHaveBeenCalledWith('autoScrollLpm', '16');
  });

  it('the − and + around the speed slider stop at the transport’s ends', () => {
    renderSettings({ autoScrollLpm: '40' });
    expect(screen.getByRole('button', { name: 'Faster' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Slower' }).disabled).toBe(false);
    cleanup();
    renderSettings({ autoScrollLpm: '4' });
    expect(screen.getByRole('button', { name: 'Slower' }).disabled).toBe(true);
  });
});

/* ───────────────────────────────────────────────────────────────────────
   Wave-0 Settings fixes — P1-9 toggle names, .votbak copy, native-dialog
   removal, wipe-dialog registry. modalRegistry is a real global (vitest
   .setup installs it); _reset() between tests because it's a singleton.
   window.location is replaced for the WHOLE FILE — jsdom's own
   location.reload is non-configurable, but window.location itself is
   (sw-register.test.js precedent).
   FILE-LEVEL, not per-test, and NEVER RESTORED (NOISE-1 fix, 2026-08-09):
   the import-success and clear-all flows schedule `setTimeout(reload,
   600)`, and the tests that drive them don't await the timer — so any
   restore (per-test afterEach OR a file-end afterAll) reinstates the
   REAL Location while a reload deferral is still pending, and the timer
   then fires jsdom's actual navigate() during a later test or the env
   teardown (stack-traced to SettingsScreen.jsx's import-success timer;
   the only symptom was jsdom's "Not implemented: navigation to another
   Document" notice). A fresh stub per test keeps the reload-called
   assertions exact; the real Location is deliberately never reinstated —
   the file's jsdom environment is discarded after the last test, nothing
   after it needs a live Location, and leaving the stub is the only state
   in which a straggler timer is provably silent. SettingsScreen touches
   location ONLY via reload() (verified by grep), so no test here needs
   the real Location object either.
   ─────────────────────────────────────────────────────────────────────── */
beforeEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: { reload: vi.fn() } });
});

describe('P1-9 — every settings toggle has an accessible name', () => {
  it('all mounted toggle rows expose a switch whose name matches their row label', () => {
    renderSettings({ autoScroll: true, autoScrollNext: true }); // max rows mounted
    const switches = screen.getAllByRole('switch');
    const toggleInputs = [...document.querySelectorAll('.settings-toggle input')];
    // Every visual toggle is in the accessibility tree as a switch…
    expect(switches.length).toBe(toggleInputs.length);
    expect(switches.length).toBeGreaterThan(10); // the ~19 production rows
    // …and each one carries its row's label as its accessible name. Pre-fix
    // these announced as "checkbox, checked" with no name at all.
    for (const sw of switches) {
      // Row toggles carry .settings-row-label; the Top-Nav chips carry
      // .settings-chip-label — both must equal the switch's aria-label.
      const host = sw.closest('.settings-row, .settings-chip');
      const labelEl = host.querySelector('.settings-row-label, .settings-chip-label');
      const label = labelEl.textContent.trim();
      expect(label.length).toBeGreaterThan(0);
      expect(sw.getAttribute('aria-label')).toBe(label);
      expect(sw.getAttribute('aria-checked')).toMatch(/^(true|false)$/);
    }
  });
});

describe('the Problem log counts problems', () => {
  const withLog = (entries) => {
    teardownSettingsGlobals();
    setupSettingsGlobals({ PlatformBridge: {
      isAndroid: false, setKeepScreenOn: () => {}, saveToFile: () => {}, openExportSink: () => null, pickImportFile: () => null,
      clearGardenCache: () => {}, getCrashLog: () => JSON.stringify(entries),
    } });
    renderSettings();
    return row('Problem log').textContent;
  };
  const t = Date.now();

  // Grok's walk of the live app (12-25): a first start already said "3 entries", and every corpus that loaded added one.
  it('how long something took to load, or the first start itself, is none', () => {
    expect(withLog([{ t, lvl: 'I', tag: 'corpus', msg: 'vot 210ms' }, { t, lvl: 'I', tag: 'data-health', msg: 'database created fresh' }])).toMatch(/Empty$/);
  });

  it('warnings and errors are counted, and the last of them is the one it dates', () => {
    const said = withLog([{ t: t - 3 * 864e5, lvl: 'W', tag: 'store', msg: 'a' }, { t: t - 2 * 864e5, lvl: 'E', tag: 'render', msg: 'b' }, { t, lvl: 'I', tag: 'corpus', msg: 'vot 210ms' }]);
    expect(said).toMatch(/2 entries$/);
    expect(said).toMatch(/Last entry 2 days ago/);
  });
});

describe('Your data says little (Corbin 12-23, "only tight explanations")', () => {
  it('the backup card is one line, and Restore, Move and Check are their names', () => {
    renderSettings();
    const lines = [...document.querySelectorAll('.ws3-backup-line')].map((e) => e.textContent);
    expect(lines).toEqual(['Everything you made and set here, in one file. Send yourself a copy too, in case this phone is lost.']);
    for (const name of ['Restore from a backup', 'Move to a new phone', 'Check a backup file']) expect(row(name).querySelector('.settings-row-desc'), name).toBeNull();
  });
});

describe('v3 export manifest limit', () => {
  it('refuses to save a backup that no supported importer can restore', async () => {
    const build = vi.fn(async () => ({
      ok: true,
      manifest: { app: 'VOTReader', exportVersion: 3, stores: {}, media: [] },
      manifestBytes: 16 * 1024 * 1024 + 1,
      mediaEntries: [],
    }));
    const openExportSink = vi.fn(async () => ({ write: vi.fn(), close: vi.fn() }));
    const toast = vi.fn();
    teardownSettingsGlobals();
    setupSettingsGlobals({
      buildV3Manifest: build,
      showToast: toast,
      PlatformBridge: {
        isAndroid: false, setKeepScreenOn: () => {}, saveToFile: () => {},
        openExportSink, pickImportFile: () => null,
        clearGardenCache: () => {}, getCrashLog: () => '[]',
      },
    });
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));

    await vi.waitFor(() => expect(build).toHaveBeenCalledTimes(1));
    expect(openExportSink).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringMatching(/more than one backup can hold/),
    }));
  });

  /* storage-backup-2 follow-up: a store that could not save its newest change
     (failed IDB put, or hydration stuck at 'degraded') no longer blocks the
     export — the builder returns ok:true with that store on `problems`, and
     the backup goes out. The toast must caption it honestly rather than say a
     flat "Backup saved." The reader arrives here from StorageHealthBanner's
     "Export your data now", so an abort would have left them with nothing. */
  const exportWith = async (built, extra = {}) => {
    const build = vi.fn(async () => built);
    const toast = vi.fn();
    teardownSettingsGlobals();
    setupSettingsGlobals({
      ...extra,
      buildV3Manifest: build,
      showToast: toast,
      PlatformBridge: {
        isAndroid: false, setKeepScreenOn: () => {}, saveToFile: () => {},
        openExportSink: vi.fn(async () => ({ write: vi.fn(), close: vi.fn() })),
        pickImportFile: () => null, clearGardenCache: () => {}, getCrashLog: () => '[]',
      },
    });
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));
    await vi.waitFor(() => expect(build).toHaveBeenCalledTimes(1));
    toast.build = build;
    return toast;
  };
  const okManifest = (problems) => ({
    ok: true,
    manifest: { app: 'VOTReader', exportVersion: 3, stores: {}, media: [] },
    manifestBytes: 2048,
    mediaEntries: [],
    problems,
  });

  it('saves the backup and says what may be missing when a store could not save its newest change', async () => {
    const toast = await exportWith(okManifest(['vot-annotations']));
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringMatching(/Backup saved, but 1 recent change may be missing from it/),
    })));
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringMatching(/No backup was saved/),
    }));
  });

  it('plural when more than one store is behind', async () => {
    const toast = await exportWith(okManifest(['vot-annotations', 'vot-journal']));
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringMatching(/2 recent changes may be missing/),
    })));
  });

  it('lw-engine-17: with the saved library not open, Back up now says why there is nothing to back up, not "try again"', async () => {
    {
      const sh = {
        subscribe: () => () => {}, getSnapshot: () => ({ tier: 'ok' }), onWriteFailure: () => () => {},
        ensurePersistence: () => Promise.resolve(false), getPlatform: () => ({ name: 'web', persisted: false, privateMode: false }),
        getReport: () => ({ storesDegraded: true }), storeOpenRefused: () => true,
      };
      const toast = await exportWith({ ok: false, reason: 'read-failure', problems: ['vot-annotations', 'vot-notes'] }, { StorageHealth: sh });
      await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        text: expect.stringMatching(/Your data hasn’t loaded yet, so it can’t be backed up.*Free some space, then close the app and open it again/),
      })));
      expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringMatching(/vot-annotations|try again/i) }));
    }
  });

  /* lw-engine-17e on lw-data-15b: the "refused" flag is also set by a broken record and by a newer app's database
     (VersionError); those keep their own export (the unreadable route, the newer-version banner), never this session's
     copy in place of the library. */
  it('lw-engine-17e: only a library refused at open asks for the session-only export, not a broken record or a newer database', async () => {
    const shWith = (rep, unreadable) => ({
      subscribe: () => () => {}, getSnapshot: () => ({ tier: 'ok' }), onWriteFailure: () => () => {},
      ensurePersistence: () => Promise.resolve(false), getPlatform: () => ({ name: 'web', persisted: false, privateMode: false }),
      getReport: () => rep, storeOpenRefused: () => true, getStoresUnreadable: () => unreadable,
    });
    const asked = async (rep, unreadable) => {
      const toast = await exportWith(okManifest([]), { StorageHealth: shWith(rep, unreadable) });
      const opts = toast.build.mock.calls[0][0];
      cleanup();
      return !!opts.libraryNotOpened;
    };
    expect(await asked({ storesDegraded: true }, []), 'refused at open').toBe(true);
    expect(await asked({ storesDegraded: true }, ['vot-history']), 'a broken record').toBe(false);
    expect(await asked({ storesDegraded: true, versionTooNew: true }, []), 'a newer database').toBe(false);
    expect(await asked({ storesDegraded: false }, []), 'every store loaded').toBe(false);
  });

  it('lw-engine-17d: a backup of this session only says so, and how to put it back', async () => {
    const built = { ...okManifest([]), sessionOnly: ['vot-annotations', 'vot-notes'], unreadable: ['journal media'] };
    const toast = await exportWith(built);
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringMatching(/^This is not a full backup\. Your saved data couldn’t open, so only what you added since you opened the app is in it\. Once your data opens, restore this file and choose Add what is missing\./),
    })));
    // lw-engine-20: a session-only file is never called a saved backup, on any route.
    expect(toast.mock.calls.map((c) => String((c[0] && c[0].text) || c[0])).filter((t) => /Backup saved/.test(t))).toEqual([]);
  });

  /* lw-engine-19 (review LOW 4): a file the journal's photos and voice notes could not go into, or one of this session
     only, is not the whole backup, so it does not reset the backup reminders; a whole one does. */
  it('lw-engine-19: only a whole backup resets the backup reminders', async () => {
    const stamped = async (built) => {
      localStorage.removeItem('vot-last-export');
      const toast = await exportWith(built);
      await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringMatching(/^Backup saved|^This is not a full backup/) })));
      cleanup();
      return localStorage.getItem('vot-last-export') != null;
    };
    expect(await stamped({ ...okManifest([]), unreadable: ['journal media'] }), 'no photos or voice notes').toBe(false);
    expect(await stamped({ ...okManifest([]), sessionOnly: ['vot-notes'] }), 'one session only').toBe(false);
    expect(await stamped(okManifest([])), 'a whole backup').toBe(true);
  });

  it('stays a plain "Backup saved." when nothing is behind', async () => {
    const toast = await exportWith(okManifest([]));
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      text: 'Backup saved.',
    })));
  });
});

describe('wipe dialog — registered with the modal registry (Wave 0)', () => {
  beforeEach(() => modalRegistry._reset());

  const openWipeDialog = (props) => {
    renderSettings({}, props);
    fireEvent.click(screen.getByRole('button', { name: 'Delete all my data' }));
    expect(screen.getByText('Delete all your data?')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Delete all your data?' })).toBeTruthy();
  };

  it('registers while open and unregisters on Cancel', () => {
    openWipeDialog();
    expect(modalRegistry.peek() && modalRegistry.peek().id).toBe('settings-wipe-dialog');
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByText('Delete all your data?')).toBeNull();
    expect(modalRegistry.isAnyOpen()).toBe(false);
  });

  it('the field\'s hint is short enough to show whole at large text; its name still says what it is for', () => {
    openWipeDialog();
    const field = screen.getByLabelText('Type DELETE to confirm');
    // "Type DELETE to confirm" was cut to "Type DELETE to c..." from 150% on a 360 px phone (hub 11-28)
    expect(field.getAttribute('placeholder')).toBe('Type DELETE');
  });

  // lw-ui-19: at 180 % on a 360 x 800 phone, after Back up first, the longer result lines pushed the DELETE field and
  // Cancel below the dialog's fold, inside its scroll (lw-data-22 shots). The words scroll in a body of their own; the
  // field and the two buttons sit in a foot under it that never scrolls away, keyboard up or not.
  it('keeps the field, Cancel and Delete everything in a foot outside the scrolling words', () => {
    openWipeDialog();
    const dlg = screen.getByRole('dialog', { name: 'Delete all your data?' });
    const body = dlg.querySelector(':scope > .ws3-dialog-body');
    const foot = dlg.querySelector(':scope > .ws3-dialog-foot');
    expect(body).toBeTruthy();
    expect(foot).toBeTruthy();
    expect(body.contains(screen.getByText('Delete all your data?'))).toBe(true);
    expect(body.contains(document.getElementById('settings-wipe-text'))).toBe(true);
    expect(body.contains(screen.getByText('Back up first'))).toBe(true);
    expect(foot.contains(screen.getByLabelText('Type DELETE to confirm'))).toBe(true);
    expect(foot.contains(screen.getByText('Cancel'))).toBe(true);
    expect(foot.contains(screen.getByText('Delete everything'))).toBe(true);
  });

  it('the registry dismiss path (what Back/Escape calls) closes the dialog, not the screen', () => {
    const onBack = vi.fn();
    openWipeDialog({ onBack });
    // The dispatcher in use-android-back calls peek().dismiss() instead of
    // navigating when a modal is registered. Pre-fix the wipe dialog was in
    // NEITHER dismissal system, so Back navigated away underneath it.
    // (act(): the dismiss setState happens outside a React event.)
    act(() => { modalRegistry.peek().dismiss(); });
    expect(screen.queryByText('Delete all your data?')).toBeNull();
    expect(screen.getByTestId('screen-layout')).toBeTruthy();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('reports a completed clear via toast, never the native alert()', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const toastSpy = vi.fn();
    teardownSettingsGlobals();
    setupSettingsGlobals({ showToast: toastSpy });
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Delete all my data' }));
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
    fireEvent.click(screen.getByText('Delete everything'));
    await vi.waitFor(() => {
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'All your data is deleted. Reloading…' })
      );
    });
    expect(alertSpy).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(window.location.reload).toHaveBeenCalledTimes(1));
  });

  /* held4 (Corbin 11-28, the hub's ruling on "Clear all leaves downloaded audio"): "all" means all, and the reader
     sees the cost first. With downloads on the phone the confirm gains one switch, on by default, naming them and
     their real size; with none, the sheet is as it was. */
  describe('the downloaded-audio switch (held4)', () => {
    const downloads = (on = true) => {
      vi.spyOn(OfflineAudio, 'available').mockReturnValue(on);
      vi.spyOn(OfflineAudio, 'native').mockReturnValue(false);
      vi.spyOn(OfflineAudio, 'items').mockReturnValue(on ? [{ url: 'u1', key: 'k', title: 'Letter 1', bytes: 1.2e9 }] : []);
      vi.spyOn(OfflineAudio, 'totalBytes').mockReturnValue(on ? 1.2e9 : 0);
      vi.spyOn(OfflineAudio, 'songItems').mockReturnValue([]);
      return vi.spyOn(OfflineAudio, 'remove').mockImplementation(() => {});
    };
    afterEach(() => { vi.restoreAllMocks(); });
    const sw = () => screen.queryByRole('switch', { name: /^Downloaded recordings/ });

    it('with nothing downloaded there is no switch', () => {
      downloads(false);
      openWipeDialog();
      expect(sw()).toBeNull();
      expect(screen.getByRole('dialog').textContent).not.toMatch(/Downloaded recordings/);
    });

    it('with downloads it is on by default, names their size, and the words say they go', async () => {
      const remove = downloads(true);
      openWipeDialog();
      expect(sw()).toBeTruthy();
      expect(sw().checked).toBe(true);
      expect(screen.getByRole('dialog').textContent).toContain('Downloaded recordings · 1.2 GB');
      expect(screen.getByRole('dialog').textContent).toContain('Downloaded recordings go too.');
      fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
      fireEvent.click(screen.getByText('Delete everything'));
      await vi.waitFor(() => expect(remove).toHaveBeenCalledWith(['*']));
    });

    it('turned off, the words say they stay, and the wipe leaves them', async () => {
      const remove = downloads(true);
      openWipeDialog();
      fireEvent.click(sw());
      expect(sw().checked).toBe(false);
      expect(screen.getByRole('dialog').textContent).toContain('Downloaded recordings stay and keep playing.');
      fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
      fireEvent.click(screen.getByText('Delete everything'));
      await vi.waitFor(() => expect(window.location.reload).toHaveBeenCalledTimes(1));
      expect(remove).not.toHaveBeenCalled();
    });
  });

  it('reports a failed personal-data deletion as failure and does not reload', async () => {
    // A failed delete (onerror). A blocked one is still running, not failed (sweep v033:
    // backup-flow.test.js). The library's own delete: when only the media's fails, the
    // library is already gone and the page reloads with its writers frozen (ds5 s33.1).
    const toastSpy = vi.fn();
    const deleteSpy = vi.spyOn(indexedDB, 'deleteDatabase').mockImplementation((name) => {
      const req = {};
      queueMicrotask(() => {
        if (name === 'votreader') req.onerror && req.onerror();
        else req.onsuccess && req.onsuccess();
      });
      return req;
    });
    localStorage.setItem('vot-clear-probe', 'keep-until-critical-deletes-finish');
    try {
      teardownSettingsGlobals();
      setupSettingsGlobals({ showToast: toastSpy });
      renderSettings();
      fireEvent.click(screen.getByRole('button', { name: 'Delete all my data' }));
      fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
      fireEvent.click(screen.getByText('Delete everything'));

      await vi.waitFor(() => {
        expect(toastSpy).toHaveBeenCalledWith(
          expect.objectContaining({ text: 'Not everything was deleted. Try again.' })
        );
      });
      expect(localStorage.getItem('vot-clear-probe')).toBe('keep-until-critical-deletes-finish');
      expect(window.location.reload).not.toHaveBeenCalled();
      expect(deleteSpy).toHaveBeenCalledWith('votreader');
    } finally {
      localStorage.removeItem('vot-clear-probe');
    }
  });

  it('storage-backup-4: a non-critical cache (vot-thumbs) failing to delete still completes the wipe, but is logged', async () => {
    const toastSpy = vi.fn();
    const diagWarnSpy = vi.fn();
    const deleteSpy = vi.spyOn(indexedDB, 'deleteDatabase').mockImplementation((name) => {
      const req = {};
      queueMicrotask(() => {
        // Only vot-thumbs fails (e.g. no onversionchange on an old cached
        // connection) — every user-data database and the other two caches
        // delete cleanly.
        if (name === 'vot-thumbs') req.onblocked && req.onblocked();
        else req.onsuccess && req.onsuccess();
      });
      return req;
    });
    teardownSettingsGlobals();
    setupSettingsGlobals({
      showToast: toastSpy,
      DiagnosticLog: { warn: diagWarnSpy, error: () => {}, all: () => [], clear: () => {} },
    });
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Delete all my data' }));
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
    fireEvent.click(screen.getByText('Delete everything'));

    // The wipe still succeeds — vot-thumbs is a regenerable cache, not user
    // data, so Clear All must not fail loud over it.
    await vi.waitFor(() => {
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'All your data is deleted. Reloading…' })
      );
    });
    expect(deleteSpy).toHaveBeenCalledWith('vot-thumbs');
    // But the silent survivor is no longer silent — it's visible in a
    // diagnostic export.
    expect(diagWarnSpy).toHaveBeenCalledWith('settings', expect.stringContaining('vot-thumbs'));
  });
});

/* PL-SEARCH 6 (REVIEW-data 5): "Back up first" runs inside the dialog. A Delete tap while it ran closed the
   dialog and deleted nothing (the busy lock dropped it without a word), and the dialog never said whether the
   backup was made, so a cancelled or failed one could be followed by a wipe. */
describe('wipe dialog — Back up first (PL-SEARCH 6)', () => {
  const okBuilt = { ok: true, manifest: { app: 'VOTReader', exportVersion: 3, stores: {}, media: [] }, manifestBytes: 2048, mediaEntries: [], problems: [] };
  const openWith = (openExportSink, built = okBuilt) => {
    teardownSettingsGlobals();
    setupSettingsGlobals({
      buildV3Manifest: vi.fn(async () => built),
      showToast: vi.fn(),
      PlatformBridge: {
        isAndroid: false, setKeepScreenOn: () => {}, saveToFile: () => {},
        openExportSink,
        pickImportFile: () => null, clearGardenCache: () => {}, getCrashLog: () => '[]',
      },
    });
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Delete all my data' }));
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
  };
  const del = () => screen.getByText('Delete everything').closest('button');
  const said = () => (document.querySelector('.ws3-dialog [role="status"]') || { textContent: '' }).textContent;

  it('Delete waits while the backup runs, and the dialog says when it is saved', async () => {
    let settle;
    openWith(vi.fn(() => new Promise((res) => { settle = res; })));
    expect(del().disabled).toBe(false);
    expect(said()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Back up first' }));
    await vi.waitFor(() => expect(typeof settle).toBe('function'));
    expect(del().disabled).toBe(true);
    expect(said()).toMatch(/Saving the backup/);
    // a tap (or Enter) meanwhile neither closes the dialog nor is lost
    fireEvent.click(del());
    fireEvent.keyDown(screen.getByLabelText('Type DELETE to confirm'), { key: 'Enter' });
    expect(screen.getByText('Delete all your data?')).toBeTruthy();
    await act(async () => { settle({ write: vi.fn(), close: vi.fn() }); });
    await vi.waitFor(() => expect(said()).toMatch(/^Backup saved/));
    expect(del().disabled).toBe(false);
    expect(screen.getByText('Delete all your data?')).toBeTruthy();
  });

  it('says so when no backup was made (the save was cancelled)', async () => {
    openWith(vi.fn(async () => null));
    fireEvent.click(screen.getByRole('button', { name: 'Back up first' }));
    await vi.waitFor(() => expect(said()).toMatch(/^No backup was made/));
    expect(del().disabled).toBe(false);
  });

  /* lw-engine-19 (review HIGH 1): with the library refused at open, Back up first writes this session's additions only.
     The dialog said "Backup saved." and Delete then erased the library that was intact on disk. It says what the file
     is and what Delete would take; the wipe stays the reader's choice. */
  it('lw-engine-19: a session-only file is not "Backup saved.": the dialog says the library is not in it', async () => {
    openWith(vi.fn(async () => ({ write: vi.fn(), close: vi.fn() })), { ...okBuilt, sessionOnly: ['vot-annotations', 'vot-notes'], unreadable: ['journal media'] });
    fireEvent.click(screen.getByRole('button', { name: 'Back up first' }));
    await vi.waitFor(() => expect(said()).toMatch(/^Your saved data couldn’t open, so that file holds only what you added since you opened the app\./));
    expect(said()).not.toMatch(/^Backup saved/);
    expect(said()).toMatch(/Deleting everything would lose the rest\./);
    expect(del().disabled).toBe(false);
  });

  /* lw-data-18 (siblings of lw-engine-19): a file this device wrote WITHOUT part of the library (the journal's photos
     and voice notes or a whole store could not be read, or recent changes had not reached the disk) is not
     "Backup saved." either: Delete would erase what the file lacks. */
  it.each([
    ['the journal photos and voice notes could not be read', { unreadable: ['journal media'] }],
    ['a store could not be read', { unreadable: ['vot-notes'] }],
    ['recent changes had not reached the disk', { problems: [{ store: 'vot-notes' }] }],
  ])('lw-data-18: a file written without part of the library is not "Backup saved." (%s)', async (_why, extra) => {
    openWith(vi.fn(async () => ({ write: vi.fn(), close: vi.fn() })), { ...okBuilt, ...extra });
    fireEvent.click(screen.getByRole('button', { name: 'Back up first' }));
    await vi.waitFor(() => expect(said()).not.toBe(''));
    await vi.waitFor(() => expect(said()).not.toMatch(/Saving the backup/));
    expect(said()).not.toMatch(/^Backup saved/);
    expect(said()).toMatch(/^This phone couldn’t read all of your data, so some of it is not in that backup\./);
    expect(said()).toMatch(/Deleting everything would lose it\./);
  });

  /* lw-data-18: with no save picker (the Android PWA, iOS, Firefox) the file is a browser download: close() only starts
     it, and a download that fails (a full phone - when readers wipe) still read "Backup saved.". */
  it('lw-data-18: a browser download is not "Backup saved.": the dialog says to check the file is there', async () => {
    openWith(vi.fn(async () => ({ write: vi.fn(), close: vi.fn(), kind: 'download' })));
    fireEvent.click(screen.getByRole('button', { name: 'Back up first' }));
    await vi.waitFor(() => expect(said()).toMatch(/downloads/));
    expect(said()).not.toMatch(/^Backup saved/);
    expect(said()).toMatch(/^The backup is on its way to your downloads\. Check that the file is there before you delete anything\./);
  });
});

describe('import overwrite confirm — in-app sheet, not window.confirm (Wave 0)', () => {
  beforeEach(() => modalRegistry._reset());

  // A minimal but schema-valid legacy (v2) backup: the envelope validator is
  // overridden to accept, so the flow runs straight to the confirm point.
  const LEGACY_BACKUP = JSON.stringify({
    app: 'VOTReader', exportVersion: 2, exportDate: '2026-01-01T00:00:00.000Z',
    data: {}, stores: {}, media: {},
  });
  const fakeFile = () => ({
    size: LEGACY_BACKUP.length,
    slice: () => ({ arrayBuffer: async () => new Uint8Array(8).buffer }),
    text: async () => LEGACY_BACKUP,
  });
  const setupImport = (overrides = {}) => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    const applySpy = vi.fn(async () => ({ importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] }));
    const pickImportFile = vi.fn(async () => fakeFile());
    teardownSettingsGlobals();
    setupSettingsGlobals({
      PlatformBridge: {
        isAndroid: false, setKeepScreenOn: () => {}, saveToFile: () => {},
        openExportSink: () => null,
        pickImportFile,
        clearGardenCache: () => {}, getCrashLog: () => '[]',
      },
      isContainerMagic: () => false,       // route the legacy-JSON path
      validateImportEnvelope: () => [],
      applyImportPayload: applySpy,
      ...overrides,
    });
    renderSettings();
    return { confirmSpy, applySpy, pickImportFile };
  };

  /* The sheet's TEXT lands at commit, but useModalRegistry registers in a
     PASSIVE effect — and the setState that opens the sheet runs in an async
     continuation (pickImportFile -> … -> setImportConfirm) outside act(), so
     React is free to flush that effect a tick after the DOM update. Asserting
     on modalRegistry straight after findByText therefore raced the
     registration and failed roughly 1 run in 5 ("expected null to be
     'settings-import-confirm'"). Wait for the registry entry itself, which is
     the thing these tests are actually about. Nothing is weakened: the id is
     still asserted, just not before it can exist. */
  const findImportSheet = async () => {
    await screen.findByText('Restore this backup?');
    await vi.waitFor(() => {
      expect(modalRegistry.peek()).not.toBeNull();
    });
    return modalRegistry.peek();
  };

  it('asks via a registered sheet and applies NOTHING until Import is tapped', async () => {
    const { confirmSpy, applySpy } = setupImport();
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    const sheet = await findImportSheet();
    // The destructive semantics are intact — a real choice, in-app…
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(applySpy).not.toHaveBeenCalled();
    // …and Back/Escape would dismiss the sheet, not navigate underneath it.
    expect(sheet.id).toBe('settings-import-confirm');
    fireEvent.click(screen.getByText('Replace'));   // ORDER-merge: Replace first, then today's confirm
    fireEvent.click(screen.getByText('Replace what is here'));
    await vi.waitFor(() => expect(applySpy).toHaveBeenCalledTimes(1));
  });

  /* ORDER-merge (Corbin 11-28): the sheet offers Merge (gold, first) and Replace, each with its one line. Merge
     writes the merged set through the same apply, in merge mode; Replace asks again with today's confirm. */
  it('offers Merge (gold) and Replace; Merge applies in merge mode without the overwrite confirm', async () => {
    const { applySpy } = setupImport({
      IDBAdapter: { get: async () => undefined },
      JournalMediaStore: { allIds: async () => [] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await findImportSheet();
    const merge = screen.getByRole('button', { name: 'Add what is missing' });
    expect(merge.className).toMatch(/\bis-primary\b/);
    expect(screen.getByRole('button', { name: 'Replace' }).className).not.toMatch(/\bis-primary\b/);
    expect(screen.getByText(/^Nothing on this phone is removed/)).toBeTruthy();
    expect(screen.queryByText('Replace what is here')).toBeNull();
    fireEvent.click(merge);
    await vi.waitFor(() => expect(applySpy).toHaveBeenCalledTimes(1));
    expect(applySpy.mock.calls[0][1].merge).toEqual({ keepMediaIds: [] });
  });

  /* break2 12-24: ten rows of counts filled a phone, and the answers under them were out of sight with nothing to say so. */
  it('the answers stand right under the question; the counts follow them', async () => {
    const { summarizeBackupManifest, describeBackupKinds } = await import('../../utils/backup-verify.js');
    setupImport({
      summarizeBackupManifest, describeBackupKinds,
      IDBAdapter: { get: async (/** @type {string} */ k) => (k === 'vot-notes' ? { a: { groupId: 'a', text: 'mine' } } : undefined) },
      JournalMediaStore: { allIds: async () => ['m1'] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await findImportSheet();
    const counts = document.querySelector('.ws3-restore .ws3-counts');
    expect(counts).toBeTruthy();
    for (const name of ['Add what is missing', 'Replace', 'Cancel']) {
      expect(screen.getByRole('button', { name }).compareDocumentPosition(counts) & Node.DOCUMENT_POSITION_FOLLOWING, name).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }));   // asked again: what it holds, then the pinned answer
    expect(document.querySelector('.ws3-restore .ws3-counts').compareDocumentPosition(screen.getByText('Replace what is here')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  /* 2026-12-22: on a new phone "Add what is missing" was the gold answer, and it leaves the settings, the theme and the
     open tabs as the phone has them. With nothing of the reader's here there is nothing to weigh: one Restore, all of it. */
  it('a phone with nothing on it gets one answer, and it is the whole backup', async () => {
    const { summarizeBackupManifest, describeBackupKinds } = await import('../../utils/backup-verify.js');
    const { applySpy } = setupImport({
      summarizeBackupManifest, describeBackupKinds,
      IDBAdapter: { get: async (/** @type {string} */ k) => (k === 'vot-state' ? { readItems: {}, settings: {} } : undefined) },
      JournalMediaStore: { allIds: async () => [] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await findImportSheet();
    expect(screen.queryByRole('button', { name: 'Add what is missing' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
    expect(screen.getByText('Your settings and open tabs come too. When it is done you can still undo it.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await vi.waitFor(() => expect(applySpy).toHaveBeenCalledTimes(1));
    expect(applySpy.mock.calls[0][1] && applySpy.mock.calls[0][1].merge).toBeFalsy();
  });

  /* lw-engine-19 (review MED 2): a session-only file holds one session's additions, the rest at defaults; Replace with it
     empties the library. The sheet says what the file is and offers Merge only. */
  it('lw-engine-19: a session-only file is named on the sheet, and Replace is not offered', async () => {
    const SESSION = JSON.stringify({ app: 'VOTReader', exportVersion: 2, exportDate: '2026-12-03T00:00:00.000Z', data: {}, stores: {}, media: {}, sessionOnly: ['vot-annotations'] });
    const { pickImportFile } = setupImport();
    pickImportFile.mockImplementation(async () => ({ size: SESSION.length, slice: () => ({ arrayBuffer: async () => new Uint8Array(8).buffer }), text: async () => SESSION }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await findImportSheet();
    expect(screen.getByText(/^This is not a full backup: it holds only what was added while the saved data couldn’t open\./)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add what is missing' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
  });

  it('dismissing the sheet (Cancel OR the Back/Escape registry path) applies nothing', async () => {
    const { applySpy } = setupImport();
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await findImportSheet();
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByText('Restore this backup?')).toBeNull();
    expect(applySpy).not.toHaveBeenCalled();

    // Re-open and take the registry dismiss route this time.
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Restore from a backup' }).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    const sheet = await findImportSheet();
    act(() => { sheet.dismiss(); });
    expect(screen.queryByText('Restore this backup?')).toBeNull();
    expect(applySpy).not.toHaveBeenCalled();
  });

  it('locks all backup actions until the active picker and confirmation settle', async () => {
    const { pickImportFile } = setupImport();
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await findImportSheet();

    for (const name of ['Back up now', 'Restore from a backup', 'Check a backup file']) {
      expect(screen.getByRole('button', { name }).disabled).toBe(true);
    }
    expect(screen.getByRole('button', { name: 'Delete all my data' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    expect(pickImportFile).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Cancel'));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Restore from a backup' }).disabled).toBe(false));
  });

  it('keeps destructive data actions locked after import until the scheduled reload', async () => {
    const { applySpy } = setupImport();
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await findImportSheet();
    fireEvent.click(screen.getByText('Replace'));   // ORDER-merge: Replace first, then today's confirm
    fireEvent.click(screen.getByText('Replace what is here'));
    await vi.waitFor(() => expect(applySpy).toHaveBeenCalledTimes(1));

    expect(screen.getByRole('button', { name: 'Restore from a backup' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Delete all my data' }).disabled).toBe(true);
  });

  it('brackets the apply with the restore-inflight marker (a crash mid-apply must warn at next boot)', async () => {
    localStorage.removeItem('vot-restore-inflight');
    let flagDuringApply = null;
    const applySpy = vi.fn(async () => {
      flagDuringApply = localStorage.getItem('vot-restore-inflight');
      return { importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] };
    });
    setupImport({ applyImportPayload: applySpy });
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await findImportSheet();
    fireEvent.click(screen.getByText('Replace'));   // ORDER-merge: Replace first, then today's confirm
    fireEvent.click(screen.getByText('Replace what is here'));

    await vi.waitFor(() => expect(applySpy).toHaveBeenCalledTimes(1));
    expect(flagDuringApply).not.toBeNull();   // set BEFORE the first mutation
    // Cleared only once the apply durably completed (useRestoreGuard's cue).
    await vi.waitFor(() => expect(localStorage.getItem('vot-restore-inflight')).toBeNull());
  });

  it('leaves the restore-inflight marker set when the apply throws (part-applied state)', async () => {
    localStorage.removeItem('vot-restore-inflight');
    const applySpy = vi.fn(async () => { throw new Error('corrupt payload'); });
    setupImport({ applyImportPayload: applySpy });
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await findImportSheet();
    fireEvent.click(screen.getByText('Replace'));   // ORDER-merge: Replace first, then today's confirm
    fireEvent.click(screen.getByText('Replace what is here'));

    await vi.waitFor(() => expect(applySpy).toHaveBeenCalledTimes(1));
    // The marker survives a handled failure — the boot guard must warn, because
    // a legacy apply may have part-landed before the throw.
    await vi.waitFor(() => expect(localStorage.getItem('vot-restore-inflight')).not.toBeNull());
    localStorage.removeItem('vot-restore-inflight');
  });

  it('does not erase another tab\'s restore marker when the import lock is busy', async () => {
    localStorage.setItem('vot-restore-inflight', 'active-tab-marker');
    const busyApply = vi.fn(async () => { throw new Error('another backup import is already in progress'); });
    setupImport({ applyImportPayload: busyApply });
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await findImportSheet();
    fireEvent.click(screen.getByText('Replace'));   // ORDER-merge: Replace first, then today's confirm
    fireEvent.click(screen.getByText('Replace what is here'));
    // The marker is already set, so waiting on it alone ended this test before its flow reached the apply; since
    // lw-data-1's undo copy sits in between, that apply then landed in the NEXT test's spy. Wait for this one's.
    await vi.waitFor(() => expect(busyApply).toHaveBeenCalledTimes(1));

    await vi.waitFor(() => {
      expect(localStorage.getItem('vot-restore-inflight')).toBe('active-tab-marker');
    });
    localStorage.removeItem('vot-restore-inflight');
  });

  it('refuses import while any structured store is still pending hydration', async () => {
    const toastSpy = vi.fn();
    const pendingAnnotations = { ...globalThis.AnnotationStore, getState: () => 'pending' };
    const { applySpy } = setupImport({ AnnotationStore: pendingAnnotations, showToast: toastSpy });
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await findImportSheet();
    fireEvent.click(screen.getByText('Replace'));   // ORDER-merge: Replace first, then today's confirm
    fireEvent.click(screen.getByText('Replace what is here'));

    await vi.waitFor(() => expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({ text: ('This phone’s storage didn’t answer. Try again in a moment.') })
    ));
    expect(applySpy).not.toHaveBeenCalled();
  });
});

/* ───────────────────────────────────────────────────────────────────────
   A backup that was CUT is not a backup that failed a checksum.
   ─────────────────────────────────────────────────────────────────────
   Two import toasts named the wrong defect for integrity 'truncated'. The
   web one has said "this backup failed its integrity check — some data may
   be corrupted" since storage-backup-1 made readContainer produce that value;
   backup-android-1 made the same sentence reachable on Android. A cut file
   did not fail a checksum, and telling the owner it did sends them looking
   for corruption in data that is intact — the same distinction
   formatVerifyReport draws three times over.

   THESE TOASTS HAD NO TEST AT ALL. The Native Builder said so rather than let
   4,536 green tests imply coverage they did not have, which is why this exists
   instead of a note. Both assertions check BOTH directions: the cut wording
   appears, and the checksum wording does not — because a fix that merely adds
   a branch, or one that deletes the true warning along with the false one,
   would each pass half of this.
   ─────────────────────────────────────────────────────────────────────── */
describe('a truncated backup is reported as cut, not as failing its checksum', () => {
  beforeEach(() => modalRegistry._reset());

  const MANIFEST = { app: 'VOTReader', exportVersion: 3, exportDate: '2026-01-01T00:00:00.000Z', stores: {}, media: [] };
  // fakeFile() lives in another describe's scope; the container path only needs
  // a size and eight bytes to sniff, and isContainerMagic is stubbed true.
  const containerFile = () => ({
    size: 4096,
    slice: () => ({ arrayBuffer: async () => new Uint8Array(8).buffer }),
    text: async () => '',
  });
  const CUT = /cut short/;
  const CHECKSUM = /may be damaged/;
  const textsOf = (spy) => spy.mock.calls.map((c) => (c[0] && c[0].text) || '').join(' | ');

  it('web: readContainer returning truncated warns that the file was cut', async () => {
    const toastSpy = vi.fn();
    teardownSettingsGlobals();
    setupSettingsGlobals({
      PlatformBridge: {
        isAndroid: false, setKeepScreenOn: () => {}, saveToFile: () => {},
        openExportSink: () => null,
        clearGardenCache: () => {}, getCrashLog: () => '[]',
        pickImportFile: async () => containerFile(),
      },
      isContainerMagic: () => true,
      readContainer: async () => ({ manifest: MANIFEST, entries: [], integrity: 'truncated' }),
      validateImportEnvelope: () => [],
      applyV3: vi.fn(async () => ({ importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] })),
      showToast: toastSpy,
    });
    renderSettings();

    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await vi.waitFor(() => expect(textsOf(toastSpy)).toMatch(CUT));
    expect(textsOf(toastSpy)).not.toMatch(CHECKSUM);
  });

  it('web: a real checksum MISMATCH still says the integrity check failed', async () => {
    // The other half. A fix that stopped saying "failed its integrity check"
    // at all would pass the case above and lose a true warning.
    const toastSpy = vi.fn();
    teardownSettingsGlobals();
    setupSettingsGlobals({
      PlatformBridge: {
        isAndroid: false, setKeepScreenOn: () => {}, saveToFile: () => {},
        openExportSink: () => null,
        clearGardenCache: () => {}, getCrashLog: () => '[]',
        pickImportFile: async () => containerFile(),
      },
      isContainerMagic: () => true,
      readContainer: async () => ({ manifest: MANIFEST, entries: [], integrity: 'mismatch' }),
      validateImportEnvelope: () => [],
      applyV3: vi.fn(async () => ({ importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] })),
      showToast: toastSpy,
    });
    renderSettings();

    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await vi.waitFor(() => expect(textsOf(toastSpy)).toMatch(CHECKSUM));
    expect(textsOf(toastSpy)).not.toMatch(CUT);
  });

  it('android: onDone("truncated") reports a cut file in the completion toast', async () => {
    const toastSpy = vi.fn();
    teardownSettingsGlobals();
    setupSettingsGlobals({
      PlatformBridge: {
        isAndroid: true, setKeepScreenOn: () => {}, saveToFile: () => {},
        openExportSink: () => null,
        clearGardenCache: () => {}, getCrashLog: () => '[]',
        v3ImportOpen: () => { setTimeout(() => { if (window.__onV3ImportReady) window.__onV3ImportReady('ok'); }, 0); },
        v3ImportBegin: () => 'v3:' + JSON.stringify(MANIFEST),
        v3ImportClose: () => {},
      },
      classifyV3ImportBegin: realClassifyV3,
      validateImportEnvelope: () => [],
      v3AndroidImportEntries: (args) => (async function* () { yield* []; if (args.onDone) args.onDone('truncated'); })(),
      applyV3: vi.fn(async (_m, entries) => {
        for await (const _e of entries) { void _e; }
        return { importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] };
      }),
      showToast: toastSpy,
    });
    renderSettings();

    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await screen.findByText('Restore this backup?');
    fireEvent.click(screen.getByText('Replace'));   // ORDER-merge: Replace first, then today's confirm
    fireEvent.click(screen.getByText('Replace what is here'));

    await vi.waitFor(() => expect(textsOf(toastSpy)).toMatch(CUT));
    expect(textsOf(toastSpy)).not.toMatch(CHECKSUM);
  });
});

/* ───────────────────────────────────────────────────────────────────────
   Android v3 import — the native stream must stay OPEN across the confirm.
   Regression: the fire-and-forget confirm sheet (after the blocking
   window.confirm was retired in Wave 0) let _importV3Android's
   `finally { v3ImportClose() }` run the instant the dialog appeared —
   66 ms after v3ImportBegin, long before the user tapped Import. That
   nulled the live native import stream, so the post-confirm applyV3 hit
   "no_session" and hung forever on "Restoring…" The confirm
   is now fire-AND-AWAIT, so the caller's cleanup brackets the WHOLE import.
   ─────────────────────────────────────────────────────────────────────── */
describe('Android v3 import — native stream not closed until the confirm settles', () => {
  beforeEach(() => modalRegistry._reset());

  const MANIFEST = { app: 'VOTReader', exportVersion: 3, exportDate: '2026-01-01T00:00:00.000Z', stores: {}, media: [] };

  const setupAndroidImport = () => {
    const closeSpy = vi.fn();
    // applyV3 faithfully consumes the entries generator — this is exactly where
    // v3ImportNextBlob would run on-device, and where a prematurely-closed
    // native stream returned no_session.
    const applySpy = vi.fn(async (_manifest, entries) => {
      for await (const _e of entries) { void _e; /* no media in this manifest */ }
      return { importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] };
    });
    teardownSettingsGlobals();
    setupSettingsGlobals({
      PlatformBridge: {
        isAndroid: true, setKeepScreenOn: () => {}, saveToFile: () => {},
        openExportSink: () => null,
        clearGardenCache: () => {}, getCrashLog: () => '[]',
        v3ImportOpen: () => { setTimeout(() => { if (window.__onV3ImportReady) window.__onV3ImportReady('ok'); }, 0); },
        v3ImportBegin: () => 'v3:' + JSON.stringify(MANIFEST),
        v3ImportClose: closeSpy,
      },
      classifyV3ImportBegin: realClassifyV3,
      validateImportEnvelope: () => [],
      v3AndroidImportEntries: (args) => (async function* () { yield* []; if (args.onDone) args.onDone('absent'); })(),
      applyV3: applySpy,
    });
    renderSettings();
    return { closeSpy, applySpy };
  };

  it('holds v3ImportClose until AFTER apply — never while the sheet is up', async () => {
    const { closeSpy, applySpy } = setupAndroidImport();
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await screen.findByText('Restore this backup?');
    // THE REGRESSION: pre-fix the finally fired here, before the user chose.
    expect(closeSpy).not.toHaveBeenCalled();
    expect(applySpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Replace'));   // ORDER-merge: Replace first, then today's confirm
    fireEvent.click(screen.getByText('Replace what is here'));
    await vi.waitFor(() => expect(applySpy).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(closeSpy).toHaveBeenCalled()); // closed only after apply consumed the stream
  });

  it('cancelling still closes the native stream and applies nothing', async () => {
    const { closeSpy, applySpy } = setupAndroidImport();
    fireEvent.click(screen.getByRole('button', { name: 'Restore from a backup' }));
    await screen.findByText('Restore this backup?');
    expect(closeSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Cancel'));
    await vi.waitFor(() => expect(closeSpy).toHaveBeenCalled());
    expect(applySpy).not.toHaveBeenCalled();
  });
});

/* ───────────────────────────────────────────────────────────────────────
   Settings redesign (2026-07-31) — the accordion group contract.
   Groups are COLLAPSED on entry (the screen reads as a table of contents);
   a closed group's body is UNMOUNTED, not hidden — out of tab order and
   screen-reader order, same discipline as the auto-scroll disclosure.
   ─────────────────────────────────────────────────────────────────────── */
describe('settings groups — each group is its own screen (WS1 st-root)', () => {
  const GROUPS = ['Appearance', 'Reading', 'Listening', 'Search, tabs and history', 'Sharing', 'The Garden',
    'Your data', 'Reading progress'];
  const back = () => fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }));

  it('the root shows the eight groups as rows, then Show me around and About as rows of their own', () => {
    renderSettings({}, { onAbout: () => {} }, { expandGroups: false });
    expect(groupHeads().map((h) => h.querySelector('.settings-section-label').textContent)).toEqual(GROUPS);
    for (const label of GROUPS) expect(groupHead(label).getAttribute('aria-expanded')).toBeNull();
    expect(screen.getByRole('button', { name: /^Show me around/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^About VOTReader/ })).toBeTruthy();
    // The root mounts no setting rows.
    expect(rowLabels().length).toBe(0);
    expect(document.querySelectorAll('.settings-card').length).toBe(0);
  });

  it('a row opens its group as a screen; Back returns to the root', () => {
    renderSettings({}, {}, { expandGroups: false });
    fireEvent.click(groupHead('Appearance'));
    expect(screen.getByRole('radio', { name: 'Light' })).toBeTruthy();
    expect(groupHead('Reading')).toBeUndefined();
    expect(row('Continue button')).toBeUndefined();
    expect(screen.queryByLabelText('Find a setting')).toBeNull();
    back();
    expect(groupHeads()).toHaveLength(GROUPS.length);
    expect(screen.queryByRole('radio', { name: 'Light' })).toBeNull();
  });

  it('Theme is Dark | Light and writes through onThemeChange', () => {
    const onThemeChange = vi.fn();
    renderSettings({}, { onThemeChange }, { expandGroups: false });
    fireEvent.click(groupHead('Appearance'));
    expect(screen.getByRole('radio', { name: 'Dark' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
    expect(onThemeChange).toHaveBeenCalledWith('light');
  });

  it('Auto-scroll says what is on screen in plain words, in one unit (intuit-fix #22)', () => {
    renderSettings({ autoScroll: true }, {}, { expandGroups: false });
    fireEvent.click(groupHead('Reading'));
    const nav = screen.getByRole('button', { name: /^Auto-scroll/ });
    expect(nav.textContent).toBe('Auto-scroll16 lines a minute');
    fireEvent.click(nav);
    const page = document.querySelector('.settings-screen, main, body').textContent;
    expect(page).not.toMatch(/\bpill\b/i);
    expect(page).not.toMatch(/reader[’']s menu/);
    expect(page).not.toMatch(/words a minute/);
    expect(row('Auto-scroll button on reading pages')).toBeTruthy();
  });

  it('Auto-scroll is a screen inside Reading, and Back goes to Reading', () => {
    renderSettings({ autoScroll: true, autoScrollNext: true }, {}, { expandGroups: false });
    fireEvent.click(groupHead('Reading'));
    fireEvent.click(screen.getByRole('button', { name: /^Auto-scroll/ }));
    expect(row('Auto-scroll button on reading pages')).toBeTruthy();
    expect(row('16 lines a minute')).toBeTruthy();
    expect(row('Wait before the next page')).toBeTruthy();
    expect(row('Chapter titles')).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Reading' }));
    expect(row('Chapter titles')).toBeTruthy();
  });
});

describe('settings folio summary', () => {
  it('surfaces the active theme, text scale, and reading typeface', () => {
    renderSettings({ fontScale: '1.5', fontStyle: 'literata' }, { theme: 'light' }, { expandGroups: false });
    const summary = document.querySelector('[data-settings-group="appearance"] .settings-group-sub');
    expect(summary).toBeTruthy();
    expect(summary.textContent).toContain('Light');
    expect(summary.textContent).toContain('150%');
    expect(summary.textContent).toContain('Literata');
  });

  it('switches to the large-type layout at the accessibility threshold', () => {
    const { container } = renderSettings({ fontScale: '1.75' }, {}, { expandGroups: false });
    expect(container.querySelector('.settings-screen').classList.contains('settings-large-type')).toBe(false);
    cleanup();
    const large = renderSettings({ fontScale: '1.8' }, {}, { expandGroups: false });
    expect(large.container.querySelector('.settings-screen').classList.contains('settings-large-type')).toBe(true);
  });

  it('links each accordion header to its mounted body', () => {
    renderSettings({}, {}, { expandGroups: false });
    // s23.4: closed, the body is not mounted, so the header points at nothing.
    expect(groupHead('Appearance').hasAttribute('aria-controls')).toBe(false);
    fireEvent.click(groupHead('Appearance'));
    expect(groupHead('Appearance').getAttribute('aria-controls')).toBe('settings-group-appearance');
    expect(document.getElementById('settings-group-appearance')).toBeTruthy();
  });
});

/* Redesign: settings whose DEPENDENCY is off are unmounted, not greyed —
   the auto-scroll discipline applied screen-wide. */
describe('dependency-gated rows unmount with their dependency', () => {
  it('search sub-settings vanish while Search is off', () => {
    renderSettings({ searchEnabled: false });
    expect(row('Search')).toBeTruthy();
    expect(row('Related words')).toBeUndefined();
    expect(row('Skip small words')).toBeUndefined();
    cleanup();
    renderSettings({ searchEnabled: true });
    expect(row('Related words')).toBeTruthy();
    expect(row('Skip small words')).toBeTruthy();
  });

  it('Restored names vanishes only when BOTH title surfaces are off', () => {
    renderSettings({ showChapterTitle: false, showSectionHeadings: false });
    expect(row('Restored names')).toBeUndefined();
    cleanup();
    renderSettings({ showChapterTitle: false, showSectionHeadings: true });
    expect(row('Restored names')).toBeTruthy();
    cleanup();
    renderSettings({});
    expect(row('Restored names')).toBeTruthy();
  });

  // The three tabs (2026-11-10): one top bar everywhere, so the Compact | Icons choice and the gear, History and theme
  // chips changed nothing and left Settings (their stored keys stay); the bookmark is the one icon left to choose.
  it('Search, tabs and history holds the reading page’s bookmark switch and nothing that does nothing', () => {
    const onToggle = vi.fn();
    renderSettings({}, { onToggle });
    expect(screen.queryByRole('radiogroup', { name: 'Top Bar' })).toBeNull();
    for (const name of ['Settings Gear', 'Theme', 'Compact Top Bar']) expect(screen.queryByRole('switch', { name })).toBeNull();
    expect(screen.getAllByRole('switch', { name: 'History' }).length).toBe(1);   // the feature row only
    fireEvent.click(screen.getByRole('switch', { name: 'Bookmark button' }));
    expect(onToggle).toHaveBeenCalledWith('showBookmarkNav');
  });
});

describe('fullscreen gesture setting', () => {
  afterEach(() => { delete document.documentElement.requestFullscreen; });
  it('is not offered where the browser has no full screen (Safari on an iPhone)', () => {
    renderSettings();
    expect(row('Double-tap for full screen')).toBeUndefined();
  });

  it('keeps the fullscreen shortcut enabled by default and wires its switch to the canonical key', () => {
    document.documentElement.requestFullscreen = vi.fn();
    const onToggle = vi.fn();
    renderSettings({}, { onToggle });
    const fullscreen = row('Double-tap for full screen');
    expect(fullscreen).toBeTruthy();
    expect(fullscreen.querySelector('input[role="switch"]').checked).toBe(true);
    fireEvent.click(fullscreen.querySelector('input[role="switch"]'));
    expect(onToggle).toHaveBeenCalledWith('doubleTapFullscreen');
  });
});

/* Reading Font picker — integration through the real SettingsScreen wiring
   (component-level behavior is FontPickerRow.test.jsx). */
describe('Reading Font picker wiring', () => {
  it('replaces the old Modern Fonts toggle inside Appearance', () => {
    renderSettings();
    expect(row('Modern Fonts')).toBeUndefined();
    expect(row('Reading font')).toBeTruthy();
  });

  it('is a dropdown: the trigger opens the standard select sheet with all fonts', () => {
    renderSettings({ fontStyle: 'classic' });
    expect(document.querySelector('.select-sheet')).toBeNull();
    fireEvent.click(within(row('Reading font')).getByText('System Serif'));
    expect(document.querySelector('.select-sheet')).toBeTruthy();
    expect(document.querySelectorAll('.select-sheet-option').length).toBeGreaterThan(10);
  });

  it('selecting a built-in font writes settings.fontStyle through onSetting', async () => {
    const onSetting = vi.fn();
    renderSettings({ fontStyle: 'classic' }, { onSetting });
    fireEvent.click(within(row('Reading font')).getByText('System Serif'));
    const eb = [...document.querySelectorAll('.select-sheet-option')]
      .find((o) => o.querySelector('.select-sheet-option-label').textContent === 'EB Garamond');
    fireEvent.click(eb);
    await vi.waitFor(() => expect(onSetting).toHaveBeenCalledWith('fontStyle', 'modern'));
  });
});

/* [10] True Black toggle RETIRED 2026-08-03 (owner: default now — pure-black
   surfaces are the dark theme's own tokens). The row must stay gone. */
describe('True Black (OLED) — retired', () => {
  it('TOMBSTONE: no True Black row in any theme', () => {
    renderSettings({}, { theme: 'dark' });
    expect(row('True Black (OLED)')).toBeUndefined();
  });
});


/* THE SAVE PICKER THAT NEVER SETTLES (export-escape)
   ═══════════════════════════════════════════════════════════════════════
   Measured by the Verifier on a fresh headless-Chromium profile:
   `showSaveFilePicker` exists, opens a dialog that can never be shown, and its
   promise never settles — 30 s under a synthetic click and 30 s under a real
   trusted page.mouse.click(). The reader was left on the export screen with no
   error, no retry and nothing to press.

   The bridge owns WHICH path writes the file and when the offer is made
   (platform-bridge.test.js pins the four-second point, the single claim, and
   the case where the picker settles after the escape). What THESE cases pin is
   the half the bridge cannot: that the offer reaches the reader as something
   they can actually tap, and that it comes down again afterwards.

   They use the REAL toast primitive rather than a spy, deliberately. A spy
   would let me assert the html string and prove nothing about whether the
   markup yields a button, whether the click listener is attached to it, or
   whether `.vot-toast-action` is even the element that gets the class. The
   whole finding is a reader with nothing to press; a test that never presses
   anything is not a test of it. */
describe('export escape — the save picker that never settles', () => {
  const okManifest = () => ({
    ok: true,
    manifest: { app: 'VOTReader', exportVersion: 3, stores: {}, media: [] },
    manifestBytes: 2048,
    mediaEntries: [],
    problems: [],
  });

  // Returns the captured escape callback plus the promise the screen is
  // awaiting, so each case decides who claims the export and in what order.
  const exportWithSlowPicker = () => {
    const build = vi.fn(async () => okManifest());
    const captured = { settle: null, opened: null, escapeTaken: false };
    const openExportSink = vi.fn((name, opts) => new Promise((res) => {
      captured.opened = name;
      captured.settle = res;
      // Stand-in for the bridge's PICKER_SLOW_MS timer. The timing itself is
      // the bridge's, and pinned there; here the offer simply arrives. The
      // escape handed over is never taken in this case — the point is what
      // happens to the offer when the OTHER path settles.
      opts.onSlow(() => { captured.escapeTaken = true; });
    }));
    teardownSettingsGlobals();
    setupSettingsGlobals({
      buildV3Manifest: build,
      showToast: realShowToast,
      hideToast: realHideToast,
      writeContainer: vi.fn(async () => {}),
      PlatformBridge: {
        isAndroid: false, setKeepScreenOn: () => {}, saveToFile: () => {},
        openExportSink, pickImportFile: () => null,
        clearGardenCache: () => {}, getCrashLog: () => '[]',
      },
    });
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));
    return { build, captured };
  };

  afterEach(() => { _resetToasts(); });

  it('offers "Save it to Downloads instead" as a real, tappable control', async () => {
    let took = false;
    const build = vi.fn(async () => okManifest());
    const openExportSink = vi.fn((name, opts) => new Promise((res) => {
      opts.onSlow(() => { took = true; res({ write: vi.fn(async () => {}), close: vi.fn(async () => {}) }); });
    }));
    teardownSettingsGlobals();
    setupSettingsGlobals({
      buildV3Manifest: build,
      showToast: realShowToast,
      hideToast: realHideToast,
      writeContainer: vi.fn(async () => {}),
      PlatformBridge: {
        isAndroid: false, setKeepScreenOn: () => {}, saveToFile: () => {},
        openExportSink, pickImportFile: () => null,
        clearGardenCache: () => {}, getCrashLog: () => '[]',
      },
    });
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));

    const el = await vi.waitFor(() => {
      const found = document.getElementById('vot-toast-export-escape');
      expect(found).toBeTruthy();
      return found;
    });
    // Visible, and pointer-events:auto via the class — the base .vot-toast is
    // pointer-events:none, so an action toast that forgot the class would be
    // on screen and untappable, which is the bug wearing a disguise.
    expect(el.classList.contains('show')).toBe(true);
    expect(el.className).toContain('vot-toast-action');

    const btn = el.querySelector('.vot-escape-btn');
    expect(btn).toBeTruthy();
    expect(btn.textContent).toBe('Save it to Downloads instead');
    // It does not tell the reader the dialog failed to open: from here nobody
    // knows whether it opened and the reader is still reading it.
    expect(el.textContent).toContain('Choose where to save the backup');

    expect(took).toBe(false);
    fireEvent.click(btn);
    expect(took).toBe(true);

    // The offer is stale the moment the export is claimed.
    await vi.waitFor(() => expect(el.classList.contains('show')).toBe(false));
  });

  /* Cancel is the case that would leave litter. The reader dismisses the real
     dialog while the offer is already up; the sink resolves null and the export
     ends quietly — but a stuck offer would invite a tap that the bridge then
     (correctly) ignores, which reads as a dead button. */
  it('takes the offer down when the reader cancels the picker instead', async () => {
    const { captured } = exportWithSlowPicker();
    const el = await vi.waitFor(() => {
      const found = document.getElementById('vot-toast-export-escape');
      expect(found).toBeTruthy();
      return found;
    });
    expect(el.classList.contains('show')).toBe(true);
    captured.settle(null);                       // AbortError → cancelled
    await vi.waitFor(() => expect(el.classList.contains('show')).toBe(false));
    expect(captured.escapeTaken).toBe(false);    // it came down, it was not pressed
  });
});

describe('Your Data: the last backup and the automatic snapshots (datasafe 10-05)', () => {
  afterEach(() => { delete /** @type {any} */ (globalThis).DataSafety; localStorage.removeItem('vot-last-export'); });

  it('says when this device last exported, or that it has not', () => {
    localStorage.removeItem('vot-last-export');      // an earlier case's export stamped it
    renderSettings();
    expect(document.body.textContent).toContain('Not backed up from this phone yet');
    cleanup();
    localStorage.setItem('vot-last-export', String(Date.now()));
    renderSettings();
    expect(document.body.textContent).toContain('Backed up today');
  });

  it('shows the newest automatic snapshot and where it is kept', async () => {
    /** @type {any} */ (globalThis).DataSafety = { status: async () => ({ where: 'phone', count: 3, newestAt: Date.now() }) };
    renderSettings();
    await waitFor(() => expect(document.body.textContent).toContain('Newest today.'));
  });

  it('an automatic copy can be picked by its date and time', async () => {
    const copies = [{ name: 'b', at: new Date(2026, 11, 23, 8, 5).getTime() }, { name: 'a', at: new Date(2026, 11, 20, 21, 0).getTime(), size: 2097152 }];
    const restoreMissing = vi.fn(async () => true);
    /** @type {any} */ (globalThis).DataSafety = { status: async () => ({ where: 'phone', count: 2, newestAt: copies[0].at, copies }), restoreMissing };
    renderSettings();
    await waitFor(() => expect(document.body.textContent).toContain('2 copies'));
    fireEvent.click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Restore'));
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog.textContent).toContain('Nothing you have now is lost.');
    expect(dialog.textContent).toContain('2097152 B');
    fireEvent.click([...dialog.querySelectorAll('[role="radio"]')].find((b) => /20/.test(b.textContent) && !/23/.test(b.textContent)));
    expect(restoreMissing).toHaveBeenCalledWith({ pick: copies[1] });
  });

  it('the copy from before a restore says so in the list', async () => {
    const copies = [{ name: 'b', at: new Date(2026, 11, 24, 8, 5).getTime(), size: 5 }, { name: 'pre', at: new Date(2026, 11, 24, 4, 24).getTime(), size: 7, before: true }];
    /** @type {any} */ (globalThis).DataSafety = { status: async () => ({ where: 'browser', count: 2, newestAt: copies[0].at, copies }), restoreMissing: vi.fn(async () => true) };
    renderSettings();
    await waitFor(() => expect(document.body.textContent).toContain('2 copies'));
    fireEvent.click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Restore'));
    const rows = [...document.querySelector('[role="dialog"]').querySelectorAll('[role="radio"]')].map((b) => b.textContent);
    expect(rows).toHaveLength(2);
    expect(rows[0]).not.toContain('Before');
    expect(rows[1]).toContain('Before a restore');
  });

  it('shows the weekly copy in Downloads with a calm off switch (dl-weekly)', async () => {
    let on = true;
    /** @type {any} */ (globalThis).DataSafety = {
      status: async () => ({ where: 'phone', count: 1, newestAt: Date.now() }),
      weeklyStatus: () => ({ supported: true, on, count: 2, newestAt: Date.now() }),
      setWeeklyOn: vi.fn((v) => { on = v; }),
    };
    renderSettings();
    await waitFor(() => expect(document.body.textContent).toContain('Newest today · in Downloads/VOTReader. The last 4 stay'));
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Turn off');
    fireEvent.click(btn);
    expect(globalThis.DataSafety.setWeeklyOn).toHaveBeenCalledWith(false);
    await waitFor(() => expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'Turn on')).toBe(true));
  });

  // id-datasafe 159: a failed weekly copy said nothing.
  it('says when the weekly copy could not be saved, and why', async () => {
    let failure = { at: Date.now(), reason: 'failed' };
    /** @type {any} */ (globalThis).DataSafety = {
      status: async () => ({ where: 'phone', count: 1, newestAt: Date.now() }),
      weeklyStatus: () => ({ supported: true, on: true, count: 2, newestAt: Date.now() - 8 * 86400000, failure }),
      setWeeklyOn: vi.fn(),
    };
    const { unmount } = renderSettings();
    await waitFor(() => expect(document.body.textContent).toContain('The last copy couldn’t be saved (today). The app tries again a day later'));
    unmount();
    failure = { at: Date.now(), reason: 'too-big' };
    renderSettings();
    await waitFor(() => expect(document.body.textContent).toContain('Paused: your data is too big for this copy'));
  });

  it('shows no weekly line where it cannot be kept (the web app, Android 9)', async () => {
    /** @type {any} */ (globalThis).DataSafety = {
      status: async () => ({ where: 'browser', count: 1, newestAt: Date.now() }),
      weeklyStatus: () => ({ supported: false, on: false, count: 0, newestAt: 0 }),
    };
    renderSettings();
    await waitFor(() => expect(document.body.textContent).toContain('Newest today. Clearing this browser’s data deletes them too.'));
    expect(document.body.textContent).not.toContain('Weekly copy');
  });
});

/* lw-engine-20: a file of one session's additions (the library could not open) is never called a backup that is whole
   or saved. Verify's title fell through to "This backup wasn’t fully checked" for it (its report is a warning,
   not damage): it says what the file is. */
describe('lw-engine-20: Verify names a session-only file for what it is', () => {
  it('its title says it is not a full backup, and the line leads with why', async () => {
    const { _verifyWords } = await import('./SettingsScreen.jsx');
    const { summarizeBackupManifest, formatVerifyReport } = await import('../../utils/backup-verify.js');
    const s = summarizeBackupManifest({ app: 'VOTReader', exportVersion: 3, exportDate: '2026-12-03T00:00:00.000Z', countsVersion: 2, counts: { _media: 0, 'vot-notes': 1 }, data: {}, stores: { 'vot-notes': { n1: { id: 'n1', text: 'x' } } }, media: [], sessionOnly: ['vot-notes'] });
    const v = _verifyWords({ ...formatVerifyReport(s, 'ok', 'v3'), summary: s, integrity: 'ok', kind: 'v3' });
    expect(v.title).toBe('This file is not a full backup');
    expect(v.line).toMatch(/^This is not a full backup: it holds only what was added while the saved data couldn’t open\./);
  });
});
