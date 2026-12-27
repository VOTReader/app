import fs from 'node:fs';
import { reader, note, done, sleep, open } from './kit.mjs';
const r = await reader({ engine: 'chromium', build: 'd' }); await open(r, 'regarding-pride', 1, 800);
await r.page.evaluate(() => window.__loadVotCorpus && window.__loadVotCorpus()); await sleep(800);
const doors = JSON.parse(fs.readFileSync('doors.json')); const keys = [...new Set(doors.map((d) => d.col + '|' + d.title))];
note(await r.page.evaluate(() => ({ r: typeof resolveVotLetter, w: typeof window.resolveVotLetter, c: typeof COLLECTIONS, o: typeof window.__votOpenSharedPassage })));
const LAB = (s) => { const n = /^Volume (\d)$/.exec(s); return n ? 'Volume ' + ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'][+n[1]] : s; };
const got = await r.page.evaluate((ks) => { if (typeof resolveVotLetter !== 'function') return null; return ks.map(([k, col, t]) => { let c = col; const cc = COLLECTIONS.find((x) => x.registryLabel && (x.registryLabel.toLowerCase() === col.toLowerCase() || (x.label || '').toLowerCase() === col.toLowerCase())); if (cc) c = cc.registryLabel; const d = resolveVotLetter(c, t); return [k, d && { id: d.id, screen: d.screen, volKey: d.volKey, isStudy: d.isStudy }]; }); }, keys.map((k) => [k, LAB(k.split('|')[0]), k.slice(k.indexOf('|') + 1)]));
if (got) { note(got.filter((x) => !x[1]).length, 'not found', got.filter((x) => !x[1]).map((x) => x[0])); const sc = {}; for (const x of got) if (x[1]) sc[x[1].screen] = (sc[x[1].screen] || 0) + 1; note(sc, got.slice(0, 3)); fs.writeFileSync('dest.json', JSON.stringify(got)); }
await done();
