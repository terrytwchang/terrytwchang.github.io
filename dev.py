#!/usr/bin/env python3
"""Zero-dependency local dev server with quiet file watching and auto-reload.

Run from the project folder with ``python3 dev.py`` and open localhost:8000.
The browser reloads when a project file changes. The terminal stays quiet
during normal browser requests and reports only changes and reloads.
"""

import functools
import hashlib
import http.server
import io
import os
import sys
import threading
import time
import urllib.parse


ROOT = os.path.dirname(os.path.abspath(__file__))
IGNORE_DIRS = {".git", "__pycache__", "node_modules"}
POLL_SECONDS = 0.35

RESET = "\033[0m"
DIM = "\033[2m"
CYAN = "\033[36m"
GREEN = "\033[32m"
YELLOW = "\033[33m"
RED = "\033[31m"
WHITE = "\033[97m"
BLACK = "\033[30m"
BG_GREEN = "\033[42m"
BG_BRIGHT_GREEN = "\033[102m"
BG_RED = "\033[41m"
BG_BRIGHT_RED = "\033[101m"
BG_BLUE = "\033[44m"
BG_BRIGHT_BLUE = "\033[104m"
BG_YELLOW = "\033[43m"
BG_BRIGHT_YELLOW = "\033[103m"
BG_CYAN = "\033[46m"
BG_BRIGHT_CYAN = "\033[106m"

RELOAD_SCRIPT = b"""<script>
(function () {
  var version = null;
  function checkForChanges() {
    fetch('/__stamp', { cache: 'no-store' })
      .then(function (response) { return response.text(); })
      .then(function (nextVersion) {
        if (version !== null && nextVersion !== version) {
          fetch('/__reload-ack', { cache: 'no-store' }).catch(function () {});
          window.location.reload();
          return;
        }
        version = nextVersion;
      })
      .catch(function () {});
  }
  checkForChanges();
  setInterval(checkForChanges, 700);
})();
</script>"""


def file_snapshot():
    """Return a map of watched paths to their modification signature."""
    files = {}
    for base, dirs, names in os.walk(ROOT):
        dirs[:] = sorted(d for d in dirs if d not in IGNORE_DIRS)
        for name in names:
            path = os.path.join(base, name)
            try:
                info = os.stat(path)
            except OSError:
                continue
            files[os.path.relpath(path, ROOT)] = (info.st_mtime_ns, info.st_size)
    return files


def snapshot_token(files):
    digest = hashlib.sha1()
    for path, signature in sorted(files.items()):
        digest.update(path.encode("utf-8", "replace"))
        digest.update(repr(signature).encode("ascii"))
    return digest.hexdigest()


state = {"files": file_snapshot(), "token": "", "lock": threading.Lock()}
state["token"] = snapshot_token(state["files"])

terminal_lock = threading.RLock()
notification = {
    "lines": 0,
    "title": "",
    "message": "",
    "color": WHITE,
    "generation": 0,
    "timer": None,
    "pulse_timer": None,
    "pulse": False,
    "frame": 0,
}


def now():
    return time.strftime("%H:%M:%S")


def clear_terminal():
    """Clear the visible terminal and its scrollback for a clean restart."""
    sys.stdout.write("\033[2J\033[3J\033[H")
    sys.stdout.flush()


def restart_after_dev_change():
    """Reload this process when the server's own code has been edited."""
    with terminal_lock:
        clear_notification_locked()
        clear_terminal()
        print(f"{YELLOW}╭────────────────────────────────────────────╮{RESET}")
        print(f"{YELLOW}│{RESET} {WHITE}DEV.PY UPDATED{RESET}                           {YELLOW}│{RESET}")
        print(f"{YELLOW}│{RESET} {DIM}Restarting the dev server with a clean log...{RESET} {YELLOW}│{RESET}")
        print(f"{YELLOW}╰────────────────────────────────────────────╯{RESET}", flush=True)
    time.sleep(0.45)
    os.execv(sys.executable, [sys.executable, *sys.argv])


def clear_notification_locked():
    """Erase the transient notification without disturbing normal logs."""
    if not notification["lines"]:
        return

    for index in range(notification["lines"]):
        sys.stdout.write("\r\033[2K")
        if index < notification["lines"] - 1:
            sys.stdout.write("\033[1B")
    sys.stdout.write(f"\033[{notification['lines'] - 1}A")
    sys.stdout.flush()
    notification["lines"] = 0


def render_notification_locked():
    title = notification["title"]
    message = notification["message"]
    colors = (
        (BG_GREEN, BG_BRIGHT_GREEN, BLACK),
        (BG_RED, BG_BRIGHT_RED, WHITE),
        (BG_BLUE, BG_BRIGHT_BLUE, WHITE),
        (BG_YELLOW, BG_BRIGHT_YELLOW, BLACK),
        (BG_CYAN, BG_BRIGHT_CYAN, BLACK),
    )
    normal_background, bright_background, text_color = colors[
        notification["frame"] % len(colors)
    ]
    background = bright_background if notification["pulse"] else normal_background
    width = max(76, len(title) + 18, len(message) + 18)
    inner = width - 2
    top = f"╔{'═' * inner}╗"
    divider = f"╠{'═' * inner}╣"
    blank = f"║{' ' * inner}║"
    glyphs = ("◐", "◓", "◑", "◒")
    glyph = glyphs[notification["frame"] % len(glyphs)]
    title_line = f"║{(f'{glyph}  {title}  {glyph}').center(inner)}║"
    message_line = f"║{message.center(inner)}║"
    applied_line = f"║{'✓  CHANGES APPLIED  •  BROWSER UPDATED'.center(inner)}║"
    bottom = f"╚{'═' * inner}╝"

    for item in (
        top,
        blank,
        title_line,
        divider,
        message_line,
        applied_line,
        divider,
        blank,
        bottom,
    ):
        print(f"{background}{text_color}{item}{RESET}")
    sys.stdout.write("\033[9A")
    sys.stdout.flush()
    notification["lines"] = 9


def show_notification(title, message, color=CYAN):
    """Show a prominent alert, replacing it automatically after four seconds."""
    with terminal_lock:
        clear_notification_locked()
        notification["title"] = title
        notification["message"] = message
        notification["color"] = color
        notification["pulse"] = False
        notification["frame"] = 0
        notification["generation"] += 1
        generation = notification["generation"]

        if notification["timer"]:
            notification["timer"].cancel()
        if notification["pulse_timer"]:
            notification["pulse_timer"].cancel()

        render_notification_locked()

        def expire():
            with terminal_lock:
                if notification["generation"] == generation:
                    clear_notification_locked()

        def pulse():
            with terminal_lock:
                if notification["generation"] != generation or not notification["lines"]:
                    return
                clear_notification_locked()
                notification["pulse"] = not notification["pulse"]
                notification["frame"] += 1
                render_notification_locked()
                notification["pulse_timer"] = threading.Timer(0.22, pulse)
                notification["pulse_timer"].daemon = True
                notification["pulse_timer"].start()

        notification["timer"] = threading.Timer(4, expire)
        notification["timer"].daemon = True
        notification["timer"].start()
        notification["pulse_timer"] = threading.Timer(0.22, pulse)
        notification["pulse_timer"].daemon = True
        notification["pulse_timer"].start()


def line(label, message, color=WHITE):
    with terminal_lock:
        was_visible = bool(notification["lines"])
        if was_visible:
            clear_notification_locked()
        print(f"{DIM}{now()}{RESET}  {color}{label:<9}{RESET} {message}", flush=True)
        if was_visible:
            render_notification_locked()


def watch():
    while True:
        time.sleep(POLL_SECONDS)
        current = file_snapshot()
        with state["lock"]:
            previous = state["files"]
            if current == previous:
                continue
            state["files"] = current
            state["token"] = snapshot_token(current)

        added = sorted(set(current) - set(previous))
        removed = sorted(set(previous) - set(current))
        modified = sorted(
            path for path in set(current) & set(previous)
            if current[path] != previous[path]
        )

        if "dev.py" in added or "dev.py" in modified:
            restart_after_dev_change()
            return

        for label, paths, color in (
            ("ADDED", added, GREEN),
            ("UPDATED", modified, YELLOW),
            ("REMOVED", removed, RED),
        ):
            for path in paths:
                line(label, path.replace(os.sep, "/"), color)


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format_string, *args):
        # Normal GET/HEAD traffic is intentionally silent.
        pass

    def log_error(self, format_string, *args):
        # Browsers periodically probe optional files (favicons, DevTools
        # metadata, and similar resources). Keep those harmless 404s quiet.
        if args and args[0] == 404:
            return
        line("ERROR", format_string % args, RED)

    def do_GET(self):
        route = urllib.parse.urlsplit(self.path).path
        if route == "/__stamp":
            with state["lock"]:
                body = state["token"].encode("ascii")
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if route == "/__reload-ack":
            line("RELOADED", "Browser acknowledged the change.", GREEN)
            show_notification("RELOADED", "Browser updated successfully", GREEN)
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self.end_headers()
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
            with open(path, "rb") as file_handle:
                body = file_handle.read()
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


def print_startup(port):
    width = 60
    inner = width - 2

    def row(content, color=WHITE):
        padded = f"  {content}".ljust(inner)
        print(f"{CYAN}│{RESET}{color}{padded[:inner]}{RESET}{CYAN}│{RESET}")

    print(f"{CYAN}╭{'─' * inner}╮{RESET}")
    row("MY WEBSITE  /  DEV CONSOLE", WHITE)
    print(f"{CYAN}├{'─' * inner}┤{RESET}")
    row(f"● LIVE       http://localhost:{port}", GREEN)
    row("↻ AUTO-RELOAD  browser refresh on file change", CYAN)
    row("◌ WATCHING    project files + dev.py self-restart", YELLOW)
    row("⌃ EXIT        Ctrl+C", DIM)
    print(f"{CYAN}╰{'─' * inner}╯{RESET}", flush=True)
    print()


def main():
    try:
        port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    except ValueError:
        print("Usage: python3 dev.py [port]", file=sys.stderr)
        raise SystemExit(2)

    clear_terminal()
    threading.Thread(target=watch, daemon=True).start()
    handler = functools.partial(Handler, directory=ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        print_startup(port)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print()
            line("STOPPED", "Development server stopped.", DIM)


if __name__ == "__main__":
    main()
