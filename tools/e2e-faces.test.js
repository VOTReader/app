// tools/e2e-faces.mjs --fonts-dir: the served app must keep working (every bundle still compiles) and must ask
// for the Android serif wherever it asked for the generic one, and nowhere else (sans-serif, Atkinson untouched).
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { rewriteForAndroid, androidFontFaces, ANDROID_FONTS, ANDROID_SERIF } from './e2e-faces.mjs';

const ASSETS = resolve(__dirname, '..', 'app', 'src', 'main', 'assets');
const FACES = androidFontFaces(ANDROID_FONTS);

describe('rewriteForAndroid', () => {
  it('maps the generic serif, drops Georgia and Times, leaves sans-serif and named faces alone', () => {
    const css = ".a{font-family:var(--font-body, Georgia, serif)}.b{font-family:'Atkinson Hyperlegible', Roboto, 'Segoe UI', system-ui, sans-serif}.c{font:600 1rem 'Times New Roman', serif}.d{font-family:\"EB Garamond\",serif}";
    const out = rewriteForAndroid(css, '.css', FACES);
    expect(out).toContain(`var(--font-body, ${ANDROID_SERIF})`);
    expect(out).toContain("system-ui, sans-serif}");
    expect(out).toContain(`600 1rem ${ANDROID_SERIF}`);
    expect(out).toContain(`"EB Garamond",${ANDROID_SERIF}`);
    expect(out).not.toMatch(/Georgia|Times New Roman/);
    expect(out.startsWith('@font-face{font-family:VOTAndroidSerif;font-weight:400')).toBe(true);
  });

  it('declares only the four static faces Android has (400 / 700, normal / italic)', () => {
    expect(FACES.match(/@font-face/g)).toHaveLength(4);
    expect([...FACES.matchAll(/font-weight:(\d+)/g)].map((m) => m[1]).sort()).toEqual(['400', '400', '700', '700']);
  });

  it('keeps every built bundle compiling and leaves no generic serif in the built CSS', () => {
    const dist = resolve(ASSETS, 'dist');
    for (const f of readdirSync(dist).filter((x) => x.endsWith('.js'))) {
      const src = readFileSync(resolve(dist, f), 'utf8');
      expect(() => new vm.Script(rewriteForAndroid(src, '.js', FACES), { filename: f })).not.toThrow();
    }
    const css = rewriteForAndroid(readFileSync(resolve(dist, 'app.min.css'), 'utf8'), '.css', FACES);
    expect(css).not.toMatch(/[\s,:(]serif\s*[;,)}]/);
    expect(css).toMatch(/sans-serif/);
    const html = rewriteForAndroid(readFileSync(resolve(ASSETS, 'index.html'), 'utf8'), '.html', FACES);
    expect(html).toContain('<style id="vot-android-faces">@font-face');
  });
});
