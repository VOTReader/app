/* A stand-in for the Android shell: window.AndroidBridge with every method of AppInterface.kt (or, `old`, only those of the first
   shells), what the page called kept in window.__native, and answers as the shell gives them. */
export const shell = [(old) => {
  const calls = window.__native = []; const keep = (n, a) => { calls.push(n + '(' + a.map((x) => String(x).slice(0, 160)).join(', ') + ')'); };
  let files = {}; const say = (e) => setTimeout(() => { if (window.__votOfflineAudio) window.__votOfflineAudio(JSON.stringify(e)); }, 60);
  const items = new Map(), queue = []; let paused = false, busy = false;
  const work = () => { if (busy || paused || !queue.length) return; busy = true; const q = queue[0]; setTimeout(() => { say({ type: 'progress', url: q.url, bytes: 500000, total: 1000000 }); setTimeout(() => { const i = queue.indexOf(q); busy = false; if (i >= 0) { queue.splice(i, 1); items.set(q.url, { url: q.url, key: q.key || '', title: q.title || '', bytes: 1000000, savedAt: Date.now() }); say({ type: 'done', url: q.url }); } work(); }, 250); }, 200); };
  let rec = null, cur = null, seq = 0, timer = null;
  const state = (type) => { if (!cur) return; const e = { type, seq, url: cur.url, pos: Math.round(cur.pos), dur: 120000, buf: 120000, playing: cur.play, want: cur.play, rate: cur.rate, at: Date.now() }; setTimeout(() => { if (window.__votNativeAudio) window.__votNativeAudio(JSON.stringify(e)); }, 5); };
  const tick = () => { if (!cur || !cur.play) return; cur.pos += 1000 * cur.rate; if (cur.pos >= 120000) { const n = (cur.up || [])[0]; if (n) { const from = cur.url; seq++; cur = { url: n.url, pos: 0, play: true, rate: n.rate || cur.rate, up: cur.up.slice(1) }; setTimeout(() => window.__votNativeAudio && window.__votNativeAudio(JSON.stringify({ type: 'transition', seq, from, url: n.url, want: true, playing: true, pos: 0, dur: 120000, at: Date.now() })), 5); return; } cur.play = false; const e = { type: 'state', url: cur.url, pos: 120000, dur: 120000, ended: true, want: true, at: Date.now() }; setTimeout(() => window.__votNativeAudio && window.__votNativeAudio(JSON.stringify(e)), 5); return; } state('tick'); };
  const all = {
    setLightStatusBar() {}, setKeepScreenOn() {}, onAppReady() {}, haptic() {}, startAudioSession() {}, endAudioSession() {}, setImmersiveMode() {},
    requestMicPermission() { setTimeout(() => { if (window.__onMicPermissionResult) window.__onMicPermissionResult(true); }, 80); },
    nativeRecordStart() { rec = { t: performance.now() }; return 'ok'; }, nativeRecordPause() { return 'ok'; }, nativeRecordResume() { return 'ok'; }, nativeRecordAmplitude() { return 0.4; },
    nativeRecordStop() { const d = rec ? Math.round(performance.now() - rec.t) : 1000; rec = null; setTimeout(() => { if (window.__onNativeRecordingComplete) window.__onNativeRecordingComplete(btoa('x'.repeat(3000)), Math.round(d / 1000) * 1000, 'audio/mp4'); }, 120); },
    nativeRecordCancel() { rec = null; }, saveToFile() { setTimeout(() => { if (window.__onExportComplete) window.__onExportComplete('ok'); }, 200); }, getCrashLog() { return '[]'; }, clearGardenCache() {},
    setLightStatusIcons() {}, setAudioActive() {}, nativeRecordKeep() { return ''; }, nativeReadRecording() { return ''; }, nativeDeleteRecording() { return true; }, nativeListRecordings() { return '[]'; }, nativeClearRecordings() {},
    shareText() { return true; }, shareImage() { return true; },
    v3ExportOpen() { setTimeout(() => { if (window.__onV3ExportReady) window.__onV3ExportReady('ok'); else if (window.__onExportComplete) window.__onExportComplete('cancelled'); }, 150); }, v3ExportBegin() { return 'ok'; }, v3ExportWriteBlob() { return 'ok'; }, v3ExportChunk() { return 'ok'; }, v3ExportFinish() { return 'ok'; },
    v3ImportOpen() { setTimeout(() => { if (window.__onV3ImportReady) window.__onV3ImportReady('cancelled'); }, 150); }, v3ImportBegin() { return 'error:none'; }, v3ImportNextBlob() { return 'end'; }, v3ImportReadChunk() { return ''; }, v3ImportVerify() { return 'ok'; }, v3ImportClose() {},
    snapshotSave(j) { const n = 'vot-' + Date.now() + '.json'; files[n] = j; return true; }, snapshotList() { return JSON.stringify(Object.keys(files).map((n) => ({ name: n, bytes: files[n].length, at: Number(n.slice(4, 17)) }))); }, snapshotRead(n) { return files[n] || ''; }, snapshotClear() { files = {}; return true; },
    weeklyCopySave() { return true; }, weeklyCopyStatus() { return JSON.stringify({ supported: true, count: 1, newestAt: Date.now() - 86400000 }); }, weeklyCopyClear() { return true; },
    planReminderSet(j) { return JSON.stringify({ ok: true, allowed: true, next: Date.now() + 3600000, quiet: false }); }, planReminderStatus() { return JSON.stringify({ ok: true, allowed: true, next: 0, quiet: false }); }, planReminderOpened() { return ''; },
    queueSongVote() { return true; }, songVoteInstallId() { return 'abc'; }, getFontScale() { return 1; },
    offlineAudioState() { const its = [...items.values()]; return JSON.stringify({ items: its, totalBytes: its.length * 1000000, freeBytes: 9e9, active: busy ? { url: queue[0].url, bytes: 500000, total: 1000000 } : null, actives: busy ? [{ url: queue[0].url, bytes: 500000, total: 1000000 }] : [], queued: queue.map((q) => q.url), queue, later: [], waiting: false, paused, reason: null, need: 0, closedRuns: true, left: { count: queue.length, bytes: queue.length * 1000000, unknown: 0 }, batch: { done: 0, total: queue.length, failed: 0, bytes: 0, doneBytes: 0 } }); },
    offlineAudioSave(j) { const l = JSON.parse(j); queue.push(...l); say({ type: 'queued', urls: l.map((x) => x.url) }); setTimeout(work, 100); },
    offlineAudioRemove(j) { for (const u of JSON.parse(j)) { if (u === '*') items.clear(); else items.delete(u); say({ type: 'removed', url: u }); } },
    offlineAudioCancel(j) { for (const u of JSON.parse(j)) { for (let i = queue.length - 1; i >= 0; i--) if (u === '*' || queue[i].url === u) queue.splice(i, 1); say({ type: 'cancelled', url: u }); } busy = false; },
    offlineAudioSizes(j) { const o = {}; for (const u of JSON.parse(j)) o[u] = 1000000; say({ type: 'sizes', sizes: o }); }, offlineAudioCheck() { say({ type: 'checked' }); }, offlineAudioWifiOnly() {}, offlineAudioUnmetered() { return true; }, offlineAudioPause() { paused = true; say({ type: 'paused' }); }, offlineAudioResume() { paused = false; say({ type: 'resumed' }); work(); }, offlineAudioRetry() {},
    audioLoad(j) { const o = JSON.parse(j); cur = { url: o.url, pos: o.startMs || 0, play: false, rate: o.rate || 1, up: o.upcoming || [] }; state('state'); clearInterval(timer); timer = setInterval(tick, 1000); }, audioPlay() { if (cur) { cur.play = true; state('state'); } }, audioAskNotifications() {}, audioPrewarm() {}, audioMeta() {}, audioPause() { if (cur) { cur.play = false; state('state'); } },
    audioSeek(ms) { if (cur) { cur.pos = ms; state('state'); } }, audioRate(r) { if (cur) cur.rate = r; }, audioVolume() {}, audioSkip() {}, audioUpcoming(j) { if (cur) cur.up = JSON.parse(j); }, audioRelease() { cur = null; clearInterval(timer); }, audioJournal() { return cur ? JSON.stringify({ url: cur.url, pos: cur.pos, dur: 120000, playing: cur.play, want: cur.play, rate: cur.rate, seams: [] }) : ''; },
  };
  const first = ['setLightStatusBar', 'setKeepScreenOn', 'onAppReady', 'haptic', 'startAudioSession', 'endAudioSession', 'setImmersiveMode', 'requestMicPermission', 'nativeRecordStart', 'nativeRecordPause', 'nativeRecordResume', 'nativeRecordAmplitude', 'nativeRecordStop', 'nativeRecordCancel', 'saveToFile', 'getCrashLog', 'clearGardenCache'];
  const b = {}; for (const n of old ? first : Object.keys(all)) b[n] = (...a) => { if (!/Amplitude|State$|Journal$/.test(n)) keep(n, a); return all[n](...a); };
  window.AndroidBridge = b;
}, false];
export const oldShell = [shell[0], true];
/** An iPhone's Safari as far as a page can ask: standalone, touch-callout, no install prompt; it lets go of chosen words at a focus. */
export const iphone = [(standalone) => {
  const real = CSS.supports.bind(CSS); CSS.supports = (...a) => (/touch-callout/.test(String(a[0])) ? true : real(...a));
  Object.defineProperty(navigator, 'standalone', { get: () => standalone, configurable: true });
  Object.defineProperty(navigator, 'platform', { get: () => 'iPhone', configurable: true });
  Object.defineProperty(navigator, 'vendor', { get: () => 'Apple Computer, Inc.', configurable: true });
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (...a) { const was = document.activeElement; focus.apply(this, a); const s = getSelection(); if (s && s.rangeCount && !s.isCollapsed && document.activeElement === this && was !== this && !this.contains(s.getRangeAt(0).startContainer)) s.removeAllRanges(); };
  delete window.requestIdleCallback; try { delete Navigator.prototype.connection; delete Navigator.prototype.vibrate; delete Navigator.prototype.wakeLock; } catch (_e) { /* */ }
}, false];
/** The disk is full: every save to the app's own database is refused, from when window.__full is set. */
export const fullDisk = () => {
  const put = IDBObjectStore.prototype.put, add = IDBObjectStore.prototype.add;
  const bad = (of) => function (...a) { if (window.__full) { const r = of.apply(this, a); const t = this.transaction; const e = new DOMException('The disk is full', 'QuotaExceededError'); Object.defineProperty(t, 'error', { get: () => (window.__full === 'webkit' ? null : e) }); try { t.abort(); } catch (_e) { /* */ } return r; } return of.apply(this, a); };
  IDBObjectStore.prototype.put = bad(put); IDBObjectStore.prototype.add = bad(add);
  const set = Storage.prototype.setItem; Storage.prototype.setItem = function (...a) { if (window.__full && this === localStorage) throw new DOMException('full', 'QuotaExceededError'); return set.apply(this, a); };
};
