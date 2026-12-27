// paragraphs whose height falls between "centred" and "tall" under a head of another height
import { reader, note, done, sleep, open } from './kit.mjs';
const [engine = 'chromium', build = 'd', ...ws] = process.argv.slice(2);
for (const w of (ws.length ? ws : ['390', '360'])) for (const T of ['regarding-what-is-an-abomination-to-the-lord', 'woe-to-those-who', 'nature-shall-rise-up-and-fight-against-this-generation', 'regarding-prayer', 'god-speaks-regarding-those-who-bear-false-witness-in-his-name', 'regarding-spiritual-gifts', 'i-am-calling-you-out', 'regarding-the-churches-of-men']) {
  const r = await reader({ engine, build, w: +w, h: +(process.env.H || 780) }); await open(r, T, 1, 700);
  const out = await r.page.evaluate((T) => { const c = document.querySelector('.ans-topic').closest('.screen-scroll'); const H = c.clientHeight; return { H, list: [...document.querySelectorAll('.ans-topic [data-hl-key^="wtlb:' + T + ':"]')].map((e) => [+e.getAttribute('data-hl-key').split(':').pop(), Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h > H - 2 * 58 && h < H - 2 * 40) }; }, T);
  note(w, T, JSON.stringify(out)); await r.close();
}
await done();
