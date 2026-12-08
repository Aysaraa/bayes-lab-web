# BayesLab

Bonus work for the CENG327 Group 5A project (Bayesian Optimization).
The main project (code, experiments and report) is in the group repo.
This repo only holds the extra parts:

- **BayesLab app** – an interactive web app (Streamlit + Plotly) that runs
  our real Bayesian Optimization code
- **Sensitivity analysis** – how the exploration settings (xi for EI,
  kappa for LCB) and the number of initial points change the results

## Run the app

```
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
streamlit run app.py
```

The app opens at http://localhost:8501.

The pages are in a menu at the top:

| Menu | Page | What it shows |
|---|---|---|
| – | Overview | Short explanation of BO and the main 30-seed result |
| Explore | Live GP | GP mean, uncertainty and EI / LCB in every iteration (1D Forrester and Branin), with a "why this point?" panel |
| Explore | 3D Landscape | Rotatable Branin surface with the path of a BO or Random Search run |
| Compare | Algorithm Battle | BO-EI, BO-LCB and Random Search with the same seed and budget, replayed step by step |
| Compare | Human vs AI | You and BO-EI search the hidden Branin minimum with the same budget |
| Results | Research | 30-seed results, Wilcoxon tests, sensitivity analysis, CSV downloads |

Colors are the same on every page: Random Search orange, BO-EI blue,
BO-LCB green. Function surfaces are gray (darker = lower).

## Sensitivity analysis

```
python -m bonus.sensitivity          # 280 runs, about 10 min on 8 cores
python -m bonus.sensitivity_plots    # figures and summary table
```

Results are in `data/sensitivity/`.

## Layout

```
app.py            entry point and top menu
pages/            one file per page
assets/           logo and icon
bonus/            app engine (lab.py), design and chart helpers (ui.py), sensitivity scripts
project_code/     copy of the group code (see SOURCE.md)
data/results/     results of the main experiments (30 seeds)
data/sensitivity/ results of the sensitivity analysis (10 seeds)
```

Seeds follow the main experiments: run r uses `default_rng(327 + r)`.
The 1D Forrester function (Forrester et al., 2008) is only used in the app
to show the GP; it is not part of the main experiments.
