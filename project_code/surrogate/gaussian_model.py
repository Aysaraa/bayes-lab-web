import numpy as np
from scipy.linalg import cho_solve, cholesky, solve_triangular
from scipy.spatial.distance import cdist

__all__ = ["GaussianProcess", "matern_kernel"]

SUPPORTED_NU = (0.5, 1.5, 2.5, np.inf)
MIN_STD = 1e-12
MAX_JITTER_TRIES = 8


def matern_kernel(A, B, length_scale=1.0, nu=2.5):
    """Matern kernel matrix k(A, B) with unit variance."""
    if nu not in SUPPORTED_NU:
        raise ValueError(f"nu must be one of {SUPPORTED_NU}, got {nu}")
    r = cdist(A, B, metric="euclidean") / length_scale
    if nu == 0.5:
        return np.exp(-r)
    if nu == 1.5:
        s = np.sqrt(3.0) * r
        return (1.0 + s) * np.exp(-s)
    if nu == 2.5:
        s = np.sqrt(5.0) * r
        return (1.0 + s + s ** 2 / 3.0) * np.exp(-s)
    return np.exp(-0.5 * r ** 2)


class GaussianProcess:
    """Zero-mean GP regressor with a Matern kernel (Cholesky implementation)."""

    def __init__(self, length_scale=1.0, nu=2.5, noise=1e-6, bounds=None):
        if not np.isfinite(length_scale) or length_scale <= 0:
            raise ValueError(f"length_scale must be > 0, got {length_scale}")
        if nu not in SUPPORTED_NU:
            raise ValueError(f"nu must be one of {SUPPORTED_NU}, got {nu}")
        if not np.isfinite(noise) or noise < 0:
            raise ValueError(f"noise must be >= 0, got {noise}")

        self.length_scale = float(length_scale)
        self.nu = nu
        self.noise = float(noise)
        self.bounds = None if bounds is None else self._check_bounds(bounds)

        self._lo = None
        self._span = None
        self._X = None
        self._y_mean = None
        self._y_std = None
        self._L = None
        self._alpha = None
        self.jitter_used_ = None

    @staticmethod
    def _check_bounds(bounds):
        bounds = np.asarray(bounds, dtype=np.float64)
        if bounds.ndim != 2 or bounds.shape[1] != 2 or bounds.shape[0] < 1:
            raise ValueError(f"bounds must have shape (d, 2), got {bounds.shape}")
        if not np.all(np.isfinite(bounds)) or not np.all(bounds[:, 0] < bounds[:, 1]):
            raise ValueError("bounds must be finite with low < high")
        return bounds

    @staticmethod
    def _check_X(X):
        X = np.asarray(X, dtype=np.float64)
        if X.ndim != 2:
            raise ValueError(f"X must have shape (n, d), got {X.shape}")
        if not np.all(np.isfinite(X)):
            raise ValueError("X contains NaN or inf")
        return X

    def _scale(self, X):
        return (X - self._lo) / self._span

    def fit(self, X, y):
        """Fit GP to X (n, d) and y (n,)."""
        X = self._check_X(X)
        y = np.asarray(y, dtype=np.float64)
        n, d = X.shape
        if n < 1:
            raise ValueError("need at least one training point")
        if y.shape != (n,):
            raise ValueError(f"y must have shape ({n},), got {y.shape}")
        if not np.all(np.isfinite(y)):
            raise ValueError("y contains NaN or inf")

        # scale X to [0, 1]^d
        if self.bounds is not None:
            if self.bounds.shape[0] != d:
                raise ValueError(f"bounds has {self.bounds.shape[0]} rows, X has {d} cols")
            lo, hi = self.bounds[:, 0], self.bounds[:, 1]
        else:
            lo, hi = X.min(axis=0), X.max(axis=0)
        span = hi - lo
        span = np.where(span > 0, span, 1.0)
        self._lo, self._span = lo, span
        Xs = self._scale(X)

        # standardize y
        self._y_mean = float(y.mean())
        y_std = float(y.std())
        self._y_std = y_std if y_std > 0 else 1.0
        ys = (y - self._y_mean) / self._y_std

        # Cholesky with increasing jitter if needed (e.g. duplicate points)
        K = matern_kernel(Xs, Xs, self.length_scale, self.nu)
        jitter = self.noise if self.noise > 0 else 1e-10
        L = None
        for _ in range(MAX_JITTER_TRIES):
            try:
                L = cholesky(K + jitter * np.eye(n), lower=True)
                break
            except np.linalg.LinAlgError:
                jitter *= 10.0
        if L is None:
            raise np.linalg.LinAlgError("Cholesky failed even with increased jitter")

        self._X = Xs
        self._L = L
        self._alpha = cho_solve((L, True), ys)
        self.jitter_used_ = jitter
        return self

    def predict(self, X):
        """Return posterior (mean, std) in original y scale.

        std is a standard deviation (NOT a variance) and is >= 1e-12.
        """
        if self._L is None:
            raise RuntimeError("predict called before fit")
        X = self._check_X(X)
        if X.shape[1] != self._X.shape[1]:
            raise ValueError(f"expected {self._X.shape[1]} features, got {X.shape[1]}")
        Xs = self._scale(X)

        k_star = matern_kernel(Xs, self._X, self.length_scale, self.nu)
        mean_s = k_star @ self._alpha

        v = solve_triangular(self._L, k_star.T, lower=True)
        var_s = np.maximum(1.0 - np.sum(v ** 2, axis=0), 0.0)

        mean = mean_s * self._y_std + self._y_mean
        std = np.maximum(np.sqrt(var_s) * self._y_std, MIN_STD)
        return mean, std