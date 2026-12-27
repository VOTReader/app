const k = require('./kit.cjs');
(async () => {
  const s = await k.open({ engine: 'webkit' });
  const p = s.page;
  await k.go(s);
  await k.press(p, 'Yours'); await k.shot(p, 'j1b-a'); await k.press(p, /^Journal/); await k.shot(p, 'j1b-b'); await k.press(p, 'Write your first entry'); await k.sleep(700);
  await k.shot(p, 'j1b-c'); k.log((await k.names(p)).join(' | '));
  k.log(await p.evaluate(() => [...document.querySelectorAll('input,textarea,[contenteditable]')].map((e) => e.tagName + '.' + e.className + ' focus=' + (e === document.activeElement))));
  await p.keyboard.type('Hello there, this is my first line.', { delay: 20 });
  await k.sleep(2600);
  k.log(JSON.stringify(await k.disk(p, 'vot-journal')).slice(0, 600)); await k.shot(p, 'j1b-d');
  k.log(s.errors);
  await s.close();
})().catch((e) => { console.error(e); process.exit(1); });
