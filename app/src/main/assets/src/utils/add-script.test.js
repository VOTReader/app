import { describe, it, expect, vi, afterEach } from 'vitest';
import { addScript } from './add-script.js';
import { ensureVerseRelated } from './verse-about.js';

/** @type {HTMLScriptElement[]} */
let put = [];
const page = () => { put = []; vi.spyOn(document.head, 'appendChild').mockImplementation((el) => { put.push(/** @type {any} */ (el)); return el; }); };
/** What the browser does with a file it could not read as a script: its error, then its load. @param {HTMLScriptElement} s */
const comesBroken = (s) => { window.dispatchEvent(new ErrorEvent('error', { filename: s.src, message: "Unexpected token '<'" })); /** @type {any} */ (s).onload(); };
afterEach(() => { vi.restoreAllMocks(); delete /** @type {any} */ (window).VERSE_RELATED; });

describe('addScript', () => {
  it('a file that came broken has not come; another file\u2019s error is not its own', () => {
    page();
    const came = vi.fn(), failed = vi.fn();
    addScript('src/data/a.js', came, failed);
    addScript('src/data/b.js', came, failed);
    comesBroken(put[0]);
    expect([came.mock.calls.length, failed.mock.calls.length]).toEqual([0, 1]);
    /** @type {any} */ (put[1]).onload();
    expect([came.mock.calls.length, failed.mock.calls.length]).toEqual([1, 1]);
  });

  it('"Try again" asks for it again', async () => {
    page();
    const first = ensureVerseRelated();
    comesBroken(put[0]);
    expect(await first).toBeNull();
    const again = ensureVerseRelated();
    expect(put.length).toBe(2);
    /** @type {any} */ (window).VERSE_RELATED = { counts: '' };
    /** @type {any} */ (put[1]).onload();
    expect(await again).toEqual({ counts: '' });
  });
});
