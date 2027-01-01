/* What a reader marks, and what he takes back, is there at the next start, and the letter stands where he left it.
 *
 *   npm run build && node tools/e2e-undo-deletes.mjs
 *
 * Two phones side by side:
 *   marks   a highlight and a note made by hand are the same after a reload, over the same words; and the letter, left at its very
 *           top, opens at its top although what stands over the text is 99 px taller while the app starts (a face not yet there)
 *   lists   a bookmark, a link and a visit are deleted by hand: Undo puts each list back exactly as it was, for good; deleted again
 *           without Undo, they stay gone */
import { claim, done, highlight, letter, onDisk, openBrowser, phone, press, serveApp, until, up, writeNote } from './save-kit.mjs';

const { reader } = await openBrowser();
const again = async (/** @type {import('puppeteer').Page} */ page) => { await page.reload({ waitUntil: 'domcontentloaded' }); await up(page); };
const SCROLLER = '.pager-page.is-active .screen-scroll, .screen-layout > .screen-scroll';

async function marks() {
  const NOTE = 'walk-note: kept through a reload';
  const page = await phone(reader, await serveApp(), { at: letter('christmas:1'), before: () => {
    if (!sessionStorage.getItem('walk-tall')) return;
    const style = document.createElement('style'); style.id = 'walk-tall'; style.textContent = '.hero-title{padding-bottom:99px!important}';
    new MutationObserver((_m, o) => { if (document.head) { document.head.append(style); o.disconnect(); } }).observe(document, { childList: true, subtree: true });
  } });
  const mark = await highlight(page);
  await writeNote(page, mark.id, NOTE);
  await press(page, /^Save$/, '.note-sheet-save');
  await until(page, 'the note is shut', () => !document.querySelector('.note-sheet textarea'));
  const notes = () => page.evaluate(() => JSON.stringify(/** @type {any} */ (window).NoteStore.all())), his = await notes();
  // Down the letter and back to its top: the place kept now names the first words and how far over them the top is.
  await page.evaluate(async (s) => { const frame = () => new Promise((r) => requestAnimationFrame(r)); for (const y of [900, 0]) { /** @type {Element} */ (document.querySelector(s)).scrollTop = y; await frame(); await frame(); } }, SCROLLER);
  await until(page, 'the top is kept as his place', () => {
    const w = /** @type {any} */ (window); w.__flushPersistState();   // what a page does as it leaves
    return (w.StateStore.get()?.tabs || []).some((/** @type {any} */ t) => Object.values(t.scrollPositions || {}).some((p) => p && p.anchorKey && p.y === 0));
  });
  await page.evaluate(() => { sessionStorage.setItem('walk-tall', '1'); const w = /** @type {any} */ (window); return Promise.all([w.StateStore.whenSaved(), w.AnnotationStore.whenSaved(), w.NoteStore.whenSaved()]); });
  const height = () => page.evaluate(() => /** @type {Element} */ (document.querySelector('.pager-page.is-active .hero-title, .hero-title')).getBoundingClientRect().height);
  const low = await height();
  await again(page);
  const seen = await until(page, 'the mark is on the words again', (/** @type {string} */ id) => {
    const m = [...document.querySelectorAll(`[data-group-id="${id}"]`)];
    return !document.body.classList.contains('scroll-restoring') && !!m.length && { key: m[0].closest('[data-hl-key]')?.getAttribute('data-hl-key'), text: m.map((x) => x.textContent).join('') };
  }, mark.id);
  claim('marks: the highlight is over the same words after a reload', seen.key === mark.key && seen.text === mark.text, seen);
  claim('marks: and its note reads the same', await onDisk(page, NOTE) && await notes() === his, await notes());
  const y = () => page.evaluate((s) => /** @type {Element} */ (document.querySelector(s)).scrollTop, SCROLLER), tall = await height(), landed = await y();
  await page.evaluate(() => document.getElementById('walk-tall')?.remove());
  claim('marks: a letter left at its top opens at its top, though its head is taller at the start', tall - low > 90 && landed <= 2 && await y() <= 2, { low, tall, landed, then: await y() });
}

async function lists() {
  const page = await phone(reader, await serveApp());
  await page.evaluate(() => {
    const w = /** @type {any} */ (window), t = Date.now() - 36e5, ep = (/** @type {string} */ b, /** @type {string} */ title, /** @type {number} */ c, /** @type {number} */ v) => ({ type: 'bible', key: `bible:${b}:${c}:${v}`, bookId: b, chapter: c, verse: v, label: `${title} ${c}:${v}` });
    ['one', 'two', 'three'].forEach((n, i) => w.BookmarkStore.add({ id: 'walk-b' + i, hlKey: `bible:john:${i + 3}:1`, label: 'walk ' + n, thought: n, created: t + i, updated: t + i }));
    [['john', 'John', 3], ['genesis', 'Genesis', 1], ['psalms', 'Psalms', 23]].forEach(([b, title, c], i) => w.LinkStore.add({ id: 'walk-l' + i, created: t + i, source: ep('romans', 'Romans', 5, 8), target: ep(String(b), String(title), +c, 1) }));
    [['genesis', 'Genesis', 1], ['john', 'John', 3], ['romans', 'Romans', 5], ['john', 'John', 3]].forEach(([bookId, bookTitle, chapterNum], i) => w.HistoryStore.add({ type: 'chapter', bookId, bookTitle, chapterNum }, t + i * 1000));
  });
  const LISTS = [
    { page: 'bookmarks', all: () => JSON.stringify(/** @type {any} */ (window).BookmarkStore.all()), his: 'walk-b1', toast: 'bookmark', del: async () => { await press(page, /^Bookmark options: .*walk two/); await press(page, /^Delete bookmark$/); await press(page, /^Delete$/, '[role="dialog"] button'); } },
    { page: 'links', all: () => JSON.stringify(/** @type {any} */ (window).LinkStore.all()), his: 'walk-l1', toast: 'link', del: async () => { await press(page, /^Link options: .*Genesis/); await press(page, /^Delete link$/); await press(page, /^Delete$/, '[role="dialog"] button'); } },
    // John 3 was visited twice: it is one row, and both visits go and come with it
    { page: 'history', all: () => JSON.stringify(/** @type {any} */ (window).HistoryStore.list()), his: '"john"', toast: 'history', del: () => press(page, /John.* from history$/) },
  ];
  const before = await Promise.all(LISTS.map((l) => page.evaluate(l.all)));
  const open = (/** @type {string} */ name) => until(page, `the page ${name}`, (/** @type {string} */ n) => /** @type {any} */ (window).__openPage(n), name);
  for (const [i, l] of LISTS.entries()) {
    await open(l.page); await l.del();
    await until(page, `Undo for the ${l.toast}`, (/** @type {string} */ t) => !!document.querySelector(`#vot-toast-${t}-removed .vot-undo-btn`), l.toast);
    const without = await page.evaluate(l.all);
    await page.evaluate((t) => /** @type {HTMLElement} */ (document.querySelector(`#vot-toast-${t}-removed .vot-undo-btn`)).click(), l.toast);
    const now = await page.evaluate(l.all);
    claim(`lists: ${l.page}: what is deleted is gone, and Undo puts the list back exactly as it was`, before[i].includes(l.his) && !without.includes(l.his) && now === before[i], { without, now });
  }
  const landed = () => page.evaluate(() => Promise.all(['BookmarkStore', 'LinkStore', 'HistoryStore'].map((s) => /** @type {any} */ (window)[s].whenSaved())));
  await landed(); await again(page);
  const back = await Promise.all(LISTS.map((l) => page.evaluate(l.all)));
  claim('lists: and so it is after a reload', back.every((b, i) => b === before[i]), back);
  for (const l of LISTS) { await open(l.page); await l.del(); await until(page, `the ${l.toast} is deleted`, (/** @type {string} */ t) => !!document.querySelector(`#vot-toast-${t}-removed .vot-undo-btn`), l.toast); }
  await landed(); await again(page);
  const gone = await Promise.all(LISTS.map((l) => page.evaluate(l.all)));
  claim('lists: deleted without Undo, they stay gone', gone.every((g, i) => !g.includes(LISTS[i].his) && g.length > 2), gone);
}
await Promise.all([marks(), lists()]);
done();
