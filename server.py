import json
import mimetypes
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from workflow import ROOT, config, run

ACTIVE = threading.Lock()
FILES = {"/": "index.html", "/app.js": "app.js", "/style.css": "style.css"}

class Handler(BaseHTTPRequestHandler):
    def reply(self, code, data, mime):
        self.send_response(code)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/config":
            try:
                cfg = config()
                data = {k: cfg[k] for k in ("mode", "roles", "models")}
                return self.reply(200, json.dumps(data).encode(), "application/json")
            except (KeyError, ValueError, OSError):
                return self.send_error(500, "Invalid config.json")
        if path not in FILES:
            return self.send_error(404)
        name = FILES[path]
        self.reply(200, (ROOT / "web" / name).read_bytes(), mimetypes.guess_type(name)[0])

    def do_POST(self):
        if self.path != "/api/run":
            return self.send_error(404)
        hosts = {f"{host}:{self.server.server_port}" for host in ("localhost", "127.0.0.1")}
        if self.headers.get("Host") not in hosts or self.headers.get("Origin") not in {None, *("http://" + h for h in hosts)}:
            return self.send_error(403)
        if self.headers.get_content_type() != "application/json":
            return self.send_error(415)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 65536:
                return self.send_error(413)
            task = json.loads(self.rfile.read(size))["task"].strip()
            if not 1 <= len(task) <= 4000:
                raise ValueError()
        except (KeyError, AttributeError, TypeError, ValueError):
            return self.send_error(400, "Task must be 1 to 4000 characters")
        if not ACTIVE.acquire(blocking=False):
            return self.send_error(409, "A task is already running")
        lock = threading.Lock()
        def emit(event):
            with lock:
                self.wfile.write(json.dumps(event).encode() + b"\n")
                self.wfile.flush()
        try:
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
            self.end_headers()
            run(task, config(), emit)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:
            emit({"error": str(exc) if isinstance(exc, ValueError) else "Configuration or model response error. Check the configuration."})
        finally:
            ACTIVE.release()

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
        print(f"Prism is running at http://127.0.0.1:{port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
