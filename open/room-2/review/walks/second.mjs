// two tabs of the browser on one library: what one writes the other shows; a restore, an erase and the other tab; a photo deleted
import { both, sleep } from '../h2.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { sayStored } from '../stored.mjs';
const S = ['AnnotationStore', 'NoteStore', 'NotebookStore', 'BookmarkStore', 'LinkStore'];
const F = '/tmp/claude-0/s/624242455109/scratchpad/wt-lane/tools/fixtures/backups/';
const W = {
  marks: async (a, b, ka, kb, say) => {
    await ka.letter(/^Volume Two/, /The Seventh Day/); await kb.tab('Yours'); await b.press(/^Notes/); await sleep(600); await b.snap('B notes');
    await a.page.bringToFront(); say('words', await ka.select(3, 0, 40)); await sleep(600); await a.press(/^green/i); await sleep(500); await ka.esc(1); say('A', await ka.stores(...S)); await sleep(1500);
    await b.page.bringToFront(); await sleep(1200); say('B', await kb.stores(...S)); await b.snap('B after A marked'); say('B toast', await kb.toasts());
    // the same note changed in both
    await kb.tab('Yours'); await b.press(/^Bookmarks/); await sleep(700); await b.snap('B bookmarks'); await a.page.bringToFront(); await ka.tab('Yours'); await a.press(/^Bookmarks/); await sleep(700); await a.snap('A bookmarks');
    await sayStored(a, say, 'both');
  },
  restore: async (a, b, ka, kb, say) => {
    await kb.letter(/^Volume Two/, /The Seventh Day/); say('B words', await kb.select(3, 0, 40)); await sleep(500);
    await a.page.bringToFront(); await ka.tab('Read'); await a.press(/^Quick settings/); await a.press(/^Settings/); await sleep(700); await a.press(/^Your Data/i); await sleep(1200);
    const [ch] = await Promise.all([a.page.waitForFileChooser({ timeout: 10000 }), a.press(/^Restore from a backup/)]); await ch.accept([F + 'v3-97bda7084-songs.votbak']); await sleep(2500); await a.press(/^Replace$/); await sleep(600); await a.press(/^Replace what is here$/, { after: 200 });
    await a.page.waitForFunction(() => document.querySelector('#merge-result-sheet'), { timeout: 40000 }).catch(() => say('no result sheet')); await sleep(1500); await a.snap('A restored');
    await b.page.bringToFront(); await sleep(2500); await b.snap('B after A restored'); say('B toast', await kb.toasts()); say('B', await kb.stores(...S)); say('B controls', await b.controls());
    await sayStored(a, say, 'restored');
    // what B does now
    await kb.tab('Read').catch((e) => say(e.message)); await sleep(500); await b.snap('B goes on'); await sayStored(b, say, 'after B went on');
  },
  erase: async (a, b, ka, kb, say) => {
    await kb.tab('Yours'); await a.page.bringToFront(); await ka.tab('Read'); await a.press(/^Quick settings/); await a.press(/^Settings/); await sleep(700); await a.press(/^Your Data/i); await sleep(1200);
    const c = (await a.controls()).filter((x) => /erase|delete|clear/i.test(x)); say(c); await a.press(new RegExp('^' + c[c.length - 1].slice(0, 24).replace(/[^\w ]/g, '.'))); await sleep(900); await a.snap('A asks'); say('focus', await a.focus());
    const d = (await a.controls()).filter((x) => /erase|delete|clear/i.test(x)); say(d); await a.press(new RegExp('^' + d[d.length - 1].slice(0, 24).replace(/[^\w ]/g, '.'))); await sleep(900); const e = (await a.controls()).filter((x) => /erase|delete|clear/i.test(x)); say(e); if (e.length) { await a.press(new RegExp('^' + e[e.length - 1].slice(0, 24).replace(/[^\w ]/g, '.'))).catch(() => {}); }
    await sleep(5000); await a.snap('A erased'); say('A', await a.controls()); await b.page.bringToFront(); await sleep(2500); await b.snap('B after the erase'); say('B toast', await kb.toasts()); say('B', await b.controls()); await sayStored(b, say, 'erased');
  },
};
for (const w of (process.argv[2] || Object.keys(W).join(',')).split(',')) await both('second tab: ' + w, async (a, say) => {
  await openWith(a); const b = await a.second(); await b.go(); await b.wait(() => !!(window.StateStore && window.StateStore.getState() === 'loaded' && document.querySelector('#root button'))); await sleep(1200);
  await W[w](a, b, kit(a, say), kit(b, say), say);
}, { max: 10, lines: 10, start: { before: [() => { delete window.showOpenFilePicker; }] } });
