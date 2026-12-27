// a mark over five paragraphs with a note: removed and undone, from Saved answers; and two removals in a row
import { reader, check, note, done, sleep, open, choose, colour, toAnswers } from './kit.mjs';
const [engine = 'webkit', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build });
await open(r, 'regarding-pride', 10, 900);
note(await choose(r, 'wtlb:regarding-pride:10', 200, 60, 'wtlb:regarding-pride:14')); await sleep(900);
await r.press(/^Note$/); await sleep(700); await r.page.keyboard.type('Two poems'); await r.press(/^Save/); await sleep(600);
await open(r, 'regarding-pride', 22, 900); await choose(r, 'wtlb:regarding-pride:22', 0, 60); await colour(r);
const store = () => r.page.evaluate(() => { const o = {}; for (const [k, v] of Object.entries(AnnotationStore.all())) if (v.length) o[k.split(':').pop()] = v.map((h) => h.kind + ':' + h.color + ':' + h.start + '-' + h.end + ':' + h.groupId.slice(-4)); return JSON.stringify([Object.keys(o).sort((a, b) => a - b).map((k) => [k, o[k]]), Object.values(NoteStore.all()).map((n) => [n.body, n.keys && n.keys.length])]); });
const S0 = await store(); note(S0);
await sleep(3000); await toAnswers(r, /^Saved answers/); await sleep(300); const head = () => r.page.evaluate(() => { const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); return c.innerText.replace(/\s+/g, ' ').slice(0, 400); }); note(await head()); await r.shot('answers-q22c');
const kill = async (re) => { await r.press(re); await sleep(400); await r.press(/^Remove/); await sleep(500); await r.press(/^Remove/, { within: '[role=dialog],[role=alertdialog]' }); await sleep(500); };
await kill(/^Highlight options/); note('removed', await store(), await head()); await r.press(/^Undo/); await sleep(600); check(await store() === S0, 'five paragraphs and their note are back', await store());
await kill(/^Highlight options/); await kill(/^Highlight options/); note('both removed', await store(), await head()); await r.shot('answers-q22c-none');
await r.press(/^Undo/); await sleep(600); note('undo of the last', await store(), (await r.names()).slice(0, 8)); note(r.errors.filter((e) => !/404/.test(e)));
await done();
