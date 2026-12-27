const k = require('./kit.cjs'), sd = require('./seed.cjs');
/** to Settings > Your data, from anywhere with a tab bar */
async function yourData(p) {
  if (!(await k.names(p)).some((n) => n === 'Quick settings')) { await k.press(p, 'Read', { exact: true, optional: true, ms: 1500 }); }
  await k.press(p, 'Quick settings'); await k.press(p, /^Settings/); await k.press(p, /^Your data/); await k.sleep(400);
}
async function deleteAll(p) {
  await yourData(p);
  await k.press(p, 'Delete all my data');
  await p.locator('input[aria-label="Type DELETE to confirm"]').fill('DELETE'); await k.sleep(150);
  const nav = p.waitForNavigation({ timeout: 20000 }).catch(() => null);
  await k.press(p, /^(Delete|Delete everything|Delete all)/, { within: '[aria-labelledby="settings-wipe-title"]' });
  await nav; await k.up(p); await k.sleep(300);
}
async function toEditor(p, title) {
  if ((await k.names(p)).includes('Done')) return;
  await k.press(p, 'Yours', { optional: true, ms: 1500 }); await k.press(p, /^Journal/, { optional: true, ms: 1500 });
  await k.press(p, title ? new RegExp('^Entry options: ' + title) : /^Entry options/); await k.press(p, 'Edit', { exact: true }); await k.sleep(500);
}
const area = (p, i) => p.locator('textarea.jrn-block-textarea').nth(i);
const end = async (p, i) => { await area(p, i).focus(); await area(p, i).evaluate((t) => t.setSelectionRange(t.value.length, t.value.length)); };
const vals = (p) => p.evaluate(() => [...document.querySelectorAll('textarea.jrn-block-textarea')].map((t) => t.value));
const words = (j) => JSON.stringify(((j && j.list) || []).map((e) => e.title + ': ' + e.blocks.map((x) => x.text || '<' + x.type + '>').join(' / ')));
async function seed(s, values, page = s.page) { await k.go(s, '', page); await sd.put(page, values); await page.reload(); await k.up(page); }
module.exports = { yourData, deleteAll, toEditor, area, end, vals, words, seed };
