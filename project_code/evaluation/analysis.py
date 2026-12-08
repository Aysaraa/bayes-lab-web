"""
Reads the CSV files written by ``experiments.py`` (long format: one row per
function evaluation), compares Bayesian optimization with Random Search and
produces convergence plots and summary tables.

This file is NOT a model file, but it still does not import ``config``: the
column names and ``f_min`` values are arguments with defaults, so it works with
whatever ``config.CSV_COLUMNS`` contains as long as the names are mapped.

Expected columns (override via ``cols=``):
    problem, method, run_id, eval (1-based evaluation index), y
Optional: ``best_so_far`` (recomputed from ``y`` if absent).
"""
from __future__ import annotations

import glob
import os

import numpy as np
import pandas as pd

try:  # allow both package-style and flat (sys.path) imports
    from .metrics import best_so_far, mean_std, simple_regret
except ImportError:  # pragma: no cover
    from metrics import best_so_far, mean_std, simple_regret

DEFAULT_COLS = {"problem": "problem", "method": "method", "run_id": "run_id",
                "eval": "eval", "y": "y"}
# Known global minima of the benchmarks (same values as Benchmark.f_min).
DEFAULT_F_MIN = {"branin": 0.397887357729739, "hartmann6": -3.32237}


def load_results(results_dir: str = "results") -> pd.DataFrame:
    """Concatenate every ``*.csv`` in ``results_dir``."""
    files = sorted(glob.glob(os.path.join(results_dir, "*.csv")))
    if not files:
        raise FileNotFoundError(f"no CSV files found in '{results_dir}'")
    return pd.concat((pd.read_csv(p) for p in files), ignore_index=True)


def build_curves(df: pd.DataFrame, problem: str, method: str,
                 cols: dict | None = None) -> tuple[np.ndarray, np.ndarray]:
    """Return ``(run_ids, y_matrix)`` with ``y_matrix`` of shape (n_runs, budget)."""
    c = {**DEFAULT_COLS, **(cols or {})}
    sub = df[(df[c["problem"]] == problem) & (df[c["method"]] == method)]
    if sub.empty:
        raise ValueError(f"no rows for problem={problem!r}, method={method!r}")
    run_ids, rows = [], []
    for rid, g in sub.groupby(c["run_id"]):
        rows.append(g.sort_values(c["eval"])[c["y"]].to_numpy(dtype=np.float64))
        run_ids.append(rid)
    lengths = {len(r) for r in rows}
    if len(lengths) != 1:
        raise ValueError(f"runs of {problem}/{method} have different lengths: {sorted(lengths)}")
    return np.array(run_ids), np.vstack(rows)


def regret_curves(df, problem, method, f_min, cols=None) -> np.ndarray:
    """Simple-regret curves, shape (n_runs, budget)."""
    _, Y = build_curves(df, problem, method, cols)
    return np.vstack([simple_regret(y, f_min) for y in Y])


def best_curves(df, problem, method, cols=None) -> np.ndarray:
    """Best-so-far curves, shape (n_runs, budget)."""
    _, Y = build_curves(df, problem, method, cols)
    return np.vstack([best_so_far(y) for y in Y])


def evals_to_threshold(regret: np.ndarray, threshold: float) -> np.ndarray:
    """First evaluation (1-based) where regret <= threshold, per run.

    Runs that never reach it get ``np.nan``. ``regret``: (n_runs, budget).
    """
    hit = regret <= threshold
    first = np.where(hit.any(axis=1), hit.argmax(axis=1) + 1, np.nan)
    return first.astype(np.float64)


def summary_table(df, problems=None, methods=None, f_min=None, cols=None,
                  threshold: float = 1e-2) -> pd.DataFrame:
    """One row per (problem, method): final best / regret statistics.

    Columns: n_runs, budget, final_best_mean/std, final_regret_mean/std/median,
    success_rate (fraction of runs reaching ``threshold``),
    evals_to_threshold_mean (over successful runs only).
    """
    c = {**DEFAULT_COLS, **(cols or {})}
    f_min = {**DEFAULT_F_MIN, **(f_min or {})}
    problems = problems or sorted(df[c["problem"]].unique())
    methods = methods or sorted(df[c["method"]].unique())
    out = []
    for p in problems:
        for m in methods:
            if df[(df[c["problem"]] == p) & (df[c["method"]] == m)].empty:
                continue
            B = best_curves(df, p, m, cols)
            R = B - f_min[p]
            fb_m, fb_s = mean_std(B[:, -1:])
            fr_m, fr_s = mean_std(R[:, -1:])
            e = evals_to_threshold(R, threshold)
            out.append({
                "problem": p, "method": m, "n_runs": R.shape[0], "budget": R.shape[1],
                "final_best_mean": fb_m[0], "final_best_std": fb_s[0],
                "final_regret_mean": fr_m[0], "final_regret_std": fr_s[0],
                "final_regret_median": float(np.median(R[:, -1])),
                "success_rate": float(np.mean(~np.isnan(e))),
                "evals_to_threshold_mean": float(np.nanmean(e)) if (~np.isnan(e)).any() else np.nan,
            })
    return pd.DataFrame(out)


def paired_test(df, problem, method_a, method_b, f_min, cols=None) -> dict:
    """Paired Wilcoxon signed-rank test on final regret (same run_id = same seed).

    Returns ``{"n", "statistic", "p_value", "median_diff"}`` where
    ``median_diff = median(regret_a - regret_b)`` (negative: A is better).
    """
    from scipy.stats import wilcoxon
    ia, Ya = build_curves(df, problem, method_a, cols)
    ib, Yb = build_curves(df, problem, method_b, cols)
    common = np.intersect1d(ia, ib)
    if common.size < 2:
        raise ValueError("need at least 2 common run_ids for a paired test")
    ra = np.array([best_so_far(Ya[list(ia).index(r)])[-1] for r in common]) - f_min
    rb = np.array([best_so_far(Yb[list(ib).index(r)])[-1] for r in common]) - f_min
    d = ra - rb
    if np.allclose(d, 0):
        stat, p = 0.0, 1.0
    else:
        res = wilcoxon(ra, rb)
        stat, p = float(res.statistic), float(res.pvalue)
    return {"n": int(common.size), "statistic": stat, "p_value": p,
            "median_diff": float(np.median(d))}


def plot_convergence(df, problem, f_min, methods=None, cols=None,
                     out_path: str | None = None):
    """Two panels: mean best-so-far and mean simple regret (log y), +/- 1 std."""
    import matplotlib
    if out_path:
        matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    c = {**DEFAULT_COLS, **(cols or {})}
    methods = methods or sorted(df[df[c["problem"]] == problem][c["method"]].unique())
    fig, axes = plt.subplots(1, 2, figsize=(11, 4))
    for m in methods:
        B = best_curves(df, problem, m, cols)
        x = np.arange(1, B.shape[1] + 1)
        mu, sd = mean_std(B)
        axes[0].plot(x, mu, label=m)
        axes[0].fill_between(x, mu - sd, mu + sd, alpha=0.2)
        R = B - f_min
        mu, sd = mean_std(R)
        axes[1].plot(x, mu, label=m)
        axes[1].fill_between(x, np.maximum(mu - sd, 1e-12), mu + sd, alpha=0.2)
    axes[0].set(title=f"{problem}: best-so-far", xlabel="evaluations", ylabel="best objective value")
    axes[1].set(title=f"{problem}: simple regret", xlabel="evaluations",
                ylabel="simple regret", yscale="log")
    axes[0].axhline(f_min, ls="--", c="gray", lw=0.8)
    for ax in axes:
        ax.grid(alpha=0.3)
        ax.legend()
    fig.tight_layout()
    if out_path:
        os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
        fig.savefig(out_path, dpi=200)
        plt.close(fig)
    return fig


def plot_final_regret_boxplot(df, problem, f_min, methods=None, cols=None,
                              out_path: str | None = None):
    """Boxplot of final simple regret across seeds, one box per method."""
    import matplotlib
    if out_path:
        matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    c = {**DEFAULT_COLS, **(cols or {})}
    methods = methods or sorted(df[df[c["problem"]] == problem][c["method"]].unique())
    data = [regret_curves(df, problem, m, f_min, cols)[:, -1] for m in methods]
    fig, ax = plt.subplots(figsize=(5, 4))
    ax.boxplot(data, tick_labels=methods)
    ax.set(title=f"{problem}: final regret across seeds", ylabel="simple regret", yscale="log")
    ax.grid(alpha=0.3)
    fig.tight_layout()
    if out_path:
        os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
        fig.savefig(out_path, dpi=200)
        plt.close(fig)
    return fig


def run_analysis(results_dir: str = "results", out_dir: str = "results/figures",
                 f_min: dict | None = None, cols: dict | None = None,
                 threshold: float = 1e-2) -> pd.DataFrame:
    """Load CSVs, save figures + ``summary.csv``, print the table, return it."""
    c = {**DEFAULT_COLS, **(cols or {})}
    f_min = {**DEFAULT_F_MIN, **(f_min or {})}
    df = load_results(results_dir)
    table = summary_table(df, f_min=f_min, cols=cols, threshold=threshold)
    os.makedirs(out_dir, exist_ok=True)
    table.to_csv(os.path.join(out_dir, "summary.csv"), index=False)
    for p in sorted(df[c["problem"]].unique()):
        plot_convergence(df, p, f_min[p], cols=cols,
                         out_path=os.path.join(out_dir, f"convergence_{p}.png"))
        plot_final_regret_boxplot(df, p, f_min[p], cols=cols,
                                  out_path=os.path.join(out_dir, f"final_regret_{p}.png"))
    print(table.to_string(index=False))
    return table


if __name__ == "__main__":
    run_analysis()