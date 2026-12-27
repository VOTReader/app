import { two } from './load.mjs';
globalThis.window = globalThis;
const [B, L] = await two('utils/scripture-web/sw-ink.js'); const kb = Object.keys(B.INK), kl = Object.keys(L.INK);
const eq = (a, b) => JSON.stringify(a, (k, v) => (typeof v === 'function' ? 'fn' + String(v) : v)) === JSON.stringify(b, (k, v) => (typeof v === 'function' ? 'fn' + String(v) : v));
console.log('INK only in BASE', kb.filter((k) => !kl.includes(k)), 'only in LANE', kl.filter((k) => !kb.includes(k)), 'others that differ', kl.filter((k) => !eq(B.INK[k], L.INK[k])));
const [ub, ul] = await two('utils/user-data-size.js'); console.log('stores', [...ub.USER_DATA_STORES].length, [...ul.USER_DATA_STORES].length, 'same set', JSON.stringify([...ub.USER_DATA_STORES].sort()) === JSON.stringify([...ul.USER_DATA_STORES].sort()), 'order same', JSON.stringify([...ub.USER_DATA_STORES]) === JSON.stringify([...ul.USER_DATA_STORES]), typeof ub.USER_DATA_STORES, Array.isArray(ub.USER_DATA_STORES), Array.isArray(ul.USER_DATA_STORES));
process.exit(0);
