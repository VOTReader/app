// @ts-nocheck
/* The page a shared link names, beside the app (newcomer, 12-22): tools/first-words.mjs writes it at the deploy,
   index.html's head asks for it and the opening script shows it until the app stands on the same words
   (src/utils/opening.js). Here: the two agree on the names, what is asked and what is not, and what is shown. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageOf, everyPage } from './first-words.mjs';
import { publicPassageKey } from '../app/src/main/assets/src/utils/passage-link.js';
import { phoneTextScale, seedTextScale } from '../app/src/main/assets/src/utils/phone-text-scale.js';
import { LARGE_TEXT_SCALE, largeTextFrom } from '../app/src/main/assets/src/hooks/use-settings.js';
import { landOpening, failOpening } from '../app/src/main/assets/src/utils/opening.js';

const HTML = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../app/src/main/assets/index.html'), 'utf8');
const scripts = HTML.split('<script>').slice(1).map((s) => s.split('</script>')[0]);
const ASK = scripts.find((s) => s.includes('window.__votFirst = {'));
const OPEN = scripts.find((s) => s.includes('window.__votOpening = {'));
const real = window.location.pathname;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** The page's own scripts, at an address; answers from `site` ({ 'first/letter/x.json': html }). */
async function open(search, site = {}) {
  document.body.className = '';
  document.body.innerHTML = '<div id="root"><div class="hydration-loading">VOTReader</div></div>';
  window.history.replaceState(null, '', '/app/' + search);
  const asked = [];
  window.fetch = vi.fn((u) => { asked.push(u); return Promise.resolve({ ok: u in site, json: () => Promise.resolve({ html: site[u] }) }); });
  new Function(ASK)();
  new Function(OPEN)();
  await wait(5);
  return asked;
}
const PAGE = '<div class="mini-title-anchor"><div class="mini-title">T</div></div><header class="hero">T</header><p data-k="letter:x:0">One</p><p data-k="letter:x:1">Two</p>';
const SITE = { 'first/letter/x.json': PAGE };

beforeEach(() => { delete window.__votFirst; delete window.__votOpening; localStorage.clear(); document.documentElement.removeAttribute('style'); });
afterEach(() => { if (window.__votOpening) window.__votOpening.close(); delete window.__votFirst; delete window.__votOpening; delete window.fetch; window.history.replaceState(null, '', real); vi.unstubAllGlobals(); });

describe('the pages written', () => {
  const pages = everyPage();
  it('every letter, entry and study a link may name, once each', () => {
    expect(pages.length).toBeGreaterThan(800);
    expect(new Set(pages.map(pageOf)).size).toBe(pages.length);
    expect(pages.filter((k) => publicPassageKey(k) !== k)).toEqual([]);
  });

  it('index.html asks for exactly the file the tool writes', async () => {
    for (const key of ['bible:john:3:16', 'bible:1-john:2:1', 'letter:the-wide-path:3', 'wtlb:who-you-choose:0', 'study:matthew-5:3', 'wtlb:introduction:2', 'wtlb:introduction:3', 'wtlb:introduction:7']) {
      delete window.__votFirst;
      expect(await open('?p=' + encodeURIComponent(key)), key).toEqual(['first/' + pageOf(publicPassageKey(key)) + '.json']);   // the page the app will open
      expect(window.__votFirst.key).toBe(publicPassageKey(key));
    }
  });
});

describe('what is asked for, and what is not', () => {
  it('nothing without a passage, for a key that is none, where the app is here already, or another translation may be', async () => {
    for (const q of ['', '?songs=words', '?p=', '?p=letter:../../x:1', '?p=journal:a:1', '?p=%E0%A4%A']) expect(await open(q), q).toEqual([]);
    localStorage.setItem('vot-state', '{"theme":"light"}');
    expect(await open('?p=bible:john:3:16')).toEqual([]);
    expect(await open('?p=letter:x:1')).toHaveLength(1);
    vi.stubGlobal('navigator', { serviceWorker: { controller: {} } });
    expect(await open('?p=letter:x:1')).toEqual([]);
  });
});

describe('what he sees', () => {
  it('the words, with the block the link names marked; no such file: the splash waits, as before', async () => {
    await open('?p=letter:x:1', SITE);
    expect(document.querySelector('#opening [data-led-to]').textContent).toBe('Two');
    expect(document.querySelector('#opening .opening-bar').textContent).toBe('VOTReader');
    expect(document.querySelector('#opening .hydration-loading')).toBeNull();
    window.__votOpening.close();
    await open('?p=letter:y:1', SITE);
    expect(document.querySelector('#opening .hydration-loading')).not.toBeNull();
    expect(document.querySelector('#opening .screen-scroll')).toBeNull();
  });

  it('what went wrong stands in a line under the words, and trying again takes it away; the words stay', async () => {
    await open('?p=letter:x:1', SITE);
    const again = vi.fn();
    window.__votOpening.say('Couldn’t load these words.', 'Try again', again);
    window.__votOpening.say('Couldn’t load these words.', 'Try again', again);
    expect(document.querySelectorAll('#opening .opening-note')).toHaveLength(1);
    expect(document.querySelector('#opening').textContent).toContain('Two');
    document.querySelector('.opening-note button').click();
    failOpening({ text: 'Couldn’t load these words.', under: 'VOTReader did not finish loading.', button: 'Try again', onTap: again });
    expect(document.querySelector('.opening-note').textContent, 'he has the words: it is the app that is missing').toContain('VOTReader did not finish loading.');
    document.querySelector('.opening-note button').click();
    expect(again).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.opening-note')).toBeNull();
    expect(document.querySelector('#opening').textContent).toContain('Two');
  });

  it('words that come after something went wrong are shown all the same, with the line under them (12-23)', async () => {
    let come = () => {};
    await open('?p=letter:x:1', {});
    window.__votOpening.close(); delete window.__votOpening; delete window.__votFirst;
    document.body.innerHTML = '<div id="root"><div class="hydration-loading">VOTReader</div></div>';
    window.history.replaceState(null, '', '/app/?p=letter:x:1');
    window.fetch = vi.fn(() => new Promise((r) => { come = () => r({ ok: true, json: () => Promise.resolve({ html: PAGE }) }); }));
    new Function(ASK)(); new Function(OPEN)();
    failOpening({ text: 'Couldn’t load these words.', under: 'VOTReader did not finish loading.', button: 'Try again', onTap: vi.fn() });
    expect(document.querySelector('#opening .boot-failed').textContent).toContain('Couldn’t load these words.');
    come();
    await wait(5);
    expect(document.querySelector('#opening').textContent).toContain('Two');
    expect(document.querySelector('#opening .boot-failed')).toBeNull();
    expect(document.querySelector('.opening-note .boot-failed-text').textContent).toBe('VOTReader did not finish loading.');
  });

  it('the phone\'s own text size, to the same step the app will take; a size he chose is left alone', async () => {
    const styles = window.getComputedStyle;
    for (const px of [17, 20, 23, 28, 53, 12]) {
      vi.stubGlobal('CSS', { supports: (p) => p === 'font', escape: (s) => s });
      window.getComputedStyle = () => ({ fontSize: px + 'px', width: '0px' });
      const app = seedTextScale(phoneTextScale(window)) || '1';
      await open('?p=letter:x:1', SITE);
      expect(document.documentElement.style.getPropertyValue('--font-scale'), px + ' px').toBe(app);
      expect(document.documentElement.classList.contains('vot-large-text'), px + ' px').toBe(Number(app) >= LARGE_TEXT_SCALE);
      document.documentElement.classList.remove('vot-large-text');
      window.__votOpening.close();
    }
    // ... and lays out for large text where the app does, on a narrow phone too
    for (const [w, h, px] of [[360, 780, 25.5], [390, 844, 28], [390, 844, 27.2], [412, 915, 28]]) {
      vi.stubGlobal('screen', { width: w, height: h });
      window.getComputedStyle = () => ({ fontSize: px + 'px', width: '0px' });
      await open('?p=letter:x:1', SITE);
      expect(document.documentElement.classList.contains('vot-large-text'), w + ' at ' + px).toBe(Number(document.documentElement.style.getPropertyValue('--font-scale')) >= largeTextFrom());
      document.documentElement.classList.remove('vot-large-text');
      window.__votOpening.close();
    }
    document.documentElement.removeAttribute('style');
    localStorage.setItem('vot-state', '{"settings":{"fontScale":"1.4"}}');
    await open('?p=letter:x:1', SITE);
    expect(document.documentElement.style.getPropertyValue('--font-scale')).toBe('');
    window.getComputedStyle = styles;
  });

  it('the app comes in at the line he is reading, once his finger is off and the page is still', async () => {
    await open('?p=letter:x:1', SITE);
    const o = window.__votOpening;
    const root = document.getElementById('root');
    root.innerHTML = '<div class="pager-page is-active"><div class="screen-scroll"><p data-hl-key="letter:x:0">One</p><p data-hl-key="letter:x:1">Two</p></div></div>';
    const app = root.querySelector('.screen-scroll');
    const at = (el, top) => { el.getBoundingClientRect = () => ({ top, bottom: top + 100, height: 100 }); };
    o.words.getBoundingClientRect = () => ({ top: 66 });
    at(o.words.querySelector('[data-k="letter:x:0"]'), -80);     // read past
    at(o.words.querySelector('[data-k="letter:x:1"]'), 20);      // the line he is on
    at(app.querySelector('[data-hl-key="letter:x:1"]'), 320);    // the app stands elsewhere
    app.scrollTop = 1000;
    o.words.dispatchEvent(Object.assign(new Event('touchstart'), { touches: [{}] }));
    landOpening();
    app.dispatchEvent(new Event('vot:landing'));
    await wait(420);
    expect(o.el, 'his finger is on the words').not.toBeNull();
    o.words.dispatchEvent(Object.assign(new Event('touchend'), { touches: [] }));
    await wait(120);
    expect(o.el, 'they may still be moving').not.toBeNull();
    await vi.waitFor(() => expect(o.el).toBeNull(), { timeout: 2000 });
    expect(app.scrollTop).toBe(1300);
  });
});
