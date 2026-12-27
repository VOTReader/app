/* two small source checks: the parts of a backup, and preface ids against letter ids, in both copies */
import { readFileSync, readdirSync } from 'node:fs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
for (const c of ['wt-base', 'wt-lane']) {
  const src = S + c + '/app/src/main/assets/src/';
  const files = readdirSync(src, { recursive: true }).map(String).filter((f) => /\.jsx?$/.test(f) && !/\.test\./.test(f));
  for (const f of files) {
    const t = readFileSync(src + f, 'utf8');
    if (/BACKUP_PARTS|USER_DATA_STORES|FLAG_PARTS|STORE_SHAPES/.test(t)) console.log(c, f, [...new Set(t.match(/BACKUP_PARTS|USER_DATA_STORES|FLAG_PARTS|STORE_SHAPES/g))].join(' '));
  }
}
