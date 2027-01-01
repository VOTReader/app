/* e2e-start: the first minutes. Somebody new goes from the welcome to the first letter and Home, and is not welcomed again; somebody
   who was sent a verse has it before him at once, and is told what this is; and a reader marks words with his finger, over marks that
   lie over each other, turns the page and comes back to them. On a small phone, each screen looked at on the way. */
import { MARKED, end, openApp } from './walk-kit.mjs';
import { holdWord } from './select-driver.mjs';

const SMALL = { width: 360, height: 640, scale: 1.8 };
const welcomed = () => !!document.querySelector('.home-tile');

await Promise.all([
  async () => {
    const app = await openApp({ ...SMALL, state: null }); app.at('the welcome'); await app.up(); await app.rest();
    const begin = { name: /^Begin Reading/ }, more = () => app.page.evaluate(() => [...document.querySelectorAll('button')].some((b) => /^Continue/.test(b.textContent || '') && b.getClientRects().length));
    await app.look();
    for (let i = 0; i < 6 && await more(); i++) { await app.tap({ name: /^Continue/ }); await app.look(`the welcome, page ${i + 2}`); }
    await app.tap(begin); app.at('the first letter');
    await app.until(() => !!document.querySelector('.letter-para, .letter-poetry') && location.pathname !== '/', 'the page the Volumes begin with'); await app.look();
    await app.tap({ name: /^Home$/ }); app.at('Home, the first time'); await app.until(welcomed, 'Home'); await app.look();
    await app.page.reload({ waitUntil: 'domcontentloaded' }); app.at('Home, the second time'); await app.up(); await app.until(welcomed, 'Home, and no welcome');
  },
  async () => {
    const app = await openApp({ ...SMALL, state: null, at: '/?p=' + encodeURIComponent('bible:john:3:16') }); app.at('a verse somebody sent');
    await app.up(); await app.until(() => {
      const v = document.querySelector('.pager-page.is-active [data-hl-key="bible:john:3:16"]'), b = v && v.getBoundingClientRect();
      return !!b && b.top < innerHeight && b.bottom > 0 && !document.getElementById('opening') && !!history.state;
    }, 'the verse is before him');
    await app.rest(); await app.look();
    await app.page.evaluate(() => document.querySelector('.what-this-is')?.scrollIntoView({ block: 'center' })); await app.rest(); await app.look('what this is');
    await app.tap({ name: /^What else is here/ }); await app.until(welcomed, 'Home');
  },
  async () => {
    const app = await openApp(SMALL); await app.visit('/' + MARKED); app.at('marks over marks');
    const keys = await app.page.evaluate(() => {
      const at = [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.pager-page.is-active [data-hl-key]'))].filter((e) => (e.textContent || '').length > 60).slice(0, 3);
      for (const [b, e] of at.entries()) for (let i = 0; i < 6; i++) { const id = `o${b}-${i}`; /** @type {any} */ (window).AnnotationStore.add(e.dataset.hlKey, { id, groupId: id, kind: ['highlight', 'underline', 'squiggle'][i % 3], color: ['green', 'yellow', 'pink'][i % 3], start: i * 4, end: i * 4 + 12, text: 'x' }); }
      /** @type {any} */ (window).__marks = () => new Set([...document.querySelectorAll('.pager-page.is-active [data-group-id]')].flatMap((m) => String(m.getAttribute('data-group-id')).split(' '))).size;
      return at.length;
    });
    const marks = () => app.page.evaluate(() => /** @type {any} */ (window).__marks());
    if (keys !== 3) app.fault('the letter has no three paragraphs to mark');
    await app.rest();
    const before = await marks(); if (!before) app.fault('none of the marks is painted');
    await app.page.evaluate(() => [...document.querySelectorAll('.pager-page.is-active [data-hl-key]')].sort((a, b) => (b.textContent || '').length - (a.textContent || '').length)[0].scrollIntoView({ block: 'center' })); await app.rest();
    const spot = await app.page.evaluate(() => {
      for (let y = 150; y < innerHeight - 120; y += 6) for (const x of [90, 180, 260]) {
        const c = document.caretRangeFromPoint(x, y), on = document.elementFromPoint(x, y), t = /** @type {any} */ (c?.startContainer);
        if (c && t.nodeType === 3 && on?.closest('[data-hl-key]') && !on.closest('[data-group-id], .fn-ref, a, button') && /[A-Za-z]{5}/.test(t.data.slice(Math.max(0, c.startOffset - 4), c.startOffset + 5))) return { x, y };
      }
      return null;
    });
    if (!spot) { app.fault('no word to hold'); return; }
    app.at('a word held'); const held = await app.page.evaluate(holdWord, spot); if (!held.menu) app.fault('no menu rises over the word');
    await app.rest(); await app.look();
    await app.tap({ name: /^yellow highlight/i }); app.at('the word is marked');
    await app.until((/** @type {number} */ n) => /** @type {any} */ (window).__marks() > n, 'the mark is on the word', before);
    await app.look();
    const mine = await marks(), here = await app.page.evaluate(() => location.pathname);
    for (const way of [/^Next/, /^Previous/]) {
      const from = await app.page.evaluate(() => location.pathname);
      await app.page.evaluate(() => { const c = /** @type {any} */ (document.querySelector('.pager-page.is-active .screen-scroll')); c.scrollTop = c.scrollHeight; }); await app.rest();
      await app.tap({ name: way }); await app.until((/** @type {string} */ p) => location.pathname !== p, 'the other letter', from); await app.rest();
    }
    app.at('back at the letter'); const back = await app.page.evaluate(() => location.pathname), now = await marks();
    if (back !== here || now !== mine) app.fault(`${now} marks of ${mine}, at ${back}`);
  },
].map((go) => go()));
end('the welcome, a verse somebody sent, and marks over marks');
