// the notebooks of notes and of the journal: made, made twice under one name (other capitals, a space more), given another's name, given their own in capitals, taken away with Undo; from the list and from a note
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const at = (tab) => (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, ...tab }]; st.activeTabIdx = 0; };
const nbs = (k, s = 'NotebookStore') => k.ev((s) => JSON.stringify(window[s].list().map((n) => [n.name, n.color])), s);
const fill = async (k, ctx, v) => { await k.ev(() => { const e = [...document.querySelectorAll('[role=dialog] input[type=text], [role=dialog] input:not([type]), .lib-new-name, input')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).pop(); e.focus(); e.select(); }); await ctx.page.keyboard.press('Backspace'); await ctx.page.keyboard.type(v, { delay: 5 }); await sleep(200); };
const dlg = (k) => k.ev(() => { const d = [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].filter((x) => x.getClientRects().length).pop(); return d ? d.innerText.replace(/\s+/g, ' ').trim().slice(0, 400) : 'no sheet'; });
const W = {
  list: [at({ screen: 'notes-index' }), async (k, ctx, say) => {
    say(await nbs(k), await ctx.controls()); await ctx.press(/^Notebooks/, { wait: 1500 }).catch(() => {}); await sleep(500); await ctx.snap('notebooks');
    const make = async (name, color) => { await ctx.press(/^New notebook/); await sleep(400); await fill(k, ctx, name); if (color) await ctx.press(new RegExp('^' + color, 'i'), { sel: '[role=dialog] button,[role=dialog] [role=radio]', wait: 900 }).catch((e) => say(e.message.slice(0, 80))); await ctx.press(/^Create/); await sleep(600); say('made ' + name, await dlg(k), await nbs(k), await ctx.focus()); await ctx.snap('made ' + name + (color || '')); };
    await make('Faith', 'Blue'); await make('  fAITH ', 'Green'); await fill(k, ctx, 'Hope '); await ctx.snap('typed on'); await ctx.press(/^Create/, { wait: 900 }).catch(() => {}); await sleep(500); say(await dlg(k), await nbs(k));
    await ctx.press(/^Faith/); await sleep(700); await ctx.snap('in Faith'); say(await ctx.controls()); const ren = async (to) => { await ctx.press(/^(Notebook options|More|Options)/); await sleep(400); await ctx.press(/^Rename/); await sleep(400); await fill(k, ctx, to); await ctx.press(/^Save/, { wait: 900 }).catch((e) => say(e.message.slice(0, 60))); await sleep(500); say('renamed to ' + to, await dlg(k), await nbs(k)); await ctx.snap('renamed ' + to); if (await dlg(k) !== 'no sheet') await k.esc(); };
    await ren('hope'); await ren('FAITH'); await ren(' Faith and love '); await ctx.press(/^(Notebook options|More|Options)/); await sleep(400); await ctx.press(/^Delete/); await sleep(500); say(await dlg(k)); await ctx.snap('delete asked'); await ctx.press(/^(Delete|Yes, delete)/, { sel: '[role=dialog] button,[role=alertdialog] button,.confirm-strip button,[class*=confirm] button', wait: 1500 }).catch((e) => say(e.message.slice(0, 80))); await sleep(600); say(await nbs(k), await k.toasts()); await ctx.snap('deleted'); say('undo', await k.undo()); await sleep(400); say(await nbs(k)); await ctx.snap('back');
  }],
  note: [at({ screen: 'vot-letter', letterId: 'the-wide-path' }), async (k, ctx, say) => {
    await sleep(1200); await k.select(1, 0, 40); await sleep(700); await ctx.press(/^Note$/); await sleep(800); await ctx.page.keyboard.type('Kept in a book'); await ctx.press(/notebook/i); await sleep(600); say(await dlg(k)); await ctx.snap('picker'); say(await ctx.controls());
    const add = async (n) => { await fill(k, ctx, n); await ctx.press(/^(Create|Add)/); await sleep(500); say('new ' + n, await dlg(k), await nbs(k)); await ctx.snap('new ' + n); }; await add('Courage'); await add('courage '); await add('Patience'); await ctx.press(/^(Save|Done)/); await sleep(500); await ctx.snap('picked'); await ctx.press(/^Save/, { wait: 1200 }).catch(() => {}); await sleep(700); say(await k.stores('NoteStore')); say(await nbs(k));
  }],
  journal: [at({ screen: 'journal-home' }), async (k, ctx, say) => {
    say(await nbs(k, 'JournalNotebookStore')); await ctx.press(/^Notebooks/, { wait: 1500 }).catch(() => {}); await sleep(500); await ctx.snap('journal notebooks'); say(await ctx.controls());
    for (const n of ['Prayers', ' prayers', 'Dreams']) { await ctx.press(/^New notebook|^New journal notebook|^Add a notebook/, { wait: 1500 }).catch((e) => say(e.message.slice(0, 160))); await sleep(400); await fill(k, ctx, n).catch(() => {}); await ctx.press(/^(Create|Add|Save)/, { wait: 900 }).catch(() => {}); await sleep(500); say('made ' + n, await dlg(k), await nbs(k, 'JournalNotebookStore')); await ctx.snap('journal ' + n); await k.esc(); }
  }],
};
for (const w of (process.argv[2] || Object.keys(W).join(',')).split(',')) await both('notebooks: ' + w, async (ctx, say) => { const k = kit(ctx, say); await openWith(ctx, 'library', W[w][0]); await sleep(1200); await W[w][1](k, ctx, say); }, { max: 14, lines: 12 });
process.exit(0);
