// Saved answers: a highlight, a note and a bookmark made by hand; what the screens say
import { reader, check, note, done, sleep, open, choose, colour, toAnswers } from './kit.mjs';
const [engine = 'chromium', build = 'd', w = '390', scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, scale: +scale });
await open(r, 'regarding-pride', 22, 900);
await choose(r, 'wtlb:regarding-pride:22', 0, 60); await colour(r); await sleep(300);
await open(r, 'regarding-pride', 54, 900);
await choose(r, 'wtlb:regarding-pride:54', 0, 50); await sleep(900);
await r.press(/^Note$/); await sleep(700); note((await r.names()).slice(-12)); await r.shot('answers-q22-note');
await r.page.keyboard.type('What envy does'); await sleep(200); note('active', await r.page.evaluate(() => document.activeElement.tagName + '.' + document.activeElement.className));
await r.press(/^(Save|Done)/, { soft: true }); await sleep(700); await r.shot('answers-q22-noted');
await r.press('Bookmark', { soft: true }); await sleep(900); note((await r.names()).slice(-12)); await r.shot('answers-q22-bm');
note(await r.page.evaluate(() => ({ A: Object.entries(AnnotationStore.all()).map(([k, v]) => [k, v.map((h) => h.kind + ':' + h.text.slice(0, 20))]), N: Object.values(NoteStore.all()).map((n) => [n.body, n.keys]), B: BookmarkStore.all().map((b) => [b.hlKey, b.label, b.text]) })));

const store = () => r.page.evaluate(() => ({ A: Object.entries(AnnotationStore.all()).map(([k, v]) => [k.split(':').pop(), v.map((h) => h.kind + ':' + h.color + ':' + h.start + '-' + h.end)]).filter((x) => x[1].length), N: Object.values(NoteStore.all()).map((n) => [n.body, n.keys && n.keys.map((k) => k.split(':').pop())]), B: BookmarkStore.all().length }));
const said = () => r.page.evaluate(() => { const t = [...document.querySelectorAll('.vot-toast, [id^="vot-toast"]')].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, ' ').trim()); const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); return { toast: t, page: c.innerText.replace(/\s+/g, ' ').slice(0, 520) }; });
const S0 = await store(); await sleep(3500);
await toAnswers(r); await r.scroll(100000); await sleep(400); note('home row', (await r.names()).filter((x) => /^Saved/.test(x)));
await r.press(/^Saved answers/); await sleep(700); note(await said()); await r.shot('answers-q22-saved');
// remove the highlight, undo; twice
for (const k of [1, 2]) {
  await r.press(/^Highlight options/); await sleep(500); if (k === 1) { note((await r.names()).slice(0, 12)); await r.shot('answers-q22-menu'); }
  await r.press(/Remove|Delete/); await sleep(600); if (k === 1) { note('asks', (await r.names()).slice(0, 8)); await r.shot('answers-q22-asks'); }
  await r.press(/^(Remove|Delete)/, { within: '[role=dialog],[role=alertdialog]', soft: true, wait: 1500 }); await sleep(500);
  note(k, 'removed', await said(), await store()); if (k === 1) await r.shot('answers-q22-removed');
  await r.press(/^Undo/); await sleep(600); const s = await store(); check(JSON.stringify(s.A) === JSON.stringify(S0.A) && JSON.stringify(s.N) === JSON.stringify(S0.N), 'Undo ' + k + ' brings the highlight back', JSON.stringify(s)); note(await said());
}
// the note
await r.press(/^Note options|^Highlight options.*Envy|options: What envy/, { nth: 0 }); await sleep(500); await r.shot('answers-q22-notemenu'); note((await r.names()).slice(0, 12));
await r.press(/Remove|Delete/); await sleep(600); note('asks', (await said()).toast, await r.page.evaluate(() => [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 200)))); await r.shot('answers-q22-noteasks');
await r.press(/^(Remove|Delete)/, { within: '[role=dialog],[role=alertdialog]', soft: true, wait: 1500 }); await sleep(500); note('note removed', await said(), await store()); await r.shot('answers-q22-noteremoved');
// leave the screen first, then Undo
await r.press(/^Back to/); await sleep(700); note('home', (await said()).toast, (await r.names()).filter((x) => /^Saved|^Undo/.test(x)));
await r.press(/^Undo/, { soft: true, wait: 1200 }); await sleep(700); const s2 = await store(); check(JSON.stringify(s2.A) === JSON.stringify(S0.A) && JSON.stringify(s2.N) === JSON.stringify(S0.N), 'Undo after leaving brings note and highlight back', JSON.stringify(s2)); note((await r.names()).filter((x) => /^Saved/.test(x)));
await r.page.reload(); await r.up(); await sleep(1500); const s3 = await store(); check(JSON.stringify(s3.A) === JSON.stringify(S0.A) && JSON.stringify(s3.N) === JSON.stringify(S0.N), 'and it stands after a reload', JSON.stringify(s3)); note((await r.names()).filter((x) => /^Saved/.test(x)));
note(r.errors.filter((e) => !/404/.test(e)));
await done();
