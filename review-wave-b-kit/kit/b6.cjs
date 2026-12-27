// wrong files: what the app says when something else is picked. env E, V
const k = require('./kit.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const F = path.resolve('../files'), W = F + '/wrong'; fs.mkdirSync(W, { recursive: true });
const zip = Buffer.from('PK\x03\x04' + 'x'.repeat(400), 'latin1'), votbak = fs.readFileSync(F + '/old-anna.votbak');
const files = {
  'photo.jpg': fs.readFileSync(path.resolve('../shots/b1-hub-anna.png')), 'empty.votbak': Buffer.alloc(0), 'empty.txt': Buffer.alloc(0), 'notes.txt': 'My VOTReader notes\n\nJohn 3:16 loved', 'letter.docx': zip,
  'other.json': JSON.stringify({ hello: 1 }), 'list.json': '[1,2,3]', 'cut-half.votbak': votbak.subarray(0, votbak.length >> 1), 'cut-head.votbak': votbak.subarray(0, 60), 'cut-end.votbak': votbak.subarray(0, votbak.length - 30),
  'zeros.votbak': Buffer.alloc(5000), 'zeros.txt': Buffer.alloc(5000), 'renamed.txt': votbak, 'flipped.votbak': (() => { const b = Buffer.from(votbak); b[300] ^= 0x01; return b; })(), 'page.html': '<!doctype html><title>x</title>', 'quoted.txt': '"just a string"', 'number.txt': '12',
};
for (const [n, d] of Object.entries(files)) fs.writeFileSync(W + '/' + n, d);
(async () => {
  const s = await k.open({ engine: process.env.E, version: process.env.V || 'new' }); const p = s.page; await k.go(s); await A.yourData(p);
  for (const row of [/^Restore from a backup/, /^Check a backup file/]) for (const n of Object.keys(files)) {
    await p.evaluate(() => { window.showOpenFilePicker = undefined; document.querySelectorAll('.vot-toast').forEach((e) => e.remove()); });
    const fc = p.waitForEvent('filechooser', { timeout: 6000 }); await k.press(p, row, { after: 0, quiet: true }); await (await fc).setFiles(W + '/' + n);
    const got = await p.waitForFunction(() => { const t = [...document.querySelectorAll('.vot-toast')].map((e) => e.innerText.trim()).filter((x) => x && !/^(Reading|Checking|Preparing)/.test(x)).join(' || '); const d = [...document.querySelectorAll('[role=dialog]')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.innerText.trim().replace(/\n+/g, ' / ').slice(0, 200)).join(' ## '); const c = document.querySelector('.ws3-verify, .verify-report, [class*=verify]'); return (d && 'SHEET ' + d) || (t && 'TOAST ' + t) || (c && c.innerText.trim() && 'CARD ' + c.innerText.trim().replace(/\n+/g, ' / ').slice(0, 260)) || ''; }, null, { timeout: 6000 }).then((h) => h.jsonValue()).catch(() => '(NOTHING SAID)');
    k.log(String(row).slice(2, 9), n.padEnd(16), got); await k.sleep(250);
    const t2 = await p.evaluate(() => [...document.querySelectorAll('.vot-toast')].map((e) => e.innerText.trim()).join(' || ')); if (/^SHEET/.test(got) && t2) k.log('        also said:', t2);
    if (await k.press(p, /^(Cancel|Close|Done|OK)$/, { optional: true, ms: 400, quiet: true })) await k.sleep(250);
  }
  if (s.errors.length) k.log('errors', [...new Set(s.errors)].slice(0, 6)); await s.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
