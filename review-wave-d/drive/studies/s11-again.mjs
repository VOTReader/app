// the same words chosen again in the other layout: the lit color, another color, Remove, Note, Undo; a wider choice over a mark
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const TB = { within: '[aria-label$="Text selection actions"]' };
const say = async (w) => { const k = await r.kept(); note(w, 'PAINTED', (await r.painted()).map((x) => x.key.replace('study:matthew-16:', '') + (x.sign ? ' SIGN' : ' ' + x.cls.split('.')[0] + ' "' + x.text + '"')), 'KEPT', k.marks.map((m) => m.k.replace('study:matthew-16:', '') + ' ' + m.color + ' "' + m.text + '"'), k.notes.length ? 'NOTES ' + JSON.stringify(k.notes.map((n) => [n.body, n.keys, n.full])) : ''); };
const lit = () => p.evaluate(() => [...document.querySelectorAll('[aria-label$="Text selection actions"] button')].filter((b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true' || /active|is-on|selected/.test(b.className)).map((b) => b.getAttribute('aria-label') || b.textContent));
const buttons = async () => ((await r.toolbar()) || []).filter((x) => !/highlight$|paragraph/.test(x));
await r.go('?p=study:matthew-16:1', 1500);
await r.layout('At the end');
await r.choose('study:matthew-16:panel-s0', 'ekklesia');
await r.press(/^yellow highlight/, TB); await say('made at the end');
await r.layout('In the text');
await r.choose('study:matthew-16:18-s0', 'ekklesia');
note('chosen again in the text: lit', await lit(), await buttons());
await r.shot('studies-11-lit');
await r.press(/^blue highlight/, TB); await say('blue in the text'); note(await r.toast());
await r.press(/^Undo/, { within: '.vot-toast, [id^=vot-toast]', soft: true }); await say('undo');
await r.choose('study:matthew-16:18-s0', 'ekklesia');
if (await r.press(/^Remove/, { ...TB, soft: true })) { await r.press(/^Yes, remove/, { soft: true }); await say('Remove in the toolbar'); note(await r.toast()); await r.press(/^Undo/, { within: '.vot-toast, [id^=vot-toast]', soft: true }); await say('undo'); } else { note('no Remove in the toolbar'); await r.press(/^yellow highlight/, TB); await say('the lit color again'); note(await r.toast()); }
// a note on the same words, from the text
await r.choose('study:matthew-16:18-s0', 'ekklesia');
await r.press(/^Note$/, { ...TB, after: 900 });
await p.keyboard.type('Second thought'); await r.press(/^Save/, { within: '[role=dialog]', after: 900 });
await say('note from the text');
// a wider choice over the mark, another color
await r.choose('study:matthew-16:18-s0', 'the Greek word "ekklesia," which');
note('wider: lit', await lit());
await r.press(/^green highlight/, TB); await say('wider green');
await r.layout('At the end'); await say('at the end');
await p.evaluate(() => document.querySelector('.pager-page.is-active mark').scrollIntoView({ block: 'center' })); await sleep(300);
await r.shot('studies-11-end');
note('errors', r.errors);
await done();
