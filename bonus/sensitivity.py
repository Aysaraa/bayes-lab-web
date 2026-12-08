"""Sensitivity analysis for our Bayesian Optimization.

In the main experiments we used fixed settings: xi = 0.01 for EI,
kappa = 2.0 for LCB and n_init = 10 (Branin) / 12 (Hartmann-6).
Here we change ONE setting at a time and keep the others fixed,
so we can see how much each setting changes the result.

Studies:
    xi      - EI with different xi values (more xi = more exploration)
    kappa   - LCB with different kappa values (more kappa = more exploration)
    n_init  - EI and LCB with fewer / more initial LHS points
              (the total budget stays the same)

Every run uses the real group code (benchmark, LHS, GP, our BO loop)
and the same seeds as the main experiments (BASE_SEED + run_id).
Independent runs are done in parallel with ProcessPoolExecutor.

Usage:
    python -m bonus.sensitivity              # full study (10 seeds)
    python -m bonus.sensitivity --quick      # small test (Branin, 2 seeds)
"""

import os

# each worker should use one thread, otherwise the processes slow each other down
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")

import argparse
import time
from concurrent.futures import ProcessPoolExecutor, as_completed

import numpy as np
import pandas as pd

from bonus import paths
from experiments import config
from benchmarks.benchmark import get_benchmark
from evaluation.metrics import best_so_far, simple_regret
from optimizer.bayesian import bayesian_optimization

OUT_DIR = os.path.join(paths.DATA_DIR, "sensitivity")
OUT_FILE = os.path.join(OUT_DIR, "sensitivity_runs.csv")

N_SEEDS = 10
XI_VALUES = [0.0, 0.001, 0.01, 0.1, 1.0]
KAPPA_VALUES = [0.5, 1.0, 2.0, 4.0, 8.0]
# half, default and double of the main setting
N_INIT_VALUES = {"branin": [5, 10, 20], "hartmann6": [6, 12, 24]}


def make_settings(problems):
    """List of all settings we want to run (without duplicates).

    A setting is (problem, acquisition, xi, kappa, n_init).
    The default settings show up in more than one study,
    so we keep a set and run them only once.
    """
    settings = []
    seen = set()

    def add(s):
        if s not in seen:
            seen.add(s)
            settings.append(s)

    for problem in problems:
        n0 = config.N_INIT[problem]
        for xi in XI_VALUES:
            add((problem, "ei", xi, config.KAPPA, n0))
        for kappa in KAPPA_VALUES:
            add((problem, "lcb", config.XI, kappa, n0))
        for n_init in N_INIT_VALUES[problem]:
            add((problem, "ei", config.XI, config.KAPPA, n_init))
            add((problem, "lcb", config.XI, config.KAPPA, n_init))
    return settings


def run_one(problem, acquisition, xi, kappa, n_init, run_id):
    """One BO run with the given setting. Returns a DataFrame (one row per evaluation)."""
    bench = get_benchmark(problem)
    budget = config.BUDGET[problem]
    rng = config.make_rng(run_id)

    start = time.perf_counter()
    X, y = bayesian_optimization(
        bench, bench.bounds, budget, n_init, rng,
        acquisition=acquisition,
        xi=xi,
        kappa=kappa,
        n_candidates=config.N_CANDIDATES,
        n_refine=config.N_REFINE,
        gp_length_scale=config.GP_LENGTH_SCALE,
        gp_nu=config.GP_NU,
        gp_noise=config.GP_NOISE,
    )
    seconds = time.perf_counter() - start

    y = np.asarray(y, dtype=float)
    return pd.DataFrame({
        "problem": problem,
        "acquisition": acquisition,
        "xi": xi,
        "kappa": kappa,
        "n_init": n_init,
        "run_id": run_id,
        "iteration": np.arange(1, budget + 1),
        "y": y,
        "best_so_far": best_so_far(y),
        "simple_regret": simple_regret(y, bench.f_min),
        "seconds": seconds,
    })


def main():
    parser = argparse.ArgumentParser(description="Sensitivity analysis for BO")
    parser.add_argument("--quick", action="store_true",
                        help="small test run: Branin only, 2 seeds")
    parser.add_argument("--seeds", type=int, default=N_SEEDS)
    parser.add_argument("--workers", type=int, default=os.cpu_count())
    parser.add_argument("--out", default=OUT_FILE)
    args = parser.parse_args()

    problems = ["branin"] if args.quick else config.PROBLEMS
    n_seeds = 2 if args.quick else args.seeds

    jobs = [s + (run_id,) for s in make_settings(problems) for run_id in range(n_seeds)]
    # start the slow Hartmann-6 runs first so the workers finish at about the same time
    jobs.sort(key=lambda j: j[0] != "hartmann6")
    print(f"{len(jobs)} runs on {args.workers} workers")

    frames = []
    start = time.perf_counter()
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(run_one, *job) for job in jobs]
        for i, fut in enumerate(as_completed(futures), start=1):
            df = fut.result()
            frames.append(df)
            r = df.iloc[-1]
            print(f"[{i:3d}/{len(jobs)}] {r.problem:9s} {r.acquisition:3s} "
                  f"xi={r.xi:<6g} kappa={r.kappa:<4g} n_init={r.n_init:<3d} "
                  f"seed={r.run_id:<2d} regret={r.simple_regret:.3g} ({r.seconds:.1f}s)",
                  flush=True)

    total = time.perf_counter() - start
    out = pd.concat(frames, ignore_index=True)
    out = out.sort_values(["problem", "acquisition", "xi", "kappa", "n_init",
                           "run_id", "iteration"])
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    out.to_csv(args.out, index=False)
    print(f"saved {args.out} ({len(jobs)} runs, {total / 60:.1f} min)")


if __name__ == "__main__":
    main()
