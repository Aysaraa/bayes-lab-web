"""
All functions work on ``float64`` numpy arrays. Problems are minimization.
"""
from __future__ import annotations

import numpy as np


def best_so_far(y) -> np.ndarray:
    """Running minimum of ``y``; shape ``(budget,)``."""
    y = np.asarray(y, dtype=np.float64)
    if y.ndim != 1:
        raise ValueError(f"y must have shape (budget,), got {y.shape}")
    if y.size == 0:
        raise ValueError("y must not be empty")
    return np.minimum.accumulate(y)


def simple_regret(y, f_min: float) -> np.ndarray:
    """``best_so_far(y) - f_min``; shape ``(budget,)``, non-increasing."""
    return best_so_far(y) - float(f_min)


def mean_std(curves) -> tuple[np.ndarray, np.ndarray]:
    """Mean and standard deviation across runs.

    Parameters
    ----------
    curves : array-like, shape (n_runs, budget)

    Returns
    -------
    mean, std : both shape ``(budget,)``.
        ``std`` is the sample standard deviation (ddof=1); with a single run
        it is all zeros instead of NaN.
    """
    curves = np.asarray(curves, dtype=np.float64)
    if curves.ndim != 2:
        raise ValueError(f"curves must have shape (n_runs, budget), got {curves.shape}")
    if curves.shape[0] == 0:
        raise ValueError("curves must contain at least one run")
    mean = curves.mean(axis=0)
    if curves.shape[0] > 1:
        std = curves.std(axis=0, ddof=1)
    else:
        std = np.zeros(curves.shape[1], dtype=np.float64)
    return mean, std