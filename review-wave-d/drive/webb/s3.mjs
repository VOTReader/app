// a path sent with the version's name asked for: whose words, whose name
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, cardUp, share, row } from './kit.mjs';
const [, , engine = 'chromium', builds = 'd,main', cases = 'orig,rnkjv,rkjv,web,kjv!'] = process.argv;
for (const build of builds.split(',')) for (const cs of cases.split(',')) {
  const tr = cs.replace('!', ''), cut = cs.endsWith('!');
  const r = await reader({ engine, build, settings: { translation: tr, shareScripture: 'translation' } });
  if (cut) await r.page.route('**/bible-' + tr + '.js*', (x) => x.abort());
  await fromHome(r);
  for (const q of ['John 3:16', 'John 3:35-4:2', 'Romans 16:25-26', 'Matthew 1:22-23']) await goTo(r, q, { after: 700 });
  await cardUp(r);
  await r.press(/^Your path, /, { within: '.sw-panel', after: 600 });
  await r.page.evaluate(() => { window.__shared = []; });
  await r.press('Share this path', { within: '.sw-panel', after: 400 });
  const t = await r.page.evaluate(() => window.__shared.map((s) => s.text || JSON.stringify(s)).join('\n----\n'));
  note(build, cs, '\n' + t.split('\n\n').map((p) => { const [h, ...x] = p.split('\n'); return '        ' + h + '  |  ' + x.join(' ').slice(0, 150); }).join('\n'));
  if (r.errors.length) note('errors', r.errors.slice(0, 3));
  await r.close();
}
await done();
