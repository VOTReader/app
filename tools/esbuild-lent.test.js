/* What bundle-b lends bundle-d (tools/esbuild-lent.mjs): the built bundles, one lending exactly what the other reads. That each lent module
   stands in bundle-b alone is held by tools/check-bundle-state.test.js. */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from './test-spawn.js'; // esbuild does not run in a page's environment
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

  it('the Scripture Web\'s graphics programs lose their comments and nothing else', () => {
    const script = `
      import { build } from 'esbuild';
      import { programs } from './tools/esbuild-lent.mjs';
      const load = async (plugins) => {
        const out = await build({ entryPoints: ['app/src/main/assets/src/ui/scripture-web/web-renderer.js'], bundle: true, write: false, format: 'esm', charset: 'utf8', plugins });
        const m = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
        return { names: Object.keys(m), all: [m.SHADER_SOURCE, m.TOP_SHADER_SOURCE].flatMap((s) => [s.vertex, s.fragment]) };
      };
      console.log(JSON.stringify([await load([]), await load([programs()])]));`;
    const [was, is] = JSON.parse(String(execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: resolve(ASSETS, '../../../..'), encoding: 'utf8' })));
    const lines = (/** @type {string} */ s) => s.split('\n').map((l) => l.split('//')[0].trimEnd()).filter(Boolean);
    expect(is.names).toEqual(was.names);
    expect(is.all.map(lines)).toEqual(was.all.map(lines));
    for (const program of is.all) {
      expect(program.startsWith('#version 300 es')).toBe(true);
      expect(program).not.toContain('//');
    }
    expect(read('dist/bundle-d.js')).not.toMatch(/\n[ \t]*\/\/ /);
  });

  it('passes on the flags it knows, and refuses one it does not', () => {
    const o = optionsOf(['in.js', '--bundle', '--minify', '--format=iife', '--target=chrome108', '--inject:a.js', '--outfile=out.js']);
    expect(o).toMatchObject({ entryPoints: ['in.js'], bundle: true, minify: true, format: 'iife', target: ['chrome108'], inject: ['a.js'], outfile: 'out.js' });
    expect(() => optionsOf(['in.js', '--splitting'])).toThrow('--splitting');
  });
});
