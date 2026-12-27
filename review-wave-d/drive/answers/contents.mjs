import { reader, check, note, done, sleep, open, settle, toAnswers } from './kit.mjs';
for (const build of ['d', 'main']) {
  const r = await reader({ engine: 'chromium', build }); await r.go('', 1500); await toAnswers(r); note(r.name, await r.where(), (await r.names()).slice(0, 24));
  await r.press(/^Answers Only God Can Give.*|Main page|Introduction/, { soft: true, after: 1200, nth: 0 }).catch(() => {}); note(await r.where(), await r.top());
  const n = await r.page.locator('.ans-topic [data-ans=contents]').count(); note('contents doors', n);
  if (n) { const y0 = await r.top(); await r.tapEl('.ans-topic [data-ans=contents]', { into: 'center', after: 1500 }); note('after', await r.where(), await r.top()); await r.page.goBack(); await sleep(1500); note('back', await r.where(), await r.top(), 'was', y0); }
  await r.close();
}
await done();
