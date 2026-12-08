"""Acquisition functions for Bayesian Optimization.

The GP gives a mean and a standard deviation (std) for every candidate
point. The functions in this file turn these two values into one score
that says how useful it would be to evaluate the point next.

We only minimize in this project. All scores are written so that a bigger
score is better (also for LCB), so the BO loop can always take the argmax.
"""
import numpy as np
from scipy.special import erfcx
from scipy.stats import norm

__all__ = ["expected_improvement", "log_expected_improvement",
           "lower_confidence_bound", "probability_of_improvement"]

# std values below this are treated as zero
STD_EPS = 1e-12

# constants used in log EI
_LOG_SQRT_2PI = 0.5 * np.log(2.0 * np.pi)
_SQRT_PI_OVER_2 = np.sqrt(np.pi / 2.0)
# below this z the erfcx formula also breaks down, so we switch to the asymptotic one
_Z_ASYMPTOTIC = -1e6


def _check_inputs(mean, std):
    """Convert mean and std to float arrays and check that they make sense."""
    mean = np.asarray(mean, dtype=np.float64)
    std = np.asarray(std, dtype=np.float64)

    if mean.shape != std.shape:
        raise ValueError(
            f"mean and std must have the same shape, got {mean.shape} and {std.shape}"
        )
    if not np.all(np.isfinite(mean)):
        raise ValueError("mean contains NaN or inf")
    if not np.all(np.isfinite(std)):
        raise ValueError("std contains NaN or inf")
    if np.any(std < 0):
        raise ValueError("std (standard deviation) can not be negative")
    return mean, std


def _check_number(value, name, allow_negative=False):
    value = float(value)
    if not np.isfinite(value):
        raise ValueError(f"{name} must be a finite number")
    if not allow_negative and value < 0:
        raise ValueError(f"{name} can not be negative")
    return value


def expected_improvement(mean, std, y_best, xi=0.01) -> np.ndarray:
    """Expected Improvement for minimization.

    EI = (y_best - mean - xi) * Phi(z) + std * phi(z),  z = (y_best - mean - xi) / std

    Phi and phi are the CDF and PDF of the standard normal distribution.
    y_best is the smallest value we have seen so far and xi controls how
    much we explore (bigger xi means more exploration).
    The result has the same shape as mean and is never negative.
    """
    mean, std = _check_inputs(mean, std)
    y_best = _check_number(y_best, "y_best", allow_negative=True)
    xi = _check_number(xi, "xi")

    improvement = y_best - mean - xi

    # divide only where std > 0, otherwise we get a division by zero
    has_std = std > STD_EPS
    z = np.divide(improvement, std, out=np.zeros_like(improvement), where=has_std)

    ei = improvement * norm.cdf(z) + std * norm.pdf(z)

    # when std is 0 the GP is certain, so EI is just the improvement (or 0)
    ei = np.where(has_std, ei, np.maximum(improvement, 0.0))

    # small negative values like -1e-17 can appear because of rounding
    return np.maximum(ei, 0.0)


def _log_h(z):
    """log(z * Phi(z) + phi(z)) without underflow.

    We need this because EI = std * h(z). When z is very negative, h(z) is
    smaller than the smallest float64 and the normal formula returns log(0).

    For z > -1 the normal formula is fine. For smaller z we write
        h(z) = phi(z) * (1 + z * Phi(z) / phi(z))
    and use Phi(z) / phi(z) = sqrt(pi / 2) * erfcx(-z / sqrt(2)).
    erfcx is the scaled error function and it does not underflow.
    For extremely negative z we use h(z) ~ phi(z) / z^2.
    """
    z = np.asarray(z, dtype=np.float64)
    out = np.empty_like(z)

    upper = z > -1.0
    zu = z[upper]
    out[upper] = np.log(zu * norm.cdf(zu) + norm.pdf(zu))

    lower = ~upper
    zl = z[lower]
    log_phi = -0.5 * zl ** 2 - _LOG_SQRT_2PI
    middle = zl > _Z_ASYMPTOTIC
    correction = np.empty_like(zl)
    zm = zl[middle]
    correction[middle] = np.log1p(zm * _SQRT_PI_OVER_2 * erfcx(-zm / np.sqrt(2.0)))
    correction[~middle] = -2.0 * np.log(np.abs(zl[~middle]))
    out[lower] = log_phi + correction
    return out


def log_expected_improvement(mean, std, y_best, xi=0.01) -> np.ndarray:
    """Logarithm of Expected Improvement, computed in a stable way.

    Since log is increasing, the best point is the same as with EI.
    The difference is that EI becomes exactly 0 once it drops below about
    1e-308, which happens a lot in later iterations. Then every candidate
    gets the same score and the optimizer can not choose. log EI does not
    have this problem. The idea comes from Ament et al. (2023).

    The result is -inf only when std is 0 and there is no improvement.
    """
    mean, std = _check_inputs(mean, std)
    y_best = _check_number(y_best, "y_best", allow_negative=True)
    xi = _check_number(xi, "xi")

    improvement = y_best - mean - xi
    has_std = std > STD_EPS
    out = np.empty_like(mean)

    # log EI = log(std) + log h(z)
    z = improvement[has_std] / std[has_std]
    out[has_std] = np.log(std[has_std]) + _log_h(z)

    # std = 0: EI is max(improvement, 0), so its log is log(improvement) or -inf
    no_std = ~has_std
    with np.errstate(divide="ignore"):
        out[no_std] = np.log(np.maximum(improvement[no_std], 0.0))
    return out


def lower_confidence_bound(mean, std, kappa=2.0) -> np.ndarray:
    """Lower Confidence Bound for minimization.

    LCB = mean - kappa * std, and a small LCB is good. We return -LCB so
    that it works like EI in the loop (bigger is better).
    A bigger kappa puts more weight on uncertain regions.
    """
    mean, std = _check_inputs(mean, std)
    kappa = _check_number(kappa, "kappa")

    return -(mean - kappa * std)


def probability_of_improvement(mean, std, y_best, xi=0.01) -> np.ndarray:
    """Probability of Improvement: PI = Phi((y_best - mean - xi) / std).

    This is the probability that a point beats y_best by at least xi. It
    does not care how big the improvement is. We added it as an extra
    method; the BO loop only uses EI and LCB at the moment.
    """
    mean, std = _check_inputs(mean, std)
    y_best = _check_number(y_best, "y_best", allow_negative=True)
    xi = _check_number(xi, "xi")

    improvement = y_best - mean - xi
    has_std = std > STD_EPS
    z = np.divide(improvement, std, out=np.zeros_like(improvement), where=has_std)

    # with std = 0 the point either improves (1) or not (0)
    return np.where(has_std, norm.cdf(z), (improvement > 0).astype(np.float64))
