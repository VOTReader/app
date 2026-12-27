import { open, sleep } from './kit.mjs';
import { writeFileSync } from 'node:fs';
const ROOT = process.argv[2], tag = process.argv[3], freeze = process.argv[4] !== 'no';
const a = await open(ROOT);
const see = () => a.ev(() => { const o = (e) => { if (!e) return 'none'; const r = e.getBoundingClientRect(); let op = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) op *= +getComputedStyle(n).opacity; return `${Math.round(r.top)}/${Math.round(r.height)}/${op.toFixed(2)}`; }; return `bar ${o((document.querySelector('.tabbar-tab') || {}).parentElement)} toast ${o(document.querySelector('.vot-toast'))} anims ${document.getAnimations().filter((x) => x.playState === 'running').length}`; });
for (let n = 0; n < 7; n++) {
  await a.tab('Read'); await a.tap('^the garden', '', 2000);
  for (let i = 0; i < 2; i++) { await a.page.keyboard.press('Escape'); await sleep(350); }
  await a.ev(() => window.__screenBack && window.__screenBack());
  for (let i = 0; i < 2; i++) { await a.page.keyboard.press('Escape'); await sleep(350); }
  await a.tab('Read'); await a.ev(() => window.showToast({ id: 'vot-toast-ctx', className: 'vot-toast', text: 'Saved to your notes', durationMs: 20000 })); await sleep(700 + 500);
  const before = await see();
  if (freeze) await a.ev(() => { const s = document.createElement('style'); s.id = 'zz'; s.textContent = '*{transition:none!important;animation-play-state:paused!important}'; document.head.appendChild(s); });
  const shot = await a.page.screenshot({ clip: { x: 0, y: 700, width: 412, height: 215 } });
  writeFileSync(`${process.argv[5]}/toast-${tag}-${n}.png`, shot);
  const after = await see();
  if (freeze) await a.ev(() => document.getElementById('zz').remove());
  console.log(n, before, '|| after', after, 'bytes', shot.length);
  await a.ev(() => { const t = document.querySelector('.vot-toast'); if (t) t.remove(); });
}
console.log('errors', a.errors.length, a.errors.slice(0, 2)); await a.close();
