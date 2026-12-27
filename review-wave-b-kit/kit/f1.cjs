// B and I on the same words, in the editor, then Done: what the page shows. env E V
const k = require('./kit.cjs'), sd = require('./seed.cjs'), A = require('./acts.cjs');
(async () => {
  const E = process.env.E, V = process.env.V || 'new'; const s = await k.open({ engine: E, version: V, dir: E === 'webkit' ? k.tmp('f1') : undefined }); const p = s.page;
  await A.seed(s, { 'vot-journal': { list: [sd.entry('j_seed_1', 'Seeded', ['one two three four', 'first line\nsecond line', 'alpha beta gamma'])] } }); await A.toEditor(p, 'Seeded');
  const sel = async (i, w) => { await A.area(p, i).focus(); await A.area(p, i).evaluate((t, w) => { const a = t.value.indexOf(w); t.setSelectionRange(a, a + w.length); t.dispatchEvent(new Event('select', { bubbles: true })); document.dispatchEvent(new Event('selectionchange')); }, w); await k.sleep(300); };
  const st = (i) => A.area(p, i).evaluate((t) => JSON.stringify(t.value) + ' selected ' + JSON.stringify(t.value.slice(t.selectionStart, t.selectionEnd)));
  await sel(0, 'two three'); k.log('bar:', (await k.names(p)).filter((n) => !/Paragraph|Entry|Date/.test(n)).join(' | ')); if (process.env.SHOT) await k.shot(p, 'f1-' + V + '-' + (E || 'chromium'));
  const hit = async (n, i) => { await k.press(p, new RegExp('^' + n), { quiet: true }); await k.sleep(250); k.log('  ' + n, '->', await st(i)); };
  for (const b of ['Bold', 'Italic', 'Bold', 'Italic', 'Italic', 'Bold']) await hit(b, 0);
  await sel(1, 'line\nsecond'); for (const b of ['Italic', 'Bold', 'Bold', 'Italic']) await hit(b, 1);
  await sel(2, 'beta'); for (const b of ['Italic', 'Bold', 'Italic', 'Bold']) await hit(b, 2);
  await k.press(p, 'Done', { exact: true }); await k.sleep(700); k.log('PAGE', (await k.text(p)).replace(/\n+/g, ' / ').slice(0, 300)); await s.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
