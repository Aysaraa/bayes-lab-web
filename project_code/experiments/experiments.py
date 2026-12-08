"""Runs a single experiment: one (problem, method, run_id) combination.

All settings come from config.py (no magic numbers here).
"""
import numpy as np
import pandas as pd

from experiments import config
from benchmarks.benchmark import get_benchmark
from evaluation.random_search import random_search
from evaluation.metrics import best_so_far, simple_regret
from optimizer.bayesian import bayesian_optimization

# method name -> acquisition string used by bayesian_optimization
_ACQUISITION = {"bo_ei": "ei", "bo_lcb": "lcb"}
# bo_ei = Bayesian Optimization - Expected Improvement
# bo_lcb = Bayesian Optimization - Lower Confidence Bound


def _check_output(X, y, budget, dim, bounds):
    """Fail early (with a clear message) if a module breaks the contract."""
    if X.shape != (budget, dim):
        raise ValueError(f"X shape {X.shape}, expected {(budget, dim)}")
    if y.shape != (budget,):
        raise ValueError(f"y shape {y.shape}, expected {(budget,)}")
    if not (np.all(np.isfinite(X)) and np.all(np.isfinite(y))):
        raise ValueError("X or y contains NaN/inf")
    tol = 1e-9
    if np.any(X < bounds[:, 0] - tol) or np.any(X > bounds[:, 1] + tol):
        raise ValueError("X is outside the bounds")


def run_experiment(problem: str, method: str, run_id: int) -> pd.DataFrame:
    """Run one experiment and return a DataFrame with config.CSV_COLUMNS.

    - A NEW rng is created with config.make_rng(run_id) for every call, so the
      same run_id gives the same seed for every method (fair comparison) and
      the result is reproducible.
    - budget = total number of evaluations (n_init is included for BO).
    - iteration is 1-based: 1 .. budget.
    """
    if problem not in config.PROBLEMS:
        raise ValueError(f"Unknown problem '{problem}'. Options: {config.PROBLEMS}")
    if method not in config.METHODS:
        raise ValueError(f"Unknown method '{method}'. Options: {config.METHODS}")

    bench = get_benchmark(problem)
    budget = config.BUDGET[problem]
    n_init = config.N_INIT[problem]
    rng = config.make_rng(run_id)

    if method == "random_search":
        X, y = random_search(bench, bench.bounds, budget, rng)
    else:

        X, y = bayesian_optimization(
            bench, bench.bounds, budget, n_init, rng,
            acquisition=_ACQUISITION[method],
            xi=config.XI,
            kappa=config.KAPPA,
            n_candidates=config.N_CANDIDATES,
            n_refine=config.N_REFINE,
            gp_length_scale=config.GP_LENGTH_SCALE,
            gp_nu=config.GP_NU,
            gp_noise=config.GP_NOISE,
        )


    X = np.asarray(X, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64)
    _check_output(X, y, budget, bench.dim, bench.bounds)

    df = pd.DataFrame({
        "problem": problem,
        "method": method,
        "run_id": run_id,
        "iteration": np.arange(1, budget + 1),
        "y": y,
        "best_so_far": best_so_far(y),
        "simple_regret": simple_regret(y, bench.f_min),
    })
    return df[config.CSV_COLUMNS]