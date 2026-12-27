// the way back at large text: does its name stand on a line of its own and still end in "…"?
import { reader, note, done, sleep } from '../lib.mjs';
const [, , engine = 'chromium', build = 'd', w = '360', scales = '1,1.15,1.3,1.5,1.8'] = process.argv;
for (const scale of scales.split(',')) {
  const r = await reader({ engine, build, w: +w, h: 740, scale: +scale, settings: { swGuideSeen: true, swTurnSeen: true } });
  await r.go('?p=bible:john:3:16'); await r.up(); await sleep(500);
  const names = ['The Scripture Web', 'Home', 'Search', 'The Wide Path', 'A Just God and A Savior', 'The Volumes of Truth', 'Answers', 'Matthew 5', 'My Highlights'];
  // the pill as the app draws it, its name exchanged: the measure is the rule's, not a page's
  await r.page.evaluate(() => { const a = document.createElement('div'); a.id = 'probe'; document.querySelector('.screen-scroll, .screen, #root').prepend(a); });
  const o = await r.page.evaluate((names) => { const P = document.getElementById('probe'); const host = document.querySelector('.topbar, .reader-topbar, header') ; const out = [];
    for (const n of names) { P.innerHTML = '<div style="padding:0 22px"><button class="back-hint-pill"><span class="back-hint-lead"><span class="back-hint-arrow" style="display:inline-block;width:18px">‹</span><span>Back to</span></span> <span class="back-hint-title"></span></button></div>'; const t = P.querySelector('.back-hint-title'); t.textContent = n; const L = P.querySelector('.back-hint-lead').getBoundingClientRect(), T = t.getBoundingClientRect(), B = P.querySelector('button').getBoundingClientRect(); out.push([n, t.scrollWidth > t.clientWidth + 1 ? 'CUT' : 'whole', T.top > L.bottom - 4 ? 'own line' : 'beside', Math.round(T.width) + ' of ' + Math.round(P.firstChild.clientWidth - 44) + ' wants ' + t.scrollWidth]); }
    P.remove(); return { large: document.documentElement.className + ' ' + document.body.className, out }; }, names);
  note(build, engine, w, scale, /vot-large-text/.test(o.large) ? 'large' : '', ...o.out.filter((x) => x[1] === 'CUT' || x[2] === 'own line').map((x) => x.join(' | ')));
  await r.close();
}
await done();
