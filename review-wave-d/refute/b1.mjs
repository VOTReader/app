// Find in a wholly folded topic: which sections are open after each letter typed and each "Next place"; then Done
import { reader, check, note, done, sleep, open, folds, setFold, settle } from './answers/kit.mjs';
const [, , engine = 'chromium', build = 'fix', term = 'churches', pace = '70', per = '0', T = 'regarding-what-is-an-abomination-to-the-lord', kept = '[]'] = process.argv;
const r = await reader({ engine, build }); await setFold(r, T, JSON.parse(kept)); await open(r, T, 1, 1800); await settle(r);
const see = async (w) => { const f = await folds(r, T); note(w.padEnd(12), 'open', JSON.stringify(f.open), 'kept', JSON.stringify(f.kept), 'top', await r.top(), await r.page.evaluate(() => { const e = [...document.querySelectorAll('[class*=find]')].filter((x) => x.getClientRects().length).find((x) => /\d+ of \d+/.test(x.textContent)); const cur = [...document.querySelectorAll('.pager-page.is-active .ans-fold')].map((x, i) => (x.hasAttribute('hidden') ? '' : i + (x.querySelector('mark') ? '*' : ''))).filter(Boolean); return (e ? e.textContent.match(/\d+ of \d+/)[0] : '-') + ' shown ' + cur.join(' '); })); };
await r.press('More'); await sleep(400); await r.press(/Find in this/); await sleep(700);
if (+per) for (const ch of term) { await r.page.keyboard.type(ch); await sleep(+pace); await see('typed ' + ch); } else { await r.page.keyboard.type(term, { delay: +pace }); await sleep(2300); await see('typed'); }
for (let i = 0; i < 4; i++) { await r.press(/^Next place/, { after: 1100 }); await see('next ' + (i + 1)); }
await r.press(/^(Close|Done)( find)?/, { soft: true, after: 1200, wait: 2500 }); await see('done'); await done();
