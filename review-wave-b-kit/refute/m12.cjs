// claim 12: a browser without navigator.mediaDevices at all, one whose getUserMedia is refused, one without a microphone. env V E
const { k } = require('./base.cjs'); const V = process.env.V || 'new', E = process.env.E || 'chromium';
(async () => {
  for (const what of ['none', 'refused', 'nomic', 'norecorder']) {
    const dir = E === 'webkit' ? k.tmp('m12') : undefined; const s = await k.open({ version: V, engine: E, dir }); const p = s.page;
    await s.ctx.addInitScript((what) => { if (what === 'none') Object.defineProperty(Navigator.prototype, 'mediaDevices', { get: () => undefined, configurable: true }); else if (what === 'norecorder') { delete window.MediaRecorder; } else if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('x', what === 'refused' ? 'NotAllowedError' : 'NotFoundError'); }; }, what);
    await k.go(s); await k.press(p, 'Yours', { quiet: true }); await k.press(p, /^Journal/, { quiet: true }); await k.press(p, /^(New entry|Write your first)/, { quiet: true }); await k.sleep(400);
    await k.press(p, /^(Add|Insert)/, { quiet: true, optional: true, ms: 1500 }); await k.sleep(400); const got = await k.press(p, /(Record|Voice)/, { quiet: true, optional: true, ms: 1500 }); await k.sleep(1200);
    k.log(V, E, what, '| pressed', got, '| dialog:', (await p.evaluate(() => [...document.querySelectorAll('[role=dialog], .vot-toast, [role=alert]')].map((e) => e.innerText.replace(/\s+/g, ' ')).join(' || '))).slice(0, 260)); if (!got) k.log((await k.names(p)).join(' | ').slice(0, 500));
    await s.close(); if (dir) require('fs').rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
