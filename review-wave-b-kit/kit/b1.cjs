// make a library with <version>, back it up through the page, keep the file. usage: b1.cjs <version> <who> <outfile>
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs');
(async () => {
  const [version, who, out, px] = process.argv.slice(2);
  const s = await k.open({ version }); const p = s.page; await k.go(s);
  await k.log(JSON.stringify(await L.make(p, who, { px: +px || 640, lineBookmark: version === 'old' ? 'letter:the-wide-path:4' : undefined })));
  // a plan through its own page
  await p.goto(s.base + '?plan=psalms:60'); await k.up(p); await k.sleep(800);
  await k.shot(p, 'b1-plan-' + who); k.log((await k.names(p)).join(' | ').slice(0, 500));
  await k.press(p, /^Start/, { optional: true, ms: 3000 }); await k.sleep(1000);
  await p.goto(s.base); await k.up(p);
  const lib = await L.all(p); k.log(L.brief(lib)); fs.writeFileSync(out + '.json', JSON.stringify(lib));
  // the entry as it looks
  await k.press(p, 'Yours'); await k.press(p, /^Journal/); await k.sleep(300); await k.shot(p, 'b1-hub-' + who);
  await p.evaluate(() => { window.showSaveFilePicker = undefined; delete window.showSaveFilePicker; });
  await k.press(p, 'Read', { exact: true }); await A.yourData(p);
  const dl = p.waitForEvent('download', { timeout: 30000 });
  await k.press(p, 'Back up now'); await k.sleep(300);
  const more = await k.names(p); if (more.some((n) => /^(Save|Download|Back up)/.test(n) && n !== 'Back up now')) k.log('asks:', more.join(' | ').slice(0, 400));
  const d = await dl; await d.saveAs(out); k.log('saved', d.suggestedFilename(), fs.statSync(out).size);
  if (s.errors.length) k.log(s.errors);
  await s.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
