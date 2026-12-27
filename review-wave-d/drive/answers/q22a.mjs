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
await done();
