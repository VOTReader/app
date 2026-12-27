// the recording of the letter on the page plays to its end and the player goes on to the next: page, place, marks, Continue
import { reader, note, done, sleep, st, goHome, contents } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const K = 'v1:volume-two:three-aspects';
const r = await reader({ engine, build });
await r.go('?p=letter:three-aspects:0', 1800); note(await r.page.evaluate(() => Object.keys(AudioPlayer).join(' ')));
await r.press(/^Listen/); await sleep(3000);
const ps = () => r.page.evaluate(() => { const s = AudioPlayer.getState(); return { status: s.status, title: s.title || (s.track && s.track.title) || (s.now && s.now.title), pos: s.position || s.currentTime || s.time, dur: s.duration, q: (s.queue || []).length }; });
note('playing', await ps(), await st(r, K));
const dur = (await ps()).dur; note('seek', await r.page.evaluate((d) => { const f = AudioPlayer.seek || AudioPlayer.seekTo; if (!f || !d) return 'no seek or no length'; f.call(AudioPlayer, d - 2.5); return 'to ' + (d - 2.5); }, dur));
for (let i = 0; i < 12; i++) { await sleep(1500); note(i, await ps(), await st(r, K)); }
await r.shot('letters-queue'); note('home', await goHome(r)); note('contents', (await contents(r, /^Volume Two/, 'As God Is Three Aspects')).row);
note(r.errors.filter((e) => !/404|ResizeObserver/.test(e)).slice(0, 5));
await done();
