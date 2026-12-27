// share each kind of place in one engine, open the address in a fresh reader of the other
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, cardUp, share, urlOf, local, openWeb, webUp } from './kit.mjs';
const [, , A = 'chromium', B = 'webkit', build = 'd', tr = ''] = process.argv;
const settings = tr ? { translation: tr } : {};
const a = await reader({ engine: A, build, settings });
await fromHome(a);
const sent = [];
for (const q of ['John 3:16', 'John 3:16-18', 'John 3:35-4:2', 'Psalm 23:1-6', 'Psalm 23', 'Matthew 1:22-23', 'Jude 1:24-25', 'Obadiah 5']) {
  await goTo(a, q); await cardUp(a, 200);
  const c = await card(a); const s = await share(a);
  note(q.padEnd(16), '→ card', c.title, '| row', s.name, '| sent', JSON.stringify(s.sent));
  check(s.name === c.title && s.sent && s.sent[0] && s.sent[0].startsWith(c.title + ' · The Scripture Web\n'), 'named as its card', c.title);
  sent.push([c.title, urlOf(s), c.v]);
}
note('errors', a.errors); await a.close();
for (const [title, u, v] of sent.slice(0, 5)) {
  const b = await reader({ engine: B, build });
  await openWeb(b, local(u)); const c = await card(b);
  check(c.title === title && c.v === v, `${title} opens in ${B}`, { title: c.title, v: c.v, href: c.href });
  await b.close();
}
await done();
