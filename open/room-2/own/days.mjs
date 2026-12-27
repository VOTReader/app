const old = await import('/tmp/claude-0/s/624242455109/scratchpad/wt-base/app/src/main/assets/src/utils/notes-export.js').catch((e) => (console.log(String(e).slice(0, 200)), {}));
const nw = await import('/home/user/app/app/src/main/assets/src/utils/day-words.js');
const short = (ts) => { const d = new Date(ts), m = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return m[d.getMonth()]; };
const stamp = (d) => { const m = d.getMonth() + 1, day = d.getDate(); return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day); };
let n = 0, bad = 0;
for (let t = Date.UTC(1969, 11, 1); t < Date.UTC(2045, 0, 1); t += 7 * 3600e3 + 61e3) { const d = new Date(t); n++; if (old._absoluteDate(t) !== nw.dateWords(t) || short(t) !== nw.MONTHS[d.getMonth()].slice(0, 3) || stamp(d) !== nw.dayKey(d)) bad++; }
for (const t of [0, null, undefined, NaN]) if (old._absoluteDate(t) !== nw.dateWords(t)) bad++;
if (stamp(new Date(NaN)) !== nw.dayKey(new Date(NaN))) bad++;
console.log(process.env.TZ, n, 'moments,', bad, 'differ');
