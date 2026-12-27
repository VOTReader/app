import { reader, note, done, sleep, open, setFold, settle } from './kit.mjs';
const [engine = 'chromium', build = 'd', w = '390', scale = '1', T = 'regarding-what-is-an-abomination-to-the-lord', secs = '0,1,2,3,4,5'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, scale: +scale }); await setFold(r, T, secs.split(',').map(Number)); await open(r, T, 1, 1500); await settle(r);
const gaps = await r.page.evaluate(() => [...document.querySelectorAll('.ans-reading button[aria-expanded]')].map((b) => {
  const t = b.textContent, box = b.getBoundingClientRect(); let n = b.nextElementSibling; if (n && n.classList.contains('ans-fold')) n = n.hasAttribute('hidden') ? n.nextElementSibling : n.firstElementChild;
  const nb = n && n.getBoundingClientRect(); const range = document.createRange(); if (n) range.selectNodeContents(n); const tx = n && [...range.getClientRects()].find((x) => x.height > 4);
  return [t, Math.round(box.height), n && n.className, nb && Math.round(nb.top - box.bottom), tx && Math.round(tx.top - box.bottom), n && n.innerText.slice(0, 40)]; }));
for (const g of gaps) note(JSON.stringify(g));
await r.page.evaluate(() => { const b = [...document.querySelectorAll('.ans-reading button[aria-expanded=true]')][0]; b.scrollIntoView({ block: 'center' }); }); await sleep(400); await r.shot('answers-b13');
await done();
