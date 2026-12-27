// the microphone's answers, with stand-ins: deny:<Name> | none | late | mute | end | ok ; env E V W SC TH
const k = require('./kit.cjs'), sd = require('./seed.cjs'), A = require('./acts.cjs'), fs = require('fs');
const V = process.env.V || 'new', E = process.env.E || 'webkit', W = +(process.env.W || 390), SC = process.env.SC || '', cases = process.argv.slice(2);
const stub = (kind) => {
  const made = window.__mic = { streams: 0, stopped: 0, rec: null, mimes: [] };
  const track = () => ({ kind: 'audio', readyState: 'live', stop() { this.readyState = 'ended'; made.stopped++; }, onmute: null, onended: null, addEventListener() {}, removeEventListener() {} });
  const stream = () => { made.streams++; const t = track(); made.track = t; return { getTracks: () => [t], getAudioTracks: () => [t] }; };
  const gum = () => { const c = kind(); if (c === 'ok' || c === 'mute' || c === 'end') return Promise.resolve(stream()); if (c === 'late') return new Promise((r) => setTimeout(() => r(stream()), 23000)); const e = new Error('no'); e.name = c.slice(5); return Promise.reject(e); };
  const c0 = kind();
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: c0 === 'none' ? undefined : { getUserMedia: gum, enumerateDevices: async () => [] } });
  class MR { constructor(st, o) { this.stream = st; this.mimeType = (o && o.mimeType) || ''; made.mimes.push(this.mimeType + ' ' + ((o && o.audioBitsPerSecond) || '')); this.state = 'inactive'; made.rec = this; }
    static isTypeSupported(m) { return /mp4|webm/.test(m); }
    start(ms) { this.state = 'recording'; this.t = setInterval(() => { if (this.state === 'recording') this.ondataavailable && this.ondataavailable({ data: new Blob([new Uint8Array(500)], { type: this.mimeType }) }); }, ms); }
    pause() { this.state = 'paused'; } resume() { this.state = 'recording'; } requestData() {}
    stop() { if (this.state === 'inactive') throw new Error('inactive'); this.state = 'inactive'; clearInterval(this.t); setTimeout(() => { this.ondataavailable && this.ondataavailable({ data: new Blob([new Uint8Array(100)], { type: this.mimeType }) }); this.onstop && this.onstop({}); }, 30); } }
  window.MediaRecorder = MR;
  const AC = window.AudioContext || window.webkitAudioContext; if (AC) AC.prototype.createMediaStreamSource = function () { return { connect() {} }; };
};
(async () => { for (const c of cases) {
  const dir = k.tmp('v3'); const s = await k.open({ version: V, engine: E, dir, width: W, height: W === 360 ? 740 : 844, scale: SC, theme: process.env.TH || 'dark' }); const p = s.page; const out = (...a) => k.log(c + ':', ...a); const tag = ['v3', V, E, W, SC || 1, c.replace(':', '_')].join('-');
  try {
    await s.ctx.addInitScript('(' + stub.toString() + ')(() => window.__case || ' + JSON.stringify(c) + ')');
    await A.seed(s, { 'vot-journal': { list: [sd.entry('j_seed_1', 'Seeded', ['Alpha one.', 'Beta two.'])] } });
    await A.toEditor(p, 'Seeded'); await A.end(p, 0);
    const D = '[role=dialog]'; const say = async (x) => out(x, '|', (await k.text(p, D) || '(no sheet)').replace(/\s+/g, ' ').slice(0, 260), '|', JSON.stringify(await p.evaluate(() => ({ streams: __mic.streams, stopped: __mic.stopped, mimes: __mic.mimes, state: __mic.rec && __mic.rec.state }))));
    await k.press(p, 'Voice', { exact: true });
    if (c === 'late') { await k.sleep(1500); await say('asking'); await k.sleep(19500); await say('after 21 s'); await k.shot(p, tag); await k.sleep(3000); await say('after the late yes'); await p.evaluate(() => { window.__case = 'ok'; }); await k.press(p, /^Try again/, { within: D }); await k.sleep(1500); await say('Try again'); await k.press(p, 'Cancel', { within: D }); await k.press(p, 'Yes, discard', { within: D, optional: true, ms: 1500 }); await k.sleep(400); await say('cancelled'); }
    else if (c === 'ok' || c === 'mute' || c === 'end') {
      await k.sleep(1500); await say('recording');
      if (c === 'mute') { await p.evaluate(() => { __mic.track.onmute && __mic.track.onmute(); }); await k.sleep(1500); await say('muted'); await k.shot(p, tag); await k.press(p, 'Continue', { within: D }); await k.sleep(1000); await say('continued'); }
      if (c === 'end') { await p.evaluate(() => { __mic.track.readyState = 'ended'; __mic.rec.stop(); }); await k.sleep(1000); await say('taken away'); await k.shot(p, tag); }
      await k.press(p, 'Finish', { within: D, optional: true, ms: 1000 }); await k.sleep(700); await say('finished'); await k.press(p, 'Save', { within: D }); await k.sleep(2500); out('media', JSON.stringify(await k.media(p)), JSON.stringify((await k.disk(p, 'vot-journal')).list[0].blocks.map((b) => b.type + ' ' + (b.duration || ''))), 'stopped', await p.evaluate(() => __mic.stopped));
    } else { await k.sleep(900); await say('refused'); await k.shot(p, tag); await p.evaluate(() => { window.__case = 'ok'; }); if (await k.press(p, /^Try again/, { within: D, optional: true, ms: 1000 })) { await k.sleep(1200); await say('Try again'); } }
    if (s.errors.length) out([...new Set(s.errors)].slice(0, 5));
  } catch (e) { out('FAILED', e.message.slice(0, 500)); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
} })();
