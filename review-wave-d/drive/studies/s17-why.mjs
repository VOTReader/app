// what a search result hands to the study page, and what the page's own text says there
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', q = 'Both Mary and Joseph were descendants of David', name = '^The Lineage of YahuShua', id = 'more-than-a-man-ch3'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
await r.go('?p=letter:' + id + ':0', 1500);
await r.scroll(700); await sleep(900);
await r.press(/^Search/, { after: 1000 });
await p.evaluate(() => { const sm = window.VotSearchMini; window.__ex = []; for (const n of ['matchExcerpt', 'findPlaces']) { const f = sm[n]; try { sm[n] = function (...a) { const o = f.apply(this, a); window.__ex.push([n, String(a[0]).length, JSON.stringify(a[1]).slice(0, 200), typeof o === 'string' ? o.slice(0, 200) : JSON.stringify(o).slice(0, 200)]); return o; }; } catch (e) { window.__ex.push(String(e)); } } });
await p.locator('input[type=search], input').first().fill(q); await p.keyboard.press('Enter'); await sleep(2500);
await r.press(/^Volumes [\d,]+/, { after: 1200 }); await r.press(/^Studies ?\d+/, { soft: true, after: 1000 });
await p.evaluate(() => { window.__ex.length = 0; });
await r.press(new RegExp(name), { after: 3000 });
note(await p.evaluate(() => window.__ex));
const nav = await p.evaluate(() => { const s = {}; for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); const v = sessionStorage.getItem(k); if (/excerpt|surprise/i.test(v)) s[k] = v.slice(0, 900); } for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); const v = localStorage.getItem(k); if (/surpriseAnchor|"excerpt"/i.test(v)) s['L:' + k] = v.slice(0, 1500); } return s; });
note(nav);
await done();
