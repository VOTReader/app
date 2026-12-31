// @ts-nocheck
/* A poem's lines are layout only: the verse keeps its characters, its key and its marks, wherever its lines begin. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import ReactDOM from 'react-dom';
import { render, renderHook, cleanup, act } from '@testing-library/react';
import { HighlightableText } from '../../renderer/annotation-engine.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { VerseWords } from './EditionCompare.jsx';
import { VerseWithNumbers } from './VerseWithNumbers.jsx';
import { LinkCard } from './LinkCard.jsx';
import { Found } from './LibraryList.jsx';
import { VerseRow } from '../scripture-web/verse-rows.jsx';
import { ConnectionRow } from '../scripture-web/connection-row.jsx';
import { translationLines, wholeBibles } from '../../../../../../../tools/translation-lines.js';

const TEXT = 'A Psalm of David. The LORD is my shepherd; I shall not want.', KEY = 'bible:psalms:23:1', CODE = 'TA18A25';
const mark = (words, over = {}) => { const start = TEXT.indexOf(words); AnnotationStore.add(KEY, { id: words, groupId: words, kind: 'highlight', color: 'gold', start, end: start + words.length, text: words, created: 1, ...over }); };
let mod;
beforeEach(async () => { vi.resetModules(); globalThis.ReactDOM = ReactDOM; globalThis.AnnotationStore = AnnotationStore; globalThis.NoteStore = NoteStore; AnnotationStore.replaceAll({}); mod = await import('./VerseLines.jsx'); });
afterEach(() => { cleanup(); delete globalThis.fetch; });

/* Safari finds the word under a finger by the direction of the box its line stands in: at the ends of a Hebrew line in a box from
   the left it named the word at the other end (app.css; jsdom lays nothing out). */
it('a verse in Hebrew stands in a box from the right, and one in Greek does not', () => {
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../app.css'), 'utf8');
  const [, box] = /** @type {RegExpExecArray} */ (/^ *(\.rd-quote:has\(.*\[data-ow\].*\)) \{ direction:rtl; \}/m.exec(css) || ['', 'none']);
  const stands = (/** @type {string} */ words, /** @type {string} */ cls) => render(<div className={cls}>{mod.quotesKept(words, 'bible:genesis:1:5')}</div>).container.querySelector(box) !== null;
  expect(['rd-quote', 'rd-quote note-sheet-anchor', 'jrn-passage-text', 'note-row-anchor'].map((cls) => stands('לָאוֹר יוֹם', cls))).toEqual([true, true, true, true]);
  expect(stands('Ἐν ἀρχῇ', 'rd-quote')).toBe(false);
});

describe('the lines of a verse', () => {
  it('leave its characters as they are, with and without marks', () => {
    const lines = mod.linesFrom(CODE, 1, TEXT);
    const { container, rerender } = render(<HighlightableText text={TEXT} hlKey={KEY} lines={lines} />);
    const words = () => container.querySelector('[data-hl-key]').textContent;
    expect(words()).toBe(TEXT);
    act(() => { mark('David. The LORD'); mark('shepherd; I'); });
    rerender(<HighlightableText text={TEXT} hlKey={KEY} lines={lines} />);
    expect(words()).toBe(TEXT);
    const marked = (id) => [...container.querySelectorAll('mark[data-group-id="' + id + '"]')].map((m) => m.textContent).join('');
    expect(marked('David. The LORD')).toBe('David. The LORD');
    expect(marked('shepherd; I')).toBe('shepherd; I');
  });

  it('begin where the file says; the space between two lines stands in the break', () => {
    const { container } = render(<HighlightableText text={TEXT} hlKey={KEY} lines={mod.linesFrom(CODE, 1, TEXT)} />);
    expect([...container.querySelectorAll('.vl')].map((v) => v.textContent)).toEqual(['', ' ', ' ']);
    expect(container.querySelector('.verse-title').textContent).toBe('A Psalm of David.');
    expect(container.querySelector('.verse-num-at').dataset.n).toBe('1');
    expect(container.querySelector('.verse-num-at').getAttribute('aria-hidden')).toBe('true');
  });

  it('take the LSV\'s own mark for a line\'s end with them: it stands in the break, and in the verse that runs on as printed', () => {
    const text = 'He refreshes my soul, || He leads me || For His sake;', code = 'AA25A15';
    const box = (poem) => render(<HighlightableText text={text} hlKey={KEY} lines={mod.linesFrom(code, 3, text, poem)} />).container.querySelector('[data-hl-key]');
    const inLines = box(true);
    expect(inLines.textContent).toBe(text);
    expect([...inLines.querySelectorAll('.vl-next')].map((s) => s.textContent)).toEqual([' || ', ' || ']);
    cleanup();
    const runs = box(false);
    expect([runs.textContent, runs.querySelector('.vl')]).toEqual([text, null]);
  });

  it('have one number, whoever speaks in them, and marks leave no second one behind (HNV, Song of Solomon 1:4)', () => {
    const text = 'Take me away with you. Friends We will be glad. Beloved They are right to love you.';
    const { container } = render(<HighlightableText text={text} hlKey={KEY} lines={mod.linesFrom('A+T23A8+T17A8', 4, text)} />);
    const all = () => container.querySelectorAll('.verse-num-at').length;
    expect([...container.querySelectorAll('.verse-title')].map((t) => t.textContent)).toEqual(['Friends', 'Beloved']);
    expect(all()).toBe(0);
    act(() => AnnotationStore.add(KEY, { id: 'm', groupId: 'm', kind: 'highlight', color: 'gold', start: 31, end: 38, text: text.slice(31, 38), created: 1 }));
    expect(container.querySelectorAll('mark').length).toBeGreaterThan(0);
    act(() => AnnotationStore.replaceAll({}));
    expect(all()).toBe(0);
    expect(container.querySelector('[data-hl-key]').textContent).toBe(text);
  });

  it('name who speaks above his line, no letter of it in the verse, and number a verse after its first speaker', () => {
    const text = 'We will be glad. They are right.';
    const draw = (code) => render(<HighlightableText text={text} hlKey={KEY} lines={mod.linesFrom(code, 4, text)} />).container;
    const mid = draw('A+<Beloved>A17');
    expect(mid.querySelector('[data-hl-key]').textContent).toBe(text);
    expect([...mid.querySelectorAll('.verse-said')].map((e) => e.dataset.said)).toEqual(['Beloved']);
    expect(mid.querySelectorAll('.verse-num-at').length).toBe(0);
    cleanup();
    const first = draw('+<Friends>AA17');
    expect(first.querySelector('[data-hl-key]').textContent).toBe(text);
    expect(first.querySelectorAll('.verse-num-at').length).toBe(1);
    const said = first.querySelector('.verse-said'), num = first.querySelector('.verse-num-at');
    expect(said.dataset.said).toBe('Friends');
    expect(said.compareDocumentPosition(num) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mod.linesFrom('+<Friends>AA17', 4, text).title).toBe(true);
  });

  it('a line that would begin inside a word leaves the verse a paragraph', () => {
    expect(mod.linesFrom('TA19A24', 1, TEXT)).toBe(null);
    expect(mod.linesFrom('TA18A2500', 1, TEXT)).toBe(null);
  });
});

describe('a verse whose reader has not asked for lines (Poetry in lines, off)', () => {
  const draw = (code, text, n = 1) => { const lines = mod.linesFrom(code, n, text, false); return { lines, box: render(<HighlightableText text={text} hlKey={KEY} lines={lines} />).container }; };

  it('runs on as it always did', () => {
    expect(mod.linesFrom('AB17+A25', 1, 'He makes me to lie down in green pastures; He leads me beside the still waters.', false)).toBe(null);
    expect(mod.linesFrom('P', 1, TEXT, false)).toBe(null);
  });

  it('has its title above it, the number at its first words, and the rest in one run', () => {
    const { lines, box } = draw(CODE, TEXT);
    expect(lines).toMatchObject({ title: true, gap: false, run: true });
    expect(box.querySelector('.verse-title').textContent).toBe('A Psalm of David.');
    expect([...box.querySelectorAll('.vl')].map((v) => v.textContent)).toEqual(['', ' ']);
    expect(box.querySelectorAll('.verse-num-at').length).toBe(1);
    expect(box.querySelector('[data-hl-key]').textContent).toBe(TEXT);
  });

  it('keeps every letter under its marks', () => {
    const { lines, box } = draw(CODE, TEXT);
    act(() => { mark('David. The LORD'); mark('shepherd; I'); });
    expect(lines.cuts.sort((a, b) => a - b)).toEqual([0, 17, 18]);
    expect(box.querySelector('[data-hl-key]').textContent).toBe(TEXT);
    expect([...box.querySelectorAll('mark[data-group-id="shepherd; I"]')].map((m) => m.textContent).join('')).toBe('shepherd; I');
  });

  it('says who speaks, each on a row of his own', () => {
    const text = 'Take me away with you. Friends We will be glad. Beloved They are right to love you.';
    const { box } = draw('A+T23A8+T17A8', text, 4);
    expect([...box.querySelectorAll('.verse-title')].map((t) => t.textContent)).toEqual(['Friends', 'Beloved']);
    expect(box.querySelectorAll('.vl-gap').length).toBe(0);
    expect(box.querySelector('[data-hl-key]').textContent).toBe(text);
    cleanup();
    const said = draw('A+<Beloved>A17', 'We will be glad. They are right.', 4).box;
    expect([...said.querySelectorAll('.verse-said')].map((e) => e.dataset.said)).toEqual(['Beloved']);
  });

  it('is laid anew when the reader asks for lines, and back', () => {
    const verses = new Map([[1, CODE]]);
    expect(mod.linesOf(verses, 1, TEXT, false).cuts.length).toBe(3);
    expect(mod.linesOf(verses, 1, TEXT, true).cuts.length).toBe(5);
    expect(mod.linesOf(verses, 1, TEXT, false)).toBe(mod.linesOf(verses, 1, TEXT, false));
  });
});

describe('the lines of a chapter', () => {
  const file = { books: { psalms: [null, null, '1' + CODE] } };
  const chapter = () => renderHook(({ n }) => mod.useChapterLines('nkjv', 'psalms', n), { initialProps: { n: 3 } });
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

  /** A line so slow that the chapter is drawn first; the lines come when `come` is called. */
  const slow = () => { let come; globalThis.fetch = vi.fn(() => new Promise((r) => { come = () => r({ ok: true, json: async () => file }); })); return () => act(async () => { come(); await new Promise((r) => setTimeout(r, 0)); }); };
  const outOfSight = (is) => act(async () => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => is }); document.dispatchEvent(new Event('visibilitychange')); await new Promise((r) => setTimeout(r, 0)); });
  afterEach(() => { delete document.hidden; vi.restoreAllMocks(); });

  it('that come late are laid at once where nobody is reading yet', async () => {
    const come = slow(), page = chapter();
    expect(page.result.current).toBe(null);
    await come();
    expect(mod.linesOf(page.result.current, 1, TEXT).cuts).toEqual(expect.arrayContaining([0, 17, 18, 42, 43]));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['he has touched the page', () => window.dispatchEvent(new Event('pointerdown'))],
    ['he has had the chapter before him a while', () => { const now = performance.now(); vi.spyOn(performance, 'now').mockReturnValue(now + 60000); }],
  ])('that come late are not laid under his eyes (%s), but when he leaves the app', async (_why, reads) => {
    const come = slow(), page = chapter();
    reads();
    await come();
    page.rerender({ n: 3 });
    expect(page.result.current).toBe(null);
    await outOfSight(true);
    expect(page.result.current.has(1)).toBe(true);
  });

  it('that come late are laid when the page is turned: turned back, it stands in lines', async () => {
    const come = slow();
    const page = renderHook(({ active }) => mod.useChapterLines('nkjv', 'psalms', 3, active), { initialProps: { active: true } });
    window.dispatchEvent(new Event('pointerdown'));
    await come();
    expect(page.result.current).toBe(null);
    page.rerender({ active: false });
    await settle();
    page.rerender({ active: true });
    expect(page.result.current.has(1)).toBe(true);
  });

  it('that come late are laid by whoever keeps the reader\'s place, who is told whether he has moved', async () => {
    const come = slow(), lay = vi.fn((change) => change());
    renderHook(() => mod.useChapterLines('nkjv', 'psalms', 3, true, lay));
    await come();
    expect(lay).toHaveBeenCalledTimes(1);
    expect(lay.mock.calls[0][1]).toBe(false);
  });

  it('are asked for again after a failure, at the next chapter', async () => {
    globalThis.fetch = vi.fn(async () => { throw new Error('no signal'); });
    const page = chapter();
    await settle();
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => file }));
    page.rerender({ n: 2 });
    await settle();
    page.rerender({ n: 3 });
    expect(page.result.current.has(1)).toBe(true);
  });

  it('come with the title that stands above a Psalm of the KJV, no part of its verse 1', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ books: {}, titles: { psalms: ['', '', 'A Psalm of David.'] } }) }));
    const page = renderHook(({ n }) => mod.useChapterLines('kjv', 'psalms', n), { initialProps: { n: 1 } });
    await settle();
    page.rerender({ n: 3 });
    expect(mod.titleOf(page.result.current)).toBe('A Psalm of David.');
    expect(mod.linesOf(page.result.current, 1, 'LORD, how are they increased that trouble me!')).toBe(null);
    page.rerender({ n: 1 });
    expect(mod.titleOf(page.result.current)).toBe('');
    expect(mod.titleOf(null)).toBe('');
  });

  describe('come before the text is drawn, on both its ways', () => {
    const INDEX = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../index.html'), 'utf8');
    const LOADER = INDEX.match(/<script>\s*(window\.__makeLazyLoader = function[\s\S]*?)<\/script>/)[1];
    const GLOBALS = ['BOOKS', 'BOOKS_RESTORED', 'MATTHEW_PLAIN'];
    /** The page's own loader; `runs`: the Bible's script has come and run. */
    const loader = () => {
      new Function(LOADER)();
      mod.textWaitsForLines(window);
      const seen = [];
      window.__bibleCorpus.subscribe(() => seen.push('told'));
      window.__loadBibleCorpus().then(() => seen.push('promised'));
      return { seen, runs: () => { for (const g of GLOBALS) window[g] = {}; document.head.querySelector('script[src="dist/bundle-a-bible.js"]').onload(); } };
    };
    afterEach(() => { vi.useRealTimers(); for (const g of [...GLOBALS, '__makeLazyLoader', '__bibleCorpus', '__loadBibleCorpus', '__matthewCorpus', '__loadMatthewCorpus', '__votCorpus', '__loadVotCorpus']) delete window[g]; document.head.innerHTML = ''; });

    it('the corpus says it is here, and the promise is kept, once the lines are here too', async () => {
      const come = slow(), { seen, runs } = loader();
      runs();
      await settle();
      expect(seen).toEqual([]);
      expect(window.__bibleCorpus.loaded).toBe(false);
      await come();
      expect(seen.sort()).toEqual(['promised', 'told']);
      expect(window.__bibleCorpus.loaded).toBe(true);
    });

    it('the app asks the loader for that, and for another edition\'s text too', () => {
      const entry = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../_entry-d.js'), 'utf8');
      expect(entry).toMatch(/^textWaitsForLines\(window\);$/m);
      expect(entry).toMatch(/const loadTranslation = .*loadText\(code\)\.then\(\(\) => linesBeside\(code\)\)/);
    });

    it('but the text waits for no lines that cannot be had', async () => {
      globalThis.fetch = vi.fn(async () => { throw new Error('no signal'); });
      const { seen, runs } = loader();
      runs();
      await settle();
      expect(seen.sort()).toEqual(['promised', 'told']);
    });

    it('nor longer than their time', async () => {
      vi.useFakeTimers();
      slow();
      const { seen, runs } = loader();
      runs();
      await vi.advanceTimersByTimeAsync(300);
      expect(seen).toEqual([]);
      await vi.advanceTimersByTimeAsync(200);
      expect(seen.sort()).toEqual(['promised', 'told']);
    });
  });

  it('the Hebrew and Greek asks for no file; every other edition for one that is there', () => {
    globalThis.fetch = vi.fn(async () => ({ ok: false }));
    renderHook(() => mod.useChapterLines('orig', 'psalms', 23));
    expect(fetch).not.toHaveBeenCalled();
    const assets = resolve(dirname(fileURLToPath(import.meta.url)), '../../..'), lines = translationLines();
    vi.stubGlobal('TRANSLATION_OPTIONS', lines);
    for (const { id } of lines) mod.wantLines(id);
    const asked = fetch.mock.calls.map((c) => c[0]);
    expect(asked).toEqual(['nkjv', ...wholeBibles(lines)].filter((id) => id !== 'orig').map((id) => `lines-${id}.json`));
    for (const file of asked) expect(existsSync(resolve(assets, file)), file).toBe(true);
  });

  it('are a restored-name edition\'s own where its words are longer (KJV-R, the note at the end of Romans)', async () => {
    vi.stubGlobal('TRANSLATION_OPTIONS', [{ id: 'kjv' }, { id: 'rkjv', base: 'kjv' }]);
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ books: { romans: ['2PT5;3PT7'] }, restored: { romans: ['2PT9'] } }) }));
    const page = renderHook(({ code }) => mod.useChapterLines(code, 'romans', 1), { initialProps: { code: 'kjv' } });
    await settle();
    expect(page.result.current.get(2)).toBe('PT5');
    page.rerender({ code: 'rkjv' });
    expect([page.result.current.get(2), page.result.current.get(3)]).toEqual(['PT9', 'PT7']);
    expect(fetch.mock.calls).toEqual([['lines-kjv.json']]);
  });
});

/* The Geneva, Young, Rotherham, the KJV and the Reina-Valera mark no lines, but have words that stand on a row of their own. */
describe('a verse that runs on with a row of its own', () => {
  const draw = (code, text, poem) => { const lines = mod.linesFrom(code, 1, text, poem); return { lines, box: render(<HighlightableText text={text} hlKey={KEY} lines={lines} />).container }; };

  it.each([true, false])('its title above it, the verse as any other, lines asked for or not (%s)', (poem) => {
    const { lines, box } = draw('TP18', TEXT, poem);
    expect(lines).toMatchObject({ title: true, run: true });
    expect(box.querySelector('.verse-title').textContent).toBe('A Psalm of David.');
    expect(box.querySelectorAll('.verse-num-at').length).toBe(1);
    expect(box.querySelector('.verse-prose')).toBe(null);
    expect(box.querySelector('[data-hl-key]').textContent).toBe(TEXT);
  });

  it.each([true, false])('the note at the end of a letter under it, and the verse keeps its number (%s)', (poem) => {
    const text = 'To God only wise, be glory for ever. Amen.  Written to the Romans from Corinthus.';
    const { lines, box } = draw('PT44', text, poem);
    expect(lines).toMatchObject({ title: false, run: true });
    expect(box.querySelector('.verse-title').textContent).toBe('Written to the Romans from Corinthus.');
    expect(box.querySelector('.verse-num-at')).toBe(null);
    expect(box.querySelector('[data-hl-key]').textContent).toBe(text);
  });

  it('both blanks before that note stand in the break, so a color ends with "Amen.", and one that ends between them loses none', () => {
    const text = 'Glory for ever. Amen.  Written to the Romans from Corinthus.', { box } = draw('PT23', text);
    const add = (id, end) => act(() => AnnotationStore.replaceAll({ [KEY]: [{ id, groupId: id, kind: 'highlight', color: 'gold', start: 0, end, text: text.slice(0, end), created: 1 }] }));
    const marks = () => [...box.querySelectorAll('mark')].map((m) => [m.textContent, !!m.closest('.vl')]);
    add('whole', text.length);
    expect(marks()).toEqual([['Glory for ever. Amen.', false], ['  ', true], ['Written to the Romans from Corinthus.', false]]);
    add('half', 22);
    expect(marks()).toEqual([['Glory for ever. Amen.', false], [' ', true]]);
    expect(box.querySelector('[data-hl-key]').textContent).toBe(text);
  });
});

/* The NKJV parts two closing marks by a space, where a row may end: the second stood alone on the next row. */
describe('quotation marks that close one inside the other', () => {
  const SAID = 'He said, ‘Go in peace.’ ” And he said, “ ‘Amen.” ’ ” So it was.';
  const together = (box) => [...box.querySelectorAll('.ui-nowrap')].map((s) => s.textContent);
  const draw = (lines = null) => render(<HighlightableText text={SAID} hlKey={KEY} lines={mod.linesKept(lines, SAID)} />).container;

  it('stay on one row, and the words are the same', () => {
    const box = draw();
    expect(together(box)).toEqual(['.’ ”', '“ ‘', '.” ’ ”']);
    expect(box.querySelector('[data-hl-key]').textContent).toBe(SAID);
    cleanup();
    const plain = render(<p>{mod.quotesKept(SAID)}</p>).container;
    expect(together(plain)).toEqual(['.’ ”', '“ ‘', '.” ’ ”']);
    expect(plain.textContent).toBe(SAID);
    expect(mod.quotesKept('‘Yes,’ “he said.”')).toEqual(['‘Yes,’ “he said.”']);
  });

  it('and so in the Compare list and on a note\'s card', () => {
    const cards = render(<><div className="cmp"><VerseWords verses={[{ n: 1, text: SAID }]} /></div><div className="card"><VerseWithNumbers text={'4. ' + SAID + ' 5. He went.'} refStr="Exodus 9:4-5" /></div></>).container;
    expect(together(cards.querySelector('.cmp'))).toHaveLength(3);
    expect(together(cards.querySelector('.card'))).toHaveLength(3);
    expect(cards.querySelector('.cmp').textContent).toBe(SAID);
    expect(cards.querySelector('.card').textContent).toContain(SAID);
  });

  it('and so wherever a verse is drawn as it stands: the Scripture Web\'s rows, a link\'s card, the lists of marks', () => {
    const end = (verse) => ({ type: 'bible', key: 'bible:luke:4:' + verse, label: 'Luke 4:' + verse, bookId: 'luke', chapter: 4, verse, preview: SAID });
    const { container } = render(<>
      <ul className="a"><VerseRow title="Luke 4:11" text={SAID} open={false} onToggle={() => {}} /></ul>
      <ul className="b"><VerseRow title="Luke 4:11" text={SAID} open onToggle={() => {}} /></ul>
      <ul className="c"><ConnectionRow title="Luke 4:11" quote={SAID} /></ul>
      <div className="d"><LinkCard lnk={{ id: 'l', source: end(1), target: end(11) }} hlKey="bible:luke:4:1" /></div>
      <p className="e"><Found text={SAID} typed="" /></p>
    </>);
    for (const at of ['.a .sw-vr-text', '.b .sw-vr-full', '.c .sw-row-quote', '.d .link-card-preview', '.e']) {
      expect(together(container.querySelector(at)), at).toHaveLength(3);
      expect(container.querySelector(at).textContent, at).toBe(SAID);
    }
  });

  it('and so in a poem\'s lines, whose places stay', () => {
    const lines = mod.linesFrom('AB26', 1, SAID), kept = mod.linesKept(lines, SAID);
    expect(kept.cuts.slice(0, lines.cuts.length)).toEqual(lines.cuts);
    const box = draw(lines);
    expect(together(box)).toEqual(['.’ ”', '“ ‘', '.” ’ ”']);
    expect(box.querySelectorAll('.vl-next').length).toBe(1);
    expect(mod.linesKept(lines, TEXT)).toBe(lines);
  });

  it('with a mark that ends between them, and with a note\'s icon after them', () => {
    const box = draw(), add = (id, start, end) => AnnotationStore.add(KEY, { id, groupId: id, kind: 'highlight', color: 'gold', start, end, text: SAID.slice(start, end), created: 1 });
    act(() => { add('half', 10, 23); });
    expect(SAID.slice(10, 23)).toBe('Go in peace.’');
    expect(together(box)[0]).toBe('.’ ”');
    expect([...box.querySelectorAll('mark[data-group-id="half"]')].map((m) => m.textContent).join('')).toBe('Go in peace.’');
    act(() => { AnnotationStore.replaceAll({}); add('noted', 10, 21); NoteStore.replaceAll({ noted: { id: 'noted', groupId: 'noted', keys: [KEY], body: 'x', created: 1 } }); });
    expect(box.querySelector('.hl-keep').textContent).toBe('peace.’ ”');
    expect(box.querySelector('[data-hl-key]').textContent).toBe(SAID);
    act(() => NoteStore.replaceAll({}));
  });

  it('Hebrew and Greek stand in their own tongue; with a verse’s key each run opens its words, with a letter’s it does not', () => {
    const MIXED = 'For Joshua (יהושע), and ἐγώ εἰμι.’ ”', box = render(<p>{mod.quotesKept(MIXED, 'bible:zechariah:6:11')}</p>).container;
    const runs = (/** @type {Element} */ el) => [...el.querySelectorAll('[lang]')].map((r) => [r.getAttribute('lang'), r.textContent, r.getAttribute('data-ow'), r.getAttribute('role'), r.getAttribute('dir')]);
    expect(box.textContent).toBe(MIXED);
    expect(runs(box)).toEqual([['he', 'יהושע', 'bible:zechariah:6:11', 'button', null], ['el', 'ἐγώ εἰμι', 'bible:zechariah:6:11', 'button', null]]);
    for (const at of [undefined, '', 'letter:the-wide-path:3', 'bible:zechariah:6', 'bible:zechariah:6:11-12']) expect(runs(render(<p>{mod.quotesKept(MIXED, at)}</p>).container), String(at)).toEqual([['he', 'יהושע', null, null, null], ['el', 'ἐγώ εἰμι', null, null, null]]);
  });

  it('the one Hebrew name the letters quote is known by the note it stands in, and by nothing less', () => {
    expect(mod.verseNamed('In Zechariah 6:11, the original Hebrew word for Joshua is Yahushua (יהושע)')).toBe('bible:zechariah:6:11');
    expect(mod.verseNamed('The Name of The Lord - YahuShua (יהושע)')).toBe('');
  });
});
