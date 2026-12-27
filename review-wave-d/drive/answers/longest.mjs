import { reader, note, done, sleep } from './kit.mjs';
const r = await reader({ engine: 'chromium', build: 'fix' }); await r.go('?p=wtlb:regarding-pride:0', 1800);
note(await r.page.evaluate(() => { const M = window.ANSWERS_META; return Object.entries(M).filter(([, m]) => (m.words || 0) > 8000).map(([id, m]) => id + ' ' + m.words + ' secs ' + (m.sections || []).length + ' trumpet ' + JSON.stringify((m.sections || []).filter((s) => /trumpet call/i.test(s.title || '')).map((s) => s.at + ' ' + s.title)) + ' tc ' + JSON.stringify(m.trumpet || m.tc || null)); }));
await done();
