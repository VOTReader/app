/* studies lane: helpers over lib.mjs */
import { reader as reader0, check, note, done, sleep, SHOTS } from '../lib.mjs';
export { check, note, done, sleep, SHOTS };
export async function reader(o) {
  const r = await reader0(o);
  const p = r.page;
  await r.ctx.addInitScript(() => { try { localStorage.setItem('vot-safari-7day', '{"done":true}'); } catch (_e) { /* none */ } });
  /** Choose words in the block with a key (or from one block to another), as handles do; the toolbar rises by selectionchange. */
  r.choose = async (keyA, wordsA, keyB, wordsB, o2 = {}) => {
   let got; for (let turn = 0; turn < 3; turn++) { got = await choose0(keyA, wordsA, keyB, wordsB, o2); if (/^no /.test(got) || await r.toolbar()) break; await sleep(400); }
   return got;
  };
  const choose0 = async (keyA, wordsA, keyB, wordsB, o2 = {}) => {
    const got = await p.evaluate(({ keyA, wordsA, keyB, wordsB }) => {
      const page = document.querySelector('.pager-page.is-active') || document;
      const block = (k) => [...page.querySelectorAll('[data-hl-key="' + CSS.escape(k) + '"]')].find((e) => !e.matches('.hl-note-icon'));
      const find = (el, words, end) => {
        const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let flat = ''; const map = [];
        for (let n; (n = tw.nextNode());) { if (n.parentElement.closest('.hl-note-icon,.fn-ref')) continue; for (let i = 0; i < n.data.length; i++) { flat += n.data[i]; map.push([n, i]); } }
        const at = words ? flat.indexOf(words) : 0; if (at < 0) return null;
        const j = end ? at + (words ? words.length : flat.length) - 1 : at;
        return end ? [map[j][0], map[j][1] + 1] : map[j];
      };
      const a = block(keyA), b = keyB ? block(keyB) : a;
      if (!a || !b) return 'no block ' + keyA + ' ' + keyB;
      a.scrollIntoView({ block: 'center', behavior: 'instant' });
      const s = find(a, wordsA, false), e = find(b, keyB ? wordsB : wordsA, true);
      if (!s || !e) return 'no words';
      const sel = getSelection(); sel.removeAllRanges(); sel.setBaseAndExtent(s[0], s[1], e[0], e[1]);
      return String(sel);
    }, { keyA, wordsA, keyB, wordsB });
    await p.waitForFunction(() => document.querySelector('.sel-toolbar, .selection-toolbar, [aria-label$="Text selection actions"]'), null, { timeout: 2500 }).catch(() => {});
    await sleep(o2.after ?? 500);
    return got;
  };
  /** WebKit has no Touch constructor here: a finger's events made with createTouch. */
  if (o.engine === 'webkit') r.drag = (x0, y0, x1, y1, { steps = 12, ms = 160, hold = 0 } = {}) => p.evaluate(async ({ x0, y0, x1, y1, steps, ms, hold }) => {
    const el = document.elementFromPoint(x0, y0);
    const mk = (type, x, y) => {
      const t = document.createTouch(window, el, 7, x, y, x, y);
      const list = (...a) => document.createTouchList(...a);
      const live = type === 'touchend' ? list() : list(t);
      const p = { touchstart: 'pointerdown', touchmove: 'pointermove', touchend: 'pointerup' }[type];
      el.dispatchEvent(new PointerEvent(p, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 7, isPrimary: true, button: 0, buttons: type === 'touchend' ? 0 : 1 }));
      el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: live, targetTouches: live, changedTouches: list(t) }));
    };
    const wait = (m) => new Promise((q) => setTimeout(q, m));
    mk('touchstart', x0, y0);
    for (let i = 1; i <= steps; i++) { await wait(ms / steps); mk('touchmove', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); }
    if (hold) await wait(hold);
    mk('touchend', x1, y1);
  }, { x0, y0, x1, y1, steps, ms, hold });
  /** What is painted on the page on show. */
  r.painted = (all) => p.evaluate((all) => {
    const root = all ? document : (document.querySelector('.pager-page.is-active') || document);
    const out = [];
    for (const b of root.querySelectorAll('[data-hl-key]')) {
      if (b.matches('.hl-note-icon')) continue;
      const by = new Map();
      for (const m of b.querySelectorAll('mark[data-group-id]')) {
        const g = m.getAttribute('data-group-id');
        const o = by.get(g) || { key: b.getAttribute('data-hl-key'), g, cls: [...m.classList].filter((c) => c !== 'hl-mark').join('.'), text: '' };
        o.text += m.textContent; by.set(g, o);
      }
      for (const o of by.values()) out.push(o);
      for (const i of b.querySelectorAll('.hl-note-icon')) out.push({ key: b.getAttribute('data-hl-key'), sign: i.getAttribute('data-group-ids') || i.getAttribute('data-group-id'), shown: i.getClientRects().length > 0 });
    }
    return out;
  }, all);
  r.kept = () => p.evaluate(() => {
    const A = AnnotationStore.all(), out = { marks: [], notes: [], bookmarks: [], links: [] };
    for (const k in A) for (const h of A[k]) out.marks.push({ k, g: h.groupId, kind: h.kind, color: h.color, text: h.text });
    try { const N = NoteStore.all(); for (const g in N) out.notes.push({ g: N[g].groupId || g, body: N[g].body, keys: N[g].keys, full: (N[g].fullText || '').slice(0, 60) }); } catch (e) { out.notes = String(e); }
    try { out.bookmarks = BookmarkStore.all().map((b) => ({ hlKey: b.hlKey, label: b.label, text: b.text })); } catch (e) { out.bookmarks = String(e); }
    try { const L = LinkStore.all(); out.links = Array.isArray(L) ? L : Object.values(L); } catch (e) { out.links = String(e); }
    return out;
  });
  r.toolbar = () => p.evaluate(() => { const t = [...document.querySelectorAll('[aria-label$="Text selection actions"]')].find((e) => e.getClientRects().length); return t ? [...t.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => (b.getAttribute('aria-label') || b.textContent).trim() + (b.getAttribute('aria-checked') === 'true' ? '*' : '')) : null; });
  r.toast = () => p.evaluate(() => [...document.querySelectorAll('.vot-toast, [id^="vot-toast"]')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim().replace(/\s+/g, ' ')));
  r.layout = async (name) => { await r.scroll(0); await sleep(150); return r.press(name, { within: '.pager-page.is-active, body', nth: 0, after: 700 }); };
  return r;
}
