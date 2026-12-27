import { createRequire } from 'node:module';
import { two } from './load.mjs';
const req = createRequire('/tmp/claude-0/s/624242455109/scratchpad/wt-lane/package.json');
globalThis.window = globalThis; globalThis.React = req('react'); const { renderToStaticMarkup } = req('react-dom/server');
const [B, L] = await two('ui/scripture-web/panels.jsx');
for (const a of [['No signal', () => {}, () => {}, false], ['No signal', () => {}, () => {}, true], ['x', null, () => {}, true], ['x', () => {}, null, false]]) { const x = renderToStaticMarkup(B.loadErrorPanel(...a)), y = renderToStaticMarkup(L.loadErrorPanel(...a)); console.log(x === y ? 'same' : 'DIFF'); if (x !== y) { let i = 0; while (x[i] === y[i]) i++; console.log(' B', x.slice(Math.max(0, i - 120), i + 220)); console.log(' L', y.slice(Math.max(0, i - 120), i + 220)); } }
process.exit(0);
