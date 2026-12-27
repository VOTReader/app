// where the keyboard is after a link of each kind opened the app
import { reader } from '../lib.mjs';
const [, , engine = 'webkit', build = 'd'] = process.argv;
for (const q of ['?p=bible:john:3:16', '?p=letter:the-wide-path:1', '?p=wtlb:regarding-pride:3', '?p=study:matthew-16:18', '?plan=psalms:60', '?p=bible:john:3:16&web=verse', '?p=bible:john:3:16&web=verses:3', '?p=bible:john:3&web=chapter']) {
  const r = await reader({ engine, build, w: 1280, h: 800 });
  await r.page.addInitScript(() => { window.__f = []; const F = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (o) { F.call(this, o); window.__f.push(this.tagName + '.' + String(this.className).slice(0, 24) + (this.closest('[inert]') ? ' INERT' : '') + (document.activeElement === this ? ' took' : ' no')); }; });
  await r.go(q, 3500);
  console.log(build, engine, q.padEnd(34), await r.page.evaluate(() => { const a = document.activeElement; return a.tagName + '.' + String(a.className).slice(0, 30) + ' | calls: ' + window.__f.join(', '); }));
  await r.close();
}
process.exit(0);
