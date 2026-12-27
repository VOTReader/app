// random work in the editor; Undo to the bottom must give the entry as it was opened, Redo to the top as it was left; the disk and a new start the same. usage: r1.cjs seed... ; env E V N
const k = require('./kit.cjs'), sd = require('./seed.cjs'), A = require('./acts.cjs'), fs = require('fs');
const E = process.env.E || 'chromium', V = process.env.V || 'new', N = +(process.env.N || 28);
(async () => { for (const seed of process.argv.slice(2).map(Number)) {
  let r = seed * 7919 + 13; const rnd = (n) => { r = (r * 1103515245 + 12345) % 2147483648; return Math.floor(r / 2147483648 * n); };
  const dir = k.tmp('r1'), s = await k.open({ engine: E, version: V, dir }); const p = s.page; const log = [];
  try {
    await A.seed(s, { 'vot-journal': { list: [sd.entry('j_seed_1', 'Seeded', ['Alpha one two three.', 'Beta four five six.', 'Gamma seven eight.', 'Delta nine ten.'])] } }); await A.toEditor(p, 'Seeded');
    const page = () => p.evaluate(() => JSON.stringify([...document.querySelectorAll('.jrn-block, [data-block-id]')].length ? [...document.querySelectorAll('textarea.jrn-block-textarea, .jrn-block-card, .jrn-editor-card')].map((e) => e.value !== undefined ? e.value : '<' + (e.innerText || '').replace(/\s+/g, ' ').slice(0, 30) + '>') : [...document.querySelectorAll('textarea.jrn-block-textarea')].map((e) => e.value)));
    const n = async () => (await A.vals(p)).length; const start = await page();
    const caret = (i, f) => A.area(p, i).evaluate((t, f) => { t.focus(); const at = Math.round(t.value.length * f); t.setSelectionRange(at, at); t.dispatchEvent(new Event('select', { bubbles: true })); }, f);
    for (let i = 0; i < N; i++) {
      const c = await n(); const at = rnd(Math.max(1, c)); const op = rnd(9); if (!c) { log.push('none'); break; }
      if (op === 0) { await caret(at, 1); await p.keyboard.type(' w' + i, { delay: 5 }); log.push('type ' + at); }
      else if (op === 1) { await caret(at, 0.5); await p.keyboard.type('m' + i, { delay: 5 }); log.push('mid ' + at); }
      else if (op === 2) { await caret(at, 0.5); await p.keyboard.press('Enter'); log.push('split ' + at); }
      else if (op === 3) { await caret(at, 0); await p.keyboard.press('Backspace'); log.push('join ' + at); }
      else if (op === 4) { await A.area(p, at).evaluate((t) => { t.focus(); t.setSelectionRange(0, Math.min(5, t.value.length)); t.dispatchEvent(new Event('select', { bubbles: true })); }); await k.sleep(60); await k.press(p, rnd(2) ? /^Bold/ : /^Italic/, { optional: true, ms: 500, quiet: true }); log.push('mark ' + at); }
      else if (op === 5) { await caret(at, 1); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.type('new' + i, { delay: 5 }); log.push('enter2 ' + at); }
      else if (op === 6) { await caret(at, 1); await k.press(p, 'Insert', { exact: true, optional: true, ms: 800, quiet: true }); await k.sleep(250); await k.press(p, rnd(2) ? /^Divider/ : /^Paragraph$/, { optional: true, ms: 800, quiet: true }); await k.sleep(250); log.push('insert ' + at); }
      else if (op === 7) { await caret(at, 1); for (let j = 0; j < 4; j++) await p.keyboard.press('Backspace'); log.push('rub ' + at); }
      else { await caret(at, 1); await p.evaluate((t) => document.execCommand('insertText', false, t), ' pasted\n\nin ' + i); log.push('paste ' + at); }
      await k.sleep(rnd(3) ? 40 : 700);
    }
    await k.sleep(300); const end = await page(); await k.sleep(2300); const disk = async () => { const j = await p.evaluate(() => window.IDBAdapter.get('vot-journal', 'v')); return JSON.stringify(j.list.filter((e) => e.id === 'j_seed_1').map((e) => e.blocks.filter((b) => b.type === 'p').map((b) => b.text))); };
    const texts = async () => JSON.stringify([await A.vals(p)]); const d1 = await disk(), t1 = await texts();
    const enabled = (name) => p.evaluate((name) => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') || x.textContent.trim()) === name && x.offsetParent); return !!b && !b.disabled && b.getAttribute('aria-disabled') !== 'true'; }, name);
    let u = 0; while (await enabled('Undo') && u < 200) { await k.press(p, 'Undo', { exact: true, quiet: true, after: 0, js: true }); await k.sleep(35); u++; } await k.sleep(200); const bottom = await page();
    let q = 0; while (await enabled('Redo') && q < 200) { await k.press(p, 'Redo', { exact: true, quiet: true, after: 0, js: true }); await k.sleep(35); q++; } await k.sleep(200); const top = await page();
    await k.sleep(2300); const d2 = await disk(); await p.reload(); await k.up(p); await k.sleep(1500); const d3 = await disk();
    const ok = bottom === start && top === end && d1 === t1 && d2 === t1 && d3 === t1;
    k.log(E, V, 'seed', seed, ok ? 'RIGHT' : 'WRONG', 'undos', u, 'redos', q); if (!ok) { k.log('  ops', log.join(', ')); if (bottom !== start) k.log('  bottom', bottom.slice(0, 500), '\n  start ', start.slice(0, 500)); if (top !== end) k.log('  top', top.slice(0, 700), '\n  end', end.slice(0, 700)); if (d1 !== t1) k.log('  disk1', d1.slice(0, 500), '\n  page1', t1.slice(0, 500)); if (d2 !== t1) k.log('  disk2', d2.slice(0, 500)); if (d3 !== t1) k.log('  disk3', d3.slice(0, 500)); }
  } catch (e) { k.log('FAILED seed', seed, e.message.slice(0, 300), log.join(', ')); }
  if (s.errors.length) k.log([...new Set(s.errors)].slice(0, 3)); await s.close(); fs.rmSync(dir, { recursive: true, force: true });
} })();
