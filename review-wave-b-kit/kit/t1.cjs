const k = require('./kit.cjs');
(async () => {
  const s = await k.open({ engine: process.argv[2] || 'chromium' });
  const p = s.page;
  let t = Date.now();
  await k.go(s); k.log('boot', Date.now() - t);
  await k.shot(p, 't1-home'); k.log((await k.names(p)).join(' | '));
  await k.press(p, 'Yours'); await k.shot(p, 't1-yours'); k.log((await k.names(p)).join(' | '));
  await k.press(p, /Journal/); await k.sleep(500); await k.shot(p, 't1-journal'); k.log((await k.names(p)).join(' | '));
  k.log(s.errors);
  await s.close();
})().catch((e) => { console.error(e); process.exit(1); });
