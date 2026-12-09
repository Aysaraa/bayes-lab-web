"""BayesLab web server.

Run:  python server.py   and open http://localhost:8000

Only the Python standard library is used for the server. The /api/... routes
call the real project code through bonus/api.py, all other paths serve the
files of the web/ folder.
"""

import argparse
import json
import mimetypes
import os
import threading
import traceback
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from bonus import api, lab

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(ROOT, "web")


def plotly_js():
    """plotly.min.js comes with the plotly Python package, so no CDN is needed."""
    import plotly
    return os.path.join(os.path.dirname(plotly.__file__), "package_data", "plotly.min.js")


def arg(q, name, kind=str, default=None):
    v = q.get(name, [None])[0]
    if v is None or v == "":
        return default
    return kind(v)


def route(path, q):
    """Return the JSON answer of an /api/... path."""
    if path == "/api/headline":
        return api.headline()
    if path == "/api/results":
        return api.results()
    if path == "/api/sensitivity":
        return api.sensitivity()
    if path == "/api/bo":
        problem = arg(q, "problem", str, "forrester")
        if problem not in ("forrester", "branin"):
            raise ValueError("problem must be forrester or branin")
        acq = arg(q, "acq", str, "ei")
        if acq not in ("ei", "lcb"):
            raise ValueError("acq must be ei or lcb")
        default_ls = 0.2 if problem == "forrester" else 1.0
        budget = min(arg(q, "budget", int, lab.DEFAULT_BUDGET[problem]), 60)
        n_init = min(max(arg(q, "n_init", int, lab.DEFAULT_N_INIT[problem]), 2), budget - 1)
        return api.bo_run(problem, acq, min(max(arg(q, "run", int, 0), 0), 29),
                          arg(q, "xi", float, 0.01), arg(q, "kappa", float, 2.0),
                          arg(q, "ls", float, default_ls), budget, n_init)
    if path == "/api/battle":
        problem = arg(q, "problem", str, "branin")
        if problem not in ("branin", "hartmann6"):
            raise ValueError("problem must be branin or hartmann6")
        return api.battle(problem, min(max(arg(q, "run", int, 0), 0), 29))
    if path == "/api/surface":
        return api.surface("branin")
    if path == "/api/eval":
        return api.evaluate(arg(q, "x1", float), arg(q, "x2", float))
    if path == "/api/ai":
        return api.ai_run(arg(q, "game", int, 0), min(max(arg(q, "tries", int, 8), 4), 20))
    if path == "/api/hint":
        # pts=x1,x2,f;x1,x2,f;...
        pts = [tuple(float(v) for v in p.split(",")) for p in arg(q, "pts", str, "").split(";") if p]
        if len(pts) < 2:
            raise ValueError("need at least two points")
        return api.hint(pts)
    if path == "/api/downloads":
        return api.downloads()
    if path == "/api/info":
        return api.run_info()
    raise KeyError(path)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=WEB, **kw)

    def end_headers(self):
        # always ask the server again, so a changed page or script is never stale
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):  # keep the terminal quiet, errors are printed below
        pass

    def send_json(self, code, obj):
        body = json.dumps(obj, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, path, download_name=None):
        with open(path, "rb") as fh:
            data = fh.read()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(path)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        if download_name:
            self.send_header("Content-Disposition", f'attachment; filename="{download_name}"')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path.startswith("/api/"):
            try:
                self.send_json(200, route(url.path, parse_qs(url.query)))
            except KeyError:
                self.send_json(404, {"error": "unknown route"})
            except (ValueError, TypeError) as e:
                self.send_json(400, {"error": str(e)})
            except Exception as e:  # show the error in the terminal, not only in the browser
                traceback.print_exc()
                self.send_json(500, {"error": str(e)})
            return
        if url.path == "/vendor/plotly.min.js":
            return self.send_file(plotly_js())
        if url.path.startswith("/files/"):
            path = api.download_path(os.path.basename(url.path))
            if path:
                return self.send_file(path, os.path.basename(path))
            return self.send_json(404, {"error": "unknown file"})
        super().do_GET()


def warm_up():
    """Compute the slow runs once in the background, so the pages open fast."""
    for job in (api.headline, api.results, api.sensitivity, lambda: api.surface("branin"),
                lambda: api.bo_run("forrester", "ei", 0, 0.01, 2.0, 0.2, 15, 4),
                lambda: api.battle("branin", 0), lambda: api.battle("hartmann6", 0)):
        try:
            job()
        except Exception:
            traceback.print_exc()


def main():
    parser = argparse.ArgumentParser(description="BayesLab web app")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()
    threading.Thread(target=warm_up, daemon=True).start()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"BayesLab is running at http://localhost:{args.port}  (Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
