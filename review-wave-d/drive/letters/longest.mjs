import { reader, check, note, done, sleep } from './kit.mjs';
const r = await reader({ engine: 'chromium', build: 'd', w: 360, h: 780 });
await r.go('?p=letter:it-is-time:0', 1800);
const out = await r.page.evaluate(async () => {
  await window.__loadVotCorpus();
  const long = [], ends = [], rec = [], multi = [];
  for (const c of COL_BY_KEY.values()) { if (c.volKey === 'answers') continue;
    for (const l of colLetterArr(c) || []) {
      for (const [n, f] of Object.entries(l.footnotes || {})) { const t = (l.nkjv || {})[f.ref || ''] || ''; long.push([t.length, c.volKey, l.id, n, f.ref || f.type || JSON.stringify(f).slice(0, 60)]); }
      const ps = l.paragraphs || []; const last = ps[ps.length - 1];
      if (last && /\{\{|\(\d? ?[A-Z][a-z]+ \d+:\d+/.test(last.text || '')) ends.push([c.volKey, l.id, ps.length, (last.text || '').length, (last.text || '').slice(-60)]);
      if (l.recordings || l.versions || l.parts) rec.push([c.volKey, l.id, JSON.stringify(l.recordings || l.versions).slice(0, 200)]);
    } }
  long.sort((a, b) => b[0] - a[0]); ends.sort((a, b) => a[3] - b[3]);
  return { long: long.slice(0, 12), ends: ends.slice(0, 12), nEnds: ends.length, rec };
});
for (const k of ['long', 'ends', 'rec']) { note(k); for (const x of out[k]) note('  ', x); }
await done();
