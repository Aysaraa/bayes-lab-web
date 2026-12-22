<h1 align="center">BayesLab</h1>
<p align="center"><strong>Which experiment would you run next?</strong></p>
<p align="center"><a href="https://bayes.aysarayashuzakova.com/">Open BayesLab</a> · <a href="https://bayes.aysarayashuzakova.com/#/flight?go">Fly the drones</a> · <a href="#run-the-app">Run locally</a></p>

Give two drones the same mountain course and 20 test flights each. One controller tries random settings. The other uses Bayesian optimization to learn from every attempt. Watch where they crash and how closely they follow the terrain.

<img width="100%" alt="BayesLab overview" src="https://github.com/user-attachments/assets/0e3ed8e5-f29b-4b54-ace3-910cb800548a" />

<img width="100%" alt="Drone flight comparison" src="https://github.com/user-attachments/assets/0a30ced4-39f9-4284-a454-185a460e806a" />

<img width="100%" alt="Gaussian process learning the Branin surface" src="https://github.com/user-attachments/assets/6f98d3a1-ea8e-4d94-ab9c-ce2765202a3e" />

<img width="100%" alt="3D comparison of BO-EI and random search" src="https://github.com/user-attachments/assets/6e9fffdc-f03b-4210-ad26-bce29d084b4f" />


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
| Overview | A real BO-EI run animated in the header, the main 30-seed result, the answers to RQ1–RQ3, how BO works and the five group modules |
| Live GP | GP mean, uncertainty and EI / LCB in every iteration (1D Forrester and Branin), with a "why this point?" panel; settings for ξ, κ, length scale, budget and seed |
| EI vs LCB | One GP state scored by EI and LCB; sliders for ξ and κ show where each would sample next, next to the sensitivity results |
| 3D Landscape | Rotatable Branin surface with the points of BO-EI, BO-LCB and Random Search, and the GP mean surface learning step by step |
| Draw | Draw any 1D curve; BO-EI and Random Search search its minimum with the same seed and budget |
| Battle | BO-EI, BO-LCB and Random Search with the same seed and budget, replayed as a race |
| Paint lab | A simulated self-driving lab: BO-EI and Random Search mix cyan, magenta and yellow paint (Kubelka–Munk model) to hit a target color, judged by ΔE; repeat any target over 30 seeds |
| Flight lab | BO-EI and Random Search tune a terrain-following drone (climb gain, damping gain, lidar look-ahead) on one of three courses (Alps, Hills, Canyon); Newton physics with motor and sensor delay; every test flight is replayed with crash sites and cost, and the tuned settings are then tested on the two unseen courses |
| Tune a model | BO-EI and Random Search tune γ and λ of a kernel classifier (two moons data), 20 trainings each, plus a 30-seed comparison |
| Human vs AI | You and BO-EI search the hidden Branin minimum with the same budget |
| Research | 30-seed results, Wilcoxon tests, sensitivity analysis and data downloads |

Colors are the same on every page: Random Search orange, BO-EI blue,
BO-LCB green (checked for color blindness and contrast on white).
Function surfaces are gray: darker = lower.

Slow runs (Branin and Hartmann-6 battles for run 0, the 30 tuning seeds) are computed in the
background when the server starts and are kept in memory after the first
request.

## Deploy (Docker / Coolify)

```
docker build -t bayeslab .
docker run -p 8000:8000 bayeslab
```

In Coolify, add the repository as an application with the **Dockerfile**
build pack and port **8000**. The image has a health check on `/healthz`.
Every BO run uses real CPU time, so the server has limits for a public
address. They can be changed with environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `RATE_PER_MIN` | 600 | API requests per minute for one visitor |
| `HEAVY_PER_MIN` | 12 | new 30-seed summaries (Flight, Paint) per minute for one visitor; finished ones are kept and do not count |
| `SITE_URL` | from the request | public address, used for the link preview |
| `MAX_JOBS` | CPU count (min. 2) | BO runs computed at the same time, the others wait |
| `TRUST_PROXY` | 1 in the image | read the visitor address from `X-Forwarded-For` (only behind a proxy) |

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
bonus/            app engine (lab.py), JSON data for the pages (api.py), tuning task (tune.py), paint and flight labs (paint.py, flight.py), sensitivity scripts
project_code/     copy of the group code (see SOURCE.md)
data/results/     results of the main experiments (30 seeds)
data/sensitivity/ results of the sensitivity analysis (10 seeds)
```

Seeds follow the main experiments: run r uses `default_rng(327 + r)`.
The 1D Forrester function (Forrester et al., 2008) is only used in the app
to show the GP; it is not part of the main experiments.
