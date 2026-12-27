// a spoken memo in the journal with a made-up microphone: recorded, paused, gone on with, listened to, kept, played, named, removed; thrown away; the microphone refused
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const at = (tab) => (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; const J = lib.idb.votreader.stores['vot-journal'].rows.map((r) => r[1]).find((v) => v && (v.list || Array.isArray(v))); const id = ((J && (J.list || J))[0] || {}).id; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, ...tab, ...(tab.screen === 'journal-editor' ? { journalEntryId: id } : {}) }]; st.activeTabIdx = 0; };
const sheet = (k) => k.ev(() => { const s = document.querySelector('.jrn-rec-sheet, .jrn-recording-sheet, [class*="jrn-rec"]'); const t = s && (s.closest('[role=dialog]') || s); return t ? t.innerText.replace(/\d+:\d+(:\d+)?/g, 'T').replace(/\s+/g, ' ').trim() : 'no sheet'; });
const W = {
  keep: async (k, ctx, say) => {
    await ctx.press(/^(Record|Voice|Add a voice|Memo|Microphone|Speak)/i); await sleep(1200); say(await sheet(k)); say(await ctx.controls()); say('focus', await ctx.focus()); await sleep(1800);
    await ctx.press(/^Pause/); await sleep(500); say(await sheet(k)); await ctx.press(/^Continue/); await sleep(1200); await ctx.press(/^Finish/); await sleep(1500); say(await sheet(k)); say(await ctx.controls()); say('focus', await ctx.focus());
    await ctx.press(/^Play$/).catch((e) => say(e.message.slice(0, 80))); await sleep(700); say(await ctx.controls()); await ctx.press(/^Save/); await sleep(1500); say('focus', await ctx.focus()); say(await ctx.controls()); say('toast', await k.toasts());
    say(await k.ev(() => [...document.querySelectorAll('.jrn-audio, [class*="jrn-audio"]')].map((x) => x.className + ' ' + x.innerText.replace(/\d+:\d+/g, 'T')).join(' ; ').slice(0, 600)));
    await ctx.press(/^Play/, { wait: 3000 }).catch((e) => say(e.message.slice(0, 80))); await sleep(900); say((await ctx.controls()).filter((x) => /pause|play|speed|back|name/i.test(x)));
    await ctx.press(/^Delete this part/, { nth: 0 }); await sleep(500); say(await ctx.controls()); await ctx.page.touchscreen.tap(200, 120); await sleep(500); say('pressed beside', (await ctx.controls()).filter((x) => /delete|cancel|remove|keep/i.test(x)));
  },
  throwAway: async (k, ctx, say) => {
    await ctx.press(/^(Record|Voice|Add a voice|Memo|Microphone|Speak)/i); await sleep(2500); await k.esc(); await sleep(500); say(await sheet(k)); say(await ctx.controls()); say('focus', await ctx.focus()); await ctx.press(/^(Discard|Yes|Throw)/i, { wait: 3000 }).catch((e) => say(e.message.slice(0, 80))); await sleep(900); say(await sheet(k)); say('focus', await ctx.focus()); say('toast', await k.toasts());
  },
  refused: async (k, ctx, say) => {
    await k.ev(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')); }); await ctx.press(/^(Record|Voice|Add a voice|Memo|Microphone|Speak)/i); await sleep(1500); say(await sheet(k)); say(await ctx.controls()); say('focus', await ctx.focus()); await k.esc(2); say('focus', await ctx.focus());
  },
};
for (const w of (process.argv[2] || Object.keys(W).join(',')).split(',')) await both('record: ' + w, async (ctx, say) => { const k = kit(ctx, say); await openWith(ctx, 'library', at({ screen: 'journal-editor' })); await sleep(1200); await W[w](k, ctx, say); }, { max: 12, start: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });
process.exit(0);
