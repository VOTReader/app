import vm from 'node:vm'; import fs from 'node:fs';
const A = '/home/user/app/app/src/main/assets/';
const ctx = { window: {}, console }; ctx.globalThis = ctx; vm.createContext(ctx);
for (const f of ['src/data/answers.js', 'src/data/answers-meta.js']) vm.runInContext(fs.readFileSync(A + f, 'utf8') + '\n;globalThis.__A = typeof ANSWERS !== "undefined" ? ANSWERS : globalThis.__A; globalThis.__M = typeof ANSWERS_META !== "undefined" ? ANSWERS_META : (globalThis.window.ANSWERS_META || globalThis.__M);', ctx);
export const ANSWERS = ctx.__A, META = ctx.__M;
