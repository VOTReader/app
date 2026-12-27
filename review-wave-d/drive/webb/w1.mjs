// a long walk through verses, passages, prophecies, letters, chapters, the reader and My Web; then Back all the way, then forward again
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, row, openRow, rowAct, cardUp, webUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', how = 'arrow', short = ''] = process.argv;
const r = await reader({ engine, build, ...(how === 'keys' ? { w: 1280, h: 800 } : {}) });
const seen = [];
const say = (c) => (c.title || (c.screen === 'web' ? '(web, no card)' : '(page) ' + c.screen));
const at = async (what) => { await sleep(150); const c = await card(r); seen.push(say(c)); note(String(seen.length).padStart(2), what.slice(0, 40).padEnd(40), '→', say(c).padEnd(24), '|', c.v || '', '| back:', c.back || '-', '| pill:', c.path || '-'); return c; };
await fromHome(r);
await goTo(r, 'John 3:16-18'); await cardUp(r, 400); await at('Go to John 3:16-18');
{ const all = await rows(r); const i = all.findIndex((x) => x.startsWith('Romans 8:1 ') && x.includes('from 3:18')); await openRow(r, i); await rowAct(r); await at('its row Romans 8:1 (from 3:18)'); }
{ const all = await rows(r); await openRow(r, 1); await rowAct(r); await at('its row ' + all[1]); }
await goTo(r, 'Isaiah 7:14'); await cardUp(r, 400); await at('Go to Isaiah 7:14');
{ const all = await rows(r); const i = all.findIndex((x) => /^Matthew 1:22/.test(x) && /prophecy/.test(x)); await openRow(r, i); await rowAct(r); await at('its prophecy ' + all[i]); }
{ const all = await rows(r); const i = all.findIndex((x) => /^1 Kings 8:15|^Matthew 8:17/.test(x)); await openRow(r, i); await rowAct(r); await at('its row ' + all[i]); }
await goTo(r, 'Isaiah 53:5'); await cardUp(r, 400); await at('Go to Isaiah 53:5');
await r.press(/^(Cited )?[Ii]n the Volumes/, { within: '.sw-panel', after: 500 });
await r.press(/^The verses of/, { within: '.sw-panel', after: 900 }); await at('the verses of a study that cites it');
{ const all = await rows(r); await openRow(r, 0); await rowAct(r); await at('its row ' + all[0]); }
await goTo(r, 'John 3'); await cardUp(r, 400); await at('Go to John 3 (a chapter)');
{ const all = await rows(r); await openRow(r, 0); note('   acts', await r.page.evaluate(() => [...document.querySelectorAll('.sw-panel .sw-vr.is-open button')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()))); await rowAct(r); await at('its row ' + all[0]); }
await r.press(/^Open in reader/, { within: '.sw-panel', after: 1500 }); await sleep(500); note('   reader:', (await r.where()).title);
await r.press(/^Back/, { after: 600 }); await webUp(r, 300); await cardUp(r, 500); { const c = await card(r); check(say(c) === seen[seen.length - 1], 'back from the reader, the card stands', line(c)); }
if (short !== 'nomine') { await r.press('My Web', { after: 1200 }); note('   My Web:', line(await card(r))); await r.press('Scripture Web', { within: '.sw-topbar', after: 1200 }); { const c = await card(r); note('   Scripture Web again:', line(c)); } }
const out = []; const back = async () => {
  if (how === 'keys') { await r.page.keyboard.press('Backspace'); await sleep(900); return; }
  if (how === 'phone') { await r.page.evaluate(() => window.handleAndroidBack()); await sleep(900); return; }
  if (how === 'browser') { await r.page.goBack({ timeout: 5000 }).catch((e) => note('goBack', e.message.slice(0, 50))); await sleep(900); return; }
  await r.press('Back', { within: '.sw-topbar', soft: true, after: 900, wait: 1500 });
};
const settle = async (was) => { const t = Date.now(); while (Date.now() - t < 4000) { const c = await card(r); if (say(c) !== was) return Date.now() - t; await sleep(50); } return null; };
for (let i = 0; i < 24; i++) { const was = say(await card(r)), hist = await r.page.evaluate(() => history.length + '/' + JSON.stringify(history.state)); await back(); const took = await settle(was); if (took === null) note('   a press that changed nothing in 5 s; history', hist, '→', await r.page.evaluate(() => history.length + '/' + JSON.stringify(history.state))); await sleep(250); const c = await card(r); out.push(say(c)); note('  Back', String(i + 1).padStart(2), '→', say(c).padEnd(26), '| back:', c.back || '-', '| pill:', c.path || '-', '| came:', JSON.stringify(c.came || [])); if (c.screen !== 'web' || (how !== 'arrow' && !c.title && i > 14)) break; if (how === 'keys' && out.length > 2 && out[out.length - 1] === out[out.length - 2]) break; }
note('walked ', seen.join(' > ')); note('back   ', out.join(' > '));
await r.shot('webb-w1-end');
note('errors', r.errors);
await done();
