"""Bayesian Optimization loop.

We start with n_init Latin hypercube points. Then in every iteration we fit
a GP to all points we have, use EI or LCB to pick the next point, evaluate
f there and add the result to the data. This repeats until the budget is
used. The start points are part of the budget, so f is called exactly
`budget` times in total.

bayesian_optimization() is the function from INTERFACE.md and returns
(X, y) like random search. run_bayesian_optimization() runs the same
algorithm but also keeps timings and GP predictions for every iteration,
which we use for the plots and the report.
"""
import time
from dataclasses import dataclass, field

import numpy as np
from scipy.optimize import minimize

from benchmarks.sampling import latin_hypercube
from surrogate.gaussian_model import GaussianProcess
from optimizer.acquisition import log_expected_improvement, lower_confidence_bound

__all__ = ["bayesian_optimization", "run_bayesian_optimization", "BOHistory"]

SUPPORTED_ACQUISITIONS = ("ei", "lcb")

# two points closer than this in the [0, 1]^d scaled space count as the same point
DUPLICATE_TOL = 1e-6

# upper limit for L-BFGS-B iterations in one refinement
REFINE_MAXITER = 200


def _check_bounds(bounds):
    """bounds must be a finite (d, 2) array with low < high in every row."""
    bounds = np.asarray(bounds, dtype=np.float64)
    if bounds.ndim != 2 or bounds.shape[1] != 2 or bounds.shape[0] < 1:
        raise ValueError(f"bounds must have shape (d, 2), got {bounds.shape}")
    if not np.all(np.isfinite(bounds)):
        raise ValueError("bounds contains NaN or inf")
    if np.any(bounds[:, 0] >= bounds[:, 1]):
        raise ValueError("every row of bounds must be [low, high] with low < high")
    return bounds


def _check_settings(budget, n_init, rng, acquisition, n_candidates, n_refine):
    for name, value in (("budget", budget), ("n_init", n_init),
                        ("n_candidates", n_candidates), ("n_refine", n_refine)):
        if isinstance(value, bool) or not isinstance(value, (int, np.integer)):
            raise ValueError(f"{name} must be an integer, got {value!r}")
    if n_init < 1:
        raise ValueError("n_init must be at least 1")
    if budget < n_init:
        raise ValueError(f"budget ({budget}) can not be smaller than n_init ({n_init})")
    if n_candidates < 1:
        raise ValueError("n_candidates must be at least 1")
    if n_refine < 0:
        raise ValueError("n_refine can not be negative")
    if not isinstance(rng, np.random.Generator):
        raise ValueError("rng must be a np.random.Generator (np.random.default_rng(seed))")

    acquisition = str(acquisition).lower()
    if acquisition not in SUPPORTED_ACQUISITIONS:
        raise ValueError(
            f"Unknown acquisition '{acquisition}'. Use one of {SUPPORTED_ACQUISITIONS}"
        )
    return acquisition


def _evaluate(f, x):
    """Call f once. A NaN or inf result stops the run instead of being hidden."""
    value = float(f(x.copy()))
    if not np.isfinite(value):
        raise ValueError(f"objective returned {value} at x = {x}")
    return value


def _scores(gp, X, y_best, acquisition, xi, kappa):
    """Acquisition score of every row of X (bigger is better).

    For EI we use log EI: it gives the same best point but it does not
    turn into 0 when EI gets very small, so the candidates can still be
    compared and L-BFGS-B still has a slope to follow.
    """
    mean, std = gp.predict(X)
    if acquisition == "ei":
        return log_expected_improvement(mean, std, y_best, xi=xi)
    return lower_confidence_bound(mean, std, kappa=kappa)


def _refine(gp, x_start, bounds, y_best, acquisition, xi, kappa):
    """Improve one candidate with L-BFGS-B inside the bounds.

    Only the GP is used here, so this does not cost any evaluations of f.
    """
    # minimize() looks for the minimum, so we pass the negative score
    def negative_score(x):
        return -float(_scores(gp, x.reshape(1, -1), y_best, acquisition, xi, kappa)[0])

    result = minimize(negative_score, x_start, method="L-BFGS-B", bounds=bounds,
                      options={"maxiter": REFINE_MAXITER})
    if not np.isfinite(result.fun):
        # refinement did not work, keep the start point
        return x_start, -np.inf
    # finite difference steps can end up a tiny bit outside the box
    x_new = np.clip(result.x, bounds[:, 0], bounds[:, 1])
    return x_new, -float(result.fun)


def _is_duplicate(x, X_observed, bounds):
    """Check if x is (almost) a point we already evaluated.

    Distances are measured after scaling to [0, 1]^d, so the same tolerance
    works for Branin and Hartmann-6 even though their ranges are different.
    """
    width = bounds[:, 1] - bounds[:, 0]
    x_scaled = (x - bounds[:, 0]) / width
    X_scaled = (X_observed - bounds[:, 0]) / width
    distances = np.linalg.norm(X_scaled - x_scaled, axis=1)
    return bool(np.min(distances) < DUPLICATE_TOL)


def _next_point(gp, X, y, bounds, rng, acquisition, xi, kappa, n_candidates, n_refine):
    """Pick the next point to evaluate.

    We score n_candidates uniform random points with the acquisition
    function, refine the best n_refine of them with L-BFGS-B and return the
    best one that was not evaluated before.
    Returns (x_next, its score, True if we had to use a random point).
    """
    low, high = bounds[:, 0], bounds[:, 1]
    y_best = float(np.min(y))

    candidates = low + rng.random((n_candidates, len(low))) * (high - low)
    scores = _scores(gp, candidates, y_best, acquisition, xi, kappa)
    order = np.argsort(-scores, kind="stable")  # best first

    points, point_scores = [], []
    for i in order[:n_refine]:
        x_new, s_new = _refine(gp, candidates[i], bounds, y_best, acquisition, xi, kappa)
        if np.isfinite(s_new):
            points.append(x_new)
            point_scores.append(s_new)
    for i in order:
        points.append(candidates[i])
        point_scores.append(scores[i])

    # go through the points from best to worst and take the first new one
    for k in np.argsort(-np.asarray(point_scores), kind="stable"):
        if not _is_duplicate(points[k], X, bounds):
            return np.asarray(points[k], dtype=np.float64), float(point_scores[k]), False

    # all candidates were duplicates (should almost never happen), use a random point
    x_random = low + rng.random(len(low)) * (high - low)
    score = float(_scores(gp, x_random.reshape(1, -1), y_best, acquisition, xi, kappa)[0])
    return x_random, score, True


@dataclass
class BOHistory:
    """What happened during one BO run.

    X and y hold all budget evaluations, the first n_init of them are the
    LHS points. The other arrays have one entry per BO iteration
    (budget - n_init entries).
    """

    X: np.ndarray                   # (budget, dim)
    y: np.ndarray                   # (budget,)
    n_init: int
    acquisition: str                # "ei" or "lcb"
    acq_value: np.ndarray = field(default_factory=lambda: np.empty(0))  # log EI or -LCB of the chosen point
    pred_mean: np.ndarray = field(default_factory=lambda: np.empty(0))  # GP mean at the chosen point
    pred_std: np.ndarray = field(default_factory=lambda: np.empty(0))   # GP std at the chosen point
    fit_seconds: np.ndarray = field(default_factory=lambda: np.empty(0))   # GP fit time
    acq_seconds: np.ndarray = field(default_factory=lambda: np.empty(0))   # time to pick the next point
    eval_seconds: np.ndarray = field(default_factory=lambda: np.empty(0))  # time of the f call
    init_eval_seconds: float = 0.0  # time to evaluate the LHS points
    n_fallback: int = 0             # how many times a random point had to be used

    @property
    def n_iterations(self):
        return len(self.y) - self.n_init

    @property
    def best_so_far(self):
        return np.minimum.accumulate(self.y)

    @property
    def overhead_seconds(self):
        """Time spent by BO itself (GP fits and acquisition search)."""
        return float(np.sum(self.fit_seconds) + np.sum(self.acq_seconds))

    @property
    def total_seconds(self):
        return float(self.init_eval_seconds + self.overhead_seconds
                     + np.sum(self.eval_seconds))

    @property
    def prediction_error(self):
        """Real f value minus the GP prediction at each chosen point."""
        return self.y[self.n_init:] - self.pred_mean


def run_bayesian_optimization(f, bounds, budget: int, n_init: int, rng,
                              acquisition="ei", *,
                              xi=0.01, kappa=2.0,
                              n_candidates=2000, n_refine=0,
                              gp_length_scale=1.0, gp_nu=2.5, gp_noise=1e-6,
                              callback=None) -> BOHistory:
    """Same as bayesian_optimization() but returns a BOHistory.

    With the same rng it gives exactly the same X and y. If callback is
    given, it is called after every iteration as
    callback(iteration, gp, X, y, x_next), where X and y already include the
    new point. We use it for animations; it gets copies, so it can not
    change the run.
    """
    bounds = _check_bounds(bounds)
    acquisition = _check_settings(budget, n_init, rng, acquisition, n_candidates, n_refine)
    dim = bounds.shape[0]

    # start points from Latin hypercube sampling
    t0 = time.perf_counter()
    X = np.asarray(latin_hypercube(n_init, bounds, rng), dtype=np.float64)
    if X.shape != (n_init, dim):
        raise ValueError(f"latin_hypercube returned shape {X.shape}, expected {(n_init, dim)}")
    y = np.array([_evaluate(f, x) for x in X], dtype=np.float64)
    init_eval_seconds = time.perf_counter() - t0

    acq_value, pred_mean, pred_std = [], [], []
    fit_s, acq_s, eval_s = [], [], []
    n_fallback = 0

    # main loop, one evaluation of f per iteration
    iteration = 0
    while len(y) < budget:
        iteration += 1

        # the GP is fitted again from scratch with all the data
        t0 = time.perf_counter()
        gp = GaussianProcess(gp_length_scale, gp_nu, gp_noise, bounds=bounds).fit(X, y)
        t1 = time.perf_counter()

        x_next, score, used_fallback = _next_point(gp, X, y, bounds, rng, acquisition,
                                                   xi, kappa, n_candidates, n_refine)
        # save what the GP predicted before we know the real value
        mean_next, std_next = gp.predict(x_next.reshape(1, -1))
        t2 = time.perf_counter()

        y_next = _evaluate(f, x_next)
        t3 = time.perf_counter()

        X = np.vstack([X, x_next])
        y = np.append(y, y_next)

        acq_value.append(score)
        pred_mean.append(float(np.ravel(mean_next)[0]))
        pred_std.append(float(np.ravel(std_next)[0]))
        fit_s.append(t1 - t0)
        acq_s.append(t2 - t1)
        eval_s.append(t3 - t2)
        n_fallback += int(used_fallback)

        if callback is not None:
            callback(iteration, gp, X.copy(), y.copy(), x_next.copy())

    return BOHistory(
        X=X, y=y, n_init=n_init, acquisition=acquisition,
        acq_value=np.array(acq_value, dtype=np.float64),
        pred_mean=np.array(pred_mean, dtype=np.float64),
        pred_std=np.array(pred_std, dtype=np.float64),
        fit_seconds=np.array(fit_s, dtype=np.float64),
        acq_seconds=np.array(acq_s, dtype=np.float64),
        eval_seconds=np.array(eval_s, dtype=np.float64),
        init_eval_seconds=init_eval_seconds,
        n_fallback=n_fallback,
    )


def bayesian_optimization(f, bounds, budget: int, n_init: int, rng,
                          acquisition="ei", *,
                          xi=0.01, kappa=2.0,
                          n_candidates=2000, n_refine=0,
                          gp_length_scale=1.0, gp_nu=2.5, gp_noise=1e-6
                          ) -> tuple[np.ndarray, np.ndarray]:
    """Minimize f with Bayesian Optimization.

    f takes a point of shape (dim,) and returns a float. bounds has one
    [low, high] row per dimension. budget is the total number of f calls
    (the n_init LHS points included). acquisition is "ei" or "lcb"; xi is
    only used by EI and kappa only by LCB. n_candidates random points are
    scored in every iteration and the best n_refine of them are improved
    with L-BFGS-B (0 means no refinement). The gp_* values go directly to
    GaussianProcess.

    Returns X with shape (budget, dim) and y with shape (budget,), in the
    order the points were evaluated.
    """
    history = run_bayesian_optimization(
        f, bounds, budget, n_init, rng, acquisition,
        xi=xi, kappa=kappa, n_candidates=n_candidates, n_refine=n_refine,
        gp_length_scale=gp_length_scale, gp_nu=gp_nu, gp_noise=gp_noise,
    )
    return history.X, history.y
