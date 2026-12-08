"""Benchmark functions: Branin (2D) and Hartmann-6 (6D).

Both are minimization problems with a known global minimum, so the simple
regret can be computed. The formulas and constants are the standard ones
from Surjanovic & Bingham, Virtual Library of Simulation Experiments
(https://www.sfu.ca/~ssurjano/). Only NumPy is used.

This file never imports config: it contains no experiment settings.
"""
from __future__ import annotations

import numpy as np

__all__ = ["Benchmark", "get_benchmark", "BENCHMARK_NAMES"]


class Benchmark:
    """A black-box objective with known bounds and a known global minimum.

    Attributes
    ----------
    name : str
        "branin" or "hartmann6".
    dim : int
        Number of input variables.
    bounds : np.ndarray, shape (dim, 2), float64
        Each row is [low, high]. Read-only.
    f_min : float
        Known global minimum value.
    x_min : np.ndarray, shape (k, dim), float64
        Known global minimizers (one per row). Read-only.

    Calling the object, ``bench(x)`` with ``x`` of shape ``(dim,)``, returns
    the function value as a Python float.
    """

    def __init__(self, name: str, bounds, f_min: float, x_min, func):
        bounds = np.array(bounds, dtype=np.float64)
        if bounds.ndim != 2 or bounds.shape[1] != 2:
            raise ValueError(f"bounds must have shape (dim, 2), got {bounds.shape}")
        x_min = np.array(x_min, dtype=np.float64).reshape(-1, bounds.shape[0])
        # read-only, so a caller can not change the problem by accident
        bounds.flags.writeable = False
        x_min.flags.writeable = False

        self.name = str(name)
        self.dim = int(bounds.shape[0])
        self.bounds = bounds
        self.f_min = float(f_min)
        self.x_min = x_min
        self._func = func

    def __call__(self, x) -> float:
        x = np.asarray(x, dtype=np.float64)
        if x.shape != (self.dim,):
            raise ValueError(f"{self.name}: x must have shape ({self.dim},), got {x.shape}")
        if not np.all(np.isfinite(x)):
            raise ValueError(f"{self.name}: x contains NaN or inf")
        return float(self._func(x))

    def __repr__(self) -> str:
        return f"Benchmark(name={self.name!r}, dim={self.dim}, f_min={self.f_min})"


# ------------------------------------------------------------------ Branin
_BRANIN_A = 1.0
_BRANIN_B = 5.1 / (4.0 * np.pi ** 2)
_BRANIN_C = 5.0 / np.pi
_BRANIN_R = 6.0
_BRANIN_S = 10.0
_BRANIN_T = 1.0 / (8.0 * np.pi)

_BRANIN_BOUNDS = [[-5.0, 10.0], [0.0, 15.0]]
# same value at all three minimizers; 9.42478 in the literature is 3 * pi
_BRANIN_F_MIN = 0.39788735772973816
_BRANIN_X_MIN = [[-np.pi, 12.275], [np.pi, 2.275], [3.0 * np.pi, 2.475]]


def _branin(x: np.ndarray) -> float:
    x1, x2 = x[0], x[1]
    return (_BRANIN_A * (x2 - _BRANIN_B * x1 ** 2 + _BRANIN_C * x1 - _BRANIN_R) ** 2
            + _BRANIN_S * (1.0 - _BRANIN_T) * np.cos(x1) + _BRANIN_S)


# -------------------------------------------------------------- Hartmann-6
_H6_ALPHA = np.array([1.0, 1.2, 3.0, 3.2])
_H6_A = np.array([
    [10.0, 3.0, 17.0, 3.5, 1.7, 8.0],
    [0.05, 10.0, 17.0, 0.1, 8.0, 14.0],
    [3.0, 3.5, 1.7, 10.0, 17.0, 8.0],
    [17.0, 8.0, 0.05, 10.0, 0.1, 14.0],
])
_H6_P = 1e-4 * np.array([
    [1312.0, 1696.0, 5569.0, 124.0, 8283.0, 5886.0],
    [2329.0, 4135.0, 8307.0, 3736.0, 1004.0, 9991.0],
    [2348.0, 1451.0, 3522.0, 2883.0, 3047.0, 6650.0],
    [4047.0, 8828.0, 8732.0, 5743.0, 1091.0, 381.0],
])

_H6_BOUNDS = [[0.0, 1.0]] * 6
# More digits than the usual -3.32237. That value is about 2e-6 below the real
# minimum, so the simple regret could never go below 2e-6; a value rounded the
# other way would give a negative regret for a very good run.
_H6_F_MIN = -3.322368011415515
_H6_X_MIN = [[0.20168951, 0.15001069, 0.47687398, 0.27533243, 0.31165162, 0.65730054]]


def _hartmann6(x: np.ndarray) -> float:
    inner = np.sum(_H6_A * (x - _H6_P) ** 2, axis=1)   # shape (4,)
    return -float(np.sum(_H6_ALPHA * np.exp(-inner)))


# ---------------------------------------------------------------- registry
_REGISTRY = {
    "branin": (_BRANIN_BOUNDS, _BRANIN_F_MIN, _BRANIN_X_MIN, _branin),
    "hartmann6": (_H6_BOUNDS, _H6_F_MIN, _H6_X_MIN, _hartmann6),
}
BENCHMARK_NAMES = tuple(_REGISTRY)


def get_benchmark(name: str) -> Benchmark:
    """Return a new Benchmark object for ``name`` ("branin" or "hartmann6").

    The name is not case sensitive and surrounding spaces are ignored.
    Raises ValueError for an unknown name.
    """
    key = str(name).strip().lower()
    if key not in _REGISTRY:
        raise ValueError(f"Unknown benchmark '{name}'. Options: {list(BENCHMARK_NAMES)}")
    bounds, f_min, x_min, func = _REGISTRY[key]
    return Benchmark(key, bounds, f_min, x_min, func)
