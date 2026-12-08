"""Figures that compare Random Search, BO-EI and BO-LCB.

Most figures are made from the CSV that experiments/main.py writes. Each one
is saved as PDF for the report and as PNG for the slides.

Usage (from the repo root, after the experiments):
    python -m optimizer.plots
    python -m optimizer.plots --target 0.05
    python -m optimizer.plots --no-bo-runs

The CSV has no x coordinates and no timings, so three figures (Branin
trajectory, timing of one run, 1D GP example) run BO themselves.
--no-bo-runs skips those three.
"""
import argparse
import os

import matplotlib

matplotlib.use("Agg")  # we only save files, no window needed
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from experiments import config  # noqa: E402

# every method keeps the same color in all figures (color-blind safe colors)
METHOD_ORDER = ["random_search", "bo_ei", "bo_lcb"]
METHOD_LABELS = {"random_search": "Random Search", "bo_ei": "BO-EI", "bo_lcb": "BO-LCB"}
METHOD_COLORS = {"random_search": "#f47230", "bo_ei": "#257de0", "bo_lcb": "#00b894"}
PROBLEM_LABELS = {"branin": "Branin (2D)", "hartmann6": "Hartmann-6 (6D)"}

# a log axis can not show 0, so regret values are clipped to this when drawing
# (only for the picture, the data is not changed)
REGRET_FLOOR = 1e-8

plt.rcParams.update({
    "font.size": 11,
    "axes.titlesize": 12,
    "axes.labelsize": 11,
    "legend.fontsize": 10,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "axes.grid": True,
    "grid.color": "#dddddd",
    "grid.linewidth": 0.6,
    "lines.linewidth": 2.0,
})


def load_results(path=os.path.join(config.RESULTS_DIR, "all_results.csv")):
    """Read the results CSV and make sure it has the columns we need."""
    df = pd.read_csv(path)
    missing = [c for c in config.CSV_COLUMNS if c not in df.columns]
    if missing:
        raise ValueError(f"{path} is missing columns: {missing}")
    if df[config.CSV_COLUMNS].isna().any().any():
        raise ValueError(f"{path} contains NaN values")
    return df


def methods_in(df):
    """Methods found in df, in METHOD_ORDER."""
    present = set(df["method"])
    return [m for m in METHOD_ORDER if m in present]


def f_min_of(df, problem):
    """Global minimum of the problem, recovered as best_so_far - simple_regret."""
    sub = df[df["problem"] == problem]
    return float(np.median(sub["best_so_far"] - sub["simple_regret"]))


def curves(df, problem, method, column):
    """One column of the results as a (n_runs, budget) table."""
    sub = df[(df["problem"] == problem) & (df["method"] == method)]
    table = sub.pivot(index="run_id", columns="iteration", values=column)
    return table.sort_index(axis=1)


def mean_std(table):
    """Mean and sample std over the runs at every iteration."""
    mean = table.mean(axis=0).to_numpy()
    if len(table) > 1:
        std = table.std(axis=0, ddof=1).to_numpy()
    else:
        std = np.zeros_like(mean)
    return mean, std


def final_values(df, column="simple_regret"):
    """Value at the last iteration of each run."""
    last = df.groupby(["problem", "method", "run_id"])["iteration"].transform("max")
    return df[df["iteration"] == last][["problem", "method", "run_id", column]]


def evaluations_to_target(df, target):
    """First iteration where simple_regret <= target, for each run.

    If a run never gets there we store NaN, so it still counts as "not reached".
    """
    rows = []
    for (problem, method, run_id), g in df.groupby(["problem", "method", "run_id"]):
        g = g.sort_values("iteration")
        reached = g[g["simple_regret"] <= target]
        first = float(reached["iteration"].iloc[0]) if len(reached) else np.nan
        rows.append({"problem": problem, "method": method, "run_id": run_id,
                     "evaluations_to_target": first})
    return pd.DataFrame(rows)


def paired_final(df, problem, method_a, method_b):
    """Final regret of two methods side by side, matched by run_id.

    The same run_id means the same seed for every method, so we can compare
    the runs one by one instead of only looking at the means.
    """
    final = final_values(df[df["problem"] == problem])
    wide = final.pivot(index="run_id", columns="method", values="simple_regret")
    missing = [m for m in (method_a, method_b) if m not in wide.columns]
    if missing:
        raise ValueError(f"no results for {missing} on {problem}")
    return wide[[method_a, method_b]].dropna().reset_index()


def paired_wins(df, problem, method_a, method_b, tol=1e-12):
    """Count the runs where method_b is better, worse or equal to method_a."""
    pairs = paired_final(df, problem, method_a, method_b)
    diff = pairs[method_a] - pairs[method_b]   # positive -> method_b is better
    return {"b_better": int((diff > tol).sum()),
            "a_better": int((diff < -tol).sum()),
            "equal": int((diff.abs() <= tol).sum()),
            "runs": int(len(pairs))}


def plot_convergence(df, problem, ax=None, zoom="auto"):
    """Mean best-so-far value of each method with a band of +-1 standard error.

    We use the standard error (std / sqrt(n_runs)) and not the plain std,
    because the std band went below the global minimum in the first
    iterations, which is impossible for a best-so-far value. The spread over
    the runs is shown in the regret and final distribution figures instead.

    In the first iterations the values are very large, so the last part of
    the curves is flat on this scale. Then a small inset shows the second
    half of the budget on its own y scale. zoom="auto" adds the inset only
    when the second half takes less than 20 % of the y range (Branin needs
    it, Hartmann-6 does not). zoom=True or False forces it on or off.
    """
    if ax is None:
        _, ax = plt.subplots(figsize=(6, 4))
    f_min = f_min_of(df, problem)
    lines = []
    for method in methods_in(df[df["problem"] == problem]):
        table = curves(df, problem, method, "best_so_far")
        mean, std = mean_std(table)
        sem = std / np.sqrt(len(table))
        it = table.columns.to_numpy()
        lines.append((method, it, mean, sem))
        color = METHOD_COLORS[method]
        ax.plot(it, mean, color=color, label=METHOD_LABELS[method])
        ax.fill_between(it, mean - sem, mean + sem, color=color, alpha=0.15, linewidth=0)

    ax.axhline(f_min, color="#666666", linestyle="--", linewidth=1.2,
               label="Global minimum")
    n_runs = df[df["problem"] == problem]["run_id"].nunique()
    ax.set_title(f"{PROBLEM_LABELS.get(problem, problem)}: convergence")
    ax.set_xlabel("Number of function evaluations")
    ax.set_ylabel(f"Best objective so far (mean ± s.e., {n_runs} runs)")
    ax.legend(frameon=False, loc="upper right")

    if not lines:
        return ax
    budget = max(it[-1] for _, it, _, _ in lines)
    half = budget // 2
    if zoom == "auto":
        low = min(float(np.min(m - e)) for _, _, m, e in lines)
        high = max(float(np.max(m + e)) for _, _, m, e in lines)
        late = max(float(np.max((m + e)[it >= half])) for _, it, m, e in lines)
        zoom = (late - min(low, f_min)) < 0.2 * (high - min(low, f_min))
    if zoom:
        inset = ax.inset_axes([0.42, 0.18, 0.54, 0.42])
        top = f_min
        for method, it, mean, sem in lines:
            keep = it >= half
            color = METHOD_COLORS[method]
            inset.plot(it[keep], mean[keep], color=color, linewidth=1.5)
            inset.fill_between(it[keep], (mean - sem)[keep], (mean + sem)[keep],
                               color=color, alpha=0.15, linewidth=0)
            top = max(top, float(np.max((mean + sem)[keep])))
        inset.axhline(f_min, color="#666666", linestyle="--", linewidth=1.0)
        margin = 0.08 * (top - f_min) if top > f_min else 1.0
        inset.set_ylim(f_min - margin, top + margin)
        inset.set_xlim(half, budget)
        inset.tick_params(labelsize=8)
        inset.set_title(f"evaluations {half}–{budget}", fontsize=8)
        inset.set_facecolor("white")
    return ax


def plot_regret(df, problem, ax=None):
    """Median simple regret (log scale) with the 25-75 % band.

    We use the median and not the mean because a few bad runs can pull the
    mean up a lot when the values are on a log scale.
    """
    if ax is None:
        _, ax = plt.subplots(figsize=(6, 4))
    for method in methods_in(df[df["problem"] == problem]):
        table = curves(df, problem, method, "simple_regret")
        it = table.columns.to_numpy()
        # clip zeros so they show up on the log axis
        values = np.maximum(table.to_numpy(), REGRET_FLOOR)
        median = np.median(values, axis=0)
        q25, q75 = np.percentile(values, [25, 75], axis=0)
        color = METHOD_COLORS[method]
        ax.plot(it, median, color=color, label=METHOD_LABELS[method])
        ax.fill_between(it, q25, q75, color=color, alpha=0.15, linewidth=0)

    ax.set_yscale("log")
    ax.set_title(f"{PROBLEM_LABELS.get(problem, problem)}: simple regret")
    ax.set_xlabel("Number of function evaluations")
    ax.set_ylabel("Simple regret (median, 25–75 %)")
    ax.legend(frameon=False)
    return ax


def plot_final_distribution(df, problem, ax=None, seed=0):
    """Box plot of the final regret, with every run drawn on top as a dot.

    With 30 runs the dots show more than the box alone (outliers, gaps).
    """
    if ax is None:
        _, ax = plt.subplots(figsize=(6, 4))
    final = final_values(df[df["problem"] == problem])
    methods = methods_in(final)
    data = [np.maximum(final[final["method"] == m]["simple_regret"].to_numpy(), REGRET_FLOOR)
            for m in methods]

    box = ax.boxplot(data, widths=0.5, patch_artist=True, showfliers=False,
                     medianprops={"color": "#191919", "linewidth": 1.5})
    jitter_rng = np.random.default_rng(seed)  # small sideways shift so dots do not overlap
    for i, (method, values) in enumerate(zip(methods, data), start=1):
        box["boxes"][i - 1].set(facecolor=METHOD_COLORS[method], alpha=0.25,
                                edgecolor=METHOD_COLORS[method])
        x = i + jitter_rng.uniform(-0.12, 0.12, size=len(values))
        ax.scatter(x, values, s=18, color=METHOD_COLORS[method], zorder=3,
                   edgecolors="white", linewidths=0.6)

    ax.set_xticks(range(1, len(methods) + 1), [METHOD_LABELS[m] for m in methods])
    ax.set_yscale("log")
    ax.grid(axis="x", visible=False)
    ax.set_title(f"{PROBLEM_LABELS.get(problem, problem)}: final simple regret")
    ax.set_ylabel("Final simple regret (one dot = one run)")
    return ax


def plot_success_rate(df, problem, target, ax=None):
    """Percentage of runs that already reached regret <= target, per evaluation."""
    if ax is None:
        _, ax = plt.subplots(figsize=(6, 4))
    for method in methods_in(df[df["problem"] == problem]):
        table = curves(df, problem, method, "simple_regret")
        rate = 100.0 * (table.to_numpy() <= target).mean(axis=0)
        ax.step(table.columns.to_numpy(), rate, where="post",
                color=METHOD_COLORS[method], label=METHOD_LABELS[method])

    ax.set_ylim(-2, 102)
    ax.set_title(f"{PROBLEM_LABELS.get(problem, problem)}: runs with regret ≤ {target:g}")
    ax.set_xlabel("Number of function evaluations")
    ax.set_ylabel("Runs that reached the target (%)")
    ax.legend(frameon=False)
    return ax


def plot_branin_trajectory(X, n_init, f, bounds, ax=None,
                           title="Branin: points chosen by BO-EI"):
    """Draw the points BO evaluated on top of the Branin contour plot.

    The grid is only for the background picture, the optimizer never sees it.
    """
    if ax is None:
        _, ax = plt.subplots(figsize=(6, 5))
    bounds = np.asarray(bounds, dtype=np.float64)
    x1 = np.linspace(bounds[0, 0], bounds[0, 1], 200)
    x2 = np.linspace(bounds[1, 0], bounds[1, 1], 200)
    G1, G2 = np.meshgrid(x1, x2)
    Z = np.array([f(np.array([a, b])) for a, b in zip(G1.ravel(), G2.ravel())])
    Z = Z.reshape(G1.shape)

    # log scale, otherwise the flat valleys of Branin are not visible
    filled = ax.contourf(G1, G2, np.log10(Z - Z.min() + 1e-3), levels=30, cmap="Greys_r")
    plt.colorbar(filled, ax=ax, label="log10(f(x) − min f + 0.001)")

    X = np.asarray(X, dtype=np.float64)
    ax.scatter(X[:n_init, 0], X[:n_init, 1], marker="s", s=40, color="#f47230",
               edgecolors="white", linewidths=0.8, label="Initial LHS points", zorder=3)
    order = np.arange(len(X) - n_init)
    ax.scatter(X[n_init:, 0], X[n_init:, 1], c=order, cmap="Blues", s=40,
               vmin=-0.3 * max(len(order), 1), edgecolors="#257de0",
               linewidths=0.8, label="BO points (darker = later)", zorder=3)
    # f is evaluated again here just to mark the best point
    best = X[int(np.argmin([f(x) for x in X]))]
    ax.scatter(*best, marker="*", s=220, color="#ffffff", edgecolors="#191919",
               linewidths=1.0, label="Best point found", zorder=4)

    ax.set_xlim(bounds[0])
    ax.set_ylim(bounds[1])
    ax.set_xlabel("$x_1$")
    ax.set_ylabel("$x_2$")
    ax.set_title(title)
    ax.grid(False)
    # legend below the plot so it does not cover any points
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.13), ncol=3,
              fontsize=8, frameon=False)
    return ax


def plot_paired_final(df, problem, method_a="random_search", method_b="bo_ei", ax=None):
    """Scatter of final regret, method_a on x and method_b on y, one dot per seed.

    Dots below the diagonal are seeds where method_b did better. This shows
    if a method wins in most seeds or only on average.
    """
    if ax is None:
        _, ax = plt.subplots(figsize=(4.8, 4.5))
    pairs = paired_final(df, problem, method_a, method_b)
    a = np.maximum(pairs[method_a].to_numpy(), REGRET_FLOOR)
    b = np.maximum(pairs[method_b].to_numpy(), REGRET_FLOOR)

    low = min(a.min(), b.min()) / 2
    high = max(a.max(), b.max()) * 2
    ax.plot([low, high], [low, high], color="#666666", linestyle="--", linewidth=1.2)
    ax.scatter(a, b, s=30, color=METHOD_COLORS[method_b], edgecolors="white",
               linewidths=0.6, zorder=3)

    # short explanation in the corner instead of a legend
    wins = paired_wins(df, problem, method_a, method_b)
    ax.text(0.04, 0.96,
            f"One dot = one seed\n"
            f"Under the dashed line: {METHOD_LABELS[method_b]} better\n"
            f"{METHOD_LABELS[method_b]} better in {wins['b_better']} of {wins['runs']} runs",
            transform=ax.transAxes, va="top", fontsize=9)
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.set_xlim(low, high)
    ax.set_ylim(low, high)
    ax.set_aspect("equal")
    ax.set_xlabel(f"Final regret, {METHOD_LABELS[method_a]}")
    ax.set_ylabel(f"Final regret, {METHOD_LABELS[method_b]}")
    ax.set_title(f"{PROBLEM_LABELS.get(problem, problem)}: same seed, two methods")
    return ax


def plot_regret_panels(df, problems=None):
    """Regret plots of all problems next to each other, for a wide figure in the report."""
    problems = problems or [p for p in config.PROBLEMS if p in set(df["problem"])]
    fig, axes = plt.subplots(1, len(problems), figsize=(5.5 * len(problems), 4),
                             squeeze=False)
    for ax, problem in zip(axes[0], problems):
        plot_regret(df, problem, ax=ax)
    # keep the legend only in the first panel
    for ax in axes[0][1:]:
        ax.get_legend().remove()
    fig.tight_layout()
    return fig


def plot_bo_timing(history, ax=None, title="Time per BO iteration"):
    """Time of each BO iteration split into GP fit, acquisition search and f call.

    For cheap test functions the f call is almost nothing compared to the
    rest, which is what we want to show in the computational cost part.
    """
    if ax is None:
        _, ax = plt.subplots(figsize=(6, 4))
    it = np.arange(1, history.n_iterations + 1)
    parts = (("GP fit", history.fit_seconds, "#6a4ce2"),
             ("Acquisition search", history.acq_seconds, "#f2a600"),
             ("Objective evaluation", history.eval_seconds, "#9c9c9c"))
    bottom = np.zeros(len(it))
    for label, values, color in parts:
        ax.bar(it, values, bottom=bottom, width=0.85, color=color, label=label,
               linewidth=0)
        bottom += values

    ax.set_xlabel("BO iteration (after the start points)")
    ax.set_ylabel("Time (seconds)")
    ax.set_title(title)
    ax.grid(axis="x", visible=False)
    # legend below the plot so it does not cover the bars
    ax.legend(frameon=False, loc="upper center", bbox_to_anchor=(0.5, -0.18), ncol=3,
              fontsize=9)
    return ax


def plot_gp_illustration(f, X, y, gp, low, high, xi=0.01, axes=None):
    """Two-panel picture of one BO step in 1D: GP on top, EI below.

    Only used to explain the method in the report. The true f is drawn for
    comparison but the GP is fitted only on X, y.
    """
    from optimizer.acquisition import expected_improvement

    if axes is None:
        _, axes = plt.subplots(2, 1, figsize=(6, 5), sharex=True,
                               gridspec_kw={"height_ratios": [2, 1]})
    ax_gp, ax_ei = axes
    grid = np.linspace(low, high, 400)
    mean, std = gp.predict(grid.reshape(-1, 1))
    mean, std = np.ravel(mean), np.ravel(std)
    true = np.array([f(np.array([g])) for g in grid])
    X = np.ravel(X)
    y = np.ravel(y)

    ax_gp.plot(grid, true, color="#666666", linestyle="--", linewidth=1.2, label="True f(x)")
    ax_gp.plot(grid, mean, color="#257de0", label="GP mean μ(x)")
    ax_gp.fill_between(grid, mean - 2 * std, mean + 2 * std, color="#257de0",
                       alpha=0.15, linewidth=0, label="μ(x) ± 2σ(x)")
    ax_gp.scatter(X, y, s=40, color="#191919", zorder=3, label="Observations")
    ax_gp.axhline(y.min(), color="#f47230", linewidth=1.0, label="Best value so far")
    ax_gp.set_ylabel("f(x)")
    ax_gp.set_title("One BO step: GP model and Expected Improvement")
    ax_gp.legend(frameon=False, fontsize=8, ncol=2)

    ei = expected_improvement(mean, std, y.min(), xi=xi)
    best = grid[int(np.argmax(ei))]
    ax_ei.fill_between(grid, 0, ei, color="#00b894", alpha=0.3, linewidth=0)
    ax_ei.plot(grid, ei, color="#00b894", label="EI(x)")
    ax_ei.axvline(best, color="#191919", linewidth=1.0, linestyle=":")
    # leave some room above the peak so the label does not sit on the curve
    ax_ei.set_ylim(0, 1.35 * ei.max())
    ax_ei.annotate("next point", (best, ei.max()), xytext=(0, 5),
                   textcoords="offset points", fontsize=9, ha="center", va="bottom",
                   bbox=dict(boxstyle="round,pad=0.2", facecolor="white", edgecolor="none"))
    for ax in axes:
        ax.axvline(best, color="#191919", linewidth=1.0, linestyle=":")
    ax_ei.set_xlabel("x")
    ax_ei.set_ylabel("EI(x)")
    return axes


def save_figure(fig, name, out_dir="figures"):
    """Save fig as PDF and PNG in out_dir and close it."""
    os.makedirs(out_dir, exist_ok=True)
    paths = []
    for ext, extra in (("pdf", {}), ("png", {"dpi": 300})):
        path = os.path.join(out_dir, f"{name}.{ext}")
        fig.savefig(path, bbox_inches="tight", **extra)
        paths.append(path)
    plt.close(fig)
    return paths


def make_result_figures(df, out_dir="figures", target=0.01):
    """All figures that can be made from the results table alone."""
    saved = []
    for problem in [p for p in config.PROBLEMS if p in set(df["problem"])]:
        for name, func in (("convergence", plot_convergence),
                           ("regret", plot_regret),
                           ("final_distribution", plot_final_distribution)):
            fig, ax = plt.subplots(figsize=(6, 4))
            func(df, problem, ax=ax)
            saved += save_figure(fig, f"{problem}_{name}", out_dir)

        fig, ax = plt.subplots(figsize=(6, 4))
        plot_success_rate(df, problem, target, ax=ax)
        saved += save_figure(fig, f"{problem}_evaluations_to_target", out_dir)

        # seed-by-seed comparisons: BO-EI vs RS and BO-LCB vs BO-EI
        methods = set(methods_in(df[df["problem"] == problem]))
        for a, b in (("random_search", "bo_ei"), ("bo_ei", "bo_lcb")):
            if {a, b} <= methods:
                fig, ax = plt.subplots(figsize=(4.8, 4.5))
                plot_paired_final(df, problem, a, b, ax=ax)
                saved += save_figure(fig, f"{problem}_paired_{b}_vs_{a}", out_dir)

    saved += save_figure(plot_regret_panels(df), "regret_panels", out_dir)
    return saved


def make_branin_trajectory(out_dir="figures", run_id=0):
    """Run BO-EI once on Branin (experiment settings) and plot its points."""
    # imported here so the CSV figures still work if these modules are missing
    from benchmarks.benchmark import get_benchmark
    from optimizer.bayesian import bayesian_optimization

    bench = get_benchmark("branin")
    n_init = config.N_INIT["branin"]
    X, _ = bayesian_optimization(
        bench, bench.bounds, config.BUDGET["branin"], n_init, config.make_rng(run_id),
        "ei", xi=config.XI, kappa=config.KAPPA,
        n_candidates=config.N_CANDIDATES, n_refine=config.N_REFINE,
        gp_length_scale=config.GP_LENGTH_SCALE, gp_nu=config.GP_NU,
        gp_noise=config.GP_NOISE,
    )
    fig, ax = plt.subplots(figsize=(6.5, 5))
    plot_branin_trajectory(X, n_init, bench, bench.bounds, ax=ax)
    return save_figure(fig, "branin_trajectory", out_dir)


def _bo_settings():
    """BO settings from config.py, as keyword arguments."""
    return dict(xi=config.XI, kappa=config.KAPPA,
                n_candidates=config.N_CANDIDATES, n_refine=config.N_REFINE,
                gp_length_scale=config.GP_LENGTH_SCALE, gp_nu=config.GP_NU,
                gp_noise=config.GP_NOISE)


def make_timing_figure(out_dir="figures", problem="hartmann6", run_id=0):
    """Run BO-EI once (experiment settings) and plot how long each iteration took."""
    from benchmarks.benchmark import get_benchmark
    from optimizer.bayesian import run_bayesian_optimization

    bench = get_benchmark(problem)
    history = run_bayesian_optimization(
        bench, bench.bounds, config.BUDGET[problem], config.N_INIT[problem],
        config.make_rng(run_id), "ei", **_bo_settings())
    fig, ax = plt.subplots(figsize=(6, 4))
    plot_bo_timing(history, ax=ax,
                   title=f"{PROBLEM_LABELS.get(problem, problem)}: time per BO-EI iteration")
    print(f"{problem} BO-EI run {run_id}: total {history.total_seconds:.2f} s, "
          f"BO overhead {history.overhead_seconds:.2f} s, "
          f"objective calls {np.sum(history.eval_seconds) + history.init_eval_seconds:.4f} s")
    return save_figure(fig, f"{problem}_bo_timing", out_dir)


def make_gp_illustration(out_dir="figures", length_scale=0.15):
    """1D example of one BO step on the Forrester function, for the report.

    We use a smaller length scale than in the experiments here, otherwise
    the GP is too smooth on [0, 1] to show anything interesting.
    """
    from surrogate.gaussian_model import GaussianProcess

    def forrester(x):
        x = float(np.ravel(x)[0])
        return (6 * x - 2) ** 2 * np.sin(12 * x - 4)

    X = np.array([[0.05], [0.3], [0.55], [0.95]])
    y = np.array([forrester(x) for x in X])
    gp = GaussianProcess(length_scale, config.GP_NU, config.GP_NOISE,
                         bounds=np.array([[0.0, 1.0]])).fit(X, y)
    fig, axes = plt.subplots(2, 1, figsize=(6, 5), sharex=True,
                             gridspec_kw={"height_ratios": [2, 1]})
    plot_gp_illustration(forrester, X, y, gp, 0.0, 1.0, xi=config.XI, axes=axes)
    fig.tight_layout()
    return save_figure(fig, "gp_illustration", out_dir)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Make all comparison figures.")
    parser.add_argument("--results", default=os.path.join(config.RESULTS_DIR, "all_results.csv"))
    parser.add_argument("--out", default="figures")
    parser.add_argument("--target", type=float, default=0.01,
                        help="simple regret target for the success-rate plot")
    parser.add_argument("--no-bo-runs", action="store_true",
                        help="skip the figures that need their own BO runs")
    args = parser.parse_args(argv)

    df = load_results(args.results)
    saved = make_result_figures(df, args.out, args.target)
    if not args.no_bo_runs:
        saved += make_branin_trajectory(args.out)
        saved += make_timing_figure(args.out)
        saved += make_gp_illustration(args.out)
    for path in saved:
        print("saved", path)

    # print the evaluations-to-target numbers so they can go into the report
    ett = evaluations_to_target(df, args.target)
    summary = ett.groupby(["problem", "method"])["evaluations_to_target"].agg(
        reached=lambda s: int(s.notna().sum()), runs="size", median="median")
    print(f"\nEvaluations to reach simple regret <= {args.target:g}:")
    print(summary.to_string())

    # and the seed-by-seed win counts
    print("\nPaired comparison of the final regret (same seed):")
    for problem in [p for p in config.PROBLEMS if p in set(df["problem"])]:
        methods = set(methods_in(df[df["problem"] == problem]))
        for a, b in (("random_search", "bo_ei"), ("random_search", "bo_lcb"),
                     ("bo_ei", "bo_lcb")):
            if {a, b} <= methods:
                w = paired_wins(df, problem, a, b)
                print(f"  {problem:9s} {METHOD_LABELS[b]:>13s} vs {METHOD_LABELS[a]:<13s}: "
                      f"better {w['b_better']}, worse {w['a_better']}, "
                      f"equal {w['equal']} of {w['runs']}")


if __name__ == "__main__":
    main()
