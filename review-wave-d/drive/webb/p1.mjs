// prophecies as whole passages: step out of a passage from a line of its first and its last verse; four ways back
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, row, cardUp, openRow, rowAct } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '390', h = '780', from = 'Isaiah 7:14', to = 'Matthew 1:22-23', vs = '1:22,1:23', hows = 'app,browser,phone,escape'] = process.argv;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const r = await reader({ engine, build, w: +w, h: +h });
await fromHome(r); await goTo(r, from); await cardUp(r);
note('start', line(await card(r)));
note((await rows(r)).filter((x) => /prophecy/.test(x)));
await row(r, to);
let c = await card(r); note('passage', line(c)); await r.shot('webb-p1-passage');
const all = await rows(r); note(all.length, all.slice(0, 6));
const pick = [];
for (const v of vs.split(',')) { const i = all.map((x, k) => (x.includes('from ' + v) ? k : -1)).filter((k) => k >= 0).pop(); if (i >= 0) pick.push([v, all[i], i]); }
for (const [v, name, i] of pick) {
  for (const how of hows.split(',')) {
    await openRow(r, i);
    const was = await card(r);
    await rowAct(r, 'Go to this verse', 1000);
    const there = await card(r);
    if (how === 'app') await r.press(/^Back to/, { within: '.sw-panel', after: 1000 });
    else if (how === 'phone') { await r.page.evaluate(() => window.handleAndroidBack()); await sleep(1000); }
    else if (how === 'escape') { await r.page.keyboard.press('Escape'); await sleep(700); }
    else { await r.page.goBack({ timeout: 3000 }).catch((e) => note('goBack', e.message.slice(0, 80))); await sleep(1000); }
    let now = await card(r);
    note(v, how, '|', name, '\n        was   ', line(was), '\n        there ', line(there), '\n        back  ', line(now), '| focus', now.focus);
    if (how === 'escape') {
      await r.tapEl('.sw-path-pill button, button.sw-path-pill', { soft: true, after: 900 }); now = await card(r); note('        pill →', line(now));
      if (now.title !== was.title) { await r.press(/^Back to/, { within: '.sw-panel', soft: true, after: 900, wait: 1500 }); now = await card(r); note('        then', line(now)); }
    }
    check(now.title === c.title && Math.abs(now.scroll - was.scroll) < 40, `${v} ${how}: the same card and place`, { title: now.title, was: was.scroll, now: now.scroll, open: now.open });
    if (now.title !== c.title) { note('   the passage is lost; stopping'); await r.shot('webb-p1-lost'); await done(); }
    if (now.open.length) { note('        (the row is still open)'); await r.tapEl('.sw-panel .sw-vr.is-open .sw-vr-head', { after: 250 }); }
  }
}
note('errors', r.errors);
await done();
