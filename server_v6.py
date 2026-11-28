"""IPv6 loopback listener for ngrok's localhost upstream resolution."""
import socket
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent / "public-preview"


class IPv6Server(ThreadingHTTPServer):
    address_family = socket.AF_INET6


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        relative = unquote(urlsplit(path).path).lstrip("/") or "index.html"
        target = (ROOT / relative).resolve()
        if ROOT not in target.parents and target != ROOT:
            return str(ROOT / "index.html")
        if target.is_dir():
            target = target / "index.html"
        if not target.exists() and not Path(relative).suffix:
            target = ROOT / "index.html"
        return str(target)


if __name__ == "__main__":
    server = IPv6Server(("::1", 8000), Handler)
    print("Hikari IPv6 preview listening at http://[::1]:8000", flush=True)
    server.serve_forever()
