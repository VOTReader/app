/* What bundle-b lends bundle-d (tools/esbuild-lent.mjs): the built bundles, one lending exactly what the other reads. That each lent module
   stands in bundle-b alone is held by tools/check-bundle-state.test.js. */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LENT, optionsOf } from './esbuild-lent.mjs';

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets');
const read = (/** @type {string} */ p) => readFileSync(resolve(ASSETS, p), 'utf8');

describe('modules bundle-d takes from bundle-b', () => {
  it('each is a module of the app, listed once', () => {
    expect(LENT.filter((f, i) => !existsSync(resolve(ASSETS, 'src', f)) || LENT.indexOf(f) !== i)).toEqual([]);
  });

  it('bundle-b lends the names bundle-d reads, no more and no fewer', () => {
    const b = read('dist/bundle-b.js'), d = read('dist/bundle-d.js');
    const lent = [...(/window\.__lent=\{([^}]*)\}/.exec(b)?.[1] || '').matchAll(/([\w$]+):/g)].map((m) => m[1]);
    const from = /([\w$]+)=window\.__lent\b/.exec(d)?.[1] || '';
    const took = [...d.matchAll(new RegExp('=' + from.replace(/\$/g, '\\$') + '\\.([\\w$]+)', 'g'))].map((m) => m[1]);
    expect([b.split('window.__lent').length, d.split('window.__lent').length], 'each names it once').toEqual([2, 2]);
    expect(lent.length).toBeGreaterThan(100);
    expect([...new Set(took)].sort()).toEqual([...lent].sort());
  });

  it('bundle-d holds no copy of the table of collections or of the stores\' chunks', () => {
    // Words that stand in the module alone, so a second copy shows whatever the minifier calls its names.
    const d = read('dist/bundle-d.js'), b = read('dist/bundle-b.js');
    for (const mark of ['searchVolId:', '__votChunks']) expect([mark, b.includes(mark), d.includes(mark)]).toEqual([mark, true, false]);
  });

  it('passes on the flags it knows, and refuses one it does not', () => {
    const o = optionsOf(['in.js', '--bundle', '--minify', '--format=iife', '--target=chrome108', '--inject:a.js', '--outfile=out.js']);
    expect(o).toMatchObject({ entryPoints: ['in.js'], bundle: true, minify: true, format: 'iife', target: ['chrome108'], inject: ['a.js'], outfile: 'out.js' });
    expect(() => optionsOf(['in.js', '--splitting'])).toThrow('--splitting');
  });
});
