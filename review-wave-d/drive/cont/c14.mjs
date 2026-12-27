// The Continue button: studies not loaded yet after a cold start; History off; the switch off again; keyboard and mouse at 1280.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, part, build = 'd'] = process.argv.slice(2);
const wide = part === 'wide';
const r = await reader({ engine, build, w: wide ? 1280 : 390, h: 800, mouse: wide, settings: { showReadingDot: true, ...(part === 'nohist' ? { historyEnabled: false } : null) } });
if (part === 'cold') {
  await r.go('?p=study:matthew-5:b1', 1500);
  await r.press('Home'); await r.press(/^Study Editions/, { after: 800 });
  note('studies', await r.names().then((n) => n.slice(0, 14)));
  await r.press(/Keep|Baptism|Sabbath|Lamb|Marriage|Purity|Tithe|Grace/, { after: 1200, soft: true });
  note('at', await r.where());
  const own = await r.press(/^Continue reading/, { within: '.top-nav', soft: true, after: 900 }); note('on the study’s own contents page the button says', own, 'and opens', (await r.where()).title);
  if (!/^Purity/.test((await r.where()).title)) { const b = await r.press(/^Back/, { after: 800 }); check(/^Purity/.test((await r.where()).title), 'Back returns to the study’s contents page', [b, (await r.where()).title]); }
  const inside = await r.press(/^Part One|^Chapter One|^1/, { soft: true, wait: 800, after: 900 }); note('chapter', inside, (await r.where()).title);
  await r.scroll(500); await sleep(900);
  const was = (await r.where()).title;
  await r.press(/^(Home|Read)$/, { after: 500 }); await r.press(/^Topics & Doctrines/, { after: 700 });
  // the studies come late: hold their file
  let held = 0;
  await r.ctx.route(/bible-studies|bundle-.*stud|studies.*\.js/, async (route) => { held++; await sleep(6000); await route.continue(); });
  await r.ctx.route('**/service-worker.js', (route) => route.abort());
  await r.page.reload(); await r.up();
  const name = await r.press(/^Continue reading/, { within: '.top-nav', soft: true, after: 1200 });
  const soon = (await r.where()).title;
  await sleep(8000);
  const late = (await r.where()).title;
  check(late === was, 'a study is opened after a cold start', { held, was, name, soon, late });
  await r.shot('cont-cold-study');
} else if (part === 'nohist') {
  await r.go('?p=letter:the-wide-path:1', 1300); await r.scroll(700); await sleep(700);
  await r.press('Home'); await r.press(/^Prophetic Letters/, { after: 600 });
  const name = await r.press(/^Continue reading/, { within: '.top-nav', soft: true, after: 1200 });
  check(name && (await r.where()).title.startsWith('The Wide Path'), 'History off: the button still goes on', [name, (await r.where()).title, await r.top()]);
  await r.press('Home'); await r.press(/^Holy Scripture/, { after: 600 });
  await r.page.reload(); await r.up();
  const cold = await r.press(/^Continue reading/, { within: '.top-nav', soft: true, after: 1800 });
  check(cold && (await r.where()).title.startsWith('The Wide Path'), 'History off, right after a cold start on the Bible', [cold, (await r.where()).title, await r.top()]);
  const b = await r.press(/^Back/, { soft: true, after: 700 });
  check(/^(Holy Scripture|The Bible|Bible)/.test((await r.where()).title), 'and Back is the Bible', [b, (await r.where()).title]);
} else if (part === 'wide') {
  await r.go('?p=letter:the-wide-path:1', 1300); await r.scroll(500); await sleep(700);
  await r.press('Home'); await r.press(/^Prophetic Letters/, { after: 700 });
  await r.shot('cont-wide');
  await r.page.keyboard.press('Shift+Tab');
  let on = '';
  for (let i = 0; i < 12; i++) { on = await r.page.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.trim().slice(0, 40)); if (/^Continue reading/.test(on)) break; await r.page.keyboard.press('Shift+Tab'); }
  await r.shot('cont-wide-focus');
  note('focus came to', on);
  await r.page.keyboard.press('Enter'); await sleep(1200);
  check((await r.where()).title.startsWith('The Wide Path'), 'Enter on it opens the page', [(await r.where()).title, await r.top()]);
}
note([...new Set(r.errors)].filter((e) => !/404/.test(e)));
await done();
