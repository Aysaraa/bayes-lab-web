"""Latin hypercube sampling for the initial points of Bayesian optimization.

Our own NumPy implementation (no scipy.stats.qmc), so that all randomness
comes only from the ``rng`` argument and every run is reproducible.
"""
from __future__ import annotations

import numpy as np

__all__ = ["latin_hypercube"]


def latin_hypercube(n: int, bounds, rng: np.random.Generator) -> np.ndarray:
    """Return ``n`` Latin hypercube points inside ``bounds``.

    Every variable range is cut into ``n`` equal intervals and every interval
    gets exactly one point, at a uniform random position inside it. The
    order of the intervals is shuffled independently for every variable, so
    the points are spread over each variable but not placed on a diagonal.

    Parameters
    ----------
    n : int
        Number of points (>= 1).
    bounds : array-like, shape (dim, 2)
        Each row is [low, high] with low < high.
    rng : np.random.Generator
        The only source of randomness.

    Returns
    -------
    np.ndarray, shape (n, dim), float64, in the ``bounds`` scale (not [0, 1]).
    """
    if isinstance(n, bool) or not isinstance(n, (int, np.integer)) or n < 1:
        raise ValueError(f"n must be a positive integer, got {n!r}")
    bounds = np.asarray(bounds, dtype=np.float64)
    if bounds.ndim != 2 or bounds.shape[1] != 2 or bounds.shape[0] < 1:
        raise ValueError(f"bounds must have shape (dim, 2), got {bounds.shape}")
    if not np.all(np.isfinite(bounds)):
        raise ValueError("bounds contains NaN or inf")
    if np.any(bounds[:, 0] >= bounds[:, 1]):
        raise ValueError("every row of bounds must be [low, high] with low < high")
    if not isinstance(rng, np.random.Generator):
        raise ValueError("rng must be a np.random.Generator (np.random.default_rng(seed))")

    n = int(n)
    dim = bounds.shape[0]

    # column j: interval indices 0..n-1 in a random order
    intervals = rng.permuted(np.tile(np.arange(n), (dim, 1)), axis=1).T   # (n, dim)
    # position inside the interval, then scale to [0, 1)
    unit = (intervals + rng.random((n, dim))) / n

    low, high = bounds[:, 0], bounds[:, 1]
    X = low + unit * (high - low)
    # rounding can put a point a tiny bit outside the box
    return np.clip(X, low, high)
