// @ts-nocheck — free-var globals via settings-harness
/* The Bible voice picker names each edition by its own words. An edition's `translation` is a real code for some
   ('kjv') and an internal mark for others ('vot-matthew'), and the picker once printed it: "VOT-MATTHEW text", live
   from c48. It prints none now; the label leads with the translation. These cases read the real sheet. */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import {
  setupSettingsGlobals, teardownSettingsGlobals, renderSettings,
} from './settings-harness.jsx';
import { inTheApp, translationLines } from '../../../../../../../tools/translation-lines.js';

/** The four shipped editions, verbatim from utils/audio-track.js. */
const REAL_EDITIONS = {
  'brm-kjv': { label: 'KJV · Biblical Restoration Ministries', short: 'KJV · BRM', translation: 'kjv', volKey: 'bible-brm-kjv', assetPrefix: 'brm', books: 'all' },
  'wop-nkjv': { label: 'NKJV · The Word of Promise (Dramatized)', short: 'NKJV · Dramatized', translation: 'nkjv', volKey: 'bible-wop-nkjv', assetPrefix: 'wop', books: 'all' },
  'web-ebible': { label: 'WEB · World English Bible', short: 'WEB', translation: 'web', volKey: 'bible-web', assetPrefix: 'web', books: 'all' },
  'tsot-matthew': { label: 'TSOT · The Scriptures of Truth (read by Benjamin)', short: 'Matthew · TSOT', translation: 'vot-matthew', volKey: 'bible-tsot-matthew', books: ['matthew'], description: 'Corrected Version by Timothy, with The Lord' },
};

function mount(editions, more = {}) {
  setupSettingsGlobals({ BIBLE_AUDIO_EDITIONS: editions, ...more });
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
  it('lists the voices of the Bible and Off; the Study Bible\'s own recording is none of them (matthew-3)', async () => {
    mount(REAL_EDITIONS);
    expect(await options()).toEqual([
      { label: 'KJV · Biblical Restoration Ministries', desc: '' },
      { label: 'NKJV · The Word of Promise (Dramatized)', desc: '' },
      { label: 'WEB · World English Bible', desc: '' },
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

/* bibles-20 (12-25): the list said of the HNV "names restored (Yeshua, Mattityahu)". The edition has "Matthew", and "the LORD". */
describe('the Bible translation list says what is true of each edition', () => {
  const read = (f) => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../..', f), 'utf8');
  const real = translationLines(read('index.html'));

  it.skipIf(!inTheApp('hnv'))('every name the HNV\u2019s line gives as an example stands in the HNV, and it promises no restored Name', () => {
    const { desc } = real.find((o) => o.id === 'hnv');
    const names = desc.match(/\(([^)]+)\)/)[1].split(', ');
    const hnv = read('src/data/bible-hnv.js');
    expect(names.length).toBeGreaterThan(1);
    expect(names.filter((n) => !new RegExp('\\b' + n + '\\b').test(hnv))).toEqual([]);
    expect(desc).not.toMatch(/restored/i);
  });

  it('is written with the app\u2019s own apostrophe', () => {
    expect(real.filter((o) => o.desc.includes("'")).map((o) => o.id)).toEqual([]);
  });

  it.skipIf(!inTheApp('rnkjv'))('the page about the Restored editions keeps its verb to the number of what it names', async () => {
    mount(REAL_EDITIONS, { TRANSLATION_OPTIONS: real });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Bible translation: / })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'About the Restored Name editions' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Three more rules' })); });
    const rows = [...document.querySelectorAll('.ws4-rn-pair')].map((r) => [...r.children].map((c) => c.textContent).join(' '));
    expect(rows).toEqual([
      'Jesus becomes YahuShua',
      'Jesus Christ becomes YahuShua HaMashiach',
      'The Christ becomes HaMashiach',
      'Christ, everywhere else becomes Mashiach',
      'False christs become false messiahs',
      'Christ, in John\u2019s notes becomes the Anointed',
      'Bar-Jesus, Justus stay unchanged',
    ]);
  });
});
