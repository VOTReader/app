import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
const esbuild = createRequire(S + 'wt-lane/package.json')('esbuild');
const M = [];
for (const c of ['wt-base', 'wt-lane']) {
  const src = S + c + '/app/src/main/assets/src';
  const r = await esbuild.build({ stdin: { contents: readFileSync(new URL('./web.entry.js', import.meta.url), 'utf8').replace(/SRC/g, src), resolveDir: src }, bundle: true, format: 'esm', write: false, platform: 'neutral', logLevel: 'error' });
  mkdirSync(S + 'review/fn/out', { recursive: true }); const f = S + 'review/fn/out/' + c + '-web.mjs'; writeFileSync(f, r.outputFiles[0].text); const m = await import(f);
  M.push({ ...m, g: m.dec.decodeGraph(runInNewContext(readFileSync(src + '/data/scripture-web-data.js', 'utf8') + ';SCRIPTURE_WEB_DATA', {})) });
}
const [B, L] = M;
let q = 99; const rnd = () => (q = (q * 48271) % 2147483647) / 2147483647;
let n = 0, bad = 0, hits = 0; const per = {};
const same = (name, f) => { n++; let x, y; try { x = JSON.stringify(f(B)); } catch (e) { x = 'E ' + e.message; } try { y = JSON.stringify(f(L)); } catch (e) { y = 'E ' + e.message; } per[name] = per[name] || [0, 0, 0]; per[name][0]++; if (x && x.length > 4) per[name][1]++; if (x !== y) { bad++; per[name][2]++; if (bad < 6) console.log(name, (x || '').slice(0, 300), '|', (y || '').slice(0, 300)); } };
const V = [{ W: 1600, H: 900, DPR: 1 }, { W: 412, H: 915, DPR: 2 }, { W: 915, H: 412, DPR: 2 }];
const dens = ['essential', 'famous', 'full', 'all', 'dense'];
for (let i = 0; i < 1500; i++) {
  const v = V[Math.floor(rnd() * 3)], zoom = [1, 3, 20, 60, 200, 900][Math.floor(rnd() * 6)], x = rnd() * B.g.total, camY = rnd() < 0.6 ? 0 : rnd() * 2500, d = dens[Math.floor(rnd() * dens.length)], px = rnd() * v.W, py = rnd() * v.H, tol = 6 + rnd() * 30, limit = [undefined, 1, 4, 8, 9, 40][Math.floor(rnd() * 6)];
  const at = (m) => { const cam = m.geo.createCamera(m.g.total); cam.ppv = m.geo.fitPPV(cam, v.W) * zoom; cam.x = x; cam.y = camY; const f = m.webFrame(v, false); let view; try { view = m.webViewArgs(v, cam, f, d, { arc: -1, range: null, hover: -1, lit: null }); } catch (_e) { view = f; } return [cam, { width: v.W, base: view.base, squash: view.squash, density: d, inset: 56 }]; };
  for (const fn of ['pickArcs', 'pickProphecy', 'pickThreads']) same(fn, (m) => { const [cam, view] = at(m); const r = m.pick[fn](m.g, cam, view, px, py, tol, limit); return r && r.map((h) => [h.index, h.prophecy === undefined ? null : h.prophecy, Math.round(h.distance * 1e6), h.from, h.to, h.votes]); });
  same('pickArc', (m) => { const [cam, view] = at(m); return m.pick.pickArc(m.g, cam, view, px, py, tol); });
  const lo = Math.floor(rnd() * B.g.total), hi = lo + Math.floor(rnd() * 60);
  for (const fn of ['arcsTouching', 'pairsTouching', 'threadsTouching']) same(fn, (m) => m.pick[fn](m.g, lo, hi, d, 50));
  same('threadsKept', (m) => m.pick.threadsKept(m.g, Array.from({ length: 30 }, (_, k) => (lo * 31 + k * 977) % (m.g.count + 200)), d));
  same('nearbyThreads', (m) => m.pick.nearbyThreads(m.g, lo, hi, d));
  same('labelFeed', (m) => { const [cam, view] = at(m); const r = m.pick.labelFeed(m.g, cam, view, {}); return r && (r.length !== undefined ? [r.length, r.slice ? r.slice(0, 20) : 0] : r); });
}
// with threads lit or a focus chosen
for (let i = 0; i < 400; i++) { const v = V[1], x = rnd() * B.g.total, px = rnd() * v.W, py = rnd() * v.H, id = Math.floor(rnd() * B.g.count), lit = Array.from({ length: 40 }, () => Math.floor(rnd() * B.g.count));
  same('focused', (m) => { const cam = m.geo.createCamera(m.g.total); cam.ppv = m.geo.fitPPV(cam, v.W) * 30; cam.x = x; const f = m.webFrame(v, false); const view = m.webViewArgs(v, cam, f, 'famous', { arc: id, range: null, hover: -1, lit: new Set(lit) }); const vv = { width: v.W, ...view, density: 'famous' }; return ['pickArcs', 'pickThreads', 'pickProphecy'].map((fn) => { const r = m.pick[fn](m.g, cam, { ...vv, lit: new Set(lit), focus: { arc: id } }, px, py, 40, 9); return r && r.map((h) => [h.index, h.prophecy === undefined ? null : h.prophecy, h.from, h.to]); }); }); }
console.log('asked', n, 'different', bad); for (const [k, v] of Object.entries(per)) console.log(' ', k, 'asked', v[0], 'with an answer', v[1], 'different', v[2]);
