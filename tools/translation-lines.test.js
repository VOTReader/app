// @ts-nocheck
/* One line in TRANSLATION_OPTIONS (index.html) is a whole translation. This names what a line still lacks, and what is
   left of one that was taken out (docs/DATA-FORMATS.md, "One translation more, or one less"). */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translationLines, wholeBibles } from './translation-lines.js';
import { editionFiles } from '../app/src/main/assets/src/utils/offline-editions.js';
import { BIBLE_AUDIO_EDITIONS } from '../app/src/main/assets/src/utils/audio-track.js';

const TOOLS = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(TOOLS, '../app/src/main/assets');
const read = (file) => readFileSync(resolve(ASSETS, file), 'utf8');
const SUMS = JSON.parse(readFileSync(resolve(TOOLS, 'bible-sums.json'), 'utf8'));

/** What stands between this list and an app that is right, each in a line that says what to do. */
function missing(lines) {
  const said = [], ids = lines.map((o) => o.id), worker = read('service-worker.js');
  for (const o of lines) {
    const say = (what) => said.push(`${o.label || '?'} (${o.id}): ${what}`);
    if (!/^[a-z]{2,8}$/.test(o.id)) say('its id has to be two to eight small letters');
    if (lines.some((p) => p !== o && (p.id === o.id || p.label === o.label))) say('another line has the same id or label');
    if (!/^\S.* — \S/.test(o.desc || '')) say("its desc has to be 'Name of the translation — what it is, in a few words'");
    for (const at of (o.credit || '').matchAll(/\]\(([^)]*)\)/g)) if (!/^https:\/\//.test(at[1])) say(`its credit links to ${at[1]}`);
    if (o.base && !ids.includes(o.base)) say(`it holds only the verses that differ from ${o.base}, which is in no line`);
    if (o.id !== 'nkjv') {
      const files = editionFiles(o.id), gone = files.filter((f) => !existsSync(resolve(ASSETS, f)));
      if (gone.length) say(`no ${gone.join(', ')}`);
      else {
        const mb = files.reduce((sum, f) => sum + statSync(resolve(ASSETS, f)).size, 0) / 1e6;
        if (!(Math.abs(o.mb - mb) / mb < 0.03)) say(`its size is mb: ${mb.toFixed(2)}`);
        if (!read(files[0]).includes(`var BIBLE_${o.id.toUpperCase()} = `)) say(`${files[0]} does not set BIBLE_${o.id.toUpperCase()}`);
        if (!worker.includes(`'${files[0]}': '`)) say('the service worker does not know its text yet: npm run build');
      }
    }
    if (o.id !== 'orig') {
      const poems = `lines-${o.base || o.id}.json`;
      if (!existsSync(resolve(ASSETS, poems))) say(`no ${poems}: node tools/gen-verse-lines.mjs --rows`);
      else if (!worker.includes(`  './${poems}',`)) say(`the service worker does not keep ${poems} yet: npm run build`);
    }
    if (!SUMS[o.id]) say('no sums of its text: node tools/bible-mends.mjs --sums');
  }
  for (const [name, recording] of Object.entries(BIBLE_AUDIO_EDITIONS)) {
    const code = recording.translation;
    if (code && /^[a-z]+$/.test(code) && !ids.includes(code)) said.push(`the recording ${name} reads ${code}, which is in no line (BIBLE_AUDIO_EDITIONS in src/utils/audio-track.js)`);
  }
  const left = (dir, shape) => readdirSync(dir).filter((f) => { const m = shape.exec(f); return m && m[1] !== 'studies' && !ids.includes(m[1]); });
  const files = [
    ...left(resolve(ASSETS, 'src/data'), /^bible-([a-z]{2,8})\.js$/).map((f) => 'app/src/main/assets/src/data/' + f),
    ...left(ASSETS, /^lines-([a-z]+)\.json$/).map((f) => 'app/src/main/assets/' + f),
    ...left(resolve(TOOLS, 'bible-mends'), /^([a-z]+)\.tsv$/).map((f) => 'tools/bible-mends/' + f),
  ];
  if (files.length) said.push(`in no line any more, so they only weigh on the app: git rm ${files.join(' ')}`);
  const sums = Object.keys(SUMS).filter((id) => !ids.includes(id));
  if (sums.length) said.push(`tools/bible-sums.json still has ${sums.join(', ')}: node tools/bible-mends.mjs --sums`);
  return said;
}

describe('the one list of translations (TRANSLATION_OPTIONS, index.html)', () => {
  const lines = translationLines();

  it('every line has all it needs, and nothing is left of one taken out', () => {
    const said = missing(lines);
    expect(said, '\n' + said.join('\n')).toEqual([]);
  });

  it('a line more: everything it still lacks is named, with the way to it', () => {
    expect(missing([...lines, { id: 'xyz', label: 'XYZ', desc: 'Some Bible — modern' }]).filter((s) => s.startsWith('XYZ'))).toEqual([
      'XYZ (xyz): no ./src/data/bible-xyz.js',
      'XYZ (xyz): no lines-xyz.json: node tools/gen-verse-lines.mjs --rows',
      'XYZ (xyz): no sums of its text: node tools/bible-mends.mjs --sums',
    ]);
  });

  it('a line less: everything left of it is named, and what leans on it', () => {
    const less = (id) => missing(lines.filter((o) => o.id !== id)).join('\n');
    const last = wholeBibles(lines).filter((id) => !lines.some((o) => o.base === id) && id !== 'orig').at(-1);
    expect(less(last)).toContain(`git rm app/src/main/assets/src/data/bible-${last}.js app/src/main/assets/lines-${last}.json`);
    expect(less(last)).toContain(`tools/bible-sums.json still has ${last}`);
    for (const o of lines.filter((p) => p.base)) expect(less(o.base)).toContain(`${o.label} (${o.id}): it holds only the verses that differ from ${o.base}`);
    for (const [name, { translation }] of Object.entries(BIBLE_AUDIO_EDITIONS)) if (lines.some((o) => o.id === translation)) expect(less(translation)).toContain(`the recording ${name} reads ${translation}`);
  });

  it('a wrong line is told what is wrong with it', () => {
    const one = lines.find((o) => o.id !== 'nkjv' && !o.base), but = (more) => missing(lines.map((o) => (o === one ? { ...o, ...more } : o))).join('\n');
    expect(but({ mb: 1 })).toMatch(new RegExp(`^${one.label} \\(${one.id}\\): its size is mb: \\d+\\.\\d\\d$`, 'm'));
    expect(but({ label: 'NKJV' })).toContain('another line has the same id or label');
    expect(but({ desc: 'Modern' })).toContain("its desc has to be 'Name of the translation — what it is, in a few words'");
    expect(but({ credit: 'From [here](http://example.com)' })).toContain('its credit links to http://example.com');
  });

  it('a page without the list is no empty list', () => {
    expect(() => translationLines('<html></html>')).toThrow('has no "const TRANSLATION_OPTIONS = ["');
  });
});
