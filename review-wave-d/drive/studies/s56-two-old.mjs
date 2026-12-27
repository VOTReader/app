// marks kept before the mend on both copies of one note (yellow at the end, pink in the text, same words): how they look and leave now
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
await r.go('?p=study:matthew-16:1', 1500);
await r.choose('study:matthew-16:panel-s0', 'ekklesia'); await r.press(/yellow highlight/i, { after: 900 });
// the second as main would have kept it: the same record under the other key, a colour of its own
await p.evaluate(() => { const A = AnnotationStore, h = A.get('study:matthew-16:panel-s0')[0]; const c = { ...h, id: h.id ? h.id + 'x' : undefined, groupId: h.groupId + 'x', color: 'pink', createdAt: (h.createdAt || Date.now()) + 5000, updatedAt: (h.updatedAt || Date.now()) + 5000 }; if (A.set) A.set('study:matthew-16:18-s0', [c]); else if (A.add) A.add('study:matthew-16:18-s0', c); });
await sleep(500); await p.reload(); await r.up(); await sleep(1500);
note('kept', (await r.kept()).marks.map((m) => [m.k.split(':').pop(), m.color, m.text])); note('at the end', await r.painted());
const tap = async (key) => { const at = await p.evaluate((k) => { const m = document.querySelector('.pager-page.is-active [data-hl-key="' + k + '"] mark'); if (!m) return null; m.scrollIntoView({ block: 'center' }); const b = m.getClientRects()[0]; return [b.left + b.width / 2, b.top + b.height / 2]; }, key); await sleep(300); if (at) await p.touchscreen.tap(at[0], at[1]); await sleep(700); return !!at; };
note('tapped', await tap('study:matthew-16:panel-s0')); await r.shot('studies-56-chip');
await r.press(/^Remove/, { within: '.ann-chip', after: 600, soft: true }); await r.press(/^(Yes, remove|Remove|Remove highlight)/, { after: 800, soft: true, wait: 1200, within: '.ann-chip, [role=dialog], [role=alertdialog]' });
note('after one Remove: kept', (await r.kept()).marks.map((m) => [m.k.split(':').pop(), m.color])); note('painted', await r.painted());
await r.layout(/In the text/); await sleep(700); note('in the text', await r.painted());
await r.press(/^Home$/, { after: 800 }); await r.press(/^Yours$/, { after: 800 }); await r.press(/^Highlights/, { after: 1000 }); note('list', (await r.names()).filter((n) => /^Highlighter/.test(n)));
await done();
