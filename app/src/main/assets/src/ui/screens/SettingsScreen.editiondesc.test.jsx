// @ts-nocheck — free-var globals via settings-harness
/* The Bible voice picker names each edition by its own words. An edition's `translation` is a real code for some
   ('kjv') and an internal mark for others ('vot-matthew'), and the picker once printed it: "VOT-MATTHEW text", live
   from c48. It prints none now; the label leads with the translation. These cases read the real sheet. */
import { describe, it, expect, afterEach } from 'vitest';
import { act, cleanup } from '@testing-library/react';
import {
  setupSettingsGlobals, teardownSettingsGlobals, renderSettings,
} from './settings-harness.jsx';

/** The four shipped editions, verbatim from utils/audio-track.js. */
const REAL_EDITIONS = {
  'brm-kjv': { label: 'KJV · Biblical Restoration Ministries', short: 'KJV · BRM', translation: 'kjv', volKey: 'bible-brm-kjv', assetPrefix: 'brm', books: 'all' },
  'wop-nkjv': { label: 'NKJV · The Word of Promise (Dramatized)', short: 'NKJV · Dramatized', translation: 'nkjv', volKey: 'bible-wop-nkjv', assetPrefix: 'wop', books: 'all' },
  'web-ebible': { label: 'WEB · World English Bible', short: 'WEB', translation: 'web', volKey: 'bible-web', assetPrefix: 'web', books: 'all' },
  'tsot-matthew': { label: 'Matthew · The Scriptures of Truth (read by Benjamin)', short: 'Matthew · TSOT', translation: 'vot-matthew', volKey: 'bible-tsot-matthew', books: ['matthew'], description: 'Corrected Version by Timothy, with The Lord' },
};

function mount(editions) {
  setupSettingsGlobals({ BIBLE_AUDIO_EDITIONS: editions });
  renderSettings({ bibleAudio: 'brm-kjv' });
}

/** Open the Bible Audio sheet and return every option as { label, desc }. */
async function options() {
  const trigger = [...document.querySelectorAll('.settings-select-trigger')]
    .find((b) => (b.getAttribute('aria-label') || '').indexOf('Bible voice: ') === 0);
  expect(trigger, 'the Bible Audio field must be on screen — nothing below is about it otherwise').toBeTruthy();
  await act(async () => { trigger.click(); });
  const sheet = [...document.querySelectorAll('.select-sheet')].pop();
  expect(sheet, 'the option sheet must open').toBeTruthy();
  return [...sheet.querySelectorAll('.select-sheet-option')].map((b) => ({
    label: (b.querySelector('.select-sheet-option-label') || {}).textContent || '',
    desc: (b.querySelector('.select-sheet-option-desc') || {}).textContent || '',
  }));
}

const descOf = (list, label) => (list.find((o) => o.label === label) || {}).desc;

afterEach(() => { cleanup(); teardownSettingsGlobals(); });

describe('the Bible voice picker never shows a reader an internal id', () => {
  it('lists every edition of the registry and Off, with a line only where the registry has one', async () => {
    mount(REAL_EDITIONS);
    expect(await options()).toEqual([
      { label: 'KJV · Biblical Restoration Ministries', desc: '' },
      { label: 'NKJV · The Word of Promise (Dramatized)', desc: '' },
      { label: 'WEB · World English Bible', desc: '' },
      { label: 'Matthew · The Scriptures of Truth (read by Benjamin)', desc: 'Corrected Version by Timothy, with The Lord' },
      { label: 'Off', desc: 'No Listen button on Bible chapters' },
    ]);
  });

  it('a new edition with a mark of its own, or with none, shows no code either', async () => {
    mount({
      'planted-x': { label: 'Planted · X', short: 'X', translation: 'not-a-translation', volKey: 'bible-planted-x', books: ['john'] },
      'no-field': { label: 'No Field', short: 'NF', volKey: 'bible-no-field', books: 'all' },
    });
    const list = await options();
    expect(descOf(list, 'Planted · X')).toBe('');
    expect(descOf(list, 'No Field')).toBe('');
  });
});
