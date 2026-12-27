// voice note: what is left after a kill / reload / cancel / discard / delete+undo. cases: kill reload cancel discard del delundo
const k = require('./kit.cjs'), sd = require('./seed.cjs'), A = require('./acts.cjs'), fs = require('fs');
const V = process.env.V || 'new', cases = process.argv.slice(2);
(async () => { for (const c of cases) {
  const dir = k.tmp('v2'); const o = { version: V, engine: 'chromium', dir }; let s = await k.open(o); let p = s.page; const out = (...a) => k.log(c + ':', ...a);
  try {
  await A.seed(s, { 'vot-journal': { list: [sd.entry('j_seed_1', 'Seeded', ['Alpha one.', 'Beta two.'])] } });
  await A.toEditor(p, 'Seeded'); await A.end(p, 0); await p.keyboard.type(' before it', { delay: 20 });
  await k.press(p, 'Voice', { exact: true }); await k.sleep(4500);
  const blocks = async () => JSON.stringify((((await k.disk(p, 'vot-journal')) || {}).list || []).map((e) => e.blocks.map((b) => b.text || '<' + b.type + ' ' + (b.duration || '') + '>')));
  const D = '[role=dialog]';
  if (c === 'kill' || c === 'reload') {
    out('while recording, media', JSON.stringify(await k.media(p)));
    if (c === 'kill') { k.kill(dir); await k.sleep(700); await s.close(); s = await k.open(o); p = s.page; await k.go(s); } else { await p.reload(); await k.up(p); }
    await k.sleep(1800); out('next start shows', (await k.names(p)).slice(0, 14).join(' | '), '\n     text', (await k.text(p)).replace(/\s+/g, ' ').slice(0, 260)); await k.shot(p, 'v2-' + V + '-' + c + '-a');
    if (c === 'kill') { await k.press(p, 'Yours', { optional: true, ms: 1500 }); await k.press(p, /^Journal/, { optional: true, ms: 1500 }); await k.sleep(700); out('hub', (await k.names(p)).join(' | ').slice(0, 300), '\n     text', (await k.text(p)).replace(/\s+/g, ' ').slice(0, 260)); await k.shot(p, 'v2-' + V + '-' + c + '-b'); await A.toEditor(p, 'Seeded').catch((e) => out(e.message.slice(0, 200))); await k.sleep(900); out('editor', (await k.names(p)).join(' | ').slice(0, 300), '\n     text', (await k.text(p)).replace(/\s+/g, ' ').slice(0, 260)); await k.shot(p, 'v2-' + V + '-' + c + '-c'); }
  } else if (c === 'cancel') { await k.press(p, 'Cancel', { within: D }); await k.sleep(500); out('asks?', (await k.text(p, D) || 'no').replace(/\s+/g, ' ').slice(0, 200)); await k.press(p, /^(Discard|Throw|Yes|Cancel recording)/, { within: D, optional: true, ms: 1200 }); await k.sleep(600);
  } else { await k.press(p, 'Finish', { within: D }); await k.sleep(900);
    if (c === 'discard') { await k.press(p, 'Discard', { within: D }); await k.sleep(500); out('asks?', (await k.text(p, D) || 'no').replace(/\s+/g, ' ').slice(0, 200)); await k.press(p, /^(Discard|Throw|Yes)/, { within: D, optional: true, ms: 1200 }); await k.sleep(600); }
    else { await k.press(p, 'Save', { within: D }); await k.sleep(700); out('saved', await blocks()); await k.press(p, 'Delete', { exact: true }); await k.press(p, 'Yes, delete'); await k.sleep(300); out('deleted', await blocks(), (await k.text(p)).replace(/\s+/g, ' ').slice(0, 120)); if (c === 'delundo') { await k.press(p, 'Undo', { exact: true, optional: true, ms: 1500 }); await k.sleep(2200); } else await k.sleep(2200); await k.press(p, 'Done', { exact: true }); await k.sleep(600); }
  }
  out('media', JSON.stringify(await k.media(p)), '| blocks', await blocks());
  await p.reload(); await k.up(p); await k.sleep(2500); out('after another start: media', JSON.stringify(await k.media(p)), '| blocks', await blocks());
  if (s.errors.length) out([...new Set(s.errors)].slice(0, 5));
  } catch (e) { out('FAILED', e.message.slice(0, 500)); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
} })();
