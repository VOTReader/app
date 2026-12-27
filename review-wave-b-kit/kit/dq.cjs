// which letters opened by a Matthew card carry a related Answers row
const k = require('./kit.cjs');
(async () => {
  const s = await k.open({ engine: 'chromium', version: 'new', width: 390, height: 844 }); const p = s.page; await k.go(s, '?p=study:matthew-5:b1'); await k.sleep(1500);
  const r = await p.evaluate(async () => {
    const out = []; const all = (typeof COLLECTIONS !== 'undefined' ? COLLECTIONS : []);
    for (const c of all) { const L = c.globalName && window[c.globalName]; if (!Array.isArray(L)) { out.push(c.volKey + ' not loaded'); continue; } for (const l of L) { const j = JSON.stringify(l); if (/answersonlygodcangive\.com/.test(j)) out.push(c.volKey + ' ' + l.id + ' ' + (l.title || '') + ' ' + (j.match(/answersonlygodcangive\.com[^"\\ ]*/g) || []).slice(0, 2).join(' ')); } }
    return out.slice(0, 60); });
  console.log(r.join('\n')); await s.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
