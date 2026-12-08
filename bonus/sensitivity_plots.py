"""Figures and a summary table for the sensitivity analysis.

Reads data/sensitivity/sensitivity_runs.csv (made by bonus/sensitivity.py)
and makes, for each problem, one figure with three panels:
xi (EI), kappa (LCB) and n_init (EI and LCB).
Each dot is the final simple regret of one seed, the black-edged marker
is the median and the vertical line goes from the 25th to the 75th percentile.

Usage:
    python -m bonus.sensitivity_plots
"""

import argparse
import os

import numpy as np
import pandas as pd

from bonus import paths
from experiments import config
from optimizer import plots  # same colors and style as the report figures
import matplotlib.pyplot as plt

IN_FILE = os.path.join(paths.DATA_DIR, "sensitivity", "sensitivity_runs.csv")
OUT_DIR = os.path.join(paths.DATA_DIR, "sensitivity")

TARGET = 0.01        # same success threshold as in the report
REGRET_FLOOR = 1e-6  # so that log scale works if a run finds the exact minimum
PROBLEM_TITLES = {"branin": "Branin (2D)", "hartmann6": "Hartmann-6 (6D)"}
ACQ_METHOD = {"ei": "bo_ei", "lcb": "bo_lcb"}


def final_results(runs):
    """One row per run: final regret and how many evaluations it needed to reach TARGET."""
    keys = ["problem", "acquisition", "xi", "kappa", "n_init", "run_id"]
    rows = []
    for key, g in runs.groupby(keys):
        g = g.sort_values("iteration")
        hit = g.loc[g["simple_regret"] < TARGET, "iteration"]
        rows.append(dict(zip(keys, key),
                         final_regret=g["simple_regret"].iloc[-1],
                         evals_to_target=hit.iloc[0] if len(hit) else np.nan,
                         seconds=g["seconds"].iloc[0]))
    return pd.DataFrame(rows)


def study_rows(final, problem, study):
    """Select the runs of one study. Returns (DataFrame, column that changes)."""
    d = final[final["problem"] == problem]
    n0 = config.N_INIT[problem]
    if study == "xi":
        d = d[(d.acquisition == "ei") & (d.n_init == n0)]
        return d, "xi"
    if study == "kappa":
        d = d[(d.acquisition == "lcb") & (d.n_init == n0)]
        return d, "kappa"
    # n_init study: default xi and kappa only
    d = d[np.isclose(d.xi, config.XI) & np.isclose(d.kappa, config.KAPPA)]
    return d, "n_init"


def summary_table(final):
    """Median, quartiles, success rate and evaluations to target for every setting."""
    rows = []
    for problem in config.PROBLEMS:
        for study in ["xi", "kappa", "n_init"]:
            d, col = study_rows(final, problem, study)
            for (acq, value), g in d.groupby(["acquisition", col]):
                r = g["final_regret"]
                rows.append({
                    "problem": problem,
                    "study": study,
                    "acquisition": acq,
                    "value": value,
                    "n_seeds": len(g),
                    "median_regret": r.median(),
                    "q25_regret": r.quantile(0.25),
                    "q75_regret": r.quantile(0.75),
                    "mean_regret": r.mean(),
                    "success_rate": (r < TARGET).mean(),
                    "median_evals_to_target": g["evals_to_target"].median(),
                    "mean_seconds": g["seconds"].mean(),
                })
    return pd.DataFrame(rows)


def draw_panel(ax, d, col, default, title):
    """Dots for single seeds, median marker and IQR line for each value of col."""
    values = sorted(d[col].unique())
    pos = {v: i for i, v in enumerate(values)}
    acqs = sorted(d["acquisition"].unique())
    offsets = {a: (0.0 if len(acqs) == 1 else (-0.15 if a == "ei" else 0.15)) for a in acqs}
    rng = np.random.default_rng(0)  # only for the small x jitter of the dots

    # light band behind the setting we used in the main experiments
    if default in pos:
        ax.axvspan(pos[default] - 0.4, pos[default] + 0.4, color="#eeeeee", zorder=0)

    for acq in acqs:
        method = ACQ_METHOD[acq]
        color = plots.METHOD_COLORS[method]
        meds = []
        for v in values:
            r = np.maximum(d.loc[(d[col] == v) & (d.acquisition == acq), "final_regret"], REGRET_FLOOR)
            x = pos[v] + offsets[acq]
            ax.scatter(x + rng.uniform(-0.06, 0.06, len(r)), r, s=14, color=color,
                       alpha=0.45, linewidths=0, zorder=2)
            q25, med, q75 = np.quantile(r, [0.25, 0.5, 0.75])
            ax.plot([x, x], [q25, q75], color="#191919", linewidth=1.5, zorder=3)
            meds.append((x, med))
        xs, ms = zip(*meds)
        ax.plot(xs, ms, color=color, linewidth=1.2, zorder=3)
        ax.scatter(xs, ms, s=46, color=color, edgecolors="#191919", linewidths=1.0,
                   zorder=4, label=plots.METHOD_LABELS[method])

    ax.axhline(TARGET, color="#666666", linestyle="--", linewidth=1.0,
               label=f"target {TARGET:g}")
    ax.set_yscale("log")
    ax.set_xticks(range(len(values)))
    ax.set_xticklabels([f"{v:g}" for v in values])
    ax.set_xlim(-0.6, len(values) - 0.4)
    ax.set_title(title)


def make_figure(final, problem, out_dir):
    fig, axes = plt.subplots(1, 3, figsize=(13, 4.2), sharey=True)
    d, _ = study_rows(final, problem, "xi")
    draw_panel(axes[0], d, "xi", config.XI, "EI: exploration ξ")
    d, _ = study_rows(final, problem, "kappa")
    draw_panel(axes[1], d, "kappa", config.KAPPA, "LCB: exploration κ")
    d, _ = study_rows(final, problem, "n_init")
    draw_panel(axes[2], d, "n_init", config.N_INIT[problem],
               f"Initial LHS points (budget {config.BUDGET[problem]})")

    axes[0].set_ylabel("final simple regret (log)")
    axes[2].legend(loc="upper right")
    fig.suptitle(f"{PROBLEM_TITLES[problem]}: sensitivity of BO "
                 f"(gray band = setting of the main experiments, "
                 f"{final.run_id.nunique()} seeds)", fontsize=12)
    fig.tight_layout()
    for ext in ["pdf", "png"]:
        fig.savefig(os.path.join(out_dir, f"sensitivity_{problem}.{ext}"), dpi=200)
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description="Plots for the sensitivity analysis")
    parser.add_argument("--runs", default=IN_FILE)
    parser.add_argument("--out", default=OUT_DIR)
    args = parser.parse_args()

    runs = pd.read_csv(args.runs)
    final = final_results(runs)
    os.makedirs(args.out, exist_ok=True)

    table = summary_table(final)
    table.to_csv(os.path.join(args.out, "sensitivity_summary.csv"), index=False)
    print(table.to_string(index=False, float_format=lambda v: f"{v:.3g}"))

    for problem in sorted(final["problem"].unique()):
        make_figure(final, problem, args.out)
        print(f"saved sensitivity_{problem}.pdf/.png")


if __name__ == "__main__":
    main()
