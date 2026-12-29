"""Run the small Chromium release gate against built files, not Astro dev."""
import functools
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
from urllib.parse import urlsplit
from html.parser import HTMLParser

root = Path(sys.argv[1] if len(sys.argv) > 1 else "dist").resolve()
# Derive the actual mount from a built resource, not the canonical URL:
# nested previews have a different mount than the public site.


class Mount(HTMLParser):
    base = None

    def handle_starttag(self, tag, attrs):
        href = dict(attrs).get("href") or ""
        if tag == "link" and href.endswith("/citation.bib"):
            self.base = urlsplit(href).path.removesuffix("citation.bib")


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


mount = Mount()
mount.feed((root / "index.html").read_text())
assert mount.base and mount.base.startswith("/") and ".." not in mount.base.split("/")
with tempfile.TemporaryDirectory() as tmp:
    target = Path(tmp) / mount.base.strip("/")
    if target != Path(tmp):
        target.parent.mkdir(parents=True, exist_ok=True)
        target.symlink_to(root, target_is_directory=True)
    handler = functools.partial(QuietHandler, directory=tmp if target != Path(tmp) else root)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}{mount.base}"
        try:
            for name in ("theme", "section-navigation", "arrival-network", "odometry"):
                subprocess.run(["node", f"tools/check-{name}.mjs"], check=True,
                               env={**os.environ, "SITE_URL": url})
        finally:
            server.shutdown()
