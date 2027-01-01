// @ts-nocheck
/* One line in TRANSLATION_OPTIONS (index.html) is a whole translation. This names what a line still lacks, and what is
   left of one that was taken out (docs/DATA-FORMATS.md, "One translation more, or one less"). */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { booksOf } from './translation-books.js';
import { inTheApp, translationLines, wholeBibles } from './translation-lines.js';
import { versesOf } from './bible-mends.mjs';
import { editionFiles } from '../app/src/main/assets/src/utils/offline-editions.js';
import { numberIn } from '../app/src/main/assets/src/data/translations.js';
import { marksWholeVerse } from '../app/src/main/assets/src/utils/whole-verse.js';
import { BIBLE_AUDIO_EDITIONS } from '../app/src/main/assets/src/utils/audio-track.js';

const TOOLS = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(TOOLS, '../app/src/main/assets');
const read = (file) => readFileSync(resolve(ASSETS, file), 'utf8');
const GLOBALS = [...readFileSync(resolve(TOOLS, 'eslint-globals.generated.js'), 'utf8').matchAll(/^ +BIBLE_([A-Z]{2,8}):/gm)].map((m) => m[1].toLowerCase()).filter((id) => id !== 'studies');
const SUMS = JSON.parse(readFileSync(resolve(TOOLS, 'bible-sums.json'), 'utf8'));

/** Two verses side by side that a Bible prints the other way round than the NKJV, told by the words only one of the two has there (so in English
 *  alone): 'philippians 1:16' for 16 and 17. */
const long = (text) => new Set(text.toLowerCase().match(/\p{L}{4,}/gu)), KNOWN = new Map();
let pairs = null;
function turned(id) {
  pairs ||= [...versesOf('nkjv')].map(([at, text]) => [at, long(text)]).map(([at, a], i, all) => {
    const [next, b] = all[i + 1] || ['', new Set()];
    return { at, next, only: [[...a].filter((w) => !b.has(w)), [...b].filter((w) => !a.has(w))] };
  });
  if (!KNOWN.has(id)) {
    const own = new Map([...versesOf(id)].map(([at, text]) => [at, long(text)]));
    const has = (at, words) => words.filter((w) => own.get(at).has(w)).length;
    KNOWN.set(id, pairs.filter(({ at, next, only: [a, b] }) => own.has(at) && own.has(next)
      && Math.min(has(at, b), has(next, a)) > 1 + Math.max(has(at, a), has(next, b))).map((p) => p.at));
  }
  return KNOWN.get(id);
}

const [twinStale, wordingsStale] = ['build-kjv-twin.mjs', 'build-wordings.mjs'].map((tool) => spawnSync(process.execPath, [resolve(TOOLS, tool), '--check']).status !== 0);

/** What stands between this list and an app that is right, each in a line that says what to do. */
function missing(lines, turnedIn = turned) {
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
        if (!GLOBALS.includes(o.id)) say(`tools/eslint-globals.generated.js does not know BIBLE_${o.id.toUpperCase()} yet: npm run lint:globals`);
        const whole = !!o.base || versesOf(o.id).has('john 1:1');
        if (whole === !!o.ot) say(whole ? 'it says ot: true, and its text has a New Testament' : 'its text has no New Testament, which its line has to say: ot: true');
        for (const at of turnedIn(o.id)) {
          const [, book, chapter, n] = /^(\S+) (\d+):(\d+)$/.exec(at), so = `prints ${at} and ${+n + 1} the other way round than the NKJV, which `;
          if (numberIn(book, +chapter, +n, 'nkjv', o.id) !== +n + 1) say(so + '_TURNED in src/data/translations.js has to say');
          if ([+n, +n + 1].some((v) => marksWholeVerse(`bible:${book}:${chapter}:${v}`, { start: 0, whole: 'nkjv' }, o.id))) say(so + 'MOVED in src/utils/whole-verse.js has to say');
        }
      }
    }
    const laid = `lines-${o.base || o.id}.json`;
    if (!existsSync(resolve(ASSETS, laid))) say(`no ${laid}: node tools/gen-verse-lines.mjs --rows`);
    else {
      if (!worker.includes(`  './${laid}',`)) say(`the service worker does not keep ${laid} yet: npm run build`);
      if (!JSON.parse(read(laid)).paras) say('its paragraphs are told nowhere: its rows in tools/bible-paragraphs.tsv (docs/DATA-FORMATS.md), then node tools/gen-verse-lines.mjs --rows');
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
  const of = (f) => /([a-z]+)\.\w+$/.exec(f)[1];
  for (const id of new Set(files.map(of))) said.push(`${id} is in no line any more: git rm ${files.filter((f) => of(f) === id).join(' ')}`);
  // The search reads the verses in the words of the KJV, the most read ones in the BSB's too.
  if (twinStale) said.push('search-kjv-twin.json was made from other texts: node tools/build-kjv-twin.mjs');
  // ...and finds a line in the words of any of them.
  if (wordingsStale) said.push('semantic/wordings-*.bin was made from other texts: node tools/build-wordings.mjs');
  const names = GLOBALS.filter((id) => !ids.includes(id)).map((id) => 'BIBLE_' + id.toUpperCase());
  if (names.length) said.push(`tools/eslint-globals.generated.js still has ${names.join(', ')}: npm run lint:globals`);
  const sums = Object.keys(SUMS).filter((id) => !ids.includes(id.replace(/ before$/, '')));   // 'web before': the words its verses had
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

  it('a line more: two verses that its Bible prints the other way round have to be in both tables', () => {
    const one = lines.find((o) => o.id !== 'nkjv' && !turned(o.id).length);
    expect(missing(lines, (id) => (id === one.id ? ['john 3:16'] : turned(id))).filter((s) => s.startsWith(`${one.label} (${one.id}): prints john 3:16 and 17`)).map((s) => s.split('NKJV, which ')[1])).toEqual([
      '_TURNED in src/data/translations.js has to say', 'MOVED in src/utils/whole-verse.js has to say']);
  });

  it('a line less: everything left of it is named, and what leans on it', () => {
    const less = (id) => missing(lines.filter((o) => o.id !== id)).join('\n');
    const last = wholeBibles(lines).filter((id) => !lines.some((o) => o.base === id) && id !== 'orig').at(-1);
    expect(less(last)).toContain(`git rm app/src/main/assets/src/data/bible-${last}.js app/src/main/assets/lines-${last}.json`);
    expect(less(last)).toContain(`tools/bible-sums.json still has ${last}`);
    expect(less(last)).toContain(`tools/eslint-globals.generated.js still has BIBLE_${last.toUpperCase()}: npm run lint:globals`);
    for (const o of lines.filter((p) => p.base)) expect(less(o.base)).toContain(`${o.label} (${o.id}): it holds only the verses that differ from ${o.base}`);
    for (const [name, { translation }] of Object.entries(BIBLE_AUDIO_EDITIONS)) if (lines.some((o) => o.id === translation)) expect(less(translation)).toContain(`the recording ${name} reads ${translation}`);
  });

  it('a Bible that is only an Old Testament has to say so, and a whole one not', () => {
    const one = lines.find((o) => o.id !== 'nkjv' && !o.base && !o.ot);
    expect(missing(lines.map((o) => (o === one ? { ...o, ot: true } : o)))).toContain(`${one.label} (${one.id}): it says ot: true, and its text has a New Testament`);
    expect([booksOf(one).length, booksOf({ ot: true }).at(-1)]).toEqual([66, 'malachi']);
  });

  it('a wrong line is told what is wrong with it', () => {
    const one = lines.find((o) => o.id !== 'nkjv' && !o.base), but = (more) => missing(lines.map((o) => (o === one ? { ...o, ...more } : o))).join('\n');
    expect(but({ mb: 1 })).toMatch(new RegExp(`^${one.label} \\(${one.id}\\): its size is mb: \\d+\\.\\d\\d$`, 'm'));
    expect(but({ label: 'NKJV' })).toContain('another line has the same id or label');
    expect(but({ desc: 'Modern' })).toContain("its desc has to be 'Name of the translation — what it is, in a few words'");
    expect(but({ credit: 'From [here](http://example.com)' })).toContain('its credit links to http://example.com');
  });

  it('two verses that change places are found by their words, and only where they do', () => {
    const found = Object.fromEntries(lines.map((o) => [o.id, o.id === 'nkjv' ? [] : turned(o.id)]).filter(([, at]) => at.length));
    for (const id of ['bsb', 'net', 'asv', 'ebr']) if (inTheApp(id)) expect(found[id], id).toEqual(['philippians 1:16']);
    for (const id of ['web', 'hnv']) if (inTheApp(id)) expect(found[id], id).toEqual(['matthew-plain 23:13']);
    for (const id of ['kjv', 'gnv', 'lsv', 'ylt', 'rkjv', 'rnkjv', 'orig']) expect(found[id], id).toBeUndefined();
  });

  it('a page without the list is no empty list', () => {
    expect(() => translationLines('<html></html>')).toThrow('has no "const TRANSLATION_OPTIONS = ["');
  });
});
