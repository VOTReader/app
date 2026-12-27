// for a commit: every .js/.jsx file under src it touches, compared before/after without comments (esbuild minify)
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire('/tmp/claude-0/s/624242455109/scratchpad/wt-base/package.json');
const esbuild = require('esbuild');
const git = (...a) => { try { return execFileSync('git', ['-C', '/home/user/app', ...a], { maxBuffer: 1 << 28 }).toString(); } catch (e) { return null; } };
for (const h of process.argv.slice(2)) {
  const files = git('diff', '--name-only', h + '~1', h).trim().split('\n');
  const differ = [], same = [], other = [];
  for (const f of files) {
    if (!/\.(jsx?|mjs|cjs|ts|css)$/.test(f)) { other.push(f); continue; }
    const a = git('show', h + '~1:' + f), b = git('show', h + ':' + f);
    if (a === null || b === null) { differ.push(f + (a === null ? ' (new)' : ' (deleted)')); continue; }
    const loader = f.endsWith('.css') ? 'css' : f.endsWith('.ts') ? 'ts' : 'jsx';
    const m = (s) => esbuild.transformSync(s, { loader, minifyWhitespace: true, jsx: 'preserve', legalComments: 'none' }).code;
    (m(a) === m(b) ? same : differ).push(f);
  }
  console.log(h, '\n  same code:', same.length, '\n  differ:', differ.join('\n          ') || 'none', '\n  other files:', other.join(', ') || 'none');
}
