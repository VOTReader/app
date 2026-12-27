/* how every page LOOKS, the two copies side by side: the box and every computed style of every element drawn (and its ::before/::after),
   then a picture of the page, dot by dot. node walks/looks.mjs <variant> [from-to] ; variants: phone-dark phone-light wide-dark wide-light big (large letters) */
import { start, launch, sleep, clean } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [variant = 'phone-dark', range = ''] = process.argv.slice(2); const pairOf = (process.env.PAIR || 'wt-base,' + (process.env.LANE || 'wt-now')).split(',');
const wide = /^wide/.test(variant), light = /light/.test(variant), big = /big/.test(variant);
const view = wide ? { width: 1280, height: 860, deviceScaleFactor: 1 } : { width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const T = (screen, more = {}) => ({ screen, ...more });
const P = [
  ['home', T('home')], ['volumes', T('volumes-home')], ['vol2', T('vot-index')], ['vol1', T('vot-one-index')], ['letter marks', T('vot-letter', { letterId: 'the-seventh-day' })],
  ['letter end', T('vot-letter', { letterId: 'the-wide-path' }), async (c, k) => { await k.ev(() => { const s = [...document.querySelectorAll('.screen-scroll')].find((x) => x.getClientRects().length && !x.closest('[inert]')); s.scrollTop = s.scrollHeight; }); await sleep(900); }],
  ['letter menu', T('vot-letter', { letterId: 'the-wide-path' }), async (c) => { await c.press(/^More|options/i); }],
  ['letter card', T('vot-letter', { letterId: 'the-seventh-day' }), async (c, k) => { await k.tap('mark[data-group-id]', 0); }],
  ['letter bar', T('vot-letter', { letterId: 'the-wide-path' }), async (c, k) => { await k.select(1, 0, 40); await sleep(900); }],
  ['letter note', T('vot-letter', { letterId: 'the-wide-path' }), async (c, k) => { await k.select(1, 0, 40); await sleep(700); await c.press(/^Note/); }],
  ['letter link', T('vot-letter', { letterId: 'the-wide-path' }), async (c, k) => { await k.select(1, 0, 40); await sleep(700); await c.press(/^Link/); }],
  ['letter share', T('vot-letter', { letterId: 'the-wide-path' }), async (c, k) => { await k.select(1, 0, 40); await sleep(700); await c.press(/^Share/); }],
  ['letter find', T('vot-letter', { letterId: 'the-wide-path' }), async (c, k) => { await c.press(/^More|options/i); await c.press(/find/i); await sleep(500); await c.page.keyboard.type('the'); await sleep(900); }],
  ['letter tabs', T('vot-letter', { letterId: 'the-wide-path' }), async (c) => { await c.press(/open tabs/i); }],
  ['wtlb idx', T('wtlb-one-index')], ['wtlb entry', T('wtlb-one-entry', { letterId: 'introduction' })], ['blessed idx', T('blessed-index')], ['holy idx', T('holy-days-index')], ['holy entry', T('holy-days-entry', { letterId: 'the-holy-days' })],
  ['bible', T('scriptures-home')], ['bible idx', T('bible-idx', { bookId: 'john' })], ['bible ch', T('bible-ch', { bookId: 'john', chapterNum: 3 })],
  ['bible verse', T('bible-ch', { bookId: 'john', chapterNum: 3 }), async (c, k) => { await k.tap('[data-hl-key="bible:john:3:16"]', 0); await sleep(700); }],
  ['bible menu', T('bible-ch', { bookId: 'john', chapterNum: 3 }), async (c) => { await c.press(/^More|options/i); }],
  ['bible translation', T('bible-ch', { bookId: 'john', chapterNum: 3 }), async (c) => { await c.press(/translation/i); }],
  ['bible picker', T('bible-ch', { bookId: 'john', chapterNum: 3 }), async (c) => { await c.press(/^John 3|Chapter 3|choose/i); }],
  ['psalm', T('bible-ch', { bookId: 'psalms', chapterNum: 119 })], ['matthew idx', T('matthew-idx')], ['matthew ch', T('matthew-ch', { chapterNum: 5 })],
  ['studies', T('studies-home')], ['study idx', T('bible-study-index', { studyId: 'more-than-a-man' })], ['study ch', T('bible-study-chapter', { studyId: 'more-than-a-man', studyChapterId: 'more-than-a-man-ch1' })],
  ['answers', T('answers-home')], ['answers saved', T('answers-saved')], ['answers media', T('answers-media')], ['answers topic', T('answers-entry', { letterId: 'there-is-no-other' })],
  ['listen', T('audio-library')], ['listen volumes', T('audio-library-volumes')], ['listen bible', T('audio-library-bible')], ['listen studies', T('audio-library-studies')], ['listen collection', T('audio-library-collection', { audioColKey: 'two' })], ['listen saved', T('audio-library-saved')], ['downloads', T('audio-library-offline')], ['songs', T('audio-library-songs')],
  ['library', T('library')], ['notes', T('notes-index')], ['highlights', T('highlights-index')], ['bookmarks', T('bookmarks-index')], ['links', T('links-index')], ['journal', T('journal-home')], ['journal entry', T('journal-viewer', { journalEntryId: '@0' })], ['journal editor', T('journal-editor', { journalEntryId: '@0' })], ['journal new', T('journal-editor')], ['history', T('history')], ['progress', T('my-progress')], ['plans', T('reading-plans')],
  ['settings', T('settings')], ['settings end', T('settings'), async (c, k) => { await k.ev(() => { const s = [...document.querySelectorAll('.screen-scroll')].find((x) => x.getClientRects().length && !x.closest('[inert]')); s.scrollTop = s.scrollHeight; }); await sleep(900); }], ['settings data', T('settings'), async (c) => { await c.press(/^Your Data/i); await sleep(900); }], ['settings audio', T('settings'), async (c) => { await c.press(/^(Audio|Listening|Sound)/i); await sleep(900); }],
  ['about', T('about')], ['write', T('write')], ['garden door', T('garden-door')], ['garden', T('garden-view', { gardenPage: 3 })], ['web', T('scripture-web'), async () => { await sleep(3500); }], ['search', T('search')], ['search faith', T('search', { searchQuery: 'faith' }), async () => { await sleep(2500); }], ['gear', T('home'), async (c) => { await c.press(/^Quick settings/); }], ['order', T('home'), async (c) => { await c.press(/^Change the order/); }],
];
const digest = () => {
  const out = [], ps = ['', '::before', '::after']; let names = null;
  for (const e of document.querySelectorAll('body *')) {
    if (/^(SCRIPT|STYLE|TEMPLATE)$/.test(e.tagName) || !e.getClientRects().length) continue;
    const r = e.getBoundingClientRect(); let h = 0; const parts = [];
    for (const p of ps) { const cs = getComputedStyle(e, p || null); if (p && (cs.content === 'none' || cs.content === 'normal')) continue; if (!names) names = [...cs]; let s = ''; for (const n of names) s += cs.getPropertyValue(n) + ';'; s = s.replace(/127\.0\.0\.1:\d+/g, 'own').replace(/blob:[^")]+/g, 'blob'); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; parts.push(p); }
    out.push([e.tagName.toLowerCase() + '.' + String(e.getAttribute('class') || '').slice(0, 60), [r.x, r.y, r.width, r.height].map((x) => Math.round(x * 10) / 10).join(','), h]);
  }
  return out;
};
const styleOf = (i) => { let k = -1; for (const e of document.querySelectorAll('body *')) { if (/^(SCRIPT|STYLE|TEMPLATE)$/.test(e.tagName) || !e.getClientRects().length) continue; if (++k === i) { const o = {}; for (const p of ['', '::before', '::after']) { const cs = getComputedStyle(e, p || null); for (const n of cs) o[p + n] = cs.getPropertyValue(n).replace(/127\.0\.0\.1:\d+/g, 'own'); } return o; } } return null; };
const browser = await launch([]); const pair = [await start(pairOf[0], { browser, view, fixed: undefined }), await start(pairOf[1], { browser, view })];
const K = pair.map((c) => kit(c, () => {}));
const dir = '/tmp/claude-0/s/624242455109/scratchpad/review/shots/' + variant + '/'; mkdirSync(dir, { recursive: true });
const [from, to] = range ? range.split('-').map(Number) : [0, P.length]; let bad = 0, elements = 0, shots = 0, diffShots = [];
for (let i = from; i < Math.min(to, P.length); i++) {
  const [name, tab, act] = P[i];
  const res = await Promise.all(pair.map(async (c, j) => { try {
    await openWith(c, 'library', (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; const t = { ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, ...tab, scrollPositions: {}, title: name, subtitle: '' }; if (t.journalEntryId === '@0') { const J = lib.idb.votreader.stores['vot-journal'].rows.map((r) => r[1]).find((v) => v && (v.list || Array.isArray(v))); t.journalEntryId = ((J && (J.list || J)) || [])[0]?.id; } st.tabs = [t]; st.activeTabIdx = 0; st.theme = light ? 'light' : 'dark'; if (big) st.settings.fontScale = '1.4'; lib.ls['vot-state'] = JSON.stringify({ theme: st.theme, settings: { fontStyle: 'source-serif-4', fontScale: big ? '1.4' : '1' } }); });
    await sleep(700); if (act) await act(c, K[j]); await c.settled('body', 9000); await sleep(400);
    const d = await c.page.evaluate(digest); const h1 = await c.page.evaluate(() => (document.title + ' | ' + ([...document.querySelectorAll('h1')].filter((x) => x.getClientRects().length).pop()?.textContent || '')).slice(0, 80));
    await c.page.addStyleTag({ content: '*,*::before,*::after{animation-play-state:paused!important;transition:none!important;caret-color:transparent!important}' }).catch(() => {}); await sleep(150);
    const png = await c.page.screenshot({ type: 'png' }); return { d, png: Buffer.from(png), h1 };
  } catch (e) { return { err: String(e.message).slice(0, 200) }; } }));
  const [a, b] = res; if (a.err || b.err) { console.log(name + ': ' + (a.err || 'ok') + ' || ' + (b.err || 'ok')); if (!!a.err !== !!b.err) bad++; continue; }
  elements += a.d.length; const say = []; if (a.d.length !== b.d.length) say.push('elements ' + a.d.length + ' / ' + b.d.length);
  let n = 0; for (let q = 0; q < Math.min(a.d.length, b.d.length); q++) if (a.d[q].join('|') !== b.d[q].join('|')) { if (n++ < 3) { const [x, y] = await Promise.all(pair.map((c) => c.page.evaluate(styleOf, q))); const ks = x && y ? Object.keys(x).filter((p) => x[p] !== y[p]).slice(0, 8).map((p) => p + ': ' + x[p].slice(0, 60) + ' / ' + (y[p] || '').slice(0, 60)) : []; say.push(a.d[q].slice(0, 2).join(' ') + ' / ' + b.d[q].slice(0, 2).join(' ') + ' {' + ks.join('; ') + '}'); } }
  if (n) say.push(n + ' elements differ in look');
  shots++; if (!a.png.equals(b.png)) { diffShots.push(name); writeFileSync(dir + i + '-' + name.replace(/ /g, '_') + '-A.png', a.png); writeFileSync(dir + i + '-' + name.replace(/ /g, '_') + '-B.png', b.png); say.push('PICTURE DIFFERS'); }
  if (say.length) bad++; console.log((say.length ? '!! ' : '   ') + i + ' ' + name + ' [' + a.h1 + '] ' + a.d.length + ' ' + say.join(' ## ')); void clean;
}
console.log('variant', variant, 'pages', shots, 'elements', elements, 'pages that differ', bad, 'pictures', diffShots.join(', '));
await browser.close(); process.exit(0);
