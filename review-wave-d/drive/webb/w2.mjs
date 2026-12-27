// from a letter's own card (the web opened by "Scriptures it quotes") along a verse and Back; the same from a chapter's card; in the middle of a walk
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, row, openRow, rowAct, cardUp, webUp, choose, toolbar, leaveWeb } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', which = 'letter,chapter,mid'] = process.argv;
const back = (r) => r.press('Back', { within: '.sw-topbar', soft: true, after: 900, wait: 1500 });
for (const w of which.split(',')) {
  const r = await reader({ engine, build });
  const say = async (x) => { const c = await card(r); note('  ', x.padEnd(30), '→', (c.title || '(no card) ' + c.screen).padEnd(26), c.v || '', '| back:', c.back || '-', '| pill:', c.path || '-', '| open', JSON.stringify(c.open || []), 'y', c.scroll); return c; };
  note(w);
  if (w === 'letter') {
    await r.go('?p=letter:the-wide-path:1', 1600); await choose(r, 'letter:the-wide-path:3', 2, 0); await toolbar(r);
    await r.press(/Scriptures it quotes/, { after: 500 }); await webUp(r, 300); await cardUp(r, 400);
  } else if (w === 'chapter') { await fromHome(r); await goTo(r, 'John 3'); await cardUp(r, 400); }
  else { await fromHome(r); await goTo(r, 'Isaiah 53:5'); await cardUp(r, 300); await say('Go to Isaiah 53:5'); await r.press(/^(Cited )?[Ii]n the Volumes/, { within: '.sw-panel', after: 500 }); await r.press(/^The verses of/, { within: '.sw-panel', nth: 1, after: 900 }); }
  await say('the card');
  for (let k = 0; k < 2; k++) { const all = await rows(r); await openRow(r, k === 0 ? Math.min(2, all.length - 1) : 1); await rowAct(r); await say('its row ' + all[k === 0 ? Math.min(2, all.length - 1) : 1]); }
  for (let i = 0; i < 6; i++) { await back(r); const c = await say('Back ' + (i + 1)); if (c.screen !== 'web') break; }
  note('errors', r.errors.slice(0, 2)); await r.close();
}
await done();
