/* A folder on a port of its own, for a browser on this machine only. */
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const MIME = /** @type {Record<string, string>} */ ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' });

/** @param {string} root @returns {Promise<{ url: string, close: () => void }>} */
export async function serve(root) {
  const server = createServer((req, res) => {
    const p = decodeURIComponent((req.url || '/').split('?')[0]), file = normalize(join(root, p.endsWith('/') ? p + 'index.html' : p));
    try {
      if (!file.startsWith(normalize(root)) || !statSync(file).isFile()) throw new Error('not here');
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
      createReadStream(file).pipe(res);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(null)));
  return { url: 'http://127.0.0.1:' + /** @type {any} */ (server.address()).port + '/', close: () => { server.closeAllConnections(); server.close(); } };
}
