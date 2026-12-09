"""JSON data for the BayesLab web app.

Every function returns plain Python lists and dicts that can be sent as JSON.
The numbers come from the real group code (through lab.py) or from the
result files of the main experiments and the sensitivity analysis.
"""

import json
import math
import os
from functools import lru_cache

import numpy as np
import pandas as pd

from bonus import lab, paths

METHODS = ["random_search", "bo_ei", "bo_lcb"]
TARGET = 0.01
SENS_DIR = os.path.join(paths.DATA_DIR, "sensitivity")
GRID_2D = 50  # grid size of the 2D pictures (50 x 50 points)


# ------------------------------------------------------------------ helpers
def clean(obj):
    """numpy -> plain Python, NaN/inf -> None (JSON has no NaN)."""
    if isinstance(obj, dict):
        return {k: clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [clean(v) for v in obj]
    if isinstance(obj, np.ndarray):
        return clean(obj.tolist())
    if isinstance(obj, (np.floating, float)):
        v = float(obj)
        return v if math.isfinite(v) else None
    if isinstance(obj, np.integer):
        return int(obj)
    return obj


def rounded(values, digits=4):
    """Round to a number of significant digits to keep the JSON small."""
    out = []
    for v in np.asarray(values, dtype=float).ravel():
        out.append(float(f"{v:.{digits}g}") if math.isfinite(v) else None)
    return out


def rows(X, digits=5):
    """2D array -> list of rounded rows (one row per point)."""
    return [rounded(r, digits) for r in np.atleast_2d(X)]


def log_gap(values, f_min):
    """log10(f - f* + 1): makes the flat valleys of Branin visible."""
    return np.log10(np.maximum(np.asarray(values) - f_min, 0.0) + 1.0)


# ------------------------------------------------------------------ main results
@lru_cache(maxsize=1)
def _all_results():
    return pd.read_csv(os.path.join(paths.RESULTS_DIR, "all_results.csv"))


@lru_cache(maxsize=1)
def results():
    """Curves, final values and tests of the 30-seed experiments."""
    df = _all_results()
    wil = pd.read_csv(os.path.join(paths.RESULTS_DIR, "tables", "wilcoxon.csv"))
    out = {"target": TARGET, "problems": {}}
    for problem, d in df.groupby("problem"):
        last = d[d.iteration == d.iteration.max()]
        fin = last.pivot(index="run_id", columns="method", values="simple_regret")
        methods = {}
        for m in METHODS:
            g = d[d.method == m].pivot(index="iteration", columns="run_id", values="simple_regret")
            g = np.maximum(g, 1e-8)
            hit = (g < TARGET)
            first = hit.idxmax().where(hit.any())  # first evaluation below the target
            methods[m] = {
                "q25": rounded(g.quantile(0.25, axis=1)),
                "q50": rounded(g.median(axis=1)),
                "q75": rounded(g.quantile(0.75, axis=1)),
                "final": rounded(fin[m]),
                "median": float(fin[m].median()),
                "success": float((fin[m] < TARGET).mean()),
                "evals_to_target": clean(first.values),
            }
        tests = []
        for _, r in wil[wil.problem == problem].iterrows():
            a, b = r.method_a, r.method_b
            tests.append({"a": a, "b": b, "p": float(r.p_value),
                          "b_wins": int((fin[b] < fin[a]).sum()), "n": int(len(fin))})
        out["problems"][problem] = {
            "iterations": [int(i) for i in sorted(d.iteration.unique())],
            "n_seeds": int(d.run_id.nunique()),
            "methods": methods,
            "tests": tests,
        }
    return out


@lru_cache(maxsize=1)
def headline():
    """The four big numbers on the overview page."""
    df = _all_results()
    last = df[df.iteration == df.groupby("problem").iteration.transform("max")]
    fin = last.pivot_table(index=["problem", "run_id"], columns="method", values="simple_regret")
    h, b = fin.loc["hartmann6"], fin.loc["branin"]
    med = fin.groupby(level=0).median()
    return {
        "h_lcb_wins": int((h.bo_lcb < h.random_search).sum()),
        "b_ei_wins": int((b.bo_ei < b.random_search).sum()),
        "n": int(len(h)),
        "ratio": float(med.loc["hartmann6", "random_search"] / med.loc["hartmann6", "bo_lcb"]),
        "rs_hits": int((fin.random_search < TARGET).sum()),
        "bo_hits": int(((fin.bo_ei < TARGET) | (fin.bo_lcb < TARGET)).sum()),
        "total_runs": int(len(fin)),
    }


# ------------------------------------------------------------------ sensitivity
@lru_cache(maxsize=1)
def sensitivity():
    from bonus.sensitivity_plots import final_results
    runs = pd.read_csv(os.path.join(SENS_DIR, "sensitivity_runs.csv"))
    final = final_results(runs)
    summary = pd.read_csv(os.path.join(SENS_DIR, "sensitivity_summary.csv"))
    out = {"defaults": {"xi": 0.01, "kappa": 2.0, "n_init": lab.DEFAULT_N_INIT}, "studies": []}
    for (problem, study, acq), s in summary.groupby(["problem", "study", "acquisition"]):
        f = final[(final.problem == problem) & (final.acquisition == acq)]
        n0 = lab.DEFAULT_N_INIT[problem]
        rows = []
        for _, r in s.sort_values("value").iterrows():
            v = r.value
            if study == "xi":
                runs_v = f[np.isclose(f.xi, v) & (f.n_init == n0)]
            elif study == "kappa":
                runs_v = f[np.isclose(f.kappa, v) & (f.n_init == n0)]
            else:
                runs_v = f[(f.n_init == v) & np.isclose(f.xi, 0.01) & np.isclose(f.kappa, 2.0)]
            rows.append({"value": float(v), "median": float(r.median_regret),
                         "q25": float(r.q25_regret), "q75": float(r.q75_regret),
                         "success": float(r.success_rate),
                         "evals": clean(r.median_evals_to_target),
                         "runs": rounded(runs_v.final_regret)})
        out["studies"].append({"problem": problem, "study": study,
                               "method": "bo_" + acq, "rows": rows})
    return clean(out)


# ------------------------------------------------------------------ live GP
@lru_cache(maxsize=48)
def bo_run(problem, acq, run_id, xi, kappa, length_scale, budget, n_init):
    """A BO run with the GP and the acquisition function on a grid in every step."""
    p = lab.get_problem(problem)
    grid_n = 200 if p.dim == 1 else GRID_2D
    r = lab.run_bo(problem, acq, run_id, budget, n_init, xi, kappa, grid_n, length_scale)
    out = {
        "problem": problem, "acq": acq, "dim": p.dim, "run": run_id,
        "xi": xi, "kappa": kappa, "length_scale": length_scale,
        "budget": len(r["y"]), "n_init": r["n_init"], "f_min": p.f_min,
        "x_min": p.x_min.tolist(), "bounds": p.bounds.tolist(),
        "X": rows(r["X"]), "y": rounded(r["y"], 5),
        "regret": rounded(r["simple_regret"]),
        "axes": [rounded(a, 5) for a in r["axes"]],
        "steps": [],
    }
    if p.dim == 1:
        out["true"] = rounded(r["true"])
    else:
        out["true"] = rounded(log_gap(r["true"], p.f_min), 3)
    for fr in r["frames"]:
        step = {k: fr[k] for k in ("y_next", "mu_next", "sd_next", "y_best")}
        step["x_next"] = rounded(fr["x_next"], 5)
        if p.dim == 1:
            step["mean"] = rounded(fr["mean"])
            step["std"] = rounded(fr["std"])
            step["acq"] = rounded(fr["acq"])
        else:
            step["mean"] = rounded(log_gap(fr["mean"], p.f_min), 3)
            a = fr["acq"]
            if acq == "ei":
                # EI is almost zero late in a run, so the picture uses log10(EI)
                pos = a[a > 0]
                la = np.log10(np.maximum(a, 1e-300))
                top = float(la.max())
                low = max(float(np.log10(pos.min())) if pos.size else top - 6, top - 40)
                step["acq"] = rounded(np.clip((la - low) / max(top - low, 1e-9), 0, 1), 3)
            else:
                # lower bound: low is good, so show (max - lcb) scaled to 0..1
                step["acq"] = rounded((a.max() - a) / max(a.max() - a.min(), 1e-12), 3)
        out["steps"].append(clean(step))
    return clean(out)


# ------------------------------------------------------------------ battle and landscape
@lru_cache(maxsize=64)
def battle(problem, run_id):
    """BO-EI, BO-LCB and Random Search with the same seed and budget."""
    p = lab.get_problem(problem)
    out = {"problem": problem, "run": run_id, "f_min": p.f_min,
           "budget": lab.DEFAULT_BUDGET[problem], "n_init": lab.DEFAULT_N_INIT[problem],
           "methods": {}}
    for m in METHODS:
        if m == "random_search":
            r = lab.run_random(problem, run_id)
        else:
            r = lab.run_bo(problem, m[3:], run_id)
        entry = {"regret": rounded(np.maximum(r["simple_regret"], 1e-8)),
                 "y": rounded(r["y"], 5), "n_init": r["n_init"]}
        if p.dim == 2:
            entry["X"] = rows(r["X"])
        out["methods"][m] = entry
    return clean(out)


@lru_cache(maxsize=4)
def surface(problem="branin", n=70):
    p = lab.get_problem(problem)
    grid, axes = lab.grid_for(p, n)
    true = lab.true_values(p, grid)
    return clean({"axes": [rounded(a, 5) for a in axes], "f": rounded(true, 5),
                  "log": rounded(log_gap(true, p.f_min), 4),
                  "x_min": p.x_min.tolist(), "f_min": p.f_min, "bounds": p.bounds.tolist()})


# ------------------------------------------------------------------ human vs AI
AI_N_INIT = 3


def evaluate(x1, x2):
    p = lab.get_problem("branin")
    lo, hi = p.bounds[:, 0], p.bounds[:, 1]
    x = np.clip(np.array([x1, x2], dtype=float), lo, hi)
    return {"x": x.tolist(), "f": float(p(x))}


@lru_cache(maxsize=64)
def ai_run(game, tries):
    # the AI is a real BO-EI run; its seeds (100 + game) differ from the main experiments
    r = lab.run_bo("branin", "ei", 100 + game, tries, AI_N_INIT)
    return clean({"X": rows(r["X"]), "y": rounded(r["y"], 5), "n_init": AI_N_INIT})


def hint(points):
    """GP prediction (log scale) from the points of the player."""
    p = lab.get_problem("branin")
    X = np.array([[a, b] for a, b, _ in points])
    y = np.array([f for _, _, f in points])
    n = 40
    grid, axes = lab.grid_for(p, n)
    mean, _ = lab.gp_on_points("branin", X, y, grid)
    return clean({"axes": [rounded(a, 5) for a in axes], "mean": rounded(log_gap(mean, p.f_min), 3)})


# ------------------------------------------------------------------ downloads
DOWNLOADS = [
    ("all_results.csv", paths.RESULTS_DIR, "All runs of the main experiments",
     "One row per evaluation, 180 runs"),
    ("summary.csv", os.path.join(paths.RESULTS_DIR, "tables"), "Summary table",
     "Final regret statistics per method"),
    ("wilcoxon.csv", os.path.join(paths.RESULTS_DIR, "tables"), "Wilcoxon tests",
     "Paired tests between the methods"),
    ("run_info.json", paths.RESULTS_DIR, "Experiment settings", "Seeds, budgets, package versions"),
    ("sensitivity_runs.csv", SENS_DIR, "Sensitivity · all runs", "280 runs, 10 seeds per setting"),
    ("sensitivity_summary.csv", SENS_DIR, "Sensitivity · summary", "Median, quartiles, success rate"),
]


def downloads():
    return [{"name": n, "title": t, "text": d, "kb": max(1, round(os.path.getsize(os.path.join(f, n)) / 1024))}
            for n, f, t, d in DOWNLOADS]


def download_path(name):
    for n, folder, _, _ in DOWNLOADS:
        if n == name:
            return os.path.join(folder, n)
    return None


def run_info():
    with open(os.path.join(paths.RESULTS_DIR, "run_info.json")) as fh:
        return json.load(fh)
