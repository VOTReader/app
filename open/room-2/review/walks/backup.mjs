// export the library, read the file; import it, a newer build's, a broken one; both copies must write and read the same
import { both, boot, sleep, clean } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { writeFileSync } from 'node:fs';
const S = ['AnnotationStore', 'NoteStore', 'NotebookStore', 'BookmarkStore', 'LinkStore', 'JournalStore', 'JournalNotebookStore', 'HistoryStore', 'AudioLibraryStore', 'ReadingPlanStore'];
const grab = () => { window.__files = []; const of = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__files.push(b); return of(b); }; HTMLAnchorElement.prototype.click = new Proxy(HTMLAnchorElement.prototype.click, { apply(t, self, a) { if (self.download) { window.__named = self.download; return undefined; } return Reflect.apply(t, self, a); } }); delete window.showSaveFilePicker; };
const dataPage = async (k, ctx) => { await k.tab('Read'); await ctx.press(/^Quick settings/); await ctx.press(/^Settings$/); await sleep(500); await ctx.press(/^Your Data/i); await sleep(1500); };
const pageText = (ctx) => ctx.page.evaluate(() => { const s = [...document.querySelectorAll('.screen-layout')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).pop(); return (s || document.body).innerText.replace(/\s+/g, ' '); });
await both('export', async (ctx, say) => {
  const k = kit(ctx, say);
  await openWith(ctx);
  await dataPage(k, ctx); say(await pageText(ctx)); await ctx.snap('your data');
  say('controls', await ctx.controls());
  await ctx.press(/^(Export|Back up now)/i); await sleep(4000); await ctx.snap('after export'); say('toast', await k.toasts());
  const file = await k.ev(async () => { const b = window.__files.filter((x) => x.size > 500).pop(); if (!b) return null; const buf = new Uint8Array(await b.arrayBuffer()); let s = ''; for (const x of buf) s += String.fromCharCode(x); return { name: window.__named, type: b.type, b64: btoa(s) }; });
  say('file', file && [file.name, file.type, file.b64.length]);
  if (file) writeFileSync(new URL('../fx/export-' + (ctx.copy === 'wt-base' ? 'wt-base' : 'wt-lane') + '.vot', import.meta.url), Buffer.from(file.b64, 'base64'));
}, { start: { before: [grab] } });
