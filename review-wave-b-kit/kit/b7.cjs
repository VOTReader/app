// the storage notice: every kind at one size. env E V W H SC TH TAG
const k = require('./kit.cjs');
const W = +(process.env.W || 360), H = +(process.env.H || 740), SC = process.env.SC || '', TH = process.env.TH || 'dark', V = process.env.V || 'new', E = process.env.E || 'chromium';
const kinds = {
  missing: { dataMissing: { at: Date.now() - 864e5, then: { highlights: 55, notes: 6, links: 3, bookmarks: 12, journal: 41, readMarks: 627 }, now: { highlights: 2, notes: 1, links: 0, bookmarks: 1, journal: 3, readMarks: 20 } } },
  full: { tier: 'readonly', writeFailedThisSession: true, writeFailKind: 'full' },
  closed: { tier: 'readonly', writeFailedThisSession: true, writeFailKind: 'closed' },
  elsewhere: { libraryElsewhere: 'changed' },
  newer: { versionTooNew: true },
  critical: { tier: 'critical', remaining: 3e6 },
  warning: { tier: 'warning', remaining: 4e7 },
};
(async () => {
  const s = await k.open({ engine: E, version: V, width: W, height: H, scale: SC, theme: TH }); const p = s.page; await k.go(s, process.env.Q || ''); await k.sleep(1200);
  const tiers = await p.evaluate(() => StorageHealth.TIER);
  for (const [n, o] of Object.entries(kinds)) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(n)) continue;
    const r = { ...o }; if (r.tier) r.tier = tiers[r.tier.toUpperCase()];
    await p.evaluate((r) => { const real = window.__realReport || (window.__realReport = StorageHealth.getReport); StorageHealth.getReport = () => window.__rep; window.__rep = Object.assign({}, real(), r); StorageHealth.dismissScenario('nothing' + Math.random()); }, r);
    await k.sleep(450);
    const m = await p.evaluate(() => {
      const b = document.querySelector('.sh-banner'); if (!b) return null; const R = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(r.left), Math.round(r.right)]; };
      const n = b.querySelector('.ui-notice'); const tab = document.querySelector('.tab-bar, .bottom-tabs, nav[class*=tab]');
      const btns = [...b.querySelectorAll('button')].map((e) => { const r = e.getBoundingClientRect(); const pts = [[r.left + 6, r.top + r.height / 2], [r.right - 6, r.top + r.height / 2], [r.left + r.width / 2, r.top + 4], [r.left + r.width / 2, r.bottom - 4]]; const top = pts.every(([x, y]) => { const h = document.elementFromPoint(x, y); return !!h && (e.contains(h)); }); return (e.getAttribute('aria-label') || e.textContent).trim() + ' ' + R(e).slice(0, 2).join('-') + (top ? '' : ' COVERED') + (e.scrollWidth > e.clientWidth + 1 ? ' CUT' : ''); });
      const sc = [...document.querySelectorAll('.screen-scroll')].filter((e) => e.getBoundingClientRect().height > 0).pop();
      return { banner: R(b), notice: n && [n.clientHeight, n.scrollHeight], tab: tab && R(tab), btns, page: sc && R(sc), over: document.documentElement.scrollWidth - innerWidth };
    });
    k.log(`${E} ${V} ${W}x${H} ${SC || 1} ${TH}`.padEnd(34), n.padEnd(9), m ? JSON.stringify(m) : '(no notice)');
    if (process.env.SHOT) await k.shot(p, `b7-${V}-${E}-${W}-${SC || 1}-${TH}-${n}`);
    // words to their end: the last line is reached by scrolling and stands above the buttons
    const end = await p.evaluate(() => { const n = document.querySelector('.sh-banner .ui-notice'); if (!n) return null; n.scrollTop = 1e6; const t = n.querySelector('.ui-notice-text, p') || n; const a = n.querySelector('.ui-notice-actions'); const rt = [...n.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent.trim() && !(a && a.contains(e))).pop().getBoundingClientRect(); const ra = a ? a.getBoundingClientRect() : { top: 1e6 }; const res = [Math.round(rt.bottom), Math.round(ra.top)]; n.scrollTop = 0; return res; });
    if (end && end[0] > end[1] + 1) k.log('   LAST WORDS UNDER THE BUTTONS', end);
  }
  if (s.errors.length) k.log('errors', [...new Set(s.errors)].slice(0, 4)); await s.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
