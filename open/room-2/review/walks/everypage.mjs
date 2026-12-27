/* every page of the corpus, one after another by its own "Next" button, in both built copies at once: what each page's DOM is (roles, names, words, marks) and how tall it stands.
   node walks/everypage.mjs [letters|bible|studies|matthew] [--wide] [--bare] ; PAIR=wt-base,wt-base for a control */
import { start, launch, sleep, lineDiff } from '../h.mjs';
import { openWith } from '../fx/load.mjs';
const flags = process.argv.slice(2).filter((x) => x.startsWith('--')), what = process.argv.slice(2).find((x) => !x.startsWith('--')) || 'letters';
const view = flags.includes('--wide') ? { width: 1280, height: 860, deviceScaleFactor: 1 } : { width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const browser = await launch([]); const pair = (process.env.PAIR || 'wt-base,' + (process.env.LANE || 'wt-now')).split(',');
const walker = () => {
  const vis = (e) => e.getClientRects().length && !e.closest('[inert]'), page = () => { const l = [...document.querySelectorAll('.screen-layout')].filter(vis); return l[l.length - 1] || document.querySelector('#root'); };
  const hash = (s) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return ((b >>> 0).toString(16) + (a >>> 0).toString(16)); };
  /* the page as lines: each element with its attributes in order; a picture's own aria-hidden left out (known: commit 60) */
  const lines = (root) => { const o = [], ids = new Map(); const id = (v) => v.replace(/:r[0-9a-z]{1,5}:/g, (x) => { if (!ids.has(x)) ids.set(x, ':R' + ids.size); return ids.get(x); }).replace(/127\.0\.0\.1:\d+/g, 'own');
    const go = (n) => { if (n.nodeType === 3) { if (n.data) o.push(JSON.stringify(n.data)); return; } if (n.nodeType !== 1 || n.hasAttribute('inert')) return; const svg = n.tagName.toLowerCase() === 'svg'; o.push('<' + n.tagName.toLowerCase() + [...n.attributes].filter((a) => !(svg && a.name === 'aria-hidden') && !(a.name === 'style' && /translate|opacity/.test(a.value))).map((a) => ' ' + a.name + '="' + id(a.value) + '"').sort().join('') + '>'); for (const c of n.childNodes) go(c); o.push('</>'); }; go(root); return o.join('\n'); };
  const quiet = (ms, most) => new Promise((ok) => { let t; const end = () => { mo.disconnect(); clearTimeout(t); clearTimeout(z); ok(); }; const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(end, ms); }); mo.observe(document.getElementById('root'), { subtree: true, childList: true, characterData: true, attributes: true }); t = setTimeout(end, ms); const z = setTimeout(end, most); });
  const seen = window.__seenPages = new Set(); window.__html = [];
  const own = () => { const q = page().closest('.pager-page') || document.querySelector('.pager-page:not([inert])'); return (q && q.dataset.page) || ''; };
  const look = () => { const p = page(), sc = p.querySelector('.screen-scroll') || p; const html = lines(document.getElementById('root')); const h1 = own() || (p.querySelector('h1') || {}).textContent || ''; return { t: document.title, h1, h: hash(html), n: p.querySelectorAll('*').length, tall: sc.scrollHeight, html }; };
  window.__lookNow = look; window.__walkOn = async (n) => {
    const out = []; window.__html = [];
    for (let i = 0; i < n; i++) {
      await quiet(260, 3000); const l = look(); const id = l.t + ' | ' + l.h1; if (seen.has(id) && !(i === 0 && window.__again)) return { out, end: 'seen ' + id }; window.__again = false; seen.add(id); window.__html.push(l.html); delete l.html; out.push(l);
      const next = [...page().querySelectorAll('button,a')].filter((b) => vis(b) && !b.disabled && /^Next/.test(b.getAttribute('aria-label') || b.textContent.trim())); if (!next.length) return { out, end: 'no next at ' + id };
      const here = () => document.title + own(); const was = here(); next[next.length - 1].click(); const till = Date.now() + 4000;
      while (Date.now() < till && here() === was) await new Promise((r) => setTimeout(r, 25)); if (Date.now() >= till) return { out, end: 'stays at ' + id };
    }
    return { out, end: '' };
  };
};
const at = (t) => (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, title: '', subtitle: '', ...t }]; st.activeTabIdx = 0; if (flags.includes('--bare')) for (const s of ['vot-annotations', 'vot-notes', 'vot-links', 'vot-bookmarks']) if (lib.idb.votreader.stores[s]) lib.idb.votreader.stores[s].rows = []; };
const C = await Promise.all(pair.map((c) => start(c, { browser, view })));
await Promise.all(C.map((c) => openWith(c, 'library', at({ screen: 'vot-letter', letterId: 'the-wide-path' })))); await sleep(1500);
const starts = what === 'bible' ? [['Genesis', { screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 }]] : what === 'matthew' ? [['Matthew', { screen: 'matthew-ch', chapterNum: 1 }]]
  : what === 'studies' ? await C[0].page.evaluate(async () => { await window.loadBibleStudies(); return window.BIBLE_STUDIES.map((s) => [s.id, { screen: 'bible-study-chapter', studyId: s.id, studyChapterId: s.chapters[0].id }]); })
  : await C[0].page.evaluate(async () => { await Promise.all([window.__loadVotCorpus(), window.__loadAnswersCorpus && window.__loadAnswersCorpus()]); return [...window.COL_BY_KEY.values()].map((c) => { const pre = c.prefaceGlobal && window[c.prefaceGlobal], l = window[c.globalName]; const f = pre || (Array.isArray(l) ? l : l && l.letters || [])[0]; return [c.volKey, { screen: c.letterScreen, letterId: f && f.id }]; }); });
let pages = 0, bad = 0; const visited = [], twice = [];
for (const [name, tab] of starts) {
  await Promise.all(C.map((c) => openWith(c, 'library', at(tab)))); await sleep(900); await Promise.all(C.map((c) => c.page.evaluate(walker))); await Promise.all(C.map((c) => c.page.evaluate((v) => { for (const x of v) window.__seenPages.add(x); window.__again = true; }, visited)));
  let n = 0, end = ''; const kinds = new Map();
  for (let part = 0; part < Number(process.env.PARTS || 60) && !end; part++) {
    const [a, b] = await Promise.all(C.map((c) => c.page.evaluate((k) => window.__walkOn(k), 30)));
    for (let i = 0; i < Math.max(a.out.length, b.out.length); i++) {
      const x = a.out[i], y = b.out[i]; pages++; n++; if (x) visited.push(x.t + ' | ' + x.h1); if (x && y && x.h === y.h && x.t === y.t && x.tall === y.tall && x.n === y.n) continue;
      const [ha, hb] = await Promise.all(C.map((c) => c.page.evaluate((i) => window.__html[i] || '', i))); const cut = (h) => h; const d = []; lineDiff(cut(ha), cut(hb), 6, (l) => d.push(l.trim().slice(0, 260))); const key = d.map((l) => l.replace(/\d+/g, '#')).join('\n') || 'height ' + (x && x.tall) + ' / ' + (y && y.tall);
      bad++; if (!kinds.has(key)) kinds.set(key, []); kinds.get(key).push((x || y).t.slice(0, 60)); twice.push([x && x.h1, x && x.t]);
    }
    end = a.end === b.end ? a.end : a.end || b.end ? 'ENDS DIFFER: ' + a.end + ' / ' + b.end : '';
  }
  console.log((kinds.size ? '!! ' : '   ') + name + ': ' + n + ' pages, ended: ' + (end || 'long').slice(0, 160)); let q = 0; for (const [k, l] of kinds) if (q++ < 5) console.log('      ' + l.length + ' pages (' + l.slice(0, 3).join('; ') + ')\n        ' + k.split('\n').slice(0, 8).join('\n        '));
}
// the pages that differed once, opened again by themselves and left to stand
let left = 0; const at2 = new Map(); if (twice.length) { const cols = await C[0].page.evaluate(() => [...window.COL_BY_KEY.values()].map((c) => [c.readKey, c.cardId, c.letterScreen])); for (const [r, card, sc] of cols) { at2.set(r, sc); at2.set(card, sc); } }
for (const [id, title] of twice.slice(0, 160)) { const m = /^(.+?):(.+)$/.exec(id || ''); if (!m) { console.log('      again: no way to ' + title); left++; continue; } const bible = /^(\w+):(\d+)$/.exec(m[2]); const tab = at2.has(m[1]) ? { screen: at2.get(m[1]), letterId: m[2] } : m[1] === 'bible' && bible ? { screen: 'bible-ch', bookId: bible[1], chapterNum: Number(bible[2]) } : m[1] === 'answers' ? { screen: 'answers-entry', letterId: m[2] } : null; if (!tab) { console.log('      again: no way to ' + id); left++; continue; }
  await Promise.all(C.map((c) => openWith(c, 'library', at(tab)))); await Promise.all(C.map((c) => c.page.evaluate(walker))); await sleep(2600); const [x, y] = await Promise.all(C.map((c) => c.page.evaluate(() => window.__lookNow()))); if (x.h !== y.h || x.tall !== y.tall) { left++; const d = []; lineDiff(x.html, y.html, 6, (l) => d.push(l.trim().slice(0, 240))); console.log('!! again ' + id + ' ' + x.tall + ' / ' + y.tall + '\n        ' + d.slice(0, 8).join('\n        ')); } }
console.log('of ' + twice.length + ' pages that differed in passing, ' + left + ' still differ when opened by themselves');
console.log('### every page, ' + what + ' ' + flags.join(' ') + ': ' + (bad ? 'DIFFERENT on ' + bad : 'SAME') + ' of ' + pages + ' pages; errors ' + JSON.stringify(C.map((c) => [...new Set(c.errors)].filter((e) => !/404/.test(e)).slice(0, 4))));
await Promise.all(C.map((c) => c.close().catch(() => {}))); await browser.close(); process.exit(0);
