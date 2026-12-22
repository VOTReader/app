// @ts-nocheck — reads app.css and the screens as text via node fs/path/url, and fakes getBoundingClientRect (house pattern).
/* fit-words.test.js — lw-ui-15: a contents page's hero heading shrinks to fit its widest word, whole (lw-engine-12 #8:
   'Volumes' and 'Matthew' broke mid-word at the Pixel's 411/427 px at 300 % in Android's serif). jsdom has no layout, so
   the measuring is faked here; the proof on screen is tools/e2e-textzoom.mjs --fonts-dir android at 300 %. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { headingWords, nextFitScale, measureFitScale } from './fit-words.js';

const here = dirname(fileURLToPath(import.meta.url));
const src = (p) => readFileSync(resolve(here, '..', p), 'utf8');

describe('nextFitScale', () => {
  it('stays 1 where the widest word fits (every phone at 100 %)', () => {
    expect(nextFitScale(1, 200, 330)).toBe(1);
    expect(nextFitScale(1, 330, 330)).toBe(1);
  });
  it('shrinks so the widest word fits the line, measured at any scale', () => {
    // 'Volumes' ~ 393 px of Noto Serif Bold at 90 px, a 411 px phone's hero line ~ 369 px
    const s = nextFitScale(1, 393, 369);
    expect(s).toBeLessThan(1);
    expect(393 * s).toBeLessThanOrEqual(369);
    // measured again at that scale it is stable (no creep)
    expect(nextFitScale(s, 393 * s, 369)).toBeGreaterThanOrEqual(s);
  });
  it('grows back to 1 when the room comes back (a wider window, a smaller text size)', () => {
    expect(nextFitScale(0.8, 0.8 * 300, 400)).toBe(1);
  });
  it('never goes under its floor and is 1 when nothing was measured (jsdom)', () => {
    expect(nextFitScale(1, 5000, 100)).toBe(0.35);
    expect(nextFitScale(1, 0, 300)).toBe(1);
    expect(nextFitScale(1, 300, 0)).toBe(1);
  });
});

describe('headingWords', () => {
  it('splits on spaces only', () => {
    expect(headingWords('  The Volumes  of Truth ')).toEqual(['The', 'Volumes', 'of', 'Truth']);
    expect(headingWords('')).toEqual([]);
  });
});

describe('measureFitScale', () => {
  afterEach(() => vi.restoreAllMocks());
  it('measures each word in an off-flow span inside the heading, then removes it', () => {
    const h = document.createElement('h1');
    h.textContent = 'The Volumes of Truth';
    document.body.appendChild(h);
    const widths = { The: 150, Volumes: 393, of: 80, Truth: 230 };
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () { return { width: widths[this.textContent] || 0 }; });
    Object.defineProperty(h, 'clientWidth', { value: 371, configurable: true });
    const s = measureFitScale(h, 1);
    expect(s).toBeCloseTo(369 / 393, 2);
    expect(h.childNodes.length).toBe(1);
    expect(h.textContent).toBe('The Volumes of Truth');
    h.remove();
  });
});

describe('wiring', () => {
  it('app.css multiplies the hero heading size by --hero-fit (1 when unset)', () => {
    const css = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8');
    expect(css).toMatch(/\.sty-hero h1 \{[^}]*font-size:\s*calc\(var\(--ts-display\) \* var\(--hero-fit, 1\)\)/);
  });
  it('every contents page hero heading is a HeroTitle, through the one hero they share', () => {
    for (const f of ['ui/screens/VolumesHome.jsx', 'ui/screens/ChapterIndex.jsx', 'ui/components/VolumeLetterIndex.jsx', 'ui/screens/BibleStudyIndex.jsx', 'ui/screens/StudiesHome.jsx']) {
      const s = src(f);
      expect(s, f).toMatch(/<ContentsHero /);
      expect(s, f).not.toMatch(/<h1>|className="sty-hero"/);
    }
    const parts = src('ui/components/UiParts.jsx');
    expect(parts.slice(parts.indexOf('export function ContentsHero'))).toMatch(/^[^]{0,1600}<HeroTitle>\{title\}<\/HeroTitle>/);
  });
});
