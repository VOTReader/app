import { reader, note, done, sleep } from './kit.mjs';
const r = await reader({ engine: 'webkit', w: 390, h: 780 });
await r.go('?p=letter:it-is-time:0', 1500);
note(await r.page.evaluate(() => { const o = { Touch: typeof Touch, TouchEvent: typeof TouchEvent, createTouch: typeof document.createTouch, ontouch: 'ontouchstart' in window, max: navigator.maxTouchPoints }; try { new Touch({ identifier: 1, target: document.body, clientX: 1, clientY: 1 }); o.ctor = 'ok'; } catch (e) { o.ctor = String(e); } try { new TouchEvent('touchstart', { bubbles: true, touches: [], targetTouches: [], changedTouches: [] }); o.ev = 'ok'; } catch (e) { o.ev = String(e); } return o; }));
await done();
