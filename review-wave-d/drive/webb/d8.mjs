// the row "Scriptures it quotes" by hand: choose words, press it, look at the card, Back to the line
import { reader, check, note, done, sleep, card, line, choose, toolbar, webUp, cardUp, leaveWeb, topOf, keysOn, rows } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', which = 'a,b,c,d'] = process.argv;
const cases = {
  a: ['?p=letter:the-wide-path:1', ''], b: ['?p=wtlb:the-holy-days:1', ''], c: ['?p=letter:more-than-a-man-ch5:3', 'letter:more-than-a-man-ch5:0:vot:2'], d: ['?p=wtlb:the-feasts-of-the-lord:2', ''],
  e: ['?p=letter:i-am-risen:3', ''], f: ['?p=wtlb:blessed-introduction:1', ''], i: ['?p=wtlb:bless-the-lord:1', ''], j: ['?p=letter:purity-ch1:2', ''], g: ['?p=letter:devotion:3', ''], h: ['?p=wtlb:crowning-glory:1', ''],
};
for (const c of which.split(',')) {
  const [q, k0] = cases[c];
  const r = await reader({ engine, build });
  await r.go(q, 1600);
  const kk = await keysOn(r, 400); const ks = kk.filter((k) => /^(letter|wtlb):[^:]+:\d+$/.test(k)); if (!ks.length) note('keys', kk.slice(0, 12)); const key = k0 || ks[Math.min(8, ks.length - 2)];
  await choose(r, key, 2, 0); const y00 = await topOf(r, key); const tb = await toolbar(r); const y0 = await topOf(r, key);
  const row = (tb || []).find((x) => /Scriptures it quotes/.test(x)); note(c, (await r.where()).title, key, 'row:', row || 'none', '| sheet', (tb || []).slice(-6));
  await r.shot('webb-d8-' + c);
  if (row) {
    await r.press(/Scriptures it quotes/, { after: 150 }); await sleep(250);
    const toast = await r.page.evaluate(() => { const t = document.getElementById('vot-toast-web'); return t && t.getClientRects().length ? t.textContent.trim() : null; });
    if (toast) { note('    toast:', toast, '| still on', (await r.where()).title, '| chosen words kept:', await r.page.evaluate(() => String(getSelection()).slice(0, 30)), '| sheet', !!(await r.page.evaluate(() => { const t = document.querySelector('.sel-toolbar'); return t && t.getClientRects().length; }))); await r.shot('webb-d8-toast-' + c);
      await sleep(600); await choose(r, key, 2, 0); note('    chosen again:', (await toolbar(r) || []).slice(-4)); await r.close(); continue; }
    await webUp(r, 300); await cardUp(r, 500);
    note('   ', line(await card(r)), '| rows', (await rows(r)).slice(0, 5)); await r.shot('webb-d8-web-' + c);
    const n = await leaveWeb(r); await sleep(500); note('    Back x' + n, (await r.where()).title, 'the line', y00, 'with the sheet up', y0, '→', await topOf(r, key));
  }
  if (r.errors.length) note('errors', r.errors.slice(0, 2));
  await r.close();
}
await done();
