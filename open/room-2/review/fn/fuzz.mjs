/* every function a changed plain module hands out, asked the same questions in both copies */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { two } from './load.mjs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
const req = createRequire(S + 'wt-lane/package.json');
const { JSDOM } = req('jsdom');
const dom = new JSDOM('<!doctype html><body><div id="root"></div></body>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const k of ['document', 'navigator', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'NodeFilter', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'location', 'history', 'Image']) try { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true }); } catch (_e) { /* */ }
globalThis.window = globalThis; globalThis.addEventListener = dom.window.addEventListener.bind(dom.window); globalThis.removeEventListener = dom.window.removeEventListener.bind(dom.window); globalThis.dispatchEvent = dom.window.dispatchEvent.bind(dom.window);
req('fake-indexeddb/auto');
const LOWER = process.env.LOWER === '1'; if (LOWER) { globalThis.React = req('react'); globalThis.ReactDOM = req('react-dom'); }
const A = S + 'wt-lane/app/src/main/assets/';
for (const f of ['dist/bundle-a-vot.js', 'dist/bundle-a-bible.js', 'src/data/bible-studies.js', 'src/data/answers.js']) vm.runInThisContext(readFileSync(A + f, 'utf8'));
const NOW = Date.UTC(2026, 11, 20, 17); const RealDate = Date; globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
let seed = Number(process.argv[3] || 7); const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; const one = (a) => a[Math.floor(rnd() * a.length)];
const [resB, resL] = await two('data/scripture-resolution.js'); const [catB] = await two('utils/audio-player/catalog.js');
for (const [k, v] of Object.entries(resL)) if (!(k in globalThis)) globalThis[k] = v;
const C = resL.COLLECTIONS; const letters = C.flatMap((c) => [resL.colPreface(c), ...(resL.colLetterArr(c) || [])].filter(Boolean).map((l) => ({ c, l })));
const refs = ['John 3:16', 'Genesis 1:1-3', 'Psalms 119:1-176', '1 John 4:7-8', 'Jude 1:3', 'Song of Solomon 2:1', 'Psalm 23', 'Matthew 5:3, 5, 7-9', 'Revelation 22:13 (KJV)', 'Obadiah 1:4', '2 Kings 6:5-7', 'Romans 8', 'Not a book 3:4', '', 'john 3:16', 'Exodus 12:18-20', 'Isaiah 53:1-12; 54:1'];
const BK = Array.isArray(BOOKS) ? BOOKS : Object.entries(BOOKS).map(([id, b]) => ({ id, ...b, chapters: b.chapters || [] })); const books = BK.map((b) => b.id); const AN = Array.isArray(ANSWERS) ? ANSWERS : Object.values(ANSWERS); console.log('books', BK.length, 'letters', letters.length, 'answers', AN.length, Object.keys(BK[0]).join(','));
const pool = {
  key: () => { const b = one(BK), c = 1 + Math.floor(rnd() * (b.chapters.length || 5)), v = 1 + Math.floor(rnd() * 30); const x = one(letters); return one(['bible:' + b.id + ':' + c + ':' + v, 'bible:' + b.id + ':' + c + ':' + v + ':kjv', 'bible:' + b.id + ':' + c, 'letter:' + x.l.id + ':' + Math.floor(rnd() * 20), 'lt:' + x.l.id, 'ch:' + b.id + ':' + c, 'study:purity-ch1:3', 'letter:' + x.l.id + ':title', 'x', '', 'hm:1:2', 'answers:t:4']); },
  id: () => one([one(letters).l.id, one(books), one(AN).id, 'nothing-like-it', '', null, one(C).volKey, one(C).key || one(C).volKey, 'purity-ch1']),
  num: () => one([0, 1, 2, 3, 7, 12, 25, 31, 119, 150, 999, -1, 0.5, 59.6, 61, 3599, 3600, 86399, 1e6, 1048576, 5.4e9, NaN, null, undefined]),
  time: () => one([NOW, NOW - 1000, NOW - 36e5, NOW - 864e5, NOW - 2 * 864e5, NOW - 8 * 864e5, NOW - 40 * 864e5, NOW - 400 * 864e5, 0, null, undefined, '2026-12-20', '2026-01-31', 'nonsense', NOW + 864e5, NaN]),
  text: () => one(['The LORD is my shepherd; I shall not want.', 'Thus says The Lord: Come out of her, My people.', 'a', '', '  spaced  out ', 'שָׁלוֹם and 平安', 'one\n\ntwo\nthree', '“Quoted,” he said…', '16. For God so loved 17. For God did not send', '¹⁶ For God ¹⁷ For', one(refs), 'x'.repeat(400), '<b>bold</b> & more', one(letters).l.title || 'T', null, undefined]),
  ref: () => one(refs),
  tab: () => { const x = one(letters), b = one(BK); return one([{ id: 't1', screen: 'home' }, { id: 't2', screen: x.c.letterScreen, letterId: x.l.id }, { id: 't3', screen: 'chapter', bookId: b.id, chapterNum: 1 + Math.floor(rnd() * (b.chapters.length || 5)) }, { screen: 'search', q: 'faith' }, { screen: 'journalEditor', entryId: 'j1' }, { screen: x.c.indexScreen }, { screen: 'bibleStudy', studyId: 'purity', chapterId: 'purity-ch1' }, { screen: 'answersTopic', topicId: one([1, 2, 3]).toString() }, { screen: 'no-such' }, {}, null, undefined, { screen: 'chapter', bookId: 'zzz', chapterNum: 900 }, { screen: 'plans' }, { screen: 'history' }, { screen: 'chapter', bookId: 'john', chapterNum: 3, studyMode: true }]); },
  track: () => { const x = one(letters); const t = one([() => { try { return (catB._tracksFor ? catB._tracksFor(x.l) : [])[0]; } catch (_e) { return null; } }, () => { try { return catB.playbackTracks({ kind: 'letter', id: x.l.id })[0]; } catch (_e) { return null; } }, () => ({ url: 'https://github.com/VOTReader/votreader-assets/releases/download/audio-vol1/x.mp3', title: 'X', key: 'one:x' }), () => ({ url: 'https://github.com/VOTReader/votreader-assets/releases/download/audio-kjv/john-3.mp3#t=1,4', title: 'John 3' }), () => ({ url: 'not a url' }), () => ({}), () => null])(); return t; },
  url: () => { const t = pool.track(); return one([t && t.url, 'https://github.com/VOTReader/votreader-assets/releases/download/audio-vol1/A%20Word.mp3?x=1#t=2,3', 'https://evil.example/a.mp3', '', null, 'blob:http://localhost/1', 'https://www.thevolumesoftruth.com/x']); },
  obj: () => one([{}, [], { id: 'a', groupId: 'a', kind: 'highlight', color: one(['yellow', 'cyan', 'teal', 'blue', 'zzz']), start: 0, end: 5, text: 'For G' }, { type: 'letter', letterId: one(letters).l.id, ts: NOW }, { type: 'chapter', bookId: 'john', chapterNum: 3, bookTitle: 'John', ts: NOW }, { type: 'bible', key: 'bible:john:3:16', bookId: 'john', chapter: 3, verse: 16, label: 'John 3:16' }, null, undefined, one(letters).l, one(BK), one(C), { items: {} }, { list: [] }, { id: 'n', name: 'Comfort' }, new Error('QuotaExceededError'), Object.assign(new Error('x'), { name: 'QuotaExceededError' }), { code: 22 }, { days: [1, 2], start: '2026-12-01', id: 'p1' }]),
  list: () => one([[], [pool.obj(), pool.obj()], [one(letters).l, one(letters).l], [{ id: 'a', created: NOW }, { id: 'b', created: NOW - 5 }], ['a', 'b'], null, [pool.track(), pool.track()], [pool.tab(), pool.tab(), pool.tab()], BK.slice(0, 5), Object.keys({ a: 1 })]),
  fn: () => one([() => true, (x) => x, () => null, () => 0]), bool: () => one([true, false, undefined]),
};
const kindOf = (p) => { p = p.toLowerCase(); if (/^\[|^\{/.test(p)) return 'obj'; if (/key/.test(p)) return 'key'; if (/url|src|href/.test(p)) return 'url'; if (/ref/.test(p)) return 'ref'; if (/track/.test(p)) return 'track'; if (/tabs|list|items|rows|entries|arr|letters|books|marks|segs|ids/.test(p)) return 'list'; if (/tab|place|st$/.test(p)) return 'tab'; if (/id$|id\d$|vol|book/.test(p)) return 'id'; if (/date|time|ts$|now|day|when|at$|iso/.test(p)) return 'time'; if (/^on|fn$|cb$|get|is[A-Z]/.test(p)) return 'fn'; if (/text|str|title|name|q$|label|words|s$|body|note|html/.test(p)) return 'text'; if (/n$|i$|len|num|count|bytes|size|sec|pct|w$|h$|x$|y$|max|min|a$|b$/.test(p)) return 'num'; return one(['obj', 'text', 'num', 'key', 'id', 'list', 'tab', 'track']); };
const params = (f) => { const t = Function.prototype.toString.call(f); const i = t.indexOf('('); if (i < 0) return [t.split('=>')[0].trim()]; let d = 0, j = i; for (; j < t.length; j++) { if ('([{'.includes(t[j])) d++; if (')]}'.includes(t[j])) { d--; if (!d) break; } } const inner = t.slice(i + 1, j); const out = []; let cur = '', dd = 0; for (const ch of inner) { if ('([{'.includes(ch)) dd++; if (')]}'.includes(ch)) dd--; if (ch === ',' && !dd) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out.map((x) => x.split('=')[0].trim()); };
const str = (v, d = 0) => { if (v === undefined) return 'undefined'; if (typeof v === 'function') return 'fn'; if (typeof v === 'number') return String(v); if (typeof v === 'string') return JSON.stringify(v); if (v === null || typeof v === 'boolean') return String(v); if (d > 6) return '…'; if (v instanceof RealDate) return 'D' + +v; if (v instanceof RegExp) return String(v); if (v instanceof Map) return 'Map' + str([...v], d + 1); if (v instanceof Set) return 'Set' + str([...v], d + 1); if (v && v.nodeType) return v.outerHTML || v.textContent; if (typeof v.then === 'function') return 'promise'; if (Array.isArray(v)) return '[' + v.slice(0, 400).map((x) => str(x, d + 1)).join(',') + ']' + v.length; const ks = Object.keys(v).sort(); return '{' + ks.slice(0, 80).map((k) => k + ':' + str(v[k], d + 1)).join(',') + '}'; };
const mods = (process.argv[2] || '').split(',').filter(Boolean); const N = Number(process.argv[4] || 400);
const quiet = console.error; console.error = console.warn = () => {};
let asked = 0, diff = 0, both = 0; process.on('unhandledRejection', () => {}); process.on('uncaughtException', () => {});
for (const m of mods) {
  let B, L; try { [B, L] = await two(m); } catch (e) { console.log(m, 'NOT LOADED', String(e.message).slice(0, 160)); continue; }
  const names = [...new Set([...Object.keys(B), ...Object.keys(L)])]; const line = [];
  for (const n of names) {
    if (LOWER && (/^[A-Z]/.test(n) && typeof (B[n] || L[n]) === 'function' || /^use[A-Z]/.test(n))) continue;
    if (!(n in B) || !(n in L)) { line.push(n + (n in B ? ' only in BASE' : ' only in LANE')); continue; }
    if (typeof B[n] !== 'function') { if (str(B[n]) !== str(L[n])) { diff++; line.push(n + ' VALUE DIFFERS'); } continue; }
    if (/^(boot|start|install|init|watch|listen|register|erase|download|fetch|send|open|mount)/i.test(n)) { line.push(n + ' (left)'); continue; }
    const p = params(L[n]), pb = params(B[n]); let bad = 0, ok = 0; let first = '';
    for (let i = 0; i < N; i++) {
      const args = p.map((x) => pool[kindOf(x)]()); let a, b, ta = 0, tb = 0; const s0 = seed;
      try { a = str(B[n](...args)); } catch (e) { ta = 1; a = 'threw'; } seed = s0; try { b = str(L[n](...args)); } catch (e) { tb = 1; b = 'threw'; }
      asked++; if (!ta && !tb) ok++; if (a !== b) { bad++; if (!first) first = args.map((x) => str(x).slice(0, 90)).join(' ; ') + ' => ' + a.slice(0, 160) + ' | ' + b.slice(0, 160); }
    }
    both += ok; if (bad) { diff++; console.log('  DIFFERS ' + m + ' ' + n + '(' + p.join(',') + ' / ' + pb.join(',') + ') ' + bad + ' of ' + N + ': ' + first); }
    else line.push(n + ':' + ok);
  }
  console.log(m + ' | ' + line.join(' '));
}
console.log('asked', asked, 'answered by both', both, 'functions that differ', diff);
process.exit(0);
