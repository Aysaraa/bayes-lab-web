# BayesLab

Bonus work for the CENG327 Group 5A project (Bayesian Optimization).
The main project (code, experiments and report) is in the group repo.
This repo only holds the extra parts:

- **BayesLab app** – an interactive web app that runs our real Bayesian
  Optimization code (Python server + HTML/CSS/JavaScript front end, Plotly
  for the charts)
- **Sensitivity analysis** – how the exploration settings (xi for EI,
  kappa for LCB) and the number of initial points change the results

## Run the app

```
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python server.py
```

Then open http://localhost:8000 (use `--port` for another port).
The server only needs the Python standard library; it answers the
`/api/...` requests with the real group code (`bonus/api.py`) and serves
the front end from `web/`. Plotly's JavaScript file comes from the plotly
Python package, so the app also works without internet.

| Page | What it shows |
|---|---|
| Overview | A real BO-EI run animated in the header, the main 30-seed result and how BO works |
| Live GP | GP mean, uncertainty and EI / LCB in every iteration (1D Forrester and Branin), with a "why this point?" panel; settings for ξ, κ, length scale, budget and seed |
| 3D Landscape | Rotatable Branin surface with the points of BO-EI, BO-LCB and Random Search |
| Battle | BO-EI, BO-LCB and Random Search with the same seed and budget, replayed as a race |
| Human vs AI | You and BO-EI search the hidden Branin minimum with the same budget |
| Research | 30-seed results, Wilcoxon tests, sensitivity analysis and data downloads |

Colors are the same on every page: Random Search orange, BO-EI blue,
BO-LCB green (checked for color blindness on the dark background).
Function surfaces are gray: brighter = lower.

Slow runs (Branin and Hartmann-6 battles for run 0) are computed in the
background when the server starts and are kept in memory after the first
request.

## Sensitivity analysis

```
python -m bonus.sensitivity          # 280 runs, about 10 min on 8 cores
python -m bonus.sensitivity_plots    # figures and summary table
```

Results are in `data/sensitivity/`.

## Layout

```
server.py         web server (standard library only)
web/              front end: index.html, css/, js/ (one file per page), img/
bonus/            app engine (lab.py), JSON data for the pages (api.py), sensitivity scripts
project_code/     copy of the group code (see SOURCE.md)
data/results/     results of the main experiments (30 seeds)
data/sensitivity/ results of the sensitivity analysis (10 seeds)
```

Seeds follow the main experiments: run r uses `default_rng(327 + r)`.
The 1D Forrester function (Forrester et al., 2008) is only used in the app
to show the GP; it is not part of the main experiments.
