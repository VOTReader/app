// two fingers on a chart in both engines, by pointer events: the place between them stays there; one finger lifted, the other goes on; the edges never come inside the stage. args engine build w h
import { reader, check, note, done, sleep, open, settle } from './kit.mjs';
const [engine = 'webkit', build = 'next', w = '390', h = '780', T = 'regarding-the-holy-days-of-god', n = '198', scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, h: +h, scale: +scale }); await open(r, T, +n, 1200); await settle(r); await sleep(500);
await r.tapEl('.ans-topic .ans-fig[data-ans=fig]', { into: 'center', after: 900 });
const out = await r.page.evaluate(async () => {
  const s = document.querySelector('.ans-zoom'), i = s.querySelector('img'), wait = (m) => new Promise((q) => setTimeout(q, m));
  const box = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const ev = (t, id, x, y) => s.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: id, pointerType: 'touch', isPrimary: id === 11 }));
  const o = [], place = (x, y) => { const b = box(i); return [(x - b.l) / b.w, (y - b.t) / b.h]; }, back = ([fx, fy]) => { const b = box(i); return [b.l + b.w * fx, b.t + b.h * fy]; };
  const stage0 = box(s), img0 = box(i);
  const cx = img0.l + img0.w * 0.6, cy = img0.t + img0.h * 0.45;
  const p = place(cx, cy);
  ev('pointerdown', 11, cx - 30, cy); ev('pointerdown', 12, cx + 30, cy);
  let worst = 0;
  for (let k = 1; k <= 12; k++) { ev('pointermove', 11, cx - 30 - k * 5, cy); ev('pointermove', 12, cx + 30 + k * 5, cy); await wait(16); const q = back(p); worst = Math.max(worst, Math.hypot(q[0] - cx, q[1] - cy)); }
  o.push(['zoom', +(box(i).w / img0.w).toFixed(2), 'the place between the fingers strayed at most', +worst.toFixed(1)]);
  // one finger lifts, the other moves on by 40, 25
  ev('pointerup', 12, cx + 90, cy); const a = box(i); ev('pointermove', 11, cx - 90 + 40, cy + 25); await wait(30); const b = box(i);
  o.push(['one finger on', Math.round(b.l - a.l), Math.round(b.t - a.t)]);
  // pulled far to each side: no empty band while there is more of the chart
  for (const [dx, dy] of [[900, 900], [-1800, -1800]]) { ev('pointermove', 11, cx + dx, cy + dy); await wait(30); const c = box(i), t = box(s); o.push(['pulled', dx, dy, 'gap left/top', Math.round(Math.max(0, c.l - t.l)), Math.round(Math.max(0, c.t - t.t)), 'gap right/bottom', Math.round(Math.max(0, t.r - c.r)), Math.round(Math.max(0, t.b - c.b)), 'chart', Math.round(c.w) + 'x' + Math.round(c.h), 'stage', Math.round(t.w) + 'x' + Math.round(t.h)]); }
  ev('pointerup', 11, cx, cy); await wait(400);
  // pinched back to nothing
  ev('pointerdown', 11, cx - 100, cy); ev('pointerdown', 12, cx + 100, cy); for (let k = 1; k <= 9; k++) { ev('pointermove', 11, cx - 100 + k * 10, cy); ev('pointermove', 12, cx + 100 - k * 10, cy); await wait(16); } ev('pointerup', 11, cx, cy); ev('pointerup', 12, cx, cy); await wait(200);
  o.push(['pinched back', +(box(i).w / img0.w).toFixed(2), i.style.transform || 'none']);
  return { o, stage0, img0 };
});
note(engine, build, w + 'x' + h, scale); for (const l of out.o) note(...l); await r.shot('answers-q19p'); check(r.errors.length === 0, 'no errors', r.errors.slice(0, 3));
await done();
