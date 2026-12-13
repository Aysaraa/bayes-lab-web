"""A real application: tuning the hyperparameters of a small classifier.

The report lists hyperparameter tuning as the main real-world use of BO and
names it as future work. This module makes such a problem small enough for
the browser: a kernel classifier (kernel ridge regression on +-1 labels with
an RBF kernel) is trained on a "two moons" data set. The two hyperparameters
are searched in log scale:

    x[0] = log10(gamma)    width of the RBF kernel
    x[1] = log10(lambda)   strength of the regularization

One function evaluation = train the model on the training set and return its
loss on a separate validation set. The BO loop and Random Search are the
group code; only the objective is new.
"""

from functools import lru_cache

import numpy as np

from bonus import paths  # noqa: F401  (puts project_code on sys.path)
from benchmarks.benchmark import Benchmark

BOUNDS = [[-1.0, 3.0], [-6.0, 1.0]]
DATA_SEED = 2026
N_TRAIN = 120
N_VAL = 400
NOISE = 0.22


def two_moons(n, rng):
    """Two interleaving half circles with Gaussian noise. Labels are -1 and +1."""
    n1 = n // 2
    t1 = rng.uniform(0, np.pi, n1)
    t2 = rng.uniform(0, np.pi, n - n1)
    a = np.column_stack([np.cos(t1), np.sin(t1)])
    b = np.column_stack([1 - np.cos(t2), 0.5 - np.sin(t2)])
    X = np.vstack([a, b]) + rng.normal(0, NOISE, (n, 2))
    y = np.concatenate([-np.ones(n1), np.ones(n - n1)])
    return X, y


@lru_cache(maxsize=1)
def data():
    rng = np.random.default_rng(DATA_SEED)
    Xtr, ytr = two_moons(N_TRAIN, rng)
    Xva, yva = two_moons(N_VAL, rng)
    return Xtr, ytr, Xva, yva


def rbf(A, B, gamma):
    d2 = np.sum(A ** 2, 1)[:, None] + np.sum(B ** 2, 1)[None, :] - 2 * A @ B.T
    return np.exp(-gamma * np.maximum(d2, 0.0))


def train(x):
    """Fit the classifier for hyperparameters x = (log10 gamma, log10 lambda)."""
    Xtr, ytr, _, _ = data()
    gamma, lam = 10.0 ** x[0], 10.0 ** x[1]
    K = rbf(Xtr, Xtr, gamma)
    alpha = np.linalg.solve(K + lam * np.eye(len(ytr)), ytr)
    return lambda Z: rbf(np.atleast_2d(Z), Xtr, gamma) @ alpha


def scores(x):
    """Validation loss and accuracy of one trained model."""
    _, _, Xva, yva = data()
    out = train(x)(Xva)
    # squared hinge loss: smooth, and 0 only when every point is on the right side with margin 1
    loss = float(np.mean(np.maximum(0.0, 1.0 - yva * out) ** 2))
    acc = float(np.mean(np.sign(out) == yva))
    return loss, acc


def objective(x):
    """What BO minimizes: log10 of the validation loss (the loss spans 3 orders of magnitude)."""
    return float(np.log10(scores(np.asarray(x, dtype=float))[0]))


@lru_cache(maxsize=2)
def grid(n=48):
    """Brute force over an n x n grid: this is the 'grid search' that BO avoids."""
    g1 = np.linspace(*BOUNDS[0], n)
    g2 = np.linspace(*BOUNDS[1], n)
    loss = np.zeros((n, n))
    acc = np.zeros((n, n))
    for j, b in enumerate(g2):
        for i, a in enumerate(g1):
            loss[j, i], acc[j, i] = scores(np.array([a, b]))
    return g1, g2, loss, acc


@lru_cache(maxsize=1)
def problem():
    """The tuning task as a group Benchmark. f_min is the best value of the fine grid."""
    from scipy.optimize import minimize
    g1, g2, loss, _ = grid()
    j, i = np.unravel_index(np.argmin(loss), loss.shape)
    # polish the best grid point, so that f_min is the real minimum and regret stays >= 0
    res = minimize(objective, [g1[i], g2[j]], method="L-BFGS-B", bounds=BOUNDS)
    return Benchmark("tune", BOUNDS, float(res.fun), [res.x], objective)
