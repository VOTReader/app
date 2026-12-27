/* where the caret lands when a written block is pressed: both copies asked over made-up texts with every mark */
import { createRequire } from 'node:module';
const req = createRequire('/tmp/claude-0/s/624242455109/scratchpad/wt-lane/package.json');
globalThis.window = globalThis; globalThis.React = req('react'); globalThis.ReactDOM = { createPortal: (x) => x };
globalThis.document = { addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), documentElement: { classList: { contains: () => false } }, body: { classList: { contains: () => false } } };
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
const { two } = await import('./load.mjs');
const [B, L] = await two('ui/screens/JournalViewerScreen.jsx');
let q = 17; const rnd = (m) => (q = (q * 48271) % 2147483647) % m;
const w = ['the', 'Lord', 'is', 'my', 'shepherd', 'I', 'shall', 'not', 'want', '1:3', 'a_b', '**', '_', '{{', '}}', '“so”', 'é', '\n'];
const words = (n) => Array.from({ length: 1 + rnd(n) }, () => w[rnd(w.length)]).join(' ');
const piece = (d = 0) => { const k = rnd(9); if (k < 3) return words(5); if (k === 3) return '**' + (d < 2 ? piece(d + 1) : words(3)) + '**'; if (k === 4) return '_' + (d < 2 ? piece(d + 1) : words(3)) + '_'; if (k === 5) return '{{ref:' + ['John 3:16', ' Psalm 23:1-3 ', 'Genesis 1'][rnd(3)] + '}}'; if (k === 6) return '{{letter:' + words(3) + '}}'; if (k === 7) return '{{bookmark:' + words(2) + '|' + words(2) + '}}'; return '{{note:abc}}'; };
let n = 0, bad = 0, moved = 0;
for (let i = 0; i < 60000; i++) { const t = Array.from({ length: 1 + rnd(5) }, () => piece()).join(rnd(3) ? ' ' : ''); for (let j = 0; j < 4; j++) { const d = rnd(t.length + 3); let a, b; try { a = B.jrnRawCaret(t, d); } catch (e) { a = 'E' + e.message; } try { b = L.jrnRawCaret(t, d); } catch (e) { b = 'E' + e.message; } n++; if (a !== d) moved++; if (a !== b) { bad++; if (bad < 8) console.log(JSON.stringify(t), d, a, b); } } }
console.log('asked', n, 'where marks moved the caret', moved, 'different', bad);
