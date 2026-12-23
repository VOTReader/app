/* What bundle-b lends bundle-d (tools/esbuild-lent.mjs): the list the build reads and the one _entry-b.js puts on window.__lent are one, and the
   built bundles hold each of these modules once. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LENT, optionsOf } from './esbuild-lent.mjs';

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets');
const read = (/** @type {string} */ p) => readFileSync(resolve(ASSETS, p), 'utf8');

describe('modules bundle-d takes from bundle-b', () => {
  it('_entry-b.js lends the names the build asks for, and no others', () => {
    const block = /window\.__lent = \{\n([\s\S]*?)\n\};/.exec(read('src/stores/_entry-b.js').replace(/\r/g, ''))?.[1] || '';
    const lent = Object.fromEntries([...block.matchAll(/^ {2}\/\/ (\S+)\n {2}(.*),$/gm)].map((m) => [m[1], m[2].split(', ')]));
    expect(lent).toEqual(LENT);
    const names = Object.values(LENT).flat();
    expect(names.filter((n, i) => names.indexOf(n) !== i), 'one object holds them all, so a name is one module\'s').toEqual([]);
  });

  it('each name is one its module exports', () => {
    for (const [file, names] of Object.entries(LENT)) {
      const src = read('src/' + file);
      for (const n of names) expect(new RegExp(`^export (?:const|let|var|class|(?:async )?function) ${n.replace('$', '\\$')}\\b`, 'm').test(src), file + ' ' + n).toBe(true);
    }
  });

  it('the built bundle-d reads them, and holds no copy of the table of collections or of the books', () => {
    const d = read('dist/bundle-d.js'), b = read('dist/bundle-b.js');
    expect(d.split('window.__lent').length - 1, 'read once').toBe(1);
    for (const n of Object.values(LENT).flat()) expect(d.includes('.' + n), 'bundle-d reads ' + n).toBe(true);
    // Words that stand in the module alone, so a second copy shows whatever the minifier calls its names.
    for (const mark of ['searchVolId:', '__votChunks']) expect([mark, b.includes(mark), d.includes(mark)]).toEqual([mark, true, false]);
  });

  it('passes on the flags it knows, and refuses one it does not', () => {
    const o = optionsOf(['in.js', '--bundle', '--minify', '--format=iife', '--target=chrome108', '--inject:a.js', '--outfile=out.js']);
    expect(o).toMatchObject({ entryPoints: ['in.js'], bundle: true, minify: true, format: 'iife', target: ['chrome108'], inject: ['a.js'], outfile: 'out.js' });
    expect(() => optionsOf(['in.js', '--splitting'])).toThrow('--splitting');
  });
});
