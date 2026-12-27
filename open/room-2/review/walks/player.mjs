// the player: a letter read aloud, the bar, the full player and everything in it, read-along, the end of a recording, Up next, the sleep timer, speed
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const st = (k) => k.ev(() => { const s = window.AudioPlayer && window.AudioPlayer.getState(); if (!s) return 'none'; const t = s.track || {}; return JSON.stringify({ title: t.title, key: t.key, status: s.status, playing: s.playing, rate: s.rate, q: (s.queue || []).length, err: s.error || null, d: Math.round(s.duration || 0) }); });
const said = (k) => k.ev(() => (window.__told || []).splice(0).join(' // '));
const ear = () => { window.__told = []; addEventListener('DOMContentLoaded', () => { new MutationObserver((ms) => { const live = new Set(); for (const m of ms) { const e = (m.target.nodeType === 1 ? m.target : m.target.parentElement); const l = e && e.closest('[aria-live],[role=status],[role=alert]'); if (l && l.getAttribute('aria-live') !== 'off') live.add(l); } for (const l of live) { const t = l.textContent.trim(); if (t && window.__told[window.__told.length - 1] !== t) window.__told.push(t); } }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-live'] }); }); };
const W = {
  letter: async (k, ctx, say) => {
    await k.letter(/^Volume Two/, /The Seventh Day/); await ctx.press(/^Listen/); await sleep(1500); say(await st(k)); await ctx.snap('playing'); say('told', await said(k)); say('focus', await ctx.focus());
    const bar = (await ctx.controls()).filter((x) => /player|pause|play|back|skip|close|sleep|speed/i.test(x)); say(bar);
    await ctx.press(/open the player|now playing|full player/i).catch(async (e) => { say(e.message.slice(0, 160)); }); await sleep(1200); await ctx.snap('full player'); say('focus', await ctx.focus()); const c = await ctx.controls(); say(c);
    for (const n of c.filter((x) => /speed|sleep|up next|chapters|words|reader|voice|more|queue|parts/i.test(x)).slice(0, 8)) { const ok = await ctx.press(new RegExp('^' + n.slice(0, 30).replace(/[^\w ]/g, '.')), { wait: 1500 }).catch(() => null); if (!ok) { say('gone ' + n); continue; } await sleep(700); await ctx.snap('opened ' + n); say(n, 'focus', await ctx.focus()); say((await ctx.controls()).slice(0, 40)); await k.esc(1); say('after Escape', await ctx.focus()); }
    say(await st(k)); await k.esc(2); await sleep(500); await ctx.snap('back at the page'); say('focus', await ctx.focus()); say('told', await said(k));
  },
  error: async (k, ctx, say) => {
    await k.letter(/^Volume Five/, /Breaking Through the Lines/); const t0 = Date.now(); await ctx.press(/^Listen/); for (let i = 0; i < 16; i++) { await sleep(500); } say(await st(k)); say('told', await said(k)); say('toast', await k.toasts()); await ctx.snap('refused'); void t0;
    const c = (await ctx.controls()).filter((x) => /^(play|try|retry|pause)/i.test(x)); say(c); if (c.length) { await ctx.press(new RegExp('^' + c[0].slice(0, 30).replace(/[^\w ]/g, '.'))); await sleep(5000); say(await st(k)); say('told', await said(k)); say('toast', await k.toasts()); await ctx.snap('refused again'); }
  },
  end: async (k, ctx, say) => {
    await k.letter(/^Volume Two/, /The Seventh Day/); await ctx.press(/^Listen/); await sleep(1500); await k.ev(() => window.AudioPlayer.seek(window.AudioPlayer.getState().duration - 3)); await sleep(6000); say(await st(k)); say('told', await said(k)); await ctx.snap('after the end'); say('toast', await k.toasts());
    await sleep(6000); say(await st(k)); await ctx.snap('later');
  },
};
for (const w of (process.argv[2] || Object.keys(W).join(',')).split(',')) await both('player: ' + w, async (ctx, say) => { const k = kit(ctx, say); await openWith(ctx); await W[w](k, ctx, say); }, { max: 10, lines: 10, start: { before: [ear], ...(w === 'error' ? {} : { sound: 40 }) } });
