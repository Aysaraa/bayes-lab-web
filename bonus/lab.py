"""Engine of the BayesLab app.

The app never runs its own copy of the algorithm. Everything here calls
the real group code (benchmarks, LHS, GP, our BO loop, random search) and
only collects extra data for the pictures, for example the GP prediction
on a grid in every iteration.

Seeds work the same way as in the main experiments:
run_id r uses np.random.default_rng(BASE_SEED + r).
"""

import numpy as np

from bonus import paths  # noqa: F401  (puts project_code on sys.path)
from experiments import config
from benchmarks.benchmark import Benchmark, get_benchmark
from surrogate.gaussian_model import GaussianProcess
from evaluation.random_search import random_search
from evaluation.metrics import best_so_far, simple_regret
from optimizer.acquisition import expected_improvement, lower_confidence_bound
from optimizer.bayesian import run_bayesian_optimization


# ------------------------------------------------------------- 1D example
# Forrester et al. (2008), "Engineering Design via Surrogate Modelling".
# It is not part of the main experiments; we only use it because a 1D
# function is the easiest way to see what the GP and EI are doing.
FORRESTER_F_MIN = -6.020740055767083
FORRESTER_X_MIN = 0.7572487561660257


def _forrester(x):
    x = x[0]
    return (6.0 * x - 2.0) ** 2 * np.sin(12.0 * x - 4.0)


def get_problem(name):
    """Benchmark object for 'forrester', 'branin' or 'hartmann6'."""
    if name == "forrester":
        return Benchmark("forrester", [[0.0, 1.0]], FORRESTER_F_MIN,
                         [[FORRESTER_X_MIN]], _forrester)
    return get_benchmark(name)


PROBLEM_LABELS = {
    "forrester": "Forrester (1D)",
    "branin": "Branin (2D)",
    "hartmann6": "Hartmann-6 (6D)",
}
# budget and n_init used in the app when the user does not change them
DEFAULT_BUDGET = {"forrester": 15, "branin": config.BUDGET["branin"],
                  "hartmann6": config.BUDGET["hartmann6"]}
DEFAULT_N_INIT = {"forrester": 4, "branin": config.N_INIT["branin"],
                  "hartmann6": config.N_INIT["hartmann6"]}


def grid_for(problem, n):
    """Evaluation grid for the pictures. 1D: (n, 1). 2D: (n*n, 2) plus the axes."""
    bounds = problem.bounds
    if problem.dim == 1:
        g = np.linspace(bounds[0, 0], bounds[0, 1], n)
        return g.reshape(-1, 1), (g,)
    if problem.dim == 2:
        g1 = np.linspace(bounds[0, 0], bounds[0, 1], n)
        g2 = np.linspace(bounds[1, 0], bounds[1, 1], n)
        A, B = np.meshgrid(g1, g2)
        return np.column_stack([A.ravel(), B.ravel()]), (g1, g2)
    raise ValueError("grid only for 1D and 2D problems")


def true_values(problem, grid):
    return np.array([problem(x) for x in grid])


def drawn_problem(values):
    """1D problem made from a curve the user drew in the browser.

    values are the heights on an even grid over [0, 1]; between the grid
    points the function is a straight line (np.interp).
    """
    values = np.asarray(values, dtype=float)
    xs = np.linspace(0.0, 1.0, len(values))
    # the true minimum on a fine grid (the curve is piecewise linear, so the grid points are enough)
    i = int(np.argmin(values))
    return Benchmark("drawn", [[0.0, 1.0]], float(values[i]), [[xs[i]]],
                     lambda x: float(np.interp(x[0], xs, values)))


def run_bo(problem_name, acquisition="ei", run_id=0, budget=None, n_init=None,
           xi=config.XI, kappa=config.KAPPA, grid_n=None,
           length_scale=config.GP_LENGTH_SCALE, problem=None):
    """One BO run. Returns a dict with the points, the metrics and (for 1D/2D)
    one frame per iteration with the GP and the acquisition on a grid.

    Frame k shows the GP that was used to choose point n_init + k, so the
    frame has the points before it and the chosen point separately.
    """
    if problem is None:
        problem = get_problem(problem_name)
    budget = budget or DEFAULT_BUDGET[problem_name]
    n_init = n_init or DEFAULT_N_INIT[problem_name]
    rng = config.make_rng(run_id)

    frames = []
    grid = None
    if grid_n and problem.dim <= 2:
        grid, axes = grid_for(problem, grid_n)

    def on_iteration(iteration, gp, X, y, x_next):
        if grid is None:
            return
        mean, std = gp.predict(grid)
        y_best = float(np.min(y[:-1]))
        if acquisition == "ei":
            acq = expected_improvement(mean, std, y_best, xi=xi)
        else:
            # LCB is minimized; the code returns -(mean - kappa*std) so that
            # bigger is better, we keep the bound itself for the picture
            acq = -lower_confidence_bound(mean, std, kappa=kappa)
        mu_next, sd_next = gp.predict(x_next.reshape(1, -1))
        frames.append({
            "iteration": iteration,
            "X": X[:-1], "y": y[:-1],
            "x_next": x_next, "y_next": float(y[-1]),
            "mu_next": float(mu_next[0]), "sd_next": float(sd_next[0]), "y_best": y_best,
            "mean": mean, "std": std, "acq": acq,
        })

    history = run_bayesian_optimization(
        problem, problem.bounds, budget, n_init, rng, acquisition,
        xi=xi, kappa=kappa,
        n_candidates=config.N_CANDIDATES, n_refine=config.N_REFINE,
        gp_length_scale=length_scale, gp_nu=config.GP_NU,
        gp_noise=config.GP_NOISE, callback=on_iteration,
    )
    out = {
        "problem": problem_name, "method": f"bo_{acquisition}",
        "xi": xi, "kappa": kappa,
        "X": history.X, "y": history.y, "n_init": n_init,
        "best_so_far": best_so_far(history.y),
        "simple_regret": simple_regret(history.y, problem.f_min),
        "seconds": history.total_seconds,
        "frames": frames,
    }
    if grid is not None:
        out["grid"] = grid
        out["axes"] = axes
        out["true"] = true_values(problem, grid)
    return out


def run_random(problem_name, run_id=0, budget=None, problem=None):
    """Random search with the same seed rule and budget as the main experiments."""
    if problem is None:
        problem = get_problem(problem_name)
    budget = budget or DEFAULT_BUDGET[problem_name]
    X, y = random_search(problem, problem.bounds, budget, config.make_rng(run_id))
    return {
        "problem": problem_name, "method": "random_search",
        "X": X, "y": y, "n_init": 0,
        "best_so_far": best_so_far(y),
        "simple_regret": simple_regret(y, problem.f_min),
    }


def gp_on_points(problem_name, X, y, grid):
    """Fit the group GP on given points and predict on a grid (used by Human vs AI)."""
    problem = get_problem(problem_name)
    gp = GaussianProcess(config.GP_LENGTH_SCALE, config.GP_NU, config.GP_NOISE,
                         bounds=problem.bounds).fit(np.asarray(X), np.asarray(y))
    return gp.predict(grid)
