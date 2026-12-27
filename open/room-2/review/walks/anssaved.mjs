// Saved answers: a highlight, one with a note, one with a note that was being typed when the app was killed: removed there, and Undo
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const S = ['AnnotationStore', 'NoteStore'];
const topicTab = (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, screen: 'answers-entry', letterId: 'there-is-no-other', scrollPositions: {}, title: 'There Is No Other' }]; st.activeTabIdx = 0; };
const mine = (k) => k.ev(() => { const a = window.AnnotationStore.all ? window.AnnotationStore.all() : window.AnnotationStore.get(); return JSON.stringify(Object.entries(a).filter(([q]) => /^wtlb:there|there-is-no-other/.test(q)).map(([q, v]) => [q, v.map((m) => ({ ...m, id: 0, groupId: 0, created: 0, updated: 0 }))])); });
const draft = (k) => k.ev(() => { try { const d = JSON.parse(localStorage.getItem('vot-note-draft')); return JSON.stringify(Object.values(d.drafts).map((x) => x.body)); } catch (e) { return 'none ' + e.message; } });
const saved = async (k, ctx) => { await k.tab('Read'); await ctx.press(/Answers Only God/); await sleep(1500); await ctx.press(/saved/i); await sleep(1200); };
const topic = async (k, ctx) => { await k.tab('Read'); await ctx.press(/Answers Only God/); await sleep(1500); await ctx.press(/saved/i); await sleep(1200); };
void topic;
const W = {
  plain: async (k, ctx, say) => {
    say('words', await k.select(1, 0, 50)); await sleep(700); await ctx.press(/^yellow/i); await sleep(600); await k.esc(1); say(await mine(k));
    await saved(k, ctx); await ctx.snap('saved'); await ctx.press(/^Highlight options/); await sleep(500); await ctx.snap('options'); say('focus', await ctx.focus()); await ctx.press(/^Remove$/); await sleep(500); await ctx.snap('asked'); say('focus', await ctx.focus());
    await ctx.press(/^Remove$/); await sleep(500); say('toast', await k.toasts()); say(await mine(k)); say('focus', await ctx.focus()); await ctx.snap('removed'); say('undo', await k.undo()); say('toast', await k.toasts()); say(await mine(k)); await ctx.snap('back'); say('focus', await ctx.focus());
    await ctx.press(/^Highlight options/); await sleep(500); await ctx.press(/^Copy/); await sleep(500); say('toast', await k.toasts()); await ctx.press(/^Highlight options/); await sleep(500); await ctx.press(/^Open/); await sleep(1500); await ctx.snap('opened');
  },
  noted: async (k, ctx, say) => {
    say('words', await k.select(1, 0, 50)); await sleep(700); await ctx.press(/^Note$/); await sleep(800); await ctx.page.keyboard.type('Words of mine.'); await sleep(300); await ctx.press(/^Save/); await sleep(800); await k.esc(1); say(await mine(k));
    await saved(k, ctx); await ctx.snap('saved'); await ctx.press(/^Highlight options/); await sleep(500); await ctx.press(/^Remove$/); await sleep(500); await ctx.snap('asked'); await ctx.press(/^Remove$/); await sleep(500); say('toast', await k.toasts()); await ctx.snap('removed'); say('undo', await k.undo()); say(await mine(k)); say(await k.stores('NoteStore')); await ctx.snap('back');
  },
  draft: async (k, ctx, say, full) => {
    say('words', await k.select(1, 0, 50)); await sleep(700); await ctx.press(/^yellow/i); await sleep(600); await k.ev(() => getSelection().removeAllRanges()); await sleep(1800); say(await k.screen(), await mine(k));
    const m = 'mark[data-group-id]'; const noteOf = () => k.ev(() => { const m = [...document.querySelectorAll('mark[data-group-id]')].find((x) => x.getClientRects().length); const n = m && window.NoteStore.get(m.dataset.groupId); return m ? (n ? 'a record, body ' + JSON.stringify(n.body) : 'no record') : 'no mark'; });
    if (full) await k.ev(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { if (this.name === 'vot-notes') throw new DOMException('no room', 'QuotaExceededError'); return put.apply(this, a); }; });
    say('tap', await k.tap(m, 0)); await sleep(500); await ctx.press(/^Add note/); await sleep(900); await ctx.page.keyboard.type('Words I had not saved yet', { delay: 30 }); await sleep(1500); say('draft while typing', await draft(k), await noteOf());
    await ctx.go(); await sleep(3500); say('after the app was closed: draft', await draft(k), await noteOf());
    await saved(k, ctx); await ctx.snap('saved'); await ctx.press(/^Highlight options/); await sleep(500); await ctx.press(/^Remove$/); await sleep(500); await ctx.press(/^Remove$/); await sleep(500); say('toast', await k.toasts()); say('draft after Remove', await draft(k)); say('undo', await k.undo()); say(await mine(k)); say('draft after Undo', await draft(k));
    await ctx.press(/^Highlight options/); await sleep(500); await ctx.press(/^Open in the answer/); await sleep(2500); say(await noteOf()); say('tap', await k.tap(m, 0)); await sleep(700); say((await ctx.controls()).filter((x) => /note|edit/i.test(x))); await ctx.press(/^(Add note|Write a note|Edit)$/, { wait: 1500 }).catch(async (e) => say(e.message.slice(0, 300), await k.screen())); await sleep(1200); say('in the editor', await k.ev(() => [...document.querySelectorAll('textarea')].map((t) => t.value).join('|'))); say(await k.ev(() => { const d = document.querySelector('[role=dialog]'); return d ? d.innerText.replace(/\s+/g, ' ').slice(0, 400) : 'no sheet'; })); await ctx.snap('note opened again');
  },
  norecord: (k, ctx, say) => W.draft(k, ctx, say, true),
};
for (const w of (process.argv[2] || Object.keys(W).join(',')).split(',')) await both('saved answers: ' + w, async (ctx, say) => { const k = kit(ctx, say); await openWith(ctx, 'library', topicTab); await sleep(1500); await W[w](k, ctx, say); }, { max: 10, lines: 10 });
