# BayesLab

Bonus work for the CENG327 Group 5A project (Bayesian Optimization).
The main project (code, experiments and report) is in the group repo.
This repo only holds the extra parts:

- **BayesLab** – an interactive web app that runs our real Bayesian
  Optimization code step by step
- **Sensitivity analysis** – how the exploration settings (xi for EI,
  kappa for LCB) and the number of initial points change the results
- **Parallel experiments** – running independent seeds in parallel and
  measuring the speedup
- **Animation** – a GIF of the BO loop for the presentation

## Layout

```
project_code/   copy of the group code (see SOURCE.md)
data/results/   results of the main experiments (30 seeds)
bonus/          new code for the bonus parts
```

## Setup

```
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```
