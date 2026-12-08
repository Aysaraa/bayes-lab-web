"""Shared settings. Magic numbers are not used in other files."""
import numpy as np

BASE_SEED = 327
N_RUNS = 30

PROBLEMS = ["branin", "hartmann6"]
METHODS = ["random_search", "bo_ei", "bo_lcb"]

# budget = total function evaluations including initial points
BUDGET = {"branin": 50, "hartmann6": 100}
N_INIT = {"branin": 10, "hartmann6": 12}

# Acquisition settings
XI = 0.01
KAPPA = 2.0
N_CANDIDATES = 10_000
N_REFINE = 5

# Gaussian Process settings
GP_LENGTH_SCALE = 1.0
GP_NU = 2.5
GP_NOISE = 1e-6

RESULTS_DIR = "results"
CSV_COLUMNS = [
    "problem", "method", "run_id", "iteration",
    "y", "best_so_far", "simple_regret",
]


def make_rng(run_id: int) -> np.random.Generator:
    """Reproducible random number generator for each run."""
    return np.random.default_rng(BASE_SEED + run_id)