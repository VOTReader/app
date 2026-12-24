#!/usr/bin/env node
/* The search worker's bundle names what its reading of the library is made by (12-23).

   What the worker reads of the library for a first search is kept between opens (src/search/cache.js KEPT_READ), under a
   name that must change whenever the same index would be read otherwise: with the worker's own code, or with the KJV
   wording's file. This writes the hash of both over the mark in the bundle (src/search/worker-ops.js MADE_BY), after
   esbuild (package.json build:w), so there is no version for anyone to remember.

     node tools/stamp-worker.mjs */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets');
export const MARK = '@@made-by@@';

/** `code` with the hash of itself and of `files` over its one mark. Line ends do not count: Windows and CI agree. */
export function stamped(/** @type {string} */ code, /** @type {string[]} */ ...files) {
  const around = code.split(MARK);
  if (around.length !== 2) throw new Error(`stamp-worker: ${around.length - 1} marks in the bundle, not one`);
  const hash = createHash('sha256');
  for (const text of [code, ...files]) hash.update(text.replaceAll('\r', ''));
  return around.join(hash.digest('hex').slice(0, 16));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bundle = resolve(ASSETS, 'dist', 'bundle-w.js');
  writeFileSync(bundle, stamped(readFileSync(bundle, 'utf8'), readFileSync(resolve(ASSETS, 'search-kjv-twin.json'), 'utf8')));
}
