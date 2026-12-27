import { ANSWERS, META } from './data.mjs';
console.log(ANSWERS.length, Object.keys(META).length);
for (const e of ANSWERS) { const m = META[e.id] || {}; const words = e.paragraphs.reduce((n, p) => n + String(p.text).split(/\s+/).length, 0);
  console.log([e.id, e.paragraphs.length + 'p', words + 'w', (m.sections || []).length + 's', 'media:' + (m.media || []).map((x) => x.kind + '@' + x.at).join(','), 'bare:' + Object.keys(m.bare || {}).length, 'notes:' + (m.notes ? (Array.isArray(m.notes) ? m.notes.length : Object.keys(m.notes).length) : 0), 'src:' + e.paragraphs.filter((p) => /^~ \[From/.test(p.text)).length].join(' ')); }
console.log(Object.keys(META['regarding-pride']));
