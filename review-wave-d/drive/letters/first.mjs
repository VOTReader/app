// the first words of a page, as tools/first-words.mjs writes them for the live site: taken from the tool's own function, served to the reader's context only
import { readFileSync } from 'node:fs';
import { reader } from './kit.mjs';
const src = readFileSync('/home/user/app/tools/first-words.mjs', 'utf8');
const fn = src.slice(src.indexOf('async function copyPage(key)'), src.indexOf('/* c8 ignore stop */', src.indexOf('async function copyPage(key)')));
export async function firstWords(engine, build, key) {
  const r = await reader({ engine, build, w: 412, h: 915 }); await r.go('', 800);
  await r.page.waitForFunction(() => typeof window.__votOpenSharedPassage === 'function', null, { timeout: 60000 });
  await r.page.evaluate(async () => { if (window.__loadVotCorpus) await window.__loadVotCorpus(); if (window.__loadBibleCorpus) await window.__loadBibleCorpus(); });
  const html = await r.page.evaluate('(' + fn + ')(' + JSON.stringify(key) + ')'); await r.close();
  if (!html) throw new Error('no first words for ' + key);
  const [kind, id, n] = key.split(':'); return { url: '**/first/' + kind + '/' + id + (kind === 'bible' ? '-' + n : '') + '.json', body: JSON.stringify({ html }) };
}
export const serveFirst = (r, f) => r.ctx.route(f.url, (route) => route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: f.body }));
