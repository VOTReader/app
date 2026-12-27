import fs from 'node:fs';
let all = 0, worse = [], better = [], moved = [];
for (const f of fs.readdirSync('.').filter((x) => /^y(doors|bares|mt)-.*\.json$/.test(x))) for (const x of JSON.parse(fs.readFileSync(f))) {
  all++;
  if (x.d.ok && !x.main.ok) worse.push([f, x.i]);
  if (!x.d.ok && x.main.ok) better.push([f, x.i]);
  if (x.d.ok && x.main.ok && Math.abs(x.d.top - x.main.top) > 2) moved.push([f, x.i, x.d, x.main]);
}
console.log(all, 'landings; worse', worse.length, 'better', better.length, 'moved', moved.length); for (const m of moved.slice(0, 20)) console.log(JSON.stringify(m)); console.log(JSON.stringify(better));
