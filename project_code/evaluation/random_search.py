"""
Uniform random sampling inside the bounds, used as the reference method
against Bayesian optimization with the same evaluation budget.

This module never imports ``config``; every setting is a function argument.
"""
from __future__ import annotations

import numpy as np


def random_search(f, bounds: np.ndarray, budget: int,
                  rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
    """Evaluate ``f`` at ``budget`` uniform random points inside ``bounds``.

    Parameters
    ----------
    f : callable
        Objective, called as ``f(x)`` with ``x`` of shape ``(dim,)``;
        returns a float (minimization).
    bounds : np.ndarray, shape (dim, 2)
        Each row is ``[low, high]``.
    budget : int
        Total number of function evaluations (``f`` is called exactly this
        many times).
    rng : np.random.Generator
        The only source of randomness.

    Returns
    -------
    X : np.ndarray, shape (budget, dim), float64
    y : np.ndarray, shape (budget,), float64
    """
    bounds = np.asarray(bounds, dtype=np.float64)
    if bounds.ndim != 2 or bounds.shape[1] != 2:
        raise ValueError(f"bounds must have shape (dim, 2), got {bounds.shape}")
    if np.any(bounds[:, 0] > bounds[:, 1]):
        raise ValueError("bounds must satisfy low <= high in every row")
    budget = int(budget)
    if budget < 1:
        raise ValueError("budget must be a positive integer")

    dim = bounds.shape[0]
    low, high = bounds[:, 0], bounds[:, 1]
    # One draw of shape (budget, dim): the point sequence depends only on
    # (seed, budget, dim), so the same run_id gives reproducible results.
    X = rng.uniform(low, high, size=(budget, dim)).astype(np.float64)
    y = np.array([float(f(X[i])) for i in range(budget)], dtype=np.float64)
    return X, y