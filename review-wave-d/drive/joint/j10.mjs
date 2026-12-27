// The Bible's foot → "Letters and studies that quote" → a study → Back; the web's "Open study" → a mark there → Back; the mark in Highlights → the study → Back
import { reader, check, note, done, sleep } from '../studies/kit.mjs';
const [engine, build] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const settle = () => r.page.waitForFunction(() => !document.getElementById('opening'), null, { timeout: 30000 }).catch(() => {});
const title = async () => (await r.where()).title.replace(/ — VOTReader$/, '');
const until = async (f, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await sleep(200); } };
const names = async (re) => (await r.names()).filter((n) => re.test(n)).slice(0, 14);
await r.go('?p=bible:revelation:22:1', 1500); await settle(); await sleep(500);
await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); c.scrollTop = c.scrollHeight; }); await sleep(600);
const at = await r.top();
await r.press(/^Letters and studies that quote/, { after: 1300 });
note('list', await names(/./)); await r.shot('j10-list');
const s = await r.press(/(Study|Exposed|Lamb of God|More Than|Purity|State of|Grace and)/, { soft: true, wait: 2500, after: 1800 });
note('pressed', s, 'on', await title(), await r.top());
if (s) {
  await r.shot('j10-study');
  const b = await r.press(/^Back/, { soft: true, after: 1300 }); note('Back', b, await title(), await names(/./));
  await r.press(/^(Close|Back)/, { soft: true, wait: 900, after: 900 });
  note('and closed', await title(), await r.top(), 'was', at);
}
const e = [...new Set(r.errors)].filter((x) => !/404/.test(x)); if (e.length) note('errors', e);
await done();
