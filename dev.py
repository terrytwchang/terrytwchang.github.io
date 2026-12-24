#!/usr/bin/env python3
"""Tiny zero-dependency dev server with auto-reload.

Usage:
    python3 dev.py            # http://localhost:8000
    python3 dev.py 8080       # custom port

Serves this folder and injects a small script into every HTML page.
The script polls /__stamp and reloads the page as soon as any file in
the folder changes, so edits show up without touching the browser.
Stop it with Ctrl+C.
"""

import functools
import http.server
import io
import os
import sys
import threading
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
IGNORE_DIRS = {".git", "__pycache__", "node_modules"}

RELOAD_SCRIPT = b"""<script>
(function () {
  var v = null;
  setInterval(function () {
    fetch('/__stamp', { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function (s) {
        if (v !== null && s !== v) { location.reload(); }
        v = s;
      })
      .catch(function () {});
  }, 700);
})();
</script>"""


def snapshot():
    """Newest modification time of every file in the folder."""
    stamp = 0.0
    for base, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
        for name in files:
            try:
                stamp = max(stamp, os.path.getmtime(os.path.join(base, name)))
            except OSError:
                pass
    return stamp


state = {"stamp": snapshot()}


def watch():
    while True:
        time.sleep(0.5)
        new = snapshot()
        if new != state["stamp"]:
            state["stamp"] = new


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?")[0] == "/__stamp":
            body = ("%.6f" % state["stamp"]).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_head(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            path = os.path.join(path, "index.html")
        if path.endswith(".html") and os.path.isfile(path):
            with open(path, "rb") as fh:
                body = fh.read()
            if b"</body>" in body:
                body = body.replace(b"</body>", RELOAD_SCRIPT + b"</body>")
            else:
                body += RELOAD_SCRIPT
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return io.BytesIO(body)
        return super().send_head()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    threading.Thread(target=watch, daemon=True).start()
    handler = functools.partial(Handler, directory=ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        print("Serving %s at http://localhost:%d  (auto-reload on)" % (ROOT, port))
        print("Press Ctrl+C to stop.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
