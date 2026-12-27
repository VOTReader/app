const k = require('./kit.cjs');
(async () => {
  const s = await k.open({ engine: process.argv[2] || 'chromium' });
  const p = s.page;
  await k.go(s);
  await k.press(p, 'Yours'); await k.press(p, /^Journal/); await k.press(p, 'Write your first entry');
  await k.sleep(500);
  await k.shot(p, 't2-new'); k.log((await k.names(p)).join(' | '));
  k.log(await p.evaluate(() => [...document.querySelectorAll('input,textarea,[contenteditable]')].map((e) => e.tagName + '.' + e.className + ' ' + (e.placeholder || '') + ' focus=' + (e === document.activeElement))));
  await p.keyboard.type('Hello there, this is my first line.', { delay: 20 });
  await k.sleep(300); k.log(await p.evaluate(() => localStorage.getItem('vot-journal-draft')));
  await k.sleep(2500); k.log(await p.evaluate(() => localStorage.getItem('vot-journal-draft')));
  k.log(JSON.stringify(await k.disk(p, 'vot-journal')).slice(0, 600));
  await k.shot(p, 't2-typed'); k.log((await k.names(p)).join(' | '));
  k.log(p.url(), s.errors);
  await s.close();
})().catch((e) => { console.error(e); process.exit(1); });
