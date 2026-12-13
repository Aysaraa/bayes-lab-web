"""A real-world style use case: a 'self-driving lab' that mixes paint.

Autonomous labs use BO to choose the next experiment: a robot runs it, the
result is measured and BO picks the next recipe. Matching a target color by
mixing pigments is a classic demo of such labs. Every experiment costs paint
and time, so the goal is to get close to the target in few experiments.

We do not have a robot, so the mixing is simulated with a simple
Kubelka-Munk model (the standard model for opaque paint):

    x = (c, m, y)  amounts of cyan, magenta and yellow pigment, each in [0, 1],
                   added to one unit of white base paint
    K/S of the mix = weighted sum of the K/S of the pigments (per color channel)
    reflectance R  = 1 + K/S - sqrt((K/S)^2 + 2 K/S)

The objective is the color difference Delta E (CIE76, in CIELAB) between the
mixed color and the target. Delta E < 2.3 is about the smallest difference a
human eye can see. The BO loop and Random Search are the group code.
"""

from functools import lru_cache

import numpy as np

from bonus import paths  # noqa: F401  (puts project_code on sys.path)
from benchmarks.benchmark import Benchmark

BOUNDS = [[0.0, 1.0]] * 3
NAMES = ["cyan", "magenta", "yellow"]
JND = 2.3  # just noticeable difference in CIE76 Delta E

# K/S of each pigment in the red, green and blue channel (absorption / scattering).
# A real pigment also absorbs a bit outside its main band, which makes the mixing nonlinear.
KS_PIGMENT = np.array([
    [9.0, 0.55, 0.12],   # cyan: absorbs red
    [0.25, 7.5, 0.9],    # magenta: absorbs green
    [0.05, 0.35, 11.0],  # yellow: absorbs blue
])
KS_WHITE = np.array([0.012, 0.012, 0.015])
STRENGTH = 1.6  # how strong the pigments are compared to the white base


def mix(x):
    """Linear RGB reflectance (0..1) of the paint made with amounts x = (c, m, y)."""
    x = np.clip(np.asarray(x, dtype=float), 0.0, 1.0)
    w = 1.0 + x.sum()
    ks = KS_WHITE / w + STRENGTH * (x @ KS_PIGMENT) / w
    return 1.0 + ks - np.sqrt(ks ** 2 + 2.0 * ks)


def srgb(lin):
    lin = np.clip(lin, 0.0, 1.0)
    return np.where(lin <= 0.0031308, 12.92 * lin, 1.055 * lin ** (1 / 2.4) - 0.055)


def linear(rgb):
    rgb = np.asarray(rgb, dtype=float)
    return np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)


def lab(lin):
    """Linear sRGB -> CIELAB (D65)."""
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = M @ np.asarray(lin, dtype=float) / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.array([116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])])


def hex_color(lin):
    r, g, b = (np.round(srgb(lin) * 255)).astype(int)
    return f"#{r:02x}{g:02x}{b:02x}"


def parse_hex(h):
    h = h.lstrip("#")
    if len(h) != 6:
        raise ValueError("color must look like #rrggbb")
    return linear([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def delta_e(x, target_lab):
    return float(np.linalg.norm(lab(mix(x)) - target_lab))


@lru_cache(maxsize=1)
def _grid(n=26):
    g = np.linspace(0, 1, n)
    X = np.array(np.meshgrid(g, g, g, indexing="ij")).reshape(3, -1).T
    L = np.array([lab(mix(x)) for x in X])
    return X, L


@lru_cache(maxsize=64)
def problem(target_hex):
    """The color matching task for one target as a group Benchmark.

    f_min is the smallest Delta E any recipe can reach (some targets cannot be
    mixed exactly from these pigments), found by a grid and a local polish.
    """
    from scipy.optimize import minimize
    t = lab(parse_hex(target_hex))
    X, L = _grid()
    i = int(np.argmin(np.linalg.norm(L - t, axis=1)))
    res = minimize(lambda x: delta_e(x, t), X[i], method="L-BFGS-B", bounds=BOUNDS)
    best = res.x if res.fun < delta_e(X[i], t) else X[i]
    return Benchmark("paint", BOUNDS, delta_e(best, t), [best], lambda x: delta_e(x, t))


def reachable(n=40, seed=7):
    """Colorful targets that can be mixed exactly (for the 'random target' button)."""
    rng = np.random.default_rng(seed)
    out = []
    while len(out) < n:
        x = rng.uniform(0, 1, 3) ** 1.6  # small amounts more often: brighter colors
        L, a, b = lab(mix(x))
        if np.hypot(a, b) > 28:  # skip the muddy, almost gray mixes
            out.append(hex_color(mix(x)))
    return out
