// How far does the line being read move when the details come in, at many places of several topics?
import { reader, check, note, done, sleep, holdMeta, metaIn, lineAt, lineNow, open } from './kit.mjs';
const [engine = 'chromium', build = 'd', ...topics] = process.argv.slice(2);
for (const T of topics.length ? topics : ['regarding-pride', 'regarding-the-holy-days-of-god', 'regarding-spiritual-gifts', 'the-name-of-the-lord', 'answers-main-page']) {
  const all = [];
  for (const f of (process.env.AT || '0.05,0.2,0.37,0.5,0.68,0.85,0.97').split(',').map(Number)) {
    const r = await reader({ engine, build }); const m = await holdMeta(r);
    await open(r, T, 1, 500);
    const H = await r.page.evaluate(() => { const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); return c.scrollHeight - c.clientHeight; });
    await r.scroll(Math.round(H * f)); await sleep(250);
    const L = await lineAt(r, 130); const t0 = await r.top();
    m.let(); await metaIn(r); await sleep(350);
    const N = L && await lineNow(r, L); all.push([f, L && L.key.split(':').pop(), L && L.y, N && (N.missing ? 'gone' : N.y - L.y), t0, await r.top()]);
    await r.close();
  }
  note(engine, build, T, '[share, paragraph, y, moved by, top before, after]', all);
}
await done();
