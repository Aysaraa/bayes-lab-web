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
            step["std"] = rounded(fr["std"], 3)  # for the 3D picture of the GP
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


def drawn(values, budget, n_init, run_id):
    """BO-EI and Random Search on a curve drawn by the user, same seed and budget."""
    p = lab.drawn_problem(values)
    bo = lab.run_bo("drawn", "ei", run_id, budget, n_init, grid_n=200, length_scale=0.15, problem=p)
    rs = lab.run_random("drawn", run_id, budget, problem=p)
    steps = []
    for fr in bo["frames"]:
        steps.append({"x_next": float(fr["x_next"][0]), "y_next": fr["y_next"], "y_best": fr["y_best"],
                      "mean": rounded(fr["mean"]), "std": rounded(fr["std"]), "acq": rounded(fr["acq"], 6)})
    return clean({
        "f_min": p.f_min, "x_min": float(p.x_min[0, 0]), "budget": budget, "n_init": n_init,
        "axes": rounded(bo["axes"][0], 5), "true": rounded(bo["true"]),
        "bo": {"X": rounded(bo["X"][:, 0], 5), "y": rounded(bo["y"], 5), "regret": rounded(bo["simple_regret"]), "steps": steps},
        "rs": {"X": rounded(rs["X"][:, 0], 5), "y": rounded(rs["y"], 5), "regret": rounded(rs["simple_regret"])},
    })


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


# ------------------------------------------------------------------ tuning a real model
TUNE_BUDGET, TUNE_N_INIT = 20, 5
TUNE_BOX = [[-1.7, 2.7], [-1.25, 1.75]]  # input space window of the decision boundary pictures


def _boundaries(X, y, n=56):
    """Decision function of the best-so-far model, once for every evaluation where the best changes."""
    from bonus import tune
    g1 = np.linspace(*TUNE_BOX[0], n)
    g2 = np.linspace(*TUNE_BOX[1], n)
    A, B = np.meshgrid(g1, g2)
    Z = np.column_stack([A.ravel(), B.ravel()])
    out, best = {}, np.inf
    for i, v in enumerate(y):
        if v < best:
            best = v
            out[i] = rows(np.clip(tune.train(X[i])(Z), -3, 3).reshape(n, n), 3)
    return {"axes": [rounded(g1, 4), rounded(g2, 4)], "frames": out}


@lru_cache(maxsize=32)
def tune_run(run_id):
    """BO-EI and Random Search tune the classifier, same seed and budget."""
    from bonus import tune
    p = tune.problem()
    g1, g2, loss, acc = tune.grid()
    Xtr, ytr, _, _ = tune.data()
    out = {"bounds": tune.BOUNDS, "f_min": p.f_min, "x_min": p.x_min[0].tolist(),
           "best_acc": float(acc.max()), "budget": TUNE_BUDGET, "n_init": TUNE_N_INIT,
           "grid_size": int(loss.size), "run": run_id,
           "map": {"axes": [rounded(g1, 4), rounded(g2, 4)], "loss": rows(np.log10(loss), 3),
                   "acc": rows(acc, 3)},
           "train": {"X": rows(Xtr, 4), "y": [int(v) for v in ytr]}, "box": TUNE_BOX}
    for key, r in (("bo", lab.run_bo("tune", "ei", run_id, TUNE_BUDGET, TUNE_N_INIT, problem=p)),
                   ("rs", lab.run_random("tune", run_id, TUNE_BUDGET, problem=p))):
        accs = [tune.scores(x)[1] for x in r["X"]]
        out[key] = {"X": rows(r["X"], 4), "y": rounded(r["y"], 4), "acc": rounded(accs, 4),
                    "regret": rounded(np.maximum(r["simple_regret"], 1e-6)),
                    "boundary": _boundaries(r["X"], r["y"])}
    return clean(out)


@lru_cache(maxsize=1)
def tune_summary(n_runs=30):
    """The same comparison over 30 seeds, like the main experiments."""
    from bonus import tune
    p = tune.problem()
    curves = {"bo": [], "rs": []}
    accs = {"bo": [], "rs": []}
    for r in range(n_runs):
        b = lab.run_bo("tune", "ei", r, TUNE_BUDGET, TUNE_N_INIT, problem=p)
        s = lab.run_random("tune", r, TUNE_BUDGET, problem=p)
        for k, run in (("bo", b), ("rs", s)):
            curves[k].append(np.maximum(run["simple_regret"], 1e-6))
            accs[k].append(tune.scores(run["X"][int(np.argmin(run["y"]))])[1])
    out = {"n": n_runs, "budget": TUNE_BUDGET}
    for k in curves:
        c = np.array(curves[k])
        out[k] = {"q25": rounded(np.quantile(c, 0.25, axis=0)), "q50": rounded(np.median(c, axis=0)),
                  "q75": rounded(np.quantile(c, 0.75, axis=0)), "final": rounded(c[:, -1]),
                  "acc": rounded(accs[k], 4)}
    fb, fr = np.array(curves["bo"])[:, -1], np.array(curves["rs"])[:, -1]
    out["bo_wins"] = int((fb < fr).sum())
    from scipy.stats import wilcoxon
    out["p"] = float(wilcoxon(fb, fr).pvalue)
    return clean(out)


# ------------------------------------------------------------------ acquisition lab
ACQ_XI = [0.0, 0.001, 0.01, 0.05, 0.1, 0.3, 1.0, 3.0]
ACQ_KAPPA = [round(0.25 * i, 2) for i in range(0, 21)]


@lru_cache(maxsize=16)
def acq_lab(step):
    """EI for several xi and LCB for several kappa on one GP state of the Forrester run.

    The GP is the one from step `step` of the cached BO-EI run; the acquisition
    values come from the group functions in optimizer/acquisition.py.
    """
    from optimizer.acquisition import expected_improvement, lower_confidence_bound
    run = bo_run("forrester", "ei", 0, 0.01, 2.0, 0.2, 15, 4)
    step = min(max(step, 0), len(run["steps"]) - 1)
    s = run["steps"][step]
    mean, std = np.array(s["mean"], float), np.array(s["std"], float)
    y_best = s["y_best"]
    n = run["n_init"] + step
    ei = {f"{x:g}": rounded(expected_improvement(mean, std, y_best, xi=x), 4) for x in ACQ_XI}
    # the group function returns -(mu - kappa*sigma) (bigger = better); we send the bound itself
    lcb = {f"{k:g}": rounded(-lower_confidence_bound(mean, std, kappa=k), 4) for k in ACQ_KAPPA}
    return clean({"step": step, "n_steps": len(run["steps"]), "axes": run["axes"][0],
                  "true": run["true"], "mean": s["mean"], "std": s["std"], "y_best": y_best,
                  "X": [r[0] for r in run["X"][:n]], "y": run["y"][:n],
                  "xi": ACQ_XI, "kappa": ACQ_KAPPA, "ei": ei, "lcb": lcb})


# ------------------------------------------------------------------ paint lab
PAINT_PRESETS = [  # name, recipe (cyan, magenta, yellow)
    ("Plum", (0.15, 0.7, 0.1)), ("Sage", (0.6, 0.1, 0.45)), ("Ochre", (0.05, 0.2, 0.8)),
    ("Denim", (0.7, 0.6, 0.05)), ("Teal", (0.3, 0.05, 0.05)), ("Terracotta", (0.02, 0.55, 0.6)),
    ("Rose", (0.0, 0.35, 0.04)), ("Olive", (0.25, 0.2, 0.9)),
]


@lru_cache(maxsize=1)
def paint_presets():
    from bonus import paint
    return {"presets": [{"name": n, "hex": paint.hex_color(paint.mix(r))} for n, r in PAINT_PRESETS],
            "random": paint.reachable(60), "jnd": paint.JND,
            "pigments": [paint.hex_color(paint.mix(np.eye(3)[i])) for i in range(3)],
            "white": paint.hex_color(paint.mix(np.zeros(3)))}


@lru_cache(maxsize=64)
def paint_run(target, budget, run_id):
    """BO-EI and Random Search try to mix the target color, same seed and budget."""
    from bonus import paint
    p = paint.problem(target)
    out = {"target": target, "budget": budget, "n_init": 4, "run": run_id, "jnd": paint.JND,
           "f_min": p.f_min, "best": {"x": rounded(p.x_min[0], 3), "hex": paint.hex_color(paint.mix(p.x_min[0]))}}
    for key, r in (("bo", lab.run_bo("paint", "ei", run_id, budget, 4, problem=p)),
                   ("rs", lab.run_random("paint", run_id, budget, problem=p))):
        out[key] = {"X": rows(r["X"], 3), "de": rounded(r["y"], 4),
                    "hex": [paint.hex_color(paint.mix(x)) for x in r["X"]]}
    return clean(out)


@lru_cache(maxsize=32)
def paint_summary(target, budget, n_runs=30):
    """The same target over 30 seeds: does BO win in general, or was one run lucky?"""
    from bonus import paint
    from scipy.stats import wilcoxon
    p = paint.problem(target)
    bo = np.array([lab.run_bo("paint", "ei", r, budget, 4, problem=p)["y"].min() for r in range(n_runs)])
    rs = np.array([lab.run_random("paint", r, budget, problem=p)["y"].min() for r in range(n_runs)])
    return clean({"n": n_runs, "budget": budget, "bo_wins": int((bo < rs).sum()), "p": float(wilcoxon(bo, rs).pvalue),
                  "bo": {"median": float(np.median(bo)), "close": float((bo < 5).mean()), "match": float((bo < paint.JND).mean()), "final": rounded(bo, 3)},
                  "rs": {"median": float(np.median(rs)), "close": float((rs < 5).mean()), "match": float((rs < paint.JND).mean()), "final": rounded(rs, 3)}})


# ------------------------------------------------------------------ flight lab
def _flights(X, course):
    from bonus import flight
    out = []
    for x in X:
        c, rec = flight.fly(x, course, record=True)
        out.append({"gains": rounded(10.0 ** np.asarray(x), 3), "cost": round(float(c), 2),
                    "crashed": rec["crashed"], "x_crash": rec["x_crash"], "z": rounded(rec["z"], 3)})
    return out


def _flight_runs(course, budget, run_id):
    from bonus import flight
    bp = flight.bo_problem(course)
    bo = lab.run_bo("flight", "ei", run_id, budget, 4, problem=bp, length_scale=flight.LENGTH_SCALE)
    rs = lab.run_random("flight", run_id, budget, problem=bp)
    return bo, rs


@lru_cache(maxsize=64)
def flight_run(course, budget, run_id):
    """BO-EI and Random Search tune the drone on one course, same seed and budget."""
    from bonus import flight
    p = flight.problem(course)
    bo, rs = _flight_runs(course, budget, run_id)
    return clean({"course": flight.course_info(course), "budget": budget, "n_init": 4, "run": run_id, "f_min": p.f_min,
                  "best": _flights(p.x_min, course)[0], "bo": _flights(bo["X"], course), "rs": _flights(rs["X"], course)})


@lru_cache(maxsize=64)
def flight_transfer(course, budget, run_id):
    """The best settings each method found on `course`, flown on the two courses it never saw."""
    from bonus import flight
    bo, rs = _flight_runs(course, budget, run_id)
    best = {"bo": bo["X"][int(np.argmin(bo["y"]))], "rs": rs["X"][int(np.argmin(rs["y"]))]}
    out = {"tuned_on": course, "courses": []}
    for other in flight.COURSES:
        if other == course:
            continue
        f_min = flight.problem(other).f_min
        entry = {"course": flight.course_info(other), "f_min": f_min}
        for k, x in best.items():
            entry[k] = _flights([x], other)[0]
        out["courses"].append(entry)
    return clean(out)


@lru_cache(maxsize=12)
def flight_summary(course, budget, n_runs=30):
    from bonus import flight
    from scipy.stats import wilcoxon
    p = flight.problem(course)
    others = [o for o in flight.COURSES if o != course]
    res = {k: {"final": [], "crashes": [], "unseen_crash": 0} for k in ("bo", "rs")}
    for r in range(n_runs):
        for key, run in zip(("bo", "rs"), _flight_runs(course, budget, r)):
            c = np.exp(run["y"]) - 1.0  # back to cm above the best flight
            res[key]["final"].append(float(c.min()))
            res[key]["crashes"].append(int((c + p.f_min > flight.CRASH_COST).sum()))
            x = run["X"][int(np.argmin(run["y"]))]
            res[key]["unseen_crash"] += sum(flight.fly(x, o, record=True)[1]["crashed"] for o in others)
    bo, rs = np.array(res["bo"]["final"]), np.array(res["rs"]["final"])
    side = lambda k, a: {"median": float(np.median(a)), "smooth": float((a < 3).mean()), "crashes": float(np.mean(res[k]["crashes"])),
                         "unseen_crash": res[k]["unseen_crash"] / (n_runs * len(others)), "final": rounded(a, 3)}
    return clean({"n": n_runs, "course": course, "budget": budget, "bo_wins": int((bo < rs).sum()), "p": float(wilcoxon(bo, rs).pvalue),
                  "bo": side("bo", bo), "rs": side("rs", rs)})
