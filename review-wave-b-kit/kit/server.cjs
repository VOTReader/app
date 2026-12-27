// Static server that can change which build it serves, at one origin. GET /__use/new | /__use/old switches.
// Usage: node server.cjs <port> [new|old]
const http = require('http'), fs = require('fs'), path = require('path');
const DIRS = { new: '/home/user/app/app/src/main/assets', old: '/home/user/app-main/app/src/main/assets', fix: '/home/user/app-fix/app/src/main/assets', walk: '/home/user/app-walk/app/src/main/assets' };
const port = +process.argv[2]; let use = process.argv[3] || 'new';
const slow = {};               // path fragment -> ms of delay, set by /__slow/<ms>/<fragment>
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2', mp3: 'audio/mpeg', txt: 'text/plain; charset=utf-8', bin: 'application/octet-stream', wasm: 'application/wasm', webmanifest: 'application/manifest+json' };
http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  let m;
  if ((m = /^\/__use\/(new|old|fix|walk)$/.exec(u))) { use = m[1]; s.end(use); return; }
  if ((m = /^\/__slow\/(\d+)\/(.+)$/.exec(u))) { if (+m[1]) slow[m[2]] = +m[1]; else delete slow[m[2]]; s.end('ok'); return; }
  const dir = DIRS[use];
  let f = path.join(dir, u === '/' ? 'index.html' : u);
  if (!f.startsWith(dir)) { s.statusCode = 403; s.end(); return; }
  const go = () => fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { s.statusCode = 404; s.setHeader('Cache-Control', 'no-store'); s.end('no'); return; }
    s.setHeader('Content-Type', TYPES[path.extname(f).slice(1)] || 'application/octet-stream');
    s.setHeader('Cache-Control', 'no-store'); s.setHeader('Content-Length', st.size);
    if (q.method === 'HEAD') { s.end(); return; }
    fs.createReadStream(f).pipe(s);
  });
  const d = Object.keys(slow).find((k) => u.includes(k));
  if (d) setTimeout(go, slow[d]); else go();
}).listen(port, '127.0.0.1', () => console.log('serving', use, 'on', port));
