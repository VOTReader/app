// doors: scripted ways through the app; after each step the page the tab stands on. env E V W H TH SC; args: names of ways
const k = require('./kit.cjs'), A = require('./acts.cjs'), sd = require('./seed.cjs');
const E = process.env.E || 'chromium', V = process.env.V || 'new';
const where = (p) => p.evaluate(() => { let r = null; if (typeof window.__flushPersistState !== 'function') return '(no app)'; window.__flushPersistState((u) => { r = u; return u; }); const t = r && r.tabs && r.tabs[r.activeTabIdx || 0]; if (!t) return '?';
  const e = typeof __scrollEl === 'undefined' ? null : __scrollEl; const x = [t.screen]; if (/bible-(ch|idx)|matthew/.test(t.screen)) x.push(t.bookId + ':' + t.chapterNum); else if (/study/.test(t.screen)) x.push(t.studyId + '/' + t.studyChapterId); else if (/journal-(v|e)/.test(t.screen)) x.push(t.journalEntryId); else if (t.screen === 'garden-view') x.push('p' + t.gardenPage); else if (/letter|wtlb|blessed|holy/.test(t.screen) && !/index|idx|home/.test(t.screen)) x.push(t.letterId); return x.join(' ') + ' @' + (e ? Math.round(e.scrollTop) : '-'); });
module.exports = { where };
const settle = (p) => p.evaluate(() => new Promise((r) => setTimeout(r, 450)));
async function step(s, x, out) {
  const p = s.page; let name = x;
  if (x === '<app') { const b = await k.press(p, /^(Back|‹)/, { optional: true, ms: 1200, quiet: true }); name = b ? 'arrow "' + b + '"' : 'arrow (none)'; }
  else if (x === '<web') { const u0 = p.url(); await p.goBack({ waitUntil: 'commit', timeout: 6000 }).catch(() => null); await k.sleep(250); await k.up(p).catch(() => {}); name = 'browser Back'; }
  else if (x === '<fwd') { await p.goForward({ waitUntil: 'commit', timeout: 6000 }).catch(() => null); await k.sleep(250); await k.up(p).catch(() => {}); name = 'browser Forward'; }
  else if (x === '!reload') { await p.reload(); await k.up(p); await k.sleep(500); }
  else if (typeof x === 'function') name = await x(p, s) || 'did';
  else if (typeof x === 'string' && x.startsWith('goto ')) { await p.goto(s.base + x.slice(5)); await k.up(p); await k.sleep(900); }
  else if (typeof x === 'string' && x.startsWith('type ')) { const f = p.locator('input[type=search], input[type=text], input:not([type])').first(); await f.fill(x.slice(5)); await k.sleep(1500); await p.waitForFunction(() => document.querySelectorAll('.srch-card, [class*=srch-j], [data-place]').length > 0, null, { timeout: 9000 }).catch(() => {}); }
  else if (typeof x === 'string' && x.startsWith('scroll ')) { await p.evaluate((d) => { document.dispatchEvent(new Event('wheel')); __scrollEl.scrollTop = d; }, +x.slice(7)); await k.sleep(300); }
  else name = await k.press(p, x, { quiet: true, ms: 7000 });
  await settle(p); const u = process.env.URLS ? '   ' + await p.evaluate(() => location.search + ' ' + JSON.stringify(history.state)) : ''; out.push(String(name).slice(0, 46).padEnd(47) + '-> ' + await where(p) + u);
}
const lib = (page) => { const e = [sd.entry('j_a', 'Morning by the river', ['I walked by the zebrafinch cage.', 'Second words.', { id: 'b_c', type: 'letter-card', volKey: 'one', letterId: 'the-wide-path', title: 'The Wide Path' }]), sd.entry('j_b', 'Evening', ['Nothing here.'])]; return sd.put(page, { 'vot-journal': { list: e } }); };
const WAYS = {
  garden1: ['Quick settings', /^Settings/, /Garden/, /Open The Garden/, '<app', '<app', '<app'],
  garden1w: ['Quick settings', /^Settings/, /Garden/, /Open The Garden/, '<web', '<web', '<web'],
  garden2: ['goto ?p=letter:the-wide-path:1', 'scroll 900', /^More/, /Settings/, /Garden/, /Open The Garden/, '<app', '<app', '<app', '<app'],
  garden2w: ['goto ?p=letter:the-wide-path:1', 'scroll 900', /^More/, /Settings/, /Garden/, /Open The Garden/, '<web', '<web', '<web', '<web'],
  about: ['Quick settings', /^Settings/, /^About/, /Your notes stay on this phone/, '<app', '<app', '<app', '<app'],
  aboutw: ['Quick settings', /^Settings/, /^About/, /Your notes stay on this phone/, '<web', '<web', '<web', '<web'],
  srchj: [/^Search/, 'type zebrafinch', /Morning by the river/, '<app', '<app'],
  srchj2: [/^Search/, 'type zebrafinch', /Morning by the river/, /The Wide Path/, '<app', '<app', '<app'],
  srchj2w: [/^Search/, 'type zebrafinch', /Morning by the river/, /The Wide Path/, '<web', '<web', '<web'],
  srchj3: [/^Search/, 'type zebrafinch', /Morning by the river/, /^Edit/, /^Done/, '<app', '<app'],
  srchj3w: [/^Search/, 'type zebrafinch', /Morning by the river/, /^Edit/, /^Done/, '<web', '<web'],
  srchj3e: [/^Search/, 'type zebrafinch', /Morning by the river/, /^Edit/, '<web', '<web', '<web'],
  srchj4: [/^Search/, 'type zebrafinch', /Morning by the river/, /^(Entry options|More)/, /^Delete entry/, 'Continue', 'Continue', 'Delete entry', '<app', '<app', '<app'],
  srchj4w: [/^Search/, 'type zebrafinch', /Morning by the river/, /^(Entry options|More)/, /^Delete entry/, 'Continue', 'Continue', 'Delete entry', '<web', '<web', '<web'],
  srchj5: [/^Search/, 'type zebrafinch', /Morning by the river/, 'Yours', /^Journal/, /Evening/, '<app', '<app'],
  matt: ['goto ?p=study:matthew-5:b1', /Volume Five, I AM/, 'Read letter', /^Volume Five/, /^Letter 3/, '<app', '<app', '<app'],
  mattw: ['goto ?p=study:matthew-5:b1', /Volume Five, I AM/, 'Read letter', /^Volume Five/, /^Letter 3/, '<web', '<web', '<web'],
  mattb: ['goto ?p=study:matthew-5:b1', /Volume Five, I AM/, 'Read letter', '<app', '<app'],
  mattbw: ['goto ?p=study:matthew-5:b1', /Volume Five, I AM/, 'Read letter', /^Volume Five/, '<web', '<web', '<web'],
  yours: [/^Search/, 'type Genesis 3', /^Open Genesis 3/, '<app', 'Yours', '<app', /^Holy Scripture/, /^Genesis/, /^(Chapter )?3$|^Chapter 3/, '<app', '<app', '<app'],
  yoursw: [/^Search/, 'type Genesis 3', /^Open Genesis 3/, 'Yours', '<web', '<web'],
  listen: [/^Holy Scripture/, 'Listen', '<app', 'Listen', '<web', '<web'],
  studyw: [/^Study Editions/, /New Testament Study Bible/, /^Chapter 5/, /Volume Five, I AM/, 'Read letter', '<web', '<web', '<web', '<web'],
  studyy: [/^Study Editions/, /New Testament Study Bible/, 'Yours', /^Read$/, /^Prophetic Letters/, /^Volume Five/, /^Letter 3/, '<web', '<web', '<web', '<web'],
  link1: [/^Holy Scripture/, /^Genesis/, /^Chapter 3The/, 'scroll 900', 'goto ?p=letter:the-wide-path:1', '<web', '!reload', '<web', '<web', '<web'],
  link2: [/^Prophetic Letters/, /^Volume Five/, /^Letter 3/, 'scroll 700', 'goto ?p=letter:the-wide-path:1', '<web', 'goto ?p=letter:the-wide-path:1', '!reload', '<web', '!reload', '<web', '<web'],
  link3: ['goto ?p=letter:the-wide-path:1', 'scroll 900', 'goto ?p=letter:the-wide-path:1', '<web', '!reload', '<web', '<web'],
  link4: ['goto ?garden=12', '<web', 'goto ?plan=psalms:60', '<web', '!reload', '<web'],
  link6: ['scroll 200', 'goto ?p=letter:the-wide-path:1', '<web', '!reload', '!reload', 'goto ?p=letter:the-wide-path:1', '<web', '<web'],
  link5: ['goto ?p=wtlb:words-to-live-by-1:1', 'scroll 400', '!reload', 'goto ?p=bible:psalms:119:60', '!reload', '<web', '!reload', '<web'],
  link7: [/^Holy Scripture/, /^Genesis/, /^Chapter 3The/, 'scroll 900', 'goto ?songs=col:one', '<web', '!reload', 'goto ?songs=words&song=a30576b87f93', '!reload', '<web', '<web', '<web'],
  link7b: ['goto ?songs=col:one', '<app', '<app'],
  link7c: ['goto ?songs=words&song=a30576b87f93', '<app', '<app', '<app'],
  link8: [/^Prophetic Letters/, /^Volume Five/, /^Letter 3/, 'scroll 700', 'goto ?p=letter:no-such-letter:1', '<web', '!reload', '<web'],
  link9: [/^Holy Scripture/, /^Genesis/, /^Chapter 3The/, 'scroll 900', 'goto ?p=bible:john:3:16', '<app', '<app', '<app'],
  srchjw: [/^Search/, 'type zebrafinch', /Morning by the river/, '<web', '<web'],
};
if (require.main === module) (async () => {
  for (const w of process.argv.slice(2)) {
    const s = await k.open({ engine: E, version: V, width: +(process.env.W || 390), height: +(process.env.H || 844), theme: process.env.TH || 'dark', scale: process.env.SC || '' }); const out = [];
    try { await k.go(s); await lib(s.page); await s.page.reload(); await k.up(s.page); await k.sleep(500); let i = 0; for (const x of WAYS[w]) { await step(s, x, out); if (process.env.SHOT) await k.shot(s.page, ['d1', process.env.SHOT, w, ++i].join('-')); } } catch (e) { out.push('FAILED ' + e.message.slice(0, 700)); }
    k.log(`== ${w} ${E} ${V}\n   ` + out.join('\n   ')); if (s.errors.length) k.log('   errors', [...new Set(s.errors)].slice(0, 3)); await s.close();
  }
})();
module.exports = { where, step, lib, WAYS };
