// every word a toast shows or a screen reader is told, in its order, with how long it stands, for the acts that say something
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
/** in the page: each toast's words with the time it came and went, each live region's words */
const ear = () => {
  window.__said = []; const t0 = performance.now(); const now = () => performance.now() - t0; const on = new Map(), last = new Map();
  const look = () => {
    for (const t of document.querySelectorAll('.vot-toast,[id^="vot-toast"]')) { const v = t.classList.contains('show') && t.getClientRects().length ? t.textContent.trim() : ''; const was = on.get(t.id); if (v && (!was || was.v !== v)) { if (was) window.__said.push(['toast gone', t.id, was.v, now() - was.at]); on.set(t.id, { v, at: now() }); window.__said.push(['toast', t.id, v, 0, now()]); } else if (!v && was) { window.__said.push(['toast gone', t.id, was.v, now() - was.at]); on.delete(t.id); } }
    for (const l of document.querySelectorAll('[aria-live],[role=status],[role=alert]')) { if (l.closest('.vot-toast') || l.getAttribute('aria-live') === 'off') continue; const v = l.textContent.trim().replace(/\s+/g, ' ').slice(0, 300); const k = l.id || l.className || l.tagName; if (last.get(l) !== v) { last.set(l, v); if (v) window.__said.push(['told', k, v, 0, now()]); } }
  };
  addEventListener('DOMContentLoaded', () => { new MutationObserver(look).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'aria-live', 'role'] }); });
  window.__hear = () => { look(); return window.__said.splice(0); };
};
const off = async (ctx) => { await ctx.press(/^(remove|delete)/i); await sleep(500); if ((await ctx.controls()).some((x) => /^cancel/i.test(x))) await ctx.press(/^(remove|delete|yes)(?!.*note color)/i); };
const r = (ms) => (Math.round(ms / 500) / 2) + ' s';
const ACTS = {
  playNoSignal: async (k, ctx) => { await k.letter(/^Volume Five/, /Breaking Through the Lines/); await ctx.page.setOfflineMode(true); await k.ev(() => window.__hear()); await ctx.press(/^(Listen|Play|Not on this phone)/); await sleep(9000); await ctx.page.setOfflineMode(false); await sleep(4000); },
  playRefused: async (k, ctx) => { await k.letter(/^Volume Five/, /Breaking Through the Lines/); await k.ev(() => window.__hear()); await ctx.press(/^(Listen|Play)/); await sleep(16000); },
  bookmark: async (k, ctx) => { await k.letter(/^Volume Five/, /Breaking Through the Lines/); await k.ev(() => window.__hear()); await ctx.press(/^Bookmark/); await sleep(200); await ctx.press(/^Search|^Find/).catch(() => {}); await sleep(9000); await k.esc(3); },
  bookmarkOff: async (k, ctx) => { await k.letter(/^Volume Five/, /Breaking Through the Lines/); await ctx.press(/^Bookmark/); await sleep(600); await k.ev(() => window.__hear()); await ctx.press(/^Open bookmark options/); await sleep(700); await off(ctx); await sleep(9000); },
  mark: async (k, ctx) => { await k.letter(/^Volume Five/, /Breaking Through the Lines/); await k.select(1, 0, 40); await sleep(700); await k.ev(() => window.__hear()); await ctx.press(/^yellow/i); await sleep(9000); },
  markOff: async (k, ctx) => { await k.letter(/^Volume Two/, /The Seventh Day/); await k.tap('mark[data-group-id]', 0); await sleep(500); await k.ev(() => window.__hear()); await off(ctx); await sleep(12000); },
  markOffUndo: async (k, ctx) => { await k.letter(/^Volume Two/, /The Seventh Day/); await k.tap('mark[data-group-id]', 0); await sleep(500); await k.ev(() => window.__hear()); await off(ctx); await sleep(1500); await k.undo(); await sleep(6000); },
  copy: async (k, ctx) => { await ctx.browser.defaultBrowserContext().overridePermissions(ctx.base, ['clipboard-read', 'clipboard-write']).catch(() => {}); await k.letter(/^Volume Five/, /Breaking Through the Lines/); await k.select(1, 0, 40); await sleep(700); await k.ev(() => window.__hear()); await ctx.press(/^copy/i); await sleep(6000); return k.ev(() => navigator.clipboard.readText().catch((e) => 'E ' + e.name)); },
  twice: async (k, ctx) => { await k.letter(/^Volume Five/, /Breaking Through the Lines/); await k.ev(() => window.__hear()); await ctx.press(/^Bookmark/); await sleep(900); await ctx.press(/^Open bookmark options/); await sleep(700); await off(ctx); await sleep(900); await ctx.press(/^Bookmark/); await sleep(9000); },
  closeTab: async (k, ctx) => { await k.tab('Read'); await ctx.press(/open tabs/i); await sleep(900); await ctx.press(/^New tab/); await sleep(1200); await ctx.press(/open tabs/i); await sleep(900); await k.ev(() => window.__hear()); await ctx.press(/^close /i); await sleep(9000); },
  closeTabUndo: async (k, ctx) => { await k.tab('Read'); await ctx.press(/open tabs/i); await sleep(900); await ctx.press(/^New tab/); await sleep(1200); await ctx.press(/open tabs/i); await sleep(900); await k.ev(() => window.__hear()); await ctx.press(/^close /i); await sleep(1200); await k.undo(); await sleep(5000); },
};
const want = (process.argv[2] || Object.keys(ACTS).join(',')).split(','), copies = (process.argv[3] || 'wt-base,' + (process.env.LANE || 'wt-now')).split(',');
for (const a of want) await both('said: ' + a, async (ctx, say) => {
  const k = kit(ctx, say); await openWith(ctx); const got = await ACTS[a](k, ctx); if (got) say('got', got);
  const s = await k.ev(() => window.__hear()); const t0 = s.length ? s[0][4] || 0 : 0;
  for (const [what, id, words, stood, at] of s) say(what, id, JSON.stringify(words), stood ? 'stood ' + r(stood) : '', at && process.env.TIME ? 'at ' + r(at - t0) : '');
  say('focus', await ctx.focus()); await ctx.snap('end');
}, { copies, max: 12, lines: 12, start: { before: [ear] } });
