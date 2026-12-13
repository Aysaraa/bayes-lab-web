"""BayesLab web server.

Run:  python server.py   and open http://localhost:8000

Only the Python standard library is used for the server. The /api/... routes
call the real project code through bonus/api.py, all other paths serve the
files of the web/ folder.

On a server (see the Dockerfile) these environment variables are read:
  HOST, PORT          where to listen (the container uses 0.0.0.0:8000)
  TRUST_PROXY=1       take the client address from X-Forwarded-For, set this
                      only behind a reverse proxy (Coolify's Traefik)
  RATE_PER_MIN        API requests per minute for one client (default 600)
  HEAVY_PER_MIN       new 30-seed summaries per minute for one client (default 12)
  MAX_JOBS            BO runs computed at the same time (default: CPU count, at least 2)
  SITE_URL            public address for the link preview, like https://example.com
                      (default: taken from the request)
"""

import argparse
import gzip
import json
import math
import mimetypes
import os
import re
import threading
import time
import traceback
from collections import OrderedDict
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

# The matrices here are small (at most a few hundred rows). With many BLAS
# threads they were up to 60x slower on our laptops, so one thread is used.
for _name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(_name, "1")

from bonus import api, lab  # noqa: E402  (after the thread setting)

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(ROOT, "web")


GZIP_TYPES = ("application/json", "text/javascript", "application/javascript", "text/css", "text/html", "image/svg+xml")
_gz_cache = {}  # (path, mtime) -> gzipped bytes, so plotly.min.js is compressed only once


def gzipped(data, key=None):
    if key is None:
        return gzip.compress(data, 6)
    if key not in _gz_cache:
        _gz_cache[key] = gzip.compress(data, 6)
    return _gz_cache[key]


def plotly_js():
    """plotly.min.js comes with the plotly Python package, so no CDN is needed."""
    import plotly
    return os.path.join(os.path.dirname(plotly.__file__), "package_data", "plotly.min.js")


def arg(q, name, kind=str, default=None):
    v = q.get(name, [None])[0]
    if v is None or v == "":
        return default
    v = kind(v)
    if kind is float and not math.isfinite(v):
        raise ValueError(f"{name} must be a finite number")
    return v


def clamp(v, lo, hi):
    return min(max(v, lo), hi)


def one_of(v, allowed, name):
    if v not in allowed:
        raise ValueError(f"{name} must be one of {', '.join(str(a) for a in allowed)}")
    return v


# The values the pages can ask for. Keeping the inputs to these sets keeps the
# number of different runs (and the size of the caches) small.
XI_VALUES = (0.0, 0.001, 0.01, 0.1, 1.0)
KAPPA_VALUES = (0.5, 1.0, 2.0, 4.0, 8.0)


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
        budget = clamp(arg(q, "budget", int, lab.DEFAULT_BUDGET[problem]), 4, 60)
        n_init = clamp(arg(q, "n_init", int, lab.DEFAULT_N_INIT[problem]), 2, budget - 1)
        ls = round(clamp(arg(q, "ls", float, default_ls), 0.05, 2.0) * 20) / 20  # steps of 0.05, like the slider
        return api.bo_run(problem, acq, clamp(arg(q, "run", int, 0), 0, 29),
                          one_of(arg(q, "xi", float, 0.01), XI_VALUES, "xi"),
                          one_of(arg(q, "kappa", float, 2.0), KAPPA_VALUES, "kappa"),
                          ls, budget, n_init)
    if path == "/api/battle":
        problem = arg(q, "problem", str, "branin")
        if problem not in ("branin", "hartmann6"):
            raise ValueError("problem must be branin or hartmann6")
        return api.battle(problem, min(max(arg(q, "run", int, 0), 0), 29))
    if path == "/api/drawn":
        # y=v0,v1,...: heights of the drawn curve on an even grid over [0, 1]
        values = [float(v) for v in arg(q, "y", str, "").split(",") if v]
        if not 20 <= len(values) <= 400 or not all(map(math.isfinite, values)):
            raise ValueError("the curve needs 20 to 400 finite values")
        budget = min(max(arg(q, "budget", int, 12), 6), 30)
        return api.drawn(values, budget, min(max(arg(q, "n_init", int, 3), 2), budget - 2),
                         min(max(arg(q, "run", int, 0), 0), 29))
    if path == "/api/tune":
        return api.tune_run(min(max(arg(q, "run", int, 0), 0), 29))
    if path == "/api/tune_summary":
        return api.tune_summary()
    if path.startswith("/api/flight"):
        from bonus import flight
        course = q.get("course", ["alps"])[0]
        if course not in flight.COURSES:
            raise ValueError("unknown course")
        if path == "/api/flight_course":
            return flight.course_info(course)
        budget = arg(q, "budget", int, 20)
        if budget not in (15, 20, 30):
            raise ValueError("budget must be 15, 20 or 30")
        run = min(max(arg(q, "run", int, 0), 0), 29)
        if path == "/api/flight_summary":
            return api.flight_summary(course, budget)
        if path == "/api/flight_transfer":
            return api.flight_transfer(course, budget, run)
        if path == "/api/flight":
            return api.flight_run(course, budget, run)
    if path == "/api/paint_presets":
        return api.paint_presets()
    if path in ("/api/paint", "/api/paint_summary"):
        target = arg(q, "target", str, "#59905b").lower()
        if len(target) != 7 or not target.startswith("#") or any(c not in "0123456789abcdef" for c in target[1:]):
            raise ValueError("target must look like #rrggbb")
        budget = arg(q, "budget", int, 25)
        if budget not in (15, 25, 40):
            raise ValueError("budget must be 15, 25 or 40")
        if path == "/api/paint_summary":
            return api.paint_summary(target, budget)
        return api.paint_run(target, budget, min(max(arg(q, "run", int, 0), 0), 29))
    if path == "/api/acq":
        return api.acq_lab(clamp(arg(q, "step", int, 0), 0, 100))
    if path == "/api/surface":
        return api.surface("branin")
    if path == "/api/eval":
        return api.evaluate(arg(q, "x1", float), arg(q, "x2", float))
    if path == "/api/ai":
        return api.ai_run(clamp(arg(q, "game", int, 0), 0, 999), clamp(arg(q, "tries", int, 8), 4, 20))
    if path == "/api/hint":
        # pts=x1,x2,f;x1,x2,f;...
        pts = [tuple(float(v) for v in p.split(",")) for p in arg(q, "pts", str, "").split(";") if p]
        if not 2 <= len(pts) <= 40 or any(len(p) != 3 or not all(map(math.isfinite, p)) for p in pts):
            raise ValueError("need 2 to 40 points of three numbers")
        return api.hint(pts)
    if path == "/api/downloads":
        return api.downloads()
    if path == "/api/info":
        return api.run_info()
    raise KeyError(path)


# ------------------------------------------------------------------ limits
# Every BO run takes real CPU time, so a public server needs a few limits:
# a request budget per client, a smaller one for the 30-seed summaries, and a
# cap on how many runs are computed at the same time.
RATE_PER_MIN = int(os.environ.get("RATE_PER_MIN", 600))
HEAVY_PER_MIN = int(os.environ.get("HEAVY_PER_MIN", 12))
MAX_JOBS = int(os.environ.get("MAX_JOBS", max(2, os.cpu_count() or 2)))
TRUST_PROXY = os.environ.get("TRUST_PROXY", "") == "1"

# answers that are cheap (stored results or a single function value) skip the job cap
LIGHT = {"/api/headline", "/api/results", "/api/sensitivity", "/api/info", "/api/downloads",
         "/api/paint_presets", "/api/flight_course", "/api/eval", "/api/tune_summary"}
HEAVY = {"/api/flight_summary", "/api/paint_summary"}
jobs = threading.BoundedSemaphore(MAX_JOBS)


class RateLimiter:
    """Token buckets per client address: `per_min` requests a minute, with bursts up to `burst`."""

    def __init__(self, per_min, burst):
        self.rate, self.burst = per_min / 60.0, burst
        self.buckets, self.lock, self.last_sweep = {}, threading.Lock(), time.monotonic()

    def allow(self, key):
        now = time.monotonic()
        with self.lock:
            if now - self.last_sweep > 300:  # forget clients that were quiet for a while
                self.buckets = {k: v for k, v in self.buckets.items() if now - v[1] < 600}
                self.last_sweep = now
            tokens, seen = self.buckets.get(key, (self.burst, now))
            tokens = min(self.burst, tokens + (now - seen) * self.rate)
            if tokens < 1:
                self.buckets[key] = (tokens, now)
                return False, (1 - tokens) / self.rate
            self.buckets[key] = (tokens - 1, now)
            return True, 0.0


api_limit = RateLimiter(RATE_PER_MIN, max(20, RATE_PER_MIN // 2))
heavy_limit = RateLimiter(HEAVY_PER_MIN, max(2, HEAVY_PER_MIN // 2))

class Answers:
    """Keeps finished answers, and lets equal requests share one computation.

    Every route gives the same answer for the same query (the seeds are fixed).
    When a whole class opens the same page, the run is computed once and the
    other visitors wait for that result.
    """

    def __init__(self, size=200):
        self.size, self.done, self.running, self.lock = size, OrderedDict(), {}, threading.Lock()

    def get(self, key):
        with self.lock:
            if key in self.done:
                self.done.move_to_end(key)
                return self.done[key]
        return None

    def start(self, key):
        """(True, event) for the request that has to compute, (False, event) for the ones that wait."""
        with self.lock:
            if key in self.running:
                return False, self.running[key]
            self.running[key] = threading.Event()
            return True, self.running[key]

    def finish(self, key, body=None):
        with self.lock:
            if body is not None:
                self.done[key] = (body, gzip.compress(body, 6))
                while len(self.done) > self.size:
                    self.done.popitem(last=False)
            self.running.pop(key).set()


answers = Answers()
BUSY = "the server is busy with other runs, please try again"
SITE_URL = os.environ.get("SITE_URL", "").rstrip("/")

# Content-Security-Policy: everything comes from this server, except the fonts.
# Plotly's 3D charts build their WebGL code at run time, so 'unsafe-eval' is needed.
CSP = ("default-src 'self'; script-src 'self' 'unsafe-eval'; "
       "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; "
       "img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; "
       "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'")
SECURITY_HEADERS = (("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "strict-origin-when-cross-origin"),
                    ("X-Frame-Options", "DENY"), ("Content-Security-Policy", CSP),
                    ("Permissions-Policy", "camera=(), microphone=(), geolocation=()"))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=WEB, **kw)

    cache = "no-cache"  # always ask the server again, so a changed page or script is never stale
    timeout = 30  # seconds; a client that stops sending in the middle of a request is dropped
    server_version = "BayesLab"
    sys_version = ""

    def end_headers(self):
        self.send_header("Cache-Control", self.cache)
        for k, v in SECURITY_HEADERS:
            self.send_header(k, v)
        super().end_headers()

    def client(self):
        """The client address; behind a proxy the last X-Forwarded-For entry is the one the proxy saw."""
        if TRUST_PROXY:
            fwd = self.headers.get("X-Forwarded-For", "")
            if fwd:
                return fwd.split(",")[-1].strip()
        return self.client_address[0]

    def log_message(self, fmt, *args):  # keep the terminal quiet, errors are printed below
        pass

    def wants_gzip(self, ctype, size):
        return size > 1024 and ctype.split(";")[0] in GZIP_TYPES and "gzip" in self.headers.get("Accept-Encoding", "")

    def send_body(self, data, ctype, key=None, extra=(), packed=False):
        gz = packed or self.wants_gzip(ctype, len(data))
        if gz and not packed:
            data = gzipped(data, key)
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if gz:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        for k, v in extra:
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def send_json(self, code, obj, extra=()):
        body = json.dumps(obj, separators=(",", ":")).encode()
        if code == 200:
            return self.send_body(body, "application/json")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        for k, v in extra:
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def too_many(self, wait, text):
        self.send_json(429, {"error": text}, [("Retry-After", str(max(1, math.ceil(wait))))])

    def answer_api(self, url):
        who = self.client()
        ok, wait = api_limit.allow(who)
        if not ok:
            return self.too_many(wait, "too many requests, please wait a moment")
        q = parse_qs(url.query)
        if url.path in LIGHT:
            return self.run_route(url.path, q)
        key = url.path + "?" + "&".join(f"{k}={v[0]}" for k, v in sorted(q.items()))
        until = time.monotonic() + 60
        while True:
            known = answers.get(key)
            if known:
                return self.send_answer(*known)
            mine, event = answers.start(key)
            if mine:
                break
            if not event.wait(max(0, until - time.monotonic())):
                return self.send_json(503, {"error": BUSY}, [("Retry-After", "10")])
        body = None
        try:
            known = answers.get(key)  # it may have been finished between the two steps above
            if known:
                return self.send_answer(*known)
            if url.path in HEAVY:
                ok, wait = heavy_limit.allow(who)
                if not ok:
                    return self.too_many(wait, f"too many 30-seed tests, please wait {math.ceil(wait)} s")
            if not jobs.acquire(timeout=45):
                return self.send_json(503, {"error": BUSY}, [("Retry-After", "10")])
            try:
                result = self.compute(url.path, q)
            finally:
                jobs.release()
            if result is not None:
                body = json.dumps(result, separators=(",", ":")).encode()
        finally:
            answers.finish(key, body)
        if body is not None:
            self.send_answer(*answers.get(key) or (body, None))

    def compute(self, path, q):
        """The answer of a route, or None after an error answer was sent."""
        try:
            return route(path, q)
        except KeyError:
            self.send_json(404, {"error": "unknown route"})
        except (ValueError, TypeError) as e:
            self.send_json(400, {"error": str(e)})
        except Exception:  # the details go to the server log, not to the browser
            traceback.print_exc()
            self.send_json(500, {"error": "the run failed on the server"})
        return None

    def run_route(self, path, q):
        result = self.compute(path, q)
        if result is not None:
            self.send_json(200, result)

    def send_answer(self, body, packed):
        if packed and self.wants_gzip("application/json", len(body)):
            return self.send_body(packed, "application/json", packed=True)
        self.send_body(body, "application/json")

    def send_file(self, path, download_name=None, max_age=0):
        """A file with Last-Modified, a 304 answer when it did not change, and gzip for text."""
        st = os.stat(path)
        modified = self.date_time_string(int(st.st_mtime))
        if max_age:
            self.cache = f"public, max-age={max_age}"
        if self.headers.get("If-Modified-Since") == modified:
            self.send_response(304)
            self.end_headers()
            return
        with open(path, "rb") as fh:
            data = fh.read()
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype.endswith("javascript"):
            ctype += "; charset=utf-8"
        extra = [("Last-Modified", modified)]
        if download_name:
            extra.append(("Content-Disposition", f'attachment; filename="{download_name}"'))
        self.send_body(data, ctype, (path, st.st_mtime), extra)

    def send_index(self):
        """index.html with the full address of the preview image (chat apps ignore relative ones)."""
        origin, host = SITE_URL, self.headers.get("Host", "")
        if not origin and re.fullmatch(r"[A-Za-z0-9.-]+(:\d+)?", host):
            https = TRUST_PROXY and self.headers.get("X-Forwarded-Proto", "").startswith("https")
            origin = ("https://" if https else "http://") + host
        with open(os.path.join(WEB, "index.html"), encoding="utf-8") as fh:
            page = fh.read()
        self.send_body(page.replace('content="/img/', f'content="{origin}/img/').encode(), "text/html; charset=utf-8")

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/healthz":  # for the container health check
            return self.send_json(200, {"ok": True})
        if url.path.startswith("/api/"):
            return self.answer_api(url)
        if url.path == "/vendor/plotly.min.js":
            return self.send_file(plotly_js(), max_age=7 * 24 * 3600)  # fixed by the installed plotly version
        if url.path.startswith("/files/"):
            path = api.download_path(os.path.basename(url.path))
            if path:
                return self.send_file(path, os.path.basename(path))
            return self.send_json(404, {"error": "unknown file"})
        path = self.translate_path(url.path)
        if os.path.isdir(path):
            path = os.path.join(path, "index.html")
        if not path.startswith(WEB + os.sep) or not os.path.isfile(path):
            return self.send_json(404, {"error": "not found"})
        if path == os.path.join(WEB, "index.html"):
            return self.send_index()
        self.send_file(path)


def warm_up():
    """Compute the slow runs once in the background, so the pages open fast."""
    for job in (api.headline, api.results, api.sensitivity, lambda: api.surface("branin"),
                lambda: api.bo_run("forrester", "ei", 0, 0.01, 2.0, 0.2, 15, 4),
                lambda: api.bo_run("branin", "ei", 0, 0.01, 2.0, 1.0, lab.DEFAULT_BUDGET["branin"], lab.DEFAULT_N_INIT["branin"]),
                lambda: api.battle("branin", 0), lambda: api.battle("hartmann6", 0),
                api.paint_presets, lambda: api.paint_run("#59905b", 25, 0),
                lambda: api.paint_summary("#59905b", 25),
                lambda: api.flight_run("alps", 20, 0), lambda: api.flight_summary("alps", 20),
                lambda: api.flight_run("hills", 20, 0), lambda: api.flight_run("canyon", 20, 0),
                lambda: api.flight_transfer("alps", 20, 0),
                lambda: api.acq_lab(6), lambda: api.tune_run(0), api.tune_summary):
        try:
            job()
        except Exception:
            traceback.print_exc()


def main():
    parser = argparse.ArgumentParser(description="BayesLab web app")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8000)))
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    args = parser.parse_args()
    threading.Thread(target=warm_up, daemon=True).start()
    ThreadingHTTPServer.daemon_threads = True
    ThreadingHTTPServer.request_queue_size = 64
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"BayesLab is running at http://localhost:{args.port}  (Ctrl+C to stop)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
