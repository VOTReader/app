#!/usr/bin/env node
// @ts-check
/**
 * tools/garden-cards.mjs — the picture on the card of a link to one page of the Garden, one small JPEG a page.
 *
 * tools/publish.mjs makes them, before the link pages that name them.
 *
 * Why (share, 12-23): somebody sends one photograph, and the messenger should show that one. The photographs are 1 MB and
 * more, too heavy for a card (WhatsApp draws none over 600 KB); the app has every page small already, 24 to a sheet
 * (garden-small-1.webp ..., utils/garden.js gardenSmall). Headless Chrome cuts them out: _site/garden-9.jpg, 209 files.
 * Without them the card shows the Garden's cover (link-pages.mjs), so nothing here ever stops the deploy.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GARDEN_TOTAL } from '../app/src/main/assets/src/utils/garden.js';

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '../app/src/main/assets');
/** A place on a sheet, and the card: half as large again, since some messengers draw nothing under 300 wide. */
const CELL = [200, 256], CARD = [300, 384], A_SHEET = 24, ACROSS = 8;

/** @param {string} site @param {Awaited<ReturnType<import('./chrome.mjs').chrome>>} browser @returns {Promise<number>} how many */
export async function gardenCards(site, browser) {
  const tab = await browser.tab();
  for (let first = 1; first <= GARDEN_TOTAL; first += A_SHEET) {
    const sheet = 'data:image/webp;base64,' + readFileSync(join(ASSETS, 'garden-small-' + ((first - 1) / A_SHEET + 1) + '.webp')).toString('base64');
    /** @type {string[]} */ const cut = await tab.run(async (/** @type {string} */ src, /** @type {number} */ n, /** @type {number[]} */ [w, h], /** @type {number[]} */ [W, H], /** @type {number} */ across) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas'), g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
      c.width = W; c.height = H;
      g.imageSmoothingQuality = 'high';
      return Array.from({ length: n }, (_, k) => {
        g.drawImage(img, k % across * w, Math.floor(k / across) * h, w, h, 0, 0, W, H);
        return c.toDataURL('image/jpeg', 0.82).split(',')[1];
      });
    }, sheet, Math.min(A_SHEET, GARDEN_TOTAL - first + 1), CELL, CARD, ACROSS);
    cut.forEach((b64, k) => writeFileSync(join(site, 'garden-' + (first + k) + '.jpg'), Buffer.from(b64, 'base64')));
  }
  return GARDEN_TOTAL;
}
