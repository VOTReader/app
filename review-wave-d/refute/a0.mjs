import { reader, note, done, sleep } from './kit.mjs';
const r = await reader({ build: 'fix' }); await r.go('?p=letter:purity-ch1:3', 2500);
note(await r.page.evaluate(() => { const S = (typeof STUDIES !== 'undefined' ? STUDIES : window.BIBLE_STUDIES || window.STUDIES || []); return JSON.stringify((S || []).map((s) => [s.id, s.slug, (s.chapters || []).length, !!s.singlePage])); }));
await done();
