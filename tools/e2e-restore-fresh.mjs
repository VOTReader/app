/* A backup brings back what a reader had, on a new phone and on one that already holds something, and Undo takes it back.
 *
 *   npm run build && node tools/e2e-restore-fresh.mjs
 *
 * One phone is filled and backed up by Your Data's own button. Then four phones restore that file side by side, by hand:
 *   clean     nothing on it: afterwards it holds exactly what the first one had, photo and voice note byte for byte
 *   cut       the same file without its last kilobyte: it is never called restored
 *   add       a phone with things of its own, "Add what is missing": both are there; Undo puts the phone back as it was
 *   replace   the same with "Replace": only the file's are there; Undo puts the phone back, its own photo too */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { backUp, claim, done, FILES, openBrowser, phone, press, serveApp, told, until, up } from './save-kit.mjs';

const { reader } = await openBrowser();
const fresh = async (at = '/') => phone(reader, await serveApp(), { at });

/** One of everything a reader keeps, by the app's own stores. @param {import('puppeteer').Page} page @param {string} who whose @param {string} verse */
const fill = (page, who, verse) => page.evaluate(async (who, verse) => {
  const w = /** @type {any} */ (window), now = Date.now(), key = 'bible:' + verse, c = document.createElement('canvas');
  c.width = c.height = 64; /** @type {any} */ (c.getContext('2d')).fillRect(8, 8, 24, 24);
  const photo = await w.JournalMediaStore.put({ type: 'image', blob: await new Promise((r) => c.toBlob(r, 'image/png')), width: 64, height: 64 });
  const voice = await w.JournalMediaStore.put({ type: 'audio', blob: new Blob([crypto.getRandomValues(new Uint8Array(4000))], { type: 'audio/webm' }), duration: 2 });
  w.JournalStore.add({ title: who + '-entry', blocks: [{ id: who + '-p', type: 'p', text: who }, { id: who + '-i', type: 'image', mediaId: photo }, { id: who + '-a', type: 'audio', mediaId: voice, duration: 2 }] });
  for (const kind of ['highlight', 'note']) w.AnnotationStore.add(key, { id: who + '-' + kind, groupId: who + '-' + kind, kind, color: 'yellow', start: 0, end: 8, text: 'the word', created: now, updated: now });
  w.NoteStore.set(who + '-note', { body: who + ' writes', keys: [key] });
  w.BookmarkStore.add({ id: who + '-bookmark', hlKey: key, label: who + '-bookmark', thought: who, created: now, updated: now });
  w.LinkStore.add({ id: who + '-link', source: { key, start: 0, end: 8, text: 'the word' }, target: { key: 'bible:john:1:1', start: 0, end: 8, text: 'the word' }, created: now });
  await Promise.all(['JournalStore', 'AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore'].map((s) => w[s].whenSaved()));
}, who, verse);

/** All of it as it stands: the records whole, a photo or a voice note by the hash of its bytes. @param {import('puppeteer').Page} page */
const kept = (page) => page.evaluate(async () => {
  const w = /** @type {any} */ (window), /** @type {Record<string, string>} */ media = {};
  for (const id of (await w.JournalMediaStore.allIds()).sort()) {
    const m = await w.JournalMediaStore.get(id), hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await m.blob.arrayBuffer()));
    media[id] = m.type + ' ' + m.blob.type + ' ' + [...hash].join('.');
  }
  const sorted = (/** @type {any[]} */ a) => [...a].sort((x, y) => (x.id < y.id ? -1 : 1));
  return { marks: w.AnnotationStore.all(), notes: w.NoteStore.all(), bookmarks: sorted(w.BookmarkStore.all()), links: sorted(w.LinkStore.all()), journal: sorted(w.JournalStore.all()), media };
});
/** The same, whatever order the keys come in. @param {any} a @param {any} b @returns {boolean} */
const same = (a, b) => a === b || (!!a && !!b && typeof a === 'object' && typeof b === 'object' && [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k])));
/** What differs, for a claim that fails. @param {any} a @param {any} b */
const diff = (a, b) => Object.keys(a).filter((k) => !same(a[k], b[k])).map((k) => `${k}: ${JSON.stringify(a[k]).slice(0, 300)} / ${JSON.stringify(b[k]).slice(0, 300)}`).join(' | ');

/** Your Data's Restore from a backup, with this file. @param {import('puppeteer').Page} page @param {string} file */
async function choose(page, file) {
  await page.evaluate(() => {
    const w = /** @type {any} */ (window), click = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () { w.__input = this; return click.call(this); };   // in no document: it would be gone before puppeteer asks for it
    w.__votOpenYourData = true; window.dispatchEvent(new Event('vot-open-your-data'));
  });
  const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 45000 }), press(page, /^Restore from a backup/)]);
  await chooser.accept([file]);
}
/** The app has loaded itself anew and says how it went; its words. @param {import('puppeteer').Page} page */
async function result(page) {
  const words = await until(page, 'the result after the reload', () => (/** @type {HTMLElement | null} */ (document.querySelector('#merge-result-sheet'))?.innerText || '').replace(/\s+/g, ' ').trim());
  await up(page);
  return words;
}
/** Undo on that result, until the app says that it is done. @param {import('puppeteer').Page} page */
async function undo(page) {
  await press(page, /^Undo$/, '#merge-result-sheet button');
  await until(page, 'Undone', () => /** @type {any} */ (window).__told?.some((/** @type {string} */ t) => /^Undone/.test(t)));
  await up(page);
}

const first = await fresh('/?p=' + encodeURIComponent('bible:genesis:1:1'));
await fill(first, 'file', 'genesis:1:1');
const placeOf = (/** @type {import('puppeteer').Page} */ page) => page.evaluate(() => /** @type {any} */ (window).StateStore.get()?.lastReadChapters);
await until(first, 'his place in Genesis is kept', () => Object.keys(/** @type {any} */ (window).StateStore.get()?.lastReadChapters || {}).length);
const his = await kept(first), place = await placeOf(first);
const { name, bytes } = await backUp(first);
claim('the backup has its name', /^votreader-backup-\d{4}-\d\d-\d\d\.votbak$/.test(name), name);
const whole = join(FILES, name), short = join(FILES, 'cut.votbak');
writeFileSync(whole, bytes); writeFileSync(short, bytes.subarray(0, bytes.length - 1024));

async function clean() {
  const page = await fresh();
  await choose(page, whole);
  await press(page, /^Restore$/);
  const words = await result(page), now = await kept(page);
  claim('clean: it says the backup is restored, and offers Undo', /Backup restored/.test(words) && /\bUndo\b/.test(words), words);
  claim('clean: every record, the photo and the voice note are what they were', same(his, now), diff(his, now));
  claim('clean: and so is the place he had reached', same(place, await placeOf(page)), await placeOf(page));
  await press(page, /^Done$/, '#merge-result-sheet button');
  await press(page, /^Yours/, '.tabbar-tab');
  await press(page, /^Bookmarks/);
  await press(page, /file-bookmark/, '.bkm-row .ui-row-main');
  claim('clean: the bookmark opens its page', await until(page, 'Genesis 1 is open', () => [...document.querySelectorAll('[data-hl-key^="bible:genesis:1:"]')].some((e) => !e.closest('[inert]') && /In the beginning/i.test(e.textContent || ''))));
}
async function cut() {
  const page = await fresh();
  await choose(page, short);
  const how = await until(page, 'an answer to a file cut short', () => {
    const go = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === 'Restore' && b.checkVisibility());
    if (go) go.click();
    return /** @type {any} */ (window).__told?.find((/** @type {string} */ t) => /restored|not all of it|didn.t finish|couldn.t|damaged|cut short|isn.t a|not complete/i.test(t));
  });
  claim('cut: a file cut short is never called restored', !/^Backup restored/.test(how) && !(await told(page)).some((t) => /^Backup restored/.test(t)), how);
}
async function add() {
  const page = await fresh();
  await fill(page, 'phone', 'psalms:23:1');
  const before = await kept(page);
  await choose(page, whole);
  await press(page, /^Add what is missing$/);
  await result(page);
  const now = await kept(page), missing = (/** @type {any} */ of) => Object.keys(of).filter((k) => (Array.isArray(of[k]) ? of[k].some((/** @type {any} */ r) => !now[/** @type {'links'} */ (k)].some((n) => n.id === r.id)) : Object.keys(of[k]).some((id) => !(/** @type {any} */ (now)[k][id]))));
  claim('add: what the phone had and what the file holds are both there', !missing(before).length && !missing(his).length, { phone: missing(before), file: missing(his) });
  await undo(page);
  const after = await kept(page);
  claim('add: Undo puts the phone back as it was', same(before, after), diff(before, after));
}
async function replace() {
  const page = await fresh();
  await fill(page, 'phone', 'psalms:23:1');
  const before = await kept(page);
  await choose(page, whole);
  await press(page, /^Replace$/);
  await press(page, /^Replace what is here$/);
  await result(page);
  const now = { ...await kept(page), media: null }, want = { ...his, media: null };
  claim('replace: the phone holds what the file holds, and nothing else', same(want, now), diff(want, now));
  await undo(page);
  const after = await kept(page);
  claim('replace: Undo puts the phone back as it was, its own photo too', same(before, after), diff(before, after));
}
await Promise.all([clean(), cut(), add(), replace()]);
done();
