// first words of other blocks: which marks take a number along
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
const firstOf = (key) => p.evaluate((key) => { const e = [...document.querySelectorAll('.pager-page.is-active [data-hl-key="' + key + '"]')].find((x) => x.getClientRects().length && !x.matches('.hl-note-icon')); if (!e) return null; return { flat: e.textContent.slice(0, 60), html: e.innerHTML.slice(0, 160) }; }, key);
for (const [url, key, words] of [['?p=study:matthew-16:1', 'study:matthew-16:18', 'And I also say'], ['?p=study:matthew-11:1', 'study:matthew-11:panel-s5', 'Regarding Sheol'], ['?p=study:matthew-24:1', 'study:matthew-24:panel-s9', 'Verse 31 refers'], ['?p=letter:more-than-a-man-ch3:0', 'letter:more-than-a-man-ch3:6:nt:8', null], ['?p=letter:more-than-a-man-ch3:0', 'letter:more-than-a-man-ch3:6:ot:0', null], ['?p=letter:lamb-of-god-ch8:0', 'letter:lamb-of-god-ch8:2', null]]) {
  await r.go(url, 1200); const f = await firstOf(key); note(key, f); if (!f) continue;
  const w = words || (f.flat.match(/[A-Za-z][A-Za-z]+ [a-z]+ [a-z]+/i) || [])[0]; if (!w) continue;
  note('chosen', await r.choose(key, w)); await r.press(/yellow highlight/i, { after: 700, soft: true });
  const k = (await r.kept()).marks.filter((m) => m.k === key); note('kept', k.map((m) => m.text));
}
await done();
