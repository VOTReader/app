#!/usr/bin/env python3
"""Static file server for the preview tool — with caching disabled.

The plain `python -m http.server` sends only `Last-Modified` (no
`Cache-Control`), so browsers apply heuristic freshness and serve a STALE
`dist/bundle-*.js` from cache after a rebuild — `location.reload()` does not
pick the rebuild up. That cost real verification time more than once.

This server sends `Cache-Control: no-store` on every response, so every
reload fetches fresh bytes. Dev-only; never shipped to the Android APK.

A page's own address (/the-wide-path, src/utils/page-names.js) answers with
index.html, as the app's worker and the website's link files do.

It listens on 127.0.0.1 ONLY. Until 2026-09-03 it bound `("", PORT)`, and an
empty host is INADDR_ANY: the whole served tree, directory listings included,
answered on every interface for anyone on the Wi-Fi. A dev server that can
LAN-expose the tree is a defect (the project's other dev servers,
tools/smoke-ci.js and tools/e2e-readalong.mjs, already listen on loopback).
test_preview_server.py holds this contract in pre-commit and CI; there is
deliberately no host argument.

Usage (see .claude/launch.json):
    python tools/preview-server.py <port> <directory>
"""

import http.server
import os
import re
import sys

HOST = "127.0.0.1"  # loopback only, by contract -- see the module docstring
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8090
DIRECTORY = sys.argv[2] if len(sys.argv) > 2 else "."


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def send_head(self):
        name = self.path.split("?")[0]
        if re.fullmatch(r"/[\w-]+", name) and not os.path.exists(self.translate_path(name)):
            self.path = "/index.html"
        return super().send_head()

    def end_headers(self):
        # Force a full fetch on every request — no heuristic caching, no
        # conditional 304s. This is what makes a rebuilt bundle show up on
        # a plain reload.
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()


# THREADED — must mirror `python -m http.server`, which uses ThreadingHTTPServer.
# A single-threaded TCPServer stalls under the smoke harness's rapid concurrent
# request bursts (a held-open connection blocks the whole server), the preview
# tool then sees the port as dead and the browser falls back to chrome-error.
class Server(http.server.ThreadingHTTPServer):
    allow_reuse_address = True  # avoid "address already in use" on quick restarts
    daemon_threads = True       # don't let lingering request threads block exit


if __name__ == "__main__":
    with Server((HOST, PORT), NoCacheHandler) as httpd:
        host, port = httpd.server_address[:2]
        print(f"preview-server: no-store cache headers, {host}:{port} serving {DIRECTORY}")
        httpd.serve_forever()
