/* one source module of both copies, bundled for node, so its functions can be asked the same things */
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
const esbuild = createRequire(S + 'wt-lane/package.json')('esbuild');
export async function two(mod, name = mod.replace(/[^a-z0-9]/gi, '_')) {
  const out = [];
  for (const c of ['wt-base', 'wt-lane']) {
    const r = await esbuild.build({ entryPoints: [S + c + '/app/src/main/assets/src/' + mod], bundle: true, format: 'esm', write: false, platform: 'neutral', jsx: 'transform', logLevel: 'silent', mainFields: ['module', 'main'] });
    mkdirSync(S + 'review/fn/out', { recursive: true });
    const f = S + 'review/fn/out/' + c + '-' + name + '.mjs'; writeFileSync(f, r.outputFiles[0].text); out.push(await import(pathToFileURL(f).href));
  }
  return out;
}
export const data = async (c, file) => { const vm = await import('node:vm'); const { readFileSync } = await import('node:fs'); const box = { window: {}, console }; box.window = box; vm.createContext(box); vm.runInContext(readFileSync(S + c + '/app/src/main/assets/' + file, 'utf8').replace(/^(const|let) /gm, 'var '), box); return box; };
