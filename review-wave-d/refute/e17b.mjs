import { reader, check, note, done, sleep, at, search, room, back } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', how = 'read', nth = '1'] = process.argv;
for (const q of ['narrow is the way few find', 'pride goes before a fall']) {
  const r = await reader({ engine, build });
  await r.go('', 900);
  note((await search(r, q)).slice(0, 4));
  await r.tapEl('.srch-card', { nth: +nth, soft: true, after: 3200 });
  note('landed', await at(r));
  if (how === 'read') { for (let i = 0; i < 3; i++) { await r.scroll((await r.top()) + 220); await sleep(260); } await sleep(1300); }
  const a = await at(r); note('left  ', a); await r.shot('e17b-left');
  note('room', await room(r, 'Settings'));
  await back(r);
  const b = await at(r); note('back  ', b); await r.shot('e17b-back');
  await r.close();
}
await done();
